// Renderer interface. All coordinates are internal (game) pixels in screen
// space; the renderer owns scaling to the real canvas. A WebGL renderer can
// implement this same interface later.

/** @import { LoadedImage } from '../assets.js' */

/** @typedef {'left' | 'center'} TextAlign */
/** @typedef {'normal' | 'hover' | 'focus' | 'pressed'} ButtonState */
/** @typedef {{ x: number; y: number; radius: number; color: string }} Light */

/**
 * @typedef {object} Pose
 * @property {number} angle In degrees, counterclockwise.
 * @property {number} scaleX Below 0 is mirrored. The middle stays in place.
 * @property {number} scaleY The bottom stays in place.
 * @property {number} opacity 0 to 1.
 */

/**
 * @typedef {object} Renderer
 * @property {(background: string) => void} begin
 * @property {(x: number, y: number, w: number, h: number, color: string) => void} box
 * @property {(x: number, y: number, w: number, h: number, color: string) => void} ellipse Ellipse inscribed in the box.
 * @property {(image: LoadedImage, x: number, y: number, w: number, h: number) => void} image
 * @property {(source: CanvasImageSource | null, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number) => void} sprite Part of a picture. Used for tiles.
 * @property {(x: number, y: number, size: number, color: string, opacity: number, shape: number, glow: boolean, tailX: number, tailY: number) => void} particle x and y are its center. shape: 0 square, 1 circle, 2 spark. A spark is drawn back along tailX, tailY.
 * @property {(text: string, x: number, y: number, color: string, align: TextAlign, size?: number) => void} text `y` is the top of the text for left align, the middle for center align. Without a size it is the normal one.
 * @property {(x: number, y: number, w: number, h: number, pose: Pose) => void} push Until pop(), things drawn at 0, 0 appear in this box, turned, mirrored, squashed or see-through.
 * @property {() => void} pop
 * @property {(amount: number) => void} zoom Everything after this is bigger, around the middle of the screen. 1 is normal.
 * @property {(image: LoadedImage, w: number, h: number, color: string) => void} silhouette The shape of a picture at 0, 0 in one color.
 * @property {(x: number, y: number, w: number, h: number, text: string, color: string, state: ButtonState) => void} button
 * @property {(x: number, y: number, radius: number, color: string, strength: number) => void} light A soft light on top of what is there.
 * @property {(amount: number, lights: readonly Light[], count: number) => void} darkness Darken everything so far, 0 to 1, except around the lights.
 * @property {(kind: 'fade' | 'circle', amount: number, color: string, x: number, y: number) => void} cover Cover the screen, 0 to 1. A circle closes around x, y.
 * @property {() => void} end
 */

export class NullRenderer {
  begin() {}
  box() {}
  ellipse() {}
  image() {}
  sprite() {}
  particle() {}
  text() {}
  push() {}
  pop() {}
  zoom() {}
  silhouette() {}
  button() {}
  light() {}
  darkness() {}
  cover() {}
  end() {}
}

/**
 * @typedef {(
 *   | { op: 'begin'; background: string }
 *   | { op: 'box'; x: number; y: number; w: number; h: number; color: string }
 *   | { op: 'ellipse'; x: number; y: number; w: number; h: number; color: string }
 *   | { op: 'image'; src: string; x: number; y: number; w: number; h: number }
 *   | { op: 'sprite'; sx: number; sy: number; sw: number; sh: number; dx: number; dy: number }
 *   | { op: 'particle'; x: number; y: number; size: number; color: string; opacity: number; shape: number; glow: boolean }
 *   | { op: 'text'; text: string; x: number; y: number; color: string; align: TextAlign; size?: number }
 *   | { op: 'push'; x: number; y: number; w: number; h: number; angle: number; scaleX: number; scaleY: number; opacity: number }
 *   | { op: 'pop' }
 *   | { op: 'zoom'; amount: number }
 *   | { op: 'silhouette'; src: string; w: number; h: number; color: string }
 *   | { op: 'button'; x: number; y: number; w: number; h: number; text: string; color: string; state: ButtonState }
 *   | { op: 'light'; x: number; y: number; radius: number; color: string; strength: number }
 *   | { op: 'darkness'; amount: number; lights: Light[] }
 *   | { op: 'cover'; kind: 'fade' | 'circle'; amount: number; color: string; x: number; y: number }
 *   | { op: 'end' }
 * )} DrawCall
 */

