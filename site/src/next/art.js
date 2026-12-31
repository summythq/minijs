// Every picture in the level. The same drawings are the pieces in the tray, so
// what you pick up is what lands in the game.
import { drawM } from './m.js'

const INK = '#17130a'
const o = `stroke="${INK}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"`
// A line that sets its own thickness replaces the usual one.
const own = (body) => body.replace(/ stroke-width="3"( stroke-linejoin="round" stroke-linecap="round") stroke-width=/g, '$1 stroke-width=')
const wrap = (w, h, body) => ({ w, h, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">${own(body)}</svg>` })

const coin = (squash) => wrap(24, 24, `<g transform="translate(12 12) scale(${squash} 1)"><circle r="10.2" fill="#ffd400" ${o} stroke-width="2.6"/><path d="M-3.4-4.6a6 6 0 0 0 0 9.2" fill="none" stroke="#fff6ec" stroke-width="2.4" stroke-linecap="round"/></g>`)
const spring = (top) => wrap(30, 30, `<path d="M8 27 22 ${27 - (20 - top) * .33} 8 ${27 - (20 - top) * .66} 22 ${top + 6}" fill="none" ${o} stroke-width="3.2"/><rect x="3" y="${top}" width="24" height="7" rx="3.5" fill="#ff6347" ${o} stroke-width="2.6"/><path d="M4 28.4H26" ${o}/>`)
const ghost = (eyes) => wrap(32, 32, `<path d="M3 29.5V15a13 13 0 0 1 26 0v14.500l-4.400-3.800-4.300 3.800-4.300-3.800-4.300 3.800-4.300-3.800z" fill="#fff" ${o} stroke-width="2.6"/>${eyes ? `<circle cx="12.500" cy="14" r="2.500" fill="${INK}"/><circle cx="21.500" cy="14" r="2.500" fill="${INK}"/><path d="M14.500 20.500q2.500 2 5 0" fill="none" ${o} stroke-width="2"/>` : `<path d="M10 14h5M19 14h5" ${o} stroke-width="2.200"/>`}`)
const flag = (a) => wrap(38, 90, `<path d="M6 5V88" ${o} stroke-width="6"/><path d="M6 5V88" stroke="#fff6ec" stroke-width="2" stroke-linecap="round"/><path d="M8 9Q18 ${9 - a} 35 ${11 + a}L29 21 35 ${32 + a}Q18 ${30 - a} 8 32z" fill="#ff6347" ${o} stroke-width="2.600"/><circle cx="6" cy="5" r="4" fill="#ffd400" ${o} stroke-width="2.400"/>`)

const range = (color, light, tops) => {
  // One long ridge with rounded tops, wide enough for the whole trip.
  let d = 'M0 170V' + tops[0][1], x = 0
  for (const [w, y, dip] of tops) { d += `C${x + w * .28} ${y - 46} ${x + w * .62} ${y - 46} ${x + w} ${dip}`; x += w }
  return wrap(960, 170, `<path d="${d}V170z" fill="${color}"/><path d="${d}" fill="none" stroke="${light}" stroke-width="5"/>`)
}
const PICTURES = {
  'coin.svg': coin(1), 'coin-2.svg': coin(.68), 'coin-3.svg': coin(.18),
  'spring.svg': spring(8), 'spring-up.svg': spring(1.5), 'spring-down.svg': spring(18),
  'ghost.svg': ghost(true), 'ghost-blink.svg': ghost(false),
  'flag.svg': flag(3), 'flag-2.svg': flag(-3),
  'grass.svg': wrap(30, 30, `<rect x="1.500" y="1.500" width="27" height="27" rx="4" fill="#b5603a" ${o}/><path d="M1.500 5.500a4 4 0 0 1 4-4h19a4 4 0 0 1 4 4V11q-3.400 4-6.700 0-3.400 4-6.800 0-3.400 4-6.800 0-3.300 4-6.700 0z" fill="#58c24c" ${o} stroke-width="2.600"/>`),
  'tree.svg': wrap(60, 90, `<path d="M26 88V50h8v38z" fill="#b5603a" ${o}/><path d="M30 66 40 56" ${o}/><path d="M30 4c11 0 15 7 14 13 8 1 13 7 12 15-1 9-9 14-17 12-3 6-15 6-18 0C13 46 5 41 4 32 3 24 8 18 16 17 15 11 19 4 30 4z" fill="#3aa845" ${o}/><path d="M15 27q2-6 8-6M36 14q5 2 5 7" fill="none" stroke="#8ee07a" stroke-width="3" stroke-linecap="round"/><circle cx="20" cy="35" r="3.400" fill="#ff6347" ${o} stroke-width="2"/><circle cx="42" cy="31" r="3.400" fill="#ff6347" ${o} stroke-width="2"/>`),
  'sun.svg': wrap(84, 84, `<g stroke="#ffd400" stroke-width="7" stroke-linecap="round">${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<path d="M42 6V13" transform="rotate(${a} 42 42)"/>`).join('')}</g><circle cx="42" cy="42" r="21" fill="#ffd400"/>`),
  'moon.svg': wrap(84, 84, `<path d="M52 20a24 24 0 1 0 12 34 20 20 0 0 1-12-34z" fill="#fff6ec"/>`),
  'cloud.svg': wrap(110, 48, `<path d="M20 44a15 15 0 0 1-2-30 22 22 0 0 1 40-4 17 17 0 0 1 28 10 12.500 12.500 0 0 1 4 24z" fill="#fff"/>`),
  'far-hills.svg': range('#79c6e8', '#a4dcf3', [[210, 74, 96], [260, 60, 104], [230, 82, 88], [260, 66, 90]]),
  'hills.svg': range('#5cb877', '#86d695', [[170, 112, 128], [240, 88, 132], [200, 116, 120], [180, 92, 134], [170, 108, 124]]),
  'bush.svg': wrap(60, 30, `<path d="M4 29q-2-13 10-13 3-12 16-12 11 0 14 10 13-2 12 15z" fill="#3aa845" ${o} stroke-width="2.600"/><circle cx="20" cy="20" r="2.600" fill="#ffd400"/><circle cx="33" cy="13" r="2.600" fill="#ff6347"/><circle cx="43" cy="21" r="2.600" fill="#ffd400"/>`),
}
const M = /^m(?:-(left|right))?(?:-(step1|step2|blink))?\.svg$/

export const svg = (name) => PICTURES[name]?.svg ?? drawM({})

const kept = new Map()
/** Hands the engine its pictures. Each one is drawn once and then kept. */
export const levelArt = {
  load(src) {
    if (!kept.has(src)) kept.set(src, new Promise((resolve) => {
      const m = M.exec(src), p = m ? { w: 42, h: 28, svg: drawM({ facing: m[1], pose: m[2] }) } : PICTURES[src]
      if (!p) return resolve({ src, width: 30, height: 30, source: null, missing: true })
      const image = new Image()
      image.onload = () => {
        // A canvas copy: browsers redraw an SVG image from scratch on every frame.
        const c = document.createElement('canvas'), k = p.w > 300 ? 3 : 5
        c.width = p.w * k; c.height = p.h * k
        c.getContext('2d').drawImage(image, 0, 0, c.width, c.height)
        resolve({ src, width: p.w, height: p.h, source: c, missing: false })
      }
      image.onerror = () => resolve({ src, width: p.w, height: p.h, source: null, missing: true })
      image.src = 'data:image/svg+xml,' + encodeURIComponent(p.svg.replace('<svg ', `<svg width="${p.w * 5}" height="${p.h * 5}" `))
    }))
    return kept.get(src)
  },
}
