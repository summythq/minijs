// Expressions and conditions. See docs/spec.md section 4.6.
// `and` / `or` join conditions, never numbers.

import { didYouMean } from './errors.js'
import { KEY_NAMES, MAX_PADS, PAD_BUTTONS, isKeyName, isPadButton } from './keys.js'
import { Cursor, RESERVED, expected, fail } from './cursor.js'

/** @import { Condition, Expr, InstanceProp, KeyChoice, Place } from './ast.js' */
/** @import { MouseButton, PadButton } from './keys.js' */
/** @import { Token } from './lexer.js' */

/** @type {ReadonlySet<string>} */
export const PROP_WORDS = new Set(['x', 'y', 'vx', 'vy', 'width', 'height', 'angle', 'scale', 'opacity'])

/** Words that can come after a finished name or number, so they never start a new one. */
const FOLLOW = new Set(
  ('is to at by of on in and or not from over for with the a an toward away around seconds second volume pitch changes ' +
    'touches lands bumps enters leaves left right up down').split(' '),
)

/**
 * `x`, `angle`, ... or a number some thing in the file `has`.
 * @param {Cursor} c
 * @param {Token} t
 */
export function isPropWord(c, t) {
  return t.kind === 'word' && (PROP_WORDS.has(t.text) || c.props.has(t.text))
}

/** True when the token could begin another name or number. @param {Token} t */
export function startsValue(t) {
  return t.kind === 'number' || (t.kind === 'word' && !FOLLOW.has(t.text))
}

/**
 * A thing's name after an optional `the`. `the other coin` is the second of two that touch.
 * @param {Cursor} c
 * @param {string} [what]
 * @returns {string}
 */
export function parseThingName(c, what = 'the name of a thing') {
  c.acceptWord('the')
  if (c.isWord('other') && startsValue(c.peek(1)) && !isPropWord(c, c.peek(1))) {
    c.next()
    return `other ${c.expectName(what).text}`
  }
  return c.expectName(what).text
}

/**
 * Somewhere to aim: `mouse`, `player`, `the nearest enemy`, or `100, 50`.
 * @param {Cursor} c
 * @returns {Place}
 */
export function parsePlace(c) {
  const start = c.pos
  if (c.isWord('mouse') && !c.isWord('x', 1) && !c.isWord('y', 1)) {
    c.next()
    return { kind: 'mouse' }
  }
  if (c.peek().kind === 'word') {
    const o = c.isWord('the') ? 1 : 0
    const nearest = c.isWord('nearest', o) && startsValue(c.peek(o + 1)) && !isPropWord(c, c.peek(o + 1))
    const name = c.peek(o + (nearest ? 1 : 0))
    const after = c.peek(o + (nearest ? 2 : 1))
    const plain = name.kind === 'word' && !RESERVED.has(name.text) && !(after.kind === 'op' || after.kind === 'comma' || isPropWord(c, after))
    if (nearest || plain || c.isWord('other', o)) {
      if (nearest) {
        c.pos += o + 1
        return { kind: 'thing', thing: c.expectName('the name of a thing').text, nearest: true }
      }
      const thing = parseThingName(c)
      if (!isPropWord(c, c.peek())) return { kind: 'thing', thing, nearest: false }
      c.pos = start
    }
  }
  const x = parseExpr(c)
  if (c.peek().kind !== 'comma') throw expected(c.peek(), 'a comma', 'Aim at a thing, at the mouse, or at a position like: 100, 50')
  c.next()
  return { kind: 'point', x, y: parseExpr(c) }
}

const KEY_LIST_HINT =
  'Keys are: left, right, up, down, space, enter, shift, escape, tab, backspace, delete, ctrl, alt, a to z, 0 to 9, or any.'
const PAD_LIST_HINT = `Gamepad buttons are: ${PAD_BUTTONS.join(', ')}.`
const MOUSE_BUTTON_WORDS = new Set(['left', 'right', 'middle'])

/**
 * @param {Cursor} c
 * @returns {Expr}
 */
