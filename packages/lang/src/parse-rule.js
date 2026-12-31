// Triggers, actions, looks and text interpolation. See docs/spec.md section 4.6.

import { DEFAULT_TEXT_COLOR } from './ast.js'
import { CSS_COLOR_NAMES, normalizeColor } from './colors.js'
import { Cursor, ParseError, expected, fail } from './cursor.js'
import { didYouMean } from './errors.js'
import { lex } from './lexer.js'
import { isMouseAhead, isPropWord, parseCondition, parseExpr, parseKeyName, parseMouseButton, parsePadButton, parsePlace, parseThingName, startsValue } from './parse-expr.js'

/** @import { Action, Condition, Direction, Expr, Look, Over, SettableProp, TextPart, Trigger } from './ast.js' */
/** @import { Token } from './lexer.js' */

export const ACTION_WORDS = [
  'move',
  'push',
  'stop',
  'set',
  'add',
  'subtract',
  'make',
  'remove',
  'change',
  'play',
  'show',
  'hide',
  'log',
  'restart',
  'burst',
  'start',
  'switch',
  'if',
  'otherwise',
  'repeat',
  'for',
  'wait',
  'turn',
  'point',
  'face',
  'flip',
  'fade',
  'glide',
  'squash',
  'stretch',
  'shake',
  'flash',
  'pause',
  'resume',
  'keep',
  'wrap',
  'go',
]

/** @type {Record<string, import('./ast.js').Ease>} */
const EASES = { smoothly: 'smooth', steadily: 'steady', bouncily: 'bounce', springily: 'spring', quickly: 'quick', slowly: 'slow' }

const DIRECTIONS = new Set(['left', 'right', 'up', 'down'])
const NOT_SETTABLE = new Set(['width', 'height'])
const THING = 'the name of a thing'
const NUMBER_NAME = 'the name of a number'

/**
 * Parse a trigger after `when` was consumed. Does not consume the end of the line.
 * Event triggers are tried first; anything else is a rising-edge condition.
 * @param {Cursor} c
 * @returns {Trigger}
 */
