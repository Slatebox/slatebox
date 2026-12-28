// A deck is kept as it was planned. The board that hides one of its notes may have been answered then and cleared since: what
// is shown, handed out or sent of the deck from now on goes without the lines that give that note away. Pure: no Meteor. Used
// wherever a stored deck leaves the server: presentations.js, the actions agents call, whatever makes a copy of one to share.
//
// Only what goes OUT is made this way. The stored deck keeps every word, for when the board is answered again: whatever
// changes a deck starts from the stored one (storedDeck), puts back the lines the page or an agent could only see blank
// (linesBack), and is written with deckChange. A published deck is the same row a visitor is sent, so the words its owner still
// has and a visitor must not are beside it, in a field no read brings along (presentation-private.mjs HELD_WORDS).
import { createHmac } from 'node:crypto'
import { wordless } from '../../imports/api/common/slate-layout-core.mjs'
import { withoutMarks, wordsBack } from '../../imports/api/common/hidden-lines.mjs'
import { HELD_WORDS } from '../../imports/api/common/presentation-private.mjs'
import { heldNotes, quotingArt, waitingNotes } from '../../imports/api/common/waiting-notes.mjs'
import { withoutTheseNotes } from '../../imports/api/common/hidden-copy.mjs'
import { timetableWithout, withTimetable } from '../../imports/api/common/presentation-timetable.mjs'
import { drawnWithout, forgetting, wordsOnTheirLines } from '../../imports/ui/components/presentations/untold.mjs'
import { sanitizeLayout } from './presentationRequest.mjs'
import { rowUnanswered } from '../common/unanswered.mjs'

/** The fields of a slate this reads: what a caller fetches. */
export const HIDING_FIELDS = Object.freeze({ nodes: 1, 'creative.model': 1, boards: 1, projectId: 1 })
// What a kept deck says in words, and what of it a visitor of a published one is sent.
const SAID_IN = ['name', 'description', 'viewpoints', 'direction', 'deck', 'viewpointsManuallyChanged', 'speakerNotes', 'quality', 'timetable']
const SHOWN_IN = ['name', 'description', 'viewpoints', 'deck', 'direction', 'timetable'] // (a line in several is named by the step it plays in)
export const SAID_FIELDS = Object.freeze([...SAID_IN, 'presentationData'])
export const saidIn = (row) => Object.fromEntries(SAID_IN.filter((key) => row[key] !== undefined).map((key) => [key, row[key]]))
const same = (one, other) => JSON.stringify(one) === JSON.stringify(other)
const layoutOf = (raw) => { try { return raw ? sanitizeLayout(raw).layout : null } catch { return null } }

function forgetNotes(slate, hidden, kept, sent) {
  if (!hidden.size) return null
  const now = layoutOf(sent), layouts = [...[kept].flat().map((row) => layoutOf(row?.presentationData)), now]
  // (styles name their captions alike: those of the layout that goes out are judged, not an older one's of the same name)
  const words = forgetting(slate.nodes, hidden, layouts), undrawn = undrawnOf(slate.nodes, hidden, now ? [now] : layouts, layouts)
  // (a timetable says nothing of such a note either: when it comes, who drags it, where it is typed)
  const forget = (deck, mark) => { const out = words(deck, mark); return out?.timetable ? { ...out, timetable: timetableWithout(out.timetable, undrawn) } : out }
  return Object.assign(forget, words, { hidden, undrawn, onLines: wordsOnTheirLines(slate.nodes, hidden) })
}
// The page's layout holds a style's titles and captions as notes of their own (presentationCompose.mjs names them so), with the
// words they had then: the style may be off the slate by now, or a caption of the same name say something else.
const artIn = (layout) => (layout?.nodes || []).flatMap((node) => [...(/^sb-stage-/.test(node.nodeId) ? [{ options: { id: node.nodeId, text: node.description, styleRole: 'caption' } }] : []), ...artIn({ nodes: node.childrenNodes })])
// Those notes as a layout has them: a note may have been written anew, or taken off, since a caption quoted it.
const wereIn = (layout, hidden) => (layout?.nodes || []).flatMap((node) => [...(hidden.has(String(node.nodeId)) && node.description ? [{ options: { id: String(node.nodeId), text: node.description } }] : []), ...wereIn({ nodes: node.childrenNodes }, hidden)])
/** The ids of those notes and of what a style wrote out of them, on the slate or in these layouts. known: every layout with their words. */
export const undrawnOf = (nodes, hidden, layouts = [], known = layouts) => new Set([...hidden, ...quotingArt([...(nodes || []), ...known.flatMap((one) => wereIn(one, hidden)), ...layouts.flatMap(artIn)], hidden)].map(String))
/**
 * What takes the words of the notes the slate's boards hide now out of a deck (untold.mjs forgetting), or null when they hide
 * none. slate: as stored (HIDING_FIELDS); kept: the deck's row, or several of one slate; sent: a layout the page sent with it.
 * Its hidden: those notes' ids; its undrawn: those and what a style wrote out of them; its onLines: the words on the lines that end on them.
 */
