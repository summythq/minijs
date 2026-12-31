// `wait 2 seconds` inside actions. A list of actions that waits becomes a Script:
// small steps with jumps, so a wait can sit inside `repeat` and `if`. While it
// waits, a Task remembers where it was and which things it was about.

/** @import { ActionFn, BoolFn, NumFn, RuleContext } from './lower/context.js' */
import { TICKS_PER_SECOND } from './config.js'
import { GONE } from './lower/context.js'

/** More than this waiting at once is a runaway rule, so new ones are skipped. */
const MAX_TASKS = 5000

/**
 * @typedef {(
 *   | { op: 'do'; run: ActionFn }
 *   | { op: 'wait'; seconds: NumFn }
 *   | { op: 'jump'; to: number }
 *   | { op: 'if'; type: number; check: BoolFn; enter: ((c: RuleContext) => void) | null; each: ActionFn | null; otherwise: number; end: number }
 *   | { op: 'times'; slot: number; times: NumFn; end: number }
 *   | { op: 'again'; slot: number; to: number }
 * )} Step
 */

/**
 * @typedef {object} Script
 * @property {Step[]} steps
 * @property {number} slots How many `repeat` counters it needs.
 * @property {boolean} alone From an `always` or `while` rule: starts again only when it finished.
 */

/**
 * @typedef {object} Task
 * @property {Script} script
 * @property {number} at
 * @property {number} ticks
 * @property {number[]} counters
 * @property {Int32Array} started What names meant when it began.
 * @property {Int32Array} bound What names mean now.
 * @property {Int32Array} serials
 * @property {boolean} inRoom Stops when the room closes.
 */

export class Waits {
  /** @type {Task[]} */
  tasks = []

  /**
   * Run a script until its first wait.
   * @param {RuleContext} c
   * @param {Script} script
   */
  start(c, script) {
    if (script.alone && this.isRunning(c, script)) return
    const before = c.bound.slice()
    this.run(c, { script, at: 0, ticks: 0, counters: new Array(script.slots).fill(0), started: before, bound: before, serials: before, inRoom: c.inRoom })
    c.bound.set(before)
  }

  /**
   * @param {RuleContext} c
   * @param {Script} script
   * @returns {boolean}
   * @private
   */
  isRunning(c, script) {
    return this.tasks.some((t) => t.script === script && t.started.every((id, i) => id === c.bound[i]))
  }

  /** Carry on with everything whose wait is over. @param {RuleContext} c */
  step(c) {
    const count = this.tasks.length
    if (count === 0) return
    const world = c.world
    const before = c.bound.slice()
    const wasInRoom = c.inRoom
    const due = []
    let write = 0
    for (let i = 0; i < count; i++) {
      const task = this.tasks[i]
      if (--task.ticks > 0) this.tasks[write++] = task
      else due.push(task)
    }
    this.tasks.length = write
    for (const task of due) {
      for (let i = 0; i < task.bound.length; i++) {
        const id = task.bound[i]
        // What it was about may be gone by now. Lines about it then do nothing.
        c.bound[i] = id >= 0 && (world.alive[id] !== 1 || world.serial[id] !== task.serials[i]) ? GONE : id
      }
      c.inRoom = task.inRoom
      this.run(c, task)
    }
    c.bound.set(before)
    c.inRoom = wasInRoom
  }

  /** @param {boolean} [onlyRoom] Just the ones that belong to the room. */
  clear(onlyRoom = false) {
    this.tasks = onlyRoom ? this.tasks.filter((t) => !t.inRoom) : []
  }

  /**
   * @param {RuleContext} c
   * @param {Task} task
   * @private
   */
  run(c, task) {
    const steps = task.script.steps
    while (task.at < steps.length) {
      const s = steps[task.at++]
      switch (s.op) {
        case 'do':
          s.run(c)
          break
        case 'jump':
          task.at = s.to
          break
        case 'times':
          task.counters[s.slot] = Math.floor(s.times(c))
          if (task.counters[s.slot] < 1) task.at = s.end
          break
        case 'again':
          if (--task.counters[s.slot] > 0) task.at = s.to
          break
        case 'if':
          if (s.each !== null && c.bound[s.type] === -1) {
            // About every copy: each one goes its own way from here.
            s.each(c)
            task.at = s.end
          } else if (s.check(c)) s.enter?.(c)
          else task.at = s.otherwise
          break
        case 'wait': {
          if (this.tasks.length >= MAX_TASKS) return
          task.ticks = Math.max(1, Math.round(s.seconds(c) * TICKS_PER_SECOND))
          task.bound = c.bound.slice()
          task.serials = task.bound.map((id) => (id >= 0 ? c.world.serial[id] : 0))
          this.tasks.push(task)
          return
        }
      }
    }
  }
}
