// Writes every page that isn't the front page, the guide or Studio into site/dist.

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { BUILT_IN } from '../site/pages/built-in.js'
import { gamePage, gamesPage, lostPage } from '../site/pages/games.js'
import { GUIDE } from '../site/pages/guide-list.js'
import { SITE } from '../site/pages/layout.js'
import { privacyPage, termsPage } from '../site/pages/small-print.js'

const OUT = join(import.meta.dirname, '../site/dist')
/** @param {string} file @param {string} text */
const write = (file, text) => writeFileSync(join(OUT, file), text)

// games/firefly.html answers at /games/firefly.
mkdirSync(join(OUT, 'games'), { recursive: true })
write('games.html', gamesPage)
for (const g of BUILT_IN) write(`games/${g.id}.html`, gamePage(g))
write('privacy.html', privacyPage)
write('terms.html', termsPage)
write('404.html', lostPage)

const paths = ['/', '/games', '/guide', ...GUIDE.map((g) => `/guide/${g.slug}`), ...BUILT_IN.map((g) => `/games/${g.id}`), '/privacy', '/terms']
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paths.map((p) => `<url><loc>${SITE}${p}</loc></url>`).join('\n')}\n</urlset>\n`)
console.log(`Pages ready: ${BUILT_IN.length + 4} and the sitemap`)