export const forgetHiddenOf = (slate, kept, sent = null) => (slate ? forgetNotes(slate, waitingNotes(slate), kept, sent) : null)
/** The same for every note a board could hide: a page may have been opened before the board was answered. */
export const forgetHeldOf = (slate, kept) => (slate ? forgetNotes(slate, heldNotes(slate), kept, null) : null)

// Both are stored as they are or as text; text that cannot be read is no deck's copy, and goes out as none.
const reading = (stored, change) => {
  if (typeof stored !== 'string') return change(stored)
  try { return JSON.stringify(change(JSON.parse(stored))) } catch { return null }
}
export const layoutWithout = (layout, hidden) => reading(layout, (one) => wordless(one, hidden))
// (and without the lines that end on those notes: they have words of their own)
const copyWithout = (slateJSON, hidden) => reading(slateJSON, (copy) => withoutTheseNotes(copy, new Set([...hidden, ...quotingArt(copy.nodes, hidden)])))

/**
 * One slate's decks (rows as stored; null stays null) as they are shown or read now: the rows given are never changed.
 * marker(row): for whoever edits them, the deckMarker of each: a line left out says that it is hidden, not empty, and finds its
 * words again when it comes back (hidden-lines.mjs, linesBack). ever: also without the notes a board shows now that it is answered.
 */
export function decksWithoutHidden(rows, slate, { marker = null, ever = false } = {}) {
  const forget = (ever ? forgetHeldOf : forgetHiddenOf)(slate, rows.filter(Boolean))
  return forget ? rows.map((row) => {
    if (!row) return row
    const shown = forget(saidIn(row), marker?.(row))
    return {
      ...row, ...shown,
      ...(row.presentationData && { presentationData: layoutWithout(row.presentationData, forget.undrawn) }),
      // (a version published before: its drawing and its copy of the slate)
      ...(row.svg && { svg: drawnWithout(row.svg, forget.undrawn, forget.onLines) }), ...(typeof row.slateJSON === 'string' && { slateJSON: copyWithout(row.slateJSON, forget.hidden) }),
    }
  }) : rows
}

/** Whether a published deck (its row, as a visitor is sent it) still shows a note the slate's boards hide now. slate: as stored (HIDING_FIELDS). */
export function stillShows(row, slate) {
  const forget = forgetHiddenOf(slate, row)
  if (!forget) return false
  const said = Object.fromEntries(SHOWN_IN.filter((key) => row[key] != null).map((key) => [key, row[key]]))
  if (!same(forget(said), said)) return true
  const has = (raw, tells) => { try { const one = typeof raw === 'string' ? JSON.parse(raw) : raw; return Boolean(one) && tells(one) } catch { return false } }
  if (has(row.presentationData, (layout) => !same(wordless(layout, forget.undrawn), layout))) return true
  if (has(row.slateJSON, (copy) => (copy.nodes || []).some((node) => forget.undrawn.has(String(node?.options?.id))))) return true
  return typeof row.svg === 'string' && drawnWithout(row.svg, new Set()) !== drawnWithout(row.svg, forget.undrawn, forget.onLines)
}

/**
 * A published deck (its row) as whoever only reads the slate is given it: its picture was taken with those notes, so it goes with
 * them. What it says of a quiz's answers goes too (common/unanswered.mjs): the quiz itself is given to them unanswered.
 */
export function deckForReader(row, slate) {
  const shown = withTimetable(decksWithoutHidden([rowUnanswered(row, slate)], slate)[0], { given: true })
  if (!stillShows(row, slate)) return shown
  const { imageUrl: _url, imageWidth: _width, imageHeight: _height, ...withoutPicture } = shown
  return withoutPicture
}

