// Turns the guides in docs/ into pages at site/dist/guide/.
// Every whole game in a guide gets a link that opens it in Studio.

import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Marked } from 'marked'
import { compile } from '@minijs/lang'
import { encodePack } from '../playground/src/share/pack.js'
import { GUIDE } from '../site/pages/guide-list.js'
import { escape, html, trusted } from '../site/pages/html.js'
import { SITE, art, layout } from '../site/pages/layout.js'

const ROOT = join(import.meta.dirname, '..')
const DOCS = join(ROOT, 'docs')
const OUT = join(ROOT, 'site/dist/guide')

/** The same ids GitHub makes, so links between the guides work in both places. @param {string} text */
const slug = (text) => text.toLowerCase().replace(/<[^>]+>|&[a-z#0-9]+;/g, '').replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s/g, '-')

/** @param {string} href */
function link(href) {
  const m = /^([\w-]+\.md)(#.*)?$/.exec(href)
  if (!m) return href
  const guide = GUIDE.find((g) => g.file === m[1])
  return guide ? `/guide/${guide.slug}${m[2] ?? ''}` : m[1] === 'README.md' ? '/guide' : `https://github.com/summythq/minijs/blob/main/docs/${href}`
}

/** Light coloring: block words, text and numbers, notes. @param {string} code */
const color = (code) => code.split('\n').map((line) => {
  const note = /(^|\s)#(?![0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?\b).*$/.exec(line)
  const rule = note ? line.slice(0, note.index) : line
  const colored = escape(rule)
    .replace(/&quot;.*?&quot;/g, '<u>$&</u>')
    .replace(/^(\s*)(when|always|thing|game|room|control|map|tilemap|sound|music|particles|states|state|if|otherwise|repeat|while|wait|for each)\b/, '$1<b>$2</b>')
  return note ? `${colored}<i>${escape(line.slice(note.index))}</i>` : colored
}).join('\n')

const pages = []
for (const guide of GUIDE) {
  /** @type {Array<{ id: string; text: string }>} */
  const heads = []
  const used = new Map()
  const marked = new Marked({
    async: true,
    async walkTokens(token) {
      if (token.type !== 'code' || token.lang !== 'mini' || !/^game$/m.test(token.text)) return
      const { program, errors } = compile(token.text)
      if (program && errors.length === 0) token.open = await encodePack({ v: 1, name: guide.name.replace('?', ''), main: 'game.mini', files: { 'game.mini': `${token.text}\n` } })
    },
    renderer: {
      heading({ tokens, depth }) {
        const text = this.parser.parseInline(tokens)
        const base = slug(text)
        const n = used.get(base) ?? 0
        used.set(base, n + 1)
        const id = n ? `${base}-${n}` : base
        if (depth === 2) heads.push({ id, text })
        return `<h${depth} id="${id}">${text}</h${depth}>\n`
      },
      link({ href, tokens }) {
        return `<a href="${escape(link(href))}">${this.parser.parseInline(tokens)}</a>`
      },
      image({ href, text }) {
        const [w, h] = webpSize(join(DOCS, href))
        return `<img src="/guide/${escape(href)}" alt="${escape(text)}" width="${w}" height="${h}" loading="lazy">`
      },
      table(token) {
        const cell = (/** @type {any} */ c, /** @type {string} */ tag) => `<${tag}>${this.parser.parseInline(c.tokens)}</${tag}>`
        return `<div class="table" tabindex="0"><table><thead><tr>${token.header.map((c) => cell(c, 'th')).join('')}</tr></thead><tbody>${token.rows.map((r) => `<tr>${r.map((c) => cell(c, 'td')).join('')}</tr>`).join('')}</tbody></table></div>`
      },
      code({ text, lang, ...token }) {
        const open = /** @type {any} */ (token).open
        return `<div class="rule"><pre tabindex="0"><code>${lang === 'mini' ? color(text) : escape(text)}</code></pre>${open ? `<a href="/studio/#/open/${open}">Open this game in Studio</a>` : ''}</div>`
      },
    },
  })
  const source = readFileSync(join(DOCS, guide.file), 'utf8')
  const body = String(await marked.parse(source))
  pages.push({ ...guide, body, heads })
}

/** So the words don't jump when a picture arrives. @param {string} file a lossy .webp */
function webpSize(file) {
  const b = readFileSync(file)
  if (b.toString('latin1', 12, 16) === 'VP8X') return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1]
  return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff]
}

/** @param {string} path @param {string} text */
function write(path, text) {
  // /guide/sound.html answers at /guide/sound, without a redirect to /guide/sound/.
  mkdirSync(OUT, { recursive: true })
  writeFileSync(path ? join(OUT, `${path}.html`) : `${OUT}.html`, text)
}

write('', layout({
  title: 'Learn to make 2D games with sentences | minijs guide',
  description: 'Free guides to making your own 2D game without coding: your first game, enemies, levels, sound, music and every rule minijs understands.',
  path: '/guide',
  sky: 'sky paper',
  script: false,
  body: html`<div class="plain-page words"><h1>The guide</h1><p>Never made a game? <a href="/studio/#/learn">Fix a broken one first</a>. It’s quicker than reading. Come back here when you want to know how something works.</p>
<ul class="guides">${pages.map((p) => html`<li><a href="/guide/${p.slug}">${art(p.art)}<strong>${p.name}</strong>${p.about}</a></li>`)}</ul></div>`,
}))

pages.forEach((p, i) => {
  const before = pages[i - 1]
  const after = pages[i + 1]
  write(p.slug, layout({
    title: `${p.title} | minijs`,
    description: `${p.about} A free guide with rules you can copy.`,
    path: `/guide/${p.slug}`,
    sky: 'sky paper',
    script: false,
    data: [
      { '@context': 'https://schema.org', '@type': 'TechArticle', headline: p.title, description: p.about, url: `${SITE}/guide/${p.slug}`, publisher: { '@type': 'Organization', name: 'summyt', url: 'https://summyt.net' } },
      { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Guide', item: `${SITE}/guide` }, { '@type': 'ListItem', position: 2, name: p.name }] },
    ],
    body: html`<div class="plain-page words"><div class="with-list"><article>${art(p.art, 'sign')}${trusted(p.body)}
<p class="next">${before ? html`<a href="/guide/${before.slug}">Before: ${before.name}</a>` : ''}${after ? html`<a href="/guide/${after.slug}">Next: ${after.name}</a>` : ''}</p></article>
${p.slug !== 'recipes' && html`<nav class="list" aria-label="On this page"><strong>On this page</strong><ul>${p.heads.map((h) => html`<li><a href="#${h.id}">${trusted(h.text)}</a></li>`)}</ul></nav>`}</div></div>`,
  }))
})
cpSync(join(DOCS, 'screenshots'), join(OUT, 'screenshots'), { recursive: true })
console.log(`Guide ready: ${pages.length} pages`)
