// Perf budget (docs/spec.md section 3.8): 2,000 moving things with a touch
// rule and solids. Target: mean tick under 4 ms on a mid laptop.

import { compile } from '@minijs/lang'
import { bench, describe } from 'vitest'
import { ManualInput } from '../src/input.js'
import { Simulation } from '../src/simulation.js'
import { act, look, program, rule, thing, variable, when } from '../test/build.js'

/** @param {number} count */
function arena(count) {
  /** @type {Array<[number, number]>} */
  const starts = []
  let seed = 7
  const rng = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
  for (let i = 0; i < count; i++) starts.push([Math.floor(rng() * 1800) + 60, Math.floor(rng() * 900) + 60])
  const p = program({
    game: { width: 1920, height: 1080, gravity: 0.2 },
    vars: [variable('hits')],
    things: [
      thing('ball', { look: look.box(6, 6), at: starts, solid: true, falls: true }),
      thing('floor', { look: look.box(1920, 40), at: [[0, 1040]], solid: true, fixed: true }),
      thing('wall', {
        look: look.box(40, 1080),
        at: [
          [0, 0],
          [1880, 0],
        ],
        solid: true,
        fixed: true,
      }),
      thing('zone', { look: look.box(300, 300), at: [[800, 400]] }),
    ],
    rules: [
      rule(when.every(0.5), act.push('ball', 'up', 6), act.push('ball', 'right', 1)),
      rule(when.always(), act.move('ball', 'left', 0.5)),
      rule(when.touch('zone', 'ball'), act.add(1, 'hits')),
    ],
  })
  const s = new Simulation(p, new Map(), { input: new ManualInput(), random: rng })
  for (let i = 0; i < 120; i++) s.tick()
  return s
}

describe('tick', () => {
  const big = arena(2000)
  bench('2,000 solid falling things + touch rule', () => {
    big.tick()
  })

  const small = arena(200)
  bench('200 solid falling things + touch rule', () => {
    small.tick()
  })
})

/** Rules that ask every thing on its own, chasing around walls, timed changes and light. */
function crowd() {
  const { program: p, errors } = compile(`game
  size 640 by 360
score starts at 0
thing wall
  looks like gray box 16 by 16
  solid
  fixed
thing hero
  looks like red box 12 by 12
  starts at 320, 180
thing bat
  looks like red box 6 by 6
  has health 3
  round
  glows 20
when game starts
  repeat 80 times
    make wall at 16 * random 0 to 39, 16 * random 0 to 21
  repeat 1000 times
    make bat at random 0 to 640, random 0 to 360
always
  move bat toward hero 0.5 around walls
  point bat at hero
  if bat x is below 100 and bat health is above 1
    subtract 0.001 from bat health
  otherwise if distance from bat to hero is below 40
    set bat scale to 2 over 1 second
when bat health is below 1
  add 1 to score
`)
  if (errors.length > 0) throw new Error(errors[0].message)
  const s = new Simulation(/** @type {any} */ (p), new Map(), { input: new ManualInput() })
  for (let i = 0; i < 60; i++) s.tick()
  return s
}

describe('newer rules', () => {
  const s = crowd()
  bench('1,000 things that chase, aim and ask questions', () => {
    s.tick()
  })
})
