// The games page, a page for every game, and the page for a wrong address.

import { BUILT_IN } from './built-in.js'
import { html } from './html.js'
import { M, SITE, art, layout } from './layout.js'

/** @typedef {(typeof BUILT_IN)[number]} Game */

/** A game as a screen on two legs. @param {Game} g */
const screen = (g) => html`<li class="screen"><a href="/games/${g.id}"><span class="glass"><img src="${g.picture}" alt="" width="640" height="360" loading="lazy"></span><strong>${g.title}</strong></a></li>`

/** An empty screen at the end of the last shelf. */
const YOURS = html`<li class="screen yours"><a href="/studio/#/learn"><span class="glass"><span></span></span><strong>Yours</strong></a></li>`

const all = [...BUILT_IN.map(screen), YOURS]

export const gamesPage = layout({
  title: 'Free games made with sentences | minijs',
  description: 'Play small 2D games in your browser, free and without an account. Every one is made of plain English rules you can open, read and change.',
  path: '/games',
  body: html`<div class="top is-sky">${art('cloud1', 'c1')}${art('cloud3', 'c2')}${art('balloon', 'up')}${art('bird', 'bird')}<h1>Pick one.</h1>
<p>Every game here is made of sentences. Play it, then look inside.</p><span class="looker" aria-hidden="true">${M}</span></div>
<div class="shelf grass"><ul>${all.slice(0, 4)}</ul></div>
<div class="shelf dirt">${art('torch', 'l')}${art('bat', 'r')}<ul>${all.slice(4)}</ul></div>
<div class="bottom">${art('box', 'gift')}<h2>Now make yours.</h2><p>It takes one sentence to make something move.</p><p><a class="key gold big" href="/studio/#/learn">Make a game</a></p></div>`,
})

/** @param {Game} g */
export const gamePage = (g) => layout({
  title: `${g.title}: play free in your browser | minijs`,
  description: `${g.about} A free browser game made of plain English rules you can open and change.`,
  path: `/games/${g.id}`,
  image: g.picture,
  data: [{
    '@context': 'https://schema.org', '@type': 'VideoGame', name: g.title, description: g.about, url: `${SITE}/games/${g.id}`, image: SITE + g.picture,
    author: { '@type': 'Organization', name: 'summyt', url: 'https://summyt.net' }, gamePlatform: 'Web browser', applicationCategory: 'Game', operatingSystem: 'Any', playMode: 'SinglePlayer',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  }],
  body: html`<div class="stage"><iframe title="${g.title}" src="${g.frame}" sandbox="allow-scripts" allow="autoplay; fullscreen; gamepad" data-saves="${g.id}"></iframe></div>
<div class="under"><div><h1>${g.title}</h1><p class="about">${g.about}</p><p class="quiet">${g.keys}</p></div>
<div class="do"><a class="key gold" href="${g.studio}">See how it works</a><button type="button" class="key soft" data-full>Full screen</button></div></div>
<section class="also"><h2>More games</h2><ul>${BUILT_IN.filter((other) => other !== g).map(screen)}</ul></section>`,
})

export const lostPage = layout({
  title: 'Nothing here | minijs',
  description: 'This page doesn’t exist.',
  path: '/404',
  index: false,
  sky: 'sky lost',
  script: false,
  body: html`<div class="top is-sky">${art('cloud2', 'c1')}${art('cloud4', 'c2')}<h1>You fell off.</h1><p>There’s no page here. It moved, or it never was.</p><p class="do"><a class="key gold" href="/games">Play something</a><a class="key" href="/">Start over</a></p></div><div class="hole" aria-hidden="true">${art('ghost', 'peek')}${art('bird', 'bird')}${art('cookie', 'far')}<span></span><i></i><span></span></div>`,
})
