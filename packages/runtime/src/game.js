// start(): wires a Simulation to a canvas, browser input, and the frame loop.

/** @import { MiniError, Program } from '@minijs/lang' */
/** @import { AssetLoader } from './assets.js' */
import { BrowserAssetLoader } from './assets.js'
import { WebAudioOutput } from './audio/output.js'
import { BrowserInput } from './input.js'
/** @import { FrameScheduler } from './loop.js' */
import { FixedLoop, browserScheduler } from './loop.js'
import { Canvas2DRenderer } from './render/canvas2d.js'
import { drawWorld } from './render/draw-world.js'
/** @import { SaveStore } from './saves.js' */
import { BrowserSaves } from './saves.js'
import { repaintSprite } from './sprite.js'
import { Simulation } from './simulation.js'
import { createTouchButtons, hasTouchScreen } from './touch.js'

/**
 * @typedef {object} StartOptions
 * @property {string} [assetsBase] Base URL for image paths. Ignored when `assets` is given.
 * @property {AssetLoader} [assets]
 * @property {boolean} [fit] Fit the canvas to its parent element and follow resizes. Default true.
 * @property {() => number} [random]
 * @property {FrameScheduler} [scheduler]
 * @property {'auto' | 'always' | 'never'} [touchButtons] On-screen buttons for games with `touch buttons`:
 *   'auto' (default) shows them on touch screens, 'always' everywhere, 'never' hides them.
 * @property {EventTarget} [keyTarget] Where to listen for keys. Default `window`. Pass the canvas (with a
 *   tabindex) when the page has other text inputs, so typing elsewhere does not drive the game.
 * @property {boolean} [sound] Play the game's sounds and music. Default true.
 * @property {string} [saveKey] Names this game for numbers that are `saved`. Default: the address of the page.
 * @property {SaveStore} [saves] Keep saved numbers somewhere else.
 * @property {boolean} [muted] Start with sound turned down.
 */

/** @typedef {'error' | 'stop' | 'restart' | 'log'} GameEvent `restart` is a game that goes on after it stopped. */

/**
 * @template E extends GameEvent
 * @typedef {E extends 'error' ? (error: MiniError) => void : E extends 'log' ? (text: string, tick: number) => void : () => void} Listener
 */

export class Game {
  /** @type {Simulation} */
  simulation

  /** @type {HTMLCanvasElement} */
  canvas
  /** @type {StartOptions} */
  options
  input = new BrowserInput()
  /** @type {FixedLoop} */
  loop
  errorListeners = new Set()
  stopListeners = new Set()
  restartListeners = new Set()
  logListeners = new Set()
  /** @type {(() => void) | null} */
  removeTouchButtons = null
  /** @type {MiniError[]} */
  allErrors = []
  /** @type {Canvas2DRenderer} */
  renderer
  /** @type {ResizeObserver | null} */
  resizeObserver = null
  destroyed = false
  /** @type {WebAudioOutput | null} */
  audio = null
  /** @type {(() => void) | null} */
  removeVisibility = null
  /** @type {(() => void) | null} */
  removePageHide = null
  cursor = ''

  /**
   * @param {HTMLCanvasElement} canvas
   * @param {StartOptions} options
   */
  constructor(canvas, options) {
    this.canvas = canvas
    this.options = options
    if (options.sound !== false && typeof window !== 'undefined') {
      this.audio = new WebAudioOutput({ muted: options.muted ?? false })
      if (typeof document !== 'undefined') {
        const sync = () => {
          if (document.hidden) this.audio?.suspend()
          else this.audio?.resume()
        }
        document.addEventListener('visibilitychange', sync)
        this.removeVisibility = () => document.removeEventListener('visibilitychange', sync)
      }
    }
    if (typeof window !== 'undefined' && window.addEventListener) {
      const save = () => this.simulation?.storeSaved()
      window.addEventListener('pagehide', save)
      this.removePageHide = () => window.removeEventListener('pagehide', save)
    }
    this.loop = new FixedLoop(
      {
        tick: () => this.simulation.tick(),
        render: (alpha) => {
          drawWorld(this.renderer, this.simulation, this.simulation.stopped ? 1 : alpha)
          this.updateCursor()
          if (this.simulation.stopped && !this.simulation.listening) this.loop.stop()
        },
        speed: () => {
          const { effects, paused, stopped, covered } = this.simulation
          return paused || stopped || covered > 0 ? 1 : effects.speed
        },
      },
      options.scheduler ?? browserScheduler,
    )
  }

  /**
   * Load the program's images, then start the loop. Prefer the `start()` function.
   * @param {Program} program
   * @param {HTMLCanvasElement} canvas
   * @param {StartOptions} [options={}]
   * @returns {Promise<Game>}
   */
  static async start(program, canvas, options = {}) {
    const game = new Game(canvas, options)
    game.simulation = await game.createSimulation(program)
    game.renderer = game.createRenderer(program)
    game.attach()
    return game
  }

  /**
   * Subscribe. 'error' listeners receive earlier errors immediately. Returns an unsubscribe function.
   * @template E extends GameEvent
   * @param {E} event
   * @param {Listener<E>} listener
   * @returns {() => void}
   */
  on(event, listener) {
    if (event === 'error') {
      const fn = listener
      this.errorListeners.add(fn)
      for (const error of this.allErrors) fn(error)
      return () => this.errorListeners.delete(fn)
    }
    const fn = listener
    const set = event === 'log' ? this.logListeners : event === 'restart' ? this.restartListeners : this.stopListeners
    set.add(fn)
    return () => set.delete(fn)
  }

