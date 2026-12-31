// Everything the open game is made of, as pictures: its rules, characters, levels, sounds.
// One click opens a thing in its editor, beside the running game. The plain file list
// (file-tree.js) shows the same files as folders.

import { basename, dirname, extname, fileKind, join, nameProblem } from '../files/paths.js'
import { VISUAL_KINDS, visualKind } from '../tools/index.js'
import { h, icon } from '../tools/ui.js'

/** @import { TreeView } from './file-tree.js' */
/** @import { VisualKind } from '../tools/index.js' */

/** @typedef {VisualKind | 'mini'} NewKind */

/**
 * @typedef {object} ShelfHandlers
 * @property {(path: string) => void} onOpen
 * @property {(kind: NewKind) => void} onNew
 * @property {(path: string, name: string) => Promise<void>} onRename
 * @property {(path: string) => Promise<void>} onCopy
 * @property {(path: string) => Promise<void>} onDelete
 * @property {(files: File[]) => Promise<void>} onUpload
 * @property {(message: string) => void} onProblem
 * @property {(path: string) => Promise<string | null>} thumbFor
 */

/** @type {Array<{ id: string; title: string; invite?: { kind: NewKind; text: string } }>} */
const GROUPS = [
  { id: 'mini', title: 'Rules' },
  { id: 'sprite', title: 'Characters', invite: { kind: 'sprite', text: 'Draw a character' } },
  { id: 'tilemap', title: 'Levels', invite: { kind: 'tilemap', text: 'Build a level' } },
  { id: 'tileset', title: 'Tiles' },
  { id: 'sound', title: 'Sounds', invite: { kind: 'sound', text: 'Make a sound' } },
  { id: 'music', title: 'Music', invite: { kind: 'music', text: 'Write some music' } },
  { id: 'particles', title: 'Effects' },
  { id: 'image', title: 'Pictures' },
  { id: 'other', title: 'Other files' },
]

/** @param {string} path */
function groupOf(path) {
  const visual = visualKind(path)
  if (visual) return visual
  const kind = fileKind(path)
  if (kind === 'audio') return 'sound'
  return kind === 'mini' || kind === 'image' ? kind : 'other'
}

/** @param {string} path */
const title = (path) => basename(path).replace(/\.[^.]+$/, '') || basename(path)

/**
 * @param {HTMLElement} root
 * @param {ShelfHandlers} handlers
 */
