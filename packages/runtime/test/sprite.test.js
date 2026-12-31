import { compile } from '@minijs/lang'
import { describe, expect, it } from 'vitest'
import { ManualInput, Simulation, StaticAssetLoader, collectGameFiles, parseSprite, repaintSprite } from '../src/index.js'

const file = (/** @type {object} */ extra = {}) => JSON.stringify({
  minijs: 'sprite', version: 1, width: 2, height: 3, palette: ['#ff0000'],
  animations: [{ name: 'idle', fps: 2, frames: ['0.0.0.', '.0.0.0'] }, { name: 'run', fps: 10, frames: ['000000'] }],
  ...extra,
})

/** @param {string} source @param {string} [sprite] */
async function play(source, sprite = file()) {
  const { program, errors } = compile(source)
  expect(errors).toEqual([])
  return Simulation.create(/** @type {any} */ (program), { input: new ManualInput(), assets: new StaticAssetLoader({}, { 'hero.sprite': sprite }) })
}

describe('.sprite files', () => {
  it('give a thing its size and its animations', async () => {
    const sim = await play('thing hero\n  looks like "hero.sprite"\n  starts at 5, 5\nwhen game starts\n  play run on hero')
    const type = sim.catalog.types[0]
    expect([type.width, type.height]).toEqual([2, 3])
    expect(type.animations.map((a) => a.name)).toEqual(['idle', 'run'])
    sim.tick()
    expect(sim.instancesOf('hero')[0].animation).toBe('run')
    expect(sim.errors).toEqual([])
  })

  it('an animation the file does not have is a message, not a crash', async () => {
    const sim = await play('thing hero\n  looks like "hero.sprite"\n  starts at 5, 5\nwhen game starts\n  play runn on hero')
    sim.tick()
    expect(sim.errors[0]).toMatchObject({ code: 'unknown-animation', line: 5 })
    expect(sim.errors[0].hint).toContain('run')
    expect(sim.instancesOf('hero')[0].animation).toBe(null)
  })

  it('a missing or broken file becomes a placeholder', async () => {
    const sim = await play('thing hero\n  looks like "hero.sprite"\n  starts at 5, 5\nwhen game starts\n  play run on hero', 'nope')
    expect(sim.errors.map((e) => e.code)).toEqual(['image-missing'])
  })

  it('repairs odd files', () => {
    const s = parseSprite(JSON.stringify({ minijs: 'sprite', width: 500, height: 2, palette: ['red', '#fff'], animations: [{ name: '9 bad', frames: ['0'] }, null, {}] }))
    expect(s).toMatchObject({ width: 64, height: 2, palette: ['#fff'] })
    expect(s?.animations.map((a) => [a.name, a.frames[0].length])).toEqual([['move-1', 128], ['move-2', 128]])
    expect(parseSprite('{"minijs":"sprite"}')).toBe(null)
  })

  it('repaints in place only when the shape is the same', async () => {
    const sim = await play('thing hero\n  looks like "hero.sprite"\n  starts at 5, 5')
    const image = /** @type {any} */ (sim.images.get('hero.sprite'))
    const same = /** @type {any} */ (parseSprite(file({ palette: ['#00ff00'] })))
    expect(repaintSprite(image, same)).toBe(true)
    expect(repaintSprite(image, { ...same, width: 4 })).toBe(false)
    expect(repaintSprite(image, { ...same, animations: same.animations.slice(1) })).toBe(false)
  })

  it('travels with a shared or exported game', async () => {
    const { program } = compile('thing hero\n  looks like "hero.sprite"')
    expect(await collectGameFiles(/** @type {any} */ (program), async () => null)).toEqual([{ src: 'hero.sprite', binary: false }])
  })

  it('animates itself from how it moves, and lets a rule take over', async () => {
    const sim = await play(`game
  gravity 0.4
thing hero
  looks like "hero.sprite"
  animates itself
  starts at 20, 40
  solid
  falls
thing floor
  looks like green box 400 by 10
  starts at 0, 43
  solid
  fixed
when left key is held
  move hero left 1
when up key is held
  play idle on hero
when down key is pressed
  stop animation on hero`)
    const input = /** @type {ManualInput} */ (sim.input)
    const hero = () => sim.instancesOf('hero')[0]
    for (let i = 0; i < 5; i++) sim.tick()
    expect(hero().animation).toBe(null)
    input.keyDown('left')
    sim.tick()
    expect(hero()).toMatchObject({ animation: 'run', facing: 'left' })
    input.keyDown('up')
    sim.tick()
    expect(hero().animation).toBe('idle')
    input.keyUp('up')
    sim.tick()
    expect(hero().animation).toBe('idle')
    input.keyDown('down')
    sim.tick()
    expect(hero().animation).toBe('run')
    input.keyUp('left')
    sim.tick()
    expect(hero()).toMatchObject({ animation: null, facing: 'left' })
  })
})
