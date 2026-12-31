// The tutorial: a small broken game standing on the page, and the missing words in the ground
// under it. Draw a hero, then fix one level after another with it. The last level is your own.

import { compile } from '@minijs/lang'
import { parseSprite, spriteCanvas, start, stringifyAsset } from '@minijs/runtime'
import { MemoryFs } from '../files/memory-fs.js'
import { ProjectAssetLoader } from '../files/project-assets.js'
import { LEVELS, OWN_PIECES, OWN_ROWS, levelFiles, ownGame } from '../learn/levels.js'
import { STOPS, TITLES, finish, finished, nextStop, savedHero } from '../learn/progress.js'
import { createProject } from '../projects/registry.js'
import { go } from '../router.js'
import { loadSetting, saveSetting } from '../storage.js'
import { createPixelCanvas } from '../tools/pixel-canvas.js'
import { isEmpty, makeIdle, makeJump, makeRun } from '../tools/sprite-frames.js'
import { createSpriteStage } from '../tools/sprite-stage.js'
import { STARTERS, blankSprite, starterSprite } from '../tools/starter-sprites.js'
import { createHistory, h, icon, wireUndoKeys } from '../tools/ui.js'
import { askText } from '../ui/dialog.js'
import { createM } from '../ui/m.js'
import { toast } from '../ui/toast.js'

/** @import { Game } from '@minijs/runtime' */
/** @import { Sprite } from '@minijs/runtime/src/sprite.js' */
/** @import { Level, Piece } from '../learn/levels.js' */

const view = /** @type {HTMLElement} */ (document.getElementById('view-learn'))

/** @type {Array<() => void>} */
let cleanup = []
/** Guards against a slow start finishing after somebody left. */
let visit = 0

const coarse = () => window.matchMedia('(pointer: coarse)').matches

/** @param {string | null} wanted */
export function mountLearn(wanted) {
  unmountLearn()
  const id = wanted && STOPS.includes(wanted) ? wanted : nextStop()
  const at = STOPS.indexOf(id)
  saveSetting('learn:at', id)
  view.hidden = false
  document.title = `${TITLES[at]} | minijs`

  const done = finished()
  const stops = h('ol', { class: 'learn-stops' }, ...STOPS.map((stop, i) => {
    const link = h('a', { href: `#/learn/${stop}`, class: 'learn-stop', title: TITLES[i], 'aria-label': `${i + 1}. ${TITLES[i]}${done.has(stop) ? ', done' : ''}` }, h('span', { text: String(i + 1) }))
    if (stop === id) link.setAttribute('aria-current', 'step')
    if (done.has(stop)) link.classList.add('is-done')
    return h('li', {}, link)
  }))
  const sky = h('div', { class: 'learn-sky' })
  const mHost = h('div', { class: 'learn-m', 'aria-hidden': 'true' })
  const heading = h('h1', { text: TITLES[at] })
  const saying = h('p', { class: 'learn-say', role: 'status' })
  const controls = h('div', { class: 'learn-controls' })
  const mainButton = /** @type {HTMLButtonElement} */ (h('button', { class: 'learn-press', type: 'button' }))
  const quiet = h('div', { class: 'learn-quiet' })
  view.replaceChildren(
    h('header', { class: 'learn-bar' }, h('a', { class: 'learn-back', href: '#/', 'aria-label': 'Back to your games' }, icon('arrow-left')), h('nav', { 'aria-label': 'Levels' }, stops)),
    h('main', { tabindex: -1 }, sky, h('div', { class: 'learn-ground' },
      h('div', { class: 'learn-talk' }, mHost, h('div', {}, heading, saying)),
      controls,
      h('div', { class: 'learn-next' }, mainButton, quiet))),
  )
  const m = createM(mHost)
  cleanup.push(m.destroy)

  const page = {
    id,
    sky,
    controls,
    quiet,
    m,
    mainButton,
    /** @param {string} text @param {string} [more] */
    say(text, more) {
      if (saying.dataset.text === `${text}${more ?? ''}`) return
      saying.dataset.text = `${text}${more ?? ''}`
      saying.replaceChildren(text, ...(more ? [h('span', { text: more })] : []))
    },
    /** @param {string} label @param {() => void} press */
    button(label, press) {
      mainButton.replaceChildren(label)
      mainButton.onclick = press
    },
    done() {
      finish(id)
      stops.children[at].firstElementChild?.classList.add('is-done')
    },
    next() {
      go({ view: 'learn', level: STOPS[Math.min(at + 1, STOPS.length - 1)] })
    },
  }
  visit++
  if (id === 'hero') drawHero(page)
  else if (id === 'own') void ownLevel(page, visit)
  else void fixLevel(page, LEVELS[at - 1], visit)
}

