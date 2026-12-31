// Starting points for new projects and new files.

import { stringifyAsset } from '@minijs/runtime'
import { learnHero } from './learn/progress.js'
import { starterSprite } from './tools/starter-sprites.js'

/** A small game with your hero in it, ready to be changed. It needs `hero.sprite` and `coin.sprite`. */
export const STARTER_GAME = `# My game. Change a number and watch what happens.

game
  size 320 by 180
  pixel art
  background #87ceeb
  gravity 0.4
  touch buttons

coins starts at 0
sound ding like coin
particles sparkle like sparkle

thing hero
  looks like "hero.sprite"
  animates itself
  hitbox 10 by 15 at 3, 1
  solid
  falls

thing coin
  looks like "coin.sprite"

thing grass
  looks like #6fd463 box 16 by 16
  solid
  fixed

thing dirt
  looks like #8a5a34 box 16 by 16
  solid
  fixed

# The level. Every letter is one block.
map
  "...................."
  "...................."
  "...................."
  "..............c....."
  ".............ggg...."
  ".......c............"
  "......ggg..........."
  "..h..............c.."
  "gggggggggggggggggggg"
  "dddddddddddddddddddd"
  "dddddddddddddddddddd"
  "dddddddddddddddddddd"
  "h" is hero
  "c" is coin
  "g" is grass
  "d" is dirt

when left key is held
  move hero left 2
when right key is held
  move hero right 2
when up key is pressed and hero is on ground
  push hero up 6

when hero touches coin
  remove the coin
  add 1 to coins
  play sound ding
  burst sparkle on hero

always
  keep hero on the screen
  show big text "{coins} coins" at 8, 8
`

/** Everything a new game starts with. */
export const starterFiles = () => ({
  'game.mini': STARTER_GAME,
  'hero.sprite': learnHero(),
  'coin.sprite': stringifyAsset(starterSprite('coin')),
})

/** A new, empty game file. */
export const NEW_FILE = `game
  size 320 by 180
  background black

thing player
  looks like white box 10 by 10
  starts at 155, 85

when right key is held
  move player right 2
`
