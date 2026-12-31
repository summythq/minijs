// The .sprite file format: a character with its animations, drawn in Studio.
// `looks like "hero.sprite"` shows the first animation, and every animation in
// the file can be played by name: `play run on hero`.
// Plain data and no DOM until a picture is needed, so tools and tests can read files too.

import { MAX_PALETTE, frameToRgba } from './tiles/format.js'

/** @import { LoadedImage } from './assets.js' */

/**
 * @typedef {object} SpriteAnimation
 * @property {string} name
 * @property {number} fps
 * @property {string[]} frames One character per pixel, like a tile. See PIXEL_CHARS.
 */

/**
 * @typedef {object} Sprite
 * @property {'sprite'} minijs
 * @property {number} version
 * @property {number} width In pixels.
 * @property {number} height
 * @property {string[]} palette
 * @property {SpriteAnimation[]} animations Never empty. The first one is how it looks at rest.
 */

/** The same animations with every frame ready to draw. @typedef {Array<{ name: string; fps: number; frames: LoadedImage[] }>} SpriteFrames */

export const SPRITE_SIZES = [8, 12, 16, 24, 32, 48]
export const MAX_SPRITE_SIDE = 64
export const MAX_ANIMATIONS = 24
export const MAX_FRAMES = 32

/** @param {string} src */
export const isSprite = (src) => src.toLowerCase().endsWith('.sprite')

/** @param {unknown} v */
const side = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(1, Math.min(MAX_SPRITE_SIDE, Math.round(v))) : 16)

/**
 * Read a .sprite file. Short or odd data is repaired; a file that isn't one gives null.
 * @param {string} text
 * @returns {Sprite | null}
 */
export function parseSprite(text) {
  /** @type {any} */
  let raw
  try {
    raw = JSON.parse(text)
  } catch {
    return null
  }
  if (!raw || raw.minijs !== 'sprite' || !Array.isArray(raw.animations)) return null
  const width = side(raw.width)
  const height = side(raw.height)
  const palette = Array.isArray(raw.palette)
    ? raw.palette.filter((/** @type {unknown} */ c) => typeof c === 'string' && /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(c)).slice(0, MAX_PALETTE)
    : []
  /** @type {SpriteAnimation[]} */
  const animations = []
  for (const a of raw.animations.slice(0, MAX_ANIMATIONS)) {
    if (!a || typeof a !== 'object') continue
    let name = typeof a.name === 'string' && /^[a-z][a-z0-9_-]*$/i.test(a.name) ? a.name.toLowerCase() : `move-${animations.length + 1}`
    while (animations.some((other) => other.name === name)) name += '-2'
    const frames = (Array.isArray(a.frames) ? a.frames : [])
      .filter((/** @type {unknown} */ f) => typeof f === 'string')
      .slice(0, MAX_FRAMES)
      .map((/** @type {string} */ f) => f.padEnd(width * height, '.').slice(0, width * height))
    animations.push({
      name,
      fps: typeof a.fps === 'number' && a.fps > 0 ? Math.min(60, a.fps) : 8,
      frames: frames.length > 0 ? frames : ['.'.repeat(width * height)],
    })
  }
  if (animations.length === 0) animations.push({ name: 'idle', fps: 4, frames: ['.'.repeat(width * height)] })
  return { minijs: 'sprite', version: 1, width, height, palette, animations }
}

/**
 * Pixels for one frame, or null where there is nothing to draw on (tests and tools).
 * @param {Sprite} sprite
 * @param {string} frame
 * @returns {HTMLCanvasElement | null}
 */
export function spriteCanvas(sprite, frame) {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = sprite.width
  canvas.height = sprite.height
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const pixels = /** @type {Uint8ClampedArray<ArrayBuffer>} */ (frameToRgba(sprite, frame, sprite.width, sprite.height))
  ctx.putImageData(new ImageData(pixels, sprite.width, sprite.height), 0, 0)
  return canvas
}

/**
 * A picture the engine can use: how it looks at rest, carrying all its animations.
 * @param {string} src
 * @param {Sprite} sprite
 * @returns {LoadedImage}
 */
export function spriteImage(src, sprite) {
  /** @param {string} frame @returns {LoadedImage} */
  const picture = (frame) => ({ src, width: sprite.width, height: sprite.height, source: spriteCanvas(sprite, frame), missing: false })
  const animations = sprite.animations.map((a) => ({ name: a.name, fps: a.fps, frames: a.frames.map(picture) }))
  return { ...animations[0].frames[0], animations }
}

/**
 * Put a changed drawing into a picture that a running game already shows, without
 * starting the game again. Says no when the game has to start again: another size,
 * other names, or another number of frames.
 * @param {LoadedImage} image
 * @param {Sprite} sprite
 * @returns {boolean}
 */
export function repaintSprite(image, sprite) {
  const now = image.animations
  if (!now || image.width !== sprite.width || image.height !== sprite.height || now.length !== sprite.animations.length) return false
  const same = now.every((a, i) => a.name === sprite.animations[i].name && a.frames.length === sprite.animations[i].frames.length)
  if (!same) return false
  now.forEach((a, i) => {
    a.fps = sprite.animations[i].fps
    a.frames.forEach((frame, j) => {
      frame.source = spriteCanvas(sprite, sprite.animations[i].frames[j])
    })
  })
  image.source = now[0].frames[0].source
  return true
}