/** @typedef {any} Page */

// ---------------------------------------------------------------- level one: draw your hero

/** Colors that go well together, by their place in the starter palette. */
const COLORS = [1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 13, 14, 15, 16]

/** @param {Page} page */
function drawHero(page) {
  let sprite = savedHero()
  let color = 3
  /** @type {'pencil' | 'eraser' | 'bucket'} */
  let tool = 'pencil'
  const canvas = /** @type {HTMLCanvasElement} */ (h('canvas', { class: 'learn-paint', 'aria-label': 'Drawing. 16 by 16 squares.' }))
  const paper = h('div', { class: 'learn-paper' }, canvas)
  const stage = createSpriteStage(() => sprite, () => 0)
  page.sky.classList.add('is-drawing')
  page.sky.append(paper, stage.element)

  /** One drawing makes the whole hero: standing, running and jumping. @param {string} frame */
  const fromFrame = (frame) => {
    const { width: w, height: hh } = sprite
    sprite = { ...sprite, animations: [
      { name: 'idle', fps: 3, frames: makeIdle(frame, w, hh) },
      { name: 'run', fps: 10, frames: makeRun(frame, w, hh) },
      { name: 'jump', fps: 8, frames: [makeJump(frame, w, hh)[0]] },
    ] }
  }
  const keep = () => {
    saveSetting('learn:hero', stringifyAsset(sprite))
    page.mainButton.disabled = isEmpty(sprite.animations[0].frames[0])
    stage.draw()
  }
  const show = () => painter.setFrame(sprite.animations[0].frames[0], sprite.width, sprite.height)
  const painter = createPixelCanvas(canvas, {
    width: sprite.width,
    height: sprite.height,
    palette: () => sprite.palette,
    onPickColor: () => {},
    onLive: () => {},
    onCommit: (frame) => {
      fromFrame(frame)
      keep()
      history.push(stringifyAsset(sprite))
    },
  })
  const history = createHistory(stringifyAsset(sprite), (state) => {
    sprite = parseSprite(state) ?? sprite
    show()
    keep()
  }, () => {
    undo.disabled = !history.canUndo
  })

  const swatches = h('div', { class: 'learn-colors', role: 'radiogroup', 'aria-label': 'Color' })
  const toolbox = h('div', { class: 'learn-tools', role: 'group', 'aria-label': 'Tools' })
  /** @param {string} name @param {string} label @param {'pencil' | 'eraser' | 'bucket'} kind */
  const toolButton = (name, label, kind) => {
    const b = h('button', { type: 'button', class: 'learn-tool', 'aria-label': label, title: label }, icon(name))
    b.dataset.tool = kind
    b.addEventListener('click', () => pick(kind))
    return b
  }
  const undo = /** @type {HTMLButtonElement} */ (h('button', { type: 'button', class: 'learn-tool', 'aria-label': 'Undo', title: 'Undo' }, icon('arrow-u-up-left')))
  undo.disabled = true
  undo.addEventListener('click', () => history.undo())
  /** @param {typeof tool} next */
  const pick = (next) => {
    tool = next
    painter.setTool(next)
    painter.setColor(color)
    for (const b of toolbox.querySelectorAll('[data-tool]')) b.setAttribute('aria-pressed', String(/** @type {HTMLElement} */ (b).dataset.tool === tool))
    for (const b of swatches.children) b.setAttribute('aria-checked', String(tool !== 'eraser' && Number(/** @type {HTMLElement} */ (b).dataset.color) === color))
  }
  for (const index of COLORS) {
    const b = h('button', { type: 'button', role: 'radio', class: 'learn-color', 'aria-label': `Color ${index}` })
    b.dataset.color = String(index)
    b.style.setProperty('--c', sprite.palette[index - 1])
    b.addEventListener('click', () => {
      color = index
      pick(tool === 'eraser' ? 'pencil' : tool)
    })
    swatches.append(b)
  }
  swatches.addEventListener('keydown', (/** @type {KeyboardEvent} */ e) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    e.preventDefault()
    const all = /** @type {HTMLElement[]} */ ([...swatches.children])
    const next = all[(all.indexOf(/** @type {HTMLElement} */ (document.activeElement)) + step + all.length) % all.length]
    next.focus()
    next.click()
  })
  toolbox.append(toolButton('pencil-simple', 'Draw', 'pencil'), toolButton('paint-bucket', 'Fill', 'bucket'), toolButton('eraser', 'Erase', 'eraser'), undo)

  const people = h('div', { class: 'learn-people', role: 'group', 'aria-label': 'Start from' })
  /** @param {string} title @param {() => Sprite} make */
  const person = (title, make) => {
    const b = h('button', { type: 'button', class: 'learn-person', 'aria-label': `Start from ${title}`, title })
    const picture = stagePicture(make())
    b.append(picture ?? h('span', { class: 'learn-blank', text: 'Empty' }))
    b.addEventListener('click', () => {
      sprite = make()
      show()
      keep()
      history.push(stringifyAsset(sprite))
    })
    return b
  }
  for (const s of STARTERS.filter((s) => s.kind === 'character')) people.append(person(s.title.toLowerCase(), () => starterSprite(s.id)))
  people.append(person('an empty page', () => blankSprite(16, 16)))

  page.controls.append(h('div', { class: 'learn-kit' }, toolbox, swatches), people)
  page.say('Draw on this one or start over. It’s who you play as from here on.', coarse() ? '' : ' Arrow keys make it run and jump.')
  page.button('Take it for a walk', () => {
    page.done()
    page.next()
  })
  const root = /** @type {HTMLElement} */ (view.querySelector('main'))
  cleanup.push(() => stage.destroy(), () => painter.destroy())
  wireUndoKeys(root, history)
  show()
  pick('pencil')
  keep()
}

