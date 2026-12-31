// The level you can build. The file on the page is the whole game: the pieces
// in the tray write into its map, and typing in it changes what is running.
import gsap from 'gsap'
import { compile } from '@minijs/lang'
import { start } from '@minijs/runtime'
import { levelArt, svg } from './art.js'

const $ = (s, el = document) => el.querySelector(s)
const $$ = (s, el = document) => [...el.querySelectorAll(s)]
const calm = matchMedia('(prefers-reduced-motion: reduce)')
const touch = matchMedia('(pointer: coarse)')
const T = 30, WIDE = 480, HIGH = 270

const FILE = `map
    tiles 30 by 30
    "........................................"
    "#......................................#"
    "#............ooooo........ooo..........#"
    "#............#####.......#####.........#"
    "#.....oo...................T....oo..F..#"
    "#....####......................####....#"
    "#..........^......##..g....o.o.o.......#"
    "########################################"
    "########################################"
    "#" is grass
    "o" is coin
    "^" is spring
    "g" is ghost
    "T" is tree
    "F" is flag

when right key is held
    move m right 4
    turn m to -6 over 0.1 seconds
    play run-right on m
when left key is held
    move m left 4
    turn m to 6 over 0.1 seconds
    play run-left on m
when right key is released
    turn m to 0 over 0.2 seconds
    stop animation on m
when left key is released
    turn m to 0 over 0.2 seconds
    stop animation on m
when jump is pressed and m is on ground
    push m up 10
    stretch m 30
    burst puff on m
when m lands
    squash m 35
    burst puff on m

when m touches coin
    burst shine on the coin
    remove the coin
    add 1 to score

when m touches spring
    set m vy to -14
    stretch m 45
    play boing on the spring

when m touches ghost and m vy is above 2
    burst poof on the ghost
    remove the ghost
    set m vy to -9
    add 5 to score
    shake camera 4
    pause game for 0.06 seconds
when m touches ghost and m vy is below 2
    burst poof on m
    flash the screen tomato for 0.3 seconds
    shake camera 8
    set m x to 60
    set m y to 20

when m touches flag
    set won to 1
when won is 1
    burst party on flag
    shake camera 4
    show huge text "You made it!" for 3 seconds

when m y is above 400
    set m x to 60
    set m y to 20

when every 2 seconds
    set way to 0 - way
always
    move ghost right way
    move cloud left 0.3
    if cloud x is below -120
        set cloud x to 700

game
    size 480 by 270
    background sky blue
    gravity 0.6
    camera follows smoothly
    camera stays inside 0, 0 to 1200, 270

score starts at 0
won starts at 0
way starts at 1

control jump
    space key
    up key

particles shine like sparkle
particles puff like dust
particles poof like smoke
particles party like confetti

# The first thing here is drawn at the back.
thing sun
    looks like "sun.svg"
    scrolls 5%
    starts at 340, 18
thing far-hills
    looks like "far-hills.svg"
    scrolls 25%
    starts at 0, 70
thing cloud
    looks like "cloud.svg"
    scrolls 35%
    starts at 60, 26
    starts at 300, 54
    starts at 540, 20
thing hills
    looks like "hills.svg"
    scrolls 50%
    starts at 0, 90
thing tree
    looks like "tree.svg"
thing flag
    looks like "flag.svg"
    animation wave "flag.svg", "flag-2.svg" at 3 fps
thing grass
    looks like "grass.svg"
    solid
    fixed
thing edge
    looks like white box 30 by 1200
    starts at -30, -900
    starts at 1200, -900
    hidden
    solid
    fixed
thing spring
    looks like "spring.svg"
    animation boing "spring-up.svg", "spring.svg" at 5 fps
thing coin
    looks like "coin.svg"
    animation spin "coin.svg", "coin-2.svg", "coin-3.svg", "coin-2.svg" at 7 fps
thing ghost
    looks like "ghost.svg"
thing m
    looks like "m.svg"
    starts at 60, 20
    solid
    falls
    camera follows
    animation run-right "m-right-step1.svg", "m-right-step2.svg" at 10 fps
    animation run-left "m-left-step1.svg", "m-left-step2.svg" at 10 fps

when game starts
    play spin on coin
    play wave on flag
`