export function parseExpr(c) {
  let left = parseTerm(c)
  while (c.peek().kind === 'op' && (c.peek().text === '+' || c.peek().text === '-')) {
    const op = /** @type {'+' | '-'} */ (c.next().text)
    left = { kind: 'binary', op, left, right: parseTerm(c), loc: left.loc }
  }
  return left
}

/**
 * @param {Cursor} c
 * @returns {Expr}
 */
function parseTerm(c) {
  let left = parseFactor(c)
  while (c.peek().kind === 'op' && (c.peek().text === '*' || c.peek().text === '/')) {
    const op = /** @type {'*' | '/'} */ (c.next().text)
    left = { kind: 'binary', op, left, right: parseFactor(c), loc: left.loc }
  }
  return left
}

/**
 * @param {Cursor} c
 * @returns {Expr}
 */
function parseFactor(c) {
  const t = c.peek()
  const loc = t.loc
  if (t.kind === 'op' && t.text === '-') {
    c.next()
    if (c.peek().kind === 'number') return { kind: 'number', value: -c.next().value, loc }
    return { kind: 'binary', op: '-', left: { kind: 'number', value: 0, loc }, right: parseFactor(c), loc }
  }
  if (t.kind === 'number') {
    c.next()
    return { kind: 'number', value: t.value, loc }
  }
  if (c.acceptWord('random')) {
    const min = parseExpr(c)
    c.expectWord('to', 'Write it like: random 1 to 6')
    const max = parseExpr(c)
    return { kind: 'random', min, max, loc }
  }
  if (c.acceptWord('count')) {
    c.expectWord('of', 'Write it like: count of coin')
    c.acceptWord('the')
    const thing = c.expectName('the name of a thing').text
    return { kind: 'count', thing, loc }
  }
  if (c.isWord('gamepad') && isStickAhead(c)) return parseStick(c)
  if (c.acceptWord('mouse')) {
    const axis = c.peek()
    if (axis.kind !== 'word' || (axis.text !== 'x' && axis.text !== 'y')) throw expected(axis, '"x" or "y"')
    c.next()
    return { kind: 'mouse', axis: /** @type {'x' | 'y'} */ (axis.text), loc }
  }
  if (c.isWord('game') && c.isWord('state', 1) && c.isWord('time', 2)) {
    c.pos += 3
    return { kind: 'stateTime', thing: null, loc }
  }
  if ((c.isWord('distance') || c.isWord('angle')) && c.isWord('from', 1)) {
    // `subtract distance from score` also starts like this: only `from ... to ...` measures.
    const start = c.pos
    const what = /** @type {'distance' | 'angle'} */ (c.next().text)
    c.next()
    /** @type {Place | null} */
    let from = null
    try {
      from = parsePlace(c)
    } catch {
      from = null
    }
    if (from !== null && c.acceptWord('to')) return { kind: 'between', what, from, to: parsePlace(c), loc }
    c.pos = start
  }
  if ((c.isWord('bigger') || c.isWord('smaller')) && c.isWord('of', 1)) {
    const which = /** @type {'bigger' | 'smaller'} */ (c.next().text)
    c.next()
    const left = parseExpr(c)
    if (c.peek().kind !== 'comma') throw expected(c.peek(), 'a comma', `Write it like: ${which} of score, 10`)
    c.next()
    return { kind: 'pick', which, left, right: parseExpr(c), loc }
  }
  if (c.acceptWords('remainder', 'of')) {
    const left = parseFactor(c)
    if (c.peek().kind !== 'op' || c.peek().text !== '/') throw expected(c.peek(), '"/"', 'Write it like: remainder of score / 10')
    c.next()
    return { kind: 'pick', which: 'remainder', left, right: parseFactor(c), loc }
  }
  if (c.isWord('rounded') && startsValue(c.peek(1))) {
    c.next()
    return { kind: 'round', value: parseFactor(c), loc }
  }
  if (c.isWord('camera') && (c.isWord('x', 1) || c.isWord('y', 1))) {
    c.next()
    return { kind: 'camera', axis: /** @type {'x' | 'y'} */ (c.next().text), loc }
  }
  if (c.acceptWords('camera', 'zoom')) return { kind: 'world', name: 'zoom', loc }
  if (c.acceptWords('game', 'speed')) return { kind: 'world', name: 'speed', loc }
  if (c.acceptWords('game', 'darkness')) return { kind: 'world', name: 'darkness', loc }
  const hasThe = c.isWord('the')
  const name = { text: parseThingName(c, hasThe ? 'the name of a thing' : 'a number') }
  const after = c.peek()
  if (c.isWord('state') && c.isWord('time', 1)) {
    c.pos += 2
    return { kind: 'stateTime', thing: name.text, loc }
  }
  if (after.kind === 'word' && !isPropWord(c, after) && !FOLLOW.has(after.text) && after.text.length > 3) {
    const hint = didYouMean(after.text, [...c.props, ...PROP_WORDS].filter((p) => p.length > 3))
    if (hint) throw fail('unknown-number', after.loc, `I don't know the number "${name.text} ${after.text}".`, hint)
  }
  if (isPropWord(c, after)) {
    c.next()
    return { kind: 'prop', thing: name.text, prop: /** @type {InstanceProp} */ (after.text), loc }
  }
  return { kind: 'var', name: name.text, loc }
}

