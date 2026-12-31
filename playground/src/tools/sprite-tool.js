// The character editor. Its moves are on the left, the drawing is in the middle, and the
// character itself runs around on the right while you draw. The game beside it changes
// with every stroke, without starting again.

import { MAX_ANIMATIONS, MAX_FRAMES, MAX_PALETTE, PIXEL_CHARS, SPRITE_SIZES, parseSprite, spriteCanvas, stringifyAsset } from '@minijs/runtime'
import { basename } from '../files/paths.js'
import { addThing, setLook, wearers } from './look-edit.js'
import { createPixelCanvas, nearestColor } from './pixel-canvas.js'
import { isEmpty, makeIdle, makeJump, makeRun, repage } from './sprite-frames.js'
import { createSpriteStage } from './sprite-stage.js'
import { STARTERS, blankSprite, starterSprite } from './starter-sprites.js'
import { assetName, createHistory, fill, group, h, icon, iconButton, separator, slider, textButton, toolbar, wireUndoKeys } from './ui.js'

/** @import { Sprite, SpriteAnimation } from '@minijs/runtime/src/sprite.js' */
/** @import { Tool, ToolContext } from './index.js' */

const MOVES = ['idle', 'run', 'jump', 'fall', 'hurt', 'climb', 'swim', 'attack']

/**
 * @param {HTMLElement} host
 * @param {string} text
 * @param {ToolContext} ctx
 * @returns {Tool}
 */
