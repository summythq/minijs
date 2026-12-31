// Put the built Studio inside the built website, so one folder deploys
// everything: / (landing page), /studio/ (the Studio), /play/ (games).
// Called by the site's build script after building the Studio, games and landing page.

import { createHash } from 'node:crypto'
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = join(import.meta.dirname, '..')
const studio = join(ROOT, 'playground/dist')
const site = join(ROOT, 'site/dist')

if (!existsSync(join(studio, 'index.html'))) throw new Error('Build the Studio first: npm run build')
if (!existsSync(join(site, 'index.html'))) throw new Error('Build the site first: npm run build -w site')

rmSync(join(site, 'studio'), { recursive: true, force: true })
cpSync(studio, join(site, 'studio'), { recursive: true })

// Generated game pages are ignored by Git. Fail the build if a deployment
// would contain the landing page without its playable games.
for (const name of ['cloud-hopper', 'star-defender', 'crypt-dash', 'firefly', 'lantern-garden']) {
  if (!existsSync(join(site, 'play', `${name}.html`))) {
    throw new Error(`Missing exported game: /play/${name}.html`)
  }
}
// Studio opens games strangers send, so only its own files may run there.
// The one script written into the page is allowed by its fingerprint.
const inline = [...readFileSync(join(studio, 'index.html'), 'utf8').matchAll(/<script>([\s\S]*?)<\/script>/g)]
  .map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`)
const headers = join(site, '_headers')
writeFileSync(headers, readFileSync(headers, 'utf8').replace(
  "Content-Security-Policy: frame-ancestors 'self'",
  `Content-Security-Policy: script-src 'self' ${inline.join(' ')}; object-src 'none'; base-uri 'self'; frame-ancestors 'self'`,
))
await import('./build-guide.mjs')
await import('./build-pages.mjs')
console.log(`Site ready in ${site}: / (landing), /studio/, /play/`)
