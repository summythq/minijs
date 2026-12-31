// Ready-made characters and things, small enough to change by hand. Each one is a body
// with a few sets of feet, so standing, running and jumping are made from the same drawing.

/** @import { Sprite, SpriteAnimation } from '@minijs/runtime/src/sprite.js' */

/** One set of colors for everything here, so things drawn apart look right together. */
export const STARTER_PALETTE = [
  '#17130a', '#fff6ec', '#ff6347', '#ffd400', '#ff9f1c', '#58c24c', '#2f8f3a', '#8ecdf0', '#2f6fd0', '#20305f',
  '#9b6cff', '#5b3aa8', '#ff9ecf', '#b5603a', '#f2b98a', '#a9b0b8', '#5b626c', '#b5321c',
]

const W = 16
const H = 16
const NONE = '.'.repeat(W)

/** @param {string[]} rows */
const frame = (rows) => {
  const all = rows.map((r) => r.padEnd(W, '.').slice(0, W))
  while (all.length < H) all.push(NONE)
  return all.slice(0, H).join('')
}
/** Move a drawing. What leaves the edge is gone. @param {string[]} rows @param {number} dx @param {number} dy */
const move = (rows, dx, dy) => {
  const out = Array.from({ length: H }, () => Array(W).fill('.'))
  rows.forEach((row, y) => [...row.padEnd(W, '.')].forEach((ch, x) => {
    if (ch !== '.' && y + dy >= 0 && y + dy < H && x + dx >= 0 && x + dx < W) out[y + dy][x + dx] = ch
  }))
  return out.map((r) => r.join(''))
}
/** @param {string[]} back @param {string[]} front */
const over = (back, front) => Array.from({ length: H }, (_, y) => [...Array(W).keys()].map((x) => {
  const f = front[y]?.[x] ?? '.'
  return f !== '.' ? f : back[y]?.[x] ?? '.'
}).join(''))
/** Put feet under a body that ends at row 13. @param {string[]} feet */
const under = (feet) => [...Array(H - feet.length).fill(NONE), ...feet]
/** @param {string[]} rows @param {string} from @param {string} to */
const recolor = (rows, from, to) => rows.map((r) => [...r].map((ch) => { const i = from.indexOf(ch); return i < 0 ? ch : to[i] }).join(''))

/**
 * @param {string[]} body
 * @param {{ stand: string[]; stepA: string[]; stepB: string[]; tuck: string[] }} feet
 * @param {string[]} [hurt]
 * @returns {SpriteAnimation[]}
 */
const walker = (body, feet, hurt) => [
  { name: 'idle', fps: 2, frames: [frame(over(under(feet.stand), body)), frame(over(under(feet.stand), move(body, 0, 1)))] },
  {
    name: 'run',
    fps: 10,
    frames: [
      frame(over(under(feet.stepA), body)),
      frame(over(under(feet.stand), move(body, 0, 1))),
      frame(over(under(feet.stepB), body)),
      frame(over(under(feet.stand), move(body, 0, 1))),
    ],
  },
  { name: 'jump', fps: 8, frames: [frame(move(over(under(feet.tuck), body), 0, -1))] },
  ...(hurt ? [{ name: 'hurt', fps: 8, frames: [frame(over(under(feet.stand), move(hurt, 0, 1)))] }] : []),
]

