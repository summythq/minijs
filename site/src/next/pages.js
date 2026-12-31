// What the games page and the game pages do in the browser.

/** @param {string} s */
const $ = (s) => /** @type {any} */ (document.querySelector(s))

/* The game's frame can't store anything, so this page keeps its saved numbers. */
const frame = /** @type {HTMLIFrameElement | null} */ ($('iframe[data-saves]'))
if (frame) {
  const key = `minijs:game:${frame.dataset.saves}`
  window.addEventListener('message', (e) => {
    if (e.source !== frame.contentWindow) return
    try {
      if (e.data?.minijs === 'load') frame.contentWindow?.postMessage({ minijs: 'saved', numbers: JSON.parse(localStorage.getItem(key) ?? '{}') }, '*')
      if (e.data?.minijs === 'save') {
        const numbers = Object.entries(Object(e.data.numbers)).filter(([k, n]) => k.length < 60 && Number.isFinite(n)).slice(0, 100)
        localStorage.setItem(key, JSON.stringify(Object.fromEntries(numbers)))
      }
    } catch {
      // Storage is off. The game plays without remembering.
    }
  })
  $('[data-full]')?.addEventListener('click', () => {
    void frame.requestFullscreen?.()
    frame.focus()
  })
}

/* The m on the first shelf looks at the pointer. */
const looker = $('.looker svg')
if (looker && matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)').matches) {
  const shines = looker.querySelectorAll('g[fill="#fff"] circle')
  window.addEventListener('pointermove', (e) => {
    const box = looker.getBoundingClientRect()
    const angle = Math.atan2(box.top + box.height * 0.25 - e.clientY, e.clientX - box.left - box.width * 0.65)
    ;[470, 792].forEach((x, i) => {
      shines[i].setAttribute('cx', String(x + Math.cos(angle) * 34))
      shines[i].setAttribute('cy', String(500 + Math.sin(angle) * 34))
    })
  }, { passive: true })
}
