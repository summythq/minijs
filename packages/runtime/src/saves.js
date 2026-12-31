// `best starts at 0 and is saved`: numbers kept on this device between games.

/**
 * @typedef {object} SaveStore
 * @property {() => Record<string, number>} load
 * @property {(numbers: Record<string, number>) => void} save
 */

/** Keeps numbers in memory. For tests, and when the browser won't store anything. @implements {SaveStore} */
export class MemorySaves {
  /** @param {Record<string, number>} [numbers] */
  constructor(numbers = {}) {
    this.numbers = numbers
  }
  load() {
    return this.numbers
  }
  /** @param {Record<string, number>} numbers */
  save(numbers) {
    this.numbers = { ...numbers }
  }
}

/** Keeps numbers in the browser. Private windows may refuse; the game then just forgets. @implements {SaveStore} */
export class BrowserSaves {
  /** @param {string} name which game */
  constructor(name) {
    this.key = `minijs:saved:${name}`
  }
  /** @returns {Record<string, number>} */
  load() {
    try {
      const raw = JSON.parse(localStorage.getItem(this.key) ?? '{}')
      return raw !== null && typeof raw === 'object' ? raw : {}
    } catch {
      return {}
    }
  }
  /** @param {Record<string, number>} numbers */
  save(numbers) {
    try {
      localStorage.setItem(this.key, JSON.stringify(numbers))
    } catch {
      // Nowhere to store it. The game keeps working.
    }
  }
}