/** Records draw calls. For tests and debugging tools. */
export class RecordingRenderer {
  /** @type {DrawCall[]} */
  calls = []

  /** @param {string} background */
  begin(background) {
    this.calls = [{ op: 'begin', background }]
  }
  /**
   * @param {number} x
   * @param {number} y
   * @param {number} w
   * @param {number} h
   * @param {string} color
   */
  box(x, y, w, h, color) {
    this.calls.push({ op: 'box', x, y, w, h, color })
  }
  /**
   * @param {number} x
   * @param {number} y
   * @param {number} w
   * @param {number} h
   * @param {string} color
   */
  ellipse(x, y, w, h, color) {
    this.calls.push({ op: 'ellipse', x, y, w, h, color })
  }
  /**
   * @param {LoadedImage} image
   * @param {number} x
   * @param {number} y
   * @param {number} w
   * @param {number} h
   */
  image(image, x, y, w, h) {
    this.calls.push({ op: 'image', src: image.src, x, y, w, h })
  }
  /**
   * @param {CanvasImageSource | null} _source
   * @param {number} sx
   * @param {number} sy
   * @param {number} sw
   * @param {number} sh
   * @param {number} dx
   * @param {number} dy
   */
  sprite(_source, sx, sy, sw, sh, dx, dy) {
    this.calls.push({ op: 'sprite', sx, sy, sw, sh, dx, dy })
  }
  /**
   * @param {number} x
   * @param {number} y
   * @param {number} size
   * @param {string} color
   * @param {number} opacity
   * @param {number} shape
   * @param {boolean} glow
   */
  particle(x, y, size, color, opacity, shape, glow) {
    this.calls.push({ op: 'particle', x, y, size, color, opacity, shape, glow })
  }
  /**
   * @param {string} text
   * @param {number} x
   * @param {number} y
   * @param {string} color
   * @param {TextAlign} align
   * @param {number} [size]
   */
  text(text, x, y, color, align, size) {
    this.calls.push(size ? { op: 'text', text, x, y, color, align, size } : { op: 'text', text, x, y, color, align })
  }
  /**
   * @param {number} x
   * @param {number} y
   * @param {number} w
   * @param {number} h
   * @param {Pose} pose
   */
  push(x, y, w, h, pose) {
    this.calls.push({ op: 'push', x, y, w, h, ...pose })
  }
  pop() {
    this.calls.push({ op: 'pop' })
  }
  /** @param {number} amount */
  zoom(amount) {
    this.calls.push({ op: 'zoom', amount })
  }
  /**
   * @param {LoadedImage} image
   * @param {number} w
   * @param {number} h
   * @param {string} color
   */
  silhouette(image, w, h, color) {
    this.calls.push({ op: 'silhouette', src: image.src, w, h, color })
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
    this.calls.push({ op: 'button', x, y, w, h, text, color, state })
  }
  /**
   * @param {number} x
   * @param {number} y
   * @param {number} radius
   * @param {string} color
   * @param {number} strength
   */
  light(x, y, radius, color, strength) {
    this.calls.push({ op: 'light', x, y, radius, color, strength })
  }
  /**
   * @param {number} amount
   * @param {readonly Light[]} lights
   * @param {number} count
   */
  darkness(amount, lights, count) {
    this.calls.push({ op: 'darkness', amount, lights: lights.slice(0, count).map((l) => ({ ...l })) })
  }
  /**
   * @param {'fade' | 'circle'} kind
   * @param {number} amount
   * @param {string} color
   * @param {number} x
   * @param {number} y
   */
  cover(kind, amount, color, x, y) {
    this.calls.push({ op: 'cover', kind, amount, color, x, y })
  }
  end() {
    this.calls.push({ op: 'end' })
  }
}