export function openSpriteTool(host, text, ctx) {
  /** @type {Sprite} */
  let sprite = parseSprite(text) ?? blankSprite(16, 16)
  let selected = 0
  let frameIndex = 0
  let color = 3
  /** @type {import('./pixel-canvas.js').PixelTool} */
  let tool = 'pencil'
  let mirror = false
  let onion = false
  let repaintFrame = 0
  let choosing = sprite.animations.every((a) => a.frames.every(isEmpty))

  const src = ctx.usableName(ctx.path)
  const move = () => sprite.animations[selected]
  const used = () => {
    const seen = new Set(sprite.animations.flatMap((a) => a.frames).join(''))
    return sprite.palette.map((_, i) => seen.has(PIXEL_CHARS[i + 1]))
  }

  const history = createHistory(stringifyAsset(sprite), (state) => {
    sprite = /** @type {Sprite} */ (parseSprite(state))
    selected = Math.min(selected, sprite.animations.length - 1)
    ctx.save(state)
    render()
    showInGame()
  }, () => updateUndo())

  const commit = () => {
    const state = stringifyAsset(sprite)
    history.push(state)
    ctx.save(state)
    showInGame()
  }

  /** The running game follows the pencil, at most once per screen refresh. */
  function showInGame() {
    if (repaintFrame) return
    repaintFrame = requestAnimationFrame(() => {
      repaintFrame = 0
      ctx.repaint(sprite)
    })
  }

  const stage = createSpriteStage(() => sprite, () => selected)

  // Left: the moves
  const moves = h('div', { class: 'sprite-moves', role: 'listbox', 'aria-label': 'Moves' })
  const left = h('aside', { class: 'tool-column sprite-left' },
    moves,
    textButton('New move', () => addMove(), { icon: 'plus' }),
  )

  // Middle: the drawing
  const paintCanvas = h('canvas', { class: 'pixel-canvas', 'aria-label': 'Draw here. Arrow keys move the square, Space paints it. The right mouse button picks a color.' })
  const paintBox = h('div', { class: 'pixel-box' }, paintCanvas)
  const painter = createPixelCanvas(paintCanvas, {
    width: sprite.width,
    height: sprite.height,
    palette: () => sprite.palette,
    onPickColor: (index) => {
      pickColor(index)
      setTool('pencil')
    },
    onLive: (frame) => {
      move().frames[frameIndex] = frame
      showInGame()
    },
    onCommit: (frame) => {
      move().frames[frameIndex] = frame
      commit()
      renderMoves()
      renderFrames()
      renderPalette()
      renderMoveDetails()
    },
  })
  /** @type {Record<string, HTMLButtonElement>} */
  const toolButtons = {}
  /** @param {import('./pixel-canvas.js').PixelTool} name @param {string} iconName @param {string} label */
  const toolButton = (name, iconName, label) => {
    toolButtons[name] = iconButton(iconName, label, () => setTool(name), { pressed: tool === name })
    return toolButtons[name]
  }
  /** @param {import('./pixel-canvas.js').PixelTool} next */
  function setTool(next) {
    tool = next
    painter.setTool(next)
    for (const [name, b] of Object.entries(toolButtons)) b.setAttribute('aria-pressed', String(name === next))
  }
  const undoButton = iconButton('arrow-u-up-left', 'Undo (Ctrl or Cmd + Z)', () => history.undo())
  const redoButton = iconButton('arrow-u-up-right', 'Redo', () => history.redo())
  const mirrorButton = iconButton('flip-horizontal', 'Mirror: draw both sides at once (M)', () => toggleMirror(), { pressed: false })
  function toggleMirror() {
    mirror = !mirror
    painter.setMirror(mirror)
    mirrorButton.setAttribute('aria-pressed', String(mirror))
  }
  const bar = toolbar('Drawing tools',
    toolButton('pencil', 'pencil-simple', 'Pencil (B)'),
    toolButton('eraser', 'eraser', 'Eraser (E)'),
    toolButton('bucket', 'paint-bucket', 'Fill an area (G)'),
    toolButton('picker', 'eyedropper', 'Pick a color from the drawing (I)'),
    separator(),
    mirrorButton,
    iconButton('arrow-left', 'Slide the drawing left', () => painter.shift(-1, 0)),
    iconButton('arrow-right', 'Slide the drawing right', () => painter.shift(1, 0)),
    iconButton('arrow-up', 'Slide the drawing up', () => painter.shift(0, -1)),
    iconButton('arrow-down', 'Slide the drawing down', () => painter.shift(0, 1)),
    separator(),
    undoButton,
    redoButton,
  )
  const palette = h('div', { class: 'palette sprite-palette', role: 'listbox', 'aria-label': 'Colors' })
  const recolor = h('input', {
    type: 'color',
    class: 'sprite-color',
    title: 'Change this color everywhere',
    'aria-label': 'Change this color everywhere',
    onInput: () => {
      sprite.palette[color - 1] = recolor.value
      painter.redraw()
      renderPalette()
      showInGame()
    },
    onChange: () => {
      commit()
      renderMoves()
      renderFrames()
    },
  })
  const addColor = iconButton('plus', 'Add a color', () => {
    if (sprite.palette.length >= MAX_PALETTE) {
      ctx.toast('That is every color this character can have. Change one you have.')
      return
    }
    sprite.palette.push(recolor.value)
    pickColor(sprite.palette.length)
    commit()
    recolor.click()
  })
  const frames = h('div', { class: 'frame-strip sprite-frames', role: 'listbox', 'aria-label': 'Frames of this move' })
  const middle = h('div', { class: 'tool-column sprite-middle' },
    bar,
    paintBox,
    h('div', { class: 'palette-row' }, recolor, palette, addColor),
    frames,
  )

  // Right: the character, alive
  const moveDetails = h('div', { class: 'tool-stack' })
  const wearing = h('div', { class: 'tool-stack' })
  const importInput = h('input', { type: 'file', accept: 'image/*', hidden: true, onChange: () => importPicture() })
  const sizePicker = h('select', { class: 'tool-input sprite-size', 'aria-label': 'Size of the drawing', onChange: () => resize(Number(sizePicker.value)) })
  const right = h('aside', { class: 'tool-column sprite-right' },
    h('div', { class: 'sprite-live' }, stage.element, h('p', { class: 'tool-help', text: 'Click it, then use the arrow keys.' })),
    wearing,
    moveDetails,
    h('div', { class: 'tool-row' },
      h('label', { class: 'sprite-size-label' }, h('span', { class: 'tool-label', text: 'Size' }), sizePicker),
      textButton('Use a picture', () => importInput.click(), { icon: 'image' }),
      textButton('Start over', () => {
        choosing = true
        render()
      }, { icon: 'magic-wand', title: 'Pick another character to begin with. You can undo this.' }),
      importInput,
    ),
  )

  const body = h('div', { class: 'tool-body sprite-body' }, left, middle, right)
  const chooser = h('div', { class: 'sprite-chooser' })
  const root = h('div', { class: 'tool sprite-tool', tabindex: -1, onKeydown: onKey }, chooser, body)
  host.replaceChildren(root)
  wireUndoKeys(root, history)

  /** @param {KeyboardEvent} e */
  function onKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || choosing) return
    const target = /** @type {HTMLElement} */ (e.target)
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName)) return
    /** @type {Record<string, () => void>} */
    const keys = {
      b: () => setTool('pencil'),
      e: () => setTool('eraser'),
      g: () => setTool('bucket'),
      i: () => setTool('picker'),
      m: toggleMirror,
      ',': () => showFrame((frameIndex - 1 + move().frames.length) % move().frames.length),
      '.': () => showFrame((frameIndex + 1) % move().frames.length),
    }
    const run = keys[e.key.toLowerCase()]
    if (!run) return
    e.preventDefault()
    run()
  }

  function updateUndo() {
    undoButton.disabled = !history.canUndo
    redoButton.disabled = !history.canRedo
  }

  /** @param {number} index */
  function pickColor(index) {
    color = index
    painter.setColor(color)
    if (tool === 'eraser' || tool === 'picker') setTool('pencil')
    renderPalette()
  }

  // -------------------------------------------------------------------------
  // Picking what to begin with

  function renderChooser() {
    /** @param {() => Sprite} make */
    const use = (make) => {
      sprite = make()
      selected = 0
      frameIndex = 0
      choosing = false
      commit()
      render()
    }
    const cards = STARTERS.map((starter) => {
      const ready = starterSprite(starter.id)
      const canvas = /** @type {HTMLCanvasElement} */ (spriteCanvas(ready, ready.animations[0].frames[0]))
      canvas.className = 'sprite-card-picture'
      const lively = ready.animations.find((a) => ['run', 'fly', 'spin', 'beat'].includes(a.name)) ?? ready.animations[0]
      return h('button', { type: 'button', class: 'sprite-card', onClick: () => use(() => starterSprite(starter.id)) },
        animated(canvas, ready, lively),
        h('span', { text: starter.title }),
      )
    })
    fill(chooser,
      h('h3', { text: 'Who are you drawing?' }),
      h('div', { class: 'sprite-cards' }, ...cards),
      h('div', { class: 'tool-row tool-row-center' },
        h('span', { class: 'muted', text: 'Or an empty page:' }),
        ...[16, 24, 32].map((size) => textButton(`${size} by ${size}`, () => use(() => blankSprite(size, size)))),
        history.canUndo || !sprite.animations.every((a) => a.frames.every(isEmpty)) ? textButton('Keep what I have', () => {
          choosing = false
          render()
        }) : null,
      ),
    )
  }

  /** Move a card's picture while the pointer or the focus is on it. @param {HTMLCanvasElement} canvas @param {Sprite} of @param {SpriteAnimation} animation */
  function animated(canvas, of, animation) {
    const c = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'))
    const pictures = animation.frames.map((f) => spriteCanvas(of, f))
    const rest = spriteCanvas(of, of.animations[0].frames[0])
    let timer = 0
    let at = 0
    /** @param {HTMLCanvasElement | null} picture */
    const show = (picture) => {
      if (!picture) return
      c.clearRect(0, 0, canvas.width, canvas.height)
      c.drawImage(picture, 0, 0)
    }
    queueMicrotask(() => {
      const card = canvas.parentElement
      const go = () => {
        clearInterval(timer)
        timer = window.setInterval(() => {
          if (!canvas.isConnected) clearInterval(timer)
          show(pictures[at++ % pictures.length])
        }, 1000 / animation.fps)
      }
      const stop = () => {
        clearInterval(timer)
        show(rest)
      }
      card?.addEventListener('pointerenter', go)
      card?.addEventListener('pointerleave', stop)
      card?.addEventListener('focus', go)
      card?.addEventListener('blur', stop)
    })
    return canvas
  }

  // -------------------------------------------------------------------------
  // Moves

  /** @param {string} base */
  function freeName(base) {
    const names = new Set(sprite.animations.map((a) => a.name))
    if (!names.has(base)) return base
    for (let i = 2; ; i++) if (!names.has(`${base}-${i}`)) return `${base}-${i}`
  }

  function addMove() {
    if (sprite.animations.length >= MAX_ANIMATIONS) {
      ctx.toast('That is as many moves as one character can have.')
      return
    }
    const names = new Set(sprite.animations.map((a) => a.name))
    const name = MOVES.find((m) => !names.has(m)) ?? freeName('move')
    sprite.animations.push({ name, fps: 8, frames: [move().frames[0]] })
    selected = sprite.animations.length - 1
    frameIndex = 0
    commit()
    render()
    const input = /** @type {HTMLInputElement | null} */ (moveDetails.querySelector('#sprite-move-name'))
    input?.focus()
    input?.select()
  }

  function renderMoves() {
    moves.replaceChildren(...sprite.animations.map((a, i) => {
      const picture = /** @type {HTMLCanvasElement} */ (spriteCanvas(sprite, a.frames[Math.min(1, a.frames.length - 1)]))
      picture.className = 'sprite-move-picture'
      return h('button', {
        type: 'button',
        class: 'sprite-move',
        role: 'option',
        'aria-selected': String(i === selected),
        onClick: () => {
          selected = i
          frameIndex = 0
          render()
        },
      }, picture, h('span', { class: 'sprite-move-name', text: a.name }), h('span', { class: 'sprite-move-count', text: a.frames.length === 1 ? '1 frame' : `${a.frames.length} frames` }))
    }))
  }

  /** What Studio can draw from the standing picture. @param {string} name */
  function helperFor(name) {
    const base = name === 'idle' ? move().frames[0] : sprite.animations[0].frames[0]
    if (isEmpty(base)) return null
    const { width: w, height: fh } = sprite
    if (/^(run|walk)/.test(name)) return { label: 'Draw the steps for me', fps: 10, make: () => makeRun(base, w, fh) }
    if (/^(jump|fall)/.test(name)) return { label: 'Draw the jump for me', fps: 8, make: () => makeJump(base, w, fh) }
    if (name === 'idle') return { label: 'Make it breathe', fps: 2, make: () => makeIdle(base, w, fh) }
    return null
  }

  function renderMoveDetails() {
    const a = move()
    const helper = helperFor(a.name)
    const nameInput = h('input', {
      type: 'text',
      class: 'tool-input',
      id: 'sprite-move-name',
      value: a.name,
      maxLength: 24,
      list: 'sprite-move-names',
      onChange: () => {
        const clean = nameInput.value.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^[^a-z]+/, '')
        if (clean === '' || sprite.animations.some((other) => other !== a && other.name === clean)) {
          ctx.toast(clean === '' ? 'Names start with a letter.' : `There is already a move called "${clean}".`)
          nameInput.value = a.name
          return
        }
        a.name = clean
        commit()
        renderMoves()
        renderMoveDetails()
      },
    })
    fill(moveDetails, group('This move',
      h('div', { class: 'tool-field' },
        h('label', { class: 'tool-label', for: 'sprite-move-name', text: 'Name' }),
        nameInput,
        h('p', { class: 'tool-help' }, moveHelp(a.name)),
      ),
      a.frames.length > 1 ? slider({
        label: 'Speed',
        min: 1,
        max: 24,
        value: a.fps,
        format: (v) => `${v} a second`,
        onInput: (v) => {
          a.fps = v
        },
        onChange: () => commit(),
      }) : null,
      helper ? textButton(helper.label, () => {
        a.frames = helper.make()
        a.fps = helper.fps
        frameIndex = 0
        commit()
        render()
      }, { icon: 'magic-wand', primary: isEmpty(a.frames.join('')) || a.frames.length === 1 }) : null,
      sprite.animations.length > 1 ? textButton('Delete this move', () => {
        sprite.animations.splice(selected, 1)
        selected = Math.max(0, selected - 1)
        frameIndex = 0
        commit()
        render()
      }, { icon: 'trash' }) : null,
    ))
  }

  /** @param {string} name */
  function moveHelp(name) {
    if (selected === 0) return 'The first move is how it looks when nothing is going on.'
    if (/^(run|walk|move)$/.test(name)) return 'Plays by itself when it moves.'
    if (/^(jump|fall|fly)$/.test(name)) return 'Plays by itself in the air.'
    const line = h('code', { text: `play ${name} on ${assetName(basename(ctx.path))}` })
    return h('span', {}, 'A rule starts it: ', line)
  }

  // -------------------------------------------------------------------------
  // Frames and colors

  /** @param {number} next */
  function showFrame(next) {
    frameIndex = next
    renderPainter()
    renderFrames()
  }

  function renderFrames() {
    const a = move()
    const chips = a.frames.map((frame, i) => {
      const picture = /** @type {HTMLCanvasElement} */ (spriteCanvas(sprite, frame))
      picture.className = 'frame-thumb'
      return h('button', {
        type: 'button',
        class: 'frame-chip',
        role: 'option',
        'aria-selected': String(i === frameIndex),
        'aria-label': `Frame ${i + 1}`,
        onClick: () => showFrame(i),
      }, picture)
    })
    const many = a.frames.length > 1
    /** @param {number} to */
    const swap = (to) => {
      const [frame] = a.frames.splice(frameIndex, 1)
      a.frames.splice(to, 0, frame)
      frameIndex = to
      commit()
      renderPainter()
      renderFrames()
      renderMoves()
    }
    fill(frames,
      ...chips,
      iconButton('plus', 'Add a frame: a copy of this one', () => {
        if (a.frames.length >= MAX_FRAMES) {
          ctx.toast('That is as many frames as one move can have.')
          return
        }
        a.frames.splice(frameIndex + 1, 0, a.frames[frameIndex])
        frameIndex++
        onion = true
        commit()
        render()
      }),
      many ? iconButton('arrow-left', 'Move this frame earlier', () => swap(frameIndex - 1), { disabled: frameIndex === 0 }) : null,
      many ? iconButton('arrow-right', 'Move this frame later', () => swap(frameIndex + 1), { disabled: frameIndex === a.frames.length - 1 }) : null,
      many ? iconButton('trash', 'Delete this frame', () => {
        a.frames.splice(frameIndex, 1)
        frameIndex = Math.min(frameIndex, a.frames.length - 1)
        commit()
        render()
      }) : null,
      many ? iconButton('stack', 'Show the frame before this one, faintly', () => {
        onion = !onion
        renderPainter()
        renderFrames()
      }, { pressed: onion }) : null,
    )
  }

  function renderPalette() {
    const inUse = used()
    recolor.value = sprite.palette[color - 1] ?? '#000000'
    palette.replaceChildren(...sprite.palette.map((hex, i) => h('button', {
      type: 'button',
      class: `swatch${inUse[i] ? ' is-used' : ''}`,
      role: 'option',
      'aria-selected': String(color === i + 1),
      'aria-label': `Color ${hex}${inUse[i] ? ', used in the drawing' : ''}`,
      title: hex,
      style: { background: hex },
      onClick: () => pickColor(i + 1),
    })))
  }

  function renderPainter() {
    const a = move()
    frameIndex = Math.min(frameIndex, a.frames.length - 1)
    painter.setGhost(onion && a.frames.length > 1 ? a.frames[(frameIndex - 1 + a.frames.length) % a.frames.length] : '')
    painter.setFrame(a.frames[frameIndex], sprite.width, sprite.height, { gridX: sprite.width / 2, gridY: 0 })
    painter.setColor(color)
  }

  /** @param {number} size */
  function resize(size) {
    const { width: w, height: fh } = sprite
    for (const a of sprite.animations) a.frames = a.frames.map((f) => repage(f, w, fh, size, size))
    sprite.width = size
    sprite.height = size
    commit()
    render()
  }

  function renderSizes() {
    const square = sprite.width === sprite.height
    const sizes = SPRITE_SIZES.includes(sprite.width) && square ? SPRITE_SIZES : [0, ...SPRITE_SIZES]
    sizePicker.replaceChildren(...sizes.map((size) => h('option', { value: String(size), disabled: size === 0, text: size === 0 ? `${sprite.width} by ${sprite.height}` : `${size} by ${size}` })))
    sizePicker.value = String(square && SPRITE_SIZES.includes(sprite.width) ? sprite.width : 0)
  }

  // -------------------------------------------------------------------------
  // In the game

  async function renderWearing() {
    if (ctx.runPath() === null) {
      wearing.replaceChildren()
      return
    }
    const game = await ctx.gameText()
    const now = wearers(game, src)
    const things = (await ctx.gameThingNames()).filter((name) => !now.includes(name))
    const animates = sprite.animations.some((a) => /^(run|walk|move|jump|fly|fall)$/.test(a.name))
    const own = assetName(basename(ctx.path))
    const picker = h('select', { class: 'tool-input', 'aria-label': 'Who gets this look' },
      ...things.map((name) => h('option', { value: name, text: name })),
      h('option', { value: '', text: 'a new thing' }),
    )
    // The most likely one first: a thing with the same name, or the only one that moves.
    picker.value = things.includes(own) ? own : things[0] ?? ''
    const put = textButton('Put it on', async () => {
      const name = picker.value
      if (name === '') {
        let made = own
        await ctx.changeGame((t) => {
          const added = addThing(t, own, src, { animates })
          made = added.name
          return added.text
        }, `Added ${made} to your game.`)
      } else {
        await ctx.changeGame((t) => setLook(t, name, src, { animates }), `${name} looks like this now.`)
      }
      await renderWearing()
    }, { primary: now.length === 0 })
    fill(wearing, group('In your game',
      now.length > 0 ? h('p', { class: 'sprite-worn' }, icon('check-circle'), `${list(now)} ${now.length === 1 ? 'looks' : 'look'} like this. Draw, and watch the game.`) : null,
      h('div', { class: 'sprite-wear' }, picker, put),
    ))
  }

  /** @param {string[]} names */
  const list = (names) => (names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`)

  // -------------------------------------------------------------------------
  // Pictures from the computer

  async function importPicture() {
    const file = importInput.files?.[0]
    importInput.value = ''
    if (!file) return
    const url = URL.createObjectURL(file)
    try {
      const image = new Image()
      await new Promise((resolve, reject) => {
        image.onload = resolve
        image.onerror = reject
        image.src = url
      })
      const iw = image.naturalWidth
      const ih = image.naturalHeight
      const small = ih <= 64
      // A small wide picture is a strip of frames. Anything else is one picture.
      const count = small && iw > ih && iw % ih === 0 ? Math.min(MAX_FRAMES, iw / ih) : 1
      const empty = sprite.animations.every((a) => a.frames.every(isEmpty))
      const side = small ? Math.min(64, Math.max(ih, count > 1 ? ih : iw)) : Math.max(32, sprite.width)
      if (side > sprite.width || empty) {
        const { width: w, height: fh } = sprite
        for (const a of sprite.animations) a.frames = a.frames.map((f) => repage(f, w, fh, side, side))
        sprite.width = side
        sprite.height = side
      }
      const { width: W, height: H } = sprite
      const canvas = document.createElement('canvas')
      canvas.width = W * count
      canvas.height = H
      const c = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d', { willReadFrequently: true }))
      if (small) {
        c.imageSmoothingEnabled = false
        const frameW = iw / count
        for (let i = 0; i < count; i++) c.drawImage(image, i * frameW, 0, frameW, ih, i * W + Math.floor((W - frameW) / 2), H - ih, frameW, ih)
      } else {
        const scale = Math.min(W / iw, H / ih)
        c.imageSmoothingQuality = 'high'
        c.drawImage(image, (W - iw * scale) / 2, H - ih * scale, iw * scale, ih * scale)
      }
      const data = c.getImageData(0, 0, canvas.width, H).data
      const strips = readFrames(data, canvas.width, W, H, count, small)
      if (empty) sprite.animations = [{ name: 'idle', fps: count > 1 ? 8 : 4, frames: strips }]
      else sprite.animations.push({ name: freeName('picture'), fps: 8, frames: strips })
      selected = sprite.animations.length - 1
      frameIndex = 0
      choosing = false
      commit()
      render()
      ctx.toast(count > 1 ? `Added ${count} frames.` : small ? 'Added your picture.' : `Added your picture, ${W} by ${H} pixels small.`)
    } catch {
      ctx.toast('I couldn\'t read that picture. Try a PNG file.')
    } finally {
      URL.revokeObjectURL(url)
    }
  }

  /**
   * @param {Uint8ClampedArray} data
   * @param {number} across
   * @param {number} W
   * @param {number} H
   * @param {number} count
   * @param {boolean} exact Keep every color there is room for. A shrunk photo only gets a few new ones.
   */
  function readFrames(data, across, W, H, count, exact) {
    /** @type {Map<number, number>} */
    const known = new Map(sprite.palette.map((hex, i) => [Number.parseInt(hex.slice(1), 16), i]))
    const room = exact ? MAX_PALETTE : Math.min(MAX_PALETTE, sprite.palette.length + 24)
    const out = []
    for (let i = 0; i < count; i++) {
      let frame = ''
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const at = (y * across + i * W + x) * 4
          if (data[at + 3] < 128) {
            frame += '.'
            continue
          }
          // Shrunk pictures have thousands of shades, so round them together first.
          const round = (/** @type {number} */ v) => (exact ? v : Math.min(255, Math.round(v / 32) * 32))
          const [r, g, b] = [round(data[at]), round(data[at + 1]), round(data[at + 2])]
          const rgb = (r << 16) | (g << 8) | b
          let index = known.get(rgb)
          if (index === undefined) {
            if (sprite.palette.length < room) {
              index = sprite.palette.length
              sprite.palette.push(`#${rgb.toString(16).padStart(6, '0')}`)
            } else index = nearestColor(sprite.palette, r, g, b)
            known.set(rgb, index)
          }
          frame += PIXEL_CHARS[index + 1]
        }
      }
      out.push(frame)
    }
    return out
  }

  function render() {
    chooser.hidden = !choosing
    body.hidden = choosing
    if (choosing) {
      renderChooser()
      return
    }
    renderMoves()
    renderPalette()
    renderFrames()
    renderPainter()
    renderMoveDetails()
    renderSizes()
    void renderWearing()
    updateUndo()
  }

  render()

  return {
    destroy() {
      stage.destroy()
      painter.destroy()
      if (repaintFrame) cancelAnimationFrame(repaintFrame)
    },
  }
}
