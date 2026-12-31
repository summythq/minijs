// `move enemy toward player 1 around walls`. One flood fill from the target gives
// every walker its way there, so a hundred enemies cost the same as one.

/** @import { Catalog } from './catalog.js' */
/** @import { RuleContext } from './lower/context.js' */

const MAX_SIDE = 160
/** Rebuild at least this often, so doors that open are noticed. */
const STALE_TICKS = 20
const MAX_FIELDS = 6

/** @typedef {{ cell: number; tick: number; steps: Int16Array }} Field */

export class Paths {
  /** @type {Field[]} */
  fields = []
  cell = 16
  x = 0
  y = 0
  cols = 0
  rows = 0
  /** @type {Uint8Array} */
  walls = new Uint8Array(0)
  wallsTick = -1
  /** @type {Int32Array} */
  queue = new Int32Array(0)

  /** @param {Catalog} catalog */
  constructor(catalog) {
    this.catalog = catalog
    const maps = catalog.program.maps ?? []
    const roomMaps = (catalog.program.rooms ?? []).flatMap((r) => r.maps)
    this.cell = Math.max(4, maps[0]?.tileW ?? roomMaps[0]?.tileW ?? catalog.data.tilesets[0]?.tileset.tileWidth ?? 16)
  }

  clear() {
    this.fields.length = 0
    this.wallsTick = -1
  }

  /**
   * Which way to walk from one point to reach another: writes a step of at most `amount` to c.px, c.py.
   * Returns false when there is no way.
   * @param {RuleContext} c
   * @param {number} fromX
   * @param {number} fromY
   * @param {number} toX
   * @param {number} toY
   * @param {number} amount
   * @returns {boolean}
   */
  step(c, fromX, fromY, toX, toY, amount) {
    if (this.wallsTick < 0 || c.tick - this.wallsTick >= STALE_TICKS || c.tick < this.wallsTick) this.readWalls(c)
    const s = this.cell
    const col = Math.floor((fromX - this.x) / s)
    const row = Math.floor((fromY - this.y) / s)
    const goalCol = Math.floor((toX - this.x) / s)
    const goalRow = Math.floor((toY - this.y) / s)
    if (!this.inside(col, row) || !this.inside(goalCol, goalRow)) return false
    if (col === goalCol && row === goalRow) {
      const dx = toX - fromX
      const dy = toY - fromY
      const d = Math.hypot(dx, dy)
      const k = d <= amount || d === 0 ? 1 : amount / d
      c.px = dx * k
      c.py = dy * k
      return true
    }
    const steps = this.fieldTo(goalRow * this.cols + goalCol, c.tick).steps
    const at = row * this.cols + col
    let best = steps[at] < 0 ? 32767 : steps[at]
    let dirX = 0
    let dirY = 0
    // The longer way is tried first. By cell, so it never changes its mind inside one.
    const sideways = Math.abs(goalCol - col) > Math.abs(goalRow - row)
    for (let k = 0; k < 4; k++) {
      const across = k < 2 === sideways
      const forward = k % 2 === 0
      const sx = across ? (toX > fromX === forward ? 1 : -1) : 0
      const sy = across ? 0 : toY > fromY === forward ? 1 : -1
      if (!this.inside(col + sx, row + sy)) continue
      const n = steps[at + sy * this.cols + sx]
      if (n >= 0 && n < best) {
        best = n
        dirX = sx
        dirY = sy
      }
    }
    if (dirX === 0 && dirY === 0) return false
    // Line up with the middle of the lane first, so corners don't catch.
    const midX = this.x + (col + 0.5) * s - fromX
    const midY = this.y + (row + 0.5) * s - fromY
    const off = dirX !== 0 ? midY : midX
    const line = Math.sign(off) * Math.min(Math.abs(off), amount)
    const along = amount - Math.abs(line)
    c.px = dirX !== 0 ? dirX * along : line
    c.py = dirX !== 0 ? line : dirY * along
    return true
  }

  /** @param {number} col @param {number} row @private */
  inside(col, row) {
    return col >= 0 && row >= 0 && col < this.cols && row < this.rows
  }

