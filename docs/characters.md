# Draw a character

Draw your hero right inside Studio, give them a few pictures to walk with, and your game does the rest.

![The character editor, with the drawing in the middle and its animations along the bottom](screenshots/tool-sprite.webp)

## The quickest way

1. In Studio, click **Draw a character** on the left.
2. Pick a ready-made one, like the explorer, the cat or the knight, or start with an empty one.
3. Change some pixels. Your game changes too.
4. Choose which thing in your game should look like this and click **Put it on**.

A character is saved in a file that ends in `.sprite`. In your rules it looks like this:

```mini
thing hero
  looks like "hero.sprite"
  animates itself
  starts at 40, 100
  solid
  falls
```

## Animations

A character can have several animations. Each one has a name and a few pictures, called frames. Studio calls an animation a **move**.

`animates itself` picks the right one for you:

| When the thing is | It plays the animation called |
|---|---|
| standing still | the first one |
| moving | `run`, `walk` or `move` |
| going up | `jump` or `fly` |
| falling | `fall`, or the jumping one if there is no `fall` |

It also turns around to face the way it's going, so you only draw your character facing right. If an animation is missing, it uses the first one.

## Playing one yourself

You can play any animation from a rule by its name. It wins over `animates itself` until you stop it:

```mini
thing chest
  looks like "chest.sprite"
  starts at 200, 100

when player touches chest
  play open on chest

when r is pressed
  stop animation on chest
```

## Tips

- Start small. 16 by 16 pixels is enough for a good character, and it's quick to draw.
- Two frames are enough for walking: one with the feet apart, one with the feet together.
- Add `pixel art` to your `game` block to keep the edges crisp.
- Leave the same empty space around every frame, or your character will wobble.

## Questions

**Can I still use a PNG?**
Yes. Write its name the same way: `looks like "hero.png"`. See [Pictures and animation](language.md#pictures-and-animation).

**My character floats above the ground.**
There are empty pixels under their feet. Move the drawing down until it touches the bottom edge.
