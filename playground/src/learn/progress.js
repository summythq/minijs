// How far somebody is in the tutorial, and the hero they drew.

import { parseSprite, stringifyAsset } from '@minijs/runtime'
import { loadSetting, saveSetting } from '../storage.js'
import { starterSprite } from '../tools/starter-sprites.js'
import { LEVELS } from './levels.js'

/** Every stop on the way, in order. */
export const STOPS = ['hero', ...LEVELS.map((l) => l.id), 'own']
export const TITLES = ['Draw your hero', ...LEVELS.map((l) => l.title), 'Your own game']

export function savedHero() {
  return parseSprite(loadSetting('learn:hero') ?? '') ?? starterSprite('hero')
}

/** The hero as a file. */
export const learnHero = () => stringifyAsset(savedHero())

/** @returns {Set<string>} */
export const finished = () => new Set((loadSetting('learn:done') ?? '').split(' ').filter(Boolean))

/** @param {string} id */
export function finish(id) {
  saveSetting('learn:done', [...finished().add(id)].join(' '))
}

/** Where to go on: the first stop that isn't finished. */
export function nextStop() {
  const done = finished()
  return STOPS.find((id) => !done.has(id)) ?? 'own'
}

export function learnProgress() {
  const done = finished()
  return { done: STOPS.filter((id) => done.has(id)).length, total: STOPS.length }
}
