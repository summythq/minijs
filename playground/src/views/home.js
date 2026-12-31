// The projects page. Your games are screens standing in the grass, with the hero you drew
// walking past them. Below the ground: the tutorial, games to take apart and small examples.
// Every screen shows a live frame of the real game, and plays while the pointer is over it.

import { canOpenFolders, forgetFolder, pickFolder } from '../files/folders.js'
import { IdbFs, deleteBrowserProject, renameBrowserProject } from '../files/idb-fs.js'
import { MemoryFs } from '../files/memory-fs.js'
import { fileKind } from '../files/paths.js'
import { LEVELS, levelFiles } from '../learn/levels.js'
import { learnHero, learnProgress, savedHero } from '../learn/progress.js'
import { EXAMPLES } from '../projects/examples.js'
import { createProject, firstFile, listProjects, timeAgo } from '../projects/registry.js'
import { IS_DESKTOP } from '../desktop/env.js'
import { APP_VERSION, checkForUpdates, onUpdateState } from '../pwa.js'
import { go } from '../router.js'
import { importZip, openPasteDialog } from '../share/dialogs.js'
import { saveFile } from '../share/save-file.js'
import { writeZip } from '../share/zip.js'
import { downloadName } from '../share/export-html.js'
import { starterFiles } from '../templates.js'
import { askText, confirmAction } from '../ui/dialog.js'
import { openHelp } from '../ui/help.js'
import { createPreview } from '../ui/thumbnail.js'
import { toast } from '../ui/toast.js'
import { appearanceControl } from '../ui/appearance.js'
import { createM } from '../ui/m.js'
import { createSpriteStage } from '../tools/sprite-stage.js'

/** @import { ProjectFs } from '../files/project.js' */

const view = /** @type {HTMLElement} */ (document.getElementById('view-home'))

/** @type {Array<() => void>} */
let cleanup = []
let generation = 0

/** One-line descriptions for the small examples. */
const BASICS = /** @type {Record<string, string>} */ ({
  'platformer.mini': 'Run, jump and collect coins',
  'coin-dash.mini': 'Top-down chase with lives',
  'dodge.mini': 'Falling rocks and a score',
  'clicker.mini': 'Click things, buy helpers',
  'hero.mini': 'Pictures and a walk cycle',
  'controls.mini': 'Every kind of input at once',
  'firefly.mini': 'Rooms, light, and bats that find you',
})

/**
 * @param {string} tag
 * @param {string} [className]
 * @param {string} [text]
 */
function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

/** @param {string} name */
function icon(name) {
  const i = el('i', `ph ${name}`)
  i.setAttribute('aria-hidden', 'true')
  return i
}

/**
 * @param {string} iconName
 * @param {string} label
 * @param {string} [className]
 */
function button(iconName, label, className = 'btn') {
  const b = /** @type {HTMLButtonElement} */ (el('button', className))
  b.type = 'button'
  b.append(icon(iconName), label)
  return b
}

/** @param {unknown} error */
const message = (error) => (error instanceof Error ? error.message : String(error))

/** Start live previews when a card scrolls into view; play while hovered. */
const previews = new IntersectionObserver(
  (items) => {
    for (const item of items) {
      if (!item.isIntersecting) continue
      previews.unobserve(item.target)
      const start = /** @type {any} */ (item.target).startPreview
      if (typeof start === 'function') void start()
    }
  },
  { rootMargin: '200px' },
)

/**
 * A preview box that renders the game and plays it on hover or focus.
 * @param {ProjectFs} fs
 * @param {string | null} path
 * @param {string} className
 */
function previewBox(fs, path, className) {
  const box = el('div', className)
  box.classList.add('is-loading')
  const currentGeneration = generation
  const canvas = /** @type {HTMLCanvasElement} */ (el('canvas'))
  canvas.setAttribute('aria-hidden', 'true')
  box.append(canvas)
  if (!path) {
    box.classList.remove('is-loading')
    box.classList.add('is-blank')
    box.append(icon('ph-game-controller'))
    return box
  }
  const lazyBox = /** @type {any} */ (box)
  lazyBox.startPreview = async () => {
    try {
      const preview = await createPreview(canvas, fs, path)
      box.classList.remove('is-loading')
      if (currentGeneration !== generation) {
        preview?.destroy()
        return
      }
      if (!preview) {
        box.classList.add('is-blank')
        box.append(icon('ph-warning-circle'))
        return
      }
      const card = box.closest('.card') ?? box
      card.addEventListener('pointerenter', preview.play)
      card.addEventListener('pointerleave', preview.pause)
      card.addEventListener('focusin', preview.play)
      card.addEventListener('focusout', preview.pause)
      cleanup.push(preview.destroy)
    } catch {
      box.classList.remove('is-loading')
      box.classList.add('is-blank')
      box.append(icon('ph-warning-circle'))
    }
  }
  previews.observe(box)
  return box
}

