// Every examples/**/*.mini compiles with zero problems and runs headless without runtime errors.
// Picture sizes come from the real files in the game's assets folder.

import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { compile } from '@minijs/lang'
import { describe, expect, it } from 'vitest'
import { StaticAssetLoader } from '../src/assets.js'
import { ManualInput } from '../src/input.js'
import { Simulation } from '../src/simulation.js'

const root = join(import.meta.dirname, '../../../examples')

/** @param {string} dir @returns {string[]} */
function miniFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return entry.name === 'assets' ? [] : miniFiles(path)
    return entry.name.endsWith('.mini') ? [path] : []
  })
}

/** @param {Uint8Array} bytes a PNG or WebP file */
function pictureSize(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (view.getUint32(0) === 0x89504e47) return { width: view.getUint32(16), height: view.getUint32(20) }
  const kind = String.fromCharCode(...bytes.subarray(12, 16))
  if (kind === 'VP8X') return { width: (view.getUint32(24, true) & 0xffffff) + 1, height: (view.getUint32(27, true) & 0xffffff) + 1 }
  if (kind === 'VP8 ') return { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff }
  const bits = view.getUint32(21, true)
  return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 }
}

/** Sizes of every picture next to a game, keyed the ways a game may name them. @param {string} file */
function sizesFor(file) {
  const assets = join(file, '..', 'assets')
  /** @type {Record<string, { width: number; height: number }>} */
  const sizes = {}
  if (!existsSync(assets)) return sizes
  for (const name of readdirSync(assets)) {
    if (!/\.(png|webp)$/.test(name)) continue
    const size = pictureSize(readFileSync(join(assets, name)))
    sizes[name] = size
    sizes[`assets/${name}`] = size
  }
  return sizes
}

/** Tile maps, sounds and other text files next to a game. @param {string} file */
function textFilesFor(file) {
  const dir = join(file, '..')
  /** @type {Record<string, string>} */
  const out = {}
  for (const name of readdirSync(dir)) {
    if (/\.(sprite|tileset|tilemap|particles|sound|music)$/.test(name)) out[name] = readFileSync(join(dir, name), 'utf8')
  }
  return out
}

const files = miniFiles(root)

describe('examples', () => {
  it('has the showcase games and the basics', () => {
    const names = files.map((f) => relative(root, f).split(sep).join('/'))
    for (const name of ['cloud-hopper/game.mini', 'star-defender/game.mini', 'crypt-dash/game.mini', 'basics/platformer.mini']) {
      expect(names).toContain(name)
    }
  })

  for (const file of files) {
    it(`${relative(root, file)} compiles and runs 900 ticks cleanly`, async () => {
      const { program, errors } = compile(readFileSync(file, 'utf8'))
      expect(errors).toEqual([])
      if (!program) return
      const sizes = sizesFor(file)
      const input = new ManualInput()
      const sim = await Simulation.create(program, { input, assets: new StaticAssetLoader(sizes, textFilesFor(file)), random: () => 0.5 })
      // Every picture the game names must exist.
      expect(sim.errors.filter((e) => e.code === 'image-missing')).toEqual([])
      input.keyDown('right')
      for (let i = 0; i < 900; i++) {
        if (i % 90 === 0) input.tap('space')
        if (i % 120 === 0) input.click(sim.program.game.width / 2, sim.program.game.height / 2)
        sim.tick()
      }
      expect(sim.errors).toEqual([])
    })
  }
})

describe('Lantern Garden', () => {
  it('can be finished by a simple player: walk right and jump over what is ahead', async () => {
    const file = join(root, 'lantern-garden/game.mini')
    const { program } = compile(readFileSync(file, 'utf8'))
    const input = new ManualInput()
    const sim = await Simulation.create(/** @type {any} */ (program), { input, assets: new StaticAssetLoader(sizesFor(file), textFilesFor(file)), random: () => 0.5 })
    expect(sim.errors).toEqual([])
    const machine = sim.machines.machines[0]
    for (let i = 0; i < 5; i++) sim.tick()
    expect(machine.gameState).toBe(0)
    input.tap('space')
    sim.tick()
    expect(machine.gameState).toBe(1)
    input.keyDown('right')
    const tiles = sim.catalog.tileNameIds
    const danger = new Set([tiles.get('spikes'), tiles.get('water')])
    let ticks = 0
    while (machine.gameState === 1 && ticks < 4000) {
      const hero = sim.instancesOf('hero')[0]
      const footX = hero.x + 26
      const below = sim.tiles.nameIdAt(footX, hero.y + hero.height + 2)
      const front = sim.tiles.nameIdAt(hero.x + 20, hero.y + hero.height - 4)
      const slime = sim.instancesOf('slime').some((b) => b.x > hero.x && b.x - hero.x < 42 && Math.abs(b.y - hero.y) < 24)
      const gap = below === -1 || danger.has(below)
      if (hero.onGround && (gap || front !== -1 || slime)) {
        input.tap('up')
      }
      sim.tick()
      ticks++
    }
    expect(machine.gameState).toBe(2)
    expect(sim.getVar('coins')).toBeGreaterThan(0)
  })
})
