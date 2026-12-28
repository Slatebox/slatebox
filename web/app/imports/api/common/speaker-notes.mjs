// A presentation's speaker notes: what the presenter says on each step. They are the presenter's
// own words, kept on their deck (a SlatePresentations row's `speakerNotes`), never on the slate and
// never shown to the audience: not to people following a live presentation, not to readers of the
// published deck, not in a copy someone else makes. The Slatebox agent drafts them when it plans a
// deck; the presenter edits them in presenter view; agents set them (presentations.notes.set); and
// they go out on each slide's notes page in a PowerPoint export.
//
// A deck's steps are rebuilt in many places (a restyle, a publish, a step edited by hand), so the
// notes are not kept inside the steps. Each is kept with the step it was written for: its place
// (`at`) and its notes' ids (`key`). A step's notes are the ones kept for its place with its key,
// else the first unused ones with its key (a step moved or one before it removed),
// else those kept for its lane with other cards in it (`lane`), else none.

import { idField, placeOfId, stepId } from './step-ids.mjs'

/** The most characters one step's notes keep. */
export const MAX_SPEAKER_NOTE_CHARS = 1500
/** The most steps a deck keeps notes for. */
export const MAX_SPEAKER_NOTE_STEPS = 200

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g

/** Notes as kept: a string, no control characters, line ends as \n, trimmed, at most the cap. */
export function cleanNote(text) {
  if (typeof text !== 'string') return ''
  return text.replace(/\r\n?/g, '\n').replace(CONTROL, '').trim().slice(0, MAX_SPEAKER_NOTE_CHARS).trim()
}

const idsOf = (step) => [step?.nodeIds ?? []].flat().filter((id) => id != null && typeof id !== 'object').map(String)

// FNV-1a, 32 bits: a short, stable name for a set of note ids.
function fnv(text) {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}

/** The step's key: its notes' ids, in any order, as a short stable name ('' for a step of none). */
export const stepKey = (step) => keyOf(new Set(idsOf(step)))
function keyOf(set) {
  const ids = [...set].sort()
  return ids.length ? `${ids.length}:${fnv(ids.join('\u0001'))}` : ''
}
// A lane's step shows the cards that lie in it now: what stays of the step is the lane.
const CARD = /^(?:[a-z0-9]+:)?card-/
const anchorsOf = (step) => { const ids = new Set(idsOf(step)), still = [...ids].filter((id) => !CARD.test(id)); return new Set(still.length ? still : ids) }
const laneKey = (step) => keyOf(anchorsOf(step))
const entryOf = (at, step, text) => { const key = stepKey(step), lane = laneKey(step); return { ...idField(step), at, key, ...(lane !== key && { lane }), text } }

// (one without words is never saved: it stands for a note that is hidden just now, hiddenNotes)
const kept = (stored) =>
  (Array.isArray(stored) ? stored : [])
    .filter((entry) => entry && typeof entry.key === 'string' && typeof entry.text === 'string' && Number.isInteger(entry.at))
    .slice(0, MAX_SPEAKER_NOTE_STEPS)

/** Which kept entry each step takes (an index into kept(stored), or -1): its own, by the step's name (step-ids.mjs). What is
 * said of notes and lanes below is for steps, or words, that have no name yet. */
function matchSteps(steps, entries) {
  const used = new Set(), picks = steps.map(() => -1), keys = steps.map(stepKey), lanes = steps.map(laneKey), ids = steps.map(stepId)
  ids.forEach((id, i) => { const at = id ? entries.findIndex((entry, j) => !used.has(j) && stepId(entry) === id) : -1; if (at >= 0) { picks[i] = at; used.add(at) } })
  const take = (matches) => picks.forEach((pick, i) => {
    const fits = (entry) => !(stepId(entry) && ids[i]) && matches(entry, i)
    const at = pick >= 0 ? -1 : entries.findIndex((entry, j) => !used.has(j) && fits(entry, i))
    if (at >= 0) { picks[i] = at; used.add(at) }
  })
  // First the entries kept for the same place with the same key, then the first unused of the key; then the same for a lane
  // whose cards were others when its notes were written.
  const same = (entry, i) => entry.key === keys[i]
  const lane = (entry, i) => Boolean(lanes[i]) && (entry.lane ?? entry.key) === lanes[i] && Boolean(entry.lane || lanes[i] !== keys[i])
  for (const fits of [same, lane]) { take((entry, i) => entry.at === i && fits(entry, i)); take(fits) }
  return picks
}

/** Each step's notes ('' for none), for a deck's steps ([{ nodeIds }]) and its kept speakerNotes. */
export function notesForSteps(steps, stored) {
  const list = Array.isArray(steps) ? steps : []
  const entries = kept(stored)
  if (!entries.length) return list.map(() => '')
  return matchSteps(list, entries).map((pick) => (pick >= 0 ? entries[pick].text : ''))
}

