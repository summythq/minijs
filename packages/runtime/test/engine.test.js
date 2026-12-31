// The newer half of the language, running for real: rooms, waiting, timed changes,
// numbers on things, choices, aiming, bodies, light, buttons and saved numbers.
import { compile } from '@minijs/lang'
import { describe, expect, it } from 'vitest'
import { StaticAssetLoader } from '../src/assets.js'
import { ManualInput } from '../src/input.js'
import { drawWorld } from '../src/render/draw-world.js'
import { RecordingRenderer } from '../src/render/renderer.js'
import { MemorySaves } from '../src/saves.js'
import { Simulation } from '../src/simulation.js'

/**
 * @param {string} source
 * @param {object} [options]
 */
async function game(source, options = {}) {
  const { program, errors } = compile(source)
  expect(errors).toEqual([])
  const input = new ManualInput()
  /** @type {string[]} */
  const problems = []
  const sim = await Simulation.create(/** @type {any} */ (program), {
    input,
    assets: new StaticAssetLoader({}, {}),
    onError: (e) => problems.push(e.message),
    random: () => 0.5,
    ...options,
  })
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) sim.tick()
  }
  const value = (name) => sim.vars[sim.catalog.varId(name)]
  const ids = (name) => {
    const t = sim.catalog.typeId(name)
    return Array.from(sim.world.lists[t].slice(0, sim.world.counts[t]))
  }
  const id = (name) => ids(name)[0]
  const own = (thing, name, i = 0) => {
    const k = sim.catalog.types[sim.catalog.typeId(thing)].numberIds.get(name)
    return sim.world.numbers[ids(thing)[i] * sim.world.numberCount + k]
  }
  const press = (key) => {
    input.keyDown(key)
    step()
    input.keyUp(key)
  }
  const click = (x, y) => {
    input.pointerDown(x, y)
    step()
    input.pointerUp('left')
    step()
  }
  const draw = () => {
    const r = new RecordingRenderer()
    drawWorld(r, sim, 1)
    return r.calls
  }
  const texts = () => draw().filter((c) => c.op === 'text').map((c) => c.text)
  return { sim, w: sim.world, world: () => sim.world, input, step, value, id, ids, own, press, click, draw, texts, problems }
}

const FLOOR = `thing ground
  looks like green box 400 by 10
  solid
  fixed
  starts at 0, 100
`

describe('numbers on things', () => {
  it('gives every copy its own', async () => {
    const g = await game(`score starts at 0
thing bat
  looks like red box 10 by 10
  has health 3
  starts at 0, 0
  starts at 50, 0
thing player
  looks like blue box 10 by 10
  starts at 50, 0
when player touches bat
  subtract 1 from bat health
when bat health is below 3
  add 1 to score`)
    g.step(1)
    expect(g.own('bat', 'health', 0)).toBe(3)
    expect(g.own('bat', 'health', 1)).toBe(2)
    g.step(2)
    expect(g.value('score')).toBe(1)
  })

  it('starts a rule once for each copy that gets there', async () => {
    const g = await game(`thing bat
  looks like red box 10 by 10
  has health 2
  starts at 0, 0
  starts at 50, 0
  starts at 90, 0
when every 0.1 seconds
  subtract 1 from bat health
when bat health is below 1
  remove bat`)
    g.step(14)
    expect(g.ids('bat').length).toBe(0)
  })

  it('notices changes', async () => {
    const g = await game(`score starts at 0
seen starts at 0
hurt starts at 0
thing bat
  looks like red box 10 by 10
  has health 2
  starts at 0, 0
  starts at 50, 0
after 0.1 seconds
  add 5 to score
after 0.2 seconds
  subtract 1 from bat health
when score changes
  add 1 to seen
when bat health changes
  add 1 to hurt`.replace(/^after/gm, 'when after'))
    g.step(30)
    expect([g.value('seen'), g.value('hurt')]).toEqual([1, 2])
  })
})

