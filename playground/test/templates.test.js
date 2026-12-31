import { compile } from '@minijs/lang'
import { ManualInput, Simulation, StaticAssetLoader } from '@minijs/runtime'
import { describe, expect, it } from 'vitest'
import { NEW_FILE, STARTER_GAME, starterFiles } from '../src/templates.js'

describe('templates', () => {
  it('compile with no problems', () => {
    expect(compile(STARTER_GAME).errors).toEqual([])
    expect(compile(NEW_FILE).errors).toEqual([])
  })

  it('starts a new game that can be played right away', async () => {
    const files = starterFiles()
    const { program } = compile(files['game.mini'])
    const input = new ManualInput()
    const sim = await Simulation.create(/** @type {any} */ (program), { input, assets: new StaticAssetLoader({}, files) })
    const coins = sim.instancesOf('coin').length
    input.keyDown('right')
    for (let i = 0; i < 170; i++) sim.tick()
    expect(sim.instancesOf('coin').length).toBe(coins - 1)
  })
})