export function parseTrigger(c) {
  const loc = c.peek().loc
  if (c.acceptWords('game', 'starts')) return { kind: 'gameStarts', guard: parseGuard(c), loc }
  if (isMouseEventAhead(c)) {
    const button = parseMouseButton(c)
    c.expectWord('is')
    const state = c.acceptWord('clicked') ? 'pressed' : parseState(c, '"clicked", "pressed", "held" or "released"')
    /** @type {string | null} */
    let thing = null
    if (c.acceptWord('on')) {
      c.acceptWord('the')
      thing = c.expectName(THING).text
    }
    return { kind: 'mouseClick', button, state, thing, guard: parseGuard(c), loc }
  }
  if (isPadEventAhead(c)) {
    const { pad, button } = parsePadButton(c)
    c.expectWord('is')
    return { kind: 'pad', pad, button, state: parseState(c), guard: parseGuard(c), loc }
  }
  if (c.isWord('game') && (c.isWord('enters', 1) || c.isWord('leaves', 1))) {
    c.next()
    const change = /** @type {'enters' | 'leaves'} */ (c.next().text)
    c.acceptWord('the')
    const state = c.expectName('the name of a state').text
    return { kind: 'stateChange', thing: null, state, change, guard: parseGuard(c), loc }
  }
  if (c.hasRooms && c.isWord('room')) {
    const at = c.isWord('starts', 1) || c.isWord('ends', 1) ? 1 : c.isWord('starts', 2) || c.isWord('ends', 2) ? 2 : 0
    if (at > 0) {
      c.next()
      const room = at === 2 ? c.expectName('the name of a room').text : null
      return { kind: 'room', room, change: /** @type {'starts' | 'ends'} */ (c.next().text), guard: parseGuard(c), loc }
    }
  }
  if (c.isWord('every') || c.isWord('after')) {
    const kind = /** @type {'every' | 'after'} */ (c.next().text)
    const seconds = c.expectPositive('a number of seconds')
    if (!c.acceptWord('seconds') && !c.acceptWord('second')) throw expected(c.peek(), '"seconds"')
    return { kind, seconds, guard: parseGuard(c), loc }
  }
  if (c.isWord('key', 1)) {
    const key = parseKeyName(c)
    c.expectWord('key')
    c.expectWord('is')
    return { kind: 'key', key, state: parseState(c), guard: parseGuard(c), loc }
  }
  const o = c.isWord('the') ? 1 : 0
  if (c.peek(o).kind === 'word' && c.isWord('is', o + 1) && STATES.has(c.peek(o + 2).text) && c.peek(o + 2).kind === 'word') {
    c.acceptWord('the')
    const name = c.expectName('the name of a control').text
    c.expectWord('is')
    return { kind: 'control', name, state: parseState(c), guard: parseGuard(c), loc }
  }
  if (c.peek(o).kind === 'word' && c.isWord('is', o + 1) && c.isWord('clicked', o + 2)) {
    const thing = thingName(c)
    c.pos += 2 // is clicked
    return { kind: 'mouseClick', button: 'left', state: 'pressed', thing, guard: parseGuard(c), loc }
  }
  if (c.peek(o).kind === 'word' && c.isWord('lands', o + 1)) {
    const thing = thingName(c)
    c.next()
    return { kind: 'lands', thing, guard: parseGuard(c), loc }
  }
  if (c.peek(o).kind === 'word' && c.isWord('bumps', o + 1)) {
    const thing = thingName(c)
    c.next()
    if (!c.acceptWord('a')) c.acceptWord('the')
    const side = c.acceptWord('wall') ? 'wall' : c.acceptWord('ceiling') ? 'ceiling' : c.acceptWord('something') ? 'any' : null
    if (side === null) throw expected(c.peek(), '"wall", "ceiling" or "something"', 'Write it like: when enemy bumps a wall')
    return { kind: 'bumps', thing, side, guard: parseGuard(c), loc }
  }
  if (c.peek(o).kind === 'word' && (c.isWord('changes', o + 1) || (isPropWord(c, c.peek(o + 1)) && c.isWord('changes', o + 2)))) {
    const value = parseExpr(c)
    c.expectWord('changes')
    return { kind: 'changes', value, guard: parseGuard(c), loc }
  }
  if (c.peek(o).kind === 'word' && c.isWord('touches', o + 1)) {
    c.acceptWord('the')
    const a = c.expectName(THING).text
    c.expectWord('touches')
    c.acceptWord('the')
    if (c.isWord('a') || c.isWord('an')) {
      if (c.isWord('tile', 1) || c.isWord('tile', 2)) c.next()
    }
    if (c.isWord('any') && c.isWord('tile', 1)) {
      c.pos += 2
      return { kind: 'touchTile', thing: a, tile: null, guard: parseGuard(c), loc }
    }
    if (c.isWord('tile')) {
      c.next()
      return { kind: 'touchTile', thing: a, tile: null, guard: parseGuard(c), loc }
    }
    if (c.isWord('tile', 1)) {
      const tile = c.expectName('the name of a tile').text
      c.next()
      return { kind: 'touchTile', thing: a, tile, guard: parseGuard(c), loc }
    }
    const b = c.expectName(THING).text
    return { kind: 'touch', a, b, guard: parseGuard(c), loc }
  }
  if (c.peek(o).kind === 'word' && c.isWord('enters', o + 1)) {
    c.acceptWord('the')
    const thing = c.expectName(THING).text
    c.next()
    c.acceptWord('the')
    const state = c.expectName('the name of a state').text
    return { kind: 'stateChange', thing, state, change: 'enters', guard: parseGuard(c), loc }
  }
  if (c.peek(o).kind === 'word' && c.isWord('leaves', o + 1)) {
    c.acceptWord('the')
    const thing = c.expectName(THING).text
    c.expectWord('leaves')
    c.acceptWord('the')
    if (!c.isWord('screen')) {
      const state = c.expectName('"screen" or the name of a state').text
      return { kind: 'stateChange', thing, state, change: 'leaves', guard: parseGuard(c), loc }
    }
    c.expectWord('screen')
    return { kind: 'leavesScreen', thing, guard: parseGuard(c), loc }
  }
  return { kind: 'condition', condition: parseCondition(c), loc }
}

const STATES = new Set(['pressed', 'held', 'released'])

/**
 * @param {Cursor} c
 * @param {string} [what]
 * @returns {'pressed' | 'held' | 'released'}
 */
function parseState(c, what = '"pressed", "held" or "released"') {
  const t = c.peek()
  if (t.kind !== 'word' || !STATES.has(t.text)) throw expected(t, what)
  c.next()
  return /** @type {'pressed' | 'held' | 'released'} */ (t.text)
}

/**
 * A mouse button event, not a condition like `mouse is over coin` or `mouse x is above 3`.
 * @param {Cursor} c
 */