describe('choices and loops', () => {
  it('asks an if once for every copy', async () => {
    const g = await game(`low starts at 0
high starts at 0
middle starts at 0
thing coin
  looks like gold box 4 by 4
  starts at 10, 0
  starts at 50, 0
  starts at 90, 0
when game starts
  if coin x is below 20
    add 1 to low
  otherwise if coin x is above 80
    add 1 to high
  otherwise
    add 1 to middle
    set coin y to 33`)
    g.step()
    expect([g.value('low'), g.value('middle'), g.value('high')]).toEqual([1, 1, 1])
    expect(g.ids('coin').map((i) => g.w.y[i])).toEqual([0, 33, 0])
  })

  it('repeats, and goes over each', async () => {
    const g = await game(`n starts at 0
total starts at 0
thing coin
  looks like gold box 4 by 4
  starts at 10, 0
  starts at 50, 0
when game starts
  repeat 5 times
    add 2 to n
  for each coin
    add coin x to total`)
    g.step()
    expect([g.value('n'), g.value('total')]).toEqual([10, 60])
  })

  it('knows which one it is touching', async () => {
    const g = await game(`thing coin
  looks like gold box 4 by 4
  starts at 10, 0
  starts at 50, 0
thing player
  looks like red box 4 by 4
  starts at 50, 0
always
  if player is touching coin
    remove coin`)
    g.step(3)
    expect(g.ids('coin').map((i) => g.w.x[i])).toEqual([10])
  })

  it('tells two of the same thing apart', async () => {
    const g = await game(`thing ball
  looks like red box 10 by 10
  starts at 0, 0
  starts at 5, 0
when ball touches ball
  set ball y to 20
  set other ball y to 40`)
    g.step(1)
    expect(g.ids('ball').map((i) => g.w.y[i]).sort()).toEqual([20, 40])
  })

  it('compares and picks', async () => {
    const g = await game(`a starts at 7
hits starts at 0
b starts at 0
c starts at 0
d starts at 0
e starts at 0
when game starts
  if a is at least 7 and a is at most 7
    add 1 to hits
  if a is between 3 and 7
    add 1 to hits
  if a is between 8 and 9
    add 100 to hits
  if chance 60
    add 1 to hits
  if chance 40
    add 100 to hits
  set b to bigger of a, 10
  set c to smaller of a, 10
  set d to remainder of a / 4
  set e to rounded 2.6`)
    g.step()
    expect(['hits', 'b', 'c', 'd', 'e'].map(g.value)).toEqual([3, 10, 7, 3, 3])
  })

  it('runs while something is true', async () => {
    const g = await game(`fuel starts at 5
while fuel is above 0
  subtract 1 from fuel`)
    g.step(20)
    expect(g.value('fuel')).toBe(0)
  })
})

describe('waiting', () => {
  it('goes on later', async () => {
    const g = await game(`n starts at 0
when game starts
  set n to 1
  wait 0.5 seconds
  set n to 2
  wait 0.5 seconds
  set n to 3`)
    g.step()
    expect(g.value('n')).toBe(1)
    g.step(29)
    expect(g.value('n')).toBe(1)
    g.step()
    expect(g.value('n')).toBe(2)
    g.step(30)
    expect(g.value('n')).toBe(3)
  })

  it('waits inside repeat and if, for every copy on its own', async () => {
    const g = await game(`n starts at 0
thing bat
  looks like red box 4 by 4
  starts at 0, 0
  starts at 50, 0
when game starts
  repeat 3 times
    add 1 to n
    wait 0.1 seconds
  if bat x is above 10
    wait 0.1 seconds
    set bat y to 9
  otherwise
    wait 0.2 seconds
    set bat y to 5`)
    g.step(1)
    expect(g.value('n')).toBe(1)
    g.step(6)
    expect(g.value('n')).toBe(2)
    g.step(60)
    expect(g.value('n')).toBe(3)
    expect(g.ids('bat').map((i) => g.w.y[i])).toEqual([5, 9])
  })

  it('remembers who it was about, and forgets the ones that are gone', async () => {
    const g = await game(`thing coin
  looks like gold box 4 by 4
  starts at 10, 0
  starts at 50, 0
  starts at 90, 0
thing player
  looks like red box 4 by 4
  starts at 50, 0
when player touches coin
  set coin y to 1
  wait 0.2 seconds
  remove coin
  wait 0.2 seconds
  set coin x to 500`)
    g.step(40)
    expect(g.ids('coin').map((i) => g.w.x[i])).toEqual([10, 90])
  })

  it('does not pile up in always', async () => {
    const g = await game(`n starts at 0
always
  add 1 to n
  wait 0.5 seconds`)
    g.step(61)
    expect(g.value('n')).toBeLessThanOrEqual(3)
    expect(g.sim.waits.tasks.length).toBe(1)
  })
})