/** How a character looks standing still. @param {Sprite} sprite */
function stagePicture(sprite) {
  const frame = sprite.animations[0].frames[0]
  return isEmpty(frame) ? null : spriteCanvas(sprite, frame)
}

// ---------------------------------------------------------------- the game on the page

const SKY = '#87ceeb'
const BLOCKS = /** @type {Record<string, string>} */ ({ g: '#6fd463', d: '#8a5a34', '.': SKY, h: SKY, F: SKY })

/** The columns of the level go on to both edges of the page, so the game has no edge. @param {string} source @param {HTMLElement} sky */
function paintSides(source, sky) {
  const rows = [...source.matchAll(/^ {2}"(.{20})"$/gm)].map((r) => r[1])
  const column = (/** @type {number} */ x) => rows.map((row, y) => `${BLOCKS[row[x]] ?? SKY} calc(var(--px) * ${y * 16}) calc(var(--px) * ${(y + 1) * 16})`).join(', ')
  sky.style.setProperty('--left', `linear-gradient(${column(0)})`)
  sky.style.setProperty('--right', `linear-gradient(${column(19)})`)
  sky.classList.toggle('is-dark', source.includes('darkness'))
}

/**
 * A game that stands in the sky and can be swapped while it runs.
 * @param {Page} page
 * @param {string} source
 * @param {number} mine
 * @param {() => void} onWin
 */
