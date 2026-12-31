// Rule compilation. Each AST rule becomes a CompiledRule: a trigger check plus
// a lowered action list. Pre-physics rules run before physics, post-physics
// rules (touches, leaves the screen) after. Both phases keep source order.

/** @import { Rule, Trigger } from '@minijs/lang' */
/** @import { MachineSet } from './machines.js' */
/** @import { Catalog } from './catalog.js' */
/** @import { TouchIndex, PairHandler } from './collide.js' */
import { flattenActions } from '@minijs/lang'
import { TICKS_PER_SECOND } from './config.js'
import { keyIndex, mouseIndex, padIndex } from './input.js'
import { checkThen, eachBound, lowerActions, perCopy } from './lower/action.js'
import { lowerCondition } from './lower/condition.js'
import { isUnderPointer } from './lower/context.js'
import { lowerExpr } from './lower/expr.js'
import { conditionSubject, exprSubject } from './lower/mentions.js'
/** @import { World } from './world.js' */
/** @import { ActionFn, BoolFn, RuleContext } from './lower/context.js' */
/** @import { TextLayer } from './text.js' */

/**
 * @typedef {object} CompiledRule
 * @property {boolean} post
 * @property {boolean} [input] Starts with a key, click or button, so it also runs while the game is paused.
 * @property {boolean} [ends] `when room cave ends`: only looked at then.
 * @property {boolean} [revives] Can start a stopped game again.
 * @property {(c: RuleContext) => void} run
 * @property {() => void} reset Clear per-rule state (condition edges). Called on restart.
 */

/**
 * @param {number} seconds
 * @returns {number}
 */
function secondsToTicks(seconds) {
  return Math.max(1, Math.round(seconds * TICKS_PER_SECOND))
}

/**
 * @param {(c: RuleContext) => void} run
 * @param {() => void} [reset=() => {}]
 * @returns {CompiledRule}
 */
function pre(run, reset = () => {}) {
  return { post: false, run, reset }
}

/**
 * @param {(c: RuleContext) => void} run
 * @returns {CompiledRule}
 */
function post(run) {
  return { post: true, run, reset: () => {} }
}

/**
 * Run actions with one instance bound to its type, restoring any previous binding.
 * @param {RuleContext} c
 * @param {number} typeId
 * @param {number} id
 * @param {BoolFn | null} guard
 * @param {ActionFn} actions
 */
export function withBinding(c, typeId, id, guard, actions) {
  const previous = c.bound[typeId]
  c.bound[typeId] = id
  if (guard === null || guard(c)) actions(c)
  c.bound[typeId] = previous
}

/**
 * @param {Rule} rule
 * @param {Catalog} catalog
 * @param {TextLayer} text
 * @param {TouchIndex} touches
 * @param {MachineSet | null} [machines]
 * @param {number} [room] The room it is in: its times count from when that opened. -1 for none.
 * @returns {CompiledRule}
 */
export function compileRule(rule, catalog, text, touches, machines = null, room = -1) {
  const everyTick = rule.trigger.kind === 'always' || rule.trigger.kind === 'while'
  let actions = lowerActions(rule.actions, catalog, text, everyTick)
  if (room >= 0 && rule.trigger.kind === 'stateChange') {
    const inside = actions
    actions = (c) => {
      if (c.room === room) inside(c)
    }
  }
  const compiled = compileTrigger(rule.trigger, actions, catalog, touches, machines, room >= 0)
  if (compiled.input) compiled.revives = flattenActions(rule.actions).some((a) => a.kind === 'restartGame' || a.kind === 'goToRoom')
  return compiled
}

/** @param {Trigger} t */
const isInput = (t) => (t.kind === 'key' || t.kind === 'mouseClick' || t.kind === 'pad' || t.kind === 'control') && t.state !== 'held'

/**
 * @param {Trigger} trigger
 * @param {ActionFn} actions
 * @param {Catalog} catalog
 * @param {TouchIndex} touches
 * @param {MachineSet | null} [machines]
 * @param {boolean} [inRoom]
 * @returns {CompiledRule}
 */
export function compileTrigger(trigger, actions, catalog, touches, machines = null, inRoom = false) {
  const compiled = lowerTrigger(trigger, actions, catalog, touches, machines, inRoom)
  if (isInput(trigger)) compiled.input = true
  return compiled
}