describe('changes over time', () => {
  it('moves, grows, turns, fades and counts', async () => {
    const g = await game(`score starts at 0
thing box
  looks like red box 10 by 10
  starts at 0, 0
when game starts
  glide box to 100, 40 over 1 second steadily
  set box scale to 3 over 1 second
  turn box to 90 over 1 second
  fade box to 50 over 1 second
  add 60 to score over 1 second steadily`)
    g.step(31)
    expect(g.value('score')).toBeCloseTo(30, 0)
    g.step(40)
    const i = g.id('box')
    expect(g.w.w[i]).toBe(30)
    expect([g.w.angle[i], g.w.opacity[i], g.value('score')]).toEqual([90, 50, 60])
  })

  it('glides to where it should', async () => {
    const g = await game(`thing box
  looks like red box 10 by 10
  starts at 0, 0
always
  glide box to 100, 40 over 0.5 seconds bouncily`)
    g.step(40)
    expect([g.w.x[g.id('box')], g.w.y[g.id('box')]]).toEqual([100, 40])
  })

  it('turns the short way', async () => {
    const g = await game(`thing box
  looks like red box 10 by 10
  angle 350
  starts at 0, 0
when game starts
  turn box to 10 over 0.5 seconds steadily`)
    g.step(16)
    expect(g.w.angle[g.id('box')]).toBeCloseTo(360, 0)
  })

  it('a plain set wins', async () => {
    const g = await game(`thing box
  looks like red box 10 by 10
  starts at 0, 0
when game starts
  set box x to 100 over 1 second
when after 0.5 seconds
  set box x to 7`)
    g.step(90)
    expect(g.w.x[g.id('box')]).toBe(7)
  })
})

describe('aiming', () => {
  it('moves toward without overshooting, and away', async () => {
    const g = await game(`thing player
  looks like red box 10 by 10
  starts at 100, 0
thing bat
  looks like red box 10 by 10
  starts at 0, 0
thing cat
  looks like red box 10 by 10
  starts at 80, 0
always
  move bat toward player 7
  move cat away from player 1`)
    g.step(60)
    expect(g.w.x[g.id('bat')]).toBeCloseTo(100)
    expect(g.w.x[g.id('cat')]).toBeCloseTo(20)
  })

  it('finds the nearest, measures and points', async () => {
    const g = await game(`far starts at 0
tilt starts at 0
thing player
  looks like red box 10 by 10
  starts at 100, 0
  starts at 0, 50
thing bat
  looks like red box 10 by 10
  starts at 0, 100
when game starts
  point bat at the nearest player
  set far to distance from bat to nearest player
  set tilt to angle from bat to 0, 0`)
    g.step()
    expect(g.w.angle[g.id('bat')]).toBeCloseTo(90)
    expect(g.value('far')).toBeCloseTo(50)
    expect(g.value('tilt')).toBeGreaterThan(90)
  })

  it('goes forward where it points, and mirrored when it faces left', async () => {
    const g = await game(`thing ship
  looks like red box 10 by 10
  angle 90
  starts at 0, 100
thing bug
  looks like red box 10 by 10
  starts at 100, 0
when game starts
  face bug left
always
  move ship forward 2
  move bug forward 1`)
    g.step(10)
    expect(g.w.y[g.id('ship')]).toBeCloseTo(80)
    expect(g.w.x[g.id('bug')]).toBeCloseTo(90)
  })

  it('walks around walls', async () => {
    const g = await game(`game
  size 160 by 96
map
  "#.........."
  "#...#......"
  "#.b.#...p.."
  "#...#......"
  "#...#......"
  "#" is wall
  "b" is bat
  "p" is player
thing wall
  looks like gray box 16 by 16
  solid
  fixed
thing player
  looks like red box 12 by 12
thing bat
  looks like red box 12 by 12
  solid
always
  move bat toward player 1 around walls`)
    g.step(400)
    const b = g.id('bat')
    const p = g.id('player')
    expect(Math.hypot(g.w.x[b] - g.w.x[p], g.w.y[b] - g.w.y[p])).toBeLessThan(2)
  })

  it('points a new thing before it flies', async () => {
    const g = await game(`thing player
  looks like red box 10 by 10
  starts at 50, 50
thing bullet
  looks like red box 2 by 2
  has power 1
when space key is pressed
  make bullet at player
    set bullet power to 5
    push bullet right 3`)
    g.press('space')
    expect(g.own('bullet', 'power')).toBe(5)
    expect(g.w.x[g.id('bullet')]).toBe(54)
    g.step(2)
    expect(g.w.x[g.id('bullet')]).toBe(60)
  })
})

