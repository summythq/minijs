import gsap from 'gsap'
import { compile } from '@minijs/lang'
import { start } from '@minijs/runtime'
import { drawM, Pictures, WALK } from './m.js'
import { level as openBuilder } from './level.js'

const $ = (s, el = document) => el.querySelector(s)
const $$ = (s, el = document) => [...el.querySelectorAll(s)]
const calm = matchMedia('(prefers-reduced-motion: reduce)')
const touch = matchMedia('(pointer: coarse)')
const root = document.documentElement
root.classList.add('js')

let ink = '#17130a'
const explain = (errors) => errors[0] ? `${errors[0].message}${errors[0].hint ? ' ' + errors[0].hint : ''}` : 'minijs can’t read that yet.'

/** The language's own messages are for Studio. Here they are said the way a friend would. */
const inWords = (error) => {
  if (!error) return 'Something in the rules doesn’t make sense yet.'
  const { line, message, hint } = error
  const quoted = /"([^"]*)"/.exec(message)?.[1]
  if (hint?.startsWith('Lines at the left edge')) return `Line ${line} starts with “${quoted}”, and that’s not a word the game knows. Most rules start with “when”.`
  if (message.includes('some actions under')) return `Line ${line} needs something to do. On the next line, add four spaces and an action, like: add 1 to score`
  const missing = /^I expected (.+?) here, but found the end of the line/.exec(message)
  if (missing) return `Line ${line} isn’t finished yet. It still needs ${missing[1]}.`
  const wrong = /^I expected (.+?) here, but found "?([^"]*)"?\.$/.exec(message)
  if (wrong) return `“${wrong[2]}” doesn’t fit on line ${line}. It needs ${wrong[1]} there.`
  return `Line ${line}: ${message}${hint ? ' ' + hint : ''}`.replace(/"([^"]*)"/g, '“$1”')
}
const say = (el, text, bad = false) => { el.textContent = text; el.toggleAttribute('data-bad', bad) }

/** Where a kind of thing is right now. */
const find = (game, name) => {
  const { world, catalog } = game.simulation
  const type = catalog.typeId(name)
  if (!world.counts[type]) return null
  const id = world.lists[type][0]
  return { x: world.x[id], y: world.y[id], vx: world.vx[id], vy: world.vy[id], id }
}

