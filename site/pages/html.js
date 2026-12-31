// Pages are written with html`...`. Everything put into one is escaped, unless
// it came out of another html`...`.

const ESCAPES = /** @type {Record<string, string>} */ ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })

/** @param {unknown} text */
export const escape = (text) => String(text).replace(/[&<>"']/g, (c) => ESCAPES[c])

class Markup {
  /** @param {string} text */
  constructor(text) {
    this.text = text
  }
  toString() {
    return this.text
  }
}

/** @param {unknown} value @returns {string} */
function write(value) {
  if (value === null || value === undefined || value === false || value === true) return ''
  if (value instanceof Markup) return value.text
  if (Array.isArray(value)) return value.map(write).join('')
  return escape(value)
}

/**
 * @param {TemplateStringsArray} strings
 * @param {...unknown} values
 */
export function html(strings, ...values) {
  let out = strings[0]
  for (let i = 0; i < values.length; i++) out += write(values[i]) + strings[i + 1]
  return new Markup(out)
}

/** Markup this code wrote itself. @param {string} text */
export const trusted = (text) => new Markup(text)

/** JSON that is safe inside a <script> element. @param {unknown} data */
export const json = (data) => trusted(JSON.stringify(data).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029'))
