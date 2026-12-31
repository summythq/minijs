// Draws a simulation through any Renderer, interpolating positions by alpha
// (0 = previous tick, 1 = current tick). Culls instances outside the view.
//
// Back to front: layers below 0, back tiles, things, front tiles, particles,
// darkness, things that stay on the screen, texts, flash, and the cover while
// rooms change.

import { TICKS_PER_SECOND } from '../config.js'
/** @import { ThingType } from '../catalog.js' */
/** @import { Simulation } from '../simulation.js' */
/** @import { Light, Pose, Renderer } from './renderer.js' */

/** Reused every frame. */
const view = { width: 0, height: 0, camX: 0, camY: 0, alpha: 1, zoom: 1, padX: 0, padY: 0, hovered: -1 }
/** @type {Pose} */
const pose = { angle: 0, scaleX: 1, scaleY: 1, opacity: 1 }
/** @type {Light[]} */
const lights = []
let lightCount = 0

/** How much of its color a glow adds to what is around it. */
const GLOW_STRENGTH = 0.4

/**
 * @param {Renderer} renderer
 * @param {Simulation} sim
 * @param {number} alpha
 */
export function drawWorld(renderer, sim, alpha) {
  const catalog = sim.catalog
  const camera = sim.camera
  const effects = sim.effects
  const viewW = sim.program.game.width
  const viewH = sim.program.game.height
  let camX = camera.prevX + (camera.x - camera.prevX) * alpha
  let camY = camera.prevY + (camera.y - camera.prevY) * alpha
  if (effects.shakeTicks > 0 && !effects.calm) {
    const left = 1 - (effects.shakeTick + alpha) / effects.shakeTicks
    const size = effects.shakeSize * Math.max(0, left) ** 2
    const t = effects.shakeTick + alpha
    camX += Math.sin(t * 2.3) * size
    camY += Math.cos(t * 2.9) * size
  }
  const zoom = effects.zoom
  view.width = viewW
  view.height = viewH
  view.camX = camX
  view.camY = camY
  view.alpha = alpha
  view.zoom = zoom
  // Zoomed out, more of the world shows on every side.
  view.padX = Math.max(0, viewW / zoom - viewW) / 2
  view.padY = Math.max(0, viewH / zoom - viewH) / 2
  view.hovered = catalog.buttonTypes.length > 0 ? sim.buttonUnderPointer() : -1
  lightCount = 0

  renderer.begin(sim.background)
  if (zoom !== 1) renderer.zoom(zoom)
  let tilesDrawn = false
  for (const type of catalog.drawOrder) {
    if (type.scroll === 0 && type.layer >= 0) continue
    if (type.layer >= 0 && !tilesDrawn) {
      tilesDrawn = true
      sim.tiles.draw(renderer, camX, camY, viewW, viewH, false, sim.tickCount, view.padX, view.padY)
    }
    if (type.scroll === 0 && zoom !== 1) {
      renderer.zoom(1)
      drawType(renderer, sim, type)
      renderer.zoom(zoom)
    } else drawType(renderer, sim, type)
  }
  if (!tilesDrawn) sim.tiles.draw(renderer, camX, camY, viewW, viewH, false, sim.tickCount, view.padX, view.padY)
  sim.tiles.draw(renderer, camX, camY, viewW, viewH, true, sim.tickCount, view.padX, view.padY)
  sim.particles.draw(renderer, camX, camY, viewW, viewH, alpha, view.padX, view.padY)
  if (zoom !== 1) renderer.zoom(1)

  if (effects.darkness > 0) renderer.darkness(effects.darkness / 100, lights, lightCount)
  for (let i = 0; i < lightCount; i++) {
    const l = lights[i]
    if (l.color !== '') renderer.light(l.x, l.y, l.radius, l.color, GLOW_STRENGTH)
  }
  for (const type of catalog.drawOrder) if (type.scroll === 0 && type.layer >= 0) drawType(renderer, sim, type)

  for (const slot of sim.text.slots) {
    if (slot.on !== null && slot.on.size > 0) drawThingTexts(renderer, sim, slot)
    if (!slot.visible) continue
    if (slot.centered) renderer.text(slot.text, viewW / 2, viewH / 2, slot.color, 'center', slot.size)
    else renderer.text(slot.text, slot.x, slot.y, slot.color, 'left', slot.size)
  }

  if (effects.flashTicks > 0) {
    const left = 1 - effects.flashTick / effects.flashTicks
    renderer.cover('fade', left * (effects.calm ? 0.15 : 0.85), effects.flashColor, 0, 0)
  }
  if (sim.covered > 0) drawCover(renderer, sim)
  renderer.end()
}

