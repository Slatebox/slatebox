// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// What undoing a recipe's run takes back and what stays (enterprise/server/recipes/run-undo.mjs look), in words: for the
// window a person sees before Undo this run, and for what an agent shows its person before it may do the same.
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const listOf = (parts) => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`)

/** One slate's part: "2 new notes removed and 1 note put back as it was". */
export const backWords = (s) => listOf([
  s.added && `${plural(s.added, 'new note')} removed`,
  s.changed && `${plural(s.changed, 'note')} put back as ${s.changed === 1 ? 'it was' : 'they were'}`,
  s.removed && `${plural(s.removed, 'removed note')} back on the slate`,
  s.lines && `${plural(s.lines, 'line')} undone`,
].filter(Boolean))

const STAYS = {
  changed: ({ count }) => `What somebody changed, commented on or stopped updating since (${count})`,
  made: ({ count }) => (count === 1 ? 'The slate it made, in this project' : `The ${count} slates it made, in this project`),
  suggested: () => 'Its suggestions: keep or discard them on the slate',
  boards: () => 'Its changes to boards, and its comments',
  outside: () => 'What it sent or proposed outside Slatebox, such as messages and tickets',
}
/** What stays, one line each. */
export const staysWords = (stays) => (stays || []).map((s) => STAYS[s.kind]?.(s)).filter(Boolean)

export const LATER_WORDS = 'Later runs leave the notes you take back alone.'
const lower = (line) => line[0].toLowerCase() + line.slice(1)

/** What an agent shows its person before it undoes a run, slate by slate: counts only, never a slate's or a note's words. */
export function confirmWords(plan) {
  const stays = staysWords(plan.stays).map(lower)
  const whole = [
    ...(stays.length ? [`Stays: ${stays.join('; ')}.`] : []),
    ...(plan.until ? [`It can be undone until ${new Date(plan.until).toISOString().slice(0, 10)}.`] : []),
    LATER_WORDS.replace('you take', 'it takes'),
  ]
  return plan.slates.map((s, i) => ({ shareId: s.shareId, count: s.added + s.changed + s.removed + s.lines, rules: [`Undoes the recipe's run: ${backWords(s)}.`, ...(i === 0 ? whole : [])] }))
}