/**
 * @param {Cursor} c
 * @returns {Condition}
 */
export function parseCondition(c) {
  let left = parseAndCondition(c)
  while (c.acceptWord('or')) {
    left = { kind: 'or', left, right: parseAndCondition(c), loc: left.loc }
  }
  return left
}

/**
 * @param {Cursor} c
 * @returns {Condition}
 */
function parseAndCondition(c) {
  let left = parseUnary(c)
  while (c.acceptWord('and')) {
    left = { kind: 'and', left, right: parseUnary(c), loc: left.loc }
  }
  return left
}

/**
 * @param {Cursor} c
 * @returns {Condition}
 */
function parseUnary(c) {
  const t = c.peek()
  if (c.acceptWord('not')) return { kind: 'not', operand: parseUnary(c), loc: t.loc }
  return parseAtom(c)
}

/**
 * @param {Cursor} c
 * @returns {Condition}
 */
function parseAtom(c) {
  const loc = c.peek().loc
  if (c.acceptWords('game', 'is', 'paused')) return { kind: 'paused', loc }
  if (c.isWord('chance') && (startsValue(c.peek(1)) || c.isWord('of', 1))) {
    c.next()
    c.acceptWord('of')
    return { kind: 'chance', percent: parseExpr(c), loc }
  }
  if (c.hasRooms && c.acceptWords('room', 'is')) return { kind: 'inRoom', room: c.expectName('the name of a room').text, loc }
  if (c.isWord('game') && c.isWord('is', 1) && c.isWord('in', 2)) {
    c.pos += 3
    c.acceptWord('the')
    return { kind: 'inState', thing: null, state: c.expectName('the name of a state').text, loc }
  }
  if (c.isWord('tile') && c.isWord('at', 1)) {
    c.pos += 2
    const x = parseExpr(c)
    if (c.peek().kind !== 'comma') throw expected(c.peek(), 'a comma', 'Write it like: tile at player x, player y is lava')
    c.next()
    const y = parseExpr(c)
    c.expectWord('is', 'Write it like: tile at player x, player y is lava')
    c.acceptWord('a')
    c.acceptWord('an')
    return { kind: 'tileAt', tile: c.expectName('the name of a tile').text, x, y, loc }
  }
  if (c.isWord('key', 1)) {
    const key = parseKeyName(c)
    c.expectWord('key')
    c.expectWord('is')
    c.expectWord('held', 'Inside a condition, only "is held" works for keys.')
    return { kind: 'keyHeld', key, loc }
  }
  if (isMouseAhead(c) && !c.isWord('x', 1) && !c.isWord('y', 1)) {
    const button = parseMouseButton(c)
    c.expectWord('is')
    if (button === 'left' && c.acceptWord('over')) {
      c.acceptWord('the')
      return { kind: 'mouseOver', thing: c.expectName('the name of a thing').text, loc }
    }
    c.expectWord('held', 'Inside a condition, write "mouse is held" or "mouse is over coin".')
    return { kind: 'mouseHeld', button, loc }
  }
  if (c.isWord('gamepad') && !isStickAhead(c)) {
    const { pad, button } = parsePadButton(c)
    c.expectWord('is')
    c.expectWord('held', 'Inside a condition, only "is held" works for gamepad buttons.')
    return { kind: 'padHeld', pad, button, loc }
  }
  const o = c.isWord('the') ? 1 : 0
  if (c.peek(o).kind === 'word' && c.isWord('is', o + 1) && c.isWord('held', o + 2)) {
    c.acceptWord('the')
    const name = c.expectName('the name of a control').text
    c.pos += 2 // is held
    return { kind: 'controlHeld', name, loc }
  }
  if (c.peek(o).kind === 'word' && c.isWord('is', o + 1) && c.isWord('on', o + 2)) {
    const thing = parseThingName(c)
    c.pos += 2 // is on
    c.acceptWord('the')
    if (c.acceptWord('screen')) return { kind: 'onScreen', thing, loc }
    if (c.isWord('tile', 1)) {
      const tile = c.expectName('the name of a tile').text
      c.next()
      return { kind: 'onTile', thing, tile, loc }
    }
    c.expectWord('ground')
    return { kind: 'onGround', thing, loc }
  }
  if (c.peek(o).kind === 'word' && c.isWord('is', o + 1) && c.isWord('in', o + 2)) {
    c.acceptWord('the')
    const thing = c.expectName('the name of a thing').text
    c.pos += 2 // is in
    c.acceptWord('the')
    return { kind: 'inState', thing, state: c.expectName('the name of a state').text, loc }
  }
  if (c.peek(o).kind === 'word' && c.isWord('is', o + 1) && c.isWord('touching', o + 2)) {
    c.acceptWord('the')
    const thing = c.expectName('the name of a thing').text
    c.pos += 2 // is touching
    c.acceptWord('the')
    if (!c.atEndAfter(1) && !FOLLOW.has(c.peek(1).text)) {
      c.acceptWord('a')
      c.acceptWord('an')
    }
    if (c.acceptWord('any')) {
      c.expectWord('tile')
      return { kind: 'touchingTile', thing, tile: null, loc }
    }
    const tile = c.expectName('the name of a tile').text
    if (!c.acceptWord('tile')) return { kind: 'touchingThing', thing, other: tile, loc }
    return { kind: 'touchingTile', thing, tile, loc }
  }
  const left = parseExpr(c)
  c.expectWord('is')
  /** @type {import('./ast.js').CompareOp} */
  let op = 'is'
  if (c.acceptWord('not')) op = 'isNot'
  else if (c.acceptWord('above')) op = 'above'
  else if (c.acceptWord('below')) op = 'below'
  else if (c.acceptWords('at', 'least')) op = 'atLeast'
  else if (c.acceptWords('at', 'most')) op = 'atMost'
  else if (c.isWord('between') && startsValue(c.peek(1))) {
    c.next()
    const low = parseExpr(c)
    c.expectWord('and', 'Write it like: score is between 3 and 8')
    return {
      kind: 'and',
      left: { kind: 'compare', op: 'atLeast', left, right: low, loc },
      right: { kind: 'compare', op: 'atMost', left, right: parseExpr(c), loc },
      loc,
    }
  }
  else if (c.isWord('more') || c.isWord('greater') || c.isWord('bigger')) {
    c.next()
    c.expectWord('than')
    op = 'above'
  } else if (c.isWord('less') || c.isWord('smaller')) {
    c.next()
    c.expectWord('than')
    op = 'below'
  }
  const right = parseExpr(c)
  return { kind: 'compare', op, left, right, loc }
}

