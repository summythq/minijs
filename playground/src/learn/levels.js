// The tutorial is a game that starts out broken. Each level is a real, whole game with a few
// words missing. Write the words, reach the flag. Nothing checks spelling or style: a level is
// done when somebody finishes it, so every answer that works counts.

import { stringifyAsset } from '@minijs/runtime'
import { starterSprite } from '../tools/starter-sprites.js'

/**
 * A line people can tap instead of typing. Some are silly on purpose: they work, just not the way you'd think.
 * @typedef {{ code: string; silly?: boolean }} Piece
 */

/**
 * @typedef {object} Level
 * @property {string} id
 * @property {string} title
 * @property {string} say One sentence about what is wrong.
 * @property {string} before What stands right above the gap.
 * @property {string} [indent] Put in front of every line of the gap.
 * @property {string} start What the gap starts with.
 * @property {string} answer One way to finish it.
 * @property {Piece[]} pieces
 * @property {boolean} [single] The gap is a few words inside a line.
 * @property {boolean} [one] A tapped piece replaces what is there.
 * @property {string} [early] Said when the flag is reached with nothing written yet.
 * @property {string} won Said when the flag is reached.
 * @property {(gap: string) => string} source The whole game.
 */

const GAME = `game
  size 320 by 176
  pixel art
  touch buttons
  background #87ceeb
  gravity 0.4
`

const HERO = `
thing hero
  looks like "hero.sprite"
  animates itself
  hitbox 10 by 15 at 3, 1
  solid
  falls
`

const WORLD = `
thing grass
  looks like #6fd463 box 16 by 16
  solid
  fixed

thing dirt
  looks like #8a5a34 box 16 by 16
  solid
  fixed

thing flag
  looks like "flag.sprite"
`

const COIN = `
thing coin
  looks like "coin.sprite"
`

const CLOUDS = `
thing cloud
  looks like "cloud.sprite"
  layer -1
  starts at 28, 34
  starts at 134, 12
  starts at 236, 40
`

const LEFT = `when left key is held
  move hero left 2
`

const RIGHT = `when right key is held
  move hero right 2
`

const JUMP = `when up key is pressed and hero is on ground
  push hero up 6
`

const FLAG = `
when hero touches flag
  set won to 1
  burst party on flag
`

const PARTY = `
won starts at 0
particles party like confetti
  amount 34
  speed 20 to 75
`

const FALL = `
when hero leaves the screen
  restart game
`

const LETTERS = `  "g" is grass
  "d" is dirt
  "h" is hero
  "F" is flag
`

/** @param {string[]} rows @param {string} [letters] */
const map = (rows, letters = '') => `
map
${rows.map((r) => `  "${r}"`).join('\n')}
${LETTERS}${letters}`

const FLOOR = ['gggggggggggggggggggg', 'dddddddddddddddddddd', 'dddddddddddddddddddd']
const AIR = '....................'
/** @param {number} n */
const air = (n) => Array(n).fill(AIR)

/** Nothing written yet: a line that changes nothing, so the game still runs. @param {string} gap @param {string} indent */
const put = (gap, indent) => (gap.trim() || (indent && 'add 0 to won')).split('\n').map((line) => (line.trim() ? indent + line.trim() : '')).join('\n')

