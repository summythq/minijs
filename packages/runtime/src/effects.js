// Everything that happens over time without a rule running every tick: timed
// changes (`set player x to 100 over 2 seconds`), squash and flash on a thing,
// and what the whole picture does (shake, flash, zoom, speed, darkness).
// Only live effects cost anything.

/** @import { Ease, WorldNumber } from '@minijs/lang' */
/** @import { World } from './world.js' */
import { TICKS_PER_SECOND } from './config.js'
import { ANGLE, readProp, writeProp } from './props.js'

/** What a timed change belongs to when it is not a thing. */
export const GLOBAL = -1
export const PICTURE = -2

/** @type {readonly WorldNumber[]} */
export const WORLD_NUMBERS = ['zoom', 'speed', 'darkness']

/** @type {Record<Ease, (t: number) => number>} */
export const EASINGS = {
  steady: (t) => t,
  smooth: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  quick: (t) => 1 - (1 - t) ** 3,
  slow: (t) => t * t * t,
  spring: (t) => (t === 0 || t === 1 ? t : 2 ** (-9 * t) * Math.sin(((t * 8 - 0.75) * 2 * Math.PI) / 3.2) + 1),
  bounce: (t) => {
    const n = 7.5625
    const d = 2.75
    if (t < 1 / d) return n * t * t
    if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75
    if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375
    return n * (t -= 2.625 / d) * t + 0.984375
  },
}

/**
 * @typedef {object} Timed
 * @property {number} key
 * @property {number} id Instance, GLOBAL or PICTURE.
 * @property {number} serial
 * @property {number} code Prop code, variable slot, or place in WORLD_NUMBERS.
 * @property {number} from
 * @property {number} to
 * @property {number} tick
 * @property {number} ticks
 * @property {(t: number) => number} ease
 */

/** @param {number} id @param {number} code */
const keyOf = (id, code) => (id >= 0 ? id * 256 + code : id * 4096 - code)

export class Effects {
  zoom = 1
  speed = 1
  darkness = 0
  /** The numbers a new game or room goes back to. */
  baseDarkness = 0

  shakeSize = 0
  shakeTick = 0
  shakeTicks = 0

  flashColor = 'white'
  flashTick = 0
  flashTicks = 0

  /** Colors things have flashed in; the world stores a place in this list. @type {string[]} */
  colors = []

  /** @type {Timed[]} */
  timed = []
  /** @type {Map<number, Timed>} */
  byKey = new Map()
  /** For people who asked their computer for less motion: no shaking, softer flashes. */
  calm = false
  /** True while any thing is squashed or flashing. */
  busy = false

  /** Back to how a game starts. */
  clear() {
    this.zoom = 1
    this.speed = 1
    this.darkness = this.baseDarkness
    this.shakeTicks = 0
    this.flashTicks = 0
    this.timed.length = 0
    this.byKey.clear()
    this.busy = false
  }

  /** @param {number} index @returns {number} */
  readWorld(index) {
    return index === 0 ? this.zoom : index === 1 ? this.speed : this.darkness
  }

  /** @param {number} index @param {number} value */
  writeWorld(index, value) {
    if (index === 0) this.zoom = Math.max(0.1, Math.min(20, value))
    else if (index === 1) this.speed = Math.max(0.05, Math.min(5, value))
    else this.darkness = Math.max(0, Math.min(100, value))
  }

  /**
   * Start changing a number over time. Asking again for the same end does not start it over,
   * so it can sit in an `always` rule.
   * @param {World} world
   * @param {Float64Array} vars
   * @param {number} id
   * @param {number} code
   * @param {number} value
   * @param {0 | 1 | -1} relative
   * @param {number} seconds
   * @param {Ease} ease
   */
  change(world, vars, id, code, value, relative, seconds, ease) {
    const from = this.read(world, vars, id, code)
    let to = relative === 0 ? value : from + relative * value
    if (id >= 0 && code === ANGLE && relative === 0) {
      // Turn the short way around.
      to = from + ((((to - from) % 360) + 540) % 360) - 180
    }
    const ticks = Math.max(1, Math.round(seconds * TICKS_PER_SECOND))
    const key = keyOf(id, code)
    const serial = id >= 0 ? world.serial[id] : 0
    const running = this.byKey.get(key)
    if (running !== undefined) {
      if (running.serial === serial && relative === 0 && Math.abs(running.to - to) < 1e-6) return
      Object.assign(running, { serial, from, to, tick: 0, ticks, ease: EASINGS[ease] })
      return
    }
    const timed = { key, id, serial, code, from, to, tick: 0, ticks, ease: EASINGS[ease] }
    this.timed.push(timed)
    this.byKey.set(key, timed)
  }

