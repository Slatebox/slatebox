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
import { noteLeast } from '../solids/flag.mjs'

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
/** The thinnest bar this server saves, for one of a great many (the engine's own least is 2; without 3D no note is under 20). */
const thin = () => noteLeast().noteMin ?? 2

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
  ? [{ ...note(id, group, { x, y, width: max, height, style: { backgroundColor: color, borderWidth: 0 } }), width: Math.max(thin(), Math.round((max * count) / of)) }] : [])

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
  const average = (r, of = '') => (activity?.kind === 'rating' && finite(r?.average) ? ` · average ${r.average}${of}` : '')
  const now = { ...results, rows, responders }

  if (earlier?.results?.responders > 0) {
    const before = earlier.results
    const words = (count, of) => `${count} of ${of}`
    const [first, all] = [earlier.round === 1 ? 'First' : 'Before', Math.max(before.responders, responders)]
    return chart({ prefix, group, at, width, height, rows, all, share: 0.28, message: `Audience results: ${first.toLowerCase()} ${before.responders} answers, now ${responders}.`, columns: [
      { name: `${first}${average(before)}`, results: before, of: before.responders || 0, words, color: BAR_BEFORE, ink: MUTED, ids: { h: 'h1', from: 10 } },
      { name: `Now${average(now)}`, results: now, of: responders, words, color: BAR, ink: INK, ids: { h: 'h', from: 0 } },
    ] })
  }

  const answered = responders === 1 ? '1 answer' : `${responders} answers`
  return chart({ prefix, group, at, width, height, rows, all: responders, share: 0.36, message: `Audience results: ${answered}.`, columns: [{
    name: responders ? `${answered}${average(now, ' of 5')}` : 'No answers yet',
    results: now,
    of: Math.max(0, ...rows.map((row) => row?.count || 0)), // the longest bar takes the room
    words: (count, _, percent) => `${count} (${percent || 0}%)`,
    color: BAR, ink: MUTED, ids: { h: 'h', from: 0 },
  }] })
}

/**
 * One round, or the round before beside this one, as bars over the whole box. The options stand once on the left; each round is a
 * column of its own (a heading, the bars and their counts), so a glance goes across a row and says what changed. The round now
 * has the ids h, l0, b0, c0 with or without the one before (h1, b10, c10), so either drawing replaces the other.
 * share: the part of the width long options may take.
 */
function chart({ prefix, group, at, width, height, rows, all, share, message, columns }) {
  const [headingHeight, rowGap, gap] = [44, 8, 20]
  const inner = width - CARD_PAD * 2
  const pitch = Math.max(LINE + 4 + rowGap, (height - headingHeight - CARD_PAD) / Math.max(1, rows.length))
  const rowHeight = Math.min(96, Math.floor(pitch - rowGap))
  const columnOf = (labels) => Math.floor((inner - labels - gap * columns.length) / columns.length)
  const labels = rows.map((row) => String(row?.label ?? '').trim())
  const wide = Math.round(inner * share)
  // short options (2/5, Yes) and counts leave their room to the bars
  const labelsAt = (size) => Math.min(wide, Math.max(size * 4, Math.round(Math.max(0, ...labels.map(lettersOf)) * size * 0.68) + 24))
  const longest = Math.max(0, ...columns.flatMap((c) => rows.map((_, i) => c.words(c.results.rows?.[i]?.count || 0, c.of, c.results.rows?.[i]?.percent).length)))
  const countsAt = (size) => Math.round(longest * size * 0.56) + 14
  // letters read from the back of a room, for a few short options; ten rows, long options, a hall's counts or a narrow box keep small ones
  const large = rowHeight >= 60 && all < 100 && columnOf(labelsAt(22)) - countsAt(22) - 8 >= 100 && labels.every((one) => lettersOf(one) <= 24 && one.split(/\s+/).every((word) => lettersOf(word) <= 13))
  const size = large ? 22 : 16 // under the question's smallest (questionSize)
  const labelWidth = labelsAt(size)
  const column = columnOf(labelWidth)
  const countWidth = Math.min(countsAt(size), column - LINE - 8)
  const barMax = Math.max(LINE, column - countWidth - 8)
  const left = at.x + CARD_PAD
  const xOf = (c) => left + labelWidth + gap + c * (column + gap)
  const operations = columns.map((c, i) => note(`${prefix}${c.ids.h}`, group, {
    text: c.name, x: xOf(i), y: at.y, width: column, height: headingHeight,
    style: label({ fontSize: column < 320 && c.name.length > 12 ? 16 : large ? 22 : 20, textXAlign: 'left' }),
  }))
  rows.forEach((row, i) => {
    // the words have the whole row (the engine makes a lower note taller, downwards), the bar stands in its middle
    const [y, rowOf] = [at.y + headingHeight + i * pitch, Math.floor(pitch)]
    operations.push(note(`${prefix}l${i}`, group, {
      text: truncate(row?.label ?? ''), x: left, y, width: labelWidth, height: rowOf, style: label({ textXAlign: 'right', fontSize: size }),
    }))
    columns.forEach((c, n) => {
      const mine = c.results.rows?.[i]
      const count = mine?.count > 0 ? mine.count : 0
      operations.push(...barOf(`${prefix}b${c.ids.from + i}`, group, { count, of: c.of, max: barMax, x: xOf(n), y: y + (rowOf - rowHeight) / 2, height: rowHeight, color: c.color }))
      operations.push(note(`${prefix}c${c.ids.from + i}`, group, {
        text: c.words(count, c.of, mine?.percent), x: xOf(n) + column - countWidth, y, width: countWidth, height: rowOf,
        style: label({ textXAlign: 'left', fontSize: size, foregroundColor: c.ink }),
      }))
    })
  })
  return { message, operations, noteIds: operations.map((op) => op.ids[0]) }
}