export function createShelf(root, handlers) {
  /** @type {TreeView} */
  let view = { entries: [], readOnly: true, openPath: null, runPath: null, edited: new Set() }
  /** @type {string | null} */
  let renaming = null
  /** @type {Map<string, string>} The last picture of each file, so a redraw doesn't blink. */
  const pictures = new Map()

  function render() {
    const focused = /** @type {HTMLElement | null} */ (document.activeElement)?.closest?.('[data-shelf]')?.getAttribute('data-shelf') ?? null
    const files = view.entries.filter((e) => e.kind === 'file')
    /** @type {Map<string, string[]>} */
    const byGroup = new Map(GROUPS.map((g) => [g.id, []]))
    for (const f of files) byGroup.get(groupOf(f.path))?.push(f.path)
    const sections = []
    const invites = []
    for (const g of GROUPS) {
      const paths = byGroup.get(g.id) ?? []
      if (paths.length === 0) {
        if (g.invite && !view.readOnly) invites.push(g.invite)
        continue
      }
      sections.push(h('section', { class: 'shelf-group' },
        h('h3', { text: g.title }),
        h('div', { class: g.id === 'mini' || g.id === 'other' ? 'shelf-rows' : 'shelf-tiles' }, ...paths.map((p) => item(p, g.id))),
      ))
    }
    if (invites.length > 0) {
      sections.push(h('section', { class: 'shelf-group shelf-invites' }, ...invites.map(({ kind, text }) => h('button', {
        type: 'button',
        class: 'shelf-invite',
        onClick: () => handlers.onNew(kind),
      }, icon(VISUAL_KINDS[/** @type {VisualKind} */ (kind)].icon), text))))
    }
    root.replaceChildren(...sections)
    if (focused && !renaming) /** @type {HTMLElement | null} */ (root.querySelector(`[data-shelf="${CSS.escape(focused)}"] .shelf-open`))?.focus()
  }

  /**
   * @param {string} path
   * @param {string} group
   */
  function item(path, group) {
    const row = group === 'mini' || group === 'other'
    const face = h('span', { class: 'shelf-face' })
    if (!row) {
      const known = pictures.get(path)
      const show = (/** @type {string} */ url) => face.replaceChildren(h('img', { src: url, alt: '', draggable: false }))
      if (known) show(known)
      else face.append(icon(fallbackIcon(path)))
      void handlers.thumbFor(path).then((url) => {
        if (!url || url === known) return
        pictures.set(path, url)
        show(url)
      })
    } else face.append(icon(group === 'mini' ? 'game-controller' : 'file-text'))
    const open = path === view.openPath
    const running = path === view.runPath
    if (renaming === path) return h('div', { class: 'shelf-item is-renaming', 'data-shelf': path }, face, renameInput(path))
    return h('div', { class: `shelf-item${open ? ' is-open' : ''}`, 'data-shelf': path },
      h('button', {
        type: 'button',
        class: 'shelf-open',
        title: path,
        'aria-current': open ? 'true' : undefined,
        onClick: () => handlers.onOpen(path),
        onKeydown: (/** @type {KeyboardEvent} */ e) => {
          if (view.readOnly) return
          if (e.key === 'F2') startRename(path)
          else if (e.key === 'Delete' || (e.key === 'Backspace' && e.metaKey)) void run(handlers.onDelete(path))
          else return
          e.preventDefault()
        },
      }, face, h('span', { class: 'shelf-name', text: row && group === 'other' ? basename(path) : title(path) }),
      running && files('mini') > 1 ? h('span', { class: 'shelf-tag', text: 'playing' }) : view.edited.has(path) ? h('span', { class: 'shelf-tag', text: 'changed' }) : null),
      view.readOnly ? null : h('button', {
        type: 'button',
        class: 'icon-btn shelf-more',
        title: 'Rename, copy or delete',
        'aria-label': `Rename, copy or delete ${title(path)}`,
        'aria-haspopup': 'menu',
        onClick: (/** @type {Event} */ e) => openMenu(/** @type {HTMLElement} */ (e.currentTarget), path),
      }, icon('dots-three')),
    )
  }

  /** @param {string} group */
  const files = (group) => view.entries.filter((e) => e.kind === 'file' && groupOf(e.path) === group).length

  /** @param {string} path */
  function fallbackIcon(path) {
    const visual = visualKind(path)
    if (visual) return VISUAL_KINDS[visual].icon
    return fileKind(path) === 'audio' ? 'speaker-high' : 'image'
  }

  /** @param {Promise<void>} work */
  async function run(work) {
    try {
      await work
    } catch (error) {
      handlers.onProblem(error instanceof Error ? error.message : String(error))
    }
  }

  /** @param {HTMLElement} button @param {string} path */
  function openMenu(button, path) {
    showMenu(button, 'What to do with this', [
      { label: 'Rename', icon: 'pencil-simple', run: () => startRename(path) },
      { label: 'Make a copy', icon: 'copy', run: () => run(handlers.onCopy(path)) },
      { label: 'Delete', icon: 'trash', danger: true, run: () => run(handlers.onDelete(path)) },
    ])
  }

  /** @param {string} path */
  function renameInput(path) {
    const ext = extname(path)
    const input = h('input', { type: 'text', class: 'shelf-rename', value: title(path), 'aria-label': `New name for ${title(path)}`, maxLength: 60 })
    let done = false
    const finish = async (/** @type {boolean} */ save) => {
      if (done) return
      done = true
      renaming = null
      const typed = input.value.trim()
      const next = typed.toLowerCase().endsWith(`.${ext}`) || ext === '' ? typed : `${typed}.${ext}`
      if (!save || typed === '' || next === basename(path)) {
        render()
        return
      }
      const problem = nameProblem(next) ?? (view.entries.some((e) => e.path === join(dirname(path), next)) ? `There is already a "${next}".` : null)
      if (problem) {
        handlers.onProblem(problem)
        render()
        return
      }
      await run(handlers.onRename(path, next))
      render()
    }
    input.addEventListener('keydown', (/** @type {KeyboardEvent} */ e) => {
      if (e.key === 'Enter') void finish(true)
      if (e.key === 'Escape') void finish(false)
    })
    input.addEventListener('blur', () => void finish(true))
    queueMicrotask(() => {
      input.focus()
      input.select()
    })
    return input
  }

  /** @param {string} path */
  function startRename(path) {
    renaming = path
    render()
  }

  root.addEventListener('dragover', (e) => {
    if (view.readOnly || !e.dataTransfer?.types.includes('Files')) return
    e.preventDefault()
    root.classList.add('is-dropping')
  })
  root.addEventListener('dragleave', (e) => {
    if (!root.contains(/** @type {Node | null} */ (e.relatedTarget))) root.classList.remove('is-dropping')
  })
  root.addEventListener('drop', (e) => {
    root.classList.remove('is-dropping')
    if (view.readOnly || !e.dataTransfer?.files.length) return
    e.preventDefault()
    void run(handlers.onUpload([...e.dataTransfer.files]))
  })

  return {
    /** @param {TreeView} next */
    render(next) {
      view = next
      for (const path of pictures.keys()) if (!next.entries.some((e) => e.path === path)) pictures.delete(path)
      if (renaming === null) render()
    },
    startRename,
    /** Another project: forget the pictures. */
    reset() {
      pictures.clear()
      renaming = null
    },
  }
}