function isMouseEventAhead(c) {
  if (!isMouseAhead(c)) return false
  const o = c.isWord('mouse') ? 2 : 3
  return c.isWord('clicked', o) || (c.peek(o).kind === 'word' && STATES.has(c.peek(o).text))
}

/**
 * `gamepad [N] BUTTON is ...`, not `gamepad stick x is above 0.5`.
 * @param {Cursor} c
 */
function isPadEventAhead(c) {
  if (!c.isWord('gamepad')) return false
  let o = 1
  if (c.peek(o).kind === 'number') o++
  return c.isWord('is', o + 1)
}

/**
 * @param {Cursor} c
 * @returns {Condition | null}
 */
function parseGuard(c) {
  return c.acceptWord('and') ? parseCondition(c) : null
}

/**
 * @param {Cursor} c
 * @returns {Direction}
 */
function parseDirection(c) {
  const t = c.peek()
  if (t.kind !== 'word' || !DIRECTIONS.has(t.text)) throw expected(t, 'a direction (left, right, up or down)', 'You can also move something forward, or toward another thing.')
  c.next()
  return /** @type {Direction} */ (t.text)
}

/**
 * A thing name with an optional leading `the`.
 * @param {Cursor} c
 * @returns {string}
 */
function thingName(c) {
  return parseThingName(c, THING)
}

/**
 * `over 2 seconds`, then maybe how: `smoothly`, `bouncily`, ... Null when there is no `over`.
 * @param {Cursor} c
 * @returns {Over | null}
 */
function parseOver(c) {
  if (!c.acceptWord('over')) return null
  const seconds = parseSeconds(c)
  const t = c.peek()
  /** @type {import('./ast.js').Ease} */
  let ease = 'smooth'
  if (t.kind === 'word') {
    if (!Object.hasOwn(EASES, t.text)) {
      throw fail('unknown-word', t.loc, `I don't know what "${t.text}" means here.`, didYouMean(t.text, Object.keys(EASES)) ?? `You can say how: ${Object.keys(EASES).join(', ')}.`)
    }
    ease = EASES[c.next().text]
  }
  return { seconds, ease }
}

/** @param {Cursor} c @returns {Expr} */
function parseSeconds(c) {
  const value = parseExpr(c)
  if (!c.acceptWord('seconds') && !c.acceptWord('second')) throw expected(c.peek(), '"seconds"')
  return value
}

/** `for 2 seconds`, or null. @param {Cursor} c @returns {Expr | null} */
function parseFor(c) {
  return c.acceptWord('for') ? parseSeconds(c) : null
}

/**
 * One action line. Does not consume the end of the line.
 * @param {Cursor} c
 * @returns {Action}
 */
