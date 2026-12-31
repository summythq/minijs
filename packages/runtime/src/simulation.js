// Simulation: the headless heart of the engine. Owns world, variables, text,
// rules and physics, and advances exactly one fixed tick per tick() call.
// Has no knowledge of canvas, requestAnimationFrame, or the DOM.

/** @import { MiniError, Program } from '@minijs/lang' */
import { miniError } from '@minijs/lang'
/** @import { AssetLoader, LoadedImage } from './assets.js' */
import { loadImages, StaticAssetLoader } from './assets.js'
/** @import { AudioOutput } from './audio/output.js' */
import { NullAudio } from './audio/output.js'
import { Catalog } from './catalog.js'
import { TouchIndex } from './collide.js'
import { CELL_SIZE, TICKS_PER_SECOND } from './config.js'
import { ControlState } from './controls.js'
import { Effects } from './effects.js'
import { padIndex, keyIndex } from './input.js'
import { isUnderPointer } from './lower/context.js'
import { Paths } from './paths.js'
/** @import { SaveStore } from './saves.js' */
import { Waits } from './waits.js'
/** @import { GameData } from './game-data.js' */
import { emptyGameData, loadGameData } from './game-data.js'
import { Input } from './input.js'
/** @import { Camera } from './lower/context.js' */
import { RuleContext } from './lower/context.js'
import { MachineSet } from './machines.js'
import { ParticleSystem } from './particles.js'
import { Physics } from './physics.js'
import { RuleSet } from './rules.js'
import { SpatialHash } from './spatial-hash.js'
import { TextLayer } from './text.js'
import { TileWorld } from './tiles/tile-world.js'
import { World } from './world.js'

/**
 * @typedef {object} SimulationOptions
 * @property {Input} [input]
 * @property {AssetLoader} [assets]
 * @property {() => number} [random] Random source in [0, 1). Defaults to Math.random. Inject for deterministic tests.
 * @property {(error: MiniError) => void} [onError]
 * @property {() => void} [onStop]
 * @property {(text: string, tick: number) => void} [onLog] Receives `log "..."` lines.
 * @property {AudioOutput} [audio] Where sound goes. Silent by default.
 * @property {SaveStore} [saves] Where numbers that are `saved` are kept. Forgotten without one.
 * @property {() => void} [onRestart] The game goes on after `stop game`.
 * @property {GameData} [data] Already-loaded tile maps, sounds and particle effects.
 */

/**
 * Plain snapshot of one instance, for tests and tools. Not used by the hot loop.
 * @typedef {object} InstanceView
 * @property {number} id
 * @property {number} x
 * @property {number} y
 * @property {number} vx
 * @property {number} vy
 * @property {number} width
 * @property {number} height
 * @property {boolean} onGround
 * @property {string | null} animation
 * @property {number} angle
 * @property {number} scale
 * @property {number} opacity
 * @property {'left' | 'right'} facing
 * @property {Record<string, number>} numbers What it `has`.
 */

const TAB = keyIndex('tab')
const ENTER = keyIndex('enter')
const PAD_START = padIndex(1, 'start')
const PAD_UP = padIndex(1, 'up')
const PAD_DOWN = padIndex(1, 'down')
const PAD_LEFT = padIndex(1, 'left')
const PAD_RIGHT = padIndex(1, 'right')

/** Ticks for a room to close and open again behind a cover. */
const COVER_CLOSE = 20
const COVER_OPEN = 24
/** The camera covers this much of the distance each tick with `follows smoothly`. */
const CAMERA_EASE = 0.12

/**
 * @typedef {object} RoomChange
 * @property {number} to
 * @property {'fade' | 'circle' | null} cover
 * @property {string} color
 */

export class Simulation {
  /** @type {Program} */
  program
  /** @type {Catalog} */
  catalog
  /** @type {Input} */
  input
  text = new TextLayer()
  /** @type {Camera} */
  camera = { x: 0, y: 0, prevX: 0, prevY: 0 }
  /** @type {MiniError[]} */
  errors = []