/**
 * Per copy, whether something was true last tick. A new thing in the same slot starts fresh.
 */
class Seen {
  was = new Int32Array(256)
  /** @param {World} world @param {number} id */
  get(world, id) {
    return id < this.was.length && this.was[id] === world.serial[id]
  }
  /** @param {World} world @param {number} id @param {boolean} now */
  set(world, id, now) {
    if (id >= this.was.length) {
      const bigger = new Int32Array(Math.max(id + 1, this.was.length * 2))
      bigger.set(this.was)
      this.was = bigger
    }
    this.was[id] = now ? world.serial[id] : 0
  }
  clear() {
    this.was.fill(0)
  }
}

/**
 * @param {Trigger} trigger
 * @param {ActionFn} actions
 * @param {Catalog} catalog
 * @param {TouchIndex} touches
 * @param {MachineSet | null} machines
 * @param {boolean} inRoom
 * @returns {CompiledRule}
 */
function lowerTrigger(trigger, actions, catalog, touches, machines, inRoom) {
  /** @param {RuleContext} c */
  const clock = inRoom ? (c) => c.tick - c.roomStart : (c) => c.tick
  switch (trigger.kind) {
    case 'gameStarts': {
      const guard = trigger.guard ? lowerCondition(trigger.guard, catalog) : null
      return pre((c) => {
        if (c.tick === 0 && (guard === null || guard(c))) actions(c)
      })
    }
    case 'always':
      return pre(actions)
    case 'key': {
      const key = keyIndex(trigger.key)
      const guard = trigger.guard ? lowerCondition(trigger.guard, catalog) : null
      const fired =
        trigger.state === 'pressed'
          ? (c) => c.input.isPressed(key)
          : trigger.state === 'held'
            ? (c) => c.input.isHeld(key)
            : (c) => c.input.isReleased(key)
      return pre((c) => {
        if (fired(c) && (guard === null || guard(c))) actions(c)
      })
    }
    case 'mouseClick': {
      const i = mouseIndex(trigger.button)
      const guard = trigger.guard ? lowerCondition(trigger.guard, catalog) : null
      const states = trigger.state
      if (trigger.thing === null) {
        return pre((c) => {
          if (c.input.mouse[states][i] === 1 && (guard === null || guard(c))) actions(c)
        })
      }
      const t = catalog.typeId(trigger.thing)
      const isPress = states === 'pressed' && trigger.button === 'left'
      const button = catalog.types[t].button
      return pre((c) => {
        const used = isPress ? c.clicked : -1
        if (c.input.mouse[states][i] !== 1 && used < 0) return
        const pointer = c.input.mouse[states][i] === 1
        // Every instance under the pointer, top to bottom of the list.
        const world = c.world
        const list = world.lists[t]
        const count = world.counts[t]
        for (let k = 0; k < count; k++) {
          const id = list[k]
          if (world.removing[id] === 1) continue
          if (button && world.opacity[id] === 0) continue
          if (id === used || (pointer && isUnderPointer(c, id))) withBinding(c, t, id, guard, actions)
        }
      })
    }
    case 'pad': {
      const i = padIndex(trigger.pad, trigger.button)
      const guard = trigger.guard ? lowerCondition(trigger.guard, catalog) : null
      const field = trigger.state
      return pre((c) => {
        if (c.input.pads[field][i] === 1 && (guard === null || guard(c))) actions(c)
      })
    }
    case 'control': {
      const i = catalog.controlId(trigger.name)
      const guard = trigger.guard ? lowerCondition(trigger.guard, catalog) : null
      const field = trigger.state
      return pre((c) => {
        if (c.controls[field][i] === 1 && (guard === null || guard(c))) actions(c)
      })
    }
    case 'every': {
      const period = secondsToTicks(trigger.seconds)
      const guard = trigger.guard ? lowerCondition(trigger.guard, catalog) : null
      return pre((c) => {
        const tick = clock(c)
        if (tick > 0 && tick % period === 0 && (guard === null || guard(c))) actions(c)
      })
    }
    case 'after': {
      const at = secondsToTicks(trigger.seconds)
      const guard = trigger.guard ? lowerCondition(trigger.guard, catalog) : null
      return pre((c) => {
        if (clock(c) === at && (guard === null || guard(c))) actions(c)
      })
    }
    case 'while': {
      const type = conditionSubject(trigger.condition, catalog)
      return pre(perCopy(type, checkThen(trigger.condition, actions, null, catalog)))
    }
    case 'changes': {
      const value = lowerExpr(trigger.value, catalog)
      const guard = trigger.guard ? lowerCondition(trigger.guard, catalog) : null
      const type = exprSubject(trigger.value, catalog)
      if (type < 0) {
        let last = Number.NaN
        return pre(
          (c) => {
            const now = value(c)
            const changed = now !== last && !Number.isNaN(last)
            last = now
            if (changed && (guard === null || guard(c))) actions(c)
          },
          () => {
            last = Number.NaN
          },
        )
      }
      const seen = new Seen()
      let last = new Float64Array(256)
      /** @param {RuleContext} c */
      const one = (c) => {
        const id = c.bound[type]
        const now = value(c)
        const changed = seen.get(c.world, id) && now !== last[id]
        seen.set(c.world, id, true)
        last[id] = now
        if (changed && (guard === null || guard(c))) actions(c)
      }
      return pre(
        (c) => {
          const world = c.world
          if (last.length < world.capacity) {
            const bigger = new Float64Array(world.capacity)
            bigger.set(last)
            last = bigger
          }
          eachBound(c, type, one)
        },
        () => seen.clear(),
      )
    }
    case 'lands':
    case 'bumps': {
      const t = catalog.typeId(trigger.thing)
      const guard = trigger.guard ? lowerCondition(trigger.guard, catalog) : null
      const sides = trigger.kind === 'lands' ? 0 : trigger.side === 'wall' ? 3 : trigger.side === 'ceiling' ? 4 : 7
      const ground = trigger.kind === 'lands' || trigger.side === 'any'
      return post((c) => {
        const world = c.world
        const list = world.lists[t]
        const count = world.counts[t]
        for (let i = 0; i < count; i++) {
          const id = list[i]
          if (world.removing[id] === 1) continue
          if ((world.hits[id] & ~world.wasHits[id] & sides) !== 0 || (ground && world.landed[id] === 1)) {
            withBinding(c, t, id, guard, actions)
          }
        }
      })
    }
    case 'room': {
      const room = trigger.room === null ? -1 : catalog.roomId(trigger.room)
      const guard = trigger.guard ? lowerCondition(trigger.guard, catalog) : null
      const starts = trigger.change === 'starts'
      return {
        ...pre((c) => {
          if (c.room < 0 || (room >= 0 && c.room !== room)) return
          if (c.roomEnds === starts || (starts && c.tick !== c.roomStart)) return
          if (guard === null || guard(c)) actions(c)
        }),
        ends: !starts,
      }
    }
    case 'condition': {
      const type = conditionSubject(trigger.condition, catalog, true)
      if (type >= 0) {
        // About a number every copy has: each copy starts the rule on its own.
        const seen = new Seen()
        const now = { is: false }
        const check = checkThen(
          trigger.condition,
          (c) => {
            now.is = true
            if (!seen.get(c.world, c.bound[type])) actions(c)
          },
          null,
          catalog,
        )
        /** @param {RuleContext} c */
        const one = (c) => {
          const id = c.bound[type]
          now.is = false
          check(c)
          seen.set(c.world, id, now.is)
        }
        return pre(
          (c) => eachBound(c, type, one),
          () => seen.clear(),
        )
      }
      const condition = lowerCondition(trigger.condition, catalog)
      let was = false
      return pre(
        (c) => {
          const now = condition(c)
          if (now && !was) actions(c)
          was = now
        },
        () => {
          was = false
        },
      )
    }
    case 'touch': {
      const a = catalog.typeId(trigger.a)
      const b = catalog.typeId(trigger.b)
      const guard = trigger.guard ? lowerCondition(trigger.guard, catalog) : null
      // For `coin touches coin`, the second one is `the other coin`.
      const second = a === b ? b + catalog.types.length : b
      /** @type {PairHandler} */
      const handler = (c, idA, idB) => {
        const previousA = c.bound[a]
        const previousB = c.bound[second]
        c.bound[a] = idA
        c.bound[second] = idB
        if (guard === null || guard(c)) actions(c)
        c.bound[second] = previousB
        c.bound[a] = previousA
      }
      return post((c) => touches.forEachPair(c, a, b, handler))
    }
    case 'touchTile': {
      const t = catalog.typeId(trigger.thing)
      const nameId = trigger.tile === null ? -1 : catalog.tileNameId(trigger.tile, trigger.loc)
      const guard = trigger.guard ? lowerCondition(trigger.guard, catalog) : null
      const table = catalog.tileTable
      /** @type {import('./lower/context.js').RuleContext | null} */
      let active = null
      /** @type {number} */
      let activeId = -1
      /**
       * @param {number} m
       * @param {number} l
       * @param {number} col
       * @param {number} row
       * @param {number} id
       */
      const visit = (m, l, col, row, id) => {
        if (nameId !== -1 && table[id].nameId !== nameId) return false
        const c = /** @type {import('./lower/context.js').RuleContext} */ (active)
        c.hitMap = m
        c.hitLayer = l
        c.hitCol = col
        c.hitRow = row
        withBinding(c, t, activeId, guard, actions)
        c.hitMap = -1
        return c.world.removing[activeId] === 1
      }
      return post((c) => {
        const world = c.world
        const list = world.lists[t]
        const count = world.counts[t]
        active = c
        for (let i = 0; i < count; i++) {
          const id = list[i]
          if (world.removing[id] === 1) continue
          activeId = id
          c.tiles.forEachTouching(world.x[id] + world.boxX[id], world.y[id] + world.boxY[id], world.boxW[id], world.boxH[id], visit)
        }
      })
    }
    case 'stateChange': {
      const guard = trigger.guard ? lowerCondition(trigger.guard, catalog) : null
      machines?.addHook(trigger.thing, trigger.state, trigger.change, actions, guard, catalog)
      return pre(() => {})
    }
    case 'leavesScreen': {
      const t = catalog.typeId(trigger.thing)
      const guard = trigger.guard ? lowerCondition(trigger.guard, catalog) : null
      return post((c) => {
        const world = c.world
        const list = world.lists[t]
        const count = world.counts[t]
        for (let i = 0; i < count; i++) {
          const id = list[i]
          if (world.leftScreen[id] === 1 && world.removing[id] === 0) withBinding(c, t, id, guard, actions)
        }
      })
    }
  }
}

