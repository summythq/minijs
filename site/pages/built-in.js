// Games that come with minijs. They fill the games page.

export const BUILT_IN = [
  { id: 'cloud-hopper', title: 'Cloud Hopper', about: 'Ride a sleepy cloud, bounce off birds and find all 20 stars before the balloon leaves.', keys: 'Arrow keys to run, space to jump. A gamepad or your thumbs work too.', studio: '/studio/#/p/example%3Acloud-hopper/game.mini' },
  { id: 'star-defender', title: 'Star Defender', about: 'Rocks, jellies and crabs, and a mothership every third wave. Hold fire and survive.', keys: 'Arrow keys to fly, space to fire.', studio: '/studio/#/p/example%3Astar-defender/game.mini' },
  { id: 'crypt-dash', title: 'Crypt Dash', about: 'It’s dark down there. Find 8 gems and the key, and flash your lantern when a ghost gets close.', keys: 'Arrow keys to walk, space to flash your lantern.', studio: '/studio/#/p/example%3Acrypt-dash/game.mini' },
  { id: 'lantern-garden', title: 'Lantern Garden', about: 'Night is falling. Reach the big lantern and light up the whole garden.', keys: 'Arrow keys to run, space to jump.', studio: '/studio/#/p/example%3Alantern-garden/game.mini' },
  { id: 'firefly', title: 'Firefly', about: 'Two dark caves and a lamp that runs low. Collect the embers, and mind the bats: they follow the light.', keys: 'Arrow keys to fly. Click to press buttons.', studio: '/studio/#/p/example%3Abasics/firefly.mini' },
].map((g) => ({ ...g, frame: `/play/${g.id}`, picture: `/shots/${g.id}.webp` }))