  /** @type {World} */
  world
  /** @type {Float64Array} */
  vars
  /** Ticks since start or last restart. */
  tickCount = 0
  stopped = false

  /** @type {RuleSet} */
  rules
  /** @type {Physics} */
  physics
  /** @type {TouchIndex} */
  touches
  /** @type {RuleContext} */
  context
  /** @type {((error: MiniError) => void) | null} */
  onError
  /** @type {(() => void) | null} */
  onStop
  /** @type {((text: string, tick: number) => void) | null} */
  onLog
  /** @type {ControlState} */
  controls
  restartRequested = false
  stopRequested = false
  /** @type {TileWorld} */
  tiles
  /** @type {ParticleSystem} */
  particles
  /** @type {MachineSet} */
  machines
  /** @type {AudioOutput} */
  audio
  /** @type {string | null} */
  pendingSwitch = null
  /** @type {Set<string>} */
  reportedThings = new Set()
  effects = new Effects()
  waits = new Waits()
  paused = false
  /** Ticks left of `pause game for 0.1 seconds`. 0 is until it is resumed. */
  pausedTicks = 0
  /** Stopped from outside, so nothing in the game may start it again. */
  ended = false
  /** Rules of each room. @type {RuleSet[]} */
  roomRules = []
  /** The texts each room shows: slots from, up to. @type {Array<[number, number]>} */
  roomTexts = []
  /** @type {RoomChange | null} */
  pendingRoom = null
  /** How far the picture is covered, 0 to 1. */
  covered = 0
  /** @type {'fade' | 'circle'} */
  coverKind = 'fade'
  coverColor = 'black'
  /** Above 0 while closing. */
  closing = 0
  /** The button the keyboard or gamepad is on, or -1. */
  focused = -1
  /** What the open room, or the game, looks and works like. */
  background = 'black'
  gravity = 0
  /** @type {{ x1: number; y1: number; x2: number; y2: number } | null} */
  cameraBounds = null
  /** @type {number[]} */
  savedSlots = []

  /**
   * Load assets, then build. Asset load errors are recorded, never thrown.
   * @param {Program} program
   * @param {SimulationOptions} [options={}]
   * @returns {Promise<Simulation>}
   */
  static async create(program, options = {}) {
    const loader = options.assets ?? new StaticAssetLoader()
    const { images, errors } = await loadImages(program, loader)
    const { data, errors: dataErrors } = await loadGameData(program, loader)
    const audioErrors = options.audio ? await options.audio.prepare(data) : []
    const sim = new Simulation(program, images, { ...options, data })
    for (const error of [...errors, ...dataErrors, ...audioErrors]) sim.reportError(error)
    return sim
  }

