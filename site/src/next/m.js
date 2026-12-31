// The letter m from Gasoek One, with eyes and legs that can lift. It is the
// logo and the player, so every picture of it comes from this one function.

const NAME = /^m(?:-(left|right))?(?:-(step1|step2|blink))?\.svg$/

/**
 * @param {{ ink?: string, eye?: string, facing?: 'left' | 'right' | null, pose?: string, eyes?: boolean }} [options]
 */
export function drawM({ ink = '#17130a', fill = '#fff', facing = null, pose = '', eyes = true } = {}) {
  const [a, b, c] = pose === 'step1' ? [0, 130, 0] : pose === 'step2' ? [130, 0, 130] : [0, 0, 0]
  const body = `M798 636Q858 636 910 598T962 531Q974 470 974 393V${c}H695V370Q695 397 668 397T641 370V${b}H375V370Q375 397 348 397T321 370V${a}H25V402Q25 556 18 620H272Q284 557 284 490H293Q293 555 346 596T452 636Q517 636 568 596T626 490H635Q635 555 688 596T798 636Z`
  const look = facing === 'left' ? -26 : facing === 'right' ? 26 : 0
  const dot = (x) => pose === 'blink'
    ? `<path d="M${x - 62} 500H${x + 62}" stroke="${ink}" stroke-width="30" stroke-linecap="round"/>`
    : `<circle cx="${x}" cy="500" r="66" fill="${ink}"/><circle cx="${x + look + 18}" cy="524" r="21" fill="${fill}"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-10 -20 1012 680"><g transform="matrix(1 0 0 -1 0 638)"><path fill="${fill}" stroke="${ink}" stroke-width="40" stroke-linejoin="round" d="${body}"/>${eyes ? dot(470 + look / 2) + dot(792 + look / 2) : ''}</g></svg>`
}

const coin = (ink, squash) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><g transform="translate(20 20) scale(${squash} 1)"><circle r="17.5" fill="#ffd400" stroke="${ink}" stroke-width="4"/></g></svg>`

/** Gives the engine its pictures at the sizes the page asks for. */
export class Pictures {
  constructor(ink, mWidth, coinSize) {
    Object.assign(this, { ink, mWidth, coinSize })
  }

  load(src) {
    let svg, width, height
    const m = NAME.exec(src)
    if (m) {
      width = this.mWidth
      height = Math.round((width * 680) / 1012)
      svg = drawM({ ink: '#17130a', facing: m[1], pose: m[2] })
    } else if (src.startsWith('coin')) {
      width = height = this.coinSize
      svg = coin(this.ink, { 'coin-2.svg': 0.72, 'coin-3.svg': 0.2 }[src] ?? 1)
    } else if (src === 'ghost.svg') {
      width = height = Math.round(this.mWidth * 0.8)
      svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><path d="M3 38V19a17 17 0 0 1 34 0v19l-6-5-5 5-6-5-6 5-5-5z" fill="#fff" stroke="${this.ink}" stroke-width="3" stroke-linejoin="round"/><circle cx="14" cy="18" r="3.5" fill="${this.ink}"/><circle cx="26" cy="18" r="3.5" fill="${this.ink}"/></svg>`
    }
    return new Promise((resolve) => {
      const missing = { src, width: 16, height: 16, source: null, missing: true }
      if (!svg) return resolve(missing)
      const image = new Image()
      // Drawn at twice its size, so it stays sharp on high-density screens.
      image.onload = () => resolve({ src, width, height, source: image, missing: false })
      image.onerror = () => resolve(missing)
      image.src = 'data:image/svg+xml,' + encodeURIComponent(svg.replace('<svg ', `<svg width="${width * 3}" height="${height * 3}" `))
    })
  }
}

/** The m's walking pictures, as rules. Added to both games on the page. */
export const WALK = `
  animation walk-right "m-right-step1.svg", "m-right-step2.svg" at 9 fps
  animation walk-left "m-left-step1.svg", "m-left-step2.svg" at 9 fps`
