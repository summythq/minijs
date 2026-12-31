/** @import { Action, Direction, Expr, TextPart } from '@minijs/lang' */
/** @import { Catalog } from '../catalog.js' */
/** @import { TextLayer } from '../text.js' */
import { flattenActions } from '@minijs/lang'
import { formatNumber } from '../text.js'
/** @import { ActionFn, BoolFn, NumFn, RuleContext } from './context.js' */
/** @import { Script, Step } from '../waits.js' */
import { TICKS_PER_SECOND } from '../config.js'
import { GLOBAL, PICTURE, WORLD_NUMBERS } from '../effects.js'
import { EMIT_WHERE } from '../particles.js'
import { X, Y, readProp, writeProp } from '../props.js'
import { lowerCondition } from './condition.js'
import { GONE, eachTarget } from './context.js'
import { lowerExpr, propCode } from './expr.js'
import { conditionSubject, foundTypes } from './mentions.js'
import { lowerPlace } from './place.js'

/** `repeat` never does more than this at once, so a typo can't freeze the page. */
const MAX_REPEATS = 100_000

/** Text sizes, in internal pixels. The normal one is TEXT_FONT_PX. */
const BIG_TEXT = 20
const HUGE_TEXT = 40

/**
 * @param {Direction} dir
 * @returns {{ horizontal: boolean; sign: number }}
 */
function axisSign(dir) {
  switch (dir) {
    case 'left':
      return { horizontal: true, sign: -1 }
    case 'right':
      return { horizontal: true, sign: 1 }
    case 'up':
      return { horizontal: false, sign: -1 }
    case 'down':
      return { horizontal: false, sign: 1 }
  }
}

/**
 * @param {readonly Action[]} actions
 * @param {Catalog} catalog
 * @param {TextLayer} text
 * @param {boolean} [alone] For lines that run every tick: if they wait, they start over only when they are done.
 * @returns {ActionFn}
 */
export function lowerActions(actions, catalog, text, alone = false) {
  if (flattenActions(actions).some((a) => a.kind === 'wait')) return lowerScript(actions, catalog, text, alone)
  const fns = actions.map((a) => lowerAction(a, catalog, text))
  const n = fns.length
  if (n === 1) return fns[0]
  return (c) => {
    for (let i = 0; i < n; i++) fns[i](c)
  }
}

/** @param {Action} a */
const waits = (a) => flattenActions([a]).some((inner) => inner.kind === 'wait')

/**
 * Actions with a `wait` somewhere in them. See waits.js.
 * @param {readonly Action[]} actions
 * @param {Catalog} catalog
 * @param {TextLayer} text
 * @param {boolean} alone
 * @param {boolean} [forOne] The first `if` already runs once per copy.
 * @returns {ActionFn}
 */
function lowerScript(actions, catalog, text, alone, forOne = false) {
  /** @type {Step[]} */
  const steps = []
  /** @type {Script} */
  const script = { steps, slots: 0, alone }
  /** @param {readonly Action[]} list */
  const add = (list) => {
    for (const a of list) {
      if (!waits(a)) steps.push({ op: 'do', run: lowerAction(a, catalog, text) })
      else if (a.kind === 'wait') steps.push({ op: 'wait', seconds: lowerExpr(a.seconds, catalog) })
      else if (a.kind === 'repeat') {
        const slot = script.slots++
        /** @type {Extract<Step, { op: 'times' }>} */
        const times = { op: 'times', slot, times: lowerExpr(a.times, catalog), end: 0 }
        steps.push(times)
        const first = steps.length
        add(a.body)
        steps.push({ op: 'again', slot, to: first })
        times.end = steps.length
      } else if (a.kind === 'if') {
        const type = conditionSubject(a.condition, catalog)
        const found = foundTypes(a.condition, catalog)
        /** @type {Extract<Step, { op: 'if' }>} */
        const choice = {
          op: 'if',
          type,
          check: lowerCondition(a.condition, catalog),
          enter: found.length > 0 ? (c) => bindFound(c, found) : null,
          each: null,
          otherwise: 0,
          end: 0,
        }
        if (type >= 0 && !(forOne && list === actions)) {
          const one = lowerScript([a], catalog, text, alone, true)
          choice.each = (c) => eachBound(c, type, one)
        }
        steps.push(choice)
        add(a.body)
        /** @type {Extract<Step, { op: 'jump' }>} */
        const past = { op: 'jump', to: 0 }
        steps.push(past)
        choice.otherwise = steps.length
        add(a.otherwise ?? [])
        choice.end = steps.length
        past.to = steps.length
      } else if (a.kind === 'forEach') {
        const type = catalog.typeId(a.thing)
        const body = lowerActions(a.body, catalog, text, alone)
        steps.push({ op: 'do', run: (c) => eachBound(c, type, body) })
      } else steps.push({ op: 'do', run: lowerAction(a, catalog, text) })
    }
  }
  add(actions)
  return (c) => c.waits.start(c, script)
}