  /**
   * Build synchronously from already-loaded images.
   * @param {Program} program
   * @param {ReadonlyMap<string, LoadedImage>} images
   * @param {SimulationOptions} [options={}]
   */
  constructor(program, images, options = {}) {
    this.program = program
    const data = options.data ?? emptyGameData()
    this.images = images
    this.catalog = new Catalog(program, images, data)
    this.audio = options.audio ?? new NullAudio()
    this.input = options.input ?? new Input()
    this.onError = options.onError ?? null
    this.onStop = options.onStop ?? null
    this.onLog = options.onLog ?? null
    this.onRestart = options.onRestart ?? null
    this.saves = options.saves ?? null
    this.effects.baseDarkness = program.game.darkness ?? 0
    this.paths = new Paths(this.catalog)
    program.vars.forEach((v, i) => {
      if (v.saved) this.savedSlots.push(i)
    })
    this.controls = new ControlState(program.controls ?? [])
    this.world = new World(this.catalog)
    this.vars = new Float64Array(this.catalog.varInitial)
    this.touches = new TouchIndex(this.catalog)
    this.physics = new Physics(this.catalog, new SpatialHash(CELL_SIZE))
    this.tiles = new TileWorld(this.catalog)
    this.physics.tiles = this.tiles
    this.particles = new ParticleSystem([...data.particles.values()])
    this.machines = new MachineSet(this.catalog)
    this.context = new RuleContext({
      world: this.world,
      catalog: this.catalog,
      vars: this.vars,
      input: this.input,
      controls: this.controls,
      camera: this.camera,
      text: this.text,
      screenWidth: program.game.width,
      screenHeight: program.game.height,
      random: options.random ?? Math.random,
      tiles: this.tiles,
      particles: this.particles,
      machines: this.machines,
      audio: this.audio,
      effects: this.effects,
      waits: this.waits,
      paths: this.paths,
      control: {
        stop: () => {
          this.stopRequested = true
        },
        restart: () => {
          this.restartRequested = true
        },
        error: (error) => this.reportError(error),
        log: (text) => this.onLog?.(text, this.tickCount),
        switchTilemap: (name) => {
          this.pendingSwitch = name
        },
        goToRoom: (room, again, cover, color) => {
          const count = this.roomRules.length
          this.pendingRoom ??= { to: again ? this.room : room < 0 ? (this.room + 1) % count : room, cover, color }
        },
        pause: (on, seconds) => {
          this.paused = on
          this.pausedTicks = on && seconds > 0 ? Math.max(1, Math.round(seconds * TICKS_PER_SECOND)) : 0
          this.context.paused = on
        },
        isOutside: (id) => this.isOutside(id),
        tooMany: () => this.tooMany(),
      },
    })
    this.machines.compile(this.catalog, this.text, this.touches)
    this.rules = new RuleSet(program.rules, this.catalog, this.text, this.touches, this.machines)
    ;(program.rooms ?? []).forEach((room, i) => {
      const first = this.text.slots.length
      this.roomRules.push(new RuleSet(room.rules, this.catalog, this.text, this.touches, this.machines, i))
      this.roomTexts.push([first, this.text.slots.length])
    })
    this.loadSaved()
    for (const problem of this.catalog.problems) this.reportError(problem)
    this.populate()
  }

  /** Advance one fixed tick (1/60 s). Does nothing while stopped. */
  tick() {
    if (this.stopped && !this.listening) return
    const world = this.world
    const c = this.context

    this.input.snapshot()
    this.controls.update(this.input)
    world.prevX.set(world.x)
    world.prevY.set(world.y)
    world.prevAngle.set(world.angle)
    this.camera.prevX = this.camera.x
    this.camera.prevY = this.camera.y
    c.tick = this.tickCount
    if (this.catalog.buttonTypes.length > 0) this.updateButtons()

    if (this.closing > 0) {
      this.closing--
      this.covered = 1 - this.closing / COVER_CLOSE
      if (this.closing === 0) this.openPending()
      return
    }
    if (this.stopped || this.paused) {
      this.tickQuietly()
      return
    }
    if (this.covered > 0) this.covered = Math.max(0, this.covered - 1 / COVER_OPEN)

    this.machines.enterNew(c)
    this.waits.step(c)
    this.effects.step(world, this.vars)
    this.rules.runPre(c)
    const room = this.room < 0 ? null : this.roomRules[this.room]
    if (room !== null) {
      c.inRoom = true
      room.runPre(c)
      c.inRoom = false
    }
    this.machines.step(c)
    this.physics.step(world, this.gravity)
    this.applyEdges()
    this.updateCamera()
    this.updateOffscreen()
    if (this.touches.active) this.touches.build(world)
    this.rules.runPost(c)
    if (room !== null) {
      c.inRoom = true
      room.runPost(c)
      c.inRoom = false
    }

    if (!world.flush()) this.tooMany()
    this.markSpawnedOffscreen()
    this.advanceAnimations()
    this.particles.step(world, this.camera, this.program.game.width, this.program.game.height)
    this.effects.stepLooks(world)
    this.text.step()
    if (this.pendingSwitch !== null) this.applySwitch(this.pendingSwitch)
    this.tickCount++
    this.finishTick()
  }

