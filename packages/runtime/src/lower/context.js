// RuleContext is the single mutable object every lowered closure receives.
// It holds the world, variables, input, camera, text, and instance bindings.

/** @import { MiniError } from '@minijs/lang' */
/** @import { Catalog } from '../catalog.js' */
/** @import { Input } from '../input.js' */
/** @import { ControlState } from '../controls.js' */
/** @import { TextLayer } from '../text.js' */
/** @import { World } from '../world.js' */
/** @import { TileWorld } from '../tiles/tile-world.js' */
/** @import { ParticleSystem } from '../particles.js' */
/** @import { MachineSet } from '../machines.js' */
/** @import { AudioOutput } from '../audio/output.js' */

/**
 * @typedef {object} Camera
 * @property {number} x
 * @property {number} y
 * @property {number} prevX
 * @property {number} prevY
 */

/**
 * @typedef {object} Control
 * @property {() => void} stop
 * @property {() => void} restart
 * @property {(error: MiniError) => void} error
 * @property {(text: string) => void} log
 * @property {(name: string) => void} switchTilemap
 * @property {(room: number, again: boolean, cover: 'fade' | 'circle' | null, color: string) => void} goToRoom -1 is the next one.
 * @property {(on: boolean, seconds: number) => void} pause 0 seconds is until it is resumed.
 * @property {(id: number) => boolean} isOutside
 * @property {() => void} tooMany
 */

/** @import { Effects } from '../effects.js' */
/** @import { Waits } from '../waits.js' */
/** @import { Paths } from '../paths.js' */

/** In `bound`: this name is about a thing that no longer exists. */
export const GONE = -2

/** @typedef {(c: RuleContext) => number} NumFn */
/** @typedef {(c: RuleContext) => boolean} BoolFn */
/** @typedef {(c: RuleContext) => void} ActionFn */
/** @typedef {(c: RuleContext, id: number) => void} InstanceFn */

export class RuleContext {
  /** @type {World} */
  world
  /** @type {Float64Array} */
  vars
  tick = 0
  /** @type {Catalog} */
  catalog
  /** @type {Input} */
  input
  /** @type {ControlState} */
  controls
  /** @type {Camera} */
  camera
  /** @type {TextLayer} */
  text
  /** @type {number} */
  screenWidth
  /** @type {number} */
  screenHeight
  /** @type {() => number} */
  random
  /** @type {Control} */
  control
  /**
   * Per type: instance bound by the current trigger (touch, click on, leaves screen), or -1.
   * @type {Int32Array}
   */
  bound
  /**
   * Per type: instance an action is currently applied to, or -1.
   * @type {Int32Array}
   */
  current
  /** @type {TileWorld} */
  tiles
  /** @type {ParticleSystem} */
  particles
  /** @type {MachineSet} */
  machines
  /** @type {AudioOutput} */
  audio
  /** The tile a `touches ... tile` rule is looking at. Map -1 means none. */
  hitMap = -1
  hitLayer = 0
  hitCol = 0
  hitRow = 0
  /** Where the last place was, or how far to go. */
  px = 0
  py = 0
  /** Per name: what the last `is touching` found. @type {Int32Array} */
  found
  /** The room that is open, or -1. */
  room = -1
  roomStart = 0
  /** True while rules of a room run. */
  inRoom = false
  /** True while `when room ends` rules run. */
  roomEnds = false
  paused = false
  /** The button that was just used, or -1. */
  clicked = -1