/**
 * Run lines once for every copy, with the thing's name meaning that copy.
 * @param {RuleContext} c
 * @param {number} type
 * @param {ActionFn} run
 */
export function eachBound(c, type, run) {
  const world = c.world
  const previous = c.bound[type]
  const list = world.lists[type]
  const count = world.counts[type]
  for (let i = 0; i < count; i++) {
    const id = list[i]
    if (world.removing[id] === 1) continue
    c.bound[type] = id
    run(c)
  }
  c.bound[type] = previous
}

/**
 * After `is touching coin` was true: `coin` means the one it found.
 * @param {RuleContext} c
 * @param {readonly number[]} types
 */
function bindFound(c, types) {
  for (const t of types) if (c.bound[t] === -1) c.bound[t] = c.found[t]
}

/**
 * Check, then act. The names a condition found stay bound while the lines run.
 * @param {import('@minijs/lang').Condition} condition
 * @param {ActionFn} yes
 * @param {ActionFn | null} no
 * @param {Catalog} catalog
 * @returns {ActionFn}
 */
export function checkThen(condition, yes, no, catalog) {
  /** @type {BoolFn} */
  const check = lowerCondition(condition, catalog)
  const found = foundTypes(condition, catalog)
  if (found.length === 0) {
    return (c) => {
      if (check(c)) yes(c)
      else if (no !== null) no(c)
    }
  }
  return (c) => {
    if (!check(c)) {
      if (no !== null) no(c)
      return
    }
    const before = found.map((t) => c.bound[t])
    bindFound(c, found)
    yes(c)
    for (let i = 0; i < found.length; i++) c.bound[found[i]] = before[i]
  }
}

/**
 * Lines about a thing run for every copy, unless the rule is already about one.
 * @param {number} type -1 when they are about no thing.
 * @param {ActionFn} run
 * @returns {ActionFn}
 */
export function perCopy(type, run) {
  if (type < 0) return run
  return (c) => {
    if (c.bound[type] === -1) eachBound(c, type, run)
    else if (c.bound[type] !== GONE) run(c)
  }
}

/**
 * @param {Action} action
 * @param {Catalog} catalog
 * @param {TextLayer} text
 * @returns {ActionFn}
 */