export function parseAction(c) {
  const first = c.peek()
  const loc = first.loc
  if (first.kind !== 'word') throw expected(first, 'an action like "move" or "show"')
  switch (first.text) {
    case 'move':
    case 'push': {
      c.next()
      const thing = thingName(c)
      if (c.isWord('forward') || c.isWord('back')) {
        const back = c.next().text === 'back'
        return { kind: 'forward', how: first.text, thing, back, amount: parseExpr(c), loc }
      }
      if (c.isWord('toward') || c.isWord('towards') || c.isWord('away')) {
        const away = c.next().text === 'away'
        if (away) c.expectWord('from', `Write it like: ${first.text} ${thing} away from player 2`)
        const place = parsePlace(c)
        c.acceptWord('by')
        const amount = parseExpr(c)
        const aroundWalls = c.acceptWords('around', 'walls')
        if (aroundWalls && (first.text === 'push' || away)) throw fail('misplaced', loc, '"around walls" only works with "move ... toward".', `Write it like: move ${thing} toward player 1 around walls`)
        return { kind: 'aim', how: first.text, thing, place, away, amount, aroundWalls, loc }
      }
      const dir = parseDirection(c)
      return { kind: first.text, thing, dir, amount: parseExpr(c), loc }
    }
    case 'stop': {
      c.next()
      if (c.acceptWord('game')) return { kind: 'stopGame', loc }
      if (c.isWord('animation') && c.isWord('on', 1)) {
        c.pos += 2
        return { kind: 'stopAnimation', thing: thingName(c), loc }
      }
      if (c.isWord('music') && c.atEndAfter(1)) {
        c.next()
        return { kind: 'stopMusic', loc }
      }
      if (c.isWord('everywhere', 1)) {
        const name = c.expectName('the name of a particle effect').text
        c.next()
        return { kind: 'stopParticles', name, thing: null, loc }
      }
      if (c.isWord('on', 1)) {
        const name = c.expectName('the name of a particle effect').text
        c.next()
        return { kind: 'stopParticles', name, thing: thingName(c), loc }
      }
      return { kind: 'halt', thing: thingName(c), loc }
    }
    case 'burst': {
      c.next()
      const name = c.expectName('the name of a particle effect').text
      if (c.acceptWord('on')) return { kind: 'burst', name, thing: thingName(c), x: null, y: null, loc }
      c.expectWord('at', 'Write it like: burst sparkle at 40, 100, or: burst sparkle on the coin')
      const x = parseExpr(c)
      expectComma(c)
      return { kind: 'burst', name, thing: null, x, y: parseExpr(c), loc }
    }
    case 'start': {
      c.next()
      const name = c.expectName('the name of a particle effect').text
      if (c.acceptWord('on')) {
        if (c.isWord('the') && c.isWord('screen', 1)) {
          c.pos += 2
          return { kind: 'startParticles', name, where: 'screen', thing: null, x: null, y: null, loc }
        }
        return { kind: 'startParticles', name, where: 'thing', thing: thingName(c), x: null, y: null, loc }
      }
      c.expectWord('at', 'Write it like: start smoke on the chimney, or: start snow on the screen')
      const x = parseExpr(c)
      expectComma(c)
      return { kind: 'startParticles', name, where: 'point', thing: null, x, y: parseExpr(c), loc }
    }
    case 'wait': {
      c.next()
      return { kind: 'wait', seconds: parseSeconds(c), loc }
    }
    case 'turn': {
      c.next()
      const thing = thingName(c)
      if (c.acceptWord('around')) return { kind: 'turnAround', thing, loc }
      if (c.acceptWord('to')) {
        const value = parseExpr(c)
        const over = parseOver(c)
        return over
          ? { kind: 'setOver', thing, prop: 'angle', value, relative: 0, over, loc }
          : { kind: 'setProp', thing, prop: 'angle', value, loc }
      }
      const t = c.peek()
      if (!c.isWord('left') && !c.isWord('right')) throw expected(t, '"left", "right", "to" or "around"', `Write it like: turn ${thing} right 5`)
      c.next()
      const sign = t.text === 'left' ? 1 : -1
      const amount = parseExpr(c)
      const over = parseOver(c)
      return over
        ? { kind: 'setOver', thing, prop: 'angle', value: amount, relative: sign, over, loc }
        : { kind: 'turn', thing, sign, amount, loc }
    }
    case 'point': {
      c.next()
      const thing = thingName(c)
      c.expectWord('at', `Write it like: point ${thing} at the mouse`)
      if (c.isWord('the') && c.isWord('mouse', 1)) c.next()
      return { kind: 'pointAt', thing, place: parsePlace(c), loc }
    }
    case 'face': {
      c.next()
      const thing = thingName(c)
      if (!c.isWord('left') && !c.isWord('right')) throw expected(c.peek(), '"left" or "right"', `Write it like: face ${thing} left`)
      return { kind: 'face', thing, to: /** @type {'left' | 'right'} */ (c.next().text), loc }
    }
    case 'flip': {
      c.next()
      return { kind: 'face', thing: thingName(c), to: 'other', loc }
    }
    case 'fade': {
      c.next()
      const thing = thingName(c)
      /** @type {Expr} */
      let value
      if (c.isWord('in') || c.isWord('out')) value = { kind: 'number', value: c.next().text === 'in' ? 100 : 0, loc }
      else {
        c.expectWord('to', `Write it like: fade ${thing} out, or: fade ${thing} to 50`)
        value = parseExpr(c)
      }
      const over = parseOver(c) ?? { seconds: /** @type {Expr} */ ({ kind: 'number', value: 0.5, loc }), ease: /** @type {const} */ ('steady') }
      return { kind: 'setOver', thing, prop: 'opacity', value, relative: 0, over, loc }
    }
    case 'glide': {
      c.next()
      const thing = thingName(c)
      c.expectWord('to', `Write it like: glide ${thing} to 100, 50 over 2 seconds`)
      const place = parsePlace(c)
      const over = parseOver(c)
      if (over === null) throw expected(c.peek(), '"over" and a time', `Write it like: glide ${thing} to 100, 50 over 2 seconds`)
      return { kind: 'glide', thing, place, over, loc }
    }
    case 'squash':
    case 'stretch': {
      c.next()
      const thing = thingName(c)
      c.acceptWord('by')
      const amount = c.atLineEnd() ? /** @type {Expr} */ ({ kind: 'number', value: 30, loc }) : parseExpr(c)
      return { kind: 'squash', thing, amount, stretch: first.text === 'stretch', loc }
    }
    case 'shake': {
      c.next()
      c.acceptWord('the')
      if (!c.acceptWord('camera') && !c.acceptWord('screen')) throw expected(c.peek(), '"camera"', 'Write it like: shake camera 4')
      return { kind: 'shake', amount: parseExpr(c), seconds: parseFor(c), loc }
    }
    case 'flash': {
      c.next()
      const o = c.isWord('the') ? 1 : 0
      /** @type {string | null} */
      let thing = null
      if (c.isWord('screen', o)) c.pos += o + 1
      else thing = thingName(c)
      const color = c.peek().kind === 'color' || (c.peek().kind === 'word' && !c.isWord('for')) ? parseColorWords(c, 'a color') : 'white'
      return { kind: 'flash', thing, color, seconds: parseFor(c), loc }
    }
    case 'pause':
    case 'resume': {
      c.next()
      c.expectWord('game')
      return { kind: 'pause', on: first.text === 'pause', seconds: first.text === 'pause' ? parseFor(c) : null, loc }
    }
    case 'keep': {
      c.next()
      const thing = thingName(c)
      c.expectWord('on', `Write it like: keep ${thing} on the screen`)
      c.acceptWord('the')
      c.expectWord('screen')
      return { kind: 'edges', thing, wrap: false, loc }
    }
    case 'wrap': {
      c.next()
      const thing = thingName(c)
      c.expectWord('around', `Write it like: wrap ${thing} around the screen`)
      c.acceptWord('the')
      c.expectWord('screen')
      return { kind: 'edges', thing, wrap: true, loc }
    }
    case 'go': {
      c.next()
      c.expectWord('to', 'Write it like: go to room cave')
      /** @type {string | null} */
      let room = null
      if (c.acceptWord('the') || c.isWord('next')) {
        c.expectWord('next', 'Write it like: go to the next room')
        c.expectWord('room')
      } else {
        c.expectWord('room', 'Write it like: go to room cave')
        room = c.expectName('the name of a room').text
      }
      return { kind: 'goToRoom', room, again: false, ...parseCover(c), loc }
    }
    case 'hide': {
      c.next()
      if (c.isWord('text') && (c.atEndAfter(1) || c.isWord('on', 1))) {
        c.next()
        return { kind: 'hideText', thing: c.acceptWord('on') ? thingName(c) : null, loc }
      }
      if (!c.isWord('tilemap')) return { kind: 'setProp', thing: thingName(c), prop: 'opacity', value: { kind: 'number', value: 0, loc }, loc }
      c.expectWord('tilemap', 'Write it like: hide tilemap level-2')
      return { kind: 'showTilemap', name: c.expectName('the name of a tilemap').text, show: false, loc }
    }
    case 'switch': {
      c.next()
      c.expectWord('to', 'Write it like: switch to tilemap level-2')
      c.expectWord('tilemap', 'Write it like: switch to tilemap level-2')
      return { kind: 'switchTilemap', name: c.expectName('the name of a tilemap').text, loc }
    }
    case 'restart': {
      c.next()
      if (c.acceptWord('room')) return { kind: 'goToRoom', room: null, again: true, ...parseCover(c), loc }
      c.expectWord('game')
      return { kind: 'restartGame', loc }
    }
    case 'set': {
      c.next()
      if ((c.isWord('sound') || c.isWord('music')) && c.isWord('volume', 1)) {
        const channel = /** @type {'sound' | 'music'} */ (c.next().text)
        c.next()
        c.expectWord('to')
        return { kind: 'setVolume', channel, value: parseExpr(c), loc }
      }
      const world = c.isWord('camera') && c.isWord('zoom', 1) ? 'zoom' : c.isWord('game') && c.isWord('speed', 1) ? 'speed' : c.isWord('game') && c.isWord('darkness', 1) ? 'darkness' : null
      if (world !== null) {
        c.pos += 2
        c.expectWord('to')
        return { kind: 'setWorld', name: world, value: parseExpr(c), over: parseOver(c), loc }
      }
      if (c.isWord('game') && c.isWord('state', 1)) {
        c.pos += 2
        c.expectWord('to')
        return { kind: 'setState', thing: null, state: c.expectName('the name of a state').text, loc }
      }
      if (c.isWord('tile') && c.isWord('at', 1)) {
        c.pos += 2
        const x = parseExpr(c)
        expectComma(c)
        const y = parseExpr(c)
        c.expectWord('to', 'Write it like: set tile at 32, 48 to grass')
        return { kind: 'setTile', tile: c.expectName('the name of a tile').text, x, y, loc }
      }
      if (c.isWord('the') && c.isWord('tile', 1) && c.isWord('to', 2)) {
        c.pos += 3
        return { kind: 'setTile', tile: c.expectName('the name of a tile').text, x: null, y: null, loc }
      }
      const o = c.isWord('the') ? 1 : 0
      if (c.peek(o).kind === 'word' && c.isWord('state', o + 1) && c.isWord('to', o + 2)) {
        const thing = thingName(c)
        c.pos += 2
        return { kind: 'setState', thing, state: c.expectName('the name of a state').text, loc }
      }
      const target = parseTarget(c)
      c.expectWord('to')
      const value = parseExpr(c)
      const over = parseOver(c)
      if (over) return { kind: 'setOver', thing: target.thing, prop: target.name, value, relative: 0, over, loc }
      return target.thing === null
        ? { kind: 'setVar', name: target.name, value, loc }
        : { kind: 'setProp', thing: target.thing, prop: /** @type {SettableProp} */ (target.name), value, loc }
    }
    case 'add': {
      c.next()
      const amount = parseExpr(c)
      c.expectWord('to')
      return changeBy(c, amount, 1, loc)
    }
    case 'subtract': {
      c.next()
      const amount = parseExpr(c)
      c.expectWord('from')
      return changeBy(c, amount, -1, loc)
    }
    case 'make': {
      c.next()
      // `a` / `an` are fillers unless they are the thing's own name (`make a at 1, 2`).
      if ((c.isWord('a') || c.isWord('an')) && c.peek(1).kind === 'word' && !c.isWord('at', 1)) c.next()
      const thing = c.expectName(THING).text
      c.expectWord('at')
      const place = parsePlace(c)
      if (place.kind !== 'point') return { kind: 'make', thing, x: null, y: null, on: place, loc }
      return { kind: 'make', thing, x: place.x, y: place.y, loc }
    }
    case 'remove': {
      c.next()
      if (c.isWord('the') && c.isWord('tile', 1) && c.atEndAfter(2)) {
        c.pos += 2
        return { kind: 'setTile', tile: null, x: null, y: null, loc }
      }
      if (c.isWord('tile') && c.isWord('at', 1)) {
        c.pos += 2
        const x = parseExpr(c)
        expectComma(c)
        return { kind: 'setTile', tile: null, x, y: parseExpr(c), loc }
      }
      return { kind: 'remove', thing: thingName(c), loc }
    }
    case 'change': {
      c.next()
      const thing = thingName(c)
      c.expectWord('to')
      c.expectWord('look')
      c.expectWord('like')
      return { kind: 'changeLook', thing, look: parseLook(c), loc }
    }
    case 'play': {
      c.next()
      if (c.isWord('sound') && !c.isWord('on', 1)) {
        c.next()
        const name = c.expectName('the name of a sound').text
        /** @type {Expr | null} */
        let volume = null
        /** @type {Expr | null} */
        let pitch = null
        /** @type {string | null} */
        let from = null
        while (!c.atLineEnd()) {
          if (c.acceptWord('volume')) volume = parseExpr(c)
          else if (c.acceptWord('pitch')) pitch = parseExpr(c)
          else if (c.acceptWord('from')) from = thingName(c)
          else throw expected(c.peek(), '"volume", "pitch" or "from"', 'Write it like: play sound coin volume 50 pitch 120 from the enemy')
        }
        return { kind: 'playSound', name, volume, pitch, from, loc }
      }
      if (c.isWord('music') && !c.isWord('on', 1)) {
        c.next()
        return { kind: 'playMusic', name: c.expectName('the name of some music').text, loc }
      }
      const animation = c.expectName('the name of an animation').text
      c.expectWord('on')
      return { kind: 'playAnimation', thing: thingName(c), animation, loc }
    }
    case 'log': {
      c.next()
      return { kind: 'log', parts: parseText(c.expectString('some text in quotes, like "score is {score}"'), c), loc }
    }
    case 'show': {
      c.next()
      if (c.acceptWord('tilemap')) return { kind: 'showTilemap', name: c.expectName('the name of a tilemap').text, show: true, loc }
      /** @type {'big' | 'huge' | undefined} */
      let size
      if ((c.isWord('big') || c.isWord('huge')) && c.isWord('text', 1)) size = /** @type {'big' | 'huge'} */ (c.next().text)
      if (!c.isWord('text')) {
        if (c.peek().kind !== 'word') throw expected(c.peek(), '"text"', 'Write it like: show text "Hello"')
        return { kind: 'setProp', thing: thingName(c), prop: 'opacity', value: { kind: 'number', value: 100, loc }, loc }
      }
      c.next()
      const parts = parseText(c.expectString('some text in quotes, like "Hello"'), c)
      /** @type {{ x: Expr; y: Expr } | null} */
      let at = null
      if (c.acceptWord('at')) {
        const x = parseExpr(c)
        expectComma(c)
        at = { x, y: parseExpr(c) }
      }
      const on = at === null && c.acceptWord('on') ? thingName(c) : null
      const color = c.acceptWord('in') ? parseColorWords(c, 'a color') : DEFAULT_TEXT_COLOR
      const seconds = parseFor(c)
      return { kind: 'showText', parts, at, color, ...(size && { size }), ...(on && { on }), ...(seconds && { seconds }), loc }
    }
  }
  throw fail(
    'unknown-word',
    loc,
    `I don't know how to "${first.text}".`,
    didYouMean(first.text, ACTION_WORDS) ??
      `Actions start with: ${ACTION_WORDS.filter((w) => w !== 'otherwise').join(', ')}.`,
  )
}

