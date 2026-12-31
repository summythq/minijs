// Export every showcase game as one standalone HTML file, the same way the
// Studio's Export button does. Output: <out>/<game>.html (default site/public/play).
// Run: node scripts/export-games.mjs [out-dir]

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { build } from 'vite'
import { compile, formatError } from '@minijs/lang'
import { MemoryFs } from '../playground/src/files/memory-fs.js'
import { collectFiles, collectImages, exportHtml } from '../playground/src/share/export-html.js'

const ROOT = join(import.meta.dirname, '..')
const OUT = process.argv[2] ? resolve(process.argv[2]) : join(ROOT, 'site/public/play')
const GAMES = [
  ['cloud-hopper', 'Cloud Hopper'],
  ['star-defender', 'Star Defender'],
  ['crypt-dash', 'Crypt Dash'],
  ['firefly', 'Firefly', 'basics/firefly.mini'],
  ['lantern-garden', 'Lantern Garden'],
]

async function playerSource() {
  const result = await build({
    configFile: false,
    logLevel: 'silent',
    build: {
      write: false,
      minify: true,
      lib: { entry: join(ROOT, 'packages/runtime/src/player.js'), name: 'MiniPlayer', formats: ['iife'], fileName: () => 'player.js' },
    },
  })
  for (const out of Array.isArray(result) ? result : [result]) {
    const chunk = 'output' in out ? out.output.find((o) => o.type === 'chunk') : null
    if (chunk && chunk.type === 'chunk') return chunk.code
  }
  throw new Error('player build produced no code')
}

const player = await playerSource()
mkdirSync(OUT, { recursive: true })
for (const [folder, title, file = `${folder}/game.mini`] of GAMES) {
  const path = join(ROOT, 'examples', file)
  const dir = dirname(path)
  const source = readFileSync(path, 'utf8')
  const { program, errors } = compile(source)
  if (!program) throw new Error(`${folder}: ${errors.map(formatError).join('\n')}`)
  /** @type {Record<string, string | Blob>} */
  const files = { 'game.mini': source }
  for (const name of readdirSync(dir)) if (!name.endsWith('.mini') && name !== 'assets') files[name] = readFileSync(join(dir, name), 'utf8')
  for (const name of existsSync(join(dir, 'assets')) ? readdirSync(join(dir, 'assets')) : []) {
    files[`assets/${name}`] = new Blob([readFileSync(join(dir, 'assets', name))], { type: name.endsWith('.webp') ? 'image/webp' : 'image/png' })
  }
  const fs = new MemoryFs(folder, files)
  const images = await collectImages(fs, 'game.mini', program)
  const shot = join(ROOT, 'site/public/shots', `${folder}.webp`)
  const cover = existsSync(shot) ? `data:image/webp;base64,${readFileSync(shot).toString('base64')}` : undefined
  const html = exportHtml({ title, cover, program, images, files: await collectFiles(fs, 'game.mini', program), playerSource: player })
  writeFileSync(join(OUT, `${folder}.html`), html)
  console.log(`wrote ${join(OUT, `${folder}.html`)} (${(html.length / 1024).toFixed(0)} KB)`)
}