export function lowerAction(action, catalog, text) {
  switch (action.kind) {
    case 'move': {
      const amount = lowerExpr(action.amount, catalog)
      const { horizontal, sign } = axisSign(action.dir)
      return eachTarget(
        catalog.typeId(action.thing),
        horizontal
          ? (c, id) => {
              c.world.mx[id] = c.world.mx[id] + sign * amount(c)
            }
          : (c, id) => {
              c.world.my[id] = c.world.my[id] + sign * amount(c)
            },
      )
    }
    case 'push': {
      const amount = lowerExpr(action.amount, catalog)
      const { horizontal, sign } = axisSign(action.dir)
      return eachTarget(
        catalog.typeId(action.thing),
        horizontal
          ? (c, id) => {
              c.world.vx[id] = c.world.vx[id] + sign * amount(c)
            }
          : (c, id) => {
              c.world.vy[id] = c.world.vy[id] + sign * amount(c)
            },
      )
    }
    case 'halt':
      return eachTarget(catalog.typeId(action.thing), (c, id) => {
        c.world.vx[id] = 0
        c.world.vy[id] = 0
      })
    case 'setVar': {
      const slot = catalog.varId(action.name)
      const value = lowerExpr(action.value, catalog)
      return (c) => {
        c.vars[slot] = value(c)
        c.effects.cancel(GLOBAL, slot)
      }
    }
    case 'addVar': {
      const slot = catalog.varId(action.name)
      const amount = lowerExpr(action.amount, catalog)
      return (c) => {
        c.vars[slot] = c.vars[slot] + amount(c)
      }
    }
    case 'subtractVar': {
      const slot = catalog.varId(action.name)
      const amount = lowerExpr(action.amount, catalog)
      return (c) => {
        c.vars[slot] = c.vars[slot] - amount(c)
      }
    }
    case 'setProp':
      return lowerSetProp(
        catalog.typeId(action.thing),
        propCode(catalog, action.thing, action.prop),
        lowerExpr(action.value, catalog),
      )
    case 'make': {
      const t = catalog.typeId(action.thing)
      const body = action.body && action.body.length > 0 ? lowerActions(action.body, catalog, text) : null
      if (action.on === undefined && body === null) {
        const x = lowerExpr(/** @type {Expr} */ (action.x), catalog)
        const y = lowerExpr(/** @type {Expr} */ (action.y), catalog)
        return (c) => c.world.queueSpawn(t, x(c), y(c), c.tick === 0 && !c.inRoom)
      }
      const place = lowerPlace(action.on ?? { kind: 'point', x: /** @type {Expr} */ (action.x), y: /** @type {Expr} */ (action.y) }, catalog)
      const middle = action.on !== undefined
      const type = catalog.types[t]
      return (c) => {
        if (!place(c, -1)) return
        const id = c.world.spawnSoon(t, c.px - (middle ? type.width / 2 : 0), c.py - (middle ? type.height / 2 : 0))
        if (id < 0) {
          c.control.tooMany()
          return
        }
        c.world.keep[id] = c.tick === 0 && !c.inRoom ? 1 : 0
        if (body === null) return
        // Under `make bullet`, `bullet` is the new one.
        const previous = c.bound[t]
        c.bound[t] = id
        body(c)
        c.bound[t] = previous
      }
    }
    case 'remove':
      return eachTarget(catalog.typeId(action.thing), (c, id) => c.world.queueRemove(id))
    case 'changeLook': {
      const look = catalog.lookId(action.look)
      return eachTarget(catalog.typeId(action.thing), (c, id) => {
        c.world.look[id] = look
        c.world.anim[id] = -1
      })
    }
    case 'playAnimation': {
      const t = catalog.typeId(action.thing)
      const animation = catalog.animationId(t, action.animation, action.loc)
      return eachTarget(t, (c, id) => {
        c.world.animHeld[id] = 1
        if (c.world.anim[id] === animation) return
        c.world.anim[id] = animation
        c.world.animTicks[id] = 0
      })
    }
    case 'stopAnimation':
      return eachTarget(catalog.typeId(action.thing), (c, id) => {
        c.world.animHeld[id] = 0
        c.world.anim[id] = -1
      })
    case 'log':
      return lowerLog(action.parts, catalog)
    case 'showText':
      return lowerShowText(action, catalog, text)
    case 'playSound':
      return lowerPlaySound(action, catalog)
    case 'playMusic': {
      const name = action.name
      return (c) => c.audio.playMusic(name)
    }
    case 'stopMusic':
      return (c) => c.audio.stopMusic()
    case 'setVolume': {
      const value = lowerExpr(action.value, catalog)
      const channel = action.channel
      return (c) => c.audio.setVolume(channel, Math.max(0, Math.min(100, value(c))) / 100)
    }
    case 'burst': {
      const effect = catalog.particleIds.get(action.name) ?? 0
      if (!catalog.particleIds.has(action.name)) return () => {}
      if (action.thing !== null) {
        return eachTarget(catalog.typeId(action.thing), (c, id) => {
          c.particles.burst(effect, c.world.x[id] + c.world.w[id] / 2, c.world.y[id] + c.world.h[id] / 2)
        })
      }
      const x = lowerExpr(/** @type {import('@minijs/lang').Expr} */ (action.x), catalog)
      const y = lowerExpr(/** @type {import('@minijs/lang').Expr} */ (action.y), catalog)
      return (c) => c.particles.burst(effect, x(c), y(c))
    }
    case 'startParticles': {
      const effect = catalog.particleIds.get(action.name) ?? 0
      if (!catalog.particleIds.has(action.name)) return () => {}
      if (action.where === 'thing') {
        return eachTarget(catalog.typeId(/** @type {string} */ (action.thing)), (c, id) => {
          c.particles.start(effect, EMIT_WHERE.thing, id, 0, 0, c.tick === 0 && !c.inRoom)
        })
      }
      if (action.where === 'screen') return (c) => c.particles.start(effect, EMIT_WHERE.screen, -1, 0, 0, c.tick === 0 && !c.inRoom)
      const x = lowerExpr(/** @type {import('@minijs/lang').Expr} */ (action.x), catalog)
      const y = lowerExpr(/** @type {import('@minijs/lang').Expr} */ (action.y), catalog)
      return (c) => c.particles.start(effect, EMIT_WHERE.point, -1, x(c), y(c), c.tick === 0 && !c.inRoom)
    }
    case 'stopParticles': {
      const effect = catalog.particleIds.get(action.name) ?? 0
      if (!catalog.particleIds.has(action.name)) return () => {}
      if (action.thing === null) return (c) => c.particles.stop(effect, -1)
      return eachTarget(catalog.typeId(action.thing), (c, id) => c.particles.stop(effect, id))
    }
    case 'setState': {
      const state = catalog.stateId(action.thing, action.state)
      const m = catalog.machineIndex(action.thing)
      if (action.thing === null) {
        return (c) => {
          const machine = c.machines.machines[m]
          if (machine.gameState !== state) machine.go(c, -1, state)
        }
      }
      return eachTarget(catalog.typeId(action.thing), (c, id) => {
        if (c.world.state[id] !== state) c.machines.machines[m].go(c, id, state)
      })
    }
    case 'setTile': {
      if (action.tile !== null) catalog.tileNameId(action.tile, action.loc)
      const name = action.tile
      if (action.x === null || action.y === null) {
        // `the tile`: the one this rule touched.
        return (c) => {
          if (c.hitMap < 0) return
          const map = c.tiles.maps[c.hitMap]
          const id = name === null ? -1 : (map.idByName.get(name) ?? -2)
          if (id !== -2) c.tiles.setCell(c.hitMap, c.hitLayer, c.hitCol, c.hitRow, id)
        }
      }
      const x = lowerExpr(action.x, catalog)
      const y = lowerExpr(action.y, catalog)
      return (c) => c.tiles.setAt(x(c), y(c), name)
    }
    case 'showTilemap': {
      const name = action.name
      const show = action.show
      return (c) => {
        const index = c.tiles.mapIndex(name)
        if (index >= 0) c.tiles.setVisible(index, show)
      }
    }
    case 'switchTilemap': {
      const name = action.name
      return (c) => c.control.switchTilemap(name)
    }
    case 'stopGame':
      return (c) => c.control.stop()
    case 'restartGame':
      return (c) => c.control.restart()
    case 'if': {
      const body = lowerActions(action.body, catalog, text)
      const otherwise = action.otherwise ? lowerActions(action.otherwise, catalog, text) : null
      return perCopy(conditionSubject(action.condition, catalog), checkThen(action.condition, body, otherwise, catalog))
    }
    case 'repeat': {
      const times = lowerExpr(action.times, catalog)
      const body = lowerActions(action.body, catalog, text)
      return (c) => {
        const n = Math.min(MAX_REPEATS, Math.floor(times(c)))
        for (let i = 0; i < n; i++) body(c)
      }
    }
    case 'forEach': {
      const t = catalog.typeId(action.thing)
      const body = lowerActions(action.body, catalog, text)
      return (c) => eachBound(c, t, body)
    }
    case 'wait':
      // Lists that wait are built by lowerScript.
      return () => {}
    case 'addProp': {
      const code = propCode(catalog, action.thing, action.prop)
      const amount = lowerExpr(action.amount, catalog)
      const sign = action.sign
      return lowerSetProp(catalog.typeId(action.thing), code, (c) => {
        const id = c.resolve(catalog.typeId(action.thing))
        return readProp(c.world, id, code) + sign * amount(c)
      })
    }
    case 'setOver': {
      const value = lowerExpr(action.value, catalog)
      const seconds = lowerExpr(action.over.seconds, catalog)
      const { relative } = action
      const { ease } = action.over
      if (action.thing === null) {
        const slot = catalog.varId(action.prop)
        return (c) => c.effects.change(c.world, c.vars, GLOBAL, slot, value(c), relative, seconds(c), ease)
      }
      const code = propCode(catalog, action.thing, action.prop)
      return eachTarget(catalog.typeId(action.thing), (c, id) => {
        c.effects.change(c.world, c.vars, id, code, value(c), relative, seconds(c), ease)
      })
    }
    case 'aim': {
      const place = lowerPlace(action.place, catalog)
      const point = action.place.kind === 'point'
      const amount = lowerExpr(action.amount, catalog)
      const { away, aroundWalls } = action
      const push = action.how === 'push'
      return eachTarget(catalog.typeId(action.thing), (c, id) => {
        if (!place(c, id)) return
        const world = c.world
        // A position is where its corner goes, like in `starts at`. Things meet in the middle.
        const x = world.x[id] + (point ? 0 : world.w[id] / 2)
        const y = world.y[id] + (point ? 0 : world.h[id] / 2)
        const toX = c.px
        const toY = c.py
        const dx = toX - x
        const dy = toY - y
        const d = Math.hypot(dx, dy)
        const n = amount(c)
        if (d < 1e-6) return
        if (aroundWalls) {
          const half = point ? world.w[id] / 2 : 0
          const halfH = point ? world.h[id] / 2 : 0
          if (!c.paths.step(c, x + half, y + halfH, toX + half, toY + halfH, n)) return
          world.mx[id] += c.px
          world.my[id] += c.py
          return
        }
        const k = away ? -n / d : push ? n / d : Math.min(1, n / d)
        if (push) {
          world.vx[id] += dx * k
          world.vy[id] += dy * k
        } else {
          world.mx[id] += dx * k
          world.my[id] += dy * k
        }
      })
    }
    case 'forward': {
      const amount = lowerExpr(action.amount, catalog)
      const sign = action.back ? -1 : 1
      const push = action.how === 'push'
      return eachTarget(catalog.typeId(action.thing), (c, id) => {
        const world = c.world
        const n = amount(c) * sign
        const angle = (world.angle[id] * Math.PI) / 180
        const dx = Math.cos(angle) * n * (world.flip[id] === 1 ? -1 : 1)
        const dy = -Math.sin(angle) * n
        if (push) {
          world.vx[id] += dx
          world.vy[id] += dy
        } else {
          world.mx[id] += dx
          world.my[id] += dy
        }
      })
    }
    case 'pointAt': {
      const place = lowerPlace(action.place, catalog)
      return eachTarget(catalog.typeId(action.thing), (c, id) => {
        if (!place(c, id)) return
        const world = c.world
        const dx = c.px - (world.x[id] + world.w[id] / 2)
        const dy = c.py - (world.y[id] + world.h[id] / 2)
        if (dx === 0 && dy === 0) return
        const angle = (Math.atan2(-dy, dx) * 180) / Math.PI
        // Drawing takes the short way there.
        world.prevAngle[id] = angle - ((((angle - world.prevAngle[id]) % 360) + 540) % 360) + 180
        world.angle[id] = angle
      })
    }
    case 'turn': {
      const amount = lowerExpr(action.amount, catalog)
      const sign = action.sign
      return eachTarget(catalog.typeId(action.thing), (c, id) => {
        c.world.angle[id] += sign * amount(c)
      })
    }
    case 'turnAround':
      return eachTarget(catalog.typeId(action.thing), (c, id) => {
        c.world.vx[id] = -c.world.vx[id]
        c.world.flip[id] = 1 - c.world.flip[id]
      })
    case 'face': {
      const to = action.to
      return eachTarget(catalog.typeId(action.thing), (c, id) => {
        c.world.flip[id] = to === 'left' ? 1 : to === 'right' ? 0 : 1 - c.world.flip[id]
      })
    }
    case 'glide': {
      const place = lowerPlace(action.place, catalog)
      const point = action.place.kind === 'point'
      const seconds = lowerExpr(action.over.seconds, catalog)
      const ease = action.over.ease
      return eachTarget(catalog.typeId(action.thing), (c, id) => {
        if (!place(c, id)) return
        const x = c.px - (point ? 0 : c.world.w[id] / 2)
        const y = c.py - (point ? 0 : c.world.h[id] / 2)
        const time = seconds(c)
        c.effects.change(c.world, c.vars, id, X, x, 0, time, ease)
        c.effects.change(c.world, c.vars, id, Y, y, 0, time, ease)
      })
    }
    case 'squash': {
      const amount = lowerExpr(action.amount, catalog)
      const sign = action.stretch ? -1 : 1
      return eachTarget(catalog.typeId(action.thing), (c, id) => {
        c.world.squash[id] = sign * Math.max(0, Math.min(90, amount(c)))
        c.world.squashV[id] = 0
        c.effects.busy = true
      })
    }
    case 'shake': {
      const amount = lowerExpr(action.amount, catalog)
      const seconds = action.seconds ? lowerExpr(action.seconds, catalog) : () => 0.4
      return (c) => c.effects.shake(amount(c), seconds(c))
    }
    case 'flash': {
      const color = action.color
      const seconds = action.seconds ? lowerExpr(action.seconds, catalog) : () => 0.12
      if (action.thing === null) return (c) => c.effects.flash(color, seconds(c))
      return eachTarget(catalog.typeId(action.thing), (c, id) => {
        c.world.flash[id] = Math.max(1, Math.round(seconds(c) * TICKS_PER_SECOND))
        c.world.flashColor[id] = c.effects.colorId(color)
        c.effects.busy = true
      })
    }
    case 'setWorld': {
      const index = WORLD_NUMBERS.indexOf(action.name)
      const value = lowerExpr(action.value, catalog)
      if (action.over === null) {
        return (c) => {
          c.effects.cancel(PICTURE, index)
          c.effects.writeWorld(index, value(c))
        }
      }
      const seconds = lowerExpr(action.over.seconds, catalog)
      const ease = action.over.ease
      return (c) => c.effects.change(c.world, c.vars, PICTURE, index, value(c), 0, seconds(c), ease)
    }
    case 'pause': {
      const on = action.on
      const seconds = action.seconds ? lowerExpr(action.seconds, catalog) : null
      return (c) => c.control.pause(on, seconds === null ? 0 : seconds(c))
    }
    case 'edges': {
      const how = action.wrap ? 2 : 1
      return eachTarget(catalog.typeId(action.thing), (c, id) => {
        c.world.edge[id] = how
      })
    }
    case 'hideText': {
      if (action.thing === null) return (c) => c.text.hide(0, c.text.slots.length)
      return eachTarget(catalog.typeId(action.thing), (c, id) => {
        for (const slot of c.text.slots) slot.on?.delete(id)
      })
    }
    case 'goToRoom': {
      const room = action.room === null ? -1 : catalog.roomId(action.room)
      const { again, cover, color } = action
      return (c) => c.control.goToRoom(room, again, cover, color)
    }
  }
}