/** The same notes, each with the name of the step that has them (step-ids.mjs). */
export function namedNotes(steps, stored) {
  const entries = kept(stored), picks = matchSteps(steps, entries)
  if (picks.every((pick, i) => pick < 0 || stepId(entries[pick]) === stepId(steps[i]))) return stored
  return entries.map((entry, at) => { const i = picks.indexOf(at); return i >= 0 ? { ...entry, ...idField(steps[i]) } : entry })
}

/** Which steps have notes that are hidden just now, not empty: they came without their words (methods/hidden-decks.mjs). */
export function hiddenNotes(steps, shown) {
  const entries = kept(shown)
  return matchSteps(Array.isArray(steps) ? steps : [], entries).map((pick) => pick >= 0 && !entries[pick].text)
}

/**
 * The speakerNotes to keep for these steps and these words (one string per step; a step left out,
 * or given '', keeps none). Only the steps' own notes are kept: notes for steps the deck no longer
 * has are let go.
 */
export function keepNotes(steps, texts) {
  const list = (Array.isArray(steps) ? steps : []).slice(0, MAX_SPEAKER_NOTE_STEPS)
  const out = []
  list.forEach((step, i) => {
    const text = cleanNote(texts?.[i])
    if (text) out.push(entryOf(i, step, text))
  })
  return out
}

/**
 * The deck's notes when its steps are saved again: each step's words go with it, moved, or with other notes in it (a card
 * that changed its lane, a note added to the slate that the opening and the ending show too). was, now: the steps before and
 * after. A step now is the one before that shows the same notes; else, in the same lane; else most of the same, or a third of
 * them with the same line; the line and then the place tell two of the same apart. Words of a step taken out stay kept,
 * for that step alone. known: what is certain already ({ from: the step before each one now is, or -1, off: the steps before
 * that are taken out }: presentation-lift.mjs heldPlaces), so that of two steps on the same notes the right one's words go.
 */
export function notesMoved(was, now, stored, known = null) {
  const entries = kept(stored), before = (Array.isArray(was) ? was : []).slice(0, MAX_SPEAKER_NOTE_STEPS), after = (Array.isArray(now) ? now : []).slice(0, MAX_SPEAKER_NOTE_STEPS)
  if (!entries.length || !after.length) return stored
  const facts = (step) => ({ key: stepKey(step), lane: laneKey(step), ids: anchorsOf(step), line: String(step?.narrative ?? '').trim() })
  const [from, to] = [before.map(facts), after.map(facts)], pairs = []
  // (by their names, and where they have none, by what is known)
  const named = after.map((step) => placeOfId(before, stepId(step))), sure = (at) => (named[at] >= 0 ? named[at] : known?.from?.[at] ?? -1)
  from.forEach((one, i) => to.forEach((other, j) => {
    if (sure(j) === i) { pairs.push([9, i, j]); return }
    if (sure(j) >= 0 || named.includes(i) || known?.off?.includes(i)) return
    const line = one.line !== '' && one.line === other.line
    let near = 0
    if (one.key && one.key === other.key) near = 3
    else if (one.lane && one.lane === other.lane) near = 2
    else {
      const both = [...one.ids].filter((id) => other.ids.has(id)).length, share = both / (one.ids.size + other.ids.size - both || 1)
      if (share >= 0.5 || (line && share >= 0.3)) near = share
    }
    if (near) pairs.push([near + (line ? 0.5 : 0) - Math.abs(i - j) / 1000, i, j])
  }))
  const said = matchSteps(before, entries), out = [...entries], gone = new Set(), taken = new Set(), own = new Map()
  for (const [, i, j] of pairs.sort((a, b) => b[0] - a[0])) {
    if (gone.has(i) || taken.has(j)) continue
    gone.add(i); taken.add(j)
    if (said[i] >= 0) out[said[i]] = entryOf(j, after[j], entries[said[i]].text)
    own.set(j, said[i] >= 0 ? out[said[i]] : null)
  }
  // Words of a step taken out before, and it is there again under another name (a new plan has it): they are its own again.
  after.forEach((step, j) => {
    if (taken.has(j) || !stepId(step) || !to[j].key) return
    const at = out.findIndex((entry, k) => stepId(entry) && entry.key === to[j].key && !said.includes(k) && placeOfId(after, stepId(entry)) < 0)
    if (at >= 0) { out[at] = entryOf(j, step, out[at].text); own.set(j, out[at]) }
  })
  // Words of a step taken out wait for that step alone: they go once another step, which had its own or none, would say them.
  for (let left = out; ;) {
    const picks = matchSteps(after, left), strays = new Set(picks.filter((pick, j) => pick >= 0 && own.has(j) && left[pick] !== own.get(j) && ![...own.values()].includes(left[pick])))
    if (!strays.size) return left
    left = left.filter((_, at) => !strays.has(at))
  }
}