export class RuleSet {
  /** @type {CompiledRule[]} */
  pre
  /** @type {CompiledRule[]} */
  post
  /** @type {CompiledRule[]} */
  all

  /**
   * @param {readonly Rule[]} rules
   * @param {Catalog} catalog
   * @param {TextLayer} text
   * @param {TouchIndex} touches
   * @param {MachineSet | null} [machines] Rules inside states run after the ones outside.
   * @param {number} [room]
   */
  constructor(rules, catalog, text, touches, machines = null, room = -1) {
    this.all = rules.map((r) => compileRule(r, catalog, text, touches, machines, room))
    if (machines && room < 0) this.all.push(...machines.rules)
    this.pre = this.all.filter((r) => !r.post)
    this.post = this.all.filter((r) => r.post)
    this.input = this.pre.filter((r) => r.input)
    this.reviving = this.pre.filter((r) => r.revives)
    this.ending = this.pre.filter((r) => r.ends)
  }

  /** @param {RuleContext} c */
  runPre(c) {
    const rules = this.pre
    for (let i = 0; i < rules.length; i++) rules[i].run(c)
  }

  /**
   * Only some of the rules: `input` while paused, `reviving` after the game stopped, `ending` when a room closes.
   * @param {RuleContext} c
   * @param {readonly CompiledRule[]} rules
   */
  run(c, rules) {
    for (let i = 0; i < rules.length; i++) rules[i].run(c)
  }

  /** @param {RuleContext} c */
  runPost(c) {
    const rules = this.post
    for (let i = 0; i < rules.length; i++) rules[i].run(c)
  }

  reset() {
    for (const rule of this.all) rule.reset()
  }
}