/**
 * What `set`, `add` and `subtract` change: a number, or a number of a thing.
 * @param {Cursor} c
 * @returns {{ thing: string | null; name: string }}
 */
function parseTarget(c) {
  const o = c.isWord('the') ? 1 : 0
  const other = c.isWord('other', o) && isPropWord(c, c.peek(o + 2)) ? 1 : 0
  const propWord = c.peek(o + other + 1)
  if (c.peek(o).kind === 'word' && isPropWord(c, propWord)) {
    const thing = thingName(c)
    if (NOT_SETTABLE.has(propWord.text)) {
      throw expected(propWord, 'a number I can change', `To change its size, write: set ${thing} scale to 2`)
    }
    c.next()
    return { thing, name: propWord.text }
  }
  const name = c.expectName(NUMBER_NAME)
  const after = c.peek()
  if (after.kind === 'word' && startsValue(after)) {
    const known = [...c.props, 'x', 'y', 'vx', 'vy', 'angle', 'scale', 'opacity']
    throw fail('unknown-number', after.loc, `I don't know the number "${name.text} ${after.text}".`, didYouMean(after.text, known) ?? `To give every ${name.text} its own ${after.text}, add this to its thing block: has ${after.text} 3`)
  }
  return { thing: null, name: name.text }
}