/** A deck's row as its owner has it: what a published one keeps from its visitors put back. held: its HELD_WORDS field. */
export const storedDeck = (row, held) => (row && held ? { ...row, ...held.words } : row)

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date)
/** The mark of a hidden line: made of its words with a key only this server has (deckMarker's key), for this deck alone. */
export const deckMarker = (key, row) => (words) => createHmac('sha256', key).update(JSON.stringify([row.slateShareId ?? '', row._id ?? '', 'line', words])).digest('base64url').slice(0, 32)

const MOST_REWRITTEN = 100
// (lists of notes, or of what a person wrote by hand, never of lines)
const NO_LINES = new Set(['nodeIds', 'sid', 'lit', 'own', 'hide', 'decor', 'box', 'camera', 'hand'])
const STEPS_ONLY = new Set(['viewpoints', 'updatedViewpoint'])
const READ_OUT = new Set(['narrative', 'caption', 'headline', 'closing', 'title'])
/**
 * What a page or a style sends back of a deck, with the words of its hidden lines (hidden-lines.mjs): each is found by its mark
 * among the lines of the deck as it is stored, wherever its step stands now and whatever notes it has.
 *   stored: the row, whole (asStored); mark: its deckMarker; rewritten: its REWRITTEN field; also: more of the deck to look in
 * → { back(value), lost(): how many marks fit nothing, over(): [[line, the words written over it]] in the steps, words(mark): the line it stands for now, or null, rewritten(more): the REWRITTEN field to save, or null when
 *   nothing is new (more: Map(line → the words written for it in the publish window)) }
 */
export function linesBack(stored, mark, { rewritten = null, also = null } = {}) {
  // (what plays now comes before what was written over it, and that before what only remembers a line: its earlier changes, its check)
  const known = new Map()
  const linesOf = (name, values) => {
    if (!known.has(name)) {
      const found = new Map()
      const go = (value) => { if (typeof value === 'string') { if (value) found.set(mark(value), value) } else if (value && typeof value === 'object' && !(value instanceof Date)) for (const [key, one] of Object.entries(value)) if (!NO_LINES.has(key)) go(one) }
      values().forEach(go); known.set(name, found)
    }
    return known.get(name)
  }
  const inSteps = () => linesOf('steps', () => [stored.viewpoints]), inPlay = () => linesOf('play', () => [stored.direction, stored.deck, stored.viewpoints]), anywhere = () => linesOf('all', () => [also, saidIn(stored)])
  // What was written over a line, by its mark. Two lines of the same words that became different ones: '', nobody can say which.
  const instead = new Map(Object.entries(rewritten ?? {}))
  const written = (one) => { let words, at = one; for (let i = 0; i < 20 && instead.has(at); i += 1) { words = instead.get(at); if (!words) return null; at = mark(words); if (anywhere().has(at)) return words } return words }
  // (a page that had the words itself sends them: the same line, found the same way)
  const markOf = (one) => (typeof one === 'string' ? one : mark(one.was))
  const asked = new Set(), typed = new Map()
  const finder = (key) => (sent) => {
    const one = markOf(sent), plays = key === 'viewpointsManuallyChanged' ? anywhere() : STEPS_ONLY.has(key) ? inSteps() : inPlay()
    if (STEPS_ONLY.has(key)) asked.add(one)
    if (plays.has(one)) return plays.get(one)
    const now = written(one)
    return now === null ? null : now ?? anywhere().get(one) ?? sent.was ?? null
  }
  const tell = (line, words) => { if (mark(words) !== line) typed.set(line, (typed.get(line) ?? new Set()).add(words)) }
  // What to keep of the lines written over in this save. Where the same line stands twice and one of them is still blank, that
  // one goes on standing for what it was; once both are written over, a page that has the old mark cannot say which it means.
  const news = () => new Map([...typed].flatMap(([line, words]) => {
    const was = instead.get(line), there = inSteps().has(line)
    if (asked.has(line)) return there ? [[line, '']] : []
    const unclear = words.size > 1 || was === '' || (was !== undefined && there && !words.has(was))
    return [[line, unclear ? '' : [...words][0]]]
  }))
  const over = [], wordsOf = (one) => inSteps().get(one) ?? written(one) ?? anywhere().get(one)
  let lost = 0
  return {
    back(value) {
      const one = (part, key) => {
        const got = wordsBack(part, finder(key), (was, words) => { tell(markOf(was), words); const line = key === 'viewpoints' && wordsOf(markOf(was)); if (line && line !== words) over.push([line, words]) })
        lost += got.lost.length
        return got.value
      }
      const plays = ([key]) => SAID_IN.includes(key) || STEPS_ONLY.has(key)
      if (!isObject(value)) return one(value, null)
      const parts = Object.entries(value)
      return { ...one(Object.fromEntries(parts.filter((part) => !plays(part))), null), ...Object.fromEntries(parts.filter(plays).map(([key, part]) => [key, one(part, key)])) }
    },
    lost: () => lost,
    over: () => over,
    words: (line) => wordsOf(line) ?? null,
    rewritten: (more = null) => {
      const fresh = news()
      for (const [was, words] of more ?? []) fresh.set(mark(was), words)
      return fresh.size ? Object.fromEntries([...[...instead].filter(([one]) => !fresh.has(one)), ...fresh].slice(-MOST_REWRITTEN)) : null
    },
  }
}
const sameNotes = (one, other) => { const key = (step) => JSON.stringify([step?.nodeIds ?? []].flat().map(String).sort()); return key(one) === key(other) }
const countLines = (value, counts = new Map()) => {
  if (typeof value === 'string') { if (value.trim()) counts.set(value, (counts.get(value) ?? 0) + 1) } else if (value && typeof value === 'object' && !(value instanceof Date)) for (const [key, one] of Object.entries(value)) if (!NO_LINES.has(key)) countLines(one, counts)
  return counts
}
/**
 * Whether a save's steps lose a line a board can hide. Every one of them that is stored comes back, by its mark or its words,
 * unless the save says it was meant: it was written over (over), its step was deleted (deleted), or the page that changed the
 * step had the words themselves, not their mark (before: that step as the page had it). A step whose notes have all left the
 * slate goes with them.
 *   stored: the row, whole; now: the steps sent, with their words back; notes: the ids of the slate's notes
 *   told: forgetHeldOf(...).told; changed: the step named as changed, from a page that sends no before
 */
