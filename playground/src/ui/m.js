// The m from the logo, standing in Studio. It looks at your rules when something is wrong,
// hops when it's fixed, and otherwise stays out of the way.

const INK = '#17130a'

/** @param {'left' | 'front'} look @param {boolean} blink */
function picture(look, blink) {
  const at = look === 'left' ? -39 : 18
  const eye = (/** @type {number} */ x) => blink
    ? `<path d="M${x - 62} 500H${x + 62}" stroke="${INK}" stroke-width="30" stroke-linecap="round"/>`
    : `<circle cx="${x}" cy="500" r="66" fill="${INK}"/><circle cx="${x + at}" cy="524" r="21" fill="#fff"/>`
  const shift = look === 'left' ? -13 : 0
  return `<svg viewBox="-10 -20 1012 680" aria-hidden="true"><g transform="matrix(1 0 0 -1 0 638)"><path fill="#fff" stroke="${INK}" stroke-width="40" stroke-linejoin="round" d="M798 636Q858 636 910 598T962 531Q974 470 974 393V0H695V370Q695 397 668 397T641 370V0H375V370Q375 397 348 397T321 370V0H25V402Q25 556 18 620H272Q284 557 284 490H293Q293 555 346 596T452 636Q517 636 568 596T626 490H635Q635 555 688 596T798 636Z"/>${eye(470 + shift)}${eye(792 + shift)}</g></svg>`
}

/** @param {HTMLElement} host */
export function createM(host) {
  /** @type {'left' | 'front'} */
  let look = 'front'
  let timer = 0
  const draw = (blink = false) => {
    host.innerHTML = picture(look, blink)
  }
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)')
  const blinkLater = () => {
    timer = window.setTimeout(() => {
      if (!calm.matches && !document.hidden) {
        draw(true)
        window.setTimeout(() => draw(), 130)
      }
      blinkLater()
    }, 3500 + Math.random() * 4000)
  }
  draw()
  blinkLater()
  return {
    /** @param {boolean} trouble */
    set(trouble) {
      const next = trouble ? 'left' : 'front'
      if (next === look) return
      look = next
      draw()
      if (!calm.matches) {
        host.animate(
          [{ transform: 'none' }, { transform: 'translateY(-14px) scale(.94, 1.08)', offset: 0.45, easing: 'ease-in' }, { transform: 'scale(1.1, .88)', offset: 0.82 }, { transform: 'none' }],
          { duration: 380, easing: 'cubic-bezier(.2, .8, .3, 1)' },
        )
      }
    },
    destroy: () => clearTimeout(timer),
  }
}