const HERO = [
  '................',
  '....000000......',
  '...02222220.....',
  '..0222222220....',
  '..02h22222200...',
  '..0000000000000.',
  '..0eeeeeeeee0...',
  '..0eee01e01e0...',
  '..0eee00e00e0...',
  '..0eecceeecc0...',
  '...0eeeeeee0....',
  '...088888880....',
  '..0e0888880e0...',
  '...009888900....',
]
const HERO_FEET = {
  stand: ['....0990990.....', '....0dd00dd0....'],
  stepA: ['..00990.0990....', '..0dd0...0dd0...'],
  stepB: ['.....099990.....', '.....0dddd0.....'],
  tuck: ['...099909990....', '....0dd00dd0....'],
}
const CAT = [
  '................',
  '..00......00....',
  '..0400000040....',
  '..0444444440....',
  '.044444444440...',
  '.044440144014...',
  '.044440044004...',
  '.0c4444440440...',
  '.0444441001440..',
  '..04444111140...',
  '...000000000....',
  '..04444444440.0.',
  '..044411114400d0',
  '..0444111144040.',
]
const CAT_FEET = {
  stand: ['..04404400440...', '..00000.0000....'],
  stepA: ['.0440.0440.0440.', '.000..000...000.'],
  stepB: ['...04404404.....', '...0000000......'],
  tuck: ['..0440440440....', '...00000000.....'],
}
const ROBOT = [
  '.......3........',
  '.......0........',
  '...0000000000...',
  '..0ffffffffff0..',
  '..0f00000000f0..',
  '..0f07700770f0..',
  '..0f07700770f0..',
  '..0f00000000f0..',
  '..0ffffffffff0..',
  '...0000000000...',
  '..0gffffffffg0..',
  '.0f0ff3ff2ff0f0.',
  '.0f0ffffffff0f0.',
  '..000gggggg000..',
]
const ROBOT_FEET = {
  stand: ['....0gg00gg0....', '...0000..0000...'],
  stepA: ['...0gg0..0gg0...', '..0000....0000..'],
  stepB: ['.....0gggg0.....', '....00000000....'],
  tuck: ['....0gggggg0....', '.....000000.....'],
}
const KNIGHT = [
  '.......02.......',
  '......0220......',
  '....00022000....',
  '...0ffffffff0...',
  '..0f1ffffffff0..',
  '..0fffffffffg0..',
  '..0ff000000000..',
  '..0ff0e00e00e0..',
  '..0ff000000000..',
  '..0ffffffffgg0..',
  '...0000000000...',
  '..0hff222fff0...',
  '.0hh0f232ff0f0..',
  '.0hh0ff2fff00...',
]
const KNIGHT_FEET = {
  stand: ['.0h0.0gg00gg0...', '..0.0000.0000...'],
  stepA: ['0hh00gg0..0gg0..', '.00.000....000..'],
  stepB: ['.0h0..0gggg0....', '..0...000000....'],
  tuck: ['0hh0.0gg0gg0....', '.00...000000....'],
}

const SLIME = [
  '................',
  '................',
  '................',
  '................',
  '................',
  '......0000......',
  '....00555500....',
  '...0515555550...',
  '..051155555550..',
  '..051555555550..',
  '.05555015550150.',
  '.05555005550050.',
  '.05555555555550.',
  '.06555550005560.',
  '.06655555555660.',
  '..000000000000..',
]
const SLIME_FLAT = [
  '................', '................', '................', '................', '................', '................', '................',
  '.....000000.....',
  '...0055555500...',
  '..051155555550..',
  '.05155555555550.',
  '.05555015550150.',
  '0555550055500550',
  '0555555555555550',
  '0665555500055660',
  '.00000000000000.',
]
const SLIME_TALL = [
  '................', '................',
  '......0000......',
  '.....055550.....',
  '....05155550....',
  '...0511555550...',
  '...0515555550...',
  '..055555555550..',
  '..055501550150..',
  '..055500550050..',
  '..055555555550..',
  '..065555000560..',
  '..065555555560..',
  '...0665555660...',
  '....00000000....',
  '................',
]

const GHOST = [
  '................',
  '.....000000.....',
  '...0011111100...',
  '..011111111110..',
  '..011111111110..',
  '.01111110111010.',
  '.01111100110010.',
  '.01111100110010.',
  '.0111111111111f0',
  '.011c111001c11f0',
  '.0111111001111f0',
  '.0111111111111f0',
  '.011111111111ff0',
  '.01111111111fff0',
]
const GHOST_A = ['.011011110111f0.', '..00.0000.0000..']
const GHOST_B = ['.0111101111011f0', '.0000..000..000.']

const BAT_UP = [
  '................',
  '.00..........00.',
  '0bb0........0bb0',
  '0bbb0.0..0.0bbb0',
  '0baab0a00a0baab0',
  '.0baaaaaaaaaab0.',
  '..0aa0aaaa0aa0..',
  '...0a30aa03a0...',
  '...0aaaaaaaa0...',
  '....0a1aa1a0....',
  '.....0aaaa0.....',
  '......0000......',
]
const BAT_DOWN = [
  '................', '................', '................',
  '......0..0......',
  '.....0a00a0.....',
  '...000aaaa000...',
  '..0aa0aaaa0aa0..',
  '.0baa30aa03aab0.',
  '0baaaaaaaaaaaab0',
  '0bab0a1aa1a0bab0',
  '0bb0.0aaaa0.0bb0',
  '.00...0000...00.',
]