/**
 * A key name before the word `key`. Digit keys arrive as number tokens. `any` means any key.
 * @param {Cursor} c
 * @returns {KeyChoice}
 */
export function parseKeyName(c) {
  const t = c.peek()
  /** @type {string} */
  let word
  if (t.kind === 'word') word = t.text
  else if (t.kind === 'number') word = String(t.value)
  else throw expected(t, 'a key name', KEY_LIST_HINT)
  if (word === 'any') {
    c.next()
    return 'any'
  }
  if (!isKeyName(word)) {
    throw fail('unknown-key', t.loc, `I don't know the key "${word}".`, didYouMean(word, KEY_NAMES) ?? KEY_LIST_HINT)
  }
  c.next()
  return word
}

/**
 * True at `mouse is ...` or `left|right|middle mouse ...`.
 * @param {Cursor} c
 */
export function isMouseAhead(c) {
  const t = c.peek()
  if (c.isWord('mouse')) return c.isWord('is', 1)
  return t.kind === 'word' && MOUSE_BUTTON_WORDS.has(t.text) && c.isWord('mouse', 1)
}

/**
 * `[left|right|middle] mouse`. Plain `mouse` is the left button.
 * @param {Cursor} c
 * @returns {MouseButton}
 */
export function parseMouseButton(c) {
  /** @type {MouseButton} */
  let button = 'left'
  const t = c.peek()
  if (t.kind === 'word' && MOUSE_BUTTON_WORDS.has(t.text)) {
    button = /** @type {MouseButton} */ (t.text)
    c.next()
  }
  c.expectWord('mouse')
  return button
}