// ---- The page takes its color from the game, and its text stays readable on any color.
const paintPage = (color) => {
  const probe = document.createElement('canvas').getContext('2d')
  probe.fillStyle = color; probe.fillRect(0, 0, 1, 1)
  const [r, g, b] = [...probe.getImageData(0, 0, 1, 1).data].map((v) => ((v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4))
  ink = .2126 * r + .7152 * g + .0722 * b > .17913 ? '#17130a' : '#fff'
  root.style.setProperty('--bg', color)
  root.style.setProperty('--ink', ink)
  $('meta[name=theme-color]').content = color
}

// ---- The headline is the level. Every letter becomes a solid thing in a real minijs game.
const hero = $('.hero'), ground = $('.ground'), form = $('#rules'), heroSay = $('#say')
const keys = new EventTarget()
const press = (code, down) => { const e = new Event(down ? 'keydown' : 'keyup', { cancelable: true }); e.code = code; keys.dispatchEvent(e) }
const UNIT = 92 // the m is always this wide inside the game, so 20 means the same jump on every screen
let hopper = null, level = null, score = 0, seen = 0

// Each letter can move by itself, so it can give a little when the m lands on it.
$('h1').setAttribute('aria-label', $$('h1 > span').map((s) => s.textContent.trim()).join(' '))
for (const line of $$('h1 > span')) {
  line.setAttribute('aria-hidden', 'true')
  line.innerHTML = [...line.textContent.trim()].map((c) => c === ' ' ? ' ' : `<span class="l">${c}</span>`).join('')
}

function letters() {
  const box = hero.getBoundingClientRect(), style = getComputedStyle($('h1'))
  const pen = document.createElement('canvas').getContext('2d')
  pen.font = `${style.fontSize} Gasoek`
  const list = []
  for (const el of $$('h1 .l')) {
    const ch = el.textContent, r = el.getBoundingClientRect(), m = pen.measureText(ch), sunkBy = parseFloat(el.style.top) || 0
    // The baseline sits where the font puts it inside the letter's own box.
    const base = r.top - sunkBy - box.top + (r.height - m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 + m.fontBoundingBoxAscent
    list.push({ el, ch, x: r.left - box.left - m.actualBoundingBoxLeft, top: base - m.actualBoundingBoxAscent, w: m.actualBoundingBoxLeft + m.actualBoundingBoxRight, h: m.actualBoundingBoxAscent + Math.max(0, m.actualBoundingBoxDescent) })
  }
  return list
}

function measure() {
  const fs = parseFloat(getComputedStyle($('h1')).fontSize)
  const mPx = Math.min(104, Math.max(46, fs * .66)), k = UNIT / mPx
  const box = hero.getBoundingClientRect()
  return { k, mPx, w: Math.round(box.width * k), h: Math.round(box.height * k), floor: Math.round((ground.getBoundingClientRect().top - box.top) * k), letters: letters() }
}

function heroSource(at) {
  const { k, w, h, floor, letters } = level, n = (v) => Math.round(v * k * 10) / 10
  const v = Object.fromEntries(new FormData(form))
  const solid = letters.map((l, i) => `
thing letter${i}
  looks like ${v.background} box ${n(l.w)} by ${n(l.h)}
  starts at ${n(l.x)}, ${n(l.top)}
  solid
  fixed`).join('')
  // Coins float above every third letter, and a few lie on the ground.
  const coins = letters.filter((l, i, all) => l.ch !== '.' && all.slice(0, i).filter((x) => x.ch !== '.').length % 3 === 2).map((l) => [n(l.x + l.w / 2) - 19, Math.max(8, n(l.top) - 74)])
  for (const f of [.3, .5, .7]) coins.push([Math.round(w * f), floor - 60])
  const makeCoins = coins.map(([x, y]) => `  make a coin at ${Math.round(x)}, ${Math.round(y)}`).join('\n')
  return `game
  size ${w} by ${h}
  gravity ${v.gravity}
  background ${v.background}

score starts at ${score}

particles shine like sparkle
  amount 12
  size 7 to 0
${solid}

thing edge
  looks like ${v.background} box 40 by ${h + 2000}
  starts at -40, -2000
  starts at ${w}, -2000
  solid
  fixed

thing ceiling
  looks like ${v.background} box ${w} by 400
  starts at 0, -400
  solid
  fixed

thing floor
  looks like #17130a box ${w} by 400
  starts at 0, ${floor}
  solid
  fixed

thing coin
  looks like "coin-1.svg"
  animation spin "coin-1.svg", "coin-2.svg", "coin-3.svg", "coin-2.svg" at 7 fps

thing m
  looks like "m.svg"
  starts at ${at.x.toFixed(1)}, ${at.y.toFixed(1)}
  solid
  falls${WALK}
  animation blink "m-blink.svg", "m.svg" at 7 fps

control jump
  space key
  up key

when game starts
${makeCoins}
  play spin on coin

when count of coin is 0
${makeCoins}
  play spin on coin

when every 3 seconds and not left key is held and not right key is held
  play blink on m

when right key is held
  move m right ${v.speed}
  play walk-right on m

when left key is held
  move m left ${v.speed}
  play walk-left on m

when right key is released
  stop animation on m

when left key is released
  stop animation on m

when jump is pressed and m is on ground
  push m up ${v.jump}
  stretch m 30

when m lands
  squash m 30

when m touches coin
  burst shine on the coin
  remove the coin
  add 1 to score
`
}

/** The rules move and squash the m. This lets the real letters on the page give way under it. */
const sunk = { el: null, y: 0 }
function dress(g) {
  if (calm.matches) return
  const r = g.renderer, image = r.image.bind(r), begin = r.begin.bind(r)
  let was = null
  r.begin = (background) => {
    begin(background)
    const m = find(g, 'm')
    if (!m) return
    const ground = g.simulation.world.onGround[m.id]
    if (was && ground && !was.ground && was.vy > 3) {
      const hit = Math.min(1, was.vy / 20), mid = (m.x + UNIT / 2) / level.k, foot = (m.y + 62) / level.k
      const on = level.letters.find((l) => mid > l.x - 14 && mid < l.x + l.w + 14 && Math.abs(l.top - foot) < 14)
      if (sunk.el) sunk.el.style.top = ''
      sunk.el = on?.el ?? null
      if (on) gsap.timeline({ overwrite: true, onUpdate: () => { if (sunk.el) sunk.el.style.top = `${sunk.y}px` } }).to(sunk, { y: 13 * hit, duration: .07 }).to(sunk, { y: 0, duration: .7, ease: 'elastic.out(1.2,.35)' })
    }
    was = { ...m, ground }
  }
  r.image = (img, x, y, w, h) => {
    if (img.src.startsWith('coin')) return image(img, x, y + Math.sin(performance.now() / 300 + x) * 4, w, h)
    if (!img.src.startsWith('m')) return image(img, x, y, w, h)
    image(img, x, y + (was?.ground ? sunk.y * level.k : 0), w, h)
  }
}

let turn = 0
async function runHero(at) {
  const mine = ++turn
  const { program, errors } = compile(heroSource(at ?? { x: 0, y: 0 }))
  if (!program) return errors
  paintPage(program.game.background)
  const assets = new Pictures(ink, UNIT, 40)
  if (!hopper) {
    hopper = await start(program, $('#world'), { assets, keyTarget: keys, touchButtons: 'never', sound: false })
    if (import.meta.env.DEV) window.hopper = hopper
  } else {
    hopper.options.assets = assets
    await hopper.reload(program)
    if (mine !== turn) return null
  }
  dress(hopper)
  if (!onScreen) hopper.loop.stop()
  return null
}

let complain
const NAMES = { speed: 'How far m moves', jump: 'How hard m jumps', gravity: 'Gravity', background: 'The color' }
async function changeRule(input) {
  const problem = input.inputMode === 'decimal' && !/^-?\d+(\.\d+)?$/.test(input.value.trim())
    ? [{ message: `${NAMES[input.name]} needs a number, like ${input.defaultValue}.` }]
    : !input.value.trim() ? [{ message: 'Type a color, like gold.' }] : null
  const m = hopper && find(hopper, 'm')
  const errors = problem ?? await runHero(m ?? undefined)
  input.setAttribute('aria-invalid', String(!!errors))
  clearTimeout(complain)
  // Wait until the typing stops before saying that something is wrong.
  if (errors) { complain = setTimeout(() => say(heroSay, explain(errors).replace(/"([^"]*)"/g, '“$1”'), true), 700); return }
  const v = parseFloat(input.value)
  say(heroSay, input.name === 'background' ? `The whole page is ${input.value.trim()} now.`
    : input.name === 'gravity' ? (v < .3 ? 'That’s the moon.' : v > 1.6 ? 'Heavy.' : 'Changed. Jump and feel it.')
    : input.name === 'jump' ? (v > 34 ? 'See you up there.' : 'Changed. Press space.') : 'Changed. Try the arrow keys.')
}

for (const input of $$('input', form)) {
  if (!CSS.supports('field-sizing', 'content')) { const fit = () => { input.style.width = `${Math.max(2, input.value.length) + .5}ch` }; input.addEventListener('input', fit); fit() }
  let wait
  input.addEventListener('input', () => { clearTimeout(wait); wait = setTimeout(() => void changeRule(input), 180) })
  input.addEventListener('focus', () => input.select())
  if (input.inputMode !== 'decimal') continue
  const step = input.name === 'gravity' ? .1 : 1
  const nudge = (from, by) => { input.value = String(Math.max(0, Math.round((from + by * step) * 10) / 10)); input.dispatchEvent(new Event('input')) }
  input.addEventListener('keydown', (e) => { const by = { ArrowUp: 1, ArrowDown: -1 }[e.key]; if (by) { e.preventDefault(); nudge(parseFloat(input.value) || 0, by) } })
  // Drag a number sideways to change it.
  input.addEventListener('pointerdown', (e) => {
    const x = e.clientX, from = parseFloat(input.value) || 0; let last = 0
    const move = (m) => { const by = Math.trunc((m.clientX - x) / 9); if (by !== last) { last = by; input.setPointerCapture(e.pointerId); nudge(from, by) } }
    const end = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); if (last) input.blur() }
    addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end)
  })
}
form.addEventListener('submit', (e) => e.preventDefault())
form.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur() } })