/** @type {Level[]} */
export const LEVELS = [
  {
    id: 'walk',
    title: 'Stuck',
    say: 'The right arrow key does nothing. Tell it what to do.',
    before: 'when right key is held',
    indent: '  ',
    start: '',
    answer: 'move hero right 2',
    pieces: [{ code: 'push hero up 2', silly: true }, { code: 'move hero right 2' }, { code: 'move hero right 9', silly: true }],
    one: true,
    won: 'You made a rule, and the game did what it says.',
    source: (gap) => `${GAME}${PARTY}${CLOUDS}${HERO}${WORLD}${map([...air(7), '.h................F.', ...FLOOR])}
when right key is held
${put(gap, '  ')}

${LEFT}${FLAG}${FALL}`,
  },
  {
    id: 'jump',
    title: 'Mind the gap',
    say: 'Walking won’t get you over that.',
    before: 'when up key is pressed and hero is on ground',
    indent: '  ',
    start: '',
    answer: 'push hero up 6',
    pieces: [{ code: 'push hero up 6' }, { code: 'push hero up 11', silly: true }, { code: 'squash hero 60', silly: true }],
    won: 'Gravity pulls you down. A push fights it.',
    source: (gap) => `${GAME}${PARTY}${CLOUDS}${HERO}${WORLD}${map([...air(7), '.h................F.', 'ggggggg...gggggggggg', 'ddddddd...dddddddddd', 'ddddddd...dddddddddd'])}
${RIGHT}
${LEFT}
when up key is pressed and hero is on ground
${put(gap, '  ')}
${FLAG}${FALL}`,
  },
  {
    id: 'coins',
    title: 'Three coins',
    say: 'The wall opens when you have 3 coins, but touching one does nothing.',
    before: 'when hero touches coin',
    indent: '  ',
    start: '',
    answer: 'remove the coin\nadd 1 to coins',
    pieces: [{ code: 'remove the coin' }, { code: 'add 1 to coins' }, { code: 'set hero scale to 2 over 0.3 seconds bouncily', silly: true }],
    won: 'A rule can do as many things as you like.',
    source: (gap) => `${GAME}${PARTY}
coins starts at 0
${CLOUDS}${HERO}${WORLD}${COIN}
thing wall
  looks like #7a5cff box 16 by 16
  solid
  fixed
${map([...air(4), '........c......w....', '...............w....', '....c..ggg..c..w....', '.h.............w..F.', ...FLOOR], '  "c" is coin\n  "w" is wall\n')}
${RIGHT}
${LEFT}
${JUMP}
when hero touches coin
${put(gap, '  ')}

when coins is at least 3
  remove wall
  shake camera 4

always
  show big text "{coins} of 3" at 8, 6 in #fff6ec
${FLAG}${FALL}`,
  },
  {
    id: 'health',
    title: 'That bat',
    say: 'It gets you every time. Give yourself more health.',
    before: 'health starts at ',
    single: true,
    start: '1',
    answer: '3',
    pieces: [{ code: '3' }, { code: '10' }, { code: '1000', silly: true }],
    won: 'Games are full of numbers like that. They’re all yours to change.',
    source: (gap) => `${GAME}${PARTY}
health starts at ${gap.trim() || '1'}
${CLOUDS}${HERO}${WORLD}
thing bat
  looks like "bat.sprite"
  round
  drag 12%
${map([...air(4), 'dddddddddddddddddddd', 'dddddddddddddddddddd', AIR, '.h.........b......F.', ...FLOOR], '  "b" is bat\n')}
${RIGHT}
${LEFT}
${JUMP}
always
  move bat toward hero 1.1
  show big text "health {health}" at 8, 6 in #fff6ec

when hero touches bat
  subtract 1 from health
  push bat away from hero 5
  flash hero white
  shake camera 5
  pause game for 0.08 seconds

when health is below 1
  restart game
${FLAG}${FALL}`,
  },
  {
    id: 'feel',
    title: 'Too quiet',
    say: 'It works, but picking up a coin feels like nothing. Fix that. Pick as many as you want.',
    before: 'when hero touches coin\n  remove the coin',
    indent: '  ',
    start: '',
    answer: 'play sound ding\nburst sparkle on hero',
    pieces: [{ code: 'play sound ding' }, { code: 'burst sparkle on hero' }, { code: 'stretch hero 40' }, { code: 'shake camera 4' }, { code: 'flash the screen gold for 0.1 seconds', silly: true }],
    early: 'You made it, but nobody would brag about that. Give the coins something first.',
    won: 'Same game. Feels completely different.',
    source: (gap) => `${GAME}${PARTY}
sound ding like coin
particles sparkle like sparkle
${CLOUDS}${HERO}${WORLD}${COIN}${map([...air(3), '..........c.........', '.........ggg........', '......c......c......', '.....ggg....ggg.....', '.h.c.....c.....c..F.', ...FLOOR], '  "c" is coin\n')}
${RIGHT}
${LEFT}
${JUMP}
when hero touches coin
  remove the coin
${put(gap, '  ')}
${FLAG}${FALL}`,
  },
  {
    id: 'dark',
    title: 'Lights out',
    say: 'Somebody turned the sun off. Make your hero glow.',
    before: 'thing hero\n  looks like "hero.sprite"',
    indent: '  ',
    start: '',
    answer: 'glows 70 in #ffb347',
    pieces: [{ code: 'glows 70 in #ffb347' }, { code: 'glows 25 in tomato', silly: true }, { code: 'glows 160 in #9fe8ff' }],
    one: true,
    early: 'In the dark? Respect. Now try it with a light.',
    won: 'One line, and it’s a whole other game.',
    source: (gap) => `${GAME}  darkness 97%
${PARTY}${CLOUDS}${HERO.replace('  animates itself\n', gap.trim() ? `${put(gap, '  ')}\n  animates itself\n` : '  animates itself\n')}${WORLD}
thing spike
  looks like #ff6347 box 10 by 8
${map([...air(3), '.................F..', '..............gggggg', '..........gg..dddddd', '......gg......dddddd', '.h.......s..s.dddddd', 'ggggggggggggg.gggggg', 'ddddddddddddd.dddddd', 'ddddddddddddd.dddddd'], '  "s" is spike\n')}
${RIGHT}
${LEFT}
${JUMP}
when hero touches spike
  restart game
${FLAG}${FALL}`,
  },
]