export function stepsLose({ stored, now, over = [], before = null, changed = null, deleted = null, notes, told }) {
  // (a deck nobody wrote: the page plays its own steps of the slate)
  if (stored.automatic === true) return false
  const was = (stored.viewpoints || []).filter((step) => { const ids = [step?.nodeIds ?? []].flat(); return !ids.length || ids.some((id) => notes.has(String(id))) })
  const need = countLines(was), have = countLines(now), meant = countLines(withoutMarks(before)), standing = countLines(stored.viewpoints)
  // (words written over it in an earlier save stand in its place already)
  for (const [line, words] of over) { if (standing.get(words) > 0) standing.set(words, standing.get(words) - 1); else countLines(line, meant) }
  const short = (line) => told(line) && need.get(line) > (have.get(line) ?? 0) + (meant.get(line) ?? 0)
  const goes = (step) => { const one = step && was.find((each) => sameNotes(each, step) && [...countLines(each).keys()].some(short)); if (one) countLines(one, meant) }
  if (deleted) { countLines(deleted, meant); goes(deleted) }
  if (String(changed?.narrative ?? '').trim()) goes(changed)
  // (a deck with a look is composed again from its direction: what counts is a line that is blank where one was)
  if (stored.direction?.steps || stored.deck) return linesBlanked(was, now, told, meant)
  return [...need.keys()].some(short)
}
/** Whether a line a board can hide is blank in what came back of it, in its own place, and nowhere else in it. meant: Map(line → times it was meant) */
export function linesBlanked(was, now, told, meant = new Map()) {
  const there = countLines(now)
  const go = (one, other) => {
    if (typeof one === 'string') return typeof other === 'string' && !other.trim() && Boolean(one) && told(one) && !there.has(one) && !meant.has(one)
    if (!one || typeof one !== 'object' || one instanceof Date || !other || typeof other !== 'object') return false
    if (Array.isArray(one)) return Array.isArray(other) && one.some((part, i) => go(part, part?.nodeIds && !sameNotes(part, other[i]) ? other.find((each) => sameNotes(part, each)) ?? other[i] : other[i]))
    return Object.keys(one).some((key) => !NO_LINES.has(key) && go(one[key], other[key]))
  }
  return go(was, now)
}
/**
 * Whether a save from a page that knows no marks (opened before they were) would lose a line a board can hide: one that is in
 * what is stored and not in what was sent, which has a line without words. told: forgetHeldOf(...).told
 */