  /**
   * A paused or stopped game still hears keys, clicks and buttons, so it can go on or start over.
   * @private
   */
  tickQuietly() {
    const c = this.context
    if (this.stopped) {
      this.rules.run(c, this.rules.reviving)
      this.runRoomRules((r) => r.reviving)
    } else {
      if (this.pausedTicks > 0 && --this.pausedTicks === 0) c.control.pause(false, 0)
      this.rules.run(c, this.rules.input)
      this.runRoomRules((r) => r.input)
      this.text.step()
    }
    if (!this.world.flush()) this.tooMany()
    this.stopRequested = this.stopRequested && !this.stopped
    this.finishTick()
  }

  /** @param {(r: RuleSet) => readonly import('./rules.js').CompiledRule[]} which @private */
  runRoomRules(which) {
    if (this.room < 0) return
    const rules = this.roomRules[this.room]
    this.context.inRoom = true
    rules.run(this.context, which(rules))
    this.context.inRoom = false
  }

  /** What rules asked for that has to wait until the tick is over. @private */
  finishTick() {
    if (this.savedSlots.length > 0) this.keepSaved()
    if (this.restartRequested) {
      this.goOn()
      this.restart()
      return
    }
    if (this.pendingRoom !== null) {
      this.goOn()
      if (this.pendingRoom.cover === null) this.openPending()
      else {
        this.coverKind = this.pendingRoom.cover
        this.coverColor = this.pendingRoom.color
        this.closing = COVER_CLOSE
      }
    }
    if (this.stopRequested) {
      this.stopRequested = false
      this.stopped = true
      this.onStop?.()
    }
  }

  /** @private */
  goOn() {
    if (!this.stopped) return
    this.stopped = false
    this.onRestart?.()
  }

  /** A stopped game that has a rule or button to start over keeps listening for it. */
  get listening() {
    return this.stopped && !this.ended && (this.rules.reviving.length > 0 || (this.room >= 0 && this.roomRules[this.room].reviving.length > 0))
  }

  /** The open room, or -1 when the game has none. */
  get room() {
    return this.context.room
  }

  /** @private */
  tooMany() {
    if (this.stopRequested) return
    this.reportError(
        miniError(
          'too-many-things',
          { line: 1, col: 1 },
          'There are too many things in the game at once, so I stopped it.',
          'Remove things when you are done with them, or make them less often.',
        ),
      )
    this.stopRequested = true
  }

  /** Saved numbers from last time, over the ones they start at. @private */
  loadSaved() {
    if (this.saves === null || this.savedSlots.length === 0) return
    const numbers = this.saves.load()
    for (const slot of this.savedSlots) {
      const value = numbers[this.catalog.varNames[slot]]
      if (typeof value === 'number' && Number.isFinite(value)) this.vars[slot] = value
    }
    this.savedNow = this.savedSlots.map((slot) => this.vars[slot])
  }

  /** @type {number[]} */
  savedNow = []
  savedDirty = false

  /** Store saved numbers when they changed: twice a second at most, and always when the game ends. @private */
  keepSaved() {
    this.savedSlots.forEach((slot, i) => {
      if (this.savedNow[i] === this.vars[slot]) return
      this.savedNow[i] = this.vars[slot]
      this.savedDirty = true
    })
    if (!this.savedDirty || (this.tickCount % 30 !== 0 && !this.stopRequested && !this.restartRequested && !this.stopped)) return
    this.storeSaved()
  }

  /** Store saved numbers right away. Called when the page goes away. */
  storeSaved() {
    if (this.saves === null || !this.savedDirty) return
    this.savedDirty = false
    this.saves.save(Object.fromEntries(this.savedSlots.map((slot) => [this.catalog.varNames[slot], this.vars[slot]])))
  }

