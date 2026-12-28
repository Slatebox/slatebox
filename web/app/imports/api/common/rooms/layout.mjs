// Join by phone, what a room draws on the slate: plans of native notes (slateboxjs/operations add_nodes,
// update_nodes, delete_nodes) for the save core to save once. Nothing here writes; the actions save.
//
//   resultsPlan    a revealed poll, rating or pace check as a bar chart made of notes: a heading (how many
//                  answered, a rating's average), then one row per option in the kind's own order (a poll's
//                  options as written, a rating 1 to 5, a pace check too slow / just right / too fast): its
//                  label, a rectangle as long as its count, and the count with its share.
//   questionsPlan  the questions the host showed or answered, as a list of notes, most upvoted first;
//                  answered ones struck through (and said to be answered, for screen readers).
//   joinCardPlan   the join card: the QR (a photo note the server stored), the short link and the typed
//                  code in large letters beside it. The QR never goes without the typed code.
//   askCardPlan    Ask the room on a step: the question card and an empty results area under it.
//
// Every note carries a groupId, so a drawing moves as one; ids are short (a hash of the room's or activity's
// own id), so they always fit the note id rule (1 to 64 of A-Z a-z 0-9 _ -). No note holds a seat id or a
// nickname: only option labels, counts and the questions' own words. Pure, no DOM, no Meteor.

import { askOf } from './activity.mjs'

export const LABEL_MAX = 48
export const QUESTION_NOTE_MAX = 200
export const QUESTIONS_LISTED = 20
export const RESULTS_AREA = Object.freeze({ width: 720, height: 400 })
export const JOIN_CARD = Object.freeze({ width: 820, height: 380, qr: 320, pad: 30 })
export const ASK_CARD = Object.freeze({ width: 720, cardHeight: 160, gap: 24 })
export const GAP = 80
// Where notes go on a slate with none.
const EMPTY_ORIGIN = Object.freeze({ x: 5000, y: 5000 })

const INK = '#1f2a22'
const MUTED = '#5b6660'
const BAR = '#2f6db3'
const BAR_BEFORE = '#9fbde0' // the round before, beside this one
const CARD = '#ffffff'
const EDGE = '#c9d2cc'
const LINE = 20 // the smallest side of a note with words
const CARD_PAD = 12 // the room left and right of words in a box, beside the 5 the engine keeps
const THIN = 2 // the smallest side the engine takes: a bar for one of a great many

// ── Small pure helpers ─────────────────────────────────────────────────────────────────────────────────

/** A short, stable key for an id (FNV-1a, base36): note ids stay within 64 characters. */
/* eslint-disable no-bitwise -- a hash */
export function shortKey(id) {
  const h = [...String(id)].reduce((acc, ch) => Math.imul(acc ^ ch.codePointAt(0), 0x01000193) >>> 0, 0x811c9dc5)
  return h.toString(36).padStart(7, '0')
}
/* eslint-enable no-bitwise */

