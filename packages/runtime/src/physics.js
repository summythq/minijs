// Physics step. See docs/spec.md section 5.1 step 3.
//
// Per instance (not fixed): optional gravity, then move on x and push out of
// solids, then move on y and push out of solids. Fast movers are substepped so
// they cannot tunnel through thin walls.

/** @import { Catalog } from './catalog.js' */
import { EPSILON, MAX_SUBSTEPS } from './config.js'
/** @import { SpatialHash } from './spatial-hash.js' */
/** @import { World } from './world.js' */
/** @import { TileWorld } from './tiles/tile-world.js' */

/**
 * Strict overlap: true only when boxes penetrate deeper than EPSILON on both axes.
 * @param {number} ax
 * @param {number} ay
 * @param {number} aw
 * @param {number} ah
 * @param {number} bx
 * @param {number} by
 * @param {number} bw
 * @param {number} bh
 * @returns {boolean}
 */
export function overlapsStrict(ax, ay, aw, ah, bx, by, bw, bh) {
  return ax < bx + bw - EPSILON && ax + aw > bx + EPSILON && ay < by + bh - EPSILON && ay + ah > by + EPSILON
}

/**
 * Inclusive overlap: edge contact (within EPSILON) counts. Used for `touches`.
 * @param {number} ax
 * @param {number} ay
 * @param {number} aw
 * @param {number} ah
 * @param {number} bx
 * @param {number} by
 * @param {number} bw
 * @param {number} bh
 * @returns {boolean}
 */
export function touchesInclusive(ax, ay, aw, ah, bx, by, bw, bh) {
  return ax <= bx + bw + EPSILON && ax + aw + EPSILON >= bx && ay <= by + bh + EPSILON && ay + ah + EPSILON >= by
}

export class Physics {
  /** @type {Catalog} */
  catalog
  /** @type {SpatialHash} */
  hash
  /** @type {TileWorld | null} */
  tiles = null
  gravity = 0

  /**
   * @param {Catalog} catalog
   * @param {SpatialHash} hash
   */
  constructor(catalog, hash) {
    this.catalog = catalog
    this.hash = hash
  }

  /**
   * @param {World} world
   * @param {number} gravity
   */
  step(world, gravity) {
    const types = this.catalog.types
    this.gravity = gravity
    let solidCount = 0

    // Pass 1: remember last tick's contacts, apply gravity, drag and top speed, count solids.
    for (let t = 0; t < types.length; t++) {
      const type = types[t]
      const list = world.lists[t]
      const count = world.counts[t]
      const applyGravity = type.falls && !type.fixed && gravity !== 0
      const keep = 1 - type.drag
      const limit = type.topSpeed
      for (let i = 0; i < count; i++) {
        const id = list[i]
        world.wasGround[id] = world.wasGround[id] === 2 ? 1 : world.onGround[id]
        world.onGround[id] = 0
        world.landed[id] = 0
        world.wasHits[id] = world.hits[id]
        world.hits[id] = 0
        if (applyGravity) world.vy[id] = world.vy[id] + gravity
        if (keep !== 1) {
          // Falling things only slow down sideways, so drag never holds them in the air.
          world.vx[id] *= keep
          if (!type.falls) world.vy[id] *= keep
        }
        if (limit > 0) {
          if (type.falls) world.vx[id] = Math.max(-limit, Math.min(limit, world.vx[id]))
          else {
            const speed = Math.hypot(world.vx[id], world.vy[id])
            if (speed > limit) {
              world.vx[id] *= limit / speed
              world.vy[id] *= limit / speed
            }
          }
        }
      }
      if (type.solid) solidCount += count
    }

    // Pass 2: index solids by the box they sweep this tick, so candidates stay valid while they move.
    this.hash.clear(solidCount, world.capacity)
    if (solidCount > 0) {
      for (let t = 0; t < types.length; t++) {
        const type = types[t]
        if (!type.solid) continue
        const list = world.lists[t]
        const count = world.counts[t]
        for (let i = 0; i < count; i++) {
          const id = list[i]
          const dx = type.fixed ? world.mx[id] : world.vx[id] + world.mx[id]
          const dy = type.fixed ? world.my[id] : world.vy[id] + world.my[id]
          const x = world.x[id] + world.boxX[id]
          const y = world.y[id] + world.boxY[id]
          this.hash.insert(
            id,
            dx < 0 ? x + dx : x,
            dy < 0 ? y + dy : y,
            world.boxW[id] + Math.abs(dx),
            world.boxH[id] + Math.abs(dy),
          )
        }
      }
    }

    // Pass 3: fixed things go first, so whatever stands on them can ride along.
    for (let t = 0; t < types.length; t++) {
      if (!types[t].fixed) continue
      const list = world.lists[t]
      const count = world.counts[t]
      for (let i = 0; i < count; i++) {
        const id = list[i]
        world.x[id] = world.x[id] + world.mx[id]
        world.y[id] = world.y[id] + world.my[id]
        world.mx[id] = 0
        world.my[id] = 0
      }
    }

    // Pass 4: move everything else, and push it out of what it runs into.
    const tiles = this.tiles !== null && this.tiles.active
    for (let t = 0; t < types.length; t++) {
      const type = types[t]
      if (type.fixed) continue
      const list = world.lists[t]
      const count = world.counts[t]
      const collides = type.solid && (solidCount > 1 || tiles)
      for (let i = 0; i < count; i++) {
        const id = list[i]
        const dx = world.vx[id] + world.mx[id]
        const dy = world.vy[id] + world.my[id]
        if (collides) {
          if (world.ground[id] >= 0) this.ride(world, id)
          if (dx !== 0) this.moveX(world, id, dx, type.bounce)
          if (dy !== 0) this.moveY(world, id, dy, type.bounce)
          if (world.onGround[id] === 1 && world.wasGround[id] === 0) world.landed[id] = 1
        } else {
          world.x[id] = world.x[id] + dx
          world.y[id] = world.y[id] + dy
        }
        world.mx[id] = 0
        world.my[id] = 0
      }
    }
  }