/** @param {string} name */
export function noAccess(name) {
  return IS_DESKTOP
    ? `I can't find the folder "${name}". It may have been moved or deleted.`
    : `The browser did not allow access to "${name}".`
}

export async function newGame() {
  const name = await askText({ title: 'New game', label: 'Name', value: 'My game', action: 'Create' })
  if (!name) return
  try {
    const project = await createProject(name, starterFiles())
    go({ view: 'project', project: project.id, file: 'game.mini' })
  } catch (error) {
    toast(`I couldn't make the game: ${message(error)}`, { tone: 'error' })
  }
}

/** Pick a folder on this computer and open it, offering a starter game if it has none. */
export async function openFolder() {
  try {
    const folder = await pickFolder()
    if (!folder) return
    const list = await folder.list()
    if (!list.some((e) => fileKind(e.path) === 'mini')) {
      const ok = await confirmAction({
        title: 'Add a starter game?',
        message: `"${folder.name}" has no game files yet. Add a starter game.mini so there is something to play?`,
        action: 'Add it',
      })
      if (ok) for (const [file, text] of Object.entries(starterFiles())) await folder.writeText(file, text)
    }
    go({ view: 'project', project: folder.id, file: null })
  } catch (error) {
    toast(message(error), { tone: 'error' })
  }
}

/**
 * A small menu that opens under a button.
 * @param {HTMLButtonElement} trigger
 * @param {Array<[string, string, () => void | Promise<void>, boolean?]>} items icon, label, action, danger
 */