/**
 * Optional gamepad number after `gamepad` (1 to 4). Defaults to 1.
 * @param {Cursor} c
 * @returns {number}
 */
function parsePadNumber(c) {
  const t = c.peek()
  if (t.kind !== 'number') return 1
  c.next()
  if (!Number.isInteger(t.value) || t.value < 1 || t.value > MAX_PADS) {
    throw fail('bad-number', t.loc, `There is no gamepad ${t.value}.`, `Gamepads are numbered 1 to ${MAX_PADS}.`)
  }
  return t.value
}

/**
 * Is this `gamepad [N] [left|right] stick ...`?
 * @param {Cursor} c
 */
function isStickAhead(c) {
  let o = 1
  if (c.peek(o).kind === 'number') o++
  if (c.isWord('left', o) || c.isWord('right', o)) o++
  return c.isWord('stick', o)
}

/**
 * `gamepad [N] [left|right] stick x|y`: -1 to 1, 0 in the middle.
 * @param {Cursor} c
 * @returns {Expr}
 */
function parseStick(c) {
  const loc = c.next().loc // gamepad
  const pad = parsePadNumber(c)
  /** @type {'left' | 'right'} */
  let side = 'left'
  if (c.isWord('left') || c.isWord('right')) side = /** @type {'left' | 'right'} */ (c.next().text)
  c.expectWord('stick')
  const axis = c.peek()
  if (axis.kind !== 'word' || (axis.text !== 'x' && axis.text !== 'y')) throw expected(axis, '"x" or "y"')
  c.next()
  return { kind: 'stick', pad, side, axis: /** @type {'x' | 'y'} */ (axis.text), loc }
}

/**
 * `gamepad [N] BUTTON`, after checking the next word is `gamepad`.
 * @param {Cursor} c
 * @returns {{ pad: number; button: PadButton }}
 */
export function parsePadButton(c) {
  c.expectWord('gamepad')
  const pad = parsePadNumber(c)
  const t = c.peek()
  if (t.kind !== 'word') throw expected(t, 'a gamepad button like "a" or "start"', PAD_LIST_HINT)
  if (!isPadButton(t.text)) {
    throw fail(
      'unknown-button',
      t.loc,
      `I don't know the gamepad button "${t.text}".`,
      didYouMean(t.text, PAD_BUTTONS) ?? PAD_LIST_HINT,
    )
  }
  c.next()
  return { pad, button: t.text }
}