async function standGame(page, source, mine, onWin) {
  const files = new MemoryFs('Learn', { ...levelFiles(), 'hero.sprite': stringifyAsset(savedHero()) })
  const canvas = /** @type {HTMLCanvasElement} */ (h('canvas', { tabindex: 0, 'aria-label': 'Game. Arrow keys move and jump.' }))
  const box = h('div', { class: 'learn-game' }, canvas)
  page.sky.append(box)
  const size = new ResizeObserver(() => {
    if (canvas.offsetWidth) page.sky.style.setProperty('--px', `${canvas.getBoundingClientRect().width / 320}px`)
  })
  size.observe(canvas)
  cleanup.push(() => size.disconnect())
  paintSides(source, page.sky)
  const { program } = compile(source)
  if (!program) throw new Error('This level is broken in a way it should not be.')
  /** @type {Game} */
  const game = await start(program, canvas, { assets: new ProjectAssetLoader(files, 'game.mini'), keyTarget: canvas, touchButtons: 'never', saveKey: 'learn' })
  if (mine !== visit) {
    game.destroy()
    return null
  }
  let won = false
  const timer = window.setInterval(() => {
    const now = game.simulation.vars[game.simulation.catalog.varNames.indexOf('won')] === 1
    if (now && !won) onWin()
    won = now
  }, 60)
  cleanup.push(() => {
    clearInterval(timer)
    game.destroy()
  })
  if (coarse()) page.controls.before(thumbs(game))
  let latest = 0
  return {
    game,
    canvas,
    box,
    focus: () => canvas.focus({ preventScroll: true }),
    /** @param {string} next @returns {Promise<import('@minijs/lang').CompileError[]>} what is wrong, or nothing when it runs */
    async run(next) {
      const { program: changed, errors } = compile(next)
      if (!changed) return errors
      const turn = ++latest
      paintSides(next, page.sky)
      await game.reload(changed)
      if (turn === latest) won = false
      return []
    },
  }
}

/** Buttons for thumbs, under the game so they never cover it. @param {Game} game */
function thumbs(game) {
  /** @param {string} name @param {string} label @param {'left' | 'right' | 'up'} key */
  const pad = (name, label, key) => {
    const b = h('button', { type: 'button', class: 'learn-thumb', 'aria-label': label }, icon(name))
    const down = (/** @type {PointerEvent} */ e) => {
      e.preventDefault()
      b.setPointerCapture(e.pointerId)
      game.input.keyDown(key)
    }
    const up = () => game.input.keyUp(key)
    b.addEventListener('pointerdown', down)
    b.addEventListener('pointerup', up)
    b.addEventListener('pointercancel', up)
    b.addEventListener('contextmenu', (/** @type {Event} */ e) => e.preventDefault())
    return b
  }
  return h('div', { class: 'learn-thumbs' }, pad('arrow-left', 'Left', 'left'), pad('arrow-right', 'Right', 'right'), pad('arrow-up', 'Jump', 'up'))
}

// ---------------------------------------------------------------- broken levels

/** @param {Page} page @param {Level} level @param {number} mine */
async function fixLevel(page, level, mine) {
  const key = `learn:gap:${level.id}`
  let gap = loadSetting(key) ?? level.start
  const lines = () => gap.split('\n').map((l) => l.trim()).filter(Boolean)
  const box = /** @type {HTMLTextAreaElement} */ (h('textarea', {
    class: 'learn-gap', rows: 1, spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off', 'aria-label': 'The missing part of this rule',
  }))
  const trouble = h('p', { class: 'learn-trouble', role: 'status' })
  const code = h('div', { class: `learn-code${level.single ? ' is-single' : ''}` }, h('pre', { text: level.before }), box)
  const pieces = h('div', { class: 'learn-pieces', role: 'group', 'aria-label': 'Lines you can use' })
  page.controls.append(code, trouble, pieces)

  const size = () => {
    box.rows = Math.max(1, box.value.split('\n').length)
    if (level.single) box.style.width = `${Math.max(3, box.value.length + 1)}ch`
  }
  const only = level.single || level.one
  const mark = () => {
    for (const b of pieces.children) b.setAttribute('aria-pressed', String(lines().includes(b.textContent ?? '')))
  }
  for (const piece of level.pieces) {
    const b = h('button', { type: 'button', class: 'learn-piece', text: piece.code })
    b.addEventListener('click', () => {
      const has = lines().includes(piece.code)
      const next = only ? [piece.code] : has ? lines().filter((l) => l !== piece.code) : [...lines(), piece.code]
      box.value = next.join('\n')
      void changed().then(() => stage?.focus())
    })
    pieces.append(b)
  }

  const untouched = () => gap.trim() === level.start.trim()
  const ready = () => {
    page.button(untouched() ? 'Show me' : 'Play', () => {
      if (untouched()) {
        box.value = level.answer
        void changed()
      }
      stage?.focus()
      if (view.getBoundingClientRect().width < 800) page.sky.scrollIntoView({ block: 'start' })
    })
    page.mainButton.classList.toggle('is-quiet', untouched())
  }
  const win = () => {
    if (level.early && untouched()) {
      page.say(level.early)
      return
    }
    page.done()
    page.m.set(false)
    page.say(level.won)
    page.mainButton.classList.remove('is-quiet')
    page.button('Next level', page.next)
    if (document.activeElement !== box) page.mainButton.focus({ preventScroll: true })
  }

  const stage = await standGame(page, level.source(gap), mine, win).catch(async () => {
    // Something kept from last time no longer works: start this level fresh.
    page.sky.replaceChildren()
    gap = level.start
    return standGame(page, level.source(gap), mine, win)
  })
  if (!stage) return

  /** Reads the box, and runs it when it makes sense. */
  async function changed() {
    size()
    gap = box.value
    mark()
    const errors = await /** @type {NonNullable<typeof stage>} */ (stage).run(level.source(gap))
    if (errors.length) {
      trouble.replaceChildren(errors[0].message, ...(errors[0].hint ? [h('span', { text: ` ${errors[0].hint}` })] : []))
      page.m.set(true)
      return
    }
    trouble.replaceChildren()
    page.m.set(false)
    saveSetting(key, gap)
    page.say(level.say)
    ready()
  }
  let timer = 0
  box.addEventListener('input', () => {
    size()
    clearTimeout(timer)
    timer = window.setTimeout(() => void changed(), 450)
  })
  box.addEventListener('keydown', (e) => {
    if (e.isComposing) return
    if (e.key === 'Escape' || (e.key === 'Enter' && (level.single || e.metaKey || e.ctrlKey))) {
      e.preventDefault()
      clearTimeout(timer)
      void changed().then(() => stage.focus())
    }
  })
  cleanup.push(() => clearTimeout(timer))

  box.value = gap
  size()
  mark()
  page.say(level.say)
  ready()
  stage.focus()
}