/**
 * @param {Extract<Action, { kind: 'playSound' }>} action
 * @param {Catalog} catalog
 * @returns {ActionFn}
 */
function lowerPlaySound(action, catalog) {
  const name = action.name
  const volume = action.volume ? lowerExpr(action.volume, catalog) : null
  const pitch = action.pitch ? lowerExpr(action.pitch, catalog) : null
  const from = action.from === null ? -1 : catalog.typeId(action.from)
  return (c) => {
    const v = volume === null ? 1 : Math.max(0, volume(c)) / 100
    const p = pitch === null ? 1 : Math.max(1, pitch(c)) / 100
    if (from < 0) {
      c.audio.playSound(name, v, p, 0)
      return
    }
    // Far-off things sound quieter, and come from their side of the screen.
    const id = c.resolve(from)
    if (id < 0) {
      c.audio.playSound(name, v, p, 0)
      return
    }
    const dx = c.world.x[id] + c.world.w[id] / 2 - (c.camera.x + c.screenWidth / 2)
    const dy = c.world.y[id] + c.world.h[id] / 2 - (c.camera.y + c.screenHeight / 2)
    const reach = Math.max(c.screenWidth, c.screenHeight)
    const distance = Math.min(1, Math.hypot(dx, dy) / (reach * 1.25))
    const pan = Math.max(-1, Math.min(1, dx / (c.screenWidth / 2)))
    c.audio.playSound(name, v * (1 - distance), p, pan * 0.8)
  }
}