/** Words cut to max characters at a word where it can, with an ellipsis. */
export function truncate(text, max = LABEL_MAX) {
  const words = String(text ?? '').replace(/\s+/g, ' ').trim()
  if (words.length <= max) return words
  const cut = words.slice(0, max - 1)
  const space = cut.lastIndexOf(' ')
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`
}

/** Text drawn struck through (each character followed by U+0336). */
export const strike = (text) => [...String(text)].map((ch) => (ch === ' ' ? ch : `${ch}̶`)).join('')

const finite = (n) => typeof n === 'number' && Number.isFinite(n)
const boxOfOptions = (o) => (o && finite(o.xPos) && finite(o.yPos) ? { x: o.xPos, y: o.yPos, width: Number(o.width) || 0, height: Number(o.height) || 0 } : null)

/** The box around notes (all of them, or those whose id is in ids), or null when none is placed. */
export function boxOf(nodes = [], ids = null) {
  const want = ids ? new Set([ids].flat().map(String)) : null
  const boxes = (nodes || [])
    .filter((node) => !want || want.has(String(node?.options?.id)))
    .map((node) => boxOfOptions(node?.options))
    .filter(Boolean)
  if (!boxes.length) return null
  const x = Math.min(...boxes.map((b) => b.x))
  const y = Math.min(...boxes.map((b) => b.y))
  return { x, y, width: Math.max(...boxes.map((b) => b.x + b.width)) - x, height: Math.max(...boxes.map((b) => b.y + b.height)) - y }
}

/** Where a drawing goes: to the right of `box` (a step's notes), else of every note, top-aligned. */
export function placeBeside(nodes, box = null) {
  const around = box || boxOf(nodes)
  if (!around) return { ...EMPTY_ORIGIN }
  return { x: Math.round(around.x + around.width + GAP), y: Math.round(around.y) }
}

const hits = (a, b, gap) => a.x < b.x + b.width + gap && b.x < a.x + a.width + gap && a.y < b.y + b.height + gap && b.y < a.y + a.height + gap

/**
 * Where a drawing of `size` goes so it covers nothing in `taken` (boxes: the slate's notes and its boards' rooms):
 * `at` (its top-left) when that is free, else the nearest free spot in rings around it, else past the right of
 * everything, level with `at`. → { x, y }.
 */
export function clearSpot(at, size, taken = [], { gap = 40, step = 120, rings = 16 } = {}) {
  const boxes = (taken || []).filter((b) => b && [b.x, b.y, b.width, b.height].every(finite))
  const box = (x, y) => ({ x: Math.round(x), y: Math.round(y), width: size.width, height: size.height })
  const free = (b) => !boxes.some((other) => hits(b, other, gap))
  if (free(box(at.x, at.y))) return { x: Math.round(at.x), y: Math.round(at.y) }
  // ring by ring, nearest first; on a tie, right, then below (a slate reads left to right, top to bottom)
  const ring = (r) => Array.from({ length: 2 * r + 1 }, (_, k) => k - r).flatMap((i) => [[r, i], [i, r], [-r, i], [i, -r]])
    .sort((a, b) => Math.hypot(...a) - Math.hypot(...b) || b[0] - a[0] || b[1] - a[1])
  const found = Array.from({ length: rings }, (_, r) => ring(r + 1)).flat()
    .map(([dx, dy]) => box(at.x + dx * step, at.y + dy * step))
    .find(free)
  if (found) return { x: found.x, y: found.y }
  const right = Math.max(...boxes.map((b) => b.x + b.width))
  return { x: Math.round(right + GAP), y: Math.round(at.y) }
}

const stepIds = (point) => [point?.nodeIds ?? []].flat().filter((id) => typeof id === 'string' && id)

/**
 * The step that shows any of `ids` closest: of the steps holding one, the one framing the fewest notes (a segment,
 * not an overview of the whole slate), `preferred` on a tie. `preferred` when no step does (or there is no deck).
 * `deck`: { viewpoints: [{ nodeIds }] } (a saved deck, or the steps the presenter plays).
 */
export function stepHolding(deck, ids, preferred = 0) {
  const want = new Set(ids.filter(Boolean).map(String))
  const points = deck?.viewpoints || []
  let best = null
  points.forEach((point, i) => {
    const held = stepIds(point)
    if (!held.some((id) => want.has(id))) return
    const most = best === null ? Infinity : stepIds(points[best]).length
    if (held.length < most || (held.length === most && i === preferred)) best = i
  })
  return best ?? preferred
}

const note = (id, group, { text, x, y, width, height, shape = 'rectangle', style = {} }) => ({
  kind: 'add_nodes',
  count: 1,
  ids: [id],
  shape,
  ...(text !== undefined && { text }),
  x: Math.round(x),
  y: Math.round(y),
  width: Math.max(LINE, Math.round(width)),
  height: Math.max(LINE, Math.round(height)),
  style: { groupId: group, ...style },
})

/** A bar as long as its number: count of `of`, `max` long when they are all of them. Zero has none, here or anywhere: a stub looks like an answer. */
const barOf = (id, group, { count, of, max, x, y, height, color }) => (count > 0 && of > 0
  ? [{ ...note(id, group, { x, y, width: max, height, style: { backgroundColor: color, borderWidth: 0 } }), width: Math.max(THIN, Math.round((max * count) / of)) }] : [])

const WIDE = /[\u1100-\u115f\u2e80-\u303e\u3041-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]|\p{Extended_Pictographic}/u
/** How many letters wide some words are: Chinese, Japanese and Korean letters and emoji are nearly two. */
const lettersOf = (text) => [...String(text)].reduce((sum, ch) => sum + (WIDE.test(ch) ? 1.8 : 1), 0)

const label = (style = {}) => ({ backgroundColor: 'transparent', borderWidth: 0, foregroundColor: INK, fontSize: 18, textYAlign: 'middle', ...style })

// ── Results ────────────────────────────────────────────────────────────────────────────────────────────

/** The note ids of an activity's results start with this. */
export const resultsPrefix = (activityId) => `rr${shortKey(activityId)}-`

/**
 * A revealed activity as a bar chart. activity: { id, kind, publicPart }. results: resultRows' answer
 * { responders, rows: [{ label, count, percent }], average? }. area: the box to draw in (the step's results area),
 * or null to go beside the slate's notes. earlier: the round before of a question asked again ({ round, results }), drawn
 * on the left of this one. → { message, operations, noteIds }.
 */
export function resultsPlan({ activity, results, earlier = null, area = null, nodes = [] } = {}) {
  const prefix = resultsPrefix(askOf(activity))
  const group = `${prefix}all`
  const rows = Array.isArray(results?.rows) ? results.rows : []
  const responders = Number.isInteger(results?.responders) ? results.responders : 0
  const at = area && finite(area.x) && finite(area.y) ? area : { ...placeBeside(nodes), ...RESULTS_AREA }
  const width = Math.max(360, finite(at.width) ? at.width : RESULTS_AREA.width)
  const height = Math.max(160, finite(at.height) ? at.height : RESULTS_AREA.height)
  const headingHeight = 44
  const rowGap = 8
  const rowHeight = rows.length ? Math.max(LINE + 4, Math.min(56, Math.floor((height - headingHeight - rowGap * rows.length) / rows.length))) : 0
  const labelWidth = Math.round(width * 0.36)
  const countWidth = 130
  const barMax = Math.max(LINE, width - labelWidth - countWidth - 24)
  const top = Math.max(...rows.map((row) => (Number.isInteger(row?.count) ? row.count : 0)), 0)

  if (earlier?.results?.responders > 0) return roundsPlan({ prefix, group, at, width, height, headingHeight, rowGap, activity, earlier, results: { ...results, rows, responders } })

  const answered = responders === 1 ? '1 answer' : `${responders} answers`
  const average = activity?.kind === 'rating' && finite(results?.average) ? ` · average ${results.average} of 5` : ''
  const operations = [
    note(`${prefix}h`, group, {
      text: responders ? `${answered}${average}` : 'No answers yet',
      x: at.x + CARD_PAD, y: at.y, width: width - CARD_PAD * 2, height: headingHeight,
      style: label({ fontSize: 20, textXAlign: 'left' }),
    }),
  ]
  rows.forEach((row, i) => {
    const count = Number.isInteger(row?.count) && row.count > 0 ? row.count : 0
    const percent = Number.isInteger(row?.percent) ? row.percent : 0
    const y = at.y + headingHeight + rowGap + i * (rowHeight + rowGap)
    operations.push(note(`${prefix}l${i}`, group, {
      text: truncate(row?.label ?? ''), x: at.x, y, width: labelWidth, height: rowHeight,
      style: label({ textXAlign: 'right', fontSize: 16 }),
    }))
    operations.push(...barOf(`${prefix}b${i}`, group, { count, of: top, max: barMax, x: at.x + labelWidth + 12, y, height: rowHeight, color: BAR }))
    operations.push(note(`${prefix}c${i}`, group, {
      text: `${count} (${percent}%)`, x: at.x + width - countWidth, y, width: countWidth, height: rowHeight,
      style: label({ textXAlign: 'left', fontSize: 16, foregroundColor: MUTED }),
    }))
  })
  return {
    message: `Audience results: ${answered}.`,
    operations,
    noteIds: operations.map((op) => op.ids[0]),
  }
}

/**
 * A question asked again: two rounds side by side, a row per option. Its label, then a column for the round before and one
 * for now, each a bar as long as its share of that round's answers with the count over them ("3 of 8", "7 of 8"). The round now
 * has the ids of a single drawing (h, l0, b0, c0), the one before h1, b10, c10, so either drawing replaces the other.
 */
function roundsPlan({ prefix, group, at, width, height, headingHeight, rowGap, activity, earlier, results }) {
  // a few options take the whole box, in letters read from the back of a room; ten rows, long options or a hall's counts stay small
  const rowHeight = Math.max(LINE + 4, Math.min(96, Math.floor((height - headingHeight - rowGap * results.rows.length) / Math.max(1, results.rows.length))))
  const counted = String(Math.max(earlier.results.responders, results.responders)).length
  const labels = results.rows.map((row) => String(row?.label ?? '').trim())
  const wide = Math.round(width * 0.28)
  // short options (2/5, Yes) leave their room to the bars
  const narrow = Math.min(wide, Math.max(90, Math.round(Math.max(0, ...labels.map(lettersOf)) * 15) + 24))
  const large = rowHeight >= 60 && counted <= 2 && (width - narrow - 40) / 2 - 128 >= 100 && labels.every((one) => lettersOf(one) <= 24 && one.split(/\s+/).every((word) => lettersOf(word) <= 13))
  const size = large ? 22 : 16 // under the question's smallest (questionSize)
  const gap = 20
  const labelWidth = large ? narrow : wide
  const column = Math.floor((width - labelWidth - gap * 2) / 2)
  const countWidth = large ? 120 : Math.max(84, Math.round(column * 0.4))
  const barMax = Math.max(LINE, column - countWidth - 8)
  const average = (r) => (activity?.kind === 'rating' && finite(r?.average) ? ` · average ${r.average}` : '')
  const columns = [
    { name: earlier.round === 1 ? 'First' : 'Before', results: earlier.results, x: at.x + labelWidth + gap, color: BAR_BEFORE, ink: MUTED, ids: { h: 'h1', b: 10, c: 10 } },
    { name: 'Now', results, x: at.x + labelWidth + gap + column + gap, color: BAR, ink: INK, ids: { h: 'h', b: 0, c: 0 } },
  ]
  const operations = columns.map((c) => note(`${prefix}${c.ids.h}`, group, {
    text: `${c.name}${average(c.results)}`, x: c.x, y: at.y, width: column, height: headingHeight, style: label({ fontSize: large && !average(c.results) ? 22 : 20, textXAlign: 'left' }),
  }))
  results.rows.forEach((row, i) => {
    const y = at.y + headingHeight + rowGap + i * (rowHeight + rowGap)
    operations.push(note(`${prefix}l${i}`, group, {
      text: truncate(row?.label ?? ''), x: at.x, y, width: labelWidth, height: rowHeight, style: label({ textXAlign: 'right', fontSize: size }),
    }))
    columns.forEach((c) => {
      const all = c.results.responders || 0
      const count = c.results.rows?.[i]?.count || 0
      operations.push(...barOf(`${prefix}b${c.ids.b + i}`, group, { count, of: all, max: barMax, x: c.x, y, height: rowHeight, color: c.color }))
      operations.push(note(`${prefix}c${c.ids.c + i}`, group, {
        text: `${count} of ${all}`, x: c.x + column - countWidth, y, width: countWidth, height: rowHeight, style: label({ textXAlign: 'left', fontSize: size, foregroundColor: c.ink }),
      }))
    })
  })
  return {
    message: `Audience results: ${columns[0].name.toLowerCase()} ${earlier.results.responders} answers, now ${results.responders}.`,
    operations,
    noteIds: operations.map((op) => op.ids[0]),
  }
}

// ── Questions ──────────────────────────────────────────────────────────────────────────────────────────

export const questionsPrefix = (roomId) => `rq${shortKey(roomId)}-`
/** Whether a note holds what people sent from their phones: a result (resultsPrefix) or the questions (questionsPrefix). */
export const isAnswersNote = (id) => typeof id === 'string' && /^r[rq][0-9a-z]{7}-/.test(id)

/**
 * The questions the host showed or answered, as a list. questions: [{ id, text, status, upvotes }] (pending and
 * hidden ones are left out). → { message, operations, noteIds }.
 */
export function questionsPlan({ roomId, questions = [], area = null, nodes = [] } = {}) {
  const prefix = questionsPrefix(roomId)
  const group = `${prefix}all`
  const listed = (questions || [])
    .filter((q) => q && (q.status === 'shown' || q.status === 'answered') && typeof q.text === 'string' && q.text.trim())
    .sort((a, b) => (b.upvotes || 0) - (a.upvotes || 0) || (a.at || 0) - (b.at || 0))
    .slice(0, QUESTIONS_LISTED)
  const at = area && finite(area.x) && finite(area.y) ? area : placeBeside(nodes)
  const width = Math.max(360, finite(area?.width) ? area.width : RESULTS_AREA.width)
  const rowHeight = 56
  const operations = [
    note(`${prefix}h`, group, {
      text: listed.length ? 'Questions from the room' : 'No questions yet',
      x: at.x, y: at.y, width, height: 44, style: label({ fontSize: 20, textXAlign: 'left' }),
    }),
  ]
  listed.forEach((q, i) => {
    const words = truncate(q.text, QUESTION_NOTE_MAX)
    const votes = q.upvotes ? ` (${q.upvotes} up)` : ''
    const answered = q.status === 'answered'
    operations.push(note(`${prefix}q${i}`, group, {
      text: answered ? `${strike(words)} (answered)${votes}` : `${words}${votes}`,
      x: at.x, y: at.y + 52 + i * (rowHeight + 8), width, height: rowHeight,
      style: { backgroundColor: CARD, borderColor: EDGE, borderWidth: 1, foregroundColor: answered ? MUTED : INK, fontSize: 16, textXAlign: 'left', textYAlign: 'middle' },
    }))
  })
  return { message: `Audience questions: ${listed.length}.`, operations, noteIds: operations.map((op) => op.ids[0]) }
}

// ── Join card ──────────────────────────────────────────────────────────────────────────────────────────

export const joinCardPrefix = (roomId) => `rj${shortKey(roomId)}-`

/** The short link people type: https://host/j/K7Q4MZ shown without https://. */
export const shortLinkText = (shortLink) => String(shortLink || '').replace(/^https?:\/\//, '')

/**
 * The join card. code: as shown (K7Q-4MZ). shortLink: the /j/<CODE> address without the QR's secret. qr: the
 * stored QR picture { url, width, height }. at: its top-left, or null for beside the slate's notes.
 * → { message, operations, noteIds }. The QR and the typed code are always both on it.
 */
export function joinCardPlan({ roomId, code, shortLink, qr, at = null, nodes = [] } = {}) {
  if (typeof code !== 'string' || !code.trim()) throw new TypeError('joinCardPlan needs the typed code')
  if (!qr?.url) throw new TypeError('joinCardPlan needs the QR picture')
  const prefix = joinCardPrefix(roomId)
  const group = `${prefix}all`
  const place = at && finite(at.x) && finite(at.y) ? at : placeBeside(nodes)
  const { width, height, qr: side, pad } = JOIN_CARD
  const textX = place.x + pad + side + pad
  const textWidth = width - side - pad * 3
  const link = shortLinkText(shortLink)
  const operations = [
    note(`${prefix}card`, group, {
      x: place.x, y: place.y, width, height,
      style: { backgroundColor: CARD, borderColor: EDGE, borderWidth: 2 },
    }),
    {
      kind: 'add_nodes',
      count: 1,
      ids: [`${prefix}qr`],
      photo: { url: qr.url, width: qr.width, height: qr.height, alt: `QR code to join by phone. Or go to ${link} and type the code ${code}.` },
      x: Math.round(place.x + pad),
      y: Math.round(place.y + (height - side) / 2),
      style: { groupId: group },
    },
    note(`${prefix}head`, group, {
      text: 'Join by phone', x: textX, y: place.y + pad, width: textWidth, height: 44,
      style: label({ fontSize: 26, textXAlign: 'left' }),
    }),
    note(`${prefix}code`, group, {
      text: code, x: textX, y: place.y + pad + 60, width: textWidth, height: 120,
      style: label({ fontSize: 76, textXAlign: 'left' }),
    }),
    note(`${prefix}link`, group, {
      text: `Scan the code, or go to ${link}`, x: textX, y: place.y + pad + 196, width: textWidth, height: 80,
      style: label({ fontSize: 20, textXAlign: 'left', foregroundColor: MUTED }),
    }),
  ]
  return { message: `Join card for room ${code}.`, operations, noteIds: operations.map((op) => op.ids[0]) }
}

// ── Ask the room ───────────────────────────────────────────────────────────────────────────────────────

export const askPrefix = (askId) => `ra${shortKey(askId)}-`
/** The panel under the question's words; cards made before it have their color themselves. */
export const askPanelId = (askId) => `${askPrefix(askId)}p`
export const askNoteIds = (askId) => ({ card: `${askPrefix(askId)}q`, results: `${askPrefix(askId)}r` })

/** The question card's words: the question, then a poll's options, a rating's ends. */
export function askCardText(kind, publicPart = {}) {
  const question = String(publicPart?.question || (kind === 'pulse' ? 'How is the pace?' : '')).trim()
  if (kind === 'poll' && Array.isArray(publicPart.options)) return `${question}\n${publicPart.options.map((o) => truncate(o)).join(' · ')}`
  if (kind === 'rating') return `${question}\n1${publicPart.low ? ` ${publicPart.low}` : ''} to 5${publicPart.high ? ` ${publicPart.high}` : ''}`
  if (kind === 'pulse') return `${question}\nToo slow · Just right · Too fast`
  return question
}

/** The largest letters in which the card's words fit it (24 at least): the question is the largest text of its drawing. */
function questionSize(text) {
  const { width, cardHeight } = ASK_CARD
  const lines = (size) => text.split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil((lettersOf(line) * size * 0.56) / (width - CARD_PAD * 2 - 24))), 0)
  return [36, 32, 28].find((size) => lines(size) * size * 1.3 <= cardHeight - 16) ?? 24
}

/**
 * Ask the room on a step: the question card and the empty results area under it. The card is its panel and, on it, the words
 * in a note of their own: the engine breaks lines at a note's own width, so that keeps the same room left and right.
 * → { message, operations, noteIds, ids: { card, results } }.
 */
export function askCardPlan({ askId, kind, publicPart, at = null, nodes = [] } = {}) {
  const ids = askNoteIds(askId)
  const group = `${askPrefix(askId)}all`
  const place = at && finite(at.x) && finite(at.y) ? at : placeBeside(nodes)
  const { width, cardHeight, gap } = ASK_CARD
  const words = askCardText(kind, publicPart)
  const operations = [
    note(askPanelId(askId), group, {
      x: place.x, y: place.y, width, height: cardHeight, style: { backgroundColor: '#eef4fb', borderColor: '#9fbde0', borderWidth: 2 },
    }),
    note(ids.card, group, {
      text: words, x: place.x + CARD_PAD, y: place.y, width: width - CARD_PAD * 2, height: cardHeight,
      style: label({ fontSize: questionSize(words), textXAlign: 'left' }),
    }),
    note(ids.results, group, {
      text: 'Results show here after the reveal',
      x: place.x, y: place.y + cardHeight + gap, width, height: RESULTS_AREA.height,
      style: { backgroundColor: 'transparent', borderColor: EDGE, borderWidth: 2, borderStyle: 'dashed', foregroundColor: MUTED, fontSize: 18, textXAlign: 'middle', textYAlign: 'middle' },
    }),
  ]
  return { message: 'Ask the room.', operations, noteIds: operations.map((op) => op.ids[0]), ids }
}

/**
 * The results area once the bars are drawn in it: a plain white panel with a thin solid edge, its words gone. The
 * dashed edge and grey words only say "results go here"; kept after the reveal they read as an unfinished slide.
 */
export function revealedAreaChanges() {
  return { text: '', backgroundColor: CARD, borderColor: EDGE, borderWidth: 1, borderStyle: 'solid' }
}

// ── One drawing ────────────────────────────────────────────────────────────────────────────────────────

const DRAWING_ID = /^r([arjq])([0-9a-z]{7})-/
const DRAWING_KIND = Object.freeze({ a: 'ask', r: 'ask', j: 'join', q: 'questions' })

/**
 * Which room drawing a note belongs to, from its id: 'ask:<key>' for an Ask the room card, its results area and the
 * bars revealed into it (one question, one key: the activity of an ask is the ask), 'join:<key>' for a join card,
 * 'questions:<key>' for a questions list; null for any other note. A presentation keeps a drawing in one step
 * (presentationPlan.mjs groupNotes), so a poll is never cut into rows.
 */
export function roomDrawingKey(id) {
  const m = DRAWING_ID.exec(String(id ?? ''))
  return m ? `${DRAWING_KIND[m[1]]}:${m[2]}` : null
}

const PART_OF = Object.freeze({ p: 'panel', q: 'card', r: 'area', h: 'heading', l: 'label', b: 'bar', c: 'count' })

/**
 * What part of a poll (an Ask the room drawing) a note is: 'panel' (under the question), 'card' (the question), 'area' (the results area), 'heading'
 * (how many answered), 'label', 'bar' or 'count' (a row); null for a join card, a questions list or any other note.
 */
export function pollPart(id) {
  const key = roomDrawingKey(id)
  if (!key?.startsWith('ask:')) return null
  const m = /-([a-z])\d*$/.exec(String(id))
  return (m && PART_OF[m[1]]) || null
}

/** Whether a note is a bar of the round before, of a question asked twice (roundsPlan: b10 to b19). */
export const isEarlierBar = (id) => pollPart(id) === 'bar' && /-b1\d$/.test(String(id))

/** Taking notes off the slate, the ones of `ids` it still has: a delete_nodes operation, or none. */
export function removeNotes(nodes = [], ids = []) {
  const have = new Set((nodes || []).map((node) => String(node?.options?.id)))
  const gone = [...new Set((ids || []).map(String))].filter((id) => have.has(id))
  return gone.length ? [{ kind: 'delete_nodes', target: { ids: gone } }] : []
}