// ── Questions ──────────────────────────────────────────────────────────────────────────────────────────

export const questionsPrefix = (roomId) => `rq${shortKey(roomId)}-`
/** Whether a note holds what people sent from their phones: a result (resultsPrefix) or the questions (questionsPrefix). */
export const isAnswersNote = (id) => typeof id === 'string' && /^r[rq][0-9a-z]{7}-/.test(id)
/** Whether a note's id is one of those questions' or their heading's. Anybody can write under such an id: what a sign-off leaves out goes by the server's own list (server/rooms/drawn-questions.mjs). */
export const isQuestionsNote = (id) => isAnswersNote(id) && id[1] === 'q'

/**
 * The questions the host showed or answered, as a list. questions: [{ id, text, status, upvotes }] (pending and
 * hidden ones are left out). → { message, operations, noteIds, asked: [{ id, text }], the questions' notes }.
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
  return { message: `Audience questions: ${listed.length}.`, operations, noteIds: operations.map((op) => op.ids[0]), asked: operations.slice(1).map((op) => ({ id: op.ids[0], text: op.text })) }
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

const linesOf = (text, size) => String(text).split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil((lettersOf(line) * size * 0.56) / (ASK_CARD.width - CARD_PAD * 2 - 24))), 0)
/** How tall the engine makes a note for these words. */
const tallOf = (text, size) => Math.ceil(linesOf(text, size) * size * 1.37) + 14
/** The question is the largest text of the drawing, presented too: as large as its card takes, and never under 24 (the answers' largest is 22). */
const questionSize = (text) => [36, 32, 28].find((size) => tallOf(text, size) <= ASK_CARD.cardHeight) ?? 24
/** How tall a question's card is: taller than usual for a very long one. */
export const askCardHeight = (kind, publicPart) => { const words = askCardText(kind, publicPart); return Math.max(ASK_CARD.cardHeight, tallOf(words, questionSize(words))) }

/**
 * Ask the room on a step: the question card and the empty results area under it. The card is its panel and, on it, the words
 * in a note of their own: the engine breaks lines at a note's own width, so that keeps the same room left and right.
 * → { message, operations, noteIds, ids: { card, results } }.
 */
export function askCardPlan({ askId, kind, publicPart, at = null, nodes = [] } = {}) {
  const ids = askNoteIds(askId)
  const group = `${askPrefix(askId)}all`
  const place = at && finite(at.x) && finite(at.y) ? at : placeBeside(nodes)
  const { width, gap } = ASK_CARD
  const words = askCardText(kind, publicPart)
  const cardHeight = askCardHeight(kind, publicPart)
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