  /**
   * Let Tab and the gamepad reach buttons, and Enter or Start use them. A single button needs no choosing.
   * @private
   */
  updateButtons() {
    const { world, input } = this
    const c = this.context
    c.clicked = -1
    const all = []
    for (const type of this.catalog.buttonTypes) {
      for (let i = 0; i < world.counts[type.id]; i++) {
        const id = world.lists[type.id][i]
        if (world.opacity[id] > 0 && world.removing[id] === 0) all.push(id)
      }
    }
    if (!all.includes(this.focused)) this.focused = -1
    if (all.length === 0) return
    const quiet = this.paused || this.stopped
    const forward = input.isPressed(TAB) || (quiet && (input.pads.pressed[PAD_DOWN] === 1 || input.pads.pressed[PAD_RIGHT] === 1))
    const back = quiet && (input.pads.pressed[PAD_UP] === 1 || input.pads.pressed[PAD_LEFT] === 1)
    if (forward || back) {
      const at = all.indexOf(this.focused)
      this.focused = all[(at + (back ? all.length - 1 + (at < 0 ? 1 : 0) : 1)) % all.length]
    }
    const target = this.focused >= 0 ? this.focused : all.length === 1 ? all[0] : -1
    if (target >= 0 && (input.isPressed(ENTER) || input.pads.pressed[PAD_START] === 1)) c.clicked = target
  }

  /** The button under the pointer, or -1. For the hand cursor and how it is drawn. */
  buttonUnderPointer() {
    for (const type of this.catalog.buttonTypes) {
      for (let i = 0; i < this.world.counts[type.id]; i++) {
        const id = this.world.lists[type.id][i]
        if (this.world.opacity[id] > 0 && isUnderPointer(this.context, id)) return id
      }
    }
    return -1
  }

  /** `keep ... on the screen` and `wrap ... around the screen`, after everything moved. @private */
  applyEdges() {
    const world = this.world
    const { width, height } = this.program.game
    for (const type of this.catalog.types) {
      const list = world.lists[type.id]
      for (let i = 0; i < world.counts[type.id]; i++) {
        const id = list[i]
        const how = world.edge[id]
        if (how === 0) continue
        world.edge[id] = 0
        const zoom = type.scroll === 0 ? 1 : this.effects.zoom
        const viewW = width / zoom
        const viewH = height / zoom
        const left = this.camera.x * type.scroll + (width - viewW) / 2
        const top = this.camera.y * type.scroll + (height - viewH) / 2
        const w = world.w[id]
        const h = world.h[id]
        const x = world.x[id]
        const y = world.y[id]
        if (how === 1) {
          const nx = Math.max(left, Math.min(left + viewW - w, x))
          const ny = Math.max(top, Math.min(top + viewH - h, y))
          if (nx !== x) {
            world.x[id] = nx
            // Only turn around when it was heading out.
            if (world.vx[id] > 0 === nx < x) world.vx[id] *= -type.bounce
            world.hits[id] |= nx < x ? 2 : 1
          }
          if (ny !== y) {
            world.y[id] = ny
            if (world.vy[id] > 0 === ny < y) world.vy[id] *= -type.bounce
            if (ny > y) world.hits[id] |= 4
            else {
              world.onGround[id] = 1
              if (world.wasGround[id] === 0) world.landed[id] = 1
            }
          }
          continue
        }
        const nx = x + w < left ? left + viewW : x > left + viewW ? left - w : x
        const ny = y + h < top ? top + viewH : y > top + viewH ? top - h : y
        if (nx !== x) world.x[id] = world.prevX[id] = nx
        if (ny !== y) world.y[id] = world.prevY[id] = ny
      }
    }
  }

  /** Close the open room and open the one that was asked for. @private */
  openPending() {
    const change = /** @type {RoomChange} */ (this.pendingRoom)
    this.pendingRoom = null
    const c = this.context
    const world = this.world
    if (this.room >= 0) {
      c.roomEnds = true
      this.rules.run(c, this.rules.ending)
      this.runRoomRules((r) => r.ending)
      c.roomEnds = false
      this.text.hide(...this.roomTexts[this.room])
    }
    for (let t = 0; t < this.catalog.types.length; t++) {
      for (let i = 0; i < world.counts[t]; i++) {
        const id = world.lists[t][i]
        if (world.keep[id] === 0) world.queueRemove(id)
      }
    }
    // A closing rule may have asked for more: it belongs to the old room too.
    this.pendingRoom = null
    world.spawnQueueCount = 0
    world.flush()
    for (let i = 0; i < world.spawnedCount; i++) world.queueRemove(world.spawned[i])
    world.flush()
    this.waits.clear(true)
    this.particles.clearRoom()
    if (this.paused) c.control.pause(false, 0)
    this.openRoom(change.to)
    this.settle()
  }