// ---------------------------------------------------------------- your own level

/** @param {Page} page @param {number} mine */
async function ownLevel(page, mine) {
  /** @type {string[]} */
  let rows = OWN_ROWS
  try {
    const kept = JSON.parse(loadSetting('learn:rows') ?? 'null')
    if (Array.isArray(kept) && kept.length === 11 && kept.every((r) => typeof r === 'string' && /^[gdcbshF.]{20}$/.test(r)) && kept.join('').includes('h')) rows = kept
  } catch {
    // Not a level: use the one we have.
  }
  const stage = await standGame(page, ownGame(rows), mine, () => {
    page.done()
    page.say('You won a game you made.', ' Keep it, and the whole of Studio is yours.')
  })
  if (!stage) return
  let piece = 'g'
  let painting = false
  const over = /** @type {HTMLCanvasElement} */ (h('canvas', { class: 'learn-over', width: 320, height: 176, 'aria-hidden': 'true' }))
  stage.box.append(over)
  const ink = /** @type {CanvasRenderingContext2D} */ (over.getContext('2d'))
  const fit = new ResizeObserver(() => {
    const at = stage.canvas
    Object.assign(over.style, { left: `${at.offsetLeft}px`, top: `${at.offsetTop}px`, width: `${at.offsetWidth}px`, height: `${at.offsetHeight}px` })
  })
  fit.observe(stage.canvas)
  cleanup.push(() => fit.disconnect())

  const files = /** @type {Record<string, string>} */ ({ ...levelFiles(), 'hero.sprite': stringifyAsset(savedHero()) })
  const pictureOf = /** @type {Record<string, string>} */ ({ h: 'hero.sprite', c: 'coin.sprite', b: 'bat.sprite', F: 'flag.sprite' })
  /** @type {Record<string, HTMLCanvasElement | null>} */
  const pictures = {}
  for (const [letter, file] of Object.entries(pictureOf)) {
    const s = parseSprite(files[file])
    pictures[letter] = s && stagePicture(s)
  }
  /** @param {CanvasRenderingContext2D} c @param {string} letter @param {number} x @param {number} y */
  const drawPiece = (c, letter, x, y) => {
    const picture = pictures[letter]
    if (picture) c.drawImage(picture, x, y, 16, 16)
    else if (letter === 's') {
      c.fillStyle = '#ff6347'
      c.fillRect(x + 3, y + 8, 10, 8)
    } else if (letter !== '.') {
      c.fillStyle = BLOCKS[letter]
      c.fillRect(x, y, 16, 16)
    }
  }
  /** @type {Array<[number, number, string]>} */
  let fresh = []
  let hover = /** @type {[number, number] | null} */ (null)
  const redraw = () => {
    ink.clearRect(0, 0, 320, 176)
    for (const [x, y, letter] of fresh) {
      ink.fillStyle = SKY
      ink.fillRect(x * 16, y * 16, 16, 16)
      drawPiece(ink, letter, x * 16, y * 16)
    }
    if (hover) {
      ink.strokeStyle = '#17130a'
      ink.lineWidth = 1
      ink.strokeRect(hover[0] * 16 + 0.5, hover[1] * 16 + 0.5, 15, 15)
    }
  }
  /** @param {PointerEvent} e @returns {[number, number]} */
  const cell = (e) => {
    const r = over.getBoundingClientRect()
    return [Math.max(0, Math.min(19, Math.floor(((e.clientX - r.left) / r.width) * 20))), Math.max(0, Math.min(10, Math.floor(((e.clientY - r.top) / r.height) * 11)))]
  }
  /** @param {number} x @param {number} y @param {string} letter */
  const put = (x, y, letter) => {
    if (rows[y][x] === letter) return
    // Somebody has to be in the game.
    if (rows[y][x] === 'h') return
    if (letter === 'h' || letter === 'F') {
      rows.forEach((row, ry) => {
        const rx = row.indexOf(letter)
        if (rx < 0) return
        rows = rows.map((r, i) => (i === ry ? `${r.slice(0, rx)}.${r.slice(rx + 1)}` : r))
        fresh.push([rx, ry, '.'])
      })
    }
    rows = rows.map((r, i) => (i === y ? r.slice(0, x) + letter + r.slice(x + 1) : r))
    fresh.push([x, y, letter])
  }
  const settle = async () => {
    saveSetting('learn:rows', JSON.stringify(rows))
    await stage.run(ownGame(rows))
    fresh = []
    redraw()
  }
  over.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return
    e.preventDefault()
    over.setPointerCapture(e.pointerId)
    painting = true
    hover = cell(e)
    put(...hover, piece)
    redraw()
  })
  over.addEventListener('pointermove', (e) => {
    hover = cell(e)
    if (painting) put(...hover, piece)
    redraw()
  })
  over.addEventListener('pointerleave', () => {
    hover = null
    redraw()
  })
  const lift = () => {
    if (!painting) return
    painting = false
    stage.focus()
    void settle()
  }
  over.addEventListener('pointerup', lift)
  over.addEventListener('pointercancel', lift)

  const tray = h('div', { class: 'learn-tray', role: 'radiogroup', 'aria-label': 'What to build with' })
  for (const { letter, title } of OWN_PIECES) {
    const c = /** @type {HTMLCanvasElement} */ (h('canvas', { width: 16, height: 16, 'aria-hidden': 'true' }))
    drawPiece(/** @type {CanvasRenderingContext2D} */ (c.getContext('2d')), letter, 0, 0)
    const b = h('button', { type: 'button', role: 'radio', class: 'learn-block', 'aria-checked': String(letter === piece) }, letter === '.' ? icon('eraser') : c, h('span', { text: title }))
    b.addEventListener('click', () => {
      piece = letter
      for (const other of tray.children) other.setAttribute('aria-checked', String(other === b))
    })
    tray.append(b)
  }
  page.controls.append(tray)
  async function keepIt() {
    const name = await askText({ title: 'Name your game', label: 'Name', value: 'My first game', action: 'Keep it' })
    if (!name) return
    try {
      const project = await createProject(name, { 'game.mini': ownGame(rows), ...files })
      page.done()
      go({ view: 'project', project: project.id, file: 'game.mini' })
    } catch {
      toast('This browser isn’t keeping files, so I couldn’t save your game. A private window can cause that.', { tone: 'error', seconds: 8 })
    }
  }
  page.say('Build right in the sky while you play.', ' Drag to paint. Make it hard enough that a friend swears at it.')
  page.button('Keep this game', () => void keepIt())
  stage.focus()
}

export function unmountLearn() {
  visit++
  for (const fn of cleanup) fn()
  cleanup = []
  view.replaceChildren()
  view.hidden = true
}
