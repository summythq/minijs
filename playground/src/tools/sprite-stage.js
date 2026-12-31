// The little stage in the character editor: the character being drawn, on a floor, moved with
// the arrow keys. It uses the same picks as `animates itself`, so it moves here like it
// does in a game. Left alone, it walks up and down by itself.

import { spriteCanvas } from '@minijs/runtime'
import { cssColor, fitCanvas, h, prefersReducedMotion } from './ui.js'

/** @import { Sprite, SpriteAnimation } from '@minijs/runtime/src/sprite.js' */

const GRAVITY = 0.32

/**
 * @param {() => Sprite} getSprite
 * @param {() => number} getSelected The animation being edited.
 */
export function createSpriteStage(getSprite, getSelected) {
  const canvas = h('canvas', {
    class: 'sprite-stage-canvas',
    tabindex: 0,
    role: 'application',
    'aria-label': 'Try your character. Left and right arrows move it, up or space jumps.',
  })
  const box = h('div', { class: 'sprite-stage' }, canvas)
  /** Frames as pictures. Rebuilt only for frames that changed. @type {Map<string, HTMLCanvasElement | null>} */
  let pictures = new Map()
  let paletteKey = ''
  let cssW = 0
  let cssH = 0
  let ratio = 1
  let x = 0
  let y = 0
  let vy = 0
  let facing = 1
  let ticks = 0
  let animation = -1
  let animationTicks = 0
  let lastTime = 0
  let left = 0
  let raf = 0
  let driving = false
  /** @type {Set<string>} */
  const held = new Set()

  /** @param {string} frame */
  function picture(frame) {
    const sprite = getSprite()
    const key = `${sprite.width}x${sprite.height}:${sprite.palette.join()}`
    if (key !== paletteKey || pictures.size > 200) {
      pictures = new Map()
      paletteKey = key
    }
    if (!pictures.has(frame)) pictures.set(frame, spriteCanvas(sprite, frame))
    return pictures.get(frame) ?? null
  }

  /** @param {...string} names */
  const find = (...names) => {
    for (const name of names) {
      const at = getSprite().animations.findIndex((a) => a.name === name)
      if (at >= 0) return at
    }
    return -1
  }
  const walks = () => find('run', 'walk', 'move') >= 0 || find('jump', 'fly') >= 0

  function step() {
    const sprite = getSprite()
    const span = Math.max(sprite.width, cssW / scale())
    let dx = 0
    if (walks()) {
      if (driving) dx = (held.has('ArrowRight') ? 1 : 0) - (held.has('ArrowLeft') ? 1 : 0)
      else if (!prefersReducedMotion()) {
        // On its own: walk, stop, look around, walk back, with a hop in the middle.
        const part = ticks % 420
        dx = part < 130 ? 1 : part >= 210 && part < 340 ? -1 : 0
        if (part === 65 || part === 275) jump()
      }
    }
    dx *= sprite.width / 16
    const before = x
    x = Math.max(sprite.width / 2 - span / 2, Math.min(span / 2 - sprite.width / 2, x + dx))
    if (x !== before) facing = x > before ? 1 : -1
    vy += GRAVITY * (sprite.height / 16)
    y += vy
    if (y >= 0) {
      y = 0
      vy = 0
    }
    ticks++
    let next = 0
    if (!walks()) next = getSelected()
    else if (y < 0) next = Math.max(0, vy > 0 && find('fall') >= 0 ? find('fall') : find('jump', 'fly'))
    else if (x !== before) next = Math.max(0, find('run', 'walk', 'move'))
    else if (!driving && prefersReducedMotion()) next = getSelected()
    if (next !== animation) {
      animation = next
      animationTicks = 0
    } else animationTicks++
  }

  function jump() {
    if (y === 0) vy = -4.6 * Math.sqrt(getSprite().height / 16) * Math.sqrt(getSprite().height / 16)
  }

  const scale = () => {
    const { height, width } = getSprite()
    return Math.max(1, Math.min(Math.floor((cssH - 14) / (height * 2.5)), Math.floor(cssW / (width * 2.5))))
  }

  function draw() {
    if (cssW === 0) return
    const c = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'))
    const sprite = getSprite()
    const s = scale()
    const floor = cssH - 14
    c.setTransform(ratio, 0, 0, ratio, 0, 0)
    c.imageSmoothingEnabled = false
    c.clearRect(0, 0, cssW, cssH)
    c.fillStyle = cssColor('--stage-floor', canvas)
    c.fillRect(0, floor, cssW, cssH - floor)
    const a = sprite.animations[Math.min(animation < 0 ? 0 : animation, sprite.animations.length - 1)]
    const still = prefersReducedMotion() && !driving
    const image = picture(a.frames[still ? 0 : Math.floor((animationTicks * a.fps) / 60) % a.frames.length])
    if (!image) return
    c.save()
    c.translate(Math.round(cssW / 2 + x * s), Math.round(floor + y * s))
    c.scale(facing, 1)
    c.drawImage(image, -Math.round((sprite.width * s) / 2), -sprite.height * s, sprite.width * s, sprite.height * s)
    c.restore()
  }

  /** @param {number} now */
  function frame(now) {
    raf = requestAnimationFrame(frame)
    left = Math.min(5, left + ((now - lastTime) * 60) / 1000)
    lastTime = now
    if (left < 1) return
    while (left >= 1) {
      step()
      left--
    }
    draw()
  }

  canvas.addEventListener('keydown', (/** @type {KeyboardEvent} */ e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', ' '].includes(e.key)) return
    e.preventDefault()
    e.stopPropagation()
    driving = true
    if ((e.key === 'ArrowUp' || e.key === ' ') && !e.repeat) jump()
    else held.add(e.key)
  })
  canvas.addEventListener('keyup', (/** @type {KeyboardEvent} */ e) => held.delete(e.key))
  canvas.addEventListener('blur', () => {
    held.clear()
    driving = false
    ticks = 150
  })
  canvas.addEventListener('pointerdown', () => {
    canvas.focus()
    driving = true
    jump()
  })
  const stopFit = fitCanvas(canvas, (w, h2, r) => {
    cssW = w
    cssH = h2
    ratio = r
    draw()
  })
  lastTime = performance.now()
  raf = requestAnimationFrame(frame)

  return {
    element: box,
    draw,
    picture,
    destroy() {
      cancelAnimationFrame(raf)
      stopFit()
    },
  }
}