function attachMenu(trigger, items) {
  trigger.setAttribute('aria-haspopup', 'menu')
  trigger.setAttribute('aria-expanded', 'false')
  trigger.addEventListener('click', (e) => {
    e.stopPropagation()
    document.querySelector('.menu')?.remove()
    const menu = el('div', 'menu')
    menu.setAttribute('role', 'menu')
    for (const [iconName, label, fn, danger] of items) {
      const item = button(iconName, label, danger ? 'menu-item menu-danger' : 'menu-item')
      item.setAttribute('role', 'menuitem')
      item.addEventListener('click', () => {
        close()
        Promise.resolve(fn()).catch((error) => toast(message(error), { tone: 'error' }))
      })
      menu.append(item)
    }
    const rect = trigger.getBoundingClientRect()
    menu.style.top = `${rect.bottom + window.scrollY + 6}px`
    menu.style.left = `${Math.max(12, rect.right + window.scrollX - 200)}px`
    document.body.append(menu)
    trigger.setAttribute('aria-expanded', 'true')
    const firstItem = /** @type {HTMLElement | null} */ (menu.firstElementChild)
    firstItem?.focus()
    const close = () => {
      menu.remove()
      trigger.setAttribute('aria-expanded', 'false')
      document.removeEventListener('click', close)
      document.removeEventListener('keydown', onKey)
    }
    /** @param {KeyboardEvent} ev */
    const onKey = (ev) => {
      if (ev.key === 'Escape') {
        close()
        trigger.focus()
      }
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        ev.preventDefault()
        const items = /** @type {HTMLElement[]} */ ([...menu.querySelectorAll('.menu-item')])
        const i = items.indexOf(/** @type {HTMLElement} */ (document.activeElement))
        items[(i + (ev.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus()
      }
    }
    setTimeout(() => {
      document.addEventListener('click', close)
      document.addEventListener('keydown', onKey)
    })
  })
}

/** @param {ProjectFs} fs */
async function projectZip(fs) {
  /** @type {Record<string, string | Blob>} */
  const files = {}
  for (const entry of await fs.list()) {
    if (entry.kind !== 'file') continue
    const kind = fileKind(entry.path)
    files[entry.path] = kind === 'mini' || kind === 'text' ? await fs.readText(entry.path) : await fs.readBlob(entry.path)
  }
  return writeZip(files)
}

export async function mountHome() {
  unmountHome()
  view.hidden = false
  document.title = 'minijs Studio'
  const zipInput = /** @type {HTMLInputElement} */ (el('input'))
  zipInput.type = 'file'
  zipInput.accept = '.zip,application/zip'
  zipInput.hidden = true
  zipInput.addEventListener('change', async () => {
    const file = zipInput.files?.[0]
    zipInput.value = ''
    if (!file) return
    try {
      await importZip(file)
    } catch (error) {
      toast(message(error), { tone: 'error' })
    }
  })
  const addMenu = button('ph-folder-open', 'Bring one in', 'home-key')
  const additions = [
    ['ph-file-zip', 'From a zip file', () => zipInput.click()],
    ['ph-clipboard-text', 'Paste a game', () => openPasteDialog()],
  ]
  if (canOpenFolders()) additions.push(['ph-folder-open', 'Open a folder', () => openFolder()])
  attachMenu(addMenu, additions)
  const newBtn = button('ph-plus', 'New game', 'home-key is-gold')
  newBtn.addEventListener('click', () => void newGame())
  const helpBtn = button('ph-question', 'Help', 'home-key is-quiet')
  helpBtn.addEventListener('click', () => void openHelp())

  // The world: a sky, your games, and the ground they stand on.
  const world = el('header', 'home-world')
  const bar = el('div', 'home-bar')
  const brand = el('a', 'home-brand')
  brand.setAttribute('href', '#/')
  brand.setAttribute('aria-label', 'minijs Studio')
  const mark = el('span', 'home-mark')
  cleanup.push(createM(mark).destroy)
  brand.append(mark, el('span', '', 'Studio'))
  const barTools = el('div', 'home-bar-tools')
  barTools.append(helpBtn, appearanceControl())
  bar.append(brand, barTools)
  const top = el('div', 'home-top')
  const keys = el('div', 'home-keys')
  keys.append(newBtn, addMenu, zipInput)
  top.append(el('h1', '', 'Your games'), keys)
  const grid = el('div', 'home-screens')
  grid.setAttribute('aria-busy', 'true')
  const hero = createSpriteStage(savedHero, () => 0)
  hero.element.classList.add('home-hero')
  hero.element.setAttribute('aria-hidden', 'true')
  hero.element.querySelector('canvas')?.setAttribute('tabindex', '-1')
  cleanup.push(hero.destroy)
  world.append(drawing('cloud1'), drawing('balloon'), bar, top, grid, hero.element)

  const older = el('section', 'home-older')
  older.hidden = true
  const folders = el('section', 'home-section')
  folders.hidden = true

  // The tutorial, stuck on its second level until somebody helps.
  const progress = learnProgress()
  const learn = /** @type {HTMLAnchorElement} */ (el('a', 'home-learn'))
  learn.href = '#/learn'
  const learnCopy = el('div', 'home-learn-copy')
  const learnGo = el('span', 'home-learn-go')
  learnGo.append(progress.done === 0 ? 'Fix it' : progress.done < progress.total ? `Go on with level ${progress.done + 1}` : 'Play it again', icon('ph-arrow-right'))
  learnCopy.append(
    drawing('wrench'),
    el('h2', '', 'This game is broken'),
    el('p', '', 'Your hero can’t get over the gap, because nobody wrote the rule for jumping. Fix eight little levels and you’ll know how to make your own.'),
    learnGo,
  )
  const level = LEVELS[1]
  learn.append(learnCopy, previewBox(new MemoryFs('Tutorial preview', { ...levelFiles(), 'hero.sprite': learnHero(), 'game.mini': level.source(level.start) }), 'game.mini', 'home-learn-screen'))

  // Bigger games.
  const showcase = el('section', 'home-section')
  showcase.append(el('h2', '', 'Games to take apart'))
  const shows = el('div', 'home-shows')
  for (const { info, fs } of [...EXAMPLES.values()].filter((e) => e.info.kind === 'showcase')) {
    const card = el('article', 'home-show card')
    const play = button('ph-play', 'Play', 'home-key')
    play.setAttribute('aria-label', `Play ${info.name}`)
    play.addEventListener('click', () => go({ view: 'demo', example: info.folder }))
    const open = button('ph-code', 'See the rules', 'home-key is-quiet')
    open.setAttribute('aria-label', `See the rules of ${info.name}`)
    open.addEventListener('click', () => go({ view: 'project', project: fs.id, file: info.main }))
    const actions = el('div', 'home-keys')
    actions.append(play, open)
    card.append(previewBox(fs, info.main, 'home-screen'), el('h3', '', info.name), el('p', '', info.blurb), actions)
    shows.append(card)
  }
  showcase.append(shows)

  // Small examples.
  const basics = EXAMPLES.get('example:basics')
  const small = el('section', 'home-section')
  if (basics) {
    small.append(el('h2', '', 'Small ones, one idea each'))
    const list = el('div', 'home-smalls')
    /** @param {ProjectFs} fs @param {string} path @param {string} name @param {string} about */
    const add = (fs, path, name, about) => {
      const a = /** @type {HTMLAnchorElement} */ (el('a', 'home-small card'))
      a.href = `#/p/${encodeURIComponent(fs.id)}/${encodeURIComponent(path)}`
      a.append(previewBox(fs, path, 'home-screen'), el('strong', '', name), el('span', '', about))
      list.append(a)
    }
    const garden = EXAMPLES.get('example:lantern-garden')
    for (const [path] of basics.fs.texts) if (path.endsWith('.mini')) add(basics.fs, path, path.replace(/\.mini$/, '').replace(/-/g, ' '), BASICS[path] ?? '')
    if (garden) add(garden.fs, garden.info.main, garden.info.name, 'Painted levels, sparkles, sound and music')
    small.append(list)
  }

  // Footer with version and updates.
  const footer = el('footer', 'home-footer')
  const version = el('span', '', `minijs Studio ${APP_VERSION}${IS_DESKTOP ? ' for desktop' : ''}`)
  const update = el('span', 'update-state')
  cleanup.push(
    onUpdateState((s) => {
      update.replaceChildren()
      if (s === 'offline-ready') update.append(icon('ph-wifi-slash'), 'Ready to work offline')
      else if (s === 'checking') update.append(icon('ph-arrows-clockwise'), 'Checking for updates')
      else if (s === 'installing') update.append(icon('ph-download-simple'), 'Saving for offline use')
      else if (s === 'update-ready') {
        const b = button('ph-sparkle', IS_DESKTOP ? 'Update ready: install' : 'Update ready: reload', 'link-btn')
        b.addEventListener('click', () => view.dispatchEvent(new CustomEvent('install-update', { bubbles: true })))
        update.append(b)
      } else if (s === 'downloading') update.append(icon('ph-download-simple'), 'Installing the update')
      else if (s === 'error') update.append(icon('ph-warning-circle'), IS_DESKTOP ? 'Could not check for updates' : 'Offline setup unavailable')
    }),
  )
  const company = /** @type {HTMLAnchorElement} */ (el('a', 'muted', 'Made by summyt'))
  company.href = 'https://summyt.net'
  company.target = '_blank'
  company.rel = 'noopener'
  footer.append(version, update, company)
  if (IS_DESKTOP) {
    const check = button('ph-arrows-clockwise', 'Check for updates', 'link-btn')
    check.addEventListener('click', async () => {
      check.disabled = true
      const result = await checkForUpdates()
      check.disabled = false
      if (result === 'newest') toast('You have the newest version of minijs Studio.')
      if (result === 'failed') toast('Could not check for updates. Check your connection and try again.', { tone: 'error' })
    })
    footer.insertBefore(check, company)
  }

  const main = el('main', 'home-main')
  main.id = 'home-content'
  main.tabIndex = -1
  main.append(older, folders, learn, showcase, small)
  view.replaceChildren(world, main, footer)

  try {
    await fillProjects(grid, older, folders)
  } catch {
    const retry = button('ph-arrows-clockwise', 'Try again', 'home-key')
    retry.addEventListener('click', () => void mountHome())
    const words = el('div', 'home-empty')
    words.append(el('p', '', 'Your games didn’t open. They’re still saved.'), retry)
    grid.replaceChildren(words)
  } finally {
    grid.setAttribute('aria-busy', 'false')
  }
}

const ART = /** @type {Record<string, string>} */ (import.meta.glob('../art/*.webp', { query: '?url', import: 'default', eager: true }))

/** A drawing that only decorates. @param {string} name a file in src/art */
function drawing(name) {
  const img = /** @type {HTMLImageElement} */ (el('img', `home-art is-${name}`))
  img.src = ART[`../art/${name}.webp`]
  img.alt = ''
  img.draggable = false
  return img
}

/** How many games stand in the grass. The others are listed under the ground. */
const standing = () => (window.innerWidth > 1000 ? 4 : window.innerWidth > 640 ? 2 : 1)

/**
 * @param {HTMLElement} grid
 * @param {HTMLElement} older
 * @param {HTMLElement} folders
 */
async function fillProjects(grid, older, folders) {
  const list = await listProjects()
  const again = () => fillProjects(grid, older, folders)
  grid.replaceChildren()
  older.replaceChildren()
  const STANDING = standing()
  older.hidden = list.browser.length <= STANDING
  if (!list.storageWorks || list.browser.length === 0) {
    const empty = el('p', 'home-empty', list.storageWorks
      ? 'Nothing here yet. Your games will stand in this field, and they save themselves.'
      : 'This browser isn’t keeping files, which happens in a private window. Export your games to keep them.')
    // Until your own games stand here, some neighbors do.
    const crowd = el('div', 'home-crowd')
    crowd.append(drawing('ghost'), drawing('cookie'), drawing('star'))
    grid.append(empty, crowd)
  }
  const rest = el('div', 'home-smalls')
  for (const [index, record] of list.browser.entries()) {
    const fs = new IdbFs(record.id, record.name)
    const path = await firstFile(fs).catch(() => null)
    const card = el('article', index < STANDING ? 'home-game card' : 'home-small card')
    const link = /** @type {HTMLAnchorElement} */ (el('a', 'home-game-link', record.name))
    link.href = `#/p/${encodeURIComponent(fs.id)}`
    const more = /** @type {HTMLButtonElement} */ (el('button', 'home-more'))
    more.type = 'button'
    more.setAttribute('aria-label', `More for ${record.name}`)
    more.append(icon('ph-dots-three'))
    attachMenu(more, projectMenu(record, fs, again))
    const name = el('div', 'home-name')
    const words = el('div')
    const title = el('h3')
    title.append(link)
    words.append(title, el('p', '', timeAgo(record.updated)))
    name.append(words, more)
    card.append(previewBox(fs, path, 'home-screen'), name)
    if (index < STANDING) grid.append(card)
    else rest.append(card)
  }
  if (!older.hidden) older.append(el('h2', '', 'Older ones'), rest)

  folders.replaceChildren()
  folders.hidden = list.folders.length === 0
  if (list.folders.length > 0) {
    folders.append(el('h2', '', 'Folders on this computer'))
    const rows = el('div', 'home-folders')
    for (const folder of list.folders) {
      const row = el('div', 'home-folder')
      const open = button('ph-folder-open', folder.name, 'home-folder-open')
      const where = /** @type {{ root?: string }} */ (folder).root
      if (where) open.title = where
      open.addEventListener('click', async () => {
        if (await folder.ensureAccess()) go({ view: 'project', project: folder.id, file: null })
        else toast(noAccess(folder.name), { tone: 'error' })
      })
      const forget = button('ph-x', 'Take off this list', 'home-key is-quiet')
      forget.addEventListener('click', async () => {
        await forgetFolder(folder.id)
        await again()
      })
      row.append(open, forget)
      rows.append(row)
    }
    folders.append(rows)
  }
}

/**
 * What you can do with one of your games.
 * @param {import('../files/idb-fs.js').ProjectRecord} record
 * @param {IdbFs} fs
 * @param {() => Promise<void>} again
 * @returns {Array<[string, string, () => void | Promise<void>, boolean?]>}
 */
function projectMenu(record, fs, again) {
  return [
    ['ph-pencil-simple', 'Rename', async () => {
      const name = await askText({ title: 'Rename this game', label: 'Name', value: record.name, action: 'Rename' })
      if (!name) return
      await renameBrowserProject(record.id, name)
      await again()
    }],
    ['ph-copy', 'Make a copy', async () => {
      /** @type {Record<string, string | Blob>} */
      const files = {}
      for (const e of await fs.list()) if (e.kind === 'file') files[e.path] = await fs.readBlob(e.path)
      for (const [p, b] of Object.entries(files)) {
        const k = fileKind(p)
        if ((k === 'mini' || k === 'text') && b instanceof Blob) files[p] = await b.text()
      }
      await createProject(`${record.name} copy`, files)
      await again()
    }],
    ['ph-file-zip', 'Download as a zip', async () => void (await saveFile(await projectZip(fs), downloadName(record.name, 'zip')))],
    ['ph-trash', 'Delete', async () => {
      const ok = await confirmAction({
        title: `Delete ${record.name}?`,
        message: `The game and everything in it will be gone from ${IS_DESKTOP ? 'this app' : 'this browser'}, and you can't get it back. Download a zip first if you might want it.`,
        action: 'Delete',
        danger: true,
      })
      if (!ok) return
      await deleteBrowserProject(record.id)
      await again()
    }, true],
  ]
}

export function unmountHome() {
  generation++
  previews.disconnect()
  for (const fn of cleanup) fn()
  cleanup = []
  document.querySelector('.menu')?.remove()
  view.hidden = true
}
