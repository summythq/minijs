// Pixel art draws at the game's native resolution, then the browser scales
// the canvas with nearest-neighbor sampling. Smooth mode caps DPR at 2.

/** @import { LoadedImage } from '../assets.js' */
import { BIG_TEXT_FAMILY, MAX_DEVICE_PIXEL_RATIO, PLACEHOLDER_COLOR, TEXT_FONT_FAMILY, TEXT_FONT_PX } from '../config.js'
/** @import { ButtonState, Light, Pose, Renderer, TextAlign } from './renderer.js' */

/**
 * @typedef {object} CanvasScale
 * @property {number} canvasWidth Backing store size in device pixels.
 * @property {number} canvasHeight
 * @property {number} cssWidth CSS display size in CSS pixels.
 * @property {number} cssHeight
 * @property {number} scale Device pixels per internal pixel.
 */

/**
 * Fit an internal resolution into an available CSS box. Pure, for testing.
 * @param {number} internalWidth
 * @param {number} internalHeight
 * @param {number} availableCssWidth
 * @param {number} availableCssHeight
 * @param {number} devicePixelRatio
 * @param {boolean} pixelArt
 * @returns {CanvasScale}
 */
export function computeScale(
  internalWidth,
  internalHeight,
  availableCssWidth,
  availableCssHeight,
  devicePixelRatio,
  pixelArt,
) {
  const fit = Math.max(0, Math.min(availableCssWidth / internalWidth, availableCssHeight / internalHeight))
  if (pixelArt) {
    // A larger backing store redraws the same pixels many times on Retina
    // displays. Keep those pixels native, while fitting the entire game into
    // any CSS box, including embeds smaller than the game's resolution.
    return {
      canvasWidth: internalWidth,
      canvasHeight: internalHeight,
      cssWidth: internalWidth * fit,
      cssHeight: internalHeight * fit,
      scale: 1,
    }
  }
  const ratio = Math.min(devicePixelRatio, MAX_DEVICE_PIXEL_RATIO)
  const cssFit = Math.max(fit, 0.0001)
  const scale = cssFit * ratio
  return {
    canvasWidth: Math.max(1, Math.round(internalWidth * scale)),
    canvasHeight: Math.max(1, Math.round(internalHeight * scale)),
    cssWidth: internalWidth * cssFit,
    cssHeight: internalHeight * cssFit,
    scale,
  }
}

export class Canvas2DRenderer {
  /** @type {HTMLCanvasElement} */
  canvas
  /** @type {CanvasRenderingContext2D} */
  ctx
  /** @type {number} */
  width
  /** @type {number} */
  height
  /** @type {boolean} */
  pixelArt
  scale = 1
  /** Soft round light, one per color. @type {Map<string, HTMLCanvasElement>} */
  glows = new Map()
  /** @type {HTMLCanvasElement | null} */
  shade = null
  /** @type {HTMLCanvasElement | null} */
  scratch = null

