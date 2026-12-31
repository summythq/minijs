// The frame around every page that isn't the front page.

import { ART } from './art-list.js'
import { html, json, trusted } from './html.js'

export const SITE = 'https://minijs.summyt.net'

/** The m with eyes, as in the logo. */
export const M = trusted('<svg viewBox="-10 -20 1012 680" aria-hidden="true"><g transform="matrix(1 0 0 -1 0 638)"><path fill="#fff" stroke="#17130a" stroke-width="40" stroke-linejoin="round" d="M798 636Q858 636 910 598T962 531Q974 470 974 393V0H695V370Q695 397 668 397T641 370V0H375V370Q375 397 348 397T321 370V0H25V402Q25 556 18 620H272Q284 557 284 490H293Q293 555 346 596T452 636Q517 636 568 596T626 490H635Q635 555 688 596T798 636Z"/><g fill="#17130a"><circle cx="470" cy="500" r="66"/><circle cx="792" cy="500" r="66"/></g><g fill="#fff"><circle cx="490" cy="524" r="21"/><circle cx="812" cy="524" r="21"/></g></g></svg>')

/**
 * One of the drawings in site/public/next/art. They decorate, so they have no words of their own.
 * @param {keyof typeof ART} name @param {string} [cls]
 */
export const art = (name, cls = '') => html`<img class="art ${cls}" src="/next/art/${name}.webp" alt="" width="${ART[name][0]}" height="${ART[name][1]}">`

/**
 * @param {object} page
 * @param {string} page.title
 * @param {string} page.description
 * @param {string} page.path
 * @param {unknown} page.body
 * @param {boolean} [page.index] may search engines list it
 * @param {string} [page.image]
 * @param {unknown[]} [page.data] structured data for search engines
 * @param {string} [page.sky] the look of the top of the page
 * @param {string | false} [page.script]
 */
export function layout({ title, description, path, body, index = true, image = '/next/og.png', data = [], sky = 'sky', script = '/next/pages.js' }) {
  const url = SITE + path
  const here = (/** @type {string} */ at) => (path === at || path.startsWith(`${at}/`) ? trusted(' aria-current="page"') : '')
  return `<!doctype html>\n${html`<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${title}</title>
<meta name="description" content="${description}">
${index ? html`<link rel="canonical" href="${url}">` : html`<meta name="robots" content="noindex">`}
<meta name="theme-color" content="#87ceeb">
<meta property="og:type" content="website">
<meta property="og:site_name" content="minijs">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${image.startsWith('/') ? SITE + image : image}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" type="image/svg+xml" href="/next/icon.svg">
<link rel="apple-touch-icon" href="/next/icon-180.png">
<link rel="preload" href="/fonts/gasoek-one.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/next/pages.css">
${data.map((d) => html`<script type="application/ld+json">${json(d)}</script>`)}
</head>
<body class="${sky}">
<a class="skip" href="#main">Skip to the page</a>
<header class="bar">
<a class="name" href="/" aria-label="minijs">${M}<span aria-hidden="true">inijs</span></a>
<nav aria-label="Main"><a href="/games"${here('/games')}>Games</a><a href="/guide"${here('/guide')}>Guide</a><a class="key" href="/studio/">Open Studio</a></nav>
</header>
<main id="main">${body}</main>
<footer class="feet"><nav aria-label="More"><a href="/studio/#/learn">Learn by fixing games</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="https://github.com/summythq/minijs">GitHub</a><a href="https://summyt.net">Made by summyt</a></nav></footer>
${script && html`<script type="module" src="${script}"></script>`}
</body>
</html>`}`
}