/**
 * `add 2 to score`, `subtract 1 from bat health`, maybe `over 1 second`.
 * @param {Cursor} c
 * @param {Expr} amount
 * @param {1 | -1} sign
 * @param {import('./ast.js').Loc} loc
 * @returns {Action}
 */
function changeBy(c, amount, sign, loc) {
  const target = parseTarget(c)
  const over = parseOver(c)
  if (over) return { kind: 'setOver', thing: target.thing, prop: target.name, value: amount, relative: sign, over, loc }
  if (target.thing !== null) return { kind: 'addProp', thing: target.thing, prop: target.name, amount, sign, loc }
  return { kind: sign === 1 ? 'addVar' : 'subtractVar', name: target.name, amount, loc }
}

/**
 * `with fade`, `with circle in tomato`, or nothing.
 * @param {Cursor} c
 * @returns {{ cover: 'fade' | 'circle' | null; color: string }}
 */
function parseCover(c) {
  if (!c.acceptWord('with')) return { cover: null, color: 'black' }
  c.acceptWord('a')
  if (!c.isWord('fade') && !c.isWord('circle')) throw expected(c.peek(), '"fade" or "circle"', 'Write it like: go to room cave with fade')
  const cover = /** @type {'fade' | 'circle'} */ (c.next().text)
  return { cover, color: c.acceptWord('in') ? parseColorWords(c, 'a color') : 'black' }
}