/** Where the step at i of the deck before stands in the deck now, as its notes would find it; -1: it is gone. */
export const stepStill = (was, now, i) => (was[i] ? notesForSteps(now, notesMoved(was, now, [entryOf(i, was[i], 'x')])).indexOf('x') : -1)
/** The same for a page that reads the deck again; one that is gone: the step in its place. */
export const stepAgain = (was, now, i) => { const at = stepStill(was, now, i); return at >= 0 ? at : Math.max(0, Math.min(i, now.length - 1)) }

/**
 * The deck's notes with some steps' words changed: changes is [{ step, text }] (text '' clears it).
 * → the speakerNotes to keep. A step the deck does not have is refused (RangeError).
 */
export function withNotes(steps, stored, changes) {
  const list = Array.isArray(steps) ? steps : []
  const texts = notesForSteps(list, stored)
  for (const { step, text } of changes) {
    if (!Number.isInteger(step) || step < 0 || step >= list.length) throw new RangeError(`This presentation has no step ${step}.`)
    texts[step] = cleanNote(text)
  }
  return withLeftOver(keepNotes(list, texts), list, stored)
}

/** The kept entries no step of these takes: notes whose step is gone (one without words, hidden just now, is never saved). */
function leftOver(steps, stored) {
  const entries = kept(stored), picked = new Set(matchSteps(Array.isArray(steps) ? steps : [], entries))
  return entries.filter((_, at) => !picked.has(at))
}
// (kept after the steps' own, up to the cap: what was written for a step that is gone is never let go by a save)
export const withLeftOver = (own, steps, stored) => [...own, ...leftOver(steps, stored).filter((entry) => entry.text)].slice(0, MAX_SPEAKER_NOTE_STEPS)

/**
 * The words kept for steps this deck no longer has, for the presenter alone to read (SpeakerNotes.jsx): never a step's notes,
 * so never in a published deck, a PowerPoint file, a copy or an agent's answer. One a board hides just now is not listed.
 */
export function goneNotes(steps, stored) {
  return leftOver(steps, stored).map((entry) => entry.text).filter(Boolean)
}

/**
 * A new plan's notes (Present pressed again): the words kept on the deck before, moved with the steps that are still there
 * (notesMoved), then the drafts the agent wrote for the steps that have none; words of a step that is gone stay kept.
 * was, before: the deck before (its steps, its stored notes); steps, drafted: the new plan's; known: as notesMoved takes it.
 */
export function notesCarried(was, before, steps, drafted, known = null) {
  const list = Array.isArray(steps) ? steps.slice(0, MAX_SPEAKER_NOTE_STEPS) : []
  if (!kept(before).length) return Array.isArray(drafted) ? drafted : []
  const moved = notesMoved(was, list, before, known), own = notesForSteps(list, moved), fresh = notesForSteps(list, drafted)
  // (a step whose words a board hides just now has an entry without words: it is theirs, never a draft's)
  const hiddenNow = hiddenNotes(list, moved)
  return withLeftOver(keepNotes(list, own.map((text, i) => text || (hiddenNow[i] ? '' : fresh[i]))), list, moved)
}

/**
 * The notes the AI drafted with its plan (each segment's speakerNotes, and openingNotes and
 * closingNotes for the overviews it opens and closes on), kept for the deck's steps as they came out:
 * each drafted step is matched to the deck's by its notes, the way kept notes are.
 * raw: the AI's answer; allIds: every note id on the slate; steps: the deck's steps.
 */
export function draftedNotes(raw, allIds, steps) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.segments)) return []
  const known = new Set((allIds || []).map(String))
  const all = [...known]
  const drafted = [
    { nodeIds: all, text: raw.openingNotes },
    ...raw.segments.map((segment) => ({ nodeIds: idsOf(segment).filter((id) => known.has(id)), text: segment?.speakerNotes })),
    { nodeIds: all, text: raw.closingNotes },
  ]
    .map((step, i) => ({ at: i, key: stepKey(step), text: cleanNote(step.text) }))
    .filter((entry) => entry.text && entry.key)
  if (!drafted.length) return []
  // Matched by key only: the deck's steps may sit at other places than the AI's segments.
  const texts = matchSteps(steps || [], drafted.map((entry) => ({ ...entry, at: -1 }))).map((pick) => (pick >= 0 ? drafted[pick].text : ''))
  return keepNotes(steps, texts)
}

/** A deck row as someone other than its author may see it: without the author's speaker notes. */
export function withoutSpeakerNotes(row) {
  if (!row || typeof row !== 'object' || !('speakerNotes' in row)) return row
  const { speakerNotes: _private, ...rest } = row
  return rest
}
