// Text slots. Each `show text` action owns one slot (assigned at lowering).
// Running the action again replaces the slot. Slots persist until restart.
// The string is rebuilt only when an interpolated value changed, so an
// `always` rule showing the score does not allocate every tick.

/**
 * @param {number} value
 * @returns {string}
 */
export function formatNumber(value) {
  if (Number.isInteger(value)) return String(value)
  return String(Math.round(value * 100) / 100)
}

/**
 * @typedef {object} TextSlot
 * @property {boolean} visible
 * @property {string} text
 * @property {number} x Screen position, used when `centered` is false.
 * @property {number} y
 * @property {boolean} centered
 * @property {string} color
 * @property {number} size 0 is the normal size.
 * @property {number} ticks How long it stays, or 0 for until it is hidden.
 * @property {Map<number, ThingText> | null} on `show text ... on enemy`: one text for each thing.
 * @property {Float64Array} values Last interpolated values, for change detection.
 */

/**
 * @typedef {object} ThingText
 * @property {number} serial
 * @property {string} text
 * @property {string} color
 * @property {number} ticks
 */

export class TextLayer {
  /** @type {TextSlot[]} */
  slots = []

  /**
   * Create a slot. Called during lowering, never during ticks.
   * @param {number} valueCount
   * @returns {number}
   */
  addSlot(valueCount) {
    this.slots.push({
      visible: false,
      text: '',
      x: 0,
      y: 0,
      centered: true,
      color: 'white',
      size: 0,
      ticks: 0,
      on: null,
      values: new Float64Array(valueCount).fill(Number.NaN),
    })
    return this.slots.length - 1
  }

  /** Count down texts with `for 2 seconds`. */
  step() {
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i]
      if (slot.ticks > 0 && --slot.ticks === 0) slot.visible = false
      if (slot.on === null || slot.on.size === 0) continue
      for (const [id, text] of slot.on) if (text.ticks > 0 && --text.ticks === 0) slot.on.delete(id)
    }
  }

  /**
   * @param {number} from
   * @param {number} to
   */
  hide(from, to) {
    for (let i = from; i < to; i++) {
      this.slots[i].visible = false
      this.slots[i].on?.clear()
    }
  }

  clear() {
    for (const slot of this.slots) {
      slot.visible = false
      slot.text = ''
      slot.ticks = 0
      slot.on?.clear()
      slot.values.fill(Number.NaN)
    }
  }
}
