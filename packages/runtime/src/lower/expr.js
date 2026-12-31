/** @import { Expr, InstanceProp } from '@minijs/lang' */
import { miniError } from '@minijs/lang'
import { TICKS_PER_SECOND } from '../config.js'
import { stickIndex } from '../input.js'
import { WORLD_NUMBERS } from '../effects.js'
import { BUILT_IN, OWN, X, Y, VX, VY, readProp } from '../props.js'
import { pointerX, pointerY } from './context.js'
import { lowerPlace } from './place.js'
/** @import { Catalog } from '../catalog.js' */
/** @import { NumFn } from './context.js' */

/**
 * @param {Expr} expr
 * @param {Catalog} catalog
 * @returns {NumFn}
 */
export function lowerExpr(expr, catalog) {
  switch (expr.kind) {
    case 'number': {
      const value = expr.value
      return () => value
    }
    case 'var': {
      const slot = catalog.varId(expr.name)
      return (c) => c.vars[slot]
    }
    case 'prop':
      if (expr.thing === 'tile' && !catalog.typeIds.has('tile')) return lowerHitTile(expr.prop)
      return lowerProp(catalog.typeId(expr.thing), propCode(catalog, expr.thing, expr.prop))
    case 'between': {
      const from = lowerPlace(expr.from, catalog)
      const to = lowerPlace(expr.to, catalog)
      const angle = expr.what === 'angle'
      // `distance from bat to nearest player`: nearest to the bat.
      const self = [expr.from, expr.to].map((p) => (p.kind === 'thing' && !p.nearest ? catalog.typeId(p.thing) : -1))
      return (c) => {
        if (!from(c, self[1] < 0 ? -1 : c.resolve(self[1]))) return 0
        const x = c.px
        const y = c.py
        if (!to(c, self[0] < 0 ? -1 : c.resolve(self[0]))) return 0
        return angle ? (Math.atan2(y - c.py, c.px - x) * 180) / Math.PI : Math.hypot(c.px - x, c.py - y)
      }
    }
    case 'camera':
      return expr.axis === 'x' ? (c) => c.camera.x : (c) => c.camera.y
    case 'world': {
      const index = WORLD_NUMBERS.indexOf(expr.name)
      return (c) => c.effects.readWorld(index)
    }
    case 'round': {
      const value = lowerExpr(expr.value, catalog)
      return (c) => Math.round(value(c))
    }
    case 'pick': {
      const left = lowerExpr(expr.left, catalog)
      const right = lowerExpr(expr.right, catalog)
      if (expr.which === 'bigger') return (c) => Math.max(left(c), right(c))
      if (expr.which === 'smaller') return (c) => Math.min(left(c), right(c))
      return (c) => {
        const a = left(c)
        const b = right(c)
        return b === 0 ? 0 : a - Math.floor(a / b) * b
      }
    }
    case 'stateTime': {
      const m = catalog.machineIndex(expr.thing)
      if (expr.thing === null) return (c) => c.machines.machines[m].gameTicks / TICKS_PER_SECOND
      const t = catalog.typeId(expr.thing)
      return (c) => {
        const id = c.resolve(t)
        return id < 0 ? 0 : c.world.stateTicks[id] / TICKS_PER_SECOND
      }
    }
    case 'count': {
      const t = catalog.typeId(expr.thing)
      return (c) => c.world.counts[t]
    }
    case 'stick': {
      const i = stickIndex(expr.pad, expr.side, expr.axis)
      return (c) => c.input.stick(i)
    }
    case 'mouse':
      return expr.axis === 'x' ? (c) => pointerX(c) : (c) => pointerY(c)
    case 'random': {
      const min = lowerExpr(expr.min, catalog)
      const max = lowerExpr(expr.max, catalog)
      return (c) => {
        let lo = Math.ceil(min(c))
        let hi = Math.floor(max(c))
        if (hi < lo) {
          const swap = lo
          lo = hi
          hi = swap
        }
        return lo + Math.floor(c.random() * (hi - lo + 1))
      }
    }
    case 'binary': {
      const left = lowerExpr(expr.left, catalog)
      const right = lowerExpr(expr.right, catalog)
      switch (expr.op) {
        case '+':
          return (c) => left(c) + right(c)
        case '-':
          return (c) => left(c) - right(c)
        case '*':
          return (c) => left(c) * right(c)
        case '/': {
          let warned = false
          const loc = expr.loc
          return (c) => {
            const divisor = right(c)
            if (divisor === 0) {
              if (!warned) {
                warned = true
                c.control.error(
                  miniError(
                    'runtime-math',
                    loc,
                    'Something got divided by zero here.',
                    'I used 0 as the answer. Check the number after the "/".',
                  ),
                )
              }
              return 0
            }
            return left(c) / divisor
          }
        }
      }
    }
  }
}

/**
 * `tile x` and `tile y`: the top-left corner of the tile this rule touched. 0 outside such a rule.
 * @param {InstanceProp} prop
 * @returns {NumFn}
 */
function lowerHitTile(prop) {
  return prop === 'x'
    ? (c) => {
        if (c.hitMap < 0) return 0
        const map = c.tiles.maps[c.hitMap]
        return map.x + c.hitCol * map.tileW
      }
    : (c) => {
        if (c.hitMap < 0) return 0
        const map = c.tiles.maps[c.hitMap]
        return map.y + c.hitRow * map.tileH
      }
}

/**
 * @param {Catalog} catalog
 * @param {string} thing
 * @param {InstanceProp} prop
 * @returns {number}
 */
export function propCode(catalog, thing, prop) {
  if (Object.hasOwn(BUILT_IN, prop)) return BUILT_IN[prop]
  const type = catalog.typeOf(catalog.typeId(thing))
  const own = type.numberIds.get(prop)
  if (own === undefined) throw new Error(`Thing "${type.name}" has no number "${prop}"`)
  return OWN + own
}

/**
 * @param {number} t
 * @param {number} code
 * @returns {NumFn}
 */
function lowerProp(t, code) {
  switch (code) {
    case X:
      return (c) => {
        const id = c.resolve(t)
        return id < 0 ? 0 : c.world.x[id]
      }
    case Y:
      return (c) => {
        const id = c.resolve(t)
        return id < 0 ? 0 : c.world.y[id]
      }
    case VX:
      return (c) => {
        const id = c.resolve(t)
        return id < 0 ? 0 : c.world.vx[id]
      }
    case VY:
      return (c) => {
        const id = c.resolve(t)
        return id < 0 ? 0 : c.world.vy[id]
      }
    default:
      return (c) => {
        const id = c.resolve(t)
        return id < 0 ? 0 : readProp(c.world, id, code)
      }
  }
}