const RAIN = `
# Coin rain
thing drop
    looks like "coin.svg"
    falls
when every 0.4 seconds
    make a drop at random 40 to 1140, -30
when drop touches grass
    burst puff on the drop
    remove the drop
when m touches drop
    burst shine on the drop
    remove the drop
    add 1 to score
`
// Each button changes rules you can read. Pressing it again puts them back.
const CHANGES = {
  rain: { on: (t) => t.includes(RAIN), add: (t) => t.trimEnd() + '\n' + RAIN, undo: (t) => t.replace(RAIN, ''), show: '# Coin rain' },
  moon: { on: (t) => /gravity 0\.2\b/.test(t), add: (t) => t.replace(/gravity \S+/, 'gravity 0.2'), undo: (t) => t.replace(/gravity \S+/, 'gravity 0.6'), show: 'gravity' },
  fast: { on: (t) => /move m right 7\b/.test(t), add: (t) => t.replace(/(move m (?:left|right)) \S+/g, '$1 7'), undo: (t) => t.replace(/(move m (?:left|right)) \S+/g, '$1 4'), show: 'move m right' },
  night: {
    on: (t) => t.includes('"moon.svg"'),
    add: (t) => t.replace(/background .+/, 'background midnight blue\n    darkness 65%').replace('"sun.svg"', '"moon.svg"\n    glows 70').replace('looks like "m.svg"\n', 'looks like "m.svg"\n    glows 130\n').replace('looks like "coin.svg"\n    animation', 'looks like "coin.svg"\n    glows 24 in gold\n    animation'),
    undo: (t) => t.replace(/background .+/, 'background sky blue').replace(/\n +darkness 65%/, '').replace(/"moon.svg"(\n +glows 70)?/, '"sun.svg"').replace(/\n +glows (?:130|24 in gold)/g, ''),
    show: 'darkness',
  },
}
// up: how many squares above the tapped one its letter goes, because tall things stand on the ground.
const PIECES = {
  grass: { letter: '#', w: 1, h: 1, thing: 'grass', drag: true },
  coin: { letter: 'o', w: 1, h: 1, thing: 'coin', drag: true, spin: 'spin' },
  spring: { letter: '^', w: 1, h: 1, thing: 'spring' },
  ghost: { letter: 'g', w: 1, h: 1, thing: 'ghost' },
  tree: { letter: 'T', w: 2, h: 3, thing: 'tree' },
  erase: { letter: '.', w: 1, h: 1, drag: true },
}
const BY_LETTER = { ...Object.fromEntries(Object.values(PIECES).map((p) => [p.letter, p])), F: { letter: 'F', w: 1, h: 3, thing: 'flag' } }