describe('bodies', () => {
  it('bounces and comes to rest', async () => {
    const g = await game(`game
  gravity 0.5
${FLOOR}
landings starts at 0
thing ball
  looks like red circle 5
  falls
  bounces 60%
  starts at 50, 0
when ball lands
  add 1 to landings`)
    let highest = 100
    let hit = false
    for (let i = 0; i < 400; i++) {
      g.step()
      if (g.w.onGround[g.id('ball')]) hit = true
      if (hit) highest = Math.min(highest, g.w.y[g.id('ball')])
    }
    expect(highest).toBeGreaterThan(40)
    expect(highest).toBeLessThan(80)
    expect(g.w.y[g.id('ball')]).toBeCloseTo(90)
    expect(g.value('landings')).toBeGreaterThan(2)
    expect(g.value('landings')).toBeLessThan(12)
  })

  it('lands once, and not when it starts on the ground', async () => {
    const g = await game(`game
  gravity 0.5
${FLOOR}
n starts at 0
thing box
  looks like red box 10 by 10
  solid
  falls
  starts at 50, 90
  starts at 80, 50
when box lands
  add 1 to n`)
    g.step(60)
    expect(g.value('n')).toBe(1)
  })

  it('jumps up through a ledge and stands on it', async () => {
    const g = await game(`game
  gravity 0.5
${FLOOR}
thing ledge
  looks like brown box 60 by 6
  solid from above
  fixed
  starts at 30, 60
thing box
  looks like red box 10 by 10
  solid
  falls
  starts at 50, 90
when space key is pressed and box is on the ground
  push box up 9`)
    g.step(5)
    g.press('space')
    g.step(80)
    expect(g.w.y[g.id('box')]).toBeCloseTo(50)
  })

  it('rides a platform', async () => {
    const g = await game(`game
  gravity 0.5
thing platform
  looks like brown box 60 by 6
  solid
  fixed
  starts at 0, 60
thing box
  looks like red box 10 by 10
  solid
  falls
  starts at 20, 50
always
  move platform right 1
  move platform up 0.2`)
    g.step(60)
    expect(g.w.x[g.id('box')]).toBeGreaterThan(75)
    expect(g.w.y[g.id('box')]).toBeCloseTo(g.w.y[g.id('platform')] - 10, 0)
  })

  it('turns around at walls', async () => {
    const g = await game(`bumps-seen starts at 0
thing wall
  looks like gray box 10 by 100
  solid
  fixed
  starts at 0, 0
  starts at 100, 0
thing bug
  looks like red box 10 by 10
  solid
  starts at 50, 20
when game starts
  push bug right 2
when bug bumps a wall
  turn bug around
  push bug right 2 `.replace('  push bug right 2 ', '  add 1 to bumps-seen'))
    g.step(200)
    expect(g.w.flip[g.id('bug')]).toBe(1)
    expect(g.value('bumps-seen')).toBe(1)
  })

  it('has drag and a top speed', async () => {
    const g = await game(`thing puck
  looks like red box 10 by 10
  drag 10%
  starts at 0, 0
thing car
  looks like red box 10 by 10
  top speed 3
  starts at 0, 50
when game starts
  push puck right 10
always
  push car right 1`)
    g.step(120)
    expect(g.w.vx[g.id('puck')]).toBeLessThan(0.01)
    expect(g.w.vx[g.id('car')]).toBe(3)
  })

  it('uses its hitbox and roundness to touch', async () => {
    const g = await game(`boxes starts at 0
rounds starts at 0
thing a
  looks like red box 20 by 20
  hitbox 4 by 4
  starts at 0, 0
thing b
  looks like red box 20 by 20
  starts at 13, 0
thing c
  looks like red circle 10
  round
  starts at 100, 0
thing d
  looks like red circle 10
  round
  starts at 118, 18
when a touches b
  add 1 to boxes
when c touches d
  add 1 to rounds`)
    g.step(2)
    expect([g.value('boxes'), g.value('rounds')]).toEqual([0, 0])
    g.w.x[g.id('b')] = 11
    g.w.y[g.id('d')] = 4
    g.w.x[g.id('d')] = 110
    g.step()
    expect([g.value('boxes'), g.value('rounds')]).toEqual([1, 1])
  })

  it('stays on the screen or wraps around it', async () => {
    const g = await game(`game
  size 100 by 100
thing a
  looks like red box 10 by 10
  starts at 80, 0
thing b
  looks like red box 10 by 10
  starts at 80, 50
always
  move a right 5
  keep a on the screen
  move b right 5
  wrap b around the screen`)
    g.step(6)
    expect(g.w.x[g.id('a')]).toBe(90)
    expect(g.w.x[g.id('b')]).toBeLessThan(20)
  })
})

