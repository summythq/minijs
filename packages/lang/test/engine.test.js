// The newer half of the language: every phrase reads, and mistakes get a useful answer.
import { describe, expect, it } from 'vitest'
import { compile } from '../src/compile.js'

const BASE = `score starts at 0
thing bat
  looks like red box 10 by 10
  has health 3
  starts at 0, 0
thing coin
  looks like gold circle 4
  starts at 50, 0
`

/** @param {string} line */
const actionsOf = (line) => {
  const { program, errors } = compile(`${BASE}when game starts\n${line.split('\n').map((l) => `  ${l}`).join('\n')}\n`)
  expect(errors, line).toEqual([])
  return /** @type {any} */ (program).rules[0].actions
}

/** @param {string} source */
const firstError = (source) => {
  const { errors } = compile(source)
  expect(errors.length, source).toBeGreaterThan(0)
  return errors[0]
}

describe('actions', () => {
  it.each([
    ['subtract 1 from bat health', 'addProp'],
    ['set bat health to 5', 'setProp'],
    ['set bat scale to 2 over 1 second bouncily', 'setOver'],
    ['add 10 to score over 2 seconds', 'setOver'],
    ['move bat toward coin 2', 'aim'],
    ['move bat toward the nearest coin 2 around walls', 'aim'],
    ['push bat away from mouse by 3', 'aim'],
    ['move bat forward 2', 'forward'],
    ['push bat back 2', 'forward'],
    ['point bat at the mouse', 'pointAt'],
    ['turn bat left 5', 'turn'],
    ['turn bat to 90 over 1 second', 'setOver'],
    ['turn bat around', 'turnAround'],
    ['face bat left', 'face'],
    ['flip bat', 'face'],
    ['fade bat out', 'setOver'],
    ['fade bat to 50% over 1 second', 'setOver'],
    ['glide bat to 10, 20 over 1 second', 'glide'],
    ['squash bat', 'squash'],
    ['stretch bat by 20', 'squash'],
    ['shake camera 4 for 0.5 seconds', 'shake'],
    ['flash bat white', 'flash'],
    ['flash the screen red for 0.2 seconds', 'flash'],
    ['set camera zoom to 2 over 1 second', 'setWorld'],
    ['set game speed to 0.3', 'setWorld'],
    ['set game darkness to 80', 'setWorld'],
    ['pause game for 0.1 seconds', 'pause'],
    ['resume game', 'pause'],
    ['keep bat on the screen', 'edges'],
    ['wrap bat around the screen', 'edges'],
    ['hide bat', 'setProp'],
    ['show bat', 'setProp'],
    ['show big text "hi" for 2 seconds', 'showText'],
    ['show text "{bat health}" on bat in red', 'showText'],
    ['hide text', 'hideText'],
    ['make coin at bat', 'make'],
    ['wait 1 second', 'wait'],
  ])('%s', (line, kind) => {
    expect(actionsOf(line)[0].kind).toBe(kind)
  })

  it('nests as deep as you like', () => {
    const [outer] = actionsOf(`repeat 3 times
  for each bat
    if bat health is below 2
      remove bat
    otherwise if chance 50%
      add 1 to score
    otherwise
      wait 1 second
      flash bat red`)
    expect(outer.kind).toBe('repeat')
    const choice = outer.body[0].body[0]
    expect(choice.otherwise[0].otherwise.map((a) => a.kind)).toEqual(['wait', 'flash'])
  })
})

describe('things and rules', () => {
  it('reads everything a thing can be', () => {
    const { program, errors } = compile(`thing ball
  looks like red circle 5
  has lives 3
  has power 1.5
  bounces 60%
  drag 5%
  top speed 4
  round
  hitbox 6 by 6 at 2, 2
  layer -1
  scrolls 50%
  repeats everywhere
  glows 40 in orange
  angle 45
  scale 2
  opacity 80%
`)
    expect(errors).toEqual([])
    const [ball] = /** @type {any} */ (program).things
    expect(ball.solid).toBe(true)
    expect(ball.extras).toMatchObject({
      bounce: 0.6, drag: 0.05, topSpeed: 4, round: true, hitbox: { w: 6, h: 6, x: 2, y: 2 },
      layer: -1, scroll: 0.5, repeats: 'both', angle: 45, scale: 2, opacity: 80,
    })
    expect(ball.extras.numbers.map((n) => [n.name, n.initial])).toEqual([['lives', 3], ['power', 1.5]])
  })

  it.each([
    ['while score is above 3', 'while'],
    ['when score changes', 'changes'],
    ['when bat health changes', 'changes'],
    ['when bat lands', 'lands'],
    ['when bat bumps a wall', 'bumps'],
    ['when bat is clicked', 'mouseClick'],
    ['when bat health is at most 0', 'condition'],
    ['when bat is touching coin', 'condition'],
    ['when distance from bat to coin is below 20', 'condition'],
  ])('%s', (line, kind) => {
    const { program, errors } = compile(`${BASE}${line}\n  add 1 to score\n`)
    expect(errors).toEqual([])
    expect(/** @type {any} */ (program).rules[0].trigger.kind).toBe(kind)
  })

  it('leaves room free as a name when there are no rooms', () => {
    const { errors } = compile(`thing room-key
  looks like red box 4 by 4
  starts at 0, 0
`)
    expect(errors).toEqual([])
  })
})

describe('mistakes', () => {
  it('suggests giving things a number they do not have', () => {
    const e = firstError(`${BASE}when game starts\n  subtract 1 from coin health\n`)
    expect(e.code).toBe('unknown-number')
    expect(e.hint).toContain('has health')
  })
  it('spots a misspelled number', () => {
    expect(firstError(`${BASE}when game starts\n  set bat helth to 3\n`).hint).toContain('health')
  })
  it('spots an unknown room', () => {
    const e = firstError(`${BASE}room cave\n  background navy\nwhen game starts\n  go to room cvae\n`)
    expect(e).toMatchObject({ code: 'unknown-room' })
    expect(e.hint).toContain('cave')
  })
  it('will not take the same room twice', () => {
    expect(firstError(`${BASE}room cave\n  background navy\nroom cave\n  background red\n`).code).toBe('duplicate-room')
  })
  it('wants an if above otherwise', () => {
    expect(firstError(`${BASE}when game starts\n  otherwise\n    add 1 to score\n`).code).toBe('misplaced')
  })
  it('wants lines under an if', () => {
    expect(firstError(`${BASE}when game starts\n  if score is 3\n  add 1 to score\n`).message).toContain('under this line')
  })
  it('keeps things out of rooms', () => {
    expect(firstError(`room cave\n  thing bat\n    looks like red box 4 by 4\n`).message).toContain("can't go inside a room")
  })
})