  /** @param {{ world: World; catalog: Catalog; vars: Float64Array; input: Input; controls: ControlState; camera: Camera; text: TextLayer; screenWidth: number; screenHeight: number; random: () => number; control: Control; tiles: TileWorld; particles: ParticleSystem; machines: MachineSet; audio: AudioOutput; effects: Effects; waits: Waits; paths: Paths }} options */
  constructor(options) {
    this.world = options.world
    this.catalog = options.catalog
    this.vars = options.vars
    this.input = options.input
    this.controls = options.controls
    this.camera = options.camera
    this.text = options.text
    this.screenWidth = options.screenWidth
    this.screenHeight = options.screenHeight
    this.random = options.random
    this.control = options.control
    this.tiles = options.tiles
    this.particles = options.particles
    this.machines = options.machines
    this.audio = options.audio
    this.effects = options.effects
    this.waits = options.waits
    this.paths = options.paths
    // Every type twice: the second half is for `the other ...`.
    this.bound = new Int32Array(options.catalog.typeCount * 2).fill(-1)
    this.current = new Int32Array(options.catalog.typeCount * 2).fill(-1)
    this.found = new Int32Array(options.catalog.typeCount * 2).fill(-1)
  }

  /**
   * The instance a thing name refers to right now: bound, else current, else first live, else -1.
   * @param {number} typeId
   * @returns {number}
   */
  resolve(typeId) {
    const bound = this.bound[typeId]
    if (bound >= 0) return bound
    if (bound === GONE) return -1
    const current = this.current[typeId]
    if (current >= 0) return current
    if (typeId >= this.catalog.types.length) return -1
    return this.world.first(typeId)
  }
}

/**
 * Run `fn` on the bound instance of a type, or on every live instance when unbound.
 * @param {number} typeId
 * @param {InstanceFn} fn
 * @returns {ActionFn}
 */
export function eachTarget(typeId, fn) {
  return (c) => {
    const bound = c.bound[typeId]
    if (bound >= 0) {
      runOn(c, typeId, bound, fn)
      return
    }
    if (bound === GONE || typeId >= c.catalog.types.length) return
    const world = c.world
    const list = world.lists[typeId]
    const count = world.counts[typeId]
    for (let i = 0; i < count; i++) {
      const id = list[i]
      if (world.removing[id] === 0) runOn(c, typeId, id, fn)
    }
  }
}

/**
 * @param {RuleContext} c
 * @param {number} typeId
 * @param {number} id
 * @param {InstanceFn} fn
 */
function runOn(c, typeId, id, fn) {
  const previous = c.current[typeId]
  c.current[typeId] = id
  fn(c, id)
  c.current[typeId] = previous
}

/**
 * Live instance of a type under the pointer (world coordinates), or -1.
 * @param {RuleContext} c
 * @param {number} typeId
 * @returns {number}
 */
export function instanceUnderPointer(c, typeId) {
  const world = c.world
  const list = world.lists[typeId]
  const count = world.counts[typeId]
  for (let i = 0; i < count; i++) {
    const id = list[i]
    if (world.removing[id] === 1) continue
    if (isUnderPointer(c, id)) return id
  }
  return -1
}

/**
 * Where the pointer is in the world, for something that scrolls this much with the camera.
 * @param {RuleContext} c
 * @param {number} [scroll] 0 for things that stay on the screen.
 * @returns {number}
 */
export function pointerX(c, scroll = 1) {
  const zoom = scroll === 0 ? 1 : c.effects.zoom
  if (zoom === 1) return c.input.mouseX + c.camera.x * scroll
  return (c.input.mouseX - c.screenWidth / 2) / zoom + c.screenWidth / 2 + c.camera.x * scroll
}

/**
 * @param {RuleContext} c
 * @param {number} [scroll]
 * @returns {number}
 */
export function pointerY(c, scroll = 1) {
  const zoom = scroll === 0 ? 1 : c.effects.zoom
  if (zoom === 1) return c.input.mouseY + c.camera.y * scroll
  return (c.input.mouseY - c.screenHeight / 2) / zoom + c.screenHeight / 2 + c.camera.y * scroll
}

/**
 * @param {RuleContext} c
 * @param {number} id
 * @returns {boolean}
 */
export function isUnderPointer(c, id) {
  const world = c.world
  const type = c.catalog.types[world.type[id]]
  const px = pointerX(c, type.scroll)
  const py = pointerY(c, type.scroll)
  const x = world.x[id]
  const y = world.y[id]
  return px >= x && px <= x + world.w[id] && py >= y && py <= y + world.h[id]
}