  /**
   * @param {number} index
   * @private
   */
  openRoom(index) {
    const c = this.context
    const game = this.program.game
    const room = this.program.rooms?.[index]
    c.room = room ? index : -1
    c.roomStart = this.tickCount
    this.background = room?.background ?? game.background
    this.gravity = room?.gravity ?? game.gravity
    this.cameraBounds = room?.cameraBounds ?? game.cameraBounds
    this.effects.baseDarkness = room?.darkness ?? game.darkness ?? 0
    this.effects.darkness = this.effects.baseDarkness
    this.effects.cancel(-2, 2)
    this.paths.clear()
    if (!room) return
    this.roomRules[index].reset()
    if (room.music !== null) this.audio.playMusic(room.music)
    const inRooms = new Set((this.program.rooms ?? []).flatMap((r) => r.tilemaps))
    this.tiles.maps.forEach((map, i) => {
      if (inRooms.has(map.name)) this.tiles.setVisible(i, room.tilemaps.includes(map.name))
    })
    for (const start of room.starts) this.world.spawn(this.catalog.typeId(start.thing), start.x, start.y)
    this.placeMaps(room.maps)
    this.tiles.maps.forEach((map, i) => {
      if (room.tilemaps.includes(map.name)) this.tiles.placeThings(this.world, i, (thing) => this.unknownPlacedThing(thing))
    })
  }

  /** Reset to the start state: instances, variables, text, timers, condition edges. */
  restart() {
    this.restartRequested = false
    this.stopRequested = false
    this.stopped = false
    this.tickCount = 0
    this.storeSaved()
    const saved = this.savedSlots.map((slot) => this.vars[slot])
    this.world = new World(this.catalog)
    this.context.world = this.world
    this.vars.set(this.catalog.varInitial)
    this.savedSlots.forEach((slot, i) => {
      this.vars[slot] = saved[i]
    })
    this.paused = false
    this.pausedTicks = 0
    this.context.paused = false
    this.pendingRoom = null
    this.closing = 0
    this.covered = 0
    this.focused = -1
    this.waits.clear()
    this.effects.clear()
    this.text.clear()
    this.controls.reset()
    this.rules.reset()
    this.machines.reset()
    this.tiles.reset()
    this.particles.clear()
    this.pendingSwitch = null
    this.audio.stopAll()
    this.populate()
  }

  /** Request a stop from outside (e.g. a Stop button). */
  stop() {
    this.ended = true
    this.storeSaved()
    if (this.stopped) return
    this.stopped = true
    this.onStop?.()
  }

  /**
   * `switch to tilemap`: show only this map. Things the old map placed go, its own things arrive.
   * @param {string} name
   * @private
   */
  applySwitch(name) {
    this.pendingSwitch = null
    const index = this.tiles.mapIndex(name)
    if (index < 0) return
    const world = this.world
    for (let t = 0; t < this.catalog.types.length; t++) {
      const list = world.lists[t]
      for (let i = 0; i < world.counts[t]; i++) {
        if (world.placedBy[list[i]] > 0) world.queueRemove(list[i])
      }
    }
    world.flush()
    this.tiles.maps.forEach((_, i) => this.tiles.setVisible(i, i === index))
    this.tiles.placeThings(world, index, (thing) => this.unknownPlacedThing(thing))
    this.updateCamera(true)
    this.camera.prevX = this.camera.x
    this.camera.prevY = this.camera.y
  }

  /**
   * @param {string} thing
   * @private
   */
  unknownPlacedThing(thing) {
    if (this.reportedThings.has(thing)) return
    this.reportedThings.add(thing)
    const loc = this.program.tilemaps?.[0]?.loc ?? { line: 1, col: 1 }
    this.reportError(
      miniError(
        'file-broken',
        loc,
        `A tile map places a "${thing}", but your game has no thing with that name.`,
        `Add a "thing ${thing}" block, or remove it from the tile map in Studio.`,
      ),
    )
  }

