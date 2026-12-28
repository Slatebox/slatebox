// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// How long a step of a library presentation stands: one rule for all of them. Nobody reads faster than 200 words a minute,
// and there is a second more to look, after the picture has come to rest. Only words no step before has shown count.
export const WORDS_A_MINUTE = 200
/** The longest a move takes until the picture is still (livePresenter.mjs STEP_SETTLE_MS; a move in 3D takes less). */
export const SETTLES_MS = 1500
const LOOK_MS = 1000
/** A step with this many words more than the one before would stand too long to be looked at: it is two steps. (The player keeps ten seconds at most.) */
export const MOST_WORDS = 25

/** The words of a text that are read: a sign alone (a dash, an arrow, a dot between two words) is none. */
export const countWords = (text) => String(text ?? '').split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length
/** All the time a step with this many new words has on the screen, its move included. */
export const readMs = (words) => SETTLES_MS + LOOK_MS + Math.ceil((words * 60000) / WORDS_A_MINUTE)

const idsOf = (step, all) => { const away = new Set(step.hide || []); return (step.lit === 'all' ? all : step.lit).filter((id) => !away.has(id)) }
/** For each step, the notes whose words are new on it. `texts`: id → its words, every note of the slate. */
export function newWords(steps, texts) {
  const all = [...texts.keys()]
  const read = new Set()
  return steps.map((step) => {
    const seen = idsOf(step, all).filter((id) => countWords(texts.get(id))), fresh = seen.filter((id) => !read.has(id))
    for (const id of seen) read.add(id)
    return fresh
  })
}
/** The same as numbers. */
export const wordsOn = (steps, texts) => newWords(steps, texts).map((ids) => ids.reduce((sum, id) => sum + countWords(texts.get(id)), 0))

const RISES_MS = 1700 // what the player adds to a step in 3D for its camera (library-talks/kit.mjs)
/** Every step's time by its words; `duration` is the least it has. No two neighbors stand for the same. */
export function timed(steps, texts) {
  const words = wordsOn(steps, texts)
  let last = 0
  return steps.map((step, i) => {
    const added = step.lift ? RISES_MS : 0
    let ms = Math.min(10000, Math.max(readMs(words[i]) - added, step.duration || 0))
    if (Math.abs(ms + added - last) < 100) ms = Math.min(10000, ms + 200)
    last = ms + added
    return { ...step, duration: ms }
  })
}