export function losesLines(was, sent, told) {
  const lines = (value) => { const out = []; const go = (one, key) => { if (typeof one === 'string') out.push([key, one]); else if (one && typeof one === 'object' && !(one instanceof Date)) for (const [name, part] of Object.entries(one)) go(part, Array.isArray(one) ? key : name) }; go(value, ''); return out }
  const now = lines(sent), there = new Set(now.map(([, line]) => line))
  return now.some(([key, line]) => READ_OUT.has(key) && !line) && lines(was).some(([, line]) => line && !there.has(line) && told(line))
}
/** The look a deck has, kept whole as it first wears a style (BEFORE_STYLE). id: the slate's own record of it, which may have hidden lines blank. */
export const lookBeforeStyle = (row, id) => ({ id, style: row.style ?? null, direction: row.direction ?? null, viewpoints: row.viewpoints ?? null, steps: row.deck?.steps ?? null })
/**
 * The steps "Revert to original" brings back, with the lines the slate's kept original may have blank and does not mark: each
 * from the same step in one of sources (lists of steps, as stored). What none of them has stays blank.
 */
export function revertedSteps(steps, sources, told) {
  const lists = sources.filter(Array.isArray)
  return steps.map((step, i) => {
    if (String(step.narrative ?? '').trim()) return step
    for (const source of lists) {
      const alike = source.filter((one) => sameNotes(one, step)), from = source[i] && sameNotes(source[i], step) ? source[i] : alike.length === 1 ? alike[0] : null
      if (from?.narrative && told(from.narrative)) return { ...step, narrative: from.narrative }
    }
    return step
  })
}
/**
 * A layout as it is kept: a note a board can hide (held: forgetHeldOf), or what a style wrote out of one, which the page could
 * only see without its words and picture, has those it is stored with, unless the note itself (nodes: the slate's) says nothing any more. Same type as sent.
 */
export function layoutKept(was, sent, held, nodes) {
  if (!was || !sent || !held) return sent
  const has = new Map(), empty = new Set((nodes || []).filter((node) => !String(node?.options?.text ?? '').trim() && !node?.options?.image).map((node) => String(node?.options?.id)))
  const read = (list) => (list || []).forEach((node) => { const id = String(node?.nodeId); if (held.undrawn.has(id) && !empty.has(id)) has.set(id, node); read(node?.childrenNodes) })
  reading(was, (one) => { read(one?.nodes); return null })
  if (!has.size) return sent
  const kept = (node) => { const old = node.description ? null : has.get(String(node.nodeId)); return old ? { description: old.description, ...(old.image && { image: old.image }) } : {} }
  const go = (list) => (list || []).map((node) => ({ ...node, ...kept(node), ...(node.childrenNodes && { childrenNodes: go(node.childrenNodes) }) }))
  return reading(sent, (one) => (Array.isArray(one?.nodes) ? { ...one, nodes: go(one.nodes) } : one))
}

const UNSAID = 'Left out: a board on the slate still hides this answer.'
/**
 * A person's conversation with the model about their plan (rows as stored), as the model reads it now: the plan it made without
 * the lines that give an answer away, a message that does as one sentence that says so, and the slate as it is now
 * (systemPrompt, for a stored one that has the answer). ours: Slatebox's own sentences in it, which say nothing of any note.
 */
export function conversationWithout(rows, forget, { systemPrompt, ours = [] }) {
  const tells = (value) => forget.told(typeof value === 'string' ? value : JSON.stringify(value))
  const words = (text) => {
    if (ours.includes(text) || !tells(text)) return text
    try { const plan = JSON.parse(text), left = isObject(plan) ? JSON.stringify(forget(plan)) : text; return tells(left) ? UNSAID : left } catch { return UNSAID }
  }
  const part = (one) => {
    if (typeof one === 'string') return words(one)
    if (!isObject(one)) return one
    if (typeof one.text === 'string') return { ...one, text: words(one.text) }
    if (one.content != null) return { ...one, content: content(one.content) }
    if (!isObject(one.input)) return one
    const input = forget(one.input)
    return { ...one, input: tells(input) ? {} : input }
  }
  const content = (value) => (Array.isArray(value) ? value.map(part) : words(value))
  return rows.map((row) => ({
    ...row,
    ...(row.systemPrompt && tells(row.systemPrompt) && { systemPrompt }),
    ...(row.prompt && { prompt: { ...row.prompt, content: content(row.prompt.content) } }),
  }))
}

