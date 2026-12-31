// The numbers of a thing by name: the built-in ones, and the ones it `has`.
// Rules, timed changes and tools all read and write them through here, so
// growing a thing or fading it works the same way everywhere.

/** @import { World } from './world.js' */

/** @typedef {number} PropCode A built-in number, or OWN + its place in the thing's own list. */

export const X = 0
export const Y = 1
export const VX = 2
export const VY = 3
export const ANGLE = 4
export const SCALE = 5
export const OPACITY = 6
export const WIDTH = 7
export const HEIGHT = 8
export const OWN = 16

/** @type {Readonly<Record<string, PropCode>>} */
export const BUILT_IN = { x: X, y: Y, vx: VX, vy: VY, angle: ANGLE, scale: SCALE, opacity: OPACITY, width: WIDTH, height: HEIGHT }

/**
 * @param {World} world
 * @param {number} id
 * @param {PropCode} code
 * @returns {number}
 */
export function readProp(world, id, code) {
  switch (code) {
    case X:
      return world.x[id]
    case Y:
      return world.y[id]
    case VX:
      return world.vx[id]
    case VY:
      return world.vy[id]
    case ANGLE:
      return world.angle[id]
    case SCALE:
      return world.scale[id]
    case OPACITY:
      return world.opacity[id]
    case WIDTH:
      return world.w[id]
    case HEIGHT:
      return world.h[id]
    default:
      return world.numbers[id * world.numberCount + code - OWN]
  }
}

/**
 * @param {World} world
 * @param {number} id
 * @param {PropCode} code
 * @param {number} value
 */
export function writeProp(world, id, code, value) {
  switch (code) {
    case X:
      world.x[id] = value
      return
    case Y:
      world.y[id] = value
      return
    case VX:
      world.vx[id] = value
      return
    case VY:
      world.vy[id] = value
      return
    case ANGLE:
      world.angle[id] = value
      return
    case SCALE:
      world.resize(id, Math.max(0.01, value))
      return
    case OPACITY:
      world.opacity[id] = Math.max(0, Math.min(100, value))
      return
    default:
      if (code >= OWN) world.numbers[id * world.numberCount + code - OWN] = value
  }
}