  get errors() {
    return this.allErrors
  }

  /** @param {boolean} muted */
  setMuted(muted) {
    this.options.muted = muted
    this.audio?.setMuted(muted)
  }

  /**
   * Swap in a new program and start from its beginning.
   * @param {Program} program
   * @returns {Promise<void>}
   */
  async reload(program) {
    const simulation = await this.createSimulation(program)
    if (this.destroyed) return
    this.simulation = simulation
    this.input.detach()
    this.renderer = this.createRenderer(program)
    this.attach()
  }

  /**
   * Show a changed drawing in the running game, without starting it again.
   * @param {string} src the name the game uses
   * @param {import('./sprite.js').Sprite} sprite
   * @returns {boolean} false when the game doesn't show it, or has to `reload` for this change
   */
  repaintSprite(src, sprite) {
    const image = this.simulation.images.get(src)
    if (!image || !repaintSprite(image, sprite)) return false
    if (this.simulation.stopped) drawWorld(this.renderer, this.simulation, 1)
    return true
  }

  /** Freeze the simulation and keep its last frame without redrawing it. */
  stop() {
    this.simulation.stop()
    this.audio?.stopAll()
    this.loop.stop()
    drawWorld(this.renderer, this.simulation, 1)
  }

  /** Stop everything and release listeners. The canvas keeps its last frame. */
  destroy() {
    if (this.destroyed) return
    this.destroyed = true
    this.simulation.storeSaved()
    this.removePageHide?.()
    this.loop.stop()
    this.input.detach()
    this.audio?.destroy()
    this.removeVisibility?.()
    this.removeTouchButtons?.()
    this.removeTouchButtons = null
    this.resizeObserver?.disconnect()
    this.resizeObserver = null
    this.errorListeners.clear()
    this.stopListeners.clear()
    this.restartListeners.clear()
    this.logListeners.clear()
  }

  /** A hand over buttons, like everywhere else. @private */
  updateCursor() {
    if (this.simulation.catalog.buttonTypes.length === 0) return
    const cursor = this.simulation.buttonUnderPointer() >= 0 ? 'pointer' : ''
    if (cursor === this.cursor) return
    this.cursor = cursor
    this.canvas.style.cursor = cursor
  }

  /** @private */
  attach() {
    const { width, height } = this.simulation.program.game
    this.input.attach(this.options.keyTarget ?? window, this.canvas, width, height)
    this.updateTouchButtons()
    this.fitToParent()
    this.loop.start()
  }

  /**
   * @param {Program} program
   * @returns {Promise<Simulation>}
   * @private
   */
  async createSimulation(program) {
    this.simulation?.storeSaved()
    const simulation = await Simulation.create(program, {
      saves: this.options.saves ?? this.browserSaves(),
      input: this.input,
      assets: this.options.assets ?? new BrowserAssetLoader(this.options.assetsBase ?? ''),
      random: this.options.random,
      audio: this.audio ?? undefined,
      onError: (error) => this.emitError(error),
      onStop: () => {
        this.audio?.stopAll()
        for (const fn of this.stopListeners) fn()
      },
      onLog: (text, tick) => {
        for (const fn of this.logListeners) fn(text, tick)
      },
      onRestart: () => {
        for (const fn of this.restartListeners) fn()
      },
    })
    simulation.effects.calm =
      typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    return simulation
  }

  /** @private */
  browserSaves() {
    try {
      if (typeof localStorage === 'undefined') return undefined
    } catch {
      // A sandboxed frame: even looking at localStorage throws there.
      return undefined
    }
    return new BrowserSaves(this.options.saveKey ?? (typeof location === 'undefined' ? 'game' : location.pathname))
  }

  /**
   * @param {MiniError} error
   * @private
   */
  emitError(error) {
    this.allErrors.push(error)
    for (const fn of this.errorListeners) fn(error)
  }

  /**
   * @param {Program} program
   * @returns {Canvas2DRenderer}
   * @private
   */
  createRenderer(program) {
    const { width, height, pixelArt } = program.game
    return new Canvas2DRenderer(this.canvas, width, height, pixelArt)
  }

  /** Show or hide the on-screen buttons for the current program. @private */
  updateTouchButtons() {
    this.removeTouchButtons?.()
    this.removeTouchButtons = null
    const mode = this.options.touchButtons ?? 'auto'
    const parent = this.canvas.parentElement
    const want = mode === 'always' || (mode === 'auto' && hasTouchScreen())
    if (parent && want && this.simulation.program.game.touchButtons) {
      this.removeTouchButtons = createTouchButtons(parent, this.input)
    }
  }

  /** @private */
  fitToParent() {
    if (this.options.fit === false) {
      const { width, height } = this.simulation.program.game
      this.renderer.resize(width, height, window.devicePixelRatio || 1)
      return
    }
    const parent = this.canvas.parentElement
    if (!parent) return
    const apply = () => {
      const rect = parent.getBoundingClientRect()
      this.renderer.resize(rect.width, rect.height, window.devicePixelRatio || 1)
      if (!this.loop.isRunning) drawWorld(this.renderer, this.simulation, 1)
    }
    apply()
    if (this.resizeObserver === null && typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(apply)
      this.resizeObserver.observe(parent)
    }
  }
}

/**
 * Start a program on a canvas. Resolves once all images are loaded and the loop is running.
 * @param {Program} program
 * @param {HTMLCanvasElement} canvas
 * @param {StartOptions} [options={}]
 * @returns {Promise<Game>}
 */
export function start(program, canvas, options = {}) {
  return Game.start(program, canvas, options)
}