  /**
   * @param {HTMLCanvasElement} canvas
   * @param {number} width
   * @param {number} height
   * @param {boolean} pixelArt
   */
  constructor(canvas, width, height, pixelArt) {
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) throw new Error('Canvas 2D is not available in this browser.')
    this.canvas = canvas
    this.ctx = ctx
    this.width = width
    this.height = height
    this.pixelArt = pixelArt
    this.resize(width, height, 1)
  }

  /**
   * Fit into an available CSS box. Call on container resize.
   * @param {number} availableCssWidth
   * @param {number} availableCssHeight
   * @param {number} devicePixelRatio
   * @returns {CanvasScale}
   */
  resize(availableCssWidth, availableCssHeight, devicePixelRatio) {
    const fit = computeScale(
      this.width,
      this.height,
      availableCssWidth,
      availableCssHeight,
      devicePixelRatio,
      this.pixelArt,
    )
    // Setting either dimension clears the canvas and resets its context.
    if (this.canvas.width !== fit.canvasWidth) this.canvas.width = fit.canvasWidth
    if (this.canvas.height !== fit.canvasHeight) this.canvas.height = fit.canvasHeight
    this.canvas.style.width = `${fit.cssWidth}px`
    this.canvas.style.height = `${fit.cssHeight}px`
    this.canvas.style.imageRendering = this.pixelArt ? 'pixelated' : 'auto'
    this.scale = fit.scale
    return fit
  }

  /** @param {string} background */
  begin(background) {
    const ctx = this.ctx
    ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0)
    ctx.imageSmoothingEnabled = !this.pixelArt
    ctx.fillStyle = background
    ctx.fillRect(0, 0, this.width, this.height)
  }

  /**
   * @param {number} x
   * @param {number} y
   * @param {number} w
   * @param {number} h
   * @param {string} color
   */
  box(x, y, w, h, color) {
    this.ctx.fillStyle = color
    if (this.pixelArt) this.ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
    else this.ctx.fillRect(x, y, w, h)
  }

  /**
   * @param {number} x
   * @param {number} y
   * @param {number} w
   * @param {number} h
   * @param {string} color
   */
  ellipse(x, y, w, h, color) {
    const ctx = this.ctx
    if (this.pixelArt) {
      x = Math.round(x)
      y = Math.round(y)
    }
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2)
    ctx.fill()
  }

  /**
   * @param {LoadedImage} image
   * @param {number} x
   * @param {number} y
   * @param {number} w
   * @param {number} h
   */
  image(image, x, y, w, h) {
    if (image.source === null) {
      this.box(x, y, w, h, PLACEHOLDER_COLOR)
      return
    }
    if (this.pixelArt) this.ctx.drawImage(image.source, Math.round(x), Math.round(y), Math.round(w), Math.round(h))
    else this.ctx.drawImage(image.source, x, y, w, h)
  }

  /**
   * @param {CanvasImageSource | null} source
   * @param {number} sx
   * @param {number} sy
   * @param {number} sw
   * @param {number} sh
   * @param {number} dx
   * @param {number} dy
   * @param {number} dw
   * @param {number} dh
   */
  sprite(source, sx, sy, sw, sh, dx, dy, dw, dh) {
    if (source !== null) this.ctx.drawImage(source, sx, sy, sw, sh, dx, dy, dw, dh)
  }

  /**
   * @param {number} x
   * @param {number} y
   * @param {number} size
   * @param {string} color
   * @param {number} opacity
   * @param {number} shape
   * @param {boolean} glow
   * @param {number} tailX
   * @param {number} tailY
   */
  particle(x, y, size, color, opacity, shape, glow, tailX, tailY) {
    const ctx = this.ctx
    ctx.globalAlpha = opacity
    if (glow) ctx.globalCompositeOperation = 'lighter'
    if (shape === 2) {
      ctx.strokeStyle = color
      ctx.lineWidth = Math.max(1, size * 0.6)
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x - tailX, y - tailY)
      ctx.stroke()
    } else {
      ctx.fillStyle = color
      if (shape === 1 && size >= 2.5) {
        ctx.beginPath()
        ctx.arc(x, y, size / 2, 0, Math.PI * 2)
        ctx.fill()
      } else if (this.pixelArt) {
        const s = Math.max(1, Math.round(size))
        ctx.fillRect(Math.round(x - s / 2), Math.round(y - s / 2), s, s)
      } else {
        ctx.fillRect(x - size / 2, y - size / 2, size, size)
      }
    }
    if (glow) ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = 1
  }

  /**
   * @param {string} text
   * @param {number} x
   * @param {number} y
   * @param {string} color
   * @param {TextAlign} align
   * @param {number} [size]
   */
  text(text, x, y, color, align, size = 0) {
    const ctx = this.ctx
    ctx.font = size > 0 ? `800 ${size}px ${BIG_TEXT_FAMILY}` : `${TEXT_FONT_PX}px ${TEXT_FONT_FAMILY}`
    ctx.fillStyle = color
    ctx.textAlign = align
    ctx.textBaseline = align === 'center' ? 'middle' : 'top'
    const tx = this.pixelArt ? Math.round(x) : x
    const ty = this.pixelArt ? Math.round(y) : y
    if (size > 0) {
      // Big words sit on top of the game, so a dark edge keeps them readable on anything.
      ctx.strokeStyle = '#17130a'
      ctx.lineWidth = size / 6
      ctx.lineJoin = 'round'
      ctx.strokeText(text, tx, ty)
    }
    ctx.fillText(text, tx, ty)
  }

  /**
   * @param {number} x
   * @param {number} y
   * @param {number} w
   * @param {number} h
   * @param {Pose} pose
   */
  push(x, y, w, h, pose) {
    const ctx = this.ctx
    ctx.save()
    if (this.pixelArt) {
      x = Math.round(x)
      y = Math.round(y)
    }
    ctx.translate(x + w / 2, y + h / 2 + ((1 - Math.abs(pose.scaleY)) * h) / 2)
    if (pose.angle !== 0) ctx.rotate((-pose.angle * Math.PI) / 180)
    ctx.scale(pose.scaleX, pose.scaleY)
    ctx.translate(-w / 2, -h / 2)
    ctx.globalAlpha = pose.opacity
  }

  pop() {
    this.ctx.restore()
  }

  /** @param {number} amount */
  zoom(amount) {
    const s = this.scale * amount
    const x = (this.width / 2) * (1 - amount) * this.scale
    const y = (this.height / 2) * (1 - amount) * this.scale
    this.ctx.setTransform(s, 0, 0, s, x, y)
  }

  /**
   * @param {LoadedImage} image
   * @param {number} w
   * @param {number} h
   * @param {string} color
   */
  silhouette(image, w, h, color) {
    if (image.source === null) {
      this.box(0, 0, w, h, color)
      return
    }
    this.scratch ??= document.createElement('canvas')
    const canvas = this.scratch
    canvas.width = Math.max(1, Math.ceil(w))
    canvas.height = Math.max(1, Math.ceil(h))
    const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'))
    ctx.imageSmoothingEnabled = !this.pixelArt
    ctx.drawImage(image.source, 0, 0, canvas.width, canvas.height)
    ctx.globalCompositeOperation = 'source-in'
    ctx.fillStyle = color
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    this.ctx.drawImage(canvas, 0, 0, w, h)
  }

  /**
   * @param {number} x
   * @param {number} y
   * @param {number} w
   * @param {number} h
   * @param {string} text
   * @param {string} color
   * @param {ButtonState} state
   */
  button(x, y, w, h, text, color, state) {
    const ctx = this.ctx
    x = Math.round(x)
    y = Math.round(y) + (state === 'pressed' ? 1 : 0)
    const r = Math.min(6, h / 3)
    /** @param {number} grow @param {string} fill */
    const shape = (grow, fill) => {
      ctx.fillStyle = fill
      ctx.beginPath()
      ctx.roundRect(x - grow, y - grow, w + grow * 2, h + grow * 2, r + grow)
      ctx.fill()
    }
    if (state === 'focus') shape(2, 'white')
    shape(0, color)
    if (state === 'hover' || state === 'focus') shape(0, 'rgba(255, 255, 255, 0.18)')
    ctx.fillStyle = isLight(ctx, color) ? '#17130a' : 'white'
    ctx.font = `700 ${Math.max(8, Math.min(TEXT_FONT_PX, h * 0.6))}px ${BIG_TEXT_FAMILY}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, x + w / 2, y + h / 2 + 0.5, w - 6)
  }

  /**
   * @param {number} x
   * @param {number} y
   * @param {number} radius
   * @param {string} color
   * @param {number} strength
   */
  light(x, y, radius, color, strength) {
    const ctx = this.ctx
    ctx.save()
    ctx.imageSmoothingEnabled = true
    ctx.globalAlpha = strength
    ctx.globalCompositeOperation = 'lighter'
    ctx.drawImage(this.glow(color), x - radius, y - radius, radius * 2, radius * 2)
    ctx.restore()
  }

  /**
   * @param {number} amount
   * @param {readonly Light[]} lights
   * @param {number} count
   */
  darkness(amount, lights, count) {
    // Half size is plenty for something this soft.
    this.shade ??= document.createElement('canvas')
    const canvas = this.shade
    const w = Math.ceil(this.width / 2)
    const h = Math.ceil(this.height / 2)
    if (canvas.width !== w) canvas.width = w
    if (canvas.height !== h) canvas.height = h
    const shade = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'))
    shade.globalCompositeOperation = 'copy'
    shade.fillStyle = `rgba(4, 5, 16, ${amount})`
    shade.fillRect(0, 0, w, h)
    shade.globalCompositeOperation = 'destination-out'
    const glow = this.glow('white')
    for (let i = 0; i < count; i++) {
      const l = lights[i]
      shade.drawImage(glow, (l.x - l.radius) / 2, (l.y - l.radius) / 2, l.radius, l.radius)
    }
    const ctx = this.ctx
    ctx.save()
    ctx.imageSmoothingEnabled = true
    ctx.drawImage(canvas, 0, 0, this.width, this.height)
    ctx.restore()
  }

  /**
   * @param {'fade' | 'circle'} kind
   * @param {number} amount
   * @param {string} color
   * @param {number} x
   * @param {number} y
   */
  cover(kind, amount, color, x, y) {
    const ctx = this.ctx
    const { width, height } = this
    ctx.fillStyle = color
    if (kind === 'fade') {
      ctx.globalAlpha = Math.min(1, amount)
      ctx.fillRect(0, 0, width, height)
      ctx.globalAlpha = 1
      return
    }
    const far = Math.hypot(Math.max(x, width - x), Math.max(y, height - y))
    ctx.beginPath()
    ctx.rect(0, 0, width, height)
    if (amount < 1) ctx.arc(x, y, far * (1 - amount), 0, Math.PI * 2, true)
    ctx.fill()
  }

  /**
   * @param {string} color
   * @returns {HTMLCanvasElement}
   * @private
   */
  glow(color) {
    let canvas = this.glows.get(color)
    if (canvas) return canvas
    canvas = document.createElement('canvas')
    canvas.width = canvas.height = 128
    const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'))
    // A round falloff first, then the color, so any way of writing a color works.
    const fade = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
    for (let i = 0; i <= 8; i++) {
      const t = i / 8
      fade.addColorStop(t, `rgba(0, 0, 0, ${(1 - t * t) ** 2})`)
    }
    ctx.fillStyle = fade
    ctx.fillRect(0, 0, 128, 128)
    ctx.globalCompositeOperation = 'source-in'
    ctx.fillStyle = color
    ctx.fillRect(0, 0, 128, 128)
    this.glows.set(color, canvas)
    return canvas
  }

  end() {}
}

/** @type {Map<string, boolean>} */
const lightColors = new Map()

/**
 * Whether dark letters read better than white ones on a color.
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} color
 * @returns {boolean}
 */
function isLight(ctx, color) {
  let light = lightColors.get(color)
  if (light === undefined) {
    // The canvas turns names like `tomato` into #rrggbb.
    ctx.fillStyle = '#000000'
    ctx.fillStyle = color
    const hex = String(ctx.fillStyle)
    const [r, g, b] = [1, 3, 5].map((i) => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
    })
    light = 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.19
    lightColors.set(color, light)
  }
  return light
}