/**
 * @param {Renderer} renderer
 * @param {Simulation} sim
 * @param {ThingType} type
 */
function drawType(renderer, sim, type) {
  const { world, catalog, effects } = sim
  const { alpha, width, height } = view
  const { scroll, repeatsX, repeatsY } = type
  const camX = view.camX * scroll
  const camY = view.camY * scroll
  const padX = scroll === 0 ? 0 : view.padX
  const padY = scroll === 0 ? 0 : view.padY
  const repeats = repeatsX || repeatsY
  const list = world.lists[type.id]
  const count = world.counts[type.id]
  for (let i = 0; i < count; i++) {
    const id = list[i]
    const w = world.w[id]
    const h = world.h[id]
    const px = world.prevX[id]
    const py = world.prevY[id]
    const x = px + (world.x[id] - px) * alpha - camX
    const y = py + (world.y[id] - py) * alpha - camY
    if (type.glow !== null && world.opacity[id] > 0) addLight(x + w / 2, y + h / 2, type.glow, scroll, world.scale[id] / type.scale)
    if (repeats) {
      if (world.opacity[id] === 0) continue
      const startX = repeatsX ? x - Math.ceil((x + padX) / w) * w : x
      const startY = repeatsY ? y - Math.ceil((y + padY) / h) * h : y
      const endX = repeatsX ? width + padX : startX + 1
      const endY = repeatsY ? height + padY : startY + 1
      for (let ty = startY; ty < endY; ty += h) {
        for (let tx = startX; tx < endX; tx += w) drawThing(renderer, sim, type, id, tx, ty, w, h)
      }
      continue
    }
    // Turned things reach further than their box.
    const reach = world.angle[id] === 0 ? 0 : Math.abs(w - h) / 2 + Math.min(w, h) / 4
    if (x + w + reach < -padX || y + h + reach < -padY || x - reach > width + padX || y - reach > height + padY) continue
    if (type.button) {
      if (world.opacity[id] === 0) continue
      const look = catalog.looks[world.look[id]]
      const state = view.hovered === id ? (sim.input.mouse.down[0] === 1 ? 'pressed' : 'hover') : sim.focused === id ? 'focus' : 'normal'
      const clear = world.opacity[id] === 100
      if (!clear) renderer.push(x, y, w, h, still(world.opacity[id] / 100))
      renderer.button(clear ? x : 0, clear ? y : 0, w, h, look.text, look.color, state)
      if (!clear) renderer.pop()
      continue
    }
    if (
      world.angle[id] === 0 &&
      world.prevAngle[id] === 0 &&
      world.opacity[id] === 100 &&
      world.flip[id] === 0 &&
      world.squash[id] === 0 &&
      world.flash[id] === 0
    ) {
      drawThing(renderer, sim, type, id, x, y, w, h)
      continue
    }
    if (world.opacity[id] === 0) continue
    const squash = world.squash[id] / 100
    pose.angle = world.prevAngle[id] + (world.angle[id] - world.prevAngle[id]) * alpha
    pose.scaleX = (1 + squash * 0.7) * (world.flip[id] === 1 ? -1 : 1)
    pose.scaleY = 1 - squash
    pose.opacity = world.opacity[id] / 100
    renderer.push(x, y, w, h, pose)
    drawThing(renderer, sim, type, id, 0, 0, w, h, world.flash[id] > 0 ? effects.colors[world.flashColor[id]] : null)
    renderer.pop()
  }
}

/** @param {number} opacity @returns {Pose} */
function still(opacity) {
  pose.angle = 0
  pose.scaleX = 1
  pose.scaleY = 1
  pose.opacity = opacity
  return pose
}

/**
 * @param {Renderer} renderer
 * @param {Simulation} sim
 * @param {ThingType} type
 * @param {number} id
 * @param {number} x
 * @param {number} y
 * @param {number} w
 * @param {number} h
 * @param {string | null} [flash] All of it in this color. Only at 0, 0.
 */
