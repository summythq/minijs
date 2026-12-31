// Which thing a condition or number is about. `if enemy health is below 1` is about
// enemies, so it is asked once for every enemy.

/** @import { Condition, Expr, Place } from '@minijs/lang' */
/** @import { Catalog } from '../catalog.js' */
import { BUILT_IN } from '../props.js'

/** @param {string} name @param {Catalog} catalog @returns {number} */
const typeOf = (name, catalog) => (name.startsWith('other ') ? -1 : (catalog.typeIds.get(name) ?? -1))

/**
 * The first thing a number is about, or -1.
 * @param {Expr} e
 * @param {Catalog} catalog
 * @param {boolean} ownOnly Only numbers that things got with `has`, or that are always per copy.
 * @returns {number}
 */
export function exprSubject(e, catalog, ownOnly = false) {
  switch (e.kind) {
    case 'prop':
      if (ownOnly && Object.hasOwn(BUILT_IN, e.prop) && !['angle', 'scale', 'opacity'].includes(e.prop)) return -1
      return typeOf(e.thing, catalog)
    case 'stateTime':
      return e.thing === null || ownOnly ? -1 : typeOf(e.thing, catalog)
    case 'between': {
      const from = placeSubject(e.from, catalog)
      return from >= 0 ? from : placeSubject(e.to, catalog)
    }
    case 'round':
      return exprSubject(e.value, catalog, ownOnly)
    case 'random': {
      const min = exprSubject(e.min, catalog, ownOnly)
      return min >= 0 ? min : exprSubject(e.max, catalog, ownOnly)
    }
    case 'binary':
    case 'pick': {
      const left = exprSubject(e.left, catalog, ownOnly)
      return left >= 0 ? left : exprSubject(e.right, catalog, ownOnly)
    }
    default:
      return -1
  }
}

/** @param {Place} place @param {Catalog} catalog @returns {number} */
function placeSubject(place, catalog) {
  return place.kind === 'thing' && !place.nearest ? typeOf(place.thing, catalog) : -1
}

/**
 * The first thing a condition is about, or -1.
 * @param {Condition} cond
 * @param {Catalog} catalog
 * @param {boolean} ownOnly
 * @returns {number}
 */
export function conditionSubject(cond, catalog, ownOnly = false) {
  switch (cond.kind) {
    case 'compare': {
      const left = exprSubject(cond.left, catalog, ownOnly)
      return left >= 0 ? left : exprSubject(cond.right, catalog, ownOnly)
    }
    case 'touchingThing':
    case 'onScreen':
      return typeOf(cond.thing, catalog)
    case 'onGround':
    case 'mouseOver':
    case 'onTile':
    case 'touchingTile':
      return ownOnly ? -1 : typeOf(cond.thing, catalog)
    case 'inState':
      return ownOnly || cond.thing === null ? -1 : typeOf(cond.thing, catalog)
    case 'and':
    case 'or': {
      const left = conditionSubject(cond.left, catalog, ownOnly)
      return left >= 0 ? left : conditionSubject(cond.right, catalog, ownOnly)
    }
    case 'not':
      return conditionSubject(cond.operand, catalog, ownOnly)
    default:
      return -1
  }
}

/**
 * Things a condition finds when it is true: `if player is touching coin` is then about that coin.
 * @param {Condition} cond
 * @param {Catalog} catalog
 * @returns {number[]}
 */
export function foundTypes(cond, catalog) {
  if (cond.kind === 'touchingThing') return [catalog.typeId(cond.other === cond.thing ? `other ${cond.other}` : cond.other)]
  if (cond.kind === 'and') return [...foundTypes(cond.left, catalog), ...foundTypes(cond.right, catalog)]
  return []
}
