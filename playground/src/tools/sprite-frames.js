// Changes to a character's pictures that the editor can do for you: a walk from a standing
// picture, a jump, another size. Frames are strings, one character per pixel.

/**
 * @param {string} frame
 * @param {number} w
 * @param {number} h
 * @param {number} dx
 * @param {number} dy What leaves the edge is gone.
 */
export function slide(frame, w, h, dx, dy) {
  const out = Array(w * h).fill('.')
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const fx = x - dx
      const fy = y - dy
      if (fx >= 0 && fy >= 0 && fx < w && fy < h) out[y * w + x] = frame[fy * w + fx]
    }
  }
  return out.join('')
}

/** The box around what is drawn, or null for an empty frame. @param {string} frame @param {number} w @param {number} h */
export function bounds(frame, w, h) {
  let left = w
  let right = -1
  let top = h
  let bottom = -1
  for (let i = 0; i < w * h; i++) {
    if (frame[i] === '.') continue
    const x = i % w
    const y = Math.floor(i / w)
    left = Math.min(left, x)
    right = Math.max(right, x)
    top = Math.min(top, y)
    bottom = Math.max(bottom, y)
  }
  return right < 0 ? null : { left, right, top, bottom }
}

/**
 * Take a standing picture apart into a body and two feet, and put it back with the feet moved.
 * @param {string} frame
 * @param {number} w
 * @param {number} h
 * @param {{ body: number; back: [number, number]; front: [number, number] }} pose how far down the body goes, and where each foot goes
 */
function pose(frame, w, h, { body, back, front }) {
  const box = bounds(frame, w, h)
  if (!box) return frame
  const tall = box.bottom - box.top + 1
  const feet = Math.max(1, Math.round(tall * 0.14))
  const cut = box.bottom - feet + 1
  // The gap between the feet is the emptiest column near the middle of the lowest rows.
  const middle = (box.left + box.right + 1) / 2
  let split = Math.round(middle)
  let fewest = Infinity
  for (let x = Math.ceil(box.left + (box.right - box.left) * 0.3); x <= box.left + (box.right - box.left) * 0.75; x++) {
    let count = Math.abs(x - middle) * 0.1
    for (let y = cut; y <= box.bottom; y++) if (frame[y * w + x] !== '.') count++
    if (count < fewest) {
      fewest = count
      split = x
    }
  }
  const out = Array(w * h).fill('.')
  /** @param {(x: number, y: number) => boolean} wants @param {number} dx @param {number} dy */
  const stamp = (wants, dx, dy) => {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const ch = frame[y * w + x]
        if (ch === '.' || !wants(x, y)) continue
        const tx = x + dx
        const ty = y + dy
        if (tx >= 0 && ty >= 0 && tx < w && ty < h) out[ty * w + tx] = ch
      }
    }
  }
  stamp((x, y) => y >= cut && x < split, back[0], back[1])
  stamp((x, y) => y >= cut && x >= split, front[0], front[1])
  stamp((_x, y) => y < cut, 0, body)
  return out.join('')
}

/** Four frames of walking from one standing picture. @param {string} frame @param {number} w @param {number} h @returns {string[]} */
export function makeRun(frame, w, h) {
  const step = Math.max(1, Math.round(w / 16))
  const dip = Math.max(1, Math.round(h / 24))
  return [
    pose(frame, w, h, { body: 0, back: [-step, 0], front: [step, 0] }),
    pose(frame, w, h, { body: dip, back: [0, 0], front: [0, 0] }),
    pose(frame, w, h, { body: 0, back: [step, 0], front: [-step, 0] }),
    pose(frame, w, h, { body: dip, back: [0, 0], front: [0, 0] }),
  ]
}

/** Feet pulled together and up. @param {string} frame @param {number} w @param {number} h @returns {string[]} */
export function makeJump(frame, w, h) {
  const step = Math.max(1, Math.round(w / 16))
  return [slide(pose(frame, w, h, { body: 0, back: [step, 0], front: [step, -Math.min(step, 2)] }), w, h, 0, -step)]
}

/** Breathing: up, then a little down. @param {string} frame @param {number} w @param {number} h @returns {string[]} */
export function makeIdle(frame, w, h) {
  return [frame, pose(frame, w, h, { body: Math.max(1, Math.round(h / 24)), back: [0, 0], front: [0, 0] })]
}

/**
 * Put a frame on a bigger or smaller page: feet stay at the bottom, middle stays in the middle.
 * @param {string} frame
 * @param {number} w
 * @param {number} h
 * @param {number} toW
 * @param {number} toH
 */
export function repage(frame, w, h, toW, toH) {
  const out = Array(toW * toH).fill('.')
  const dx = Math.floor((toW - w) / 2)
  const dy = toH - h
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tx = x + dx
      const ty = y + dy
      if (tx >= 0 && ty >= 0 && tx < toW && ty < toH) out[ty * toW + tx] = frame[y * w + x]
    }
  }
  return out.join('')
}

/** @param {string} frame */
export const isEmpty = (frame) => /^\.*$/.test(frame)