// ---- Keys go to the headline only while it is on screen and nobody is typing.
let onScreen = true
const PLAY = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'Space'])
const busy = (el) => el instanceof Element && el.closest('input, textarea, canvas, iframe, select') 
addEventListener('keydown', (e) => {
  if (!PLAY.has(e.code) || !onScreen || !hopper || busy(e.target) || e.metaKey || e.ctrlKey || e.altKey) return
  if (e.code === 'Space' && e.target instanceof Element && e.target.closest('a, button')) return
  e.preventDefault(); press(e.code, true)
})
addEventListener('keyup', (e) => { if (PLAY.has(e.code)) press(e.code, false) })
addEventListener('blur', () => keys.dispatchEvent(new Event('blur')))
new IntersectionObserver(([e]) => {
  onScreen = e.isIntersecting
  if (!hopper) return
  if (onScreen) hopper.loop.start(); else { keys.dispatchEvent(new Event('blur')); hopper.loop.stop() }
}, { rootMargin: '-35% 0px 0px 0px' }).observe(hero)

const pad = $('.pad')
const placePad = () => { pad.hidden = !touch.matches }
for (const b of $$('button', pad)) {
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); press(b.dataset.key, true) })
  for (const type of ['pointerup', 'pointercancel']) b.addEventListener(type, () => press(b.dataset.key, false))
  b.addEventListener('contextmenu', (e) => e.preventDefault())
}
if (touch.matches) say(heroSay, 'Use the buttons to move the m. Change anything underlined.')