  /**
   * Go along with the moving platform it stood on last tick.
   * @param {World} world
   * @param {number} id
   * @private
   */
  ride(world, id) {
    const platform = world.ground[id]
    world.ground[id] = -1
    if (world.alive[platform] !== 1 || !this.catalog.types[world.type[platform]].fixed) return
    const dx = world.x[platform] - world.prevX[platform]
    const dy = world.y[platform] - world.prevY[platform]
    if (dy !== 0) world.y[id] = world.y[id] + dy
    if (dx === 0) return
    const vx = world.vx[id]
    this.moveX(world, id, dx, 0)
    world.vx[id] = vx
    world.hits[id] = 0
  }

  /**
   * @param {number} distance
   * @param {number} size
   * @returns {number}
   * @private
   */
  substeps(distance, size) {
    const limit = Math.max(1, size / 2)
    return Math.min(MAX_SUBSTEPS, Math.max(1, Math.ceil(Math.abs(distance) / limit)))
  }

  /**
   * @param {World} world
   * @param {number} id
   * @param {number} dx
   * @param {number} bounce
   * @private
   */
  moveX(world, id, dx, bounce) {
    const types = this.catalog.types
    const w = world.boxW[id]
    const h = world.boxH[id]
    const inX = world.boxX[id]
    const y = world.y[id] + world.boxY[id]
    const steps = this.substeps(dx, w)
    const part = dx / steps
    for (let s = 0; s < steps; s++) {
      const start = world.x[id] + inX
      let x = start + part
      const n = this.hash.query(x, y, w, h)
      let blocked = false
      for (let k = 0; k < n; k++) {
        const other = this.hash.results[k]
        if (other === id || world.alive[other] !== 1 || types[world.type[other]].fromAbove) continue
        const ox = world.x[other] + world.boxX[other]
        const ow = world.boxW[other]
        if (!overlapsStrict(x, y, w, h, ox, world.y[other] + world.boxY[other], ow, world.boxH[other])) continue
        blocked = true
        x = part > 0 ? Math.min(x, ox - w) : Math.max(x, ox + ow)
      }
      const tiles = this.tiles
      if (tiles !== null && tiles.active) {
        x = tiles.resolveX(x, y, w, h, part)
        if (tiles.blocked) blocked = true
      }
      if (blocked) {
        // Never snap backwards past the start: an instance spawned inside a wall stays put.
        world.x[id] = (part > 0 ? Math.max(x, start) : Math.min(x, start)) - inX
        world.vx[id] = bounce === 0 ? 0 : -world.vx[id] * bounce
        world.hits[id] |= part > 0 ? 2 : 1
        return
      }
      world.x[id] = x - inX
    }
  }

  /**
   * @param {World} world
   * @param {number} id
   * @param {number} dy
   * @param {number} bounce
   * @private
   */
  moveY(world, id, dy, bounce) {
    const types = this.catalog.types
    const w = world.boxW[id]
    const h = world.boxH[id]
    const inY = world.boxY[id]
    const x = world.x[id] + world.boxX[id]
    const steps = this.substeps(dy, h)
    const part = dy / steps
    for (let s = 0; s < steps; s++) {
      const start = world.y[id] + inY
      let y = start + part
      const n = this.hash.query(x, y, w, h)
      let blocked = false
      let ground = -1
      // How far something moved up into it this tick: that much it may be lifted.
      let lift = 0
      for (let k = 0; k < n; k++) {
        const other = this.hash.results[k]
        if (other === id || world.alive[other] !== 1) continue
        const oy = world.y[other] + world.boxY[other]
        const oh = world.boxH[other]
        if (!overlapsStrict(x, y, w, h, world.x[other] + world.boxX[other], oy, world.boxW[other], oh)) continue
        if (types[world.type[other]].fromAbove) {
          // A ledge only stops what comes down on it from above.
          const moved = Math.abs(world.y[other] - world.prevY[other])
          if (part < 0 || start + h > oy + moved + EPSILON) continue
        }
        blocked = true
        if (part > 0) {
          if (oy - h <= y) ground = other
          if (types[world.type[other]].fixed) lift = Math.max(lift, world.prevY[other] - world.y[other])
          y = Math.min(y, oy - h)
        } else y = Math.max(y, oy + oh)
      }
      const tiles = this.tiles
      if (tiles !== null && tiles.active) {
        y = tiles.resolveY(x, y, w, h, part, start)
        if (tiles.blocked) {
          blocked = true
          ground = -1
        }
      }
      if (blocked) {
        world.y[id] = (part > 0 ? Math.max(y, start - lift) : Math.min(y, start)) - inY
        const speed = world.vy[id]
        world.vy[id] = 0
        if (bounce !== 0) {
          const back = -speed * bounce
          // Small bounces end, so things come to rest.
          const falling = types[world.type[id]].falls && this.gravity > 0
          if (part < 0 || !falling || -back > this.gravity * 2) world.vy[id] = back
        }
        if (part > 0) {
          world.onGround[id] = 1
          world.ground[id] = ground
        } else world.hits[id] |= 4
        return
      }
      world.y[id] = y - inY
    }
  }
}