export function level({ inWords, say }) {
  const area = $('#source'), paint = $('#paint'), sheet = paint.parentElement, line = $('#own-say'), canvas = $('#own'), stage = $('.stage')
  const back = $('#back'), chip = $('.takeover'), scoreEl = $('.coins output'), here = $('.here')
  const keys = new EventTarget()
  const press = (code, down) => { const e = new Event(down ? 'keydown' : 'keyup', { cancelable: true }); e.code = code; keys.dispatchEvent(e) }
  let game = null, turn = 0, wait, on = false, worked = '', badLine = 0, tool = null, hover = null

  // ---- The file
  const esc = (t) => t.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))
  const ROW = /^(\s+")(.{20,})("\s*)$/
  const TINT = { '#': 'g', o: 'c', '^': 's', g: 'w', T: 't', F: 's' }
  const color = () => {
    paint.innerHTML = area.value.split('\n').map((l, i) => {
      const row = ROW.exec(l)
      const html = row ? `<q>${esc(row[1])}</q>` + row[2].replace(/(.)\1*/g, (run, ch) => `<b class="${TINT[ch] ?? 'd'}">${esc(run)}</b>`) + `<q>${row[3]}</q>`
        : l.trimStart().startsWith('#') ? `<s>${esc(l)}</s>` : esc(l).replace(/("[^"]*"|(?<![\w-])-?\d+(?:\.\d+)?)/g, '<i>$1</i>')
      return i + 1 === badLine ? `<u>${html || ' '}</u>` : html
    }).join('\n') + '\n\n'
    sheet.scrollTop = area.scrollTop; sheet.scrollLeft = area.scrollLeft
  }
  const rows = () => { const all = area.value.split('\n'); return { all, at: all.flatMap((l, i) => ROW.test(l) ? [i] : []) } }
  const letter = (c, r) => { const { all, at } = rows(); return at[r] === undefined ? undefined : ROW.exec(all[at[r]])[2][c] ?? '.' }
  const setLetter = (c, r, ch) => {
    const { all, at } = rows(), row = all[at[r]] && ROW.exec(all[at[r]])
    if (!row) return false
    const cells = [...row[2].padEnd(c + 1, '.')]; cells[c] = ch
    const top = area.scrollTop, left = area.scrollLeft
    all[at[r]] = row[1] + cells.join('') + row[3]; area.value = all.join('\n'); area.scrollTop = top; area.scrollLeft = left
    return true
  }
  // Where a map square sits in the text, so the two can point at each other.
  let ch = 8, lh = 20
  const measure = () => {
    const s = getComputedStyle(sheet), pen = document.createElement('canvas').getContext('2d')
    pen.font = s.font; ch = pen.measureText('0'.repeat(50)).width / 50; lh = parseFloat(s.lineHeight)
    here.style.height = `${lh}px`
  }
  const spot = (c, r) => { const { at, all } = lastRows; return at[r] === undefined ? null : { x: 22 + (c + ROW.exec(all[at[r]])[1].length) * ch, y: at[r] * lh } }
  let lastRows = { all: [], at: [] }

  const wrong = (text, n = 0) => { badLine = n; color(); back.hidden = !worked; say(line, text, true) }
  const how = () => tool ? (tool === PIECES.erase ? 'Tap anything in the game to rub it out.' : 'Tap in the game to put it there.')
    : touch.matches ? 'Pick a piece, then tap the game to add it.' : 'Arrow keys and space to play. Drag any piece into the game.'

  // ---- Running it
  async function run({ keep = false } = {}) {
    const mine = ++turn
    if (!area.value.trim()) return wrong('No rules, no game. Press “Undo that” to bring them back.')
    const { program, errors } = compile(area.value)
    if (!program) return wrong(inWords(errors[0]) + (game ? ' Your last game is still running.' : ''), errors[0]?.line)
    const was = keep && game ? { m: thing('m'), score: value('score'), cam: cam() } : null
    if (game) await game.reload(program)
    else {
      game = await start(program, canvas, { assets: levelArt, keyTarget: keys, touchButtons: 'never', sound: false })
      if (import.meta.env.DEV) window.own = game
    }
    if (mine !== turn) return
    worked = area.value; badLine = 0; lastRows = rows(); color(); back.hidden = true; seen = null
    dress(game)
    const m = was?.m && thing('m')
    if (m) {
      const w = game.simulation.world
      w.x[m.id] = w.prevX[m.id] = was.m.x; w.y[m.id] = w.prevY[m.id] = was.m.y; w.vy[m.id] = was.m.vy
      const c = game.simulation.camera; c.x = c.prevX = was.cam
      game.simulation.vars[game.simulation.catalog.varId('score')] = was.score
    }
    if (!on) game.loop.stop()
    say(line, how())
  }
  const tryRun = (o) => run(o).catch((error) => { console.error(error); say(line, 'The game couldn’t start. Reload the page to try again.', true) })
  const edited = (o) => {
    badLine = 0; color(); clearTimeout(wait); lightChanges()
    // A working change shows at once. A mistake gets time to be finished first.
    wait = setTimeout(() => void tryRun(o), compile(area.value).program ? 220 : 1100)
  }
  const list = (name) => { const { world, catalog } = game.simulation, t = catalog.typeId(name); return t === undefined || t < 0 || !world.lists[t] ? [] : [...world.lists[t].subarray(0, world.counts[t])] }
  const thing = (name) => { const w = game.simulation.world, id = list(name)[0]; return id === undefined ? null : { id, x: w.x[id], y: w.y[id], vx: w.vx[id], vy: w.vy[id], ground: w.onGround[id] } }
  const value = (name) => game.simulation.vars[game.simulation.catalog.varId(name)] ?? 0

  // ---- How it looks. The rules move, squash, shake and light everything. This joins up
  // the ground, lets the wind in, and builds the level the first time.
  const build = { t: calm.matches ? 1 : 0 }, sky = { c: '', dark: 0 }, pops = new Map()
  let clock = 0, seen = null, grid = new Set(), tick = -1, held = {}, skyNow = ''
  const spring = (x, t) => 1 - Math.pow(2, -9 * t) * Math.cos(t * 9) * (1 - x)
  const grown = (c) => { const p = Math.min(1, Math.max(0, build.t * 2.1 - (c - Math.max(0, cam() / T)) * .065)); return p >= 1 ? 1 : p <= 0 ? 0 : spring(0, p) }
  const cam = () => game.simulation.camera.x
  const hex = (css) => { const p = document.createElement('canvas').getContext('2d'); p.fillStyle = css; return p.fillStyle }
  const isDark = (h) => { const n = parseInt(h.slice(1), 16); return .3 * (n >> 16) + .59 * (n >> 8 & 255) + .11 * (n & 255) < 95 }

  function dress(g) {
    const r = g.renderer, sim = g.simulation, begin = r.begin.bind(r), image = r.image.bind(r), end = r.end.bind(r)
    r.begin = (background) => {
      if (background !== skyNow) {
        skyNow = background; const to = hex(background), dark = +isDark(to)
        if (!sky.c || calm.matches) Object.assign(sky, { c: to, dark })
        else gsap.to(sky, { c: to, dark, duration: .9, ease: 'power2.inOut', overwrite: true })
      }
      begin(sky.c)
      const { ctx } = r
      if (sky.dark > .02) for (let i = 0; i < 34; i++) {
        ctx.globalAlpha = sky.dark * (.45 + .5 * Math.sin(clock * 2 + i * 1.7)) ; if (ctx.globalAlpha <= 0) continue
        ctx.fillStyle = '#fff6ec'; ctx.beginPath(); ctx.arc((i * 137.5) % WIDE, (i * 61.8) % 150, i % 5 ? 1.1 : 1.9, 0, 7); ctx.fill()
      }
      ctx.globalAlpha = 1
      if (sim.tickCount !== tick) {
        tick = sim.tickCount
        const w = sim.world
        grid = new Set(list('grass').map((id) => `${Math.round(w.x[id] / T)},${Math.round(w.y[id] / T)}`))
        watch()
      }
    }
    r.darkness = ((darkness) => (amount, lights, count) => darkness(amount * sky.dark, lights, count))(r.darkness.bind(r))
    r.image = (img, x, y, w, h) => {
      const { ctx } = r, name = img.src.replace(/(-\d|-up|-down|-blink)?\.svg$/, ''), c = Math.round((x + cam()) / T), row = Math.round(y / T)
      if (name === 'far-hills' || name === 'hills' || name === 'cloud') { const up = calm.matches ? 0 : (1 - Math.min(1, build.t * 1.8)) ** 2 * (name === 'cloud' ? -120 : 150); return image(img, x, y + up, w, h) }
      if (name === 'sun' || name === 'moon') { ctx.save(); ctx.translate(x + w / 2, y + h / 2 - (1 - Math.min(1, build.t * 1.5)) ** 2 * 140); if (name === 'sun') ctx.rotate(clock * .18); image(img, -w / 2, -h / 2, w, h); ctx.restore(); return }
      if (name === 'grass') return ground(ctx, x, y, c, row)
      let sx = 1, sy = 1, turn = 0, up = 0
      if (img.src.startsWith('m')) {
        if (build.t < .98) return
        return image(img, x, y, w, h)
      } else {
        const g = grown(c) * (pops.get(`${name},${c},${row}`)?.s ?? 1)
        if (g <= 0) return
        sx = sy = g
        if (name === 'coin') up = Math.sin(clock * 3.4 + c * .8) * 2.2
        if (name === 'ghost') { up = Math.sin(clock * 2.6 + c * .02) * 4; turn = value('way') * .09 }
        if (name === 'tree') turn = Math.sin(clock * 1.3 + c) * .022
        if (name === 'flag') turn = Math.sin(clock * 2) * .012
      }
      const pad = name === 'coin' ? 3 : 0
      ctx.save(); ctx.translate(x + w / 2 + pad, y + h + up + pad); ctx.rotate(turn); ctx.scale(sx, sy); image(img, -w / 2, -h, w, h); ctx.restore()
    }
    r.end = () => { outline(r.ctx, image); end() }
  }

  // Ground joins up: only the sides that touch air get grass and an outline.
  function ground(ctx, x, y, c, row) {
    const g = grown(c), s = pops.get(`grass,${c},${row}`)?.s ?? 1
    if (g <= 0) return
    const has = (dc, dr) => c + dc < 0 || c + dc >= 40 || row + dr > 8 || grid.has(`${c + dc},${row + dr}`)
    const up = has(0, -1), l = has(-1, 0), rt = has(1, 0), dn = has(0, 1), k = 5
    ctx.save(); ctx.translate(x + T / 2, y + T / 2 + (1 - g) * 220); if (s !== 1) ctx.scale(s, s); ctx.translate(-T / 2, -T / 2)
    ctx.fillStyle = '#b5603a'; ctx.beginPath(); ctx.roundRect(0, 0, T + .6, T + .6, [!up && !l ? k : 0, !up && !rt ? k : 0, !dn && !rt ? k : 0, !dn && !l ? k : 0]); ctx.fill()
    ctx.fillStyle = '#d17b4f'; const n = (c * 7 + row * 13) % 5
    if (n < 3) { ctx.beginPath(); ctx.ellipse(8 + n * 6, 18 + (c % 3) * 2, 3.2, 1.7, 0, 0, 7); ctx.fill() }
    ctx.strokeStyle = '#17130a'; ctx.lineWidth = 2.6; ctx.lineCap = 'round'
    if (!up) {
      ctx.fillStyle = '#58c24c'; ctx.beginPath(); ctx.moveTo(l ? -.3 : 0, l ? 0 : k); if (!l) ctx.quadraticCurveTo(0, 0, k, 0); ctx.lineTo(rt ? T + .3 : T - k, 0); if (!rt) ctx.quadraticCurveTo(T, 0, T, k); ctx.lineTo(rt ? T + .3 : T, 8)
      for (let i = 3; i > 0; i--) ctx.quadraticCurveTo(i * 10 - 5, 15, i * 10 - 10, 8)
      ctx.closePath(); ctx.fill()
      ctx.beginPath(); ctx.moveTo(0, l ? 0 : k); if (!l) ctx.quadraticCurveTo(0, 0, k, 0); ctx.lineTo(rt ? T : T - k, 0); if (!rt) ctx.quadraticCurveTo(T, 0, T, k); ctx.stroke()
      // Blades lean with the wind, and away from the m as it lands.
      ctx.lineWidth = 2; ctx.strokeStyle = '#2f8f3a'; const b = Math.sin(clock * 2.2 + c * .9) * 2
      if (n % 2 === 0) { ctx.beginPath(); ctx.moveTo(9, 4); ctx.quadraticCurveTo(9, 0, 9 + b, -5); ctx.moveTo(13, 4); ctx.quadraticCurveTo(13, 1, 15 + b, -3); ctx.stroke() }
      if (n === 1) { ctx.beginPath(); ctx.moveTo(20, 2); ctx.lineTo(20 + b * .6, -8); ctx.stroke(); ctx.fillStyle = c % 2 ? '#ff6347' : '#fff6ec'; ctx.beginPath(); ctx.arc(20 + b * .6, -9, 3.2, 0, 7); ctx.fill(); ctx.strokeStyle = '#17130a'; ctx.lineWidth = 1.6; ctx.stroke() }
      ctx.strokeStyle = '#17130a'; ctx.lineWidth = 2.6
    }
    ctx.beginPath()
    if (!l) { ctx.moveTo(0, up ? 0 : k); ctx.lineTo(0, dn ? T : T - k) }
    if (!rt) { ctx.moveTo(T, up ? 0 : k); ctx.lineTo(T, dn ? T : T - k) }
    if (!dn) { ctx.moveTo(l ? 0 : k, T); ctx.lineTo(rt ? T : T - k, T); if (!l) { ctx.moveTo(0, T - k); ctx.quadraticCurveTo(0, T, k, T) } if (!rt) { ctx.moveTo(T - k, T); ctx.quadraticCurveTo(T, T, T, T - k) } }
    ctx.stroke(); ctx.restore()
  }

  // The square a picked piece would land in.
  let previews = {}
  for (const [k, p] of Object.entries(PIECES)) if (p.thing) levelArt.load(`${k}.svg`).then((i) => { previews[k] = i })
  function outline(ctx, image) {
    if (!tool || !hover) return
    const x = hover.c * T - cam(), y = (hover.r - tool.h + 1) * T, key = Object.keys(PIECES).find((k) => PIECES[k] === tool), ok = fits(hover.c, hover.r)
    if (previews[key]) { ctx.globalAlpha = ok ? .75 : .3; const p = previews[key]; image(p, x + (tool.w * T - p.width) / 2, y + tool.h * T - p.height, p.width, p.height); ctx.globalAlpha = 1 }
    ctx.strokeStyle = ok ? '#17130a' : '#e0331a'; ctx.lineWidth = 2; ctx.setLineDash([6, 5]); ctx.lineDashOffset = -clock * 16
    ctx.strokeRect(x, y, tool.w * T, tool.h * T); ctx.setLineDash([])
  }

  /** Compares this moment with the last one and gives the difference some weight. */
  function watch() {
    const m = thing('m'), now = { m, score: value('score'), ghosts: list('ghost').length, won: value('won') }, was = seen
    seen = now
    if (!was || !m || !was.m) { scoreEl.value = String(now.score || 0); return }
    if (now.score > was.score) collect(m, now.score); else if (now.score !== was.score) scoreEl.value = String(now.score)
    if (now.won === 1 && was.won === 0) { say(line, 'You made it! Now make it harder.') }
    const p = spot(Math.round((m.x + 6) / T), Math.max(0, Math.min(8, Math.round(m.y / T))))
    here.hidden = !p; if (p) here.style.transform = `translate(${p.x}px, ${p.y}px)`
  }
  const jolt = (by) => game.simulation.effects.shake(by, 0.2)

  // A coin leaves the game and lands in the counter, and only then does the number change.
  function collect(m, total) {
    const land = () => { scoreEl.value = String(total); calm.matches || gsap.fromTo('.coins', { scale: 1.22 }, { scale: 1, duration: .5, ease: 'elastic.out(1.2,.4)', overwrite: true }) }
    if (calm.matches) return land()
    const s = stage.getBoundingClientRect(), to = $('.coins svg').getBoundingClientRect(), k = s.width / WIDE
    const el = document.createElement('div'); el.className = 'fly'; el.innerHTML = svg('coin.svg'); stage.append(el)
    const x = (m.x - cam() + 9) * k, y = (m.y - 14) * k, size = 24 * k
    gsap.set(el, { width: size, x, y })
    gsap.timeline({ onComplete: () => { el.remove(); land() } })
      .to(el, { y: y - 46, duration: .2, ease: 'power2.out' })
      .to(el, { x: to.left - s.left, duration: .42, ease: 'power2.in' }, .16)
      .to(el, { y: to.top - s.top, duration: .42, ease: 'power1.in' }, .16)
      .to(el, { width: to.width, duration: .42 }, .16)
  }

  // ---- Placing pieces
  const cell = (e) => { const b = canvas.getBoundingClientRect(); if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) return null; return { c: Math.floor(((e.clientX - b.left) / b.width * WIDE + cam()) / T), r: Math.floor((e.clientY - b.top) / b.height * HIGH / T) } }
  const fits = (c, r) => {
    if (c < 0 || c + tool.w > 40 || r < 0 || r > 8 || r - tool.h + 1 < 0) return false
    if (tool !== PIECES.grass) return true
    const m = thing('m')
    return !m || m.x + 42 <= c * T || m.x >= c * T + T || m.y + 28 <= r * T || m.y >= r * T + T
  }
  const under = (c, r) => { for (let dr = 0; dr < 3; dr++) for (let dc = 0; dc < 2; dc++) { const p = BY_LETTER[letter(c - dc, r - dr)]; if (p?.thing && dc < p.w && dr < p.h) return { c: c - dc, r: r - dr, p } } return null }
  function lift(at) {
    setLetter(at.c, at.r, '.')
    const w = game.simulation.world
    for (const id of list(at.p.thing)) if (at.p.thing === 'ghost' ? Math.abs(w.x[id] - at.c * T) < 100 && Math.abs(w.y[id] - at.r * T) < 20 : Math.round(w.x[id] / T) === at.c && Math.round(w.y[id] / T) === at.r) { w.queueRemove(id); break }
  }
  function put(c, r) {
    if (!game || !fits(c, r)) return false
    const top = r - tool.h + 1, old = under(c, r)
    if (tool === PIECES.erase) { if (!old) return false; lift(old) }
    else {
      if (letter(c, top) === tool.letter) return false
      const same = BY_LETTER[letter(c, top)]; if (same?.thing) lift({ c, r: top, p: same })
      if (!setLetter(c, top, tool.letter)) return false
      const { world, catalog } = game.simulation, type = catalog.typeId(tool.thing)
      // The running game gets the piece straight away, without starting over.
      if (type >= 0) world.queueSpawn(type, c * T, top * T)
      if (tool.spin) setTimeout(() => { const t = game.simulation.catalog.types[type]; const a = t?.animations.findIndex((x) => x.name === tool?.spin); for (const id of list('coin')) if (world.anim[id] < 0 && a >= 0) world.anim[id] = a }, 60)
      if (!calm.matches) { const s = { s: 0 }, key = `${tool.thing},${c},${top}`; pops.set(key, s); gsap.to(s, { s: 1, duration: .55, ease: 'back.out(2.6)', onComplete: () => pops.delete(key) }) }
    }
    worked = compile(area.value).program ? area.value : worked
    lastRows = rows(); color(); jolt(1.6)
    const shown = tool === PIECES.erase && old ? old : { c, r: top }, p = spot(shown.c, shown.r)
    if (p) {
      if (p.y < area.scrollTop || p.y > area.scrollTop + area.clientHeight - lh * 3) { area.scrollTop = Math.max(0, p.y - lh * 4); sheet.scrollTop = area.scrollTop }
      const el = document.createElement('span'); el.className = 'typed'; el.textContent = tool.letter; Object.assign(el.style, { left: `${p.x}px`, top: `${p.y}px`, lineHeight: `${lh}px` }); sheet.append(el)
      if (calm.matches) setTimeout(() => el.remove(), 500); else gsap.fromTo(el, { scale: 3.4 }, { scale: 1, duration: .5, ease: 'back.out(1.8)', onComplete: () => el.remove() })
    }
    return true
  }

  const tray = $$('[data-piece]')
  for (const b of tray) { $('i', b).innerHTML = b.dataset.piece === 'erase' ? $('i', b).innerHTML : svg(`${b.dataset.piece}.svg`) }
  const pick = (name) => {
    tool = name ? PIECES[name] : null; hover = null
    tray.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.piece === name)))
    stage.classList.toggle('placing', !!tool); say(line, how())
  }
  for (const b of tray) {
    let from = null, dragged = false, el = null, moveX, moveY
    b.addEventListener('pointerdown', (e) => { if (e.button) return; from = { x: e.clientX, y: e.clientY, was: b.getAttribute('aria-pressed') === 'true' }; dragged = false; b.setPointerCapture(e.pointerId) })
    b.addEventListener('pointermove', (e) => {
      if (!from) return
      if (!dragged) {
        if (Math.hypot(e.clientX - from.x, e.clientY - from.y) < 7) return
        dragged = true; take(); pick(b.dataset.piece)
        el = document.createElement('div'); el.className = 'carry'; el.innerHTML = $('i', b).innerHTML; document.body.append(el)
        gsap.set(el, { x: e.clientX, y: e.clientY, xPercent: -50, yPercent: -60 }); gsap.from(el, { scale: .5, duration: .3, ease: 'back.out(2)' })
        moveX = gsap.quickTo(el, 'x', { duration: calm.matches ? 0 : .12 }); moveY = gsap.quickTo(el, 'y', { duration: calm.matches ? 0 : .12 })
      }
      moveX(e.clientX); moveY(e.clientY); hover = cell(e); el.style.opacity = hover ? 0 : 1
    })
    b.addEventListener('lostpointercapture', (e) => {
      if (dragged) { if (hover) put(hover.c, hover.r); el.remove(); pick(null) }
      from = null; el = null
    })
    b.addEventListener('pointercancel', () => { hover = null })
    b.addEventListener('click', () => { if (dragged) { dragged = false; return } take(); pick(b.getAttribute('aria-pressed') === 'true' ? null : b.dataset.piece); if (!calm.matches) gsap.fromTo($('i', b), { scale: .7, rotate: -10 }, { scale: 1, rotate: 0, duration: .55, ease: 'elastic.out(1.1,.4)' }) })
    b.addEventListener('pointerenter', () => { if (!calm.matches && !touch.matches) gsap.fromTo($('i', b), { y: 0 }, { y: -7, duration: .16, yoyo: true, repeat: 1, ease: 'power2.out', overwrite: true }) })
  }
  let drawing = false
  canvas.addEventListener('pointerdown', (e) => {
    canvas.focus({ preventScroll: true }); take()
    if (!tool) return
    e.preventDefault(); canvas.setPointerCapture(e.pointerId); drawing = true; hover = cell(e); if (hover) put(hover.c, hover.r)
  })
  canvas.addEventListener('pointermove', (e) => {
    if (!tool) return
    const next = cell(e); const moved = next && (!hover || next.c !== hover.c || next.r !== hover.r); hover = next
    if (drawing && moved && tool.drag) put(next.c, next.r)
  })
  for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, () => { drawing = false; if (touch.matches) hover = null })
  canvas.addEventListener('pointerleave', () => { if (!drawing) hover = null })

  // ---- Playing
  const PLAY = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'])
  canvas.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') return pick(null)
    if (e.key === 'Enter' && tool && game) { e.preventDefault(); const m = thing('m'); if (m) put(Math.round(m.x / T) + 2, Math.min(8, Math.floor((m.y + 14) / T))); return }
    if (!PLAY.has(e.code) || e.metaKey || e.ctrlKey || e.altKey) return
    e.preventDefault(); take(); press(e.code, true)
  })
  addEventListener('keyup', (e) => { if (PLAY.has(e.code)) press(e.code, false) })
  canvas.addEventListener('blur', () => keys.dispatchEvent(new Event('blur')))
  // Nobody has clicked the game yet, but an arrow key while looking at it clearly means "play".
  addEventListener('keydown', (e) => {
    if (!on || !PLAY.has(e.code) || (e.target instanceof Element && e.target.closest('input, textarea, canvas, iframe, a, button')) || e.metaKey || e.ctrlKey || e.altKey) return
    const s = stage.getBoundingClientRect(); if (s.top > innerHeight * .6 || s.bottom < innerHeight * .4) return
    e.preventDefault(); canvas.focus({ preventScroll: true }); take(); press(e.code, true)
  })
  const buttons = $('.steer'); buttons.hidden = !touch.matches
  for (const b of $$('button', buttons)) {
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); take(); press(b.dataset.key, true) })
    b.addEventListener('lostpointercapture', () => press(b.dataset.key, false))
    b.addEventListener('contextmenu', (e) => e.preventDefault())
  }

  // Until someone takes over, the m plays the level once by itself.
  let auto = !calm.matches, stuck = 0, lastX = 0, going = false
  const steer = (code, down) => { if (held[code] !== down) { held[code] = down; press(code, down) } }
  function take() { if (!auto) return; auto = false; steer('ArrowRight', false); steer('Space', false); gsap.to(chip, { autoAlpha: 0, y: 12, duration: .25 }) }
  chip.hidden = calm.matches
  if (touch.matches) chip.lastChild.textContent = 'Use the buttons to play'
  setInterval(() => {
    if (!auto || !on || !game || build.t < 1 || document.hidden) return
    const m = thing('m'); if (!m) return
    if (value('won') === 1) { auto = false; steer('ArrowRight', false); steer('Space', false); chip.lastChild.textContent = touch.matches ? 'Your turn' : 'Your turn. Press an arrow key'; return }
    if (!going) { going = true; lastX = m.x }
    steer('ArrowRight', true)
    stuck = Math.abs(m.x - lastX) < 1 ? stuck + 1 : 0; lastX = m.x
    const w = game.simulation.world, ahead = (n, a, b) => list(n).some((id) => w.x[id] - m.x > a && w.x[id] - m.x < b && w.y[id] < m.y + 20 && w.y[id] > m.y - 95)
    const jump = m.ground && (stuck > 1 || ahead('ghost', 20, 95) || (ahead('coin', 25, 75) && !ahead('coin', -10, 25)))
    steer('Space', jump)
  }, 50)

  // ---- Buttons that change rules
  const changes = $$('[data-change]')
  const lightChanges = () => { for (const b of changes) if (CHANGES[b.dataset.change]) b.setAttribute('aria-pressed', String(CHANGES[b.dataset.change].on(area.value))) }
  const lookAt = (text) => { const n = area.value.split('\n').findIndex((l) => l.includes(text)); if (n < 0) return; const to = Math.max(0, (n - 4) * lh); if (calm.matches) { area.scrollTop = to; return } gsap.to(area, { scrollTop: to, duration: .6, ease: 'power2.inOut' }); setTimeout(() => { const el = document.createElement('span'); el.className = 'glow'; Object.assign(el.style, { top: `${n * lh}px`, height: `${lh}px` }); sheet.prepend(el); gsap.to(el, { opacity: 0, duration: 1.4, delay: .3, onComplete: () => el.remove() }) }, 420) }
  for (const b of changes) b.addEventListener('click', () => {
    const c = CHANGES[b.dataset.change]; take()
    if (!c) { pick(null); area.value = FILE; area.scrollTop = 0; badLine = 0; color(); lightChanges(); if (!calm.matches) gsap.fromTo(build, { t: 0 }, { t: 1, duration: 1.3, ease: 'none' }); return void tryRun() }
    const adding = !c.on(area.value); area.value = adding ? c.add(area.value) : c.undo(area.value)
    edited({ keep: true }); if (adding) lookAt(c.show)
    if (!calm.matches) gsap.fromTo($('svg', b), { scale: .6, rotate: -25 }, { scale: 1, rotate: 0, duration: .6, ease: 'elastic.out(1.1,.4)' })
  })

  back.addEventListener('click', () => { area.value = worked; edited({ keep: true }); area.focus({ preventScroll: true }) })
  area.addEventListener('input', () => edited({ keep: true }))
  area.addEventListener('scroll', () => { sheet.scrollTop = area.scrollTop; sheet.scrollLeft = area.scrollLeft })
  area.value = FILE; $('.coins i').innerHTML = svg('coin.svg')
  document.fonts.load('500 14px "Geist Mono"').then(() => { measure(); lastRows = rows() })
  color(); say(line, how()); addEventListener('resize', measure)
  gsap.ticker.add((t) => { clock = calm.matches ? 0 : t })

  new IntersectionObserver(([e]) => {
    on = e.isIntersecting
    if (on) game ? game.loop.start() : void tryRun(); else { keys.dispatchEvent(new Event('blur')); held.ArrowRight = held.Space = false; game?.loop.stop() }
  }, { rootMargin: '80px' }).observe(stage)
  // The level builds itself the first time it is properly in view.
  new IntersectionObserver(([e], io) => {
    if (!e.isIntersecting) return
    io.disconnect(); if (calm.matches) return
    const go = () => game ? gsap.to(build, { t: 1, duration: 1.7, ease: 'none', onComplete: () => { const m = thing('m'), w = game.simulation.world; if (m) { w.y[m.id] = w.prevY[m.id] = -40; w.vy[m.id] = 0 } } }) : setTimeout(go, 60)
    go()
  }, { threshold: .45 }).observe(stage)
}
