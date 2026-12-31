// The privacy page and the terms. Change these when the site changes: they have to say what it really does.

import { html } from './html.js'
import { layout } from './layout.js'

const CONTACT = html`<a href="mailto:hello@aiyan.tech">hello@aiyan.tech</a>`
const TOP = html`<p class="quiet">December 31, 2026. minijs is run by summyt. Write to ${CONTACT}.</p>`

/** @param {{ title: string; description: string; path: string }} about @param {unknown} body */
const paper = (about, body) => layout({ ...about, sky: 'sky paper', script: false, body: html`<article class="plain-page words">${body}</article>` })

export const privacyPage = paper({ title: 'Privacy | minijs', description: 'minijs has no accounts, no ads and no tracking. Your games stay on your device.', path: '/privacy' }, html`
<h1>Privacy</h1>${TOP}
<h2>We don’t know who you are</h2><p>minijs has no accounts, no ads and no tracking. You can play, make, share and export games without telling us anything.</p>
<h2>Your games stay with you</h2><p>Games you make, and your scores, are stored in your browser or on your computer. We can’t see them. If you clear your browser’s data, they’re gone, so export the ones you care about.</p>
<p>When you share a game, the whole game is inside the link. It isn’t uploaded to us. Anyone who has the link can play the game and read its rules, so don’t put your name, address or school in it.</p>
<h2>Our host</h2><p>Cloudflare sends you the pages. Like every website’s host, it sees your internet address when it does.</p>
<h2>If you write to us</h2><p>We see your email and use it only to answer you.</p>`)

export const termsPage = paper({ title: 'Terms | minijs', description: 'The agreement between you and minijs when you use the site or Studio.', path: '/terms' }, html`
<h1>Terms</h1>${TOP}
<h2>Using minijs</h2><p>minijs and Studio are free. The code is open source under the Apache 2.0 license.</p>
<h2>Your games</h2><p>The games you make are yours, and you may sell them. You’re responsible for what’s in them and for who you send them to. Use only pictures, music and sounds you’re allowed to use.</p>
<h2>Copyright</h2><p>If something on this site is yours and you didn’t allow it, write to ${CONTACT} with a link to it.</p>
<h2>No warranty</h2><p>minijs is provided as it is, without warranties of any kind, as far as the law allows. Keep copies of your games.</p>
<h2>Limits</h2><p>As far as the law allows, summyt isn’t liable for indirect or consequential losses. For anything else the most we owe you is $50. Some places don’t allow these limits, and there they don’t apply.</p>
<h2>The law</h2><p>The laws of Maryland, USA apply, unless the law where you live says otherwise. If one part of these terms can’t be used, the rest still counts.</p>`)
