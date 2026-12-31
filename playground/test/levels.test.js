import { compile } from '@minijs/lang'
import { ManualInput, Simulation, StaticAssetLoader, stringifyAsset } from '@minijs/runtime'
import { describe, expect, it } from 'vitest'
import { LEVELS, OWN_ROWS, levelFiles, ownGame } from '../src/learn/levels.js'
import { starterSprite } from '../src/tools/starter-sprites.js'

const files = { ...levelFiles(), 'hero.sprite': stringifyAsset(starterSprite('hero')) }

/** @param {string} source */
async function begin(source) {
  const { program, errors } = compile(source)
  expect(errors, source).toEqual([])
  const input = new ManualInput()
  const sim = await Simulation.create(/** @type {any} */ (program), { input, assets: new StaticAssetLoader({}, files) })
  return { sim, input }
}

/** Someone who holds right, and jumps now and then. @param {string} source @param {number} every ticks between jumps, 0 for never */
async function finishes(source, every, seconds = 20) {
  const { sim, input } = await begin(source)
  const won = sim.catalog.varNames.indexOf('won')
  input.keyDown('right')
  for (let i = 1; i <= seconds * 60; i++) {
    if (every && i % every === 0) input.tap('up')
    sim.tick()
    expect(sim.runtimeErrors ?? []).toEqual([])
    if (sim.vars[won] === 1) return true
  }
  return false
}

/** @param {string} source */
async function canBeFinished(source) {
  for (const every of [0, 2, 17, 23, 31, 40]) if (await finishes(source, every)) return true
  return false
}

/** Someone who presses things more or less at random, the same way every time. @param {string} source */
async function wandersToTheFlag(source) {
  let seed = 7
  const chance = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let game = 0; game < 60; game++) {
    const { sim, input } = await begin(source)
    const won = sim.catalog.varNames.indexOf('won')
    let going = ''
    for (let i = 0; i < 1500; i++) {
      if (i % 20 === 0) {
        if (going) input.keyUp(/** @type {any} */ (going))
        going = chance() < 0.72 ? 'right' : 'left'
        input.keyDown(/** @type {any} */ (going))
      }
      if (chance() < 0.06) input.tap('up')
      sim.tick()
      if (sim.vars[won] === 1) return true
    }
  }
  return false
}

describe('the playable lessons', () => {
  it.each(LEVELS.map((l) => [l.id, l]))('%s starts broken, and the answer fixes it', async (id, level) => {
    await begin(level.source(level.start))
    // These two can be finished as they are, but only count once something is written.
    if (id !== 'feel' && id !== 'dark') expect(await canBeFinished(level.source(level.start)), 'before').toBe(false)
    expect((await canBeFinished(level.source(level.answer))) || (await wandersToTheFlag(level.source(level.answer))), 'after').toBe(true)
  })

  it('every piece people can tap is a working rule', async () => {
    for (const level of LEVELS) for (const piece of level.pieces) await begin(level.source(piece.code))
  })

  it('the wall opens after three coins', async () => {
    const level = LEVELS.find((l) => l.id === 'coins')
    const { sim } = await begin(/** @type {any} */ (level).source(/** @type {any} */ (level).answer))
    const hero = sim.instancesOf('hero')[0].id
    for (const coin of sim.instancesOf('coin').map((c) => c.id)) {
      sim.world.x[hero] = sim.world.x[coin]
      sim.world.y[hero] = sim.world.y[coin]
      sim.tick()
      sim.tick()
    }
    expect(sim.instancesOf('coin').length).toBe(0)
    expect(sim.instancesOf('wall').length).toBe(0)
  })

  it('your own game runs and can be won', async () => {
    expect(await canBeFinished(ownGame(OWN_ROWS))).toBe(true)
  })

  it('every map row is one screen wide', () => {
    for (const text of [...LEVELS.map((l) => l.source(l.answer)), ownGame(OWN_ROWS)]) {
      const rows = [...text.matchAll(/^ {2}"(.{2,})"$/gm)].map((m) => m[1])
      expect(rows.length).toBe(11)
      for (const row of rows) expect(row.length, row).toBe(20)
    }
  })
})