function drawThing(renderer, sim, type, id, x, y, w, h, flash = null) {
  const world = sim.world
  const anim = world.anim[id]
  const animation = anim >= 0 ? type.animations[anim] : null
  if (animation !== null && animation.frames.length > 0) {
    const frames = animation.frames
    const frame = Math.floor((world.animTicks[id] * animation.fps) / TICKS_PER_SECOND) % frames.length
    if (flash !== null) renderer.silhouette(frames[frame], w, h, flash)
    else renderer.image(frames[frame], x, y, w, h)
    return
  }
  const look = sim.catalog.looks[world.look[id]]
  switch (look.kind) {
    case 'box':
    case 'button':
      renderer.box(x, y, w, h, flash ?? look.color)
      break
    case 'circle':
      renderer.ellipse(x, y, w, h, flash ?? look.color)
      break
    case 'image': {
      const rest = look.image.animations?.[0]
      const image = rest && rest.frames.length > 1 ? rest.frames[Math.floor((world.animTicks[id] * rest.fps) / TICKS_PER_SECOND) % rest.frames.length] : look.image
      if (flash !== null) renderer.silhouette(image, w, h, flash)
      else renderer.image(image, x, y, w, h)
      break
    }
  }
}

/**
 * @param {number} x
 * @param {number} y
 * @param {{ radius: number; color: string | null }} glow
 * @param {number} scroll
 * @param {number} scale
 */
function addLight(x, y, glow, scroll, scale) {
  const zoom = scroll === 0 ? 1 : view.zoom
  const radius = glow.radius * zoom * scale
  const sx = zoom === 1 ? x : (x - view.width / 2) * zoom + view.width / 2
  const sy = zoom === 1 ? y : (y - view.height / 2) * zoom + view.height / 2
  if (sx + radius < 0 || sy + radius < 0 || sx - radius > view.width || sy - radius > view.height) return
  if (lightCount === lights.length) lights.push({ x: 0, y: 0, radius: 0, color: '' })
  const light = lights[lightCount++]
  light.x = sx
  light.y = sy
  light.radius = radius
  light.color = glow.color ?? ''
}

/**
 * `show text ... on enemy`: just above each one.
 * @param {Renderer} renderer
 * @param {Simulation} sim
 * @param {import('../text.js').TextSlot} slot
 */
function drawThingTexts(renderer, sim, slot) {
  const { world, catalog } = sim
  const on = /** @type {Map<number, import('../text.js').ThingText>} */ (slot.on)
  for (const [id, text] of on) {
    if (world.alive[id] !== 1 || world.serial[id] !== text.serial) {
      on.delete(id)
      continue
    }
    const scroll = catalog.types[world.type[id]].scroll
    const zoom = scroll === 0 ? 1 : view.zoom
    const x = world.prevX[id] + (world.x[id] - world.prevX[id]) * view.alpha + world.w[id] / 2 - view.camX * scroll
    const y = world.prevY[id] + (world.y[id] - world.prevY[id]) * view.alpha - view.camY * scroll
    const sx = (x - view.width / 2) * zoom + view.width / 2
    const sy = (y - view.height / 2) * zoom + view.height / 2
    renderer.text(text.text, sx, sy - (slot.size > 0 ? slot.size * 0.6 : 9), text.color, 'center', slot.size)
  }
}

/**
 * @param {Renderer} renderer
 * @param {Simulation} sim
 */
function drawCover(renderer, sim) {
  let x = view.width / 2
  let y = view.height / 2
  // The circle closes around who the camera follows.
  const id = sim.catalog.cameraType >= 0 ? sim.world.first(sim.catalog.cameraType) : -1
  if (id >= 0) {
    x = (sim.world.x[id] + sim.world.w[id] / 2 - view.camX - x) * view.zoom + x
    y = (sim.world.y[id] + sim.world.h[id] / 2 - view.camY - y) * view.zoom + y
  }
  const kind = sim.effects.calm ? 'fade' : sim.coverKind
  renderer.cover(kind, sim.covered, sim.coverColor, Math.max(0, Math.min(view.width, x)), Math.max(0, Math.min(view.height, y)))
}