/** What a new level of your own looks like before you change it. */
export const OWN_ROWS = [...air(3), '..............c.....', '.............ggg....', '........c...........', '.......ggg........F.', '.h..............gggg', 'ggggggggggg..gggdddd', 'ddddddddddd..ddddddd', 'ddddddddddd..ddddddd']

/** What can be placed in it. */
export const OWN_PIECES = [
  { letter: 'g', title: 'Ground' },
  { letter: 'c', title: 'Coin' },
  { letter: 'b', title: 'Bat' },
  { letter: 's', title: 'Spike' },
  { letter: 'h', title: 'You' },
  { letter: 'F', title: 'Flag' },
  { letter: '.', title: 'Erase' },
]

/**
 * The last level: everything so far, with a map of your own.
 * @param {string[]} rows
 */
export const ownGame = (rows) => `# My game. Change anything, then watch it run.

${GAME}
coins starts at 0
health starts at 3
won starts at 0

sound ding like coin
sound ouch like hurt
particles sparkle like sparkle
particles party like confetti
${CLOUDS}${HERO}${WORLD}${COIN}
thing bat
  looks like "bat.sprite"
  round
  drag 12%

thing spike
  looks like #ff6347 box 10 by 8

# This is the level. Every letter is one block.
map
${rows.map((r) => `  "${r}"`).join('\n')}
${LETTERS}${[['c', 'coin'], ['b', 'bat'], ['s', 'spike']].map(([l, name]) => `  "${l}" is ${name}\n`).join('')}
${RIGHT}
${LEFT}
${JUMP}
when hero touches coin
  remove the coin
  add 1 to coins
  play sound ding
  burst sparkle on hero
  stretch hero 30

always
  move bat toward hero 0.8
  show big text "{coins} coins" at 8, 6 in #fff6ec
  show big text "health {health}" at 232, 6 in #fff6ec

when hero touches bat
  subtract 1 from health
  play sound ouch
  push bat away from hero 5
  flash hero white
  shake camera 5

when hero touches spike
  restart game
when health is below 1
  restart game
${FALL.trim()}

when hero touches flag
  set won to 1
  burst party on flag
  show huge text "You win!" at 104, 60 in #fff6ec
`

const FLAG_ROWS = [
  '.88.............', '.8855555555.....', '.88555555555....', '.885555555555...', '.88555555555....', '.8855555555.....', '.88.............', '.88.............',
  '.88.............', '.88.............', '.88.............', '.88.............', '.88.............', '.88.............', '8888............', '8888............',
]
const FLAG_ROWS_B = FLAG_ROWS.map((r, i) => (i === 1 ? '.88.555555......' : i === 2 ? '.8855555555.....' : i === 3 ? '.88555555555....' : i === 4 ? '.885555555555...' : i === 5 ? '.88555555555....' : i === 6 ? '.88...5555......' : r))

const CLOUD_ROWS = [
  '..........00000.................', '........000000000...............', '.......00000000000..00000.......', '...00000000000000000000000......', '..000000000000000000000000000...', '.0000000000000000000000000000000', '00000000000000000000000000000000', '.111111111111111111111111111111.',
]

/** The pictures every level uses, besides your hero. */
export function levelFiles() {
  const flag = {
    minijs: 'sprite', version: 1, width: 16, height: 16, palette: ['#ff6347', '#5b4632'],
    animations: [{ name: 'wave', fps: 3, frames: [FLAG_ROWS, FLAG_ROWS_B].map((rows) => rows.join('').replaceAll('5', '0').replaceAll('8', '1')) }],
  }
  return {
    'coin.sprite': stringifyAsset(starterSprite('coin')),
    'bat.sprite': stringifyAsset(starterSprite('bat')),
    'flag.sprite': stringifyAsset(flag),
    'cloud.sprite': stringifyAsset({ minijs: 'sprite', version: 1, width: 32, height: 8, palette: ['#ffffff', '#d3edf8'], animations: [{ name: 'idle', fps: 1, frames: [CLOUD_ROWS.map((row) => row.padEnd(32, '.').slice(0, 32)).join('')] }] }),
  }
}