/**
 * A small menu under a button. Arrow keys move, Escape closes.
 * @param {HTMLElement} button
 * @param {string} label
 * @param {Array<{ label: string; blurb?: string; icon: string; danger?: boolean; run: () => void }>} items
 */
export function showMenu(button, label, items) {
  document.querySelector('.menu')?.remove()
  const menu = h('div', { class: `menu${items.some((i) => i.blurb) ? ' visual-menu' : ''}`, role: 'menu', 'aria-label': label })
  const close = () => {
    menu.remove()
    document.removeEventListener('pointerdown', outside, true)
    button.setAttribute('aria-expanded', 'false')
  }
  const outside = (/** @type {Event} */ e) => {
    if (!menu.contains(/** @type {Node} */ (e.target))) close()
  }
  for (const item of items) {
    menu.append(h('button', {
      type: 'button',
      class: `menu-item${item.danger ? ' menu-danger' : ''}`,
      role: 'menuitem',
      onClick: () => {
        close()
        item.run()
      },
    }, icon(item.icon), item.blurb ? h('span', { class: 'visual-menu-words' }, h('strong', { text: item.label }), h('small', { text: item.blurb })) : item.label))
  }
  menu.addEventListener('keydown', (/** @type {KeyboardEvent} */ e) => {
    const all = /** @type {HTMLElement[]} */ ([...menu.children])
    const at = all.indexOf(/** @type {HTMLElement} */ (document.activeElement))
    if (e.key === 'Escape' || e.key === 'Tab') {
      close()
      button.focus()
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      all[(at + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length].focus()
    } else return
    e.preventDefault()
  })
  document.body.append(menu)
  const rect = button.getBoundingClientRect()
  const top = rect.bottom + 6 + menu.offsetHeight > window.innerHeight ? Math.max(8, rect.top - 6 - menu.offsetHeight) : rect.bottom + 6
  menu.style.top = `${top + window.scrollY}px`
  menu.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - menu.offsetWidth - 8)) + window.scrollX}px`
  button.setAttribute('aria-expanded', 'true')
  document.addEventListener('pointerdown', outside, true)
  requestAnimationFrame(() => /** @type {HTMLElement} */ (menu.firstElementChild)?.focus())
}
