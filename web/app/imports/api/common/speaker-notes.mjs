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
// else the first unused ones with its key (a step moved or one before it removed), else none.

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
export function stepKey(step) {
  const ids = [...new Set(idsOf(step))].sort()
  return ids.length ? `${ids.length}:${fnv(ids.join('\u0001'))}` : ''
}

const kept = (stored) =>
  (Array.isArray(stored) ? stored : [])
    .filter((entry) => entry && typeof entry.key === 'string' && typeof entry.text === 'string' && entry.text && Number.isInteger(entry.at))
    .slice(0, MAX_SPEAKER_NOTE_STEPS)

/** Which kept entry each step takes (an index into kept(stored), or -1). */
function matchSteps(steps, entries) {
  const used = new Set()
  const keys = steps.map(stepKey)
  const picks = keys.map(() => -1)
  // First the entries kept for the same place with the same key, then the first unused of the key.
  keys.forEach((key, i) => {
    const at = entries.findIndex((entry, j) => !used.has(j) && entry.at === i && entry.key === key)
    if (at >= 0) {
      picks[i] = at
      used.add(at)
    }
  })
  keys.forEach((key, i) => {
    if (picks[i] >= 0) return
    const at = entries.findIndex((entry, j) => !used.has(j) && entry.key === key)
    if (at >= 0) {
      picks[i] = at
      used.add(at)
    }
  })
  return picks
}

/** Each step's notes ('' for none), for a deck's steps ([{ nodeIds }]) and its kept speakerNotes. */
export function notesForSteps(steps, stored) {
  const list = Array.isArray(steps) ? steps : []
  const entries = kept(stored)
  if (!entries.length) return list.map(() => '')
  return matchSteps(list, entries).map((pick) => (pick >= 0 ? entries[pick].text : ''))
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
    if (text) out.push({ at: i, key: stepKey(step), text })
  })
  return out
}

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
  return keepNotes(list, texts)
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