const ROOMS = `score starts at 0
opened starts at 0
closed starts at 0
thing hero
  looks like red box 10 by 10
  starts at 0, 0
thing coin
  looks like gold box 4 by 4
room meadow
  background green
  coin starts at 10, 10
  coin starts at 20, 10
  when room ends
    add 1 to closed
  when a key is pressed
    add 1 to score
    go to the next room
  when after 0.5 seconds
    set hero y to 77
  always
    show text "meadow" at 0, 0
room cave
  background navy
  gravity 1
  coin starts at 50, 50
  when a key is pressed
    add 10 to score
    restart room
  when b key is pressed
    go to room meadow with circle
when room starts
  add 1 to opened`

describe('rooms', () => {
  it('opens the first, and clears it when it closes', async () => {
    const g = await game(ROOMS)
    g.step(2)
    expect(g.ids('coin').length).toBe(2)
    expect(g.sim.background).toBe('green')
    expect(g.texts()).toEqual(['meadow'])
    g.press('a')
    g.step(2)
    expect(g.ids('coin').map((i) => g.w.x[i])).toEqual([50])
    expect(g.sim.background).toBe('navy')
    expect(g.ids('hero').length).toBe(1)
    expect(g.texts()).toEqual([])
    expect([g.value('score'), g.value('opened'), g.value('closed')]).toEqual([1, 2, 1])
    g.step(60)
    expect(g.w.y[g.id('hero')]).not.toBe(77)
  })

  it('starts over, and closes behind a cover', async () => {
    const g = await game(ROOMS)
    g.press('a')
    g.step()
    g.press('a')
    g.step(3)
    expect([g.value('score'), g.value('opened'), g.ids('coin').length]).toEqual([11, 3, 1])
    g.press('b')
    g.step(10)
    expect(g.draw().some((c) => c.op === 'cover' && c.kind === 'circle')).toBe(true)
    expect(g.sim.background).toBe('navy')
    g.step(50)
    expect(g.sim.background).toBe('green')
    expect(g.sim.covered).toBe(0)
  })

  it('restarts from the first room', async () => {
    const g = await game(`${ROOMS}
when r key is pressed
  restart game`)
    g.press('a')
    g.step()
    g.press('r')
    g.step(2)
    expect([g.sim.room, g.value('score'), g.ids('coin').length]).toEqual([0, 0, 2])
  })
})

describe('the picture', () => {
  it('zooms, and the mouse still finds things', async () => {
    const g = await game(`game
  size 100 by 100
hits starts at 0
thing coin
  looks like gold box 10 by 10
  starts at 60, 45
when game starts
  set camera zoom to 2
when coin is clicked
  add 1 to hits`)
    g.step()
    g.click(80, 50)
    expect(g.value('hits')).toBe(1)
    g.click(62, 50)
    expect(g.value('hits')).toBe(1)
    expect(g.draw().some((c) => c.op === 'zoom' && c.amount === 2)).toBe(true)
  })

  it('shakes, flashes, squashes and darkens, then settles', async () => {
    const g = await game(`game
  darkness 80
thing lamp
  looks like gold box 10 by 10
  glows 40 in orange
  starts at 50, 50
when a key is pressed
  shake camera 5
  flash screen
  flash lamp white
  squash lamp 40`)
    g.press('a')
    const calls = g.draw()
    for (const op of ['push', 'darkness', 'light', 'cover']) expect(calls.some((c) => c.op === op), op).toBe(true)
    expect(calls.find((c) => c.op === 'box').x).not.toBe(50)
    g.step(120)
    const after = g.draw()
    expect(after.some((c) => c.op === 'push' || c.op === 'cover')).toBe(false)
    expect(after.find((c) => c.op === 'box')).toMatchObject({ x: 50, y: 50 })
  })

  it('draws layers, distance and repeats', async () => {
    const g = await game(`game
  size 100 by 100
thing front
  looks like red box 1 by 1
  layer 2
  starts at 50, 5
thing sky
  looks like blue box 40 by 100
  layer -1
  scrolls 50%
  repeats across
  starts at 0, 0
thing hero
  looks like gold box 10 by 10
  camera follows
  starts at 145, 45
thing badge
  looks like pink box 5 by 5
  stays on the screen
  starts at 3, 3`)
    g.step()
    const boxes = g.draw().filter((c) => c.op === 'box')
    expect(boxes[0]).toMatchObject({ color: 'blue' })
    expect(boxes.filter((b) => b.color === 'blue').map((b) => b.x)).toEqual([-10, 30, 70])
    expect(boxes.at(-1)).toMatchObject({ color: 'pink', x: 3, y: 3 })
  })

  it('writes above things, big, and for a while', async () => {
    const g = await game(`thing bat
  looks like red box 10 by 10
  has health 3
  starts at 0, 50
  starts at 50, 50
when game starts
  show text "{bat health}" on bat
  show big text "GO" for 0.5 seconds`)
    g.step(2)
    expect(g.texts()).toEqual(['3', '3', 'GO'])
    g.step(40)
    expect(g.texts()).toEqual(['3', '3'])
  })

  it('follows smoothly', async () => {
    const g = await game(`game
  size 100 by 100
  camera follows smoothly
thing hero
  looks like gold box 10 by 10
  camera follows
  starts at 45, 45
when after 0.1 seconds
  set hero x to 245`)
    g.step(8)
    expect(g.sim.camera.x).toBeGreaterThan(0)
    expect(g.sim.camera.x).toBeLessThan(100)
    g.step(120)
    expect(g.sim.camera.x).toBeCloseTo(200, 0)
  })
})