  /** @param {MiniError} error */
  reportError(error) {
    this.errors.push(error)
    this.onError?.(error)
  }

  /**
   * @param {string} name
   * @returns {number}
   */
  getVar(name) {
    return this.vars[this.catalog.varId(name)]
  }

  /**
   * Snapshot of all live instances of a thing, in creation order.
   * @param {string} name
   * @returns {InstanceView[]}
   */
  instancesOf(name) {
    const t = this.catalog.typeId(name)
    const type = this.catalog.types[t]
    const world = this.world
    /** @type {InstanceView[]} */
    const out = []
    for (let i = 0; i < world.counts[t]; i++) {
      const id = world.lists[t][i]
      const anim = world.anim[id]
      out.push({
        id,
        x: world.x[id],
        y: world.y[id],
        vx: world.vx[id],
        vy: world.vy[id],
        width: world.w[id],
        height: world.h[id],
        onGround: world.onGround[id] === 1,
        animation: anim >= 0 ? type.animations[anim].name : null,
        angle: world.angle[id],
        scale: world.scale[id],
        opacity: world.opacity[id],
        facing: world.flip[id] === 1 ? 'left' : 'right',
        numbers: Object.fromEntries([...type.numberIds].map(([own, k]) => [own, world.numbers[id * world.numberCount + k]])),
      })
    }
    return out
  }

  /** @private */
  populate() {
    for (const type of this.catalog.types) {
      for (const start of type.decl.starts) this.world.spawn(type.id, start.x, start.y)
    }
    this.placeMaps(this.program.maps ?? [])
    const inRooms = new Set((this.program.rooms ?? []).flatMap((r) => r.tilemaps))
    this.tiles.maps.forEach((map, index) => {
      if (map.visible && !inRooms.has(map.name)) this.tiles.placeThings(this.world, index, (thing) => this.unknownPlacedThing(thing))
    })
    // What starts outside rooms stays through all of them.
    for (const type of this.catalog.types) {
      for (let i = 0; i < this.world.counts[type.id]; i++) this.world.keep[this.world.lists[type.id][i]] = 1
    }
    this.openRoom(0)
    this.settle()
  }

  /**
   * Maps place their things after the `starts at` ones, row by row, left to right.
   * @param {readonly import('@minijs/lang').MapDecl[]} maps
   * @private
   */
  placeMaps(maps) {
    for (const map of maps) {
      /** @type {Map<string, number>} */
      const letters = new Map(map.legend.map((e) => [e.char, this.catalog.typeId(e.thing)]))
      map.rows.forEach((row, r) => {
        let c = 0
        for (const ch of row.text) {
          const t = letters.get(ch)
          if (t !== undefined) this.world.spawn(t, map.x + c * map.tileW, map.y + r * map.tileH)
          c++
        }
      })
    }
  }

  /** After things were placed: the camera is right there, and what is off the screen did not just leave it. @private */
  settle() {
    this.updateCamera(true)
    this.camera.prevX = this.camera.x
    this.camera.prevY = this.camera.y
    const world = this.world
    for (const t of this.catalog.leaveTypes) {
      for (let i = 0; i < world.counts[t]; i++) {
        const id = world.lists[t][i]
        world.offscreen[id] = this.isOutside(id) ? 1 : 0
      }
    }
  }