  /**
   * @param {number} cell
   * @param {number} tick
   * @returns {Field}
   * @private
   */
  fieldTo(cell, tick) {
    let field = this.fields.find((f) => f.cell === cell)
    if (field && field.tick === this.wallsTick) return field
    if (!field) {
      if (this.fields.length < MAX_FIELDS) {
        field = { cell, tick, steps: new Int16Array(this.cols * this.rows) }
        this.fields.push(field)
      } else field = this.fields.reduce((a, b) => (a.tick <= b.tick ? a : b))
    }
    field.cell = cell
    field.tick = this.wallsTick
    if (field.steps.length !== this.cols * this.rows) field.steps = new Int16Array(this.cols * this.rows)
    const { cols, rows, walls, queue } = this
    const steps = field.steps.fill(-1)
    steps[cell] = 0
    queue[0] = cell
    let end = 1
    for (let i = 0; i < end; i++) {
      const at = queue[i]
      const next = steps[at] + 1
      const col = at % cols
      const row = (at - col) / cols
      if (col > 0 && steps[at - 1] < 0 && walls[at - 1] === 0) (steps[at - 1] = next), (queue[end++] = at - 1)
      if (col < cols - 1 && steps[at + 1] < 0 && walls[at + 1] === 0) (steps[at + 1] = next), (queue[end++] = at + 1)
      if (row > 0 && steps[at - cols] < 0 && walls[at - cols] === 0) (steps[at - cols] = next), (queue[end++] = at - cols)
      if (row < rows - 1 && steps[at + cols] < 0 && walls[at + cols] === 0) (steps[at + cols] = next), (queue[end++] = at + cols)
    }
    return field
  }

  /** @param {RuleContext} c @private */
  readWalls(c) {
    const { world, catalog, tiles } = c
    const s = this.cell
    let x1 = 0
    let y1 = 0
    let x2 = c.screenWidth
    let y2 = c.screenHeight
    for (const type of catalog.types) {
      if (!type.solid || !type.fixed) continue
      for (let i = 0; i < world.counts[type.id]; i++) {
        const id = world.lists[type.id][i]
        x1 = Math.min(x1, world.x[id])
        y1 = Math.min(y1, world.y[id])
        x2 = Math.max(x2, world.x[id] + world.w[id])
        y2 = Math.max(y2, world.y[id] + world.h[id])
      }
    }
    for (const map of tiles.maps) {
      if (!map.visible) continue
      x1 = Math.min(x1, map.x)
      y1 = Math.min(y1, map.y)
      x2 = Math.max(x2, map.x + map.width * map.tileW)
      y2 = Math.max(y2, map.y + map.height * map.tileH)
    }
    this.x = Math.floor(x1 / s) * s
    this.y = Math.floor(y1 / s) * s
    this.cols = Math.min(MAX_SIDE, Math.ceil((x2 - this.x) / s))
    this.rows = Math.min(MAX_SIDE, Math.ceil((y2 - this.y) / s))
    const size = this.cols * this.rows
    if (this.walls.length !== size) {
      this.walls = new Uint8Array(size)
      this.queue = new Int32Array(size)
    } else this.walls.fill(0)
    this.wallsTick = c.tick
    for (const type of catalog.types) {
      if (!type.solid || !type.fixed || type.fromAbove) continue
      for (let i = 0; i < world.counts[type.id]; i++) {
        const id = world.lists[type.id][i]
        this.block(world.x[id] + world.boxX[id], world.y[id] + world.boxY[id], world.boxW[id], world.boxH[id])
      }
    }
    for (const map of tiles.maps) {
      if (!map.visible) continue
      map.collision.forEach((kind, i) => {
        if (kind !== 1) return
        this.block(map.x + (i % map.width) * map.tileW, map.y + Math.floor(i / map.width) * map.tileH, map.tileW, map.tileH)
      })
    }
  }

  /** @param {number} x @param {number} y @param {number} w @param {number} h @private */
  block(x, y, w, h) {
    const s = this.cell
    const left = Math.max(0, Math.floor((x - this.x + 0.5) / s))
    const top = Math.max(0, Math.floor((y - this.y + 0.5) / s))
    const right = Math.min(this.cols - 1, Math.floor((x + w - this.x - 0.5) / s))
    const bottom = Math.min(this.rows - 1, Math.floor((y + h - this.y - 0.5) / s))
    for (let row = top; row <= bottom; row++) this.walls.fill(1, row * this.cols + left, row * this.cols + right + 1)
  }
}