// The score in the rule is the game's own number.
const scoreEl = $('#score')
setInterval(() => {
  if (!hopper || !onScreen) return
  score = hopper.simulation.vars[hopper.simulation.catalog.varId('score')]
  if (score === seen) return
  seen = score; scoreEl.value = String(score)
  scoreEl.classList.remove('up'); void scoreEl.offsetWidth; scoreEl.classList.add('up')
}, 60)

async function openLevel() {
  await document.fonts.load('80px Gasoek')
  placePad(); level = measure()
  const slot = $('.name .slot').getBoundingClientRect(), box = hero.getBoundingClientRect()
  const first = level.letters[0], to = { x: first.x + 4, y: Math.max(4, first.top - level.mPx * .645 - 34) }
  $('.name').classList.add('out')
  if (!calm.matches) {
    const el = document.createElement('div')
    el.className = 'leaving'; el.innerHTML = drawM(); el.style.width = `${level.mPx}px`
    hero.append(el)
    const s = slot.width / level.mPx, x = slot.left - box.left, y = slot.top - box.top + slot.height * .2
    await el.animate([
      { transform: `translate(${x}px, ${y}px) scale(${s})`, easing: 'ease-out' },
      { transform: `translate(${x}px, ${y}px) scale(${s}, ${s * .72})`, transformOrigin: '0 100%', offset: .42, easing: 'cubic-bezier(.2,.8,.3,1)' },
      { transform: `translate(${(x + to.x) / 2}px, ${Math.min(y, to.y) - 16}px) scale(${(1 + s) / 2})`, offset: .75, easing: 'ease-in' },
      { transform: `translate(${to.x}px, ${to.y}px) scale(1)` },
    ], { duration: 1050, delay: 500, fill: 'both' }).finished
    await runHero({ x: to.x * level.k, y: to.y * level.k })
    requestAnimationFrame(() => requestAnimationFrame(() => el.remove()))
  } else await runHero({ x: to.x * level.k, y: to.y * level.k })
}
openLevel().catch((error) => {
  console.error(error)
  $('.leaving')?.remove(); $('.name').classList.remove('out'); pad.hidden = true
  say(heroSay, 'The m couldn’t start this time. Reload the page to try again. Everything below still works.', true)
})

let resizing, width = innerWidth
new ResizeObserver(() => {
  clearTimeout(resizing)
  resizing = setTimeout(async () => {
    if (!hopper) return
    const old = level, m = find(hopper, 'm'), next = measure()
    if (old.w === next.w && old.h === next.h && old.floor === next.floor) return
    level = next
    const same = width === innerWidth; width = innerWidth
    const w = next.letters[0]
    await runHero(same && m ? { x: m.x, y: Math.min(m.y, next.floor - 70) } : { x: w.x * next.k, y: w.top * next.k - 70 })
  }, 160)
}).observe(hero)

// ---- The level you can build
openBuilder({ inWords, say })