/**
 * @param {number} t
 * @param {number} code
 * @param {NumFn} value
 * @returns {ActionFn}
 */
function lowerSetProp(t, code, value) {
  switch (code) {
    case X:
      // Teleports snap: previous position follows so rendering does not smear.
      return eachTarget(t, (c, id) => {
        const v = value(c)
        c.world.x[id] = v
        c.world.prevX[id] = v
        c.effects.cancel(id, X)
      })
    case Y:
      return eachTarget(t, (c, id) => {
        const v = value(c)
        c.world.y[id] = v
        c.world.prevY[id] = v
        c.effects.cancel(id, Y)
      })
    default:
      return eachTarget(t, (c, id) => {
        writeProp(c.world, id, code, value(c))
        c.effects.cancel(id, code)
      })
  }
}

/**
 * @param {Extract<Action, { kind: 'showText' }>} action
 * @param {Catalog} catalog
 * @param {TextLayer} text
 * @returns {ActionFn}
 */
function lowerShowText(action, catalog, text) {
  const { parts, at, color } = action
  /** @type {string[]} */
  const literals = []
  /** @type {NumFn[]} */
  const values = []
  // Normalize to: literal0 value0 literal1 value1 ... literalN
  let pending = ''
  for (const part of parts) {
    if (part.kind === 'literal') {
      pending += part.text
    } else {
      literals.push(pending)
      pending = ''
      values.push(lowerExpr(part.expr, catalog))
    }
  }
  literals.push(pending)

  const slotIndex = text.addSlot(values.length)
  const x = at ? lowerExpr(at.x, catalog) : null
  const y = at ? lowerExpr(at.y, catalog) : null
  const valueCount = values.length
  const seconds = action.seconds ? lowerExpr(action.seconds, catalog) : null
  text.slots[slotIndex].size = action.size === 'huge' ? HUGE_TEXT : action.size === 'big' ? BIG_TEXT : 0
  /** @param {RuleContext} c */
  const ticks = (c) => (seconds === null ? 0 : Math.max(1, Math.round(seconds(c) * TICKS_PER_SECOND)))

  if (action.on !== undefined) {
    text.slots[slotIndex].on = new Map()
    return eachTarget(catalog.typeId(action.on), (c, id) => {
      const on = /** @type {Map<number, import('../text.js').ThingText>} */ (c.text.slots[slotIndex].on)
      let s = literals[0]
      for (let i = 0; i < valueCount; i++) s += formatNumber(values[i](c)) + literals[i + 1]
      const old = on.get(id)
      if (old) Object.assign(old, { serial: c.world.serial[id], text: s, ticks: ticks(c) })
      else on.set(id, { serial: c.world.serial[id], text: s, color, ticks: ticks(c) })
    })
  }

  return (c) => {
    const slot = c.text.slots[slotIndex]
    let changed = !slot.visible
    for (let i = 0; i < valueCount; i++) {
      const v = values[i](c)
      if (v !== slot.values[i]) {
        slot.values[i] = v
        changed = true
      }
    }
    if (changed) {
      let s = literals[0]
      for (let i = 0; i < valueCount; i++) s += formatNumber(slot.values[i]) + literals[i + 1]
      slot.text = s
    }
    slot.visible = true
    slot.color = color
    slot.ticks = ticks(c)
    if (x !== null && y !== null) {
      slot.centered = false
      slot.x = x(c)
      slot.y = y(c)
    } else {
      slot.centered = true
    }
  }
}

/**
 * `log "..."`: builds the line and hands it to the host (the playground console).
 * Allocates a string per run, which is fine for a debugging tool.
 * @param {TextPart[]} parts
 * @param {Catalog} catalog
 * @returns {ActionFn}
 */
function lowerLog(parts, catalog) {
  const pieces = parts.map((p) => (p.kind === 'literal' ? p.text : lowerExpr(p.expr, catalog)))
  return (c) => {
    let s = ''
    for (const piece of pieces) s += typeof piece === 'string' ? piece : formatNumber(piece(c))
    c.control.log(s)
  }
}