  /**
   * @param {boolean} [now] Be there at once, even when it follows smoothly.
   * @private
   */
  updateCamera(now = false) {
    const t = this.catalog.cameraType
    if (t < 0) return
    const id = this.world.first(t)
    if (id < 0) return
    const world = this.world
    const { width, height } = this.program.game
    const cameraBounds = this.cameraBounds
    // Zoomed in, less of the world is visible around the same middle.
    const viewW = width / this.effects.zoom
    const viewH = height / this.effects.zoom
    // A tile map keeps the camera inside itself, unless the game says otherwise.
    const map = cameraBounds ? null : this.tiles.firstVisible()
    let x = world.x[id] + world.w[id] / 2 - width / 2
    let y = world.y[id] + world.h[id] / 2 - height / 2
    const b = cameraBounds ?? (map ? { x1: map.x, y1: map.y, x2: map.x + map.width * map.tileW, y2: map.y + map.height * map.tileH } : null)
    if (b) {
      // Keep the view inside the area; if the area is smaller than the screen, center it.
      const inX = (width - viewW) / 2
      const inY = (height - viewH) / 2
      x = b.x2 - b.x1 <= viewW ? (b.x1 + b.x2 - width) / 2 : Math.min(Math.max(x, b.x1 - inX), b.x2 - viewW - inX)
      y = b.y2 - b.y1 <= viewH ? (b.y1 + b.y2 - height) / 2 : Math.min(Math.max(y, b.y1 - inY), b.y2 - viewH - inY)
    }
    if (this.program.game.cameraSmooth && !now) {
      x = this.camera.x + (x - this.camera.x) * CAMERA_EASE
      y = this.camera.y + (y - this.camera.y) * CAMERA_EASE
    }
    this.camera.x = x
    this.camera.y = y
  }

  /**
   * @param {number} id
   * @returns {boolean}
   * @private
   */
  isOutside(id) {
    const world = this.world
    const { width, height } = this.program.game
    const scroll = this.catalog.types[world.type[id]].scroll
    const zoom = scroll === 0 ? 1 : this.effects.zoom
    const viewW = width / zoom
    const viewH = height / zoom
    const left = this.camera.x * scroll + (width - viewW) / 2
    const top = this.camera.y * scroll + (height - viewH) / 2
    const x = world.x[id]
    const y = world.y[id]
    return x + world.w[id] < left || x > left + viewW || y + world.h[id] < top || y > top + viewH
  }

  /** @private */
  updateOffscreen() {
    const world = this.world
    for (const t of this.catalog.leaveTypes) {
      const list = world.lists[t]
      const count = world.counts[t]
      for (let i = 0; i < count; i++) {
        const id = list[i]
        const outside = this.isOutside(id) ? 1 : 0
        world.leftScreen[id] = outside === 1 && world.offscreen[id] === 0 ? 1 : 0
        world.offscreen[id] = outside
      }
    }
  }

  /**
   * New instances start with their current on/off screen state, so spawning offscreen does not count as leaving.
   * @private
   */
  markSpawnedOffscreen() {
    const world = this.world
    for (let i = 0; i < world.spawnedCount; i++) {
      const id = world.spawned[i]
      world.offscreen[id] = this.isOutside(id) ? 1 : 0
    }
  }

  /** @private */
  advanceAnimations() {
    const world = this.world
    for (let t = 0; t < this.catalog.types.length; t++) {
      const list = world.lists[t]
      const count = world.counts[t]
      const type = this.catalog.types[t]
      const moves = type.moves
      for (let i = 0; i < count; i++) {
        const id = list[i]
        world.animTicks[id]++
        if (moves !== null && world.look[id] === type.baseLook) this.animate(id, type, moves)
      }
    }
  }

  /**
   * `animates itself`: pick the animation and the side it faces from how it just moved.
   * @param {number} id
   * @param {import('./catalog.js').ThingType} type
   * @param {{ run: number; jump: number; fall: number }} moves
   * @private
   */
  animate(id, type, moves) {
    const world = this.world
    const dx = world.x[id] - world.prevX[id]
    const dy = world.y[id] - world.prevY[id]
    if (dx > 0.05) world.flip[id] = 0
    else if (dx < -0.05) world.flip[id] = 1
    if (world.animHeld[id] === 1) return
    let next = -1
    if (type.falls && world.onGround[id] === 0) next = dy > 0 ? moves.fall : moves.jump
    else if (Math.abs(dx) > 0.05 || (!type.falls && Math.abs(dy) > 0.05)) next = moves.run
    if (world.anim[id] === next) return
    world.anim[id] = next
    world.animTicks[id] = 0
  }
}
