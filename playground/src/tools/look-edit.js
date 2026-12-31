// Changes to how things look in a game's text, for the character editor. Like the states
// picture, it edits the .mini file itself, so what you read is always what runs.

import { readProgram } from './machine-edit.js'

/** @param {string} line */
const indentOf = (line) => /^[ \t]*/.exec(line)?.[0] ?? ''

/**
 * The lines of a thing's block, from its first line to just after its last one.
 * @param {string} text
 * @param {string} name
 */
function thingLines(text, name) {
  const thing = readProgram(text).things.find((t) => t.name === name)
  if (!thing) return null
  const lines = text.split('\n')
  const start = thing.loc.line - 1
  let end = start + 1
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i].trim() === '') continue
    if (indentOf(lines[i]).length <= indentOf(lines[start]).length) break
    end = i + 1
  }
  return { lines, start, end }
}

/**
 * Give a thing a new look.
 * @param {string} text
 * @param {string} name
 * @param {string} src
 * @param {{ animates?: boolean }} [options] Also have it run, jump and turn by itself.
 * @returns {string}
 */
export function setLook(text, name, src, { animates = false } = {}) {
  const found = thingLines(text, name)
  if (!found) return text
  const { lines, start, end } = found
  const block = lines.slice(start, end)
  const at = block.findIndex((l) => /^\s+looks\s+like\b/i.test(l))
  const indent = at >= 0 ? indentOf(block[at]) : indentOf(block[1] ?? '') || `${indentOf(block[0])}  `
  const look = `${indent}looks like "${src}"`
  if (at >= 0) block[at] = look
  else block.splice(1, 0, look)
  if (animates && !block.some((l) => /^\s+animates\s+itself\b/i.test(l))) block.splice((at >= 0 ? at : 1) + 1, 0, `${indent}animates itself`)
  lines.splice(start, end - start, ...block)
  return lines.join('\n')
}

/**
 * Add a thing that looks like a file, in the middle of the screen, before the rules.
 * @param {string} text
 * @param {string} wanted
 * @param {string} src
 * @param {{ animates?: boolean }} [options]
 * @returns {{ text: string; name: string }}
 */
export function addThing(text, wanted, src, { animates = false } = {}) {
  const program = readProgram(text)
  const taken = new Set([...program.things.map((t) => t.name), ...program.vars.map((v) => v.name), ...program.controls.map((c) => c.name)])
  let name = wanted
  for (let i = 2; taken.has(name); i++) name = `${wanted}-${i}`
  const block = [
    `thing ${name}`,
    `  looks like "${src}"`,
    ...(animates ? ['  animates itself'] : []),
    `  starts at ${Math.round(program.game.width / 2)}, ${Math.round(program.game.height / 2)}`,
  ]
  const lines = text.split('\n')
  const firstRule = lines.findIndex((l) => /^(when|while|always|every|states|room)\b/.test(l))
  if (firstRule === -1) return { text: `${text.replace(/\s+$/, '')}\n\n${block.join('\n')}\n`, name }
  // Comments right above the first rule belong to it.
  let at = firstRule
  while (at > 0 && /^#/.test(lines[at - 1])) at--
  lines.splice(at, 0, ...block, '')
  return { text: lines.join('\n'), name }
}

/**
 * The things that show a file.
 * @param {string} text
 * @param {string} src
 * @returns {string[]}
 */
export function wearers(text, src) {
  return readProgram(text).things.filter((t) => t.look.kind === 'image' && t.look.src === src).map((t) => t.name)
}