/** @param {Cursor} c */
function expectComma(c) {
  if (c.peek().kind !== 'comma') throw expected(c.peek(), 'a comma', 'Write a position like: 40, 100')
  c.next()
}

/**
 * A look, after `looks like` / `to look like`: an image path, or a colored box or circle.
 * @param {Cursor} c
 * @returns {Look}
 */
export function parseLook(c) {
  const t = c.peek()
  const loc = t.loc
  if (t.kind === 'string') {
    c.next()
    return { kind: 'image', src: t.text, loc }
  }
  const color = parseColorWords(c, 'a color or a picture in quotes')
  if (c.acceptWord('box')) {
    const w = c.expectPositive('a width')
    c.expectWord('by')
    const h = c.expectPositive('a height')
    return { kind: 'box', color, w, h, loc }
  }
  if (c.acceptWord('circle')) return { kind: 'circle', color, r: c.expectPositive('a size'), loc }
  if (c.acceptWord('button')) return { kind: 'button', color, text: c.expectString('the words on the button, like "Play"').text, loc }
  throw expected(c.peek(), '"box", "circle" or "button"')
}

/**
 * A color: one color token, or color words up to `box` / `circle` / the end of the line.
 * @param {Cursor} c
 * @param {string} what
 * @returns {string}
 */