/**
 * How to write a change to a deck. row: as stored; held: its HELD_WORDS field, if any; set: the change, made from the stored
 * deck; slate: as stored. A published deck that keeps words from its visitors goes on keeping them. → { $set, $unset? }
 */
export function deckChange(row, held, set, slate) {
  if (!held) return { $set: set }
  // (no longer published: it is its owner's alone, and whole again)
  if (row.isPublished !== true) return { $set: { ...held.words, ...set }, $unset: { [HELD_WORDS]: '' } }
  const forget = forgetNotes(slate ?? { nodes: [] }, new Set([...held.ids, ...(slate ? waitingNotes(slate) : [])]), { ...row, ...held.words }, set.presentationData)
  const words = { ...held.words }, out = { ...set }
  for (const key of Object.keys(set)) {
    if (key === 'presentationData') out[key] = layoutWithout(set[key], forget.undrawn)
    else if (SAID_IN.includes(key) && key !== 'speakerNotes') out[key] = forget({ [key]: set[key] })[key]
    delete words[key]
    if (!same(out[key], set[key])) words[key] = set[key]
  }
  return { $set: { ...out, [HELD_WORDS]: { ids: held.ids, words } } }
}

/** What a published deck has to keep from its visitors: the fields of full (its owner's) that shown (theirs) has otherwise. */
export function heldWords(full, shown, forget) {
  const words = Object.fromEntries(Object.keys(shown).filter((key) => full[key] !== undefined && !same(full[key], shown[key])).map((key) => [key, full[key]]))
  return Object.keys(words).length ? { ids: [...forget.hidden].map(String), words } : null
}

/** Whether lines a published deck went out without can be shown by now: its board was answered since. held: its HELD_WORDS field; slate: as stored. */
export const canShowAgain = (held, slate) => {
  if (!held?.ids?.length || !SHOWN_IN.some((key) => key in held.words)) return false
  const waiting = new Set([...(slate ? waitingNotes(slate) : [])].map(String))
  return held.ids.some((id) => !waiting.has(id))
}

/**
 * The lines of a deck a visitor would read and forget leaves out, each once, for its owner to see before publishing.
 * → [{ line, step, what, text }] line: its mark (deckMarker); step: its first step (0 the first), or null (the presentation's name or description)
 */
export function linesLeftOut(full, forget, mark) {
  const found = new Map()
  const add = (text, step, what) => { if (!found.has(text)) found.set(text, { step, what }) }
  const go = (was, now, step, what) => {
    if (typeof was === 'string') { if (was && now === '') add(was, step, what) } else if (was && typeof was === 'object' && !(was instanceof Date)) for (const key of Object.keys(was)) go(was[key], now?.[key], step, what)
  }
  for (const key of SHOWN_IN) {
    const was = full[key], now = forget({ [key]: was })[key]
    if (typeof was === 'string') go(was, now, null, key)
    else if (was) {
      const steps = Array.isArray(was) ? was : was.steps
      if (Array.isArray(steps)) steps.forEach((step, at) => go(step, (Array.isArray(now) ? now : now.steps)[at], at, 'step'))
      if (!Array.isArray(was)) go({ ...was, steps: null }, now, null, 'step')
    }
  }
  return [...found].map(([text, where]) => ({ ...where, text })).sort((a, b) => (a.step ?? -1) - (b.step ?? -1)).map((one) => ({ line: mark(one.text), ...one }))
}
/** A deck with other words for some of its lines, wherever each stands. rewritten: Map(the line's text → the new one). */
export function rewriteLines(deck, rewritten) {
  if (!rewritten.size) return deck
  const go = (value) => {
    if (typeof value === 'string') return rewritten.get(value) ?? value
    if (Array.isArray(value)) return value.map(go)
    return isObject(value) ? Object.fromEntries(Object.entries(value).map(([key, one]) => [key, key === 'nodeIds' ? one : go(one)])) : value
  }
  return go(deck)
}