/** @param {number} half */
const coin = (half) => {
  const rows = []
  for (let y = 0; y < 16; y++) {
    let row = ''
    for (let x = 0; x < 16; x++) {
      const dx = (x - 7.5) / half
      const dy = (y - 7.5) / 6
      const d = Math.sqrt(dx * dx + dy * dy)
      const shine = half > 3 && x - 7.5 < -half * 0.35 && x - 7.5 > -half * 0.65 && Math.abs(y - 7.5) < 3
      row += d > 1 ? '.' : d > 1 - 1.25 / Math.min(half, 6) ? '0' : shine ? '1' : d > 0.68 && x > 7 ? '4' : '3'
    }
    rows.push(row)
  }
  return rows
}
const HEART = [
  '................', '................',
  '...000...000....',
  '..02220.02220...',
  '.0211220222220..',
  '.0212222222220..',
  '.0222222222220..',
  '.02222222222h0..',
  '..02222222hh0...',
  '...022222hh0....',
  '....0222h0......',
  '.....02h0.......',
  '......00........',
].map((r) => r.padEnd(16, '.'))
const CHEST = [
  '................', '................', '................',
  '..000000000000..',
  '.0d4dddddddd4d0.',
  '0d44dddddddd44d0',
  '0d44dddddddd44d0',
  '0000000330000000',
  '0d44dd3333dd44d0',
  '0d44dd3003dd44d0',
  '0d44ddd33ddd44d0',
  '0d44dddddddd44d0',
  '0d44dddddddd44d0',
  '0000000000000000',
]
const CHEST_OPEN = [
  '..000000000000..',
  '.0d4dddddddd4d0.',
  '0d44dddddddd44d0',
  '0h999999999999h0',
  '0099339933993900',
  '0033133313331330',
  '0333333333333330',
  '0000000000000000',
  '0d44dd3333dd44d0',
  '0d44dd3003dd44d0',
  '0d44ddd33ddd44d0',
  '0d44dddddddd44d0',
  '0d44dddddddd44d0',
  '0000000000000000',
]

const still = (/** @type {string[]} */ rows, name = 'idle') => ({ name, fps: 4, frames: [frame(rows)] })
const EYES_SHUT = (/** @type {string[]} */ rows, /** @type {string} */ skin) => recolor(rows, '1', skin)

/** @type {Array<{ id: string; title: string; kind: 'character' | 'enemy' | 'item'; animations: () => SpriteAnimation[] }>} */
export const STARTERS = [
  { id: 'hero', title: 'Explorer', kind: 'character', animations: () => walker(HERO, HERO_FEET, EYES_SHUT(HERO, '0')) },
  { id: 'cat', title: 'Cat', kind: 'character', animations: () => walker(CAT, CAT_FEET) },
  { id: 'robot', title: 'Robot', kind: 'character', animations: () => walker(ROBOT, ROBOT_FEET, recolor(ROBOT, '7', '2')) },
  { id: 'knight', title: 'Knight', kind: 'character', animations: () => walker(KNIGHT, KNIGHT_FEET) },
  {
    id: 'slime',
    title: 'Slime',
    kind: 'enemy',
    animations: () => [
      { name: 'idle', fps: 3, frames: [frame(SLIME), frame(SLIME_FLAT)] },
      { name: 'run', fps: 6, frames: [frame(SLIME), frame(SLIME_FLAT), frame(SLIME), frame(SLIME_TALL)] },
      { name: 'jump', fps: 8, frames: [frame(SLIME_TALL)] },
    ],
  },
  { id: 'ghost', title: 'Ghost', kind: 'enemy', animations: () => [{ name: 'idle', fps: 4, frames: [frame([...GHOST, ...GHOST_A]), frame([...GHOST, ...GHOST_B])] }] },
  { id: 'bat', title: 'Bat', kind: 'enemy', animations: () => [{ name: 'fly', fps: 8, frames: [frame(BAT_UP), frame(BAT_DOWN)] }] },
  { id: 'coin', title: 'Coin', kind: 'item', animations: () => [{ name: 'spin', fps: 8, frames: [6, 4.4, 1.6, 4.4].map((w) => frame(coin(w))) }] },
  { id: 'heart', title: 'Heart', kind: 'item', animations: () => [{ name: 'beat', fps: 3, frames: [frame(HEART), frame(move(HEART, 0, -1))] }] },
  { id: 'chest', title: 'Chest', kind: 'item', animations: () => [still(CHEST, 'closed'), still(CHEST_OPEN, 'open')] },
]

/** Only the colors a drawing uses come first, so its palette starts with what matters. @param {string} id @returns {Sprite} */
export function starterSprite(id) {
  const starter = STARTERS.find((s) => s.id === id) ?? STARTERS[0]
  return { minijs: 'sprite', version: 1, width: W, height: H, palette: [...STARTER_PALETTE], animations: starter.animations() }
}

/** @param {number} width @param {number} height @returns {Sprite} */
export function blankSprite(width, height) {
  const empty = '.'.repeat(width * height)
  return {
    minijs: 'sprite',
    version: 1,
    width,
    height,
    palette: [...STARTER_PALETTE],
    animations: [{ name: 'idle', fps: 4, frames: [empty] }, { name: 'run', fps: 8, frames: [empty] }, { name: 'jump', fps: 8, frames: [empty] }],
  }
}