  /**
   * A plain `set` wins over a change that is still going.
   * @param {number} id
   * @param {number} code
   */
  cancel(id, code) {
    if (this.timed.length === 0) return
    const running = this.byKey.get(keyOf(id, code))
    if (running !== undefined) running.ticks = 0
  }

  /**
   * @param {number} size
   * @param {number} seconds
   */
  shake(size, seconds) {
    this.shakeSize = Math.max(0, size)
    this.shakeTick = 0
    this.shakeTicks = Math.max(1, Math.round(seconds * TICKS_PER_SECOND))
  }

  /**
   * @param {string} color
   * @param {number} seconds
   */
  flash(color, seconds) {
    this.flashColor = color
    this.flashTick = 0
    this.flashTicks = Math.max(1, Math.round(seconds * TICKS_PER_SECOND))
  }

  /** @param {string} color @returns {number} */
  colorId(color) {
    const at = this.colors.indexOf(color)
    return at >= 0 ? at : this.colors.push(color) - 1
  }

  /**
   * One tick of every timed change. Runs before the rules.
   * @param {World} world
   * @param {Float64Array} vars
   */
  step(world, vars) {
    let write = 0
    for (let i = 0; i < this.timed.length; i++) {
      const t = this.timed[i]
      const gone = t.id >= 0 && (world.alive[t.id] !== 1 || world.serial[t.id] !== t.serial)
      if (!gone && t.ticks > 0) {
        // Coming back from slow motion takes as long as it says, not slow motion long.
      t.tick += t.id === PICTURE && t.code === 1 ? 1 / this.speed : 1
        const done = t.tick >= t.ticks
        this.write(world, vars, t.id, t.code, done ? t.to : t.from + (t.to - t.from) * t.ease(t.tick / t.ticks))
        if (!done) {
          this.timed[write++] = t
          continue
        }
      }
      this.byKey.delete(t.key)
    }
    this.timed.length = write
  }

  /**
   * Squash, flashes and shake: only about looks, so they run last.
   * @param {World} world
   */
  stepLooks(world) {
    if (this.shakeTicks > 0 && ++this.shakeTick >= this.shakeTicks) this.shakeTicks = 0
    if (this.flashTicks > 0 && ++this.flashTick >= this.flashTicks) this.flashTicks = 0
    if (!this.busy) return
    let busy = false
    for (let t = 0; t < world.lists.length; t++) {
      const list = world.lists[t]
      const count = world.counts[t]
      for (let i = 0; i < count; i++) {
        const id = list[i]
        if (world.flash[id] > 0) {
          world.flash[id]--
          busy = true
        }
        if (world.squash[id] === 0 && world.squashV[id] === 0) continue
        // A soft spring: it comes back, goes a little too far, and settles.
        world.squashV[id] = (world.squashV[id] - world.squash[id] * 0.16) * 0.8
        world.squash[id] += world.squashV[id]
        if (Math.abs(world.squash[id]) < 0.3 && Math.abs(world.squashV[id]) < 0.3) {
          world.squash[id] = 0
          world.squashV[id] = 0
        }
        busy = true
      }
    }
    this.busy = busy
  }

  /** @param {World} world @param {Float64Array} vars @param {number} id @param {number} code @returns {number} */
  read(world, vars, id, code) {
    if (id >= 0) return readProp(world, id, code)
    return id === GLOBAL ? vars[code] : this.readWorld(code)
  }

  /** @param {World} world @param {Float64Array} vars @param {number} id @param {number} code @param {number} value */
  write(world, vars, id, code, value) {
    if (id >= 0) writeProp(world, id, code, value)
    else if (id === GLOBAL) vars[code] = value
    else this.writeWorld(code, value)
  }
}