describe('pausing, stopping and buttons', () => {
  const PAUSE = `n starts at 0
always
  add 1 to n
when p key is pressed and not game is paused
  pause game
when r key is pressed
  resume game`

  it('pauses, still hears keys, and goes on', async () => {
    const g = await game(PAUSE)
    g.step(5)
    g.press('p')
    const at = g.value('n')
    g.step(20)
    expect(g.value('n')).toBe(at)
    g.press('r')
    g.step(3)
    expect(g.value('n')).toBeGreaterThan(at)
  })

  it('freezes for a moment', async () => {
    const g = await game(`n starts at 0
always
  add 1 to n
when after 0.1 seconds
  pause game for 0.1 seconds`)
    g.step(20)
    expect(g.value('n')).toBe(14)
  })

  const BUTTON = `game
  size 200 by 100
n starts at 0
thing again
  looks like tomato button "Again"
  hidden
  starts at 50, 40
when after 0.1 seconds
  show again
  stop game
when again is clicked
  add 1 to n
  restart game
always
  add 1 to n`

  it('starts over with a button after the game stopped', async () => {
    const g = await game(BUTTON)
    g.click(70, 50)
    g.step(10)
    expect(g.sim.stopped).toBe(true)
    expect(g.sim.listening).toBe(true)
    expect(g.draw().some((c) => c.op === 'button' && c.text === 'Again')).toBe(true)
    g.click(70, 50)
    expect(g.sim.stopped).toBe(false)
    g.step(10)
    g.press('enter')
    expect(g.sim.stopped).toBe(false)
  })

  it('stays stopped when the page stops it', async () => {
    const g = await game(BUTTON)
    g.step(2)
    g.sim.stop()
    g.click(70, 50)
    expect(g.sim.stopped).toBe(true)
  })

  it('chooses between buttons with tab', async () => {
    const g = await game(`picked starts at 0
thing one
  looks like tomato button "One"
  starts at 10, 10
thing two
  looks like tomato button "Two"
  starts at 10, 60
when one is clicked
  set picked to 1
when two is clicked
  set picked to 2`)
    g.press('enter')
    expect(g.value('picked')).toBe(0)
    g.press('tab')
    g.step()
    g.press('tab')
    g.step()
    g.press('enter')
    expect(g.value('picked')).toBe(2)
  })
})

describe('saved numbers', () => {
  const BEST = `best starts at 0 and is saved
score starts at 0
when a key is pressed
  add 5 to score
  set best to bigger of best, score
when r key is pressed
  restart game`

  it('comes back next time and survives a restart', async () => {
    const saves = new MemorySaves()
    const g = await game(BEST, { saves })
    g.press('a')
    g.press('r')
    g.step()
    expect([g.value('score'), g.value('best')]).toEqual([0, 5])
    g.sim.stop()
    expect(saves.numbers).toEqual({ best: 5 })
    const again = await game(BEST, { saves })
    expect(again.value('best')).toBe(5)
  })

  it('ignores nonsense', async () => {
    const g = await game(BEST, { saves: new MemorySaves(/** @type {any} */ ({ best: 'lots', score: 9 })) })
    expect([g.value('best'), g.value('score')]).toEqual([0, 0])
  })
})