export function parseColorWords(c, what) {
  const first = c.peek()
  if (first.kind === 'color') {
    c.next()
    return first.text
  }
  /** @type {string[]} */
  const words = []
  while (c.peek().kind === 'word' && !c.isWord('box') && !c.isWord('circle') && !c.isWord('button') && !c.isWord('for')) words.push(c.next().text)
  if (words.length === 0) throw expected(first, what)
  const color = normalizeColor(words)
  if (color === null) {
    throw fail(
      'unknown-color',
      first.loc,
      `I don't know the color "${words.join(' ')}".`,
      didYouMean(words.join(''), CSS_COLOR_NAMES) ?? 'Try a color like red, sky blue, or #ff8800.',
    )
  }
  return color
}

/**
 * Split `{expr}` interpolation out of a string token. `{{` is a literal `{`; a lone `}` is literal.
 * @param {Token} token
 * @param {Cursor} [owner] The file it is in, for the numbers things have.
 * @returns {TextPart[]}
 */
export function parseText(token, owner) {
  const text = token.text
  /** @type {TextPart[]} */
  const parts = []
  let literal = ''
  let i = 0
  /** @param {number} offset index into the text */
  const colAt = (offset) => token.loc.col + 1 + offset
  while (i < text.length) {
    const ch = text[i]
    if (ch === '{' && text[i + 1] === '{') {
      literal += '{'
      i += 2
      continue
    }
    if (ch !== '{') {
      literal += ch
      i++
      continue
    }
    const close = text.indexOf('}', i + 1)
    if (close === -1) {
      throw fail(
        'expected',
        { line: token.loc.line, col: colAt(i) },
        'I expected "}" to close the "{" in this text.',
        'Use {score} to show a number inside text.',
      )
    }
    if (literal) parts.push({ kind: 'literal', text: literal })
    literal = ''
    parts.push({ kind: 'expr', expr: parseInner(text.slice(i + 1, close), token.loc.line, colAt(i + 1), owner) })
    i = close + 1
  }
  if (literal) parts.push({ kind: 'literal', text: literal })
  return parts
}

/**
 * Parse the text between `{` and `}` as one expression, with locs inside the string.
 * @param {string} inner
 * @param {number} line
 * @param {number} startCol column of the first inner character
 * @param {Cursor} [owner]
 * @returns {Expr}
 */
function parseInner(inner, line, startCol, owner) {
  /** @param {import('./ast.js').Loc} loc */
  const shift = (loc) => ({ line, col: startCol + loc.col - 1 })
  const { tokens, errors } = lex(inner)
  if (errors.length > 0) {
    const first = errors[0]
    throw new ParseError({ ...first, ...shift({ line: first.line, col: first.col }) })
  }
  // Keep the words, then end the line where the "}" is.
  const body = tokens.filter((t) => t.kind !== 'newline' && t.kind !== 'eof' && t.kind !== 'indent' && t.kind !== 'dedent')
  const endLoc = { line, col: startCol + inner.length }
  const shifted = body.map((t) => ({ ...t, loc: shift(t.loc) }))
  shifted.push({ kind: 'newline', text: '', value: 0, loc: endLoc })
  shifted.push({ kind: 'eof', text: '', value: 0, loc: endLoc })
  const c = new Cursor(shifted)
  if (owner) c.props = owner.props
  const expr = parseExpr(c)
  if (c.peek().kind !== 'newline') throw expected(c.peek(), '"}"')
  return expr
}
