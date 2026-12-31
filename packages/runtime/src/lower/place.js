/** @import { Place } from '@minijs/lang' */
/** @import { Catalog } from '../catalog.js' */
/** @import { RuleContext } from './context.js' */
import { pointerX, pointerY } from './context.js'
import { lowerExpr } from './expr.js'

/**
 * Find a place and write it to c.px, c.py. Things and the mouse give their middle.
 * `id` is who is looking, for `nearest`. Returns false when the thing is not there.
 * @typedef {(c: RuleContext, id: number) => boolean} PlaceFn
 */

/**
 * @param {Place} place
 * @param {Catalog} catalog
 * @returns {PlaceFn}
 */
export function lowerPlace(place, catalog) {
  if (place.kind === 'mouse') {
    return (c) => {
      c.px = pointerX(c)
      c.py = pointerY(c)
      return true
    }
  }
  if (place.kind === 'point') {
    const x = lowerExpr(place.x, catalog)
    const y = lowerExpr(place.y, catalog)
    return (c) => {
      const px = x(c)
      c.py = y(c)
      c.px = px
      return true
    }
  }
  const t = catalog.typeId(place.thing)
  return (c, from) => {
    const id = place.nearest ? nearest(c, t, from) : c.resolve(t)
    if (id < 0) return false
    c.px = c.world.x[id] + c.world.w[id] / 2
    c.py = c.world.y[id] + c.world.h[id] / 2
    return true
  }
}

/**
 * @param {RuleContext} c
 * @param {number} t
 * @param {number} from
 * @returns {number}
 */
function nearest(c, t, from) {
  const world = c.world
  if (from < 0) return world.first(t)
  const x = world.x[from] + world.w[from] / 2
  const y = world.y[from] + world.h[from] / 2
  let best = -1
  let bestDistance = Infinity
  for (let i = 0; i < world.counts[t]; i++) {
    const id = world.lists[t][i]
    if (id === from || world.removing[id] === 1) continue
    const d = (world.x[id] + world.w[id] / 2 - x) ** 2 + (world.y[id] + world.h[id] / 2 - y) ** 2
    if (d < bestDistance) {
      bestDistance = d
      best = id
    }
  }
  return best
}