// ---- Games
const tv = $('#tv'), choices = $$('[data-game]')
let waiting
const choose = (b) => { choices.forEach((c) => c.setAttribute('aria-pressed', String(c === b))); $('#games').dataset.room = b.dataset.game }
const picture = (b, label, onPress) => {
  const img = new Image(1280, 720); img.src = `/shots/${b.dataset.game}.webp`; img.alt = b.textContent
  const play = document.createElement('a')
  play.className = 'play'; play.href = `/play/${b.dataset.game}`; play.textContent = label
  play.addEventListener('click', (e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); onPress() })
  tv.replaceChildren(img, play)
  return play
}
const show = (b) => { clearTimeout(waiting); choose(b); picture(b, 'Play', () => playGame(b)) }
const failed = (b) => {
  const name = b.textContent
  const again = picture(b, 'Try again', () => playGame(b))
  const note = document.createElement('p')
  note.setAttribute('role', 'alert')
  note.textContent = navigator.onLine === false ? `You’re offline, so ${name} can’t load yet.` : `${name} didn’t load.`
  again.before(note); again.focus({ preventScroll: true })
}
function playGame(b) {
  clearTimeout(waiting)
  const name = b.textContent, note = document.createElement('p'), frame = document.createElement('iframe')
  note.setAttribute('role', 'status'); note.textContent = `Loading ${name}…`
  frame.title = name; frame.allow = 'gamepad; fullscreen'; frame.className = 'soon'
  frame.addEventListener('load', () => {
    if (!frame.isConnected || frame.src === '') return
    clearTimeout(waiting)
    // A missing page also "loads", so look for the game itself.
    let there = false
    try { there = !!frame.contentDocument?.querySelector('canvas') } catch {}
    if (!there) return failed(b)
    frame.classList.remove('soon'); tv.replaceChildren(...[...tv.children].filter((el) => el === frame)); frame.contentWindow?.focus()
  }, { once: true })
  frame.src = `/play/${b.dataset.game}`
  $('.play', tv)?.remove(); $('p', tv)?.remove()
  tv.append(note, frame)
  waiting = setTimeout(() => failed(b), 12000)
}
choices.forEach((b) => b.addEventListener('click', () => show(b)))
show(choices[0])
new IntersectionObserver(([e]) => { if (!e.isIntersecting && $('iframe', tv)) show(choices.find((c) => c.getAttribute('aria-pressed') === 'true') ?? choices[0]) }).observe(tv)

// ---- The download link goes straight to the right file for this computer.
const get = $('#get'), os = `${navigator.userAgentData?.platform ?? navigator.platform} ${navigator.userAgent}`.toLowerCase()
const system = /iphone|ipad|android/.test(os) || (/mac/.test(os) && navigator.maxTouchPoints > 1) ? null
  : /mac/.test(os) ? ['Mac', /\.dmg$/] : /win/.test(os) ? ['Windows', /setup\.exe$/] : /linux/.test(os) ? ['Linux', /\.AppImage$/] : null
if (!system) get.hidden = true
else {
  get.textContent = `Get Studio for ${system[0]}`
  new IntersectionObserver(async ([e], io) => {
    if (!e.isIntersecting) return
    io.disconnect()
    try {
      const file = (await (await fetch('https://api.github.com/repos/summythq/minijs/releases/latest')).json()).assets.find((a) => system[1].test(a.name))
      if (file) get.href = file.browser_download_url
    } catch {} // The link still opens the page with every download.
  }, { rootMargin: '600px' }).observe(get)
}

// ---- The m climbs back into its name
const home = $('.home')
new IntersectionObserver(([e], io) => {
  if (!e.isIntersecting) return
  io.disconnect()
  const i = $('i', home)
  const draw = (pose) => { i.innerHTML = drawM({ pose }) }
  const place = () => {
    const slot = $('.slot', home), pen = document.createElement('canvas').getContext('2d'), fs = parseFloat(getComputedStyle(home).fontSize)
    pen.font = `${fs}px Gasoek`
    const m = pen.measureText('m'), r = slot.getBoundingClientRect(), h = home.getBoundingClientRect()
    const base = r.top - h.top + (r.height - m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 + m.fontBoundingBoxAscent
    i.style.left = `${r.left - h.left - fs * .01}px`; i.style.top = `${base - fs * .658}px`; i.style.width = `${fs * 1.012}px`
  }
  draw(''); place(); home.classList.add('in')
  addEventListener('resize', place)
  $('.name').classList.remove('out')
  if (calm.matches) return
  i.animate([
    { transform: 'translateY(-130%)', easing: 'cubic-bezier(.5,0,.9,.6)' },
    { transform: 'none', offset: .55, easing: 'ease-out' },
    { transform: 'scale(1.05, .84)', offset: .68, easing: 'ease-in-out' },
    { transform: 'scale(.99, 1.03)', offset: .85 }, { transform: 'none' }], { duration: 950 })
  i.style.transformOrigin = '50% 100%'
  setInterval(() => { if (document.hidden) return; draw('blink'); setTimeout(() => draw(''), 140) }, 3600)
}, { threshold: .55 }).observe(home)
