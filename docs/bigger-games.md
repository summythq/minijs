# Bigger games

Rooms, health for every enemy, waiting, choices, aiming, light and saved scores. Everything here works in any game, so take only the parts you need. For a whole game that uses most of it, open **firefly** in the small examples.

- [Rooms](#rooms)
- [Numbers on things](#numbers-on-things)
- [Choices and repeats](#choices-and-repeats)
- [Waiting](#waiting)
- [Changing something over time](#changing-something-over-time)
- [Aiming and chasing](#aiming-and-chasing)
- [How things move and bump](#how-things-move-and-bump)
- [Making hits feel good](#making-hits-feel-good)
- [Light, backgrounds and layers](#light-backgrounds-and-layers)
- [Buttons, pausing and starting over](#buttons-pausing-and-starting-over)
- [Saved numbers](#saved-numbers)

## Rooms

A room is a place in your game: a title screen, a level, a shop. The first one in the file opens when the game starts.

```mini
thing player
  looks like orange box 12 by 16
thing wall
  looks like gray box 16 by 16
  solid
  fixed

room meadow
  background sky blue
  player starts at 40, 40
  map
    "########"
    "#......#"
    "########"
    "#" is wall
  when player leaves the screen
    go to the next room

room cave
  background midnight blue
  gravity 0.2
  darkness 70%
  player starts at 20, 20
  when escape key is pressed
    go to room meadow with circle
```

- Inside a room you can write `background`, `gravity`, `darkness`, `camera stays inside`, `music`, `tilemap`, `map`, `starts at` lines and rules. What a room leaves out comes from the `game` block.
- Its rules only run while it is open. `when after` and `when every` count from when it opened.
- Leaving a room clears what was in it. Things that start outside every room stay the whole time, and so do your numbers.
- Go with `go to room cave`, `go to the next room` or `restart room`. Add `with fade` or `with circle`, and a color if you like: `with circle in tomato`.
- `when room starts` and `when room ends` run for every room, or name one: `when room cave starts`. `room is cave` is a condition.

## Numbers on things

`has` gives every copy its own number.

```mini
thing bat
  looks like purple box 12 by 8
  has health 3

when bullet touches bat
  subtract 1 from bat health
  remove bullet
when bat health is below 1
  remove bat
```

Only the bat that ran out goes away. Every thing also has `x`, `y`, `vx`, `vy`, `angle`, `scale` and `opacity`, and you can add to all of them the same way: `add 5 to bat angle`.

## Choices and repeats

```mini
when chest is clicked
  if chance 30%
    make a gem at chest
  otherwise if score is at least 10
    add 5 to score
  otherwise
    show text "Empty!" on chest for 1 second

when game starts
  repeat 5 times
    make a coin at random 20 to 300, 40
  for each coin
    add coin x to score
```

An `if` about a thing is asked for every copy: `if bat health is below 2` finds each hurt bat. So does `while`, a rule that runs every moment something is true.

New conditions: `is at least`, `is at most`, `is between 3 and 8`, `player is touching coin`, `player is on the screen`, `chance 30%`. `when score changes` runs whenever a number changes.

## Waiting

```mini
when player touches switch
  remove switch
  wait 1 second
  remove gate
  wait 0.5 seconds
  show text "The gate is open" for 2 seconds
```

The rest of the game goes on while a rule waits. The names keep their meaning: after the wait, `coin` is still the same coin. If it is gone by then, lines about it do nothing. In an `always` rule, the lines start over only when they are done.

## Changing something over time

Add `over 1 second` to most changes.

```mini
when game starts
  glide platform to 200, 60 over 2 seconds
  set player scale to 2 over 0.5 seconds bouncily
  turn gem to 180 over 1 second
  add 100 to score over 2 seconds steadily
  fade ghost out over 1 second
```

Say how at the end: `smoothly` (the normal way), `steadily`, `bouncily`, `springily`, `quickly` or `slowly`.

## Aiming and chasing

| Action | What it does |
|---|---|
| `move bat toward player 1` | Closer every moment, and never past it |
| `move bat toward player 1 around walls` | Finds a way around solid, fixed things and solid tiles |
| `push bat away from player 4` | A kick the other way |
| `point arrow at the mouse` | Turns it. Also `at player`, `at the nearest bat`, `at 100, 40` |
| `move ship forward 2` | Where it points. Also `back`, and with `push` |
| `turn ship left 3` | Also `turn ship to 90` and `turn bug around` |
| `face hero left` | Mirrors the picture. Also `flip hero` |

Angle 0 points right and 90 points up. Measure with `distance from bat to player` and `angle from bat to the mouse`.

Lines under `make` are about the new thing:

```mini
when mouse is clicked
  make a bullet at player
    point bullet at the mouse
    push bullet forward 6
```

## How things move and bump

| Line in a thing | What it does |
|---|---|
| `bounces 60%` | Bounces off solid things, a little lower every time |
| `solid from above` | A ledge: jump up through it, stand on it |
| `drag 10%` | Slows down on its own |
| `top speed 3` | Never faster than this |
| `round` | Touches like a circle, not like a box |
| `hitbox 8 by 12` | A smaller part that counts for touching. Add `at 4, 2` to place it |

A `fixed` thing that you `move` carries whoever stands on it. Rules can start `when ball lands`, `when bug bumps a wall`, `when hero bumps the ceiling`. Two more lines for the screen's edges: `keep player on the screen` and `wrap ship around the screen`.

When two of the same thing touch, the second one is `the other`:

```mini
when ball touches ball
  add 1 to the other ball y
```

## Making hits feel good

```mini
when player touches spike
  shake camera 6
  flash player white
  flash the screen red for 0.2 seconds
  squash player 40
  pause game for 0.1 seconds
```

`set camera zoom to 2 over 1 second` moves in. `set game speed to 0.3` is slow motion, and 1 is normal. For people who asked their device for less motion, shaking is left out and flashes are soft.

## Light, backgrounds and layers

```mini
game
  darkness 85%
  camera follows smoothly

thing hills
  looks like dark green box 200 by 80
  layer -1
  scrolls 50%
  repeats across

thing lamp
  looks like gold circle 4
  glows 60 in orange

thing heart
  looks like red box 8 by 8
  stays on the screen
```

- `darkness` goes from 0 to 100, and things that `glow` light it up. Change it with `set game darkness to 0 over 2 seconds`.
- A higher `layer` is drawn in front. Everything starts on layer 0.
- `scrolls 50%` moves half as fast as the camera, so it looks far away. `repeats across`, `down` or `everywhere` fills the screen with copies.
- `angle 45`, `scale 2`, `opacity 50%` and `hidden` set how a thing starts.

Text can be bigger, sit on a thing, or go away by itself: `show huge text "GO!" for 1 second`, `show text "{bat health}" on bat`, `hide text`.

## Buttons, pausing and starting over

```mini
thing again
  looks like tomato button "Play again"
  starts at 110, 90
  hidden

when lives is 0
  show again
  stop game

when again is clicked
  restart game
```

Buttons work with a mouse, a finger, Enter, and Start on a gamepad. Tab moves between them. They stay on the screen, in front of everything.

After `stop game`, rules that start with a key, a click or a button still work if they `restart game` or go to a room. While the game is paused, all key, click and button rules still work, so a key can `resume game`. Check it with `game is paused`.

## Saved numbers

```mini
best starts at 0 and is saved

when score changes and score is above best
  set best to score
```

A saved number is still there next time, on the same device and in the same browser. `restart game` keeps it too.

Handy math: `bigger of score, best`, `smaller of light, 100`, `rounded score / 3`, `remainder of score / 10`.
