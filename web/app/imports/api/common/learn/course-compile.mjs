// compileCourse(): a course IS a slate. The one pure function that turns a course script (course-script.mjs: what
// authors, the library and the agent's course builder write) into real slates the core presenter plays with pan and
// zoom: locked notes with the art baked in, lines, and a smart component board for every piece of feedback (engine
// workshops: cards are notes, behaviour is data in the one rulebook). No React quiz widget is ever drawn.
//
// The slate, era by era (a run of consecutive steps in one era is a "section", laid out left to right):
//   - an era frame: a gradient note in the era's palette, its span and title across the top;
//   - the chapter that opens it: a mono kicker, a large display title, the body and the era-tinted kit scene;
//   - a room per exhibit: year, headline, what changed and why it mattered, the pull quote, before -> after (two notes
//     and a line), the kit spot art, the official videos as video notes, and the sources tray: a small card per
//     artifact with its link (a deep stop dives into one; it replaces the side reader);
//   - a station per interactive step, under the room whose content it tests: a plate in the era's second background
//     led by its question in the course's display type with the board right under it (no callout, no arrow: the course
//     bar already names the stop and the question's number; the board's own line is the one instruction), which
//     takes the era's palette (appearance.palette: its columns, headers, counters, cards and chrome, every word at 4.5:1).
//     The board each kind becomes, its keys and its natural size come from course-stations.mjs (STATION_BUILDERS);
//   - an era check of round 2 questions (a check group): a check room holding the era check's plate and a two-column
//     grid of question stations, a tour stop per board and the gate on the last;
//   - the exercise card, and the finale: badge art, an effect target, the certificate-claim note, the learner's own
//     "Was this worth your time?" (a rating board, 1 to 5, answered as any board is) and an empty "Next course" slot
//     the player draws the learner's next course into (never saved on the slate).
//
// The course opens on two stops of its own before the opening chapter: the cover ('~overview': the course's title in
// large type, its kicker and a strip of each era's art) and the map ('~map': a card per era, or per moment when the
// course has one era, each a note the learner presses to go there once they have reached it).
//
// Too big for one engine instance (COURSE_BUDGET)? The course is split per era: an overview slate keeps the opening
// and closing and gets a door note per era; each era becomes its own slate (up: the overview) and the tour drills in
// and out through its door (via: 'drill').
//
// Returns { slates, tour, keys, releases, stats }:
//   slates   [{ key, title, up, background, palette, type, nodes, lines, boards, frames, media, claims }]
//            nodes: the engine's add_nodes in one object each (slateOperations); boards: [{ id (the componentId),
//            stepId, kind (catalog kind), role, scope, origin, model (an engine Workshop: never an answer), style,
//            footprint, callout? (a walked version's only), prompt, plate, reveal?, need, interactionId?, pathStepId?, teaches?, pairsWith?,
//            toRetro?, checkStepId? and group?: { index, of, points, passMark } (a check group's question) }]
//   tour     a version 5 deck: { version: 5, decor: [], steps: [{ id (stable resume key: the script step id, or
//            '<stepId>~frame', '<eraId>~door', '~overview', '~map'), slate, era, kind, title, kicker, box, lit, camera,
//            via, drill?, deep?, explore?, gate?, effect?, pathStepId?, map?: [{ to (a stop id), notes: [note ids] }] }],
//            quick?: [step id] }: the quick run's steps (course-quick.mjs), the script's own marks, or for a course over
//            20 steps that marks none (an agent-built one) picked here, each badge check after what teaches it
//   keys     server only (keys.mjs): { [slateKey]: { [boardId]: { [keyRef]: QuizKeyEntry } } }
//   releases server only: what a learner is given once they answer: { [boardId]: { reveal?, explain?: { [qid]: text },
//            truth?: the key type the server draws the truth from ('place', 'estimate', 'rank', 'tree', 'slot') } }
//   stats    { slates: [{ key, notes, boardNotes, drawn, boards, steps, artBytes, bytes }], split, over: [] }
// forClient(compiled) is what a browser may hold: the slates, the tour and the stats, never keys or releases.
import { parseMediaUrl } from 'slateboxjs/operations'
import { boardChromeBox } from 'slateboxjs/workshops/model'
import { kitArtwork, kitPiece } from '../infographics/kit/index.mjs'
import { DEFAULT_TYPE, ERA_PALETTES, sceneTokens, validateScript, ARTIFACT_WORDS } from './course-script.mjs'
import { RATING_PROMPT } from './recall.mjs'
import {
  BOARD_TITLE_ROOM, artNote, backdrop, boardFootprint, boardScope, boxOf, gradient, gridColumns, noteId, paintOrder, panel, placeGrid, shift,
  LINE_HEIGHT as LINE, courseVideoExtras, textHeight, unionBox, videoNote, words,
} from './course-layout.mjs'
import { RATING_STATION, STATION_KINDS, checkQuestions, groupMembers, isCheckGroup, stationBoard } from './course-stations.mjs'
import { PHONE, phoneHead, phoneStation, placePhoneColumn } from './course-phone.mjs'
import { region, regionKey, shiftRegions, unionOf } from './course-regions.mjs'
import { buildsOnList, planJourneys, turnPages } from './course-journey.mjs'
import { keyFactsByExhibit } from './course-teach.mjs'
import { markedQuick, wantsQuick } from './course-quick.mjs'
import { taughtQuick } from './course-quick-teach.mjs'

export { RATING_STATION, STATION_BUILDERS, STATION_KINDS, STATION_SIZES, checkGroups, stationBoard } from './course-stations.mjs'

export const COMPILE_VERSION = 1
/** The compile of a script with camera journeys (camera: 2): regions, the course map's spine and plaques, each era's
 * rail of moments, paper specimens, threads, and beats on the tour (course-journey.mjs). */
export const CAMERA_COMPILE_VERSION = 2

/**
 * What one engine instance plays smoothly (one slate): notes drawn (the compiled notes plus every board's own), boards,
 * stops, artwork markup, the slate's own notes (the engine's applier takes at most 1000 on a slate) and its stored size (a quarter of MongoDB's 16 MB document, as the library keeps a
 * course version). A slate past any of these splits the course per era.
 */
export const COURSE_BUDGET = Object.freeze({ drawn: 2400, boards: 60, steps: 140, artBytes: 600_000, bytes: 4_000_000, notes: 1000 })

const ROOM_W = 1800
const CELL_GAP = { x: 320, y: 280 }
// Every era's backdrop reaches well past what it holds: a stop framed at the edge of an era (its finale, its last
// station) never shows the slate's bare ground beside or under it, and the era's label sits clear of the course bar.
const FRAME_PAD = 640
const FRAME_TOP = 620
const LABEL_Y = FRAME_TOP - 320
const SECTION_GAP = 900
/** The narrowest a station standing on its own (an era check) is: wide enough for its question. */
const STATION_MIN = 1000
/**
 * A station's lead: its question in the course's display type across the plate, the board right under it. A walked
 * version (compileCourse's `callouts`: library-courses WALKED_LIBRARY_VERSIONS only) keeps its callout pill, its arrow
 * and the sizes it walked with, so production's slates stay byte for byte the ones that walked.
 */
const LEAD = Object.freeze({ pad: 60, top: 44, size: 46, gap: 28 })
const CALLOUT_MIN = Object.freeze({ station: 1200, group: 1300 })
/** How much of the screen a station's stop fills (a room's is 0.86): the plate's own edge is the margin. A walked
 * version keeps 0.86, as it walked. */
export const STATION_FILL = 0.95
const text = (value) => (typeof value === 'string' ? value.trim() : '')
const slugKey = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'slate'
const factRoom = (factId) => /^([A-Za-z0-9_-]+?)-f\d+$/.exec(String(factId || ''))?.[1] || null

// ---- the look ----------------------------------------------------------------------------------------------------

function looks(p, T) {
  return {
    kicker: (size = 22, color = p.accent2) => ({ family: T.mono, size, color, tracking: 0.14, upper: true }),
    display: (size, color = p.ink, weight = 600) => ({ family: T.display, size, color, weight }),
    body: (size, color = p.ink) => ({ family: T.text, size, color }),
  }
}

/** The round 2 boards of columns drawn a size up in learn mode (a line's and a tree's kits do it themselves). */
const LESSON_TYPE_KINDS = new Set(['rank', 'pipeline'])
/** A ranking's two columns are drawn wide enough for its cards' words a size up (the engine's 244 holds 20). */
export const RANK_LAYOUT = Object.freeze({ laneWidth: 420 })

/**
 * The host style a station's board is attached with: the era's faces (its colors come from appearance.palette); in learn
 * mode (the engine's lesson) a column's name takes the course's display face. A ranking's or a flow's cards are read from
 * as far as a line's chips are, so they are set a size up.
 */
export function boardStyle(p, T, kind = null) {
  // laneNames 'wrap': a long column name ("How computers use language") takes two lines at the lane size, never shrinks
  const big = LESSON_TYPE_KINDS.has(kind)
  return { fontFamily: T.text, headerFontFamily: T.display, fontSize: big ? 26 : 20, laneFontSize: big ? 26 : 20, captionFontSize: big ? 20 : 16, cornerRadius: 14, laneNames: 'wrap' }
}

/** The geometry a station's board is drawn at: a reflection gets a roomy column and card to write in. */
export const REFLECT_LAYOUT = Object.freeze({ laneWidth: 760, writeCardHeight: 240 })
const BOARD_LAYOUTS = { reflect: REFLECT_LAYOUT, rank: RANK_LAYOUT }
const boardLayout = (kind) => BOARD_LAYOUTS[kind] ?? null

/**
 * A board on a course slate takes its era's palette (the engine's appearance.palette: columns, headers, counters, cards
 * and chrome worked out from ink, paper and accent, every word at 4.5:1): it sits on its station's plate, the era's
 * second background, so it reads as part of the era rather than a light widget dropped on a dark slate.
 */
export const boardPalette = (p) => ({ ink: p.ink, paper: p.bg2, accent: p.accent })
const themed = (model, p) => ({ ...model, appearance: { ...(model.appearance || {}), palette: boardPalette(p) } })

// ---- the parts of an era ------------------------------------------------------------------------------------------

/** A cell of an era's grid, drawn at its own (0, 0): notes, lines, boards and the stops it holds, moved together. */
function cell() {
  // phone: the cell's phone units (course-phone.mjs), stacked beside the slate once the tour's order is known
  return { nodes: [], lines: [], boards: [], stops: new Map(), media: [], claims: [], phone: [], regions: [], width: 0, height: 0 }
}
function moveCell(c, dx, dy) {
  shift(c.nodes, dx, dy)
  shiftRegions(c.regions, dx, dy)
  for (const b of c.boards) { b.origin = { x: Math.round(b.origin.x + dx), y: Math.round(b.origin.y + dy) } }
  for (const stop of c.stops.values()) {
    stop.box = { ...stop.box, x: Math.round(stop.box.x + dx), y: Math.round(stop.box.y + dy) }
    if (stop.explore) stop.explore = { box: { ...stop.explore.box, x: Math.round(stop.explore.box.x + dx), y: Math.round(stop.explore.box.y + dy) } }
    if (stop.pages) stop.pages = stop.pages.map((b) => ({ ...b, x: Math.round(b.x + dx), y: Math.round(b.y + dy) }))
    if (stop.narrow) stop.narrow = { ...stop.narrow, x: Math.round(stop.narrow.x + dx), y: Math.round(stop.narrow.y + dy) }
  }
  return c
}
function absorb(into, c) {
  into.nodes.push(...c.nodes); into.lines.push(...c.lines); into.boards.push(...c.boards); into.media.push(...c.media); into.claims.push(...c.claims); into.phone.push(...(c.phone || []))
  into.regions.push(...(c.regions || []))
  for (const [k, v] of c.stops) into.stops.set(k, v)
}
/** A region on a cell, only when the script asks for camera journeys (a published version compiles as it was). */
const mark = (c, ctx, id, kind, box, extra) => { if (ctx.camera && box) c.regions.push(region(id, kind, box, extra)) }
const art = (id, tokens) => (kitPiece(id) ? kitArtwork(id, tokens) : null)

/** The chapter: chapterPage; a walked version's: kicker, display title, body and the era's kit scene, one under the other
 * (`scale` < 1 for a chapter inside an era). */
function chapterCell(step, era, ctx, { width = 1500, scale = 1 } = {}) {
  if (!ctx.callouts) return chapterPage(step, era, ctx)
  const c = cell()
  const p = era.palette, L = looks(p, ctx.T)
  const s = (n) => Math.round(n * scale)
  const id = (part) => noteId(step.id, part)
  const inner = width - s(100)
  let y = 0
  const kicker = text(step.kicker) || era.span || era.title
  const kh = textHeight(kicker, L.kicker(s(30), p.accent), inner)
  c.nodes.push(words(id('kicker'), 0, y, inner, kh, kicker, L.kicker(s(30), p.accent)))
  y += kh + s(24)
  const title = text(step.headline) || step.title
  // on one line when it fits down to 110 (its note is then as tall as the line it holds), else on two at 150
  let size = s(150)
  while (size > s(110) && textHeight(title, L.display(size), inner) > size * LINE * 1.2) size -= Math.max(1, s(10))
  if (textHeight(title, L.display(size), inner) > size * LINE * 1.2) size = s(150)
  const th = textHeight(title, L.display(size), inner)
  c.nodes.push(words(id('title'), 0, y, inner, th, title, L.display(size)))
  y += th + s(30)
  if (text(step.body)) {
    const bh = textHeight(step.body, L.body(s(40), p.muted), inner)
    c.nodes.push(words(id('body'), 0, y, inner, bh, step.body, L.body(s(40), p.muted)))
    y += bh + s(40)
  }
  const scene = step.hero?.scene && art(step.hero.scene, sceneTokens(p))
  if (scene) {
    c.nodes.push(artNote(id('scene'), 0, y, inner, inner / 2, scene, p.bg2))
    y += inner / 2
  }
  c.width = width; c.height = y
  c.stops.set(step.id, { box: unionBox(c.nodes) })
  mark(c, ctx, `chapter:${step.id}`, 'chapter', c.stops.get(step.id).box, { era: era.id })
  return c
}

/** A chapter: its words on the left and its scene on the right on a plate of their own, read as large as a room's page. */
function chapterPage(step, era, ctx) {
  const c = cell()
  const p = era.palette, L = looks(p, ctx.T)
  const id = (part) => noteId(step.id, part)
  const scene = step.hero?.scene && art(step.hero.scene, sceneTokens(p))
  const width = ROOM_W, pad = 60, artW = scene ? 760 : 0
  const inner = width - 2 * pad - (scene ? artW + 70 : 0)
  const title = text(step.headline) || step.title
  const parts = [['kicker', text(step.kicker) || era.span || era.title, L.kicker(26, p.accent), 20], ['title', title, L.display(title.length > 60 ? 64 : 80), 26], ['body', text(step.body), L.body(32, p.muted), 0]].filter(([, words_]) => words_)
  const tall = parts.map(([, words_, look]) => textHeight(words_, look, inner))
  const wordsH = tall.reduce((sum, h, i) => sum + h + (i < parts.length - 1 ? parts[i][3] : 0), 0)
  const height = Math.round(Math.max(wordsH, artW / 2) + 2 * pad)
  c.nodes.push(panel(id('plate'), 0, 0, width, height, { fill: p.bg2, gradient: gradient(p.bg2, p.bg, 135), edge: p.accent, edgeWidth: 2, edgeOpacity: 0.35 }))
  let y = (height - wordsH) / 2
  parts.forEach(([part, words_, look, gap], i) => { c.nodes.push(words(id(part), pad, y, inner, tall[i], words_, look)); y += tall[i] + gap })
  if (scene) c.nodes.push(artNote(id('scene'), width - pad - artW, (height - artW / 2) / 2, artW, artW / 2, scene, p.bg2))
  c.width = width; c.height = height
  c.stops.set(step.id, { box: { x: 0, y: 0, width, height }, fill: PAGE_FILL })
  mark(c, ctx, `chapter:${step.id}`, 'chapter', c.stops.get(step.id).box, { era: era.id })
  c.phone.push(chapterPhone(step, era, ctx))
  return c
}

/** A chapter on a phone: the same notes in one column, its scene over its words. */
function chapterPhone(step, era, ctx) {
  const p = era.palette, L = looks(p, ctx.T)
  const id = (part) => noteId(step.id, part)
  const w = PAGE.phone.width - 2 * PAGE.phone.pad
  const blocks = []
  const put = (part, words_, look) => { if (words_) { const height = textHeight(words_, look, w); blocks.push({ nodes: [words(id(part), 0, 0, w, height, words_, look)], height }) } }
  if (step.hero?.scene && art(step.hero.scene, sceneTokens(p))) blocks.push({ nodes: [{ id: id('scene'), x: 0, y: 0, width: w, height: w / 2 }], height: w / 2 })
  put('kicker', text(step.kicker) || era.span || era.title, L.kicker(22, p.accent))
  put('title', text(step.headline) || step.title, L.display(46))
  put('body', text(step.body), L.body(28, p.muted))
  return phoneReading(step.id, blocks, { plate: id('plate') })
}

/** What a source card says: the artifact's type and date, its headline (the fact it supports, when the course gives
 * one, else its title) and who made it. → { meta, head, by } */
function cardWords(a) {
  return {
    meta: `${ARTIFACT_WORDS[a.type] || 'Page'} · ${a.date || ''}`.replace(/ · $/, ''),
    head: text(a.summary) || a.title,
    by: [a.authors || a.org, a.venue].filter(Boolean).join(' · '),
  }
}
/** A source card's type: as it walked, beside a lesson's page, on the page itself, and on a phone. */
const CARD_TYPE = Object.freeze({ walked: { head: 17, by: 12, top: 34 }, wide: { head: 22, by: 16, top: 42 }, page: { head: 28, by: 20, top: 42, least: 0 }, phone: { head: 28, by: 22, top: 56 } })
const CARD_HEAD = (T, type) => ({ family: T.display, size: type.head, weight: 600 })
const CARD_BY = (T, type) => ({ family: T.text, size: type.by })
/** How tall a source card must be to hold its words at width w. */
const cardHeight = (a, w, T, type = CARD_TYPE.walked) => {
  const { head, by } = cardWords(a)
  return Math.max(type.least ?? 150, type.top + textHeight(head, CARD_HEAD(T, type), w - 28) + 10 + textHeight(by, CARD_BY(T, type), w - 28) + 10)
}

/** A source card: its type and date, its headline and who made it; the card opens its page. */
function sourceCard(c, base, a, x, y, w, h, p, T, type = CARD_TYPE.walked) {
  const id = (part) => noteId(base, part)
  const { meta, head, by } = cardWords(a)
  c.nodes.push(panel(id('card'), x, y, w, h, { fill: p.ink, edge: p.accent2, edgeWidth: 1, edgeOpacity: 0.6, link: a.url }))
  c.nodes.push(words(id('meta'), x + 14, y + 10, w - 28, type.top - 12, meta, { family: T.mono, size: type.by, color: p.bg2, tracking: 0.08, upper: true }))
  const headH = textHeight(head, CARD_HEAD(T, type), w - 28)
  c.nodes.push(words(id('title'), x + 14, y + type.top, w - 28, headH, head, { ...CARD_HEAD(T, type), color: p.bg }))
  if (by) {
    const byH = textHeight(by, CARD_BY(T, type), w - 28)
    c.nodes.push(words(id('by'), x + 14, y + h - byH - 8, w - 28, byH, by, { ...CARD_BY(T, type), color: p.bg2 }))
  }
  return { x, y, width: w, height: h }
}

/**
 * The artifact a moment's specimen shows (camera journeys): the one its quote was taken from, so the push-in reads the
 * source's own words; else its first paper; else its first artifact.
 */
export function specimenLead(x) {
  const all = x?.artifacts || []
  return (x?.quote?.source && all.find((a) => a.url === x.quote.source)) || all.find((a) => a.type === 'paper') || all[0] || null
}
/** The year a date names ('2013-12' → '2013'), or ''. */
const yearOf = (date) => String(date || '').match(/^\d{4}/)?.[0] || ''

/** A specimen's type: as it walked, beside a room's page, and on a phone (its sheet as wide as the phone's column). */
const SPECIMEN_TYPE = Object.freeze({
  walked: { pad: 36, meta: 15, year: 30, head: 34, by: 18, kicker: 14, quote: 26, quoteBy: 15, said: 24 },
  wide: { pad: 44, meta: 18, year: 34, head: 40, by: 22, kicker: 18, quote: 30, quoteBy: 22, said: 28 },
  phone: { pad: 24, edge: 22, meta: 19, year: 30, head: 36, by: 26, kicker: 20, quote: 28, quoteBy: 25, said: 27 },
})

/**
 * A paper's specimen (camera journeys, L3): the room's lead artifact as a title page, made to be read when the camera
 * pushes into it, in the course's display type: its year and where it appeared, the title and who made it, then what it
 * says in its own words (the moment's quote, attributed, when it was taken from this artifact; else its summary, as its
 * source card would say it: never its check phrase, which may be a question's answer) and why it mattered. Only the
 * course's own words: nothing here is written for the card. The sheet opens its page.
 * → { nodes, box, quoteBox }: quoteBox frames the quote on the sheet (the moment's `quote` region), else null.
 */
function specimenCard(base, a, x, y, w, p, T, { quote = null, why = '', whyLabel = 'Why it mattered', type = SPECIMEN_TYPE.walked } = {}) {
  const id = (part) => noteId(base, part)
  const pad = type.pad
  const inner = w - 2 * pad
  const kind = ARTIFACT_WORDS[a.type] || 'Page'
  const year = yearOf(a.date)
  const where = text(a.venue) || (a.authors ? '' : text(a.org))
  const head = text(a.title)
  const by = text(a.authors || a.org)
  // what the source supports, as a source card says it (never its check phrase: that may be a question's answer)
  const said = !quote && text(a.summary) && text(a.summary).toLowerCase() !== head.toLowerCase() ? text(a.summary) : ''
  const looks = {
    meta: { family: T.mono, size: type.meta, color: p.bg2, tracking: 0.1, upper: true },
    year: { family: T.display, size: type.year, weight: 700, color: p.bg },
    head: { family: T.display, size: type.head, weight: 600, color: p.bg },
    by: { family: T.text, size: type.by, color: p.bg2, italic: true },
    kicker: { family: T.mono, size: type.kicker, color: p.bg2, tracking: 0.12, upper: true },
    quote: { family: T.display, size: type.quote, weight: 400, color: p.bg, italic: true },
    quoteBy: { family: T.mono, size: type.quoteBy, color: p.bg2 },
    said: { family: T.display, size: type.said, color: p.bg },
    why: { family: T.display, size: type.said, color: p.bg },
  }
  const nodes = []
  const edge = type.edge ?? 36
  let cy = y + edge
  const put = (part, words_, look, gap, dx = 0) => {
    if (!words_) return 0
    // (a word that just fits by the measure wraps in some faces: it is measured a little narrower than it is drawn)
    const h = type === SPECIMEN_TYPE.walked ? textHeight(words_, look, inner - dx) : (look.family === T.mono ? monoHeight : textHeight)(words_, look, inner - dx - 14)
    nodes.push(words(id(part), x + pad + dx, cy, inner - dx, h, words_, look))
    cy += h + gap
    return h
  }
  put('meta', kind, looks.meta, 10)
  put('year', [year, where].filter(Boolean).join(' · '), looks.year, 16)
  put('title', head, looks.head, 14)
  put('by', by, looks.by, quote || said || why ? 30 : 0)
  let quoteBox = null
  if (quote) {
    // the source's own words, on a bar in the era's accent, and whose they are
    const top = cy
    put('from-k', `From the ${kind.toLowerCase()}`, looks.kicker, 12)
    const qTop = cy
    put('quote', '“' + text(quote.text) + '”', looks.quote, 10, 40)
    put('quote-by', '— ' + text(quote.by), looks.quoteBy, 0, 40)
    // (a note is at least 20 wide)
    nodes.push(panel(id('quote-bar'), x + pad, qTop, 20, cy - qTop, { fill: p.accent, shape: 'rectangle' }))
    quoteBox = { x, y: top - 18, width: w, height: Math.round(cy - top + 36) }
    cy += why ? 30 : 0
  }
  // what the course takes from it: the small type a push into the paper reads
  if (said) put('said', said, looks.said, why ? 30 : 0)
  if (why) {
    put('why-k', whyLabel, looks.kicker, 12)
    put('why', why, looks.why, 0)
  }
  const box = { x, y, width: w, height: Math.round(cy - y + edge) }
  // a sheet on the room, as a source card is on its tray (not a block of its own)
  return { nodes: [panel(id('sheet'), x, y, w, box.height, { fill: p.ink, edge: p.accent2, edgeWidth: 2, edgeOpacity: 0.8, link: a.url }), ...nodes], box, quoteBox }
}

/**
 * A code card (an exhibit's code): the file as published, set in the course's mono face, each line numbered as in the
 * file, the lines the lesson is about lit (the era's second background and an accent bar), what to notice, and the
 * copyright line and license. Each line is set in by its leading spaces, so the indentation reads as written. The sheet
 * opens the file. With camera: 2 it is the moment's specimen: the camera pushes into the lit lines. → { nodes, box }
 */
// advance: a monospace face's character width in ems (IBM Plex Mono and the other mono faces: 600 units of 1000)
// every word on the card reads at 12.5 px or more when the camera pushes into it at 1440 wide (a card of 16 lines is framed
// at about 0.57): code, its numbers, fine print and the caption all 22 (21 measured 12.0 px on a 16-line card)
export const CODE_TYPE = Object.freeze({ size: 22, numbers: 22, small: 22, lineHeight: 1.45, advance: 0.6 })
/** Beside a room's page the card is as wide as the page and read from as far: a size up. On a phone its lines wrap, and it is
 * cut into pages a phone shows whole. */
export const CODE_WIDE = Object.freeze({ ...CODE_TYPE, size: 26, numbers: 26, small: 24, caption: 29, wraps: true })
const CODE_PHONE = Object.freeze({ ...CODE_TYPE, size: 22, numbers: 17, small: 20, caption: 26, pad: 16, numW: 48, gap: 6, tall: 900, wraps: true })
/** How many rows a line of code wraps to in `chars` characters: at its spaces, a longer word cut. */
function codeRows(line, chars) {
  const most = Math.max(4, Math.floor(chars))
  let rows = 1, used = 0
  for (const word of line.split(' ')) {
    if (used && used + 1 + word.length > most) { rows += 1; used = 0 }
    used += (used ? 1 : 0) + word.length
    while (used > most) { rows += 1; used -= most }
  }
  return rows
}
/**
 * How wide to set a line of code that holds a word longer than the line. The engine shrinks a word of up to twice the line to
 * fit it whole, which a phone draws too small to read; a longer one it breaks after a point, a dash or a sign (its
 * core/wrapText.ts), at full size. So such a word gets a line less than half as long. → characters
 */
function codeChars(line, chars) {
  const longest = Math.max(...line.split(' ').map((word) => word.length))
  return longest > chars / 0.85 && longest <= 2 * chars ? Math.floor(longest / 2 - 1.5) : chars
}
/** The rows such a line takes, its long words broken as the engine breaks them. */
function brokenRows(line, chars) {
  let rows = 1, used = 0
  for (const word of line.split(' ')) {
    const pieces = word.length > 2 * chars ? word.split(/(?<=[/.\-_?&=#])(?=.)/u) : [word]
    for (const [i, piece] of pieces.entries()) {
      const space = used && i === 0 ? 1 : 0
      if (used && used + space + piece.length > chars) { rows += 1; used = piece.length } else used += space + piece.length
    }
  }
  return rows
}
/** How tall words set in the monospace face are: by its letters' width, which the general measure takes for narrower. */
const monoHeight = (words_, look, width) => (text(words_) ? Math.max(textHeight(words_, look, width), Math.round(codeRows(text(words_), (width - 10) / (look.size * (CODE_TYPE.advance + (look.tracking || 0)))) * look.size * LINE)) : 0)
function codeCard(base, code, x, y, w, p, T, CODE = CODE_TYPE) {
  const id = (part) => noteId(base, part)
  const pad = CODE.pad ?? 32, numW = CODE.numW ?? 58, gap = CODE.gap ?? 18
  const lit = new Set(code.highlight || [])
  const look = { family: T.mono, size: CODE.size, color: p.ink }
  const row = Math.round(CODE.size * CODE.lineHeight)
  const textW = w - pad * 2 - numW - gap
  const nodes = []
  let cy = y + 26
  const meta = { family: T.mono, size: CODE.small, color: p.accent2, tracking: 0.12, upper: true }
  nodes.push(words(id('kicker'), x + pad, cy, w - pad * 2, 30, 'Code · zoom in', meta))
  cy += 40
  const file = `${text(code.file)} · lines ${code.from}–${code.from + code.lines.length - 1}`
  const tall = CODE.wraps ? monoHeight : textHeight
  const fileH = tall(file, { family: T.mono, size: CODE.small }, w - pad * 2)
  nodes.push(words(id('file'), x + pad, cy, w - pad * 2, fileH, file, { family: T.mono, size: CODE.small, color: p.muted }))
  cy += fileH + 18
  const under = []
  // on a phone the lines start at the margin: the spaces every line begins with are left out
  const shared = CODE.tall ? Math.min(...code.lines.filter((line) => line.trim()).map((line) => /^ */.exec(line)[0].length)) : 0
  const pages = []
  let from = y
  // a phone's page ends where the next part would pass it; the next one starts clear of it
  const turn = (h) => {
    if (!CODE.tall || cy + h + 26 - from <= CODE.tall) return
    pages.push({ x, y: from, width: w, height: Math.round(cy + 14 - from) })
    cy += 80
    from = Math.round(cy - 20)
  }
  code.lines.forEach((line, i) => {
    const n = code.from + i
    // the indentation as written: a note trims its leading spaces, so the line is set in by as many characters
    const lead = /^ */.exec(line)[0].length - (line.trim() ? shared : 0)
    const indent = Math.round(lead * CODE.size * CODE.advance)
    const shown = line.trim()
    const chars = (textW - indent - 10) / (CODE.size * CODE.advance)
    const set = CODE.tall && shown ? codeChars(shown, chars) : chars
    const lineW = set === chars ? textW - indent : Math.round(set * CODE.size * CODE.advance) + 10
    const h = shown ? Math.max(row, textHeight(shown, { ...look, lineHeight: CODE.lineHeight }, lineW), CODE.wraps ? (set === chars ? codeRows : brokenRows)(shown, set) * row : 0) : row
    turn(h)
    if (lit.has(n)) {
      under.push(panel(id(`lit${n}`), x + 10, cy - 3, w - 20, h + 6, { fill: p.bg2, shape: 'rectangle' }))
      // the engine's narrowest note is 20 wide: the bar sits in the margin, left of the line numbers
      under.push(panel(id(`bar${n}`), x + 8, cy - 3, 20, h + 6, { fill: p.accent, shape: 'rectangle' }))
    }
    nodes.push(words(id(`n${n}`), x + pad, cy + 1, numW, row, String(n), { family: T.mono, size: CODE.numbers, color: lit.has(n) ? p.accent : p.muted, align: 'right' }))
    if (shown) nodes.push(words(id(`l${n}`), x + pad + numW + gap + indent, cy, lineW, h, shown, { ...look, lineHeight: CODE.lineHeight, ...(lit.has(n) && { weight: 600 }) }))
    cy += h
  })
  cy += 20
  const credit = `${text(code.copyright)} · ${text(code.license)} License`
  const crLook = { family: T.mono, size: CODE.small, color: p.muted }
  const crH = tall(credit, crLook, w - pad * 2)
  if (text(code.caption)) {
    const capLook = { family: T.text, size: CODE.caption ?? CODE.small, color: p.ink }
    const ch = textHeight(text(code.caption), capLook, w - pad * 2)
    // what the code says and whose it is stay together: a page of the license alone says nothing
    turn(ch + 14 + crH)
    nodes.push(words(id('caption'), x + pad, cy, w - pad * 2, ch, text(code.caption), capLook))
    cy += ch + 14
  }
  turn(crH)
  nodes.push(words(id('license'), x + pad, cy, w - pad * 2, crH, credit, crLook))
  cy += crH + 26
  const box = { x, y, width: w, height: Math.round(cy - y) }
  if (pages.length) pages.push({ x, y: from, width: w, height: Math.round(cy - from) })
  return { nodes: [panel(id('sheet'), x, y, w, box.height, { fill: p.bg, edge: p.accent, edgeWidth: 2, edgeOpacity: 0.7, link: code.url }), ...under, ...nodes], box, ...(pages.length && { pages }) }
}

/**
 * A moment's year for its pin or mark: the four-digit year in its `when` ("November 2024" → "2024"), else nothing (the
 * caller numbers it). Never a four-character cut: that drew "Nove", "Try " and "Ever" on the agents course (2026-12-10).
 */
export function markYear(when) {
  return text(when).match(/\b(?:1[0-9]|20)\d{2}\b/)?.[0] || ''
}

/** What an era check asks of the learner, in words (its board's own title already names the era). */
function eraCheckPrompt(n, mark) {
  return `${n} ${n === 1 ? 'question' : 'questions'} on what you just walked through.${mark ? ` Get ${mark}% right to pass this check.` : ''}`
}
const checkMark = (step, ctx) => step.passMark ?? ctx.checks.get(step.pathStepId)?.passMark

/**
 * A station: its plate, its question (the lead), the board right under it and (a predict, an estimate with a reveal)
 * its reveal slot (a walked version: its callout joined to the question by a line). opts: { built (the board, when the caller built it: a check group's question), prompt, extra (more
 * fields on the board record) }. A round 2 board is drawn at its builder's natural size; a classic one is measured.
 */
/** Ungraded opinion kinds: their stop's gate is soft (gateOpen in learnMode.mjs: Next never waits on them). */
export const SOFT_KINDS = Object.freeze(new Set(['spectrum']))
/**
 * Whether a station only asks the learner's view (no right answer): a spectrum, or a ranking with no secret order
 * ("what do you most want from this course?"). Its gate is soft: answer and see the class, or go on.
 */
export const softStation = (step) => SOFT_KINDS.has(step?.kind) || (step?.kind === 'rank' && step.answer === undefined)

/**
 * How wide a station's plate is: as narrow as its board and its question allow while a wide screen (STAGE, what the course
 * bar and the buttons leave of 1440 by 900) frames it as close as it can, so a board fills its plate instead of standing
 * small in the middle of an empty one. Never past `most` unless the board itself is wider.
 */
const STAGE = Object.freeze({ width: 1440, height: 704 })
const PLATE_MIN = 920
function plateWidth(prompt, look, footprint, most, reveal) {
  const least = Math.max(PLATE_MIN, footprint.width + 120)
  let best = { width: least, scale: 0 }
  for (let width = least; width === least || width <= most; width += 60) {
    const height = LEAD.top + textHeight(prompt, look, width - 2 * LEAD.pad) + LEAD.gap + BOARD_TITLE_ROOM + footprint.height + (reveal ? 130 : 0) + 44
    const scale = Math.min(STAGE.width / width, STAGE.height / height)
    if (scale > best.scale * 1.01) best = { width, scale }
  }
  return best.width
}

function stationCell(step, era, ctx, minWidth, spec = STATION_KINDS[step.kind], opts = {}) {
  const c = cell()
  const p = era.palette, T = ctx.T, L = looks(p, T)
  const id = (part) => noteId(step.id, part)
  const boardId = noteId(step.id, 'board')
  const revealNote = step.kind === 'predict' || (step.kind === 'estimate' && text(step.reveal)) ? id('reveal') : null
  const built = opts.built || stationBoard(step, { checks: ctx.checks, revealNote })
  built.model = themed(built.model, p)
  const style = boardStyle(p, T, step.kind)
  // (a tree is told the room it was given: it stands in the middle of it from the start and grows to both sides)
  const layout = boardLayout(step.kind) ?? (step.kind === 'tree' && ctx.callouts !== true ? { width: built.size.width } : null)
  const measured = !built.size || built.measure ? boardFootprint(built.model, style, layout) : null
  const footprint = !built.size ? measured
    : measured ? { width: Math.max(built.size.width, measured.width), height: Math.max(built.size.height, measured.height), notes: Math.max(built.size.notes, measured.notes) } : built.size
  const prompt = opts.prompt ?? (step.kind === 'eraCheck' ? eraCheckPrompt(checkQuestions(step, ctx.checks).length, checkMark(step, ctx)) : text(step.prompt || step.question?.prompt) || step.title)
  const callouts = ctx.callouts === true
  const width = callouts ? Math.max(minWidth, footprint.width + 120) : plateWidth(prompt, L.display(LEAD.size, p.ink), footprint, minWidth, Boolean(revealNote))
  const promptW = callouts ? width - 400 - 56 : width - 2 * LEAD.pad
  const promptLook = L.display(callouts ? 40 : LEAD.size, p.ink)
  const ph = textHeight(prompt, promptLook, promptW)
  const top = callouts ? Math.max(56 + 84, 48 + ph) + 40 : LEAD.top + ph + LEAD.gap
  // a board narrower than its plate (a room's station is as wide as the room) stands in the plate's middle, never in
  // its left half with an empty right one (a reflection, a check of four short answers). A round 2 board's title row
  // and rule chips may wrap to more rows (a ranking or a tree is narrow): it gets the room its chrome takes, grown as
  // far as the player lets it grow (CHROME_GROWTH), so nothing it draws above itself runs under the question
  const titleRoom = built.size ? Math.max(BOARD_TITLE_ROOM, Math.ceil(-boardChromeBox(built.model, footprint, { room: footprint.width, lesson: true }).y * CHROME_GROWTH)) : BOARD_TITLE_ROOM
  // a board of lanes is measured by the engine exactly (a ranking, a pipeline): it is centered by what it draws
  const drawnWidth = built.size && measured && !built.model.kind ? measured.width : footprint.width
  const origin = { x: Math.max(60, Math.round((width - drawnWidth) / 2)), y: top + titleRoom }
  let bottom = origin.y + footprint.height
  // (a walked version keeps the reveal slot and the plate's foot it walked with)
  if (revealNote) bottom += callouts ? 30 : 20
  const revealBox = revealNote ? { x: 60, y: bottom, width: width - 120, height: callouts ? 130 : 110 } : null
  if (revealBox) bottom += revealBox.height
  const height = bottom + (callouts ? 60 : 44)
  c.nodes.push(panel(id('plate'), 0, 0, width, height, { fill: p.bg2, edge: p.accent, edgeWidth: 3, edgeOpacity: 0.7 }))
  if (callouts) c.nodes.push(panel(id('callout'), 56, 56, 300, 84, { fill: p.accent, text: spec.callout, type: { family: T.mono, size: 24, color: p.bg, weight: 700, tracking: 0.14, upper: true } }))
  c.nodes.push(words(id('prompt'), callouts ? 400 : LEAD.pad, callouts ? 48 : LEAD.top, promptW, ph, prompt, promptLook))
  if (callouts) c.lines.push({ from: id('callout'), to: id('prompt'), style: { lineColor: p.accent, lineWidth: 4, lineType: 'straight', showChildArrow: true } })
  if (revealBox) {
    // an empty, clear slot: the server releases the reveal once this learner has answered, and it is drawn here for them
    // it waits as a dashed outline saying so; the words in it are only ever the hint, never the answer
    c.nodes.push({
      id: revealNote, shape: 'roundedrectangle', text: 'Make your guess: what really happened appears here.', ...revealBox,
      style: { opacity: 0, borderColor: p.muted, borderOpacity: 0.6, borderWidth: 2, borderStyle: 'dashed', fontFamily: T.text, fontSize: 26, fontStyle: 'italic', foregroundColor: p.muted, textXAlign: 'middle', textYAlign: 'middle', locked: true },
    })
  }
  const kind = built.kind || spec.kind
  const role = built.role ?? spec.role
  const need = built.need || spec.need
  c.boards.push({
    id: boardId, stepId: step.id, kind, ...(role && { role }), scope: boardScope(step.id), origin, model: built.model, style, ...(layout && { layout }),
    footprint: { width: footprint.width, height: footprint.height }, notes: footprint.notes, ...(callouts && { callout: id('callout') }), prompt: id('prompt'), plate: id('plate'),
    ...(revealNote && { reveal: { note: revealNote, look: { fill: p.bg, color: p.ink, edge: p.accent2, family: T.text, size: 26 } } }), need,
    ...(step.interactionId && { interactionId: step.interactionId }), ...(step.kind === 'eraCheck' && step.pathStepId && { pathStepId: step.pathStepId }),
    ...(step.teaches && { teaches: step.teaches }), ...(step.pairsWith && { pairsWith: step.pairsWith }), ...(step.toRetro === true && { toRetro: true }),
    ...opts.extra,
  })
  c.answers = { boardId, keys: built.keys, release: built.release }
  c.width = width; c.height = height
  // Next held here points at the question: the board's own instruction line pulses (a walked version's callout does).
  // An ungraded stance (a spectrum: "how sure are you?"; a ranking with no right order) never holds Next: the learner may
  // answer and see the class, or go on (soft). 79% of PROD learners stopped by step 4, the opening confidence spectrum
  // whose Next read "Answer to continue" (corpus audit 2026-12-08). Graded questions keep their gate.
  const soft = softStation(step)
  c.stops.set(step.id, { box: { x: 0, y: 0, width, height }, gate: { component: boardId, need, ...(soft && { soft: true }), ...(callouts && { callout: id('callout') }) } })
  // the same station on a phone (course-phone.mjs): its own notes and its board, laid out again for a narrow screen
  const phone = phoneStation({ ids: { plate: id('plate'), ...(callouts && { callout: id('callout') }), prompt: id('prompt'), ...(revealNote && { reveal: revealNote }) }, prompt, promptLook, model: built.model, style, ...(callouts && { callout: spec.callout }) })
  c.phoneStation = { ...phone, boardId }
  c.phone = [{ boards: [{ id: boardId, rel: phone.board }], notes: phone.notes, stops: { [step.id]: { x: 0, y: 0, width: phone.width, height: phone.height } }, width: phone.width, height: phone.height }]
  mark(c, ctx, `station:${step.id}`, 'station', { x: 0, y: 0, width, height }, { era: era.id })
  return c
}

/** How far the course player lets a board's chrome grow zoomed out (livePresenter's chromeMaxScale). */
export const CHROME_GROWTH = 1.6

/** The narrowest a check group's question station is, and the gaps of its room. */
const GROUP = Object.freeze({ min: 1100, gap: 120, pad: 80 })
/** A check group's own line (how many questions, what passes) over its first question: no box of its own and close to it, so the two are framed nearly as close as the question alone. */
const GROUP_LINE = Object.freeze({ size: 26, small: 21, most: 34, top: 4, gap: 8 })
/**
 * On a phone, how far above its first question a check group's own plate stands: clear of that question's stop, so the
 * stop shows none of it (at 18 the plate's bottom edge showed as a cut-off sliver under the check strip).
 */
const PHONE_HEAD_GAP = 260
/** How close a 1440 by 900 screen frames a question: under the course bar and the check's strip, over the buttons. */
const framedAt = ({ width, height }) => Math.min(1368 / width, 640 / height)
/** The group's line is framed over its first question when that costs the question little; else the question stands alone. */
const lineFits = (both, own) => framedAt(both) >= Math.min(0.85, 0.86 * framedAt(own))

/**
 * A check group (an era check of round 2 questions, or layout 'group'): a check room holding the era check's plate (how
 * many questions and the pass mark; a walked version's callout joined to it) and a two-column grid of question stations, one board each,
 * every board standing for the era check (checkStepId) with its place in the group. The tour stops at each question in
 * turn: the first stop (the script step's own id) frames the plate and the first question, the next ones are
 * '<stepId>~q2'..., and the gate (the group's pass mark, worked out on the server over the summed points) sits on the
 * last.
 */
function groupCell(step, era, ctx) {
  const c = cell()
  const p = era.palette, T = ctx.T, L = looks(p, T)
  const id = (part) => noteId(step.id, part)
  const members = groupMembers(step, ctx.checks)
  const n = members.length
  const passMark = checkMark(step, ctx) ?? null
  const stations = members.map(({ step: m, build }, i) => {
    const built = build({ checks: ctx.checks })
    // each question is its own kind's component (a classic one a one-question check), graded as part of the era check
    const spec = { kind: STATION_KINDS[m.kind].kind, role: 'era-check', need: 'passed', callout: `Question ${i + 1} of ${n}` }
    return stationCell(m, era, ctx, ctx.callouts === true ? CALLOUT_MIN.group : GROUP.min, spec, {
      built, prompt: text(m.prompt) || step.title,
      extra: { stepId: step.id, checkStepId: step.id, ...(step.pathStepId && { pathStepId: step.pathStepId }), group: { index: i, of: n, points: 1, passMark } },
    })
  })
  const cols = Math.min(2, n)
  const colW = Array.from({ length: cols }, (_, k) => Math.max(...stations.filter((_, i) => i % cols === k).map((st) => st.width)))
  const inner = colW.reduce((sum, w) => sum + w, 0) + (cols - 1) * GROUP.gap
  // the era check's own words: a slim line over its first question, as wide as that question
  const prompt = eraCheckPrompt(n, passMark)
  const callouts = ctx.callouts === true
  // (never the whole grid's width: the question was framed from twice as far out for it). A walked version keeps the
  // plate as wide as the grid, as it walked.
  const plateW = callouts ? inner : stations[0].width
  const promptW = callouts ? inner - 400 - 56 : plateW - 2 * LEAD.pad
  // (larger over a tall question, which is framed from farther out)
  const first = stations[0].stops.get(members[0].step.id).box
  const least = Math.ceil(18.6 / framedAt({ ...first, height: first.height + 60 }))
  let lineSize = Math.min(GROUP_LINE.most, Math.max(GROUP_LINE.size, least))
  // (a little smaller when that keeps it on one row: never one last word on a row of its own)
  for (let size = lineSize; size >= Math.max(least, GROUP_LINE.small); size--) if (textHeight(prompt, L.display(size, p.ink), promptW) < 2 * size) { lineSize = size; break }
  const promptLook = L.display(callouts ? 40 : lineSize, p.ink)
  const ph = textHeight(prompt, promptLook, promptW)
  const headH = callouts ? Math.max(56 + 84, 48 + ph) + 56 : 2 * GROUP_LINE.top + ph
  const head = []
  const plate = panel(id('plate'), GROUP.pad, GROUP.pad, plateW, headH, { fill: p.bg2, ...(callouts && { edge: p.accent, edgeWidth: 3, edgeOpacity: 0.7 }) })
  // (the line stands on the room itself: its plate is only its place)
  if (!callouts) plate.style.opacity = 0
  head.push(plate)
  if (callouts) head.push(panel(id('callout'), GROUP.pad + 56, GROUP.pad + 56, 300, 84, { fill: p.accent, text: STATION_KINDS.eraCheck.callout, type: { family: T.mono, size: 24, color: p.bg, weight: 700, tracking: 0.14, upper: true } }))
  head.push(words(id('prompt'), GROUP.pad + (callouts ? 400 : LEAD.pad), GROUP.pad + (callouts ? 48 : GROUP_LINE.top), promptW, ph, prompt, promptLook))
  if (callouts) c.lines.push({ from: id('callout'), to: id('prompt'), style: { lineColor: p.accent, lineWidth: 4, lineType: 'straight', showChildArrow: true } })
  // the questions, two to a row, each row as tall as its tallest station
  let y = GROUP.pad + headH + (callouts ? GROUP.gap : GROUP_LINE.gap)
  for (let r = 0; r * cols < n; r++) {
    const row = stations.slice(r * cols, r * cols + cols)
    let x = GROUP.pad
    row.forEach((st, k) => { moveCell(st, x, y); x += colW[k] + GROUP.gap })
    y += Math.max(...row.map((st) => st.height)) + GROUP.gap
  }
  const height = y - GROUP.gap + GROUP.pad
  const width = inner + 2 * GROUP.pad
  c.nodes.push(panel(id('room'), 0, 0, width, height, { fill: p.bg, gradient: gradient(p.bg2, p.bg, 135), edge: p.accent, edgeWidth: 2, edgeOpacity: 0.35 }), ...head)
  const answers = []
  const ids = []
  stations.forEach((st, i) => {
    const own = st.stops.get(members[i].step.id)
    const last = i === n - 1
    const stopId = i === 0 ? step.id : `${step.id}~q${i + 1}`
    // the first stop frames the group's line with its first question, unless that question is a tall one: then it is
    // framed alone, the line standing just above it
    const withHead = unionBox([{ x: GROUP.pad, y: GROUP.pad, width: plateW, height: headH }, own.box])
    const both = callouts || lineFits(withHead, own.box)
    const box = i === 0 && both ? withHead : own.box
    st.stops.clear()
    absorb(c, st)
    answers.push(st.answers)
    // every question's board takes answers at its own stop (the player activates a stop's boards: stopBoards); only the
    // last carries the group's gate
    // camera journeys: on a phone the first stop frames its question alone (the plate runs across the whole group, so
    // framing both drew the question's board at about an eighth of its size); learnMode.mjs stopBox
    const narrow = ctx.camera && i === 0 && n > 1 ? { ...own.box } : null
    c.stops.set(stopId, { box, ...(narrow && { narrow }), title: n > 1 ? `${step.title} · question ${i + 1} of ${n}` : step.title, ...(last ? { gate: { ...own.gate, group: step.id } } : { boards: [own.gate.component] }) })
    ids.push(stopId)
  })
  c.stops.get(step.id).more = ids.slice(1)
  // on a phone: the era check's own plate over its first question, then each question a stop of its own
  const phoneTop = phoneHead({ ids: { plate: id('plate'), ...(callouts && { callout: id('callout') }), prompt: id('prompt') }, prompt, promptLook, ...(callouts && { callout: STATION_KINDS.eraCheck.callout }) })
  c.phone = stations.map((st, i) => {
    const ph = st.phoneStation
    // (far enough above that no sliver of it shows over the first question's stop under the strip)
    const dy = i === 0 ? phoneTop.height + PHONE_HEAD_GAP : 0
    const shifted = Object.fromEntries(Object.entries(ph.notes).map(([nid, g]) => [nid, { ...g, y: g.y + dy }]))
    const board = { ...ph.board, origin: { x: ph.board.origin.x, y: ph.board.origin.y + dy } }
    const width = Math.max(phoneTop.width, ph.width), height = ph.height + dy
    // the first stop frames its question; the group's line stands just above it (a phone has no room for both: with a
    // guest's ask over it, a short phone drew the board under 300 px wide)
    return {
      boards: [{ id: ph.boardId, rel: board }], notes: i === 0 ? { ...phoneTop.notes, ...shifted } : shifted,
      stops: { [ids[i]]: { x: 0, y: dy, width: ph.width, height: ph.height } }, width, height,
    }
  })
  c.answers = answers
  c.width = width; c.height = height
  if (ctx.camera) {
    c.regions = c.regions.filter((r) => r.kind !== 'station')
    mark(c, ctx, `check:${step.id}`, 'check', { x: 0, y: 0, width, height }, { era: era.id })
    for (const stopId of ids) mark(c, ctx, `station:${regionKey(stopId)}`, 'station', c.stops.get(stopId).box, { era: era.id })
  }
  return c
}

/**
 * A room's reading page, on a wide screen and on a phone. Wide: a landscape page a 1440 by 900 screen frames whole with its
 * story at 28 (about 20 px), two columns under the headline. Phone: a column as wide as a phone station (PHONE), its story
 * at 26 (about 17 px at 390), cut into pages a phone shows whole.
 */
const PAGE = Object.freeze({
  wide: Object.freeze({ width: ROOM_W, pad: 80, top: 64, gap: 60, year: 104, headline: 60, short: 30, body: 28, kicker: 20, by: 26, quote: 32, art: 300, block: 34, lead: 38, tall: 1085 }),
  phone: Object.freeze({ width: PHONE.width, pad: 20, top: 22, gap: 0, year: 64, headline: 38, short: 26, body: 26, kicker: 20, by: 25, quote: 28, art: 130, block: 28 }),
})
/** How much of the screen a room's rest and a push into its source fill: the page's own edge is the margin. */
const PAGE_FILL = 0.94
/** A room's sources stand this far to the right of its page: a panel of their own, out of the page's frame. */
const SIDE = Object.freeze({ gap: 320, width: 760, between: 160 })
/** The tallest page of a phone's reading column, and the room between two pages. */
const PHONE_PAGE = Object.freeze({ tall: 920, between: 90 })

/** A skills course labels its notes as what to know and why it matters (x.labels); a history course keeps the defaults. */
const labelsOf = (x) => ({ changed: text(x.labels?.changed) || 'What changed', why: text(x.labels?.why) || 'Why it mattered' })

/**
 * A moment's story as blocks at one page's measure: { head, blocks }, each { nodes, height, box? } drawn from (0, 0).
 * The same words and the same notes at either measure: only sizes and widths differ. onPaper: what the moment's paper says
 * instead (its quote, why it mattered), never said twice.
 */
function storyBlocks(x, m, colW, era, ctx, { onPaper = {}, open = [] } = {}) {
  const p = era.palette, T = ctx.T, L = looks(p, T)
  const id = (part) => noteId(x.id, part)
  const inner = m.width - 2 * m.pad
  const head = { nodes: [], height: 0 }
  const spot = x.hero?.scene && art(x.hero.scene, sceneTokens(p))
  const beside = spot ? inner - m.art - 40 : inner
  const phone = m === PAGE.phone
  let y = 0
  const put = (part, words_, look, gap, w) => {
    if (!text(words_)) return
    const h = textHeight(words_, look, w)
    head.nodes.push(words(id(part), 0, y, w, h, words_, look))
    y += h + gap
  }
  put('year', x.when, L.display(m.year, p.accent, 700), 8, beside)
  // on a phone the art sits by the year alone: the headline takes the page's whole width under it
  if (phone && spot) y = Math.max(y, m.art + 16)
  put('headline', x.title, L.display(m.headline), 18, phone ? inner : beside)
  put('short', x.short, L.body(m.short, p.muted), 0, phone ? inner : beside)
  if (spot) head.nodes.push(artNote(id('art'), inner - m.art, 0, m.art, m.art, spot))
  head.height = Math.max(y, spot ? m.art : 0)
  const label = labelsOf(x)
  const blocks = []
  const kh = Math.round(m.kicker * 1.5) + 8
  const told = (part, kicker, story) => {
    if (!text(story)) return
    const h = textHeight(story, L.body(m.body), colW)
    blocks.push({ nodes: [words(id(part + '-k'), 0, 0, colW, kh, kicker, L.kicker(m.kicker)), words(id(part), 0, kh + 4, colW, h, story, L.body(m.body))], height: kh + 4 + h })
  }
  told('changed', label.changed, x.whatChanged)
  if (!onPaper.why) told('why', label.why, x.whyItMattered)
  if (x.quote && !onPaper.quote) {
    const q = '“' + text(x.quote.text) + '”', by = '— ' + x.quote.by
    const ql = { ...L.display(m.quote, p.ink, 400), italic: true }, bl = { family: T.mono, size: m.by, color: p.muted }
    const qh = textHeight(q, ql, colW - 44), byH = monoHeight(by, bl, colW - 44)
    const height = qh + byH + 16
    blocks.push({
      kind: 'quote', height,
      nodes: [panel(id('quote-bar'), 0, 0, 20, height, { fill: p.accent, shape: 'rectangle' }), words(id('quote'), 44, 0, colW - 44, qh, q, ql), words(id('quote-by'), 44, qh + 12, colW - 44, byH, by, bl)],
    })
  }
  if (x.beforeAfter) {
    const { before, after } = x.beforeAfter
    const w = phone ? colW : (colW - 70) / 2
    const h = Math.max(phone ? 80 : 120, 44 + Math.max(...[before, after].map((t) => textHeight(t, L.body(m.body), w - 40))))
    const x2 = phone ? 0 : colW - w, y2 = phone ? kh + h + 20 : 0
    blocks.push({
      kind: 'beforeAfter', height: y2 + kh + h,
      nodes: [
        words(id('before-k'), 0, 0, w, kh, 'Before', L.kicker(m.kicker, p.muted)), words(id('after-k'), x2, y2, w, kh, 'After', L.kicker(m.kicker, p.accent)),
        panel(id('before'), 0, kh, w, h, { fill: p.bg, edge: p.muted, edgeWidth: 2, text: before, type: { family: T.text, size: m.body, color: p.muted } }),
        panel(id('after'), x2, y2 + kh, w, h, { fill: p.accent, text: after, type: { family: T.text, size: m.body, color: p.bg, weight: 600 } }),
      ],
      lines: [{ from: id('before'), to: id('after'), style: { lineColor: p.accent, lineWidth: 4, lineType: 'straight', showChildArrow: true } }],
    })
  }
  // the key facts: what the questions after this room ask, said here first (teach before you test, owner 2026-12-08:
  // course-teach.mjs keyFactsByExhibit): a note per fact (a course slate stays inside its note budget)
  const facts = ctx.keyFacts?.get(x.id) || []
  facts.forEach((fact, i) => {
    const h = textHeight(fact, L.body(m.body), colW), top = i ? 0 : kh + 4
    blocks.push({ kind: 'fact', height: top + h, ...(top && { label: top }), nodes: [...(i ? [] : [words(id('facts-k'), 0, 0, colW, kh, 'Key facts', L.kicker(m.kicker, p.accent2))]), words(id(`fact${i + 1}`), 0, top, colW, h, fact, L.body(m.body))] })
  })
  // the sources, each a card that says what it is (its type and date, its headline, who made it)
  open.forEach(([base, a]) => {
    const own = cell(), type = phone ? CARD_TYPE.phone : CARD_TYPE.page
    const h = cardHeight(a, colW, T, type)
    sourceCard(own, base, a, 0, 0, colW, h, p, T, type)
    blocks.push({ kind: 'source', height: h, nodes: own.nodes })
  })
  return { head, blocks }
}

/** A page whose story is one paragraph sets it as a lead: larger, across the page, never small in half an empty one. */
function leadText(block, m) {
  const [label, story] = block.nodes
  if (block.kind || block.nodes.length !== 2) return
  const { fontFamily: family, foregroundColor: color } = story.style
  const width = Math.min(1400, m.width - 2 * m.pad)
  label.width = width
  story.width = width
  story.style.fontSize = m.lead
  story.height = textHeight(story.text, { family, size: m.lead, color }, width)
  block.height = story.y + story.height
}

/** The room before a block: `gap`, and between two source cards, which are one list, less. */
const gapTo = (before, block, gap) => (!before ? 0 : before.kind === 'source' && block.kind === 'source' ? Math.min(gap, 14) : gap)
/** Blocks stacked from (x, y), `gap` apart: their notes into `body`; → the bottom, and each block's box by its kind. */
function stackBlocks(blocks, x, y, w, gap, body, boxes = {}) {
  let at = y
  blocks.forEach((b, i) => {
    at += gapTo(blocks[i - 1], b, gap)
    shift(b.nodes, x, at)
    body.push(...b.nodes)
    if (b.kind) boxes[b.kind] = { x, y: at, width: w, height: b.height }
    at += b.height
  })
  return at
}
/** Where a list of blocks is cut into two columns so the taller one is as short as it can be (reading order kept). */
function columnCut(blocks, gap) {
  const tall = (list) => list.reduce((sum, b, i) => sum + gapTo(list[i - 1], b, gap) + b.height, 0)
  let best = { at: blocks.length, height: Infinity }
  for (let i = 1; i <= blocks.length; i++) {
    const height = Math.max(tall(blocks.slice(0, i)), tall(blocks.slice(i)))
    if (height < best.height) best = { at: i, height }
  }
  return best
}

/**
 * A story's pages on a wide screen: one, unless it is taller than a screen reads at full size (m.tall). Then the key facts
 * go on a page of their own (and, past that, whatever does not fit goes on to the next). → [{ head?, blocks }]
 */
function storyPages(head, blocks, m) {
  const room = (first) => m.tall - 2 * m.top - (first ? head.height + 44 : 0)
  const fits = (list, first) => !list.length || columnCut(list, m.block).height <= room(first)
  if (fits(blocks, true)) return [{ head, blocks }]
  const facts = blocks.findIndex((b) => b.kind === 'fact')
  const pages = [{ head, blocks: [] }]
  blocks.forEach((b, i) => {
    const page = pages.at(-1)
    if (page.blocks.length && ((i === facts && pages.length === 1) || !fits([...page.blocks, b], pages.length === 1))) pages.push({ blocks: [b] })
    else page.blocks.push(b)
  })
  return pages
}

/** The room over a page's sources and under them: a little less than elsewhere, so they seldom ask for a page more. */
const FOOT = Object.freeze({ gap: 28, under: 40 })
/**
 * A lesson's sources at the foot of its last page, side by side (up to four to a row), or null when they do not fit there:
 * they then go on in its columns, after the story. pages: storyPages of the story alone. → { nodes, height }
 */
function sourcesFoot(open, pages, m, p, T) {
  if (!open.length) return null
  const page = pages.at(-1), across = Math.min(4, Math.max(2, open.length)), inner = m.width - 2 * m.pad
  const w = Math.floor((inner - (across - 1) * 20) / across), type = CARD_TYPE.page
  const h = Math.max(...open.map(([, a]) => cardHeight(a, w, T, type)))
  const own = cell()
  open.forEach(([base, a], i) => sourceCard(own, base, a, (i % across) * (w + 20), Math.floor(i / across) * (h + 20), w, h, p, T, type))
  const height = Math.ceil(open.length / across) * (h + 20) - 20
  const story = (page.head ? page.head.height + 44 : 0) + columnCut(page.blocks, m.block).height
  return story + FOOT.gap + height <= m.tall * 1.03 - m.top - FOOT.under ? { nodes: own.nodes, height } : null
}

/** Notes as a phone draws them: where, how large, and their type, by id (course-phone-play.mjs moves the same notes). */
const phoneNotes = (nodes) => Object.fromEntries(nodes.map((n) => [n.id, { x: n.x, y: n.y, width: n.width, height: n.height, ...(n.text && n.style?.fontSize && { size: n.style.fontSize }) }]))
/**
 * A reading unit on a phone: blocks cut into pages a phone shows whole, one under the other on `plate` (a note id); the
 * stop rests on the first page and Next turns the rest (course-phone-play.mjs phoneStep).
 */
function phoneReading(stopId, blocks, { plate = null, gap = PAGE.phone.block, also = [] } = {}) {
  const { width, pad, top } = PAGE.phone
  const cutAt = (tall) => {
    const pages = [[]]
    let used = 0
    for (const b of blocks) {
      if (pages.at(-1).length && used + gapTo(pages.at(-1).at(-1), b, gap) + b.height > tall - 2 * top) { pages.push([]); used = 0 }
      used += gapTo(pages.at(-1).at(-1), b, gap) + b.height
      pages.at(-1).push(b)
    }
    return pages
  }
  // as few pages as it takes, and those as even as they can be (never one last line on a page of its own)
  let pages = cutAt(PHONE_PAGE.tall)
  for (let tall = PHONE_PAGE.tall - 40; pages.length > 1 && tall > 200; tall -= 40) {
    const next = cutAt(tall)
    if (next.length > pages.length) break
    pages = next
  }
  const nodes = [], boxes = []
  let y = 0
  for (const list of pages) {
    const bottom = stackBlocks(list, pad, y + top, width - 2 * pad, gap, nodes)
    boxes.push({ x: 0, y, width, height: Math.round(bottom + top - y) })
    y = Math.round(bottom + top) + PHONE_PAGE.between
  }
  let height = y - PHONE_PAGE.between
  const notes = phoneNotes(nodes)
  if (plate) notes[plate] = { x: 0, y: 0, width, height }
  const stops = {}
  // what stands on sheets of its own (a paper's specimen, a code card): a page each, after the story's
  for (const sheet of also) {
    height += PHONE_PAGE.between
    shift(sheet.nodes, 0, height)
    Object.assign(notes, phoneNotes(sheet.nodes))
    const own = (sheet.pages || [sheet.box]).map((b) => ({ ...b, y: Math.round(b.y + height) }))
    if (sheet.turn !== false) boxes.push(...own)
    if (sheet.stopId) stops[sheet.stopId] = { ...own[0], ...(own.length > 1 && { pages: own.slice(1) }) }
    height += sheet.box.height
  }
  if (stopId) stops[stopId] = { ...boxes[0], ...(boxes.length > 1 && { pages: boxes.slice(1) }) }
  return { boards: [], notes, stops, width, height }
}

/**
 * A room: one moment. Its reading page (what the camera rests on) holds the whole story: when, headline, what changed, why
 * it mattered, a quote, before and after, the key facts. What it rests on (the paper, videos, sources) stands beside the
 * page, clear of its frame, a code card and the stations that test the moment under it.
 */
function roomCell(room, era, ctx) {
  if (ctx.callouts) return walkedRoomCell(room, era, ctx)
  const c = cell()
  const x = room.exhibit, p = era.palette, T = ctx.T
  const id = (part) => noteId(x.id, part)
  const m = PAGE.wide
  const inner = m.width - 2 * m.pad
  // camera journeys: the lead artifact is a specimen the camera pushes into (not a tray card). Its sheet carries the
  // moment's quote (when taken from it) and why it mattered, so the push-in reads something the page did not already say
  const lead = ctx.camera && !x.code ? specimenLead(x) : null
  const pushed = Boolean(lead) && pushesIn(x, room)
  const onPaper = { quote: pushed && x.quote && x.quote.source === lead.url ? x.quote : null, why: pushed ? text(x.whyItMattered) : '' }
  const colW = (inner - m.gap) / 2
  // what else it rests on: a source with a stop of its own stands beside the page, every other one on the page itself, where
  // its link is in reach of everybody (Tab reaches what is framed, and a phone frames nothing beside its pages)
  const sources = x.artifacts.filter((a) => a !== lead)
  for (const { artifact } of room.readers) if (artifact.url !== lead?.url && !sources.some((item) => item.url === artifact.url)) sources.push(artifact)
  const sourceId = (a) => `${x.id}__src${sources.indexOf(a) + 1}`
  const hasStop = (a) => room.readers.some((r) => r.artifact.url === a.url)
  const cards = sources.filter(hasStop), open = sources.filter((a) => !hasStop(a)).map((a) => [sourceId(a), a])
  const { head, blocks } = storyBlocks(x, m, colW, era, ctx, { onPaper, open })
  const body = []
  const boxes = {}
  const pages = []
  const story = storyPages(head, blocks.filter((b) => b.kind !== 'source'), m), foot = sourcesFoot(open, story, m, p, T)
  const laid = foot || !open.length ? story : storyPages(head, blocks, m)
  laid.forEach((page, i) => {
    if (page.head && page.blocks.length === 1) leadText(page.blocks[0], m)
    const from = i ? pages[i - 1].y + pages[i - 1].height + SIDE.between : 0
    let y = from + m.top
    if (page.head) y = stackBlocks([page.head], m.pad, y, inner, 0, body) + 44
    const cut = columnCut(page.blocks, m.block)
    // two columns of one list start level: the second under the line its label takes in the first
    const level = page.blocks[0]?.label && page.blocks[cut.at] && page.blocks[cut.at].kind === page.blocks[0].kind ? page.blocks[0].label : 0
    let bottom = Math.max(
      stackBlocks(page.blocks.slice(0, cut.at), m.pad, y, colW, m.block, body, boxes),
      stackBlocks(page.blocks.slice(cut.at), m.pad + colW + m.gap, y + level, colW, m.block, body, boxes),
    )
    if (foot && i === laid.length - 1) {
      const at = Math.round(bottom + FOOT.gap)
      shift(foot.nodes, m.pad, at)
      body.push(...foot.nodes)
      bottom = at + foot.height + FOOT.under - m.top
    }
    pages.push({ x: 0, y: from, width: m.width, height: Math.round(bottom + m.top) - from })
  })
  for (const b of blocks) c.lines.push(...(b.lines || []))
  let quoteBox = boxes.quote || null
  const roomBox = pages[0]
  const height = pages.at(-1).y + pages.at(-1).height
  // ---- beside the page: the paper, the videos, the sources
  const sx = m.width + SIDE.gap, sw = SIDE.width
  let ry = 0, specimenBox = null
  const sheets = [], units = []
  const beside = (sheetBox) => { ry = Math.round(sheetBox.y + sheetBox.height + SIDE.between) }
  if (lead) {
    const opts = { ...onPaper, whyLabel: labelsOf(x).why, type: SPECIMEN_TYPE.wide }
    const sp = specimenCard(`${x.id}__specimen`, lead, sx, ry, sw, p, T, opts)
    body.push(...sp.nodes)
    specimenBox = sp.box
    if (sp.quoteBox) quoteBox = sp.quoteBox
    beside(sp.box)
    sheets.push(specimenCard(`${x.id}__specimen`, lead, 0, 0, PHONE.width, p, T, { ...opts, type: SPECIMEN_TYPE.phone }))
  }
  for (const v of room.videos) {
    const drawn = videoCard(v, sx, ry, sw, p, T)
    body.push(...drawn.nodes)
    c.media.push(drawn.media)
    c.stops.set(v.id, { box: drawn.box })
    mark(c, ctx, `video:${v.id}`, 'video', drawn.box, { era: era.id, of: x.id })
    beside(drawn.box)
    units.push(phoneSheet(v.id, videoCard(v, 0, 0, PHONE.width, p, T, 26)))
  }
  room.cardBox = new Map()
  if (cards.length) {
    const across = Math.min(2, cards.length)
    const cw = (sw - 48 - (across - 1) * 16) / across
    const chh = Math.max(...cards.map((a) => cardHeight(a, cw, T, CARD_TYPE.wide)))
    const rows = Math.ceil(cards.length / across)
    const trayH = 64 + rows * chh + (rows - 1) * 16 + 24
    body.push(panel(id('sources'), sx, ry, sw, trayH, { fill: p.bg, edge: p.accent2, edgeWidth: 1.5, edgeOpacity: 0.5 }))
    body.push(words(id('sources-k'), sx + 24, ry + 18, sw - 48, 32, 'The sources', looks(p, T).kicker(18)))
    cards.forEach((a, i) => {
      const reader = room.readers.find((r) => r.artifact.url === a.url), base = sourceId(a)
      room.cardBox.set(a.url, sourceCard(c, base, a, sx + 24 + (i % across) * (cw + 16), ry + 64 + Math.floor(i / across) * (chh + 16), cw, chh, p, T, CARD_TYPE.wide))
      const own = cell()
      const box = sourceCard(own, base, a, 0, 0, PHONE.width, cardHeight(a, PHONE.width, T, CARD_TYPE.phone), p, T, CARD_TYPE.phone)
      units.push(phoneSheet(reader.id, { nodes: own.nodes, box }))
    })
    beside({ y: ry, height: trayH })
  }
  // a code card under the page: the file's own lines, the lesson's lit (with camera journeys the moment's specimen, the
  // place the camera pushes into)
  let bottom = height
  if (x.code) {
    const cc = codeCard(`${x.id}__code`, x.code, 0, bottom + SIDE.between, m.width, p, T, CODE_WIDE)
    body.push(...cc.nodes)
    if (ctx.camera) specimenBox = cc.box
    bottom = cc.box.y + cc.box.height
    sheets.push(codeCard(`${x.id}__code`, x.code, 0, 0, PHONE.width, p, T, CODE_PHONE))
  }
  // drawn bottom to top: the page, its story and what stands beside it, then the source cards on their tray
  c.nodes = [...pages.map((b, i) => panel(id(i ? `room${i + 1}` : 'room'), b.x, b.y, b.width, b.height, { fill: p.bg2, gradient: gradient(p.bg2, p.bg, 135), edge: p.accent, edgeWidth: 2, edgeOpacity: 0.35 })), ...body, ...c.nodes]
  c.stops.set(x.id, { box: roomBox, fill: PAGE_FILL, ...(pages.length > 1 && { pages: pages.slice(1) }) })
  if (lead) room.cardBox.set(lead.url, specimenBox)
  // the moment is its page with the paper (or the code) it rests on: what a wider view of it takes in
  mark(c, ctx, `moment:${x.id}`, 'moment', unionBox([roomBox, specimenBox].filter(Boolean)), { era: era.id, of: x.id })
  mark(c, ctx, `specimen:${x.id}`, 'specimen', specimenBox, { era: era.id, of: x.id })
  mark(c, ctx, `quote:${x.id}`, 'quote', quoteBox, { era: era.id, of: x.id })
  mark(c, ctx, `beforeAfter:${x.id}`, 'beforeAfter', boxes.beforeAfter, { era: era.id, of: x.id })
  const leadReader = lead && room.readers.find((r) => r.artifact.url === lead.url)
  for (const r of room.readers) {
    const b = room.cardBox?.get(r.artifact.url)
    if (b) c.stops.set(r.id, { box: b, deep: true, fill: PAGE_FILL, explore: { box: unionBox([roomBox, b]) } })
    if (b) mark(c, ctx, `artifact:${r.id}`, 'artifact', b, { era: era.id, of: x.id })
  }
  // on a phone: the story in pages, then the paper or the code, a page (or two) of its own
  const small = storyBlocks(x, PAGE.phone, PHONE.width - 2 * PAGE.phone.pad, era, ctx, { onPaper, open })
  if (sheets.length && leadReader) sheets[0].stopId = leadReader.id
  c.phone.push(phoneReading(x.id, [small.head, ...small.blocks], { plate: id('room'), also: sheets }), ...units)
  // the stations that test this moment, under it
  let sy = bottom + SIDE.between
  let width = ry ? sx + sw : m.width
  for (const s of room.stations) {
    const st = stationCell(s, era, ctx, ROOM_W)
    moveCell(st, Math.max(0, Math.round((ROOM_W - st.width) / 2)), sy)
    for (const r of st.regions) if (r.kind === 'station') r.of = x.id
    absorb(c, st)
    ;(c.answers ||= []).push(st.answers)
    sy += st.height + SIDE.between
    width = Math.max(width, st.width)
  }
  c.width = width; c.height = Math.max(sy, ry) - SIDE.between
  return c
}

/**
 * Whether the camera goes on from this moment's page into its paper: by the default journey, by the one its step writes, or
 * at the paper's own stop. Only then may a quote stand on the paper alone.
 */
const pushesIn = (x, room) => {
  const url = specimenLead(x)?.url
  if (room.readers.some((r) => r.artifact.url === url)) return true
  if (x.journey?.skip) return false
  const after = x.journey?.after
  return !Array.isArray(after) || after.some((move) => move === 'inspect' || (move?.move === 'push' && ['specimen', 'quote', 'cluster'].includes(move.target)))
}

/** A video with its title and publisher under it. → { nodes, box, media } */
function videoCard(v, x, y, w, p, T, size = 20) {
  const vid = (part) => noteId(v.id, part)
  const parsed = parseMediaUrl(v.media.url)
  const vh = Math.round(w * 9 / 16)
  const media = { ...parsed, title: text(v.media.title).slice(0, 200), author: text(v.media.publisher).slice(0, 120), ...courseVideoExtras(parsed, v.media) }
  const cap = [v.title, v.media.publisher].filter(Boolean).join(' · ')
  const look = { family: T.mono, size, color: p.muted }
  const ch = monoHeight(cap, look, w)
  return {
    nodes: [videoNote(vid('video'), x, y, w, vh, media), words(vid('caption'), x, y + vh + 12, w, ch, cap, look)],
    box: unionBox([{ x, y, width: w, height: vh + 12 + ch }]), media: { note: vid('video'), provider: parsed.provider, id: parsed.id },
  }
}

/** A sheet that is a phone stop of its own (a video, a source card). */
const phoneSheet = (stopId, sheet) => ({ boards: [], notes: phoneNotes(sheet.nodes), stops: { [stopId]: { ...sheet.box } }, width: PHONE.width, height: sheet.box.height })

/** A walked version's room (compileCourse's `callouts`): drawn as it walked, story left and sources right on one plate. */
function walkedRoomCell(room, era, ctx) {
  const c = cell()
  const x = room.exhibit, p = era.palette, T = ctx.T, L = looks(p, T)
  const id = (part) => noteId(x.id, part)
  const LX = 80, LW = 1000, RX = 1170, RW = 560
  const body = []
  // ---- the left column: the story
  let y = 70
  const put = (part, w, words_, look, gap, dx = 0) => {
    if (!text(words_)) return 0
    const h = textHeight(words_, look, w)
    body.push(words(id(part), LX + dx, y, w, h, words_, look))
    return h + gap
  }
  y += put('year', LW, x.when, L.display(128, p.accent, 700), 10)
  y += put('headline', LW, x.title, L.display(60), 24)
  y += put('short', LW, x.short, L.body(30, p.muted), 44)
  // camera journeys: the lead artifact is a specimen the camera pushes into (not a tray card). Its sheet carries the
  // moment's quote (when taken from it) and why it mattered, so the push-in reads something the room's rest did not
  // already show: those leave the story column rather than being said twice.
  const lead = ctx.camera && !x.code ? specimenLead(x) : null
  const cardQuote = lead && x.quote && x.quote.source === lead.url ? x.quote : null
  const cardWhy = lead ? text(x.whyItMattered) : ''
  // a skills course labels its notes as what to know and why it matters (x.labels); a history course keeps the defaults
  const label = { changed: text(x.labels?.changed) || 'What changed', why: text(x.labels?.why) || 'Why it mattered' }
  const pair = [['changed', label.changed, x.whatChanged], ...(cardWhy ? [] : [['why', label.why, x.whyItMattered]])]
  const colW = pair.length === 1 ? LW : (LW - 40) / 2
  let pairH = 0
  pair.forEach(([part, kicker, story], i) => {
    const kx = LX + i * (colW + 40)
    body.push(words(id(part + '-k'), kx, y, colW, 30, kicker, L.kicker(18)))
    const h = textHeight(story, L.body(26), colW)
    body.push(words(id(part), kx, y + 40, colW, h, story, L.body(26)))
    pairH = Math.max(pairH, 40 + h)
  })
  y += pairH + 50
  let quoteBox = null, pairBox = null
  if (x.quote && !cardQuote) {
    const q = '“' + text(x.quote.text) + '”'
    const qh = textHeight(q, { ...L.display(32, p.ink, 400), italic: true }, LW - 40)
    const byH = textHeight('— ' + x.quote.by, L.kicker(18, p.muted), LW - 40)
    quoteBox = { x: LX, y, width: LW, height: qh + byH + 16 }
    body.push(panel(id('quote-bar'), LX, y, 20, qh + byH + 16, { fill: p.accent, shape: 'rectangle' }))
    body.push(words(id('quote'), LX + 44, y, LW - 44, qh, q, { ...L.display(32, p.ink, 400), italic: true }))
    body.push(words(id('quote-by'), LX + 44, y + qh + 12, LW - 44, byH, '— ' + x.quote.by, { family: T.mono, size: 18, color: p.muted }))
    y += qh + byH + 60
  }
  if (x.beforeAfter) {
    const pairTop = y
    const w = 440
    const h = Math.max(110, 40 + Math.max(...[x.beforeAfter.before, x.beforeAfter.after].map((t) => textHeight(t, L.body(24), w - 40))))
    body.push(words(id('before-k'), LX, y, w, 30, 'Before', L.kicker(18, p.muted)))
    body.push(words(id('after-k'), LX + LW - w, y, w, 30, 'After', L.kicker(18, p.accent)))
    y += 40
    body.push(panel(id('before'), LX, y, w, h, { fill: p.bg, edge: p.muted, edgeWidth: 2, text: x.beforeAfter.before, type: { family: T.text, size: 24, color: p.muted } }))
    body.push(panel(id('after'), LX + LW - w, y, w, h, { fill: p.accent, text: x.beforeAfter.after, type: { family: T.text, size: 24, color: p.bg, weight: 600 } }))
    c.lines.push({ from: id('before'), to: id('after'), style: { lineColor: p.accent, lineWidth: 4, lineType: 'straight', showChildArrow: true } })
    pairBox = { x: LX, y: pairTop, width: LW, height: y + h - pairTop }
    y += h + 40
  }
  // the key facts: what the questions after this room ask, said here first (teach before you test, owner 2026-12-08:
  // course-teach.mjs keyFactsByExhibit). A walked version stays as it walked.
  const facts = ctx.callouts ? [] : ctx.keyFacts?.get(x.id) || []
  if (facts.length) {
    body.push(words(id('facts-k'), LX, y, LW, 30, 'Key facts', L.kicker(18, p.accent2)))
    y += 44
    // a note per fact (no bar or bullet notes: a course slate stays inside its note budget), set as the story is
    facts.forEach((fact, i) => {
      const h = textHeight(fact, L.body(26), LW)
      body.push(words(id(`fact${i + 1}`), LX, y, LW, h, fact, L.body(26)))
      y += h + 22
    })
    y += 28
  }
  const leftBottom = y
  // ---- the right column: the art, the videos, the sources
  let ry = 60
  const spot = x.hero?.scene && art(x.hero.scene, sceneTokens(p))
  if (spot) { body.push(artNote(id('art'), RX + (RW - 380) / 2, ry, 380, 380, spot)); ry += 420 }
  // camera journeys: the lead artifact (specimenLead) is a specimen the camera pushes into, not a tray card
  // (a moment with a code card pushes into the code instead: its papers stay on the tray)
  let specimenBox = null
  if (lead) {
    const sp = specimenCard(`${x.id}__specimen`, lead, RX, ry, RW, p, T, { quote: cardQuote, why: cardWhy, whyLabel: label.why })
    body.push(...sp.nodes)
    specimenBox = sp.box
    if (sp.quoteBox) quoteBox = sp.quoteBox
    ry += sp.box.height + 40
  }
  for (const v of room.videos) {
    const vid = (part) => noteId(v.id, part)
    const parsed = parseMediaUrl(v.media.url)
    const vh = Math.round(RW * 9 / 16)
    const media = { ...parsed, title: text(v.media.title).slice(0, 200), author: text(v.media.publisher).slice(0, 120), ...courseVideoExtras(parsed, v.media) }
    body.push(videoNote(vid('video'), RX, ry, RW, vh, media))
    c.media.push({ note: vid('video'), provider: parsed.provider, id: parsed.id })
    const cap = [v.title, v.media.publisher].filter(Boolean).join(' · ')
    const ch = textHeight(cap, { family: T.mono, size: 16 }, RW)
    body.push(words(vid('caption'), RX, ry + vh + 10, RW, ch, cap, { family: T.mono, size: 16, color: p.muted }))
    c.stops.set(v.id, { box: unionBox([{ x: RX, y: ry, width: RW, height: vh + 10 + ch }]) })
    mark(c, ctx, `video:${v.id}`, 'video', c.stops.get(v.id).box, { era: era.id, of: x.id })
    ry += vh + 10 + ch + 40
  }
  const cards = x.artifacts.filter((a) => a !== lead)
  for (const a of room.readers) if (a.artifact.url !== lead?.url && !cards.some((item) => item.url === a.artifact.url)) cards.push(a.artifact)
  room.cardBox = new Map()
  if (cards.length) {
    const cw = (RW - 48 - 16) / 2
    const chh = Math.max(...cards.map((a) => cardHeight(a, cw, T)))
    const rows = Math.ceil(cards.length / 2)
    const trayH = 56 + rows * chh + (rows - 1) * 16 + 24
    body.push(panel(id('sources'), RX, ry, RW, trayH, { fill: p.bg, edge: p.accent2, edgeWidth: 1.5, edgeOpacity: 0.5 }))
    body.push(words(id('sources-k'), RX + 24, ry + 16, RW - 48, 26, 'The sources · zoom in', L.kicker(14)))
    room.cardBox = new Map(cards.map((a, i) => [a.url, sourceCard(c, `${x.id}__src${i + 1}`, a, RX + 24 + (i % 2) * (cw + 16), ry + 56 + Math.floor(i / 2) * (chh + 16), cw, chh, p, T)]))
    ry += trayH + 40
  }
  // a code card across the room under both columns: the file's own lines, the lesson's lit (with camera journeys the
  // moment's specimen, the place the camera pushes into)
  let bottom = Math.max(leftBottom, ry)
  if (x.code) {
    const cc = codeCard(`${x.id}__code`, x.code, LX, bottom + 10, ROOM_W - 2 * LX, p, T)
    body.push(...cc.nodes)
    if (ctx.camera) specimenBox = cc.box
    bottom = cc.box.y + cc.box.height + 40
  }
  const height = bottom + 40
  // drawn bottom to top: the room, its story and trays, then the source cards on their tray
  c.nodes = [panel(id('room'), 0, 0, ROOM_W, height, { fill: p.bg2, gradient: gradient(p.bg2, p.bg, 135), edge: p.accent, edgeWidth: 2, edgeOpacity: 0.35 }), ...body, ...c.nodes]
  const roomBox = { x: 0, y: 0, width: ROOM_W, height }
  c.stops.set(x.id, { box: roomBox })
  if (lead) room.cardBox.set(lead.url, specimenBox)
  mark(c, ctx, `moment:${x.id}`, 'moment', roomBox, { era: era.id, of: x.id })
  mark(c, ctx, `specimen:${x.id}`, 'specimen', specimenBox, { era: era.id, of: x.id })
  mark(c, ctx, `quote:${x.id}`, 'quote', quoteBox, { era: era.id, of: x.id })
  mark(c, ctx, `beforeAfter:${x.id}`, 'beforeAfter', pairBox, { era: era.id, of: x.id })
  for (const r of room.readers) {
    const b = room.cardBox?.get(r.artifact.url)
    if (b) c.stops.set(r.id, { box: b, deep: true, explore: { box: roomBox } })
    if (b) mark(c, ctx, `artifact:${r.id}`, 'artifact', b, { era: era.id, of: x.id })
  }
  // the stations that test this moment, under it
  let sy = height + 90
  let width = ROOM_W
  for (const s of room.stations) {
    const st = moveCell(stationCell(s, era, ctx, ROOM_W), 0, sy)
    for (const r of st.regions) if (r.kind === 'station') r.of = x.id
    absorb(c, st)
    ;(c.answers ||= []).push(st.answers)
    sy += st.height + 90
    width = Math.max(width, st.width)
  }
  c.width = width; c.height = sy - 90
  return c
}

/** An exercise card: what the team does together, in a session of its own (the course's slates never change). */
function exerciseCell(step, era, ctx) {
  const c = cell()
  const p = era.palette, T = ctx.T, L = looks(p, T)
  const ex = ctx.exercises.get(step.pathStepId)?.exercise || {}
  const id = (part) => noteId(step.id, part)
  const W = ROOM_W, inner = W - 160
  const big = !ctx.callouts // (a walked version keeps its sizes)
  let y = 70
  const body = []
  body.push(words(id('kicker'), 80, y, inner, 30, 'With your team', L.kicker(big ? 26 : 22))); y += 50
  const title = text(ex.title) || step.title
  const th = textHeight(title, L.display(64), inner - 460)
  body.push(words(id('title'), 80, y, inner - 460, th, title, L.display(64))); y += th + 24
  if (text(ex.prompt)) {
    const h = textHeight(ex.prompt, L.body(big ? 32 : 28, p.muted), inner - 460)
    body.push(words(id('prompt'), 80, y, inner - 460, h, ex.prompt, L.body(big ? 32 : 28, p.muted))); y += h + 24
  }
  const how = ex.minPeople ? `For ${ex.minPeople} or more people, in a session of its own` : 'Run it together, in a session of its own'
  body.push(words(id('how'), 80, y, inner - 460, big ? 70 : 30, how, { family: T.mono, size: big ? 28 : 18, color: p.accent })); y += 60
  const scene = art('team-meeting', sceneTokens(p))
  if (scene) body.push(artNote(id('art'), W - 80 - 420, 70, 420, 300, scene, p.bg))
  const height = Math.max(y, 450) + 30
  c.nodes.push(panel(id('card'), 0, 0, W, height, { fill: p.bg2, gradient: gradient(p.bg2, p.bg, 160), edge: p.accent2, edgeWidth: 2, edgeOpacity: 0.6 }), ...body)
  c.width = W; c.height = height
  c.stops.set(step.id, { box: { x: 0, y: 0, width: W, height } })
  if (big) {
    const w = PAGE.phone.width - 2 * PAGE.phone.pad
    const row = (part, words_, look) => { const h = (look.family === T.mono ? monoHeight : textHeight)(words_, look, w); return { nodes: [words(id(part), 0, 0, w, h, words_, look)], height: h } }
    c.phone.push(phoneReading(step.id, [
      ...(scene ? [{ nodes: [{ id: id('art'), x: (w - 336) / 2, y: 0, width: 336, height: 240 }], height: 240 }] : []),
      row('kicker', 'With your team', L.kicker(22)), row('title', title, L.display(44)),
      ...(text(ex.prompt) ? [row('prompt', ex.prompt, L.body(27, p.muted))] : []), row('how', how, { family: T.mono, size: 25 }),
    ], { plate: id('card') }))
  }
  return c
}

/** The finale: badge art (the celebration's effect target), the headline and the certificate-claim note. */
function finaleCell(step, era, ctx) {
  const c = cell()
  const p = era.palette, T = ctx.T, L = looks(p, T)
  const id = (part) => noteId(step.id, part)
  // "Was this worth your time?": a station of its own under the claim, its board answered as any board is (only at
  // the finale's stop), never gated (rating is the learner's choice). Built first: the card is as wide as it needs.
  const rating = stationCell({ id: `${step.id}-rating`, kind: 'rating', title: RATING_PROMPT, prompt: RATING_PROMPT }, era, ctx, 1300, RATING_STATION)
  const ratingBoard = rating.boards[0].id
  // answered at the finale's own stop: the board stands for that step
  rating.boards[0].stepId = step.id
  rating.stops.clear()
  delete rating.answers
  const trophy = art('trophy', sceneTokens(p))
  // the trophy stands beside the words (over them on a walked version), so the card, its claim and the rating under it
  // are framed together from close enough to read
  const beside = Boolean(trophy) && !ctx.callouts
  const W = beside ? Math.max(1640, rating.width) : Math.max(1500, rating.width + 200), inner = W - 200
  const body = []
  let y = beside ? 60 : 80
  const tx = beside ? 500 : 100, tw = beside ? W - tx - 80 : inner
  const align = beside ? 'left' : 'middle'
  if (trophy && !beside) { body.push(artNote(id('badge'), (W - 360) / 2, y, 360, 360, trophy)); y += 400 }
  body.push(words(id('kicker'), tx, y, tw, 36, 'Course complete', { ...L.kicker(26, p.accent), align })); y += beside ? 50 : 60
  const head = text(step.headline) || step.title
  const hh = textHeight(head, L.display(72), tw)
  body.push(words(id('headline'), tx, y, tw, hh, head, { ...L.display(72), align })); y += hh + (beside ? 14 : 24)
  if (text(step.body)) {
    const look = L.body(beside ? 35 : 30, p.muted)
    const bh = textHeight(step.body, look, tw)
    body.push(words(id('body'), tx, y, tw, bh, step.body, { ...look, align })); y += bh + (beside ? 28 : 40)
  }
  body.push(panel(id('claim'), beside ? tx : (W - 560) / 2, y, 560, beside ? 92 : 104, { fill: p.accent, text: 'Claim your badge', type: { family: T.mono, size: 26, color: p.bg, weight: 700, tracking: 0.12, upper: true } }))
  c.claims.push(id('claim'))
  y = beside ? Math.max(y + 92 + 60, 420) : y + 104 + 80
  const cardH = y
  if (beside) body.push(artNote(id('badge'), 100, (cardH - 320) / 2, 320, 320, trophy))
  // the rating's plate sits under the card, its own block (nothing on a slate is drawn over anything else)
  y += beside ? 36 : 60
  moveCell(rating, Math.round((W - rating.width) / 2), y)
  y += rating.height + (beside ? 12 : 30)
  // the learner's next course is drawn here by the player (same topic, a quick one), a link for them alone; empty and
  // clear on the slate itself
  body.push({
    id: id('next'), shape: 'roundedrectangle', text: '', x: 100, y, width: inner, height: 84,
    style: { opacity: 0, borderOpacity: 0, borderWidth: 0, fontFamily: T.display, fontSize: 34, foregroundColor: p.accent, textXAlign: 'middle', textYAlign: 'middle', locked: true },
  })
  y += 84
  c.nodes.push(panel(id('card'), 0, 0, W, cardH, { fill: p.bg2, gradient: gradient(p.bg2, p.bg, 45), edge: p.accent, edgeWidth: 3 }), ...body)
  absorb(c, rating)
  c.width = W; c.height = y
  // on a phone: the card, its claim and the rating stacked in one narrow column, the words a phone's size
  const PW = PHONE.width, pad = 24, iw = PW - 2 * pad
  const pn = {}
  let py = 24
  // (set close: the whole stack is one stop a phone frames by its height, so every unit it saves reads larger)
  if (trophy) { pn[id('badge')] = { x: (PW - 96) / 2, y: py, width: 96, height: 96 }; py += 100 }
  pn[id('kicker')] = { x: pad, y: py, width: iw, height: 32, size: 21 }; py += 38
  const phH = textHeight(head, L.display(36), iw)
  pn[id('headline')] = { x: pad, y: py, width: iw, height: phH, size: 36 }; py += phH + 10
  if (text(step.body)) {
    const pbH = textHeight(step.body, L.body(31, p.muted), iw)
    pn[id('body')] = { x: pad, y: py, width: iw, height: pbH, size: 31 }; py += pbH + 16
  }
  pn[id('claim')] = { x: (PW - 420) / 2, y: py, width: 420, height: 72, size: 24 }; py += 72 + 24
  pn[id('card')] = { x: 0, y: 0, width: PW, height: py }
  py += PHONE.gap
  const rs = rating.phoneStation
  const rx = Math.round((PW - rs.width) / 2)
  for (const [nid, g] of Object.entries(rs.notes)) pn[nid] = { ...g, x: g.x + rx, y: g.y + py }
  const ratingRel = { ...rs.board, origin: { x: rs.board.origin.x + rx, y: rs.board.origin.y + py } }
  py += rs.height + PHONE.gap
  pn[id('next')] = { x: pad, y: py, width: iw, height: 70, size: 26 }; py += 70
  c.phone = [{ boards: [{ id: ratingBoard, rel: ratingRel }], notes: pn, stops: { [step.id]: { x: 0, y: 0, width: Math.max(PW, rs.width), height: py } }, width: Math.max(PW, rs.width), height: py }]
  c.stops.set(step.id, { box: { x: 0, y: 0, width: W, height: y }, ...(beside && { fill: PAGE_FILL }), boards: [ratingBoard], ...(trophy && { effect: { node: id('badge'), kind: 'glow' } }) })
  if (ctx.camera) c.regions = c.regions.filter((r) => r.kind !== 'station')
  mark(c, ctx, 'finale', 'finale', { x: 0, y: 0, width: W, height: y }, { era: era.id })
  return c
}

/** A video or a paper with no room to sit in: a card of its own. */
function looseCell(step, era, ctx) {
  const c = cell()
  const p = era.palette, T = ctx.T
  const id = (part) => noteId(step.id, part)
  if (step.kind === 'video') {
    const parsed = parseMediaUrl(step.media.url)
    const media = { ...parsed, title: text(step.media.title).slice(0, 200), author: text(step.media.publisher).slice(0, 120), ...courseVideoExtras(parsed, step.media) }
    c.nodes.push(panel(id('card'), 0, 0, 1040, 680, { fill: p.bg2, edge: p.accent, edgeWidth: 2, edgeOpacity: 0.4 }))
    c.nodes.push(videoNote(id('video'), 40, 40, 960, 540, media))
    c.media.push({ note: id('video'), provider: parsed.provider, id: parsed.id })
    c.nodes.push(words(id('caption'), 40, 600, 960, 40, [step.title, step.media.publisher].filter(Boolean).join(' · '), { family: T.mono, size: 18, color: p.muted }))
    c.width = 1040; c.height = 680
  } else {
    const h = cardHeight(step.artifact, 512, T)
    c.nodes.push(panel(id('tray'), 0, 0, 560, h + 70, { fill: p.bg, edge: p.accent2, edgeWidth: 1.5, edgeOpacity: 0.5 }))
    sourceCard(c, step.id, step.artifact, 24, 40, 512, h, p, T)
    c.width = 560; c.height = h + 70
  }
  c.stops.set(step.id, { box: { x: 0, y: 0, width: c.width, height: c.height }, ...(step.kind === 'artifact' && { deep: true }) })
  mark(c, ctx, `${step.kind === 'video' ? 'video' : 'artifact'}:${step.id}`, step.kind === 'video' ? 'video' : 'artifact', { x: 0, y: 0, width: c.width, height: c.height }, { era: era.id })
  return c
}

// ---- a section: one run of an era's steps, framed ------------------------------------------------------------------

/**
 * Where an era's backdrop may be cut so each tile wholly holds what sits on it: a strip for the chapter column and one
 * per grid column, split at the gutters (the middle of each gap), each strip cut across between its rows.
 */
function frameStrips({ lead, grid, width, height, top = FRAME_TOP }) {
  const strips = []
  let x0 = 0
  // the margins above and below what an era holds are tiles of their own, so a tall cell never shares its tile's height
  // with them (a tile is at most TILE tall, and a cell is never cut across)
  const edges = [top - 40, height - FRAME_PAD + 40]
  if (lead) {
    const x1 = grid ? FRAME_PAD + lead.width + CELL_GAP.x / 2 : width
    strips.push({ x0, x1, cuts: [...edges, top + lead.height + CELL_GAP.y / 2] })
    x0 = x1
  }
  if (grid) {
    grid.colX.forEach((cx, c) => {
      const x1 = c === grid.colX.length - 1 ? width : cx + grid.colW[c] + CELL_GAP.x / 2
      strips.push({ x0, x1, cuts: [...edges, ...grid.rowY.slice(0, -1).map((ry, r) => ry + grid.rowH[r] + CELL_GAP.y / 2)] })
      x0 = x1
    })
  }
  return strips.length ? strips : [{ x0: 0, x1: width, cuts: edges }]
}
/** The era's label sits inside the first strip, so no tile is crossed by it. */
const labelWidth = (leadWidth, grid) => Math.max(600, (leadWidth || grid?.colW?.[0] || 1200) - 40)


/** The widest the banner's own tile is (a tile is at most TILE across): the banner's words sit wholly on it. */
const BANNER_TILE = 4760

/**
 * An era's banner: its span and its title in type large enough to read when the era is framed whole (its frame stop
 * shows every room at once). It sits on a row of backdrop tiles of its own across the era's top, so it is never cut by
 * the tiles below, which follow the era's columns. → { nodes, height } (the banner row's height, from the era's top).
 */
function eraBanner(id, era, ctx, width) {
  const p = era.palette, L = looks(p, ctx.T)
  const room = Math.min(width, BANNER_TILE) - FRAME_PAD - 80
  const nodes = []
  let y = LABEL_Y
  if (era.span && era.span !== era.title) {
    nodes.push(words(noteId(id, 'banner-span'), FRAME_PAD, y, room, 170, era.span, { ...L.kicker(130, p.accent), tracking: 0.14 }))
    y += 210
  }
  let size = 320
  while (size > 220 && textHeight(era.title, L.display(size, p.ink, 600), room) > size * LINE * 1.2) size -= 10
  const th = textHeight(era.title, L.display(size, p.ink, 600), room)
  nodes.push(words(noteId(id, 'banner-title'), FRAME_PAD, y, room, th, era.title, L.display(size, p.ink, 600)))
  return { nodes, height: y + th + 160 }
}
/**
 * An era's frame on a phone: its span and its name, then its moments one under another, each with its year (the rail's
 * pins and titles, which no phone walks along). The whole era drew its words at a pixel or two there.
 */
function bannerPhone(id, era, head, rail, L) {
  const w = PAGE.phone.width - 2 * PAGE.phone.pad
  const line = (note, look) => { const height = textHeight(note.text, look, w); return { nodes: [words(note.id, 0, 0, w, height, note.text, look)], height } }
  const blocks = head.nodes.map((n) => line(n, n.id.endsWith('banner-span') ? L.kicker(24) : L.display(era.title.length > 30 ? 48 : 58)))
  const name = L.body(27), pill = 148, most = w - pill - 16
  for (const pin of rail.filter((n) => n.id.endsWith('__rail-pin'))) {
    const title = rail.find((n) => n.id === pin.id.replace(/pin$/, 'title'))
    const th = textHeight(title.text, name, most - 14), height = Math.max(64, th)
    // (a rail's title is set in the middle of its note: a note as narrow as its words starts them all at one edge)
    const least = 40 + Math.max(...title.text.split(/\s+/).map((word) => word.length)) * name.size * 0.72
    let tw = most
    while (tw - 20 > least && textHeight(title.text, name, tw - 34) === th) tw -= 20
    blocks.push({ nodes: [{ id: pin.id, x: 0, y: (height - 64) / 2, width: pill, height: 64, text: pin.text, style: { fontSize: 28 } }, words(title.id, pill + 16, (height - th) / 2, tw, th, title.text, name)], height })
  }
  return phoneReading(`${id}~frame`, blocks, { gap: 22 })
}
/** The narrowest backdrop strip stripsAvoiding leaves on its own after a cut (narrower ones join the tile before). */
const STRIP_MIN = 20
/**
 * Strips across [0, width] for a row of backdrop tiles (each at most a tile wide), cut only outside `zones` ([x0, x1]
 * each: what sits on the row), and at each of `forced` (where a stretch changes color). → [{ x0, x1, cuts: [] }]
 */
function stripsAvoiding(width, zones = [], forced = [], max = TILE_MAX) {
  const z = zones.map(([a, b]) => [Math.max(0, a), Math.min(width, b)]).filter(([a, b]) => b > a)
  const inside = (x) => z.filter(([a, b]) => x > a && x < b)
  const out = []
  const stops = [0, ...forced.filter((f) => f > 0 && f < width && !inside(f).length).sort((a, b) => a - b), width]
  for (let k = 0; k < stops.length - 1; k++) {
    let at = stops[k]
    const end = stops[k + 1]
    while (end - at > max) {
      let cut = at + max
      for (let hits = inside(cut); hits.length; hits = inside(cut)) cut = Math.min(...hits.map(([a]) => a))
      if (cut <= at + 100) cut = at + max // a zone wider than a tile (never drawn so): cut through it
      out.push({ x0: Math.round(at), x1: Math.round(cut), cuts: [] })
      at = cut
    }
    // a sliver left after the last cut joins the tile before it (a note under 20 wide is refused by the engine, and a
    // tile this much over the max still fits its 5000 limit): the cut only ever moves later, past what it avoided
    const prev = out.at(-1)
    if (end > at && end - at < STRIP_MIN && prev && prev.x1 === Math.round(at)) prev.x1 = Math.round(end)
    else if (end > at) out.push({ x0: Math.round(at), x1: Math.round(end), cuts: [] })
  }
  return out
}

/** The height of an era's rail band (camera journeys, L1): a pin per moment, its year and title, in date order. */
const RAIL_H = 600
const dateKey = (when) => String(when || '').padEnd(10, '0')

/**
 * An era's rail (camera journeys, L1): the era read as a timeline before any room is zoomed into. A pin per moment in
 * date order, evenly spaced across the era from `x0` to `x1`: its year large in the era's accent, a dot on the rail
 * line, its title under it. The pins are what a walk pans along. → regions are put on `c`.
 */
function railCell(c, exhibits, era, ctx, x0, x1, top, head) {
  const p = era.palette, L = looks(p, ctx.T)
  const list = [...exhibits].sort((a, b) => dateKey(a.when).localeCompare(dateKey(b.when)))
  const n = list.length
  const pitch = (x1 - x0) / n
  const dots = []
  list.forEach((x, i) => {
    const cx = Math.round(x0 + pitch * (i + 0.5))
    const id = (part) => noteId(x.id, part)
    const w = Math.round(Math.min(pitch - 80, 1500))
    // the pin: its year on a pill in the era's accent (the rail runs through it), its title under it
    const year = markYear(x.when) || `${i + 1}`
    const pill = panel(id('rail-pin'), cx - 240, top, 480, 190, { fill: p.accent, edge: p.bg, edgeWidth: 10, text: year, type: { family: ctx.T.display, size: 110, color: p.bg, weight: 700 } })
    c.nodes.push(pill)
    dots.push(pill.id)
    const title = text(x.title)
    const th = Math.min(textHeight(title, L.body(54, p.ink), w), Math.ceil(54 * LINE * 2))
    c.nodes.push(words(id('rail-title'), cx - w / 2, top + 240, w, th, title, { ...L.body(54, p.ink), align: 'middle' }))
    mark(c, ctx, `pin:${x.id}`, 'pin', { x: cx - w / 2, y: top, width: w, height: 240 + th }, { era: era.id, of: x.id })
  })
  for (let i = 1; i < dots.length; i++) c.lines.push({ from: dots[i - 1], to: dots[i], style: { lineColor: p.accent2, lineWidth: 14, lineType: 'straight', showChildArrow: false } })
  mark(c, ctx, `rail:${head}`, 'rail', { x: x0 - 60, y: top - 40, width: x1 - x0 + 120, height: RAIL_H }, { era: era.id })
}

function layoutSection(section, ctx, { banner = false } = {}) {
  const era = section.era, p = era.palette, T = ctx.T
  const steps = section.steps
  const lead = steps[0].kind === 'chapter' ? steps[0] : null
  // A room per exhibit. Several exhibits may share one reading (a public course's section reads as one path step):
  // a video, paper or station that names that reading sits in the room the script last reached for it (the first
  // such room when it comes before any), so two exhibits of one reading are two rooms, never one room drawn twice.
  const rooms = new Map()
  const byPath = new Map()
  for (const s of steps) {
    if (s.kind !== 'exhibit') continue
    const room = { exhibit: s, videos: [], readers: [], stations: [] }
    rooms.set(s.id, room)
    if (!byPath.has(s.pathStepId)) byPath.set(s.pathStepId, room)
  }
  const reached = new Map()
  const pathRoom = (pathStepId) => (pathStepId ? reached.get(pathStepId) || byPath.get(pathStepId) || null : null)
  const roomFor = (s) => pathRoom(factRoom(s.factId)) || pathRoom(s.pathStepId)
  const order = [] // cells, in the order the script first reaches them
  for (const s of steps) {
    if (s === lead) continue
    if (s.kind === 'exhibit') {
      const room = rooms.get(s.id)
      reached.set(s.pathStepId, room)
      order.push({ room })
    } else if (s.kind === 'video' || s.kind === 'artifact') {
      const room = pathRoom(s.pathStepId)
      if (room) room[s.kind === 'video' ? 'videos' : 'readers'].push(s)
      else order.push({ loose: s })
    } else if (STATION_KINDS[s.kind]) {
      const room = s.kind === 'eraCheck' ? null : roomFor(s)
      if (room) room.stations.push(s)
      else order.push({ station: s })
    } else if (s.kind === 'chapter') order.push({ chapter: s })
    else if (s.kind === 'exercise') order.push({ exercise: s })
    else if (s.kind === 'finale') order.push({ finale: s })
  }
  const answers = []
  const cells = order.map((o) => {
    const c = o.room ? roomCell(o.room, era, ctx) : o.station ? (isCheckGroup(o.station, ctx.checks) ? groupCell(o.station, era, ctx) : stationCell(o.station, era, ctx, ctx.callouts === true ? CALLOUT_MIN.station : STATION_MIN))
      : o.loose ? looseCell(o.loose, era, ctx) : o.chapter ? chapterCell(o.chapter, era, ctx, { width: ROOM_W, scale: 0.6 })
        : o.exercise ? exerciseCell(o.exercise, era, ctx) : finaleCell(o.finale, era, ctx)
    if (c.answers) answers.push(...[].concat(c.answers))
    return c
  })
  const out = cell()
  let x = FRAME_PAD
  // an era the tour frames whole (every era after the first) carries its banner across its top, above what it holds
  const across = FRAME_PAD * 2 + (lead ? 1500 + CELL_GAP.x : 0) + (cells.length ? placeGrid(cells, { x: 0, y: 0, cols: gridColumns(cells.length), gapX: CELL_GAP.x, gapY: CELL_GAP.y }).width : 0)
  const head = banner ? eraBanner(steps[0].id, era, ctx, across) : null
  // camera journeys: an era of two or more moments reads as a timeline first (its rail, above what it holds)
  const railed = ctx.camera ? steps.filter((s) => s.kind === 'exhibit') : []
  const railTop = head ? head.height + FRAME_TOP - LABEL_Y : FRAME_TOP
  const top = railTop + (railed.length >= 2 ? RAIL_H : 0)
  let leadH = 0, leadW = 0
  if (lead) {
    const ch = moveCell(chapterCell(lead, era, ctx), x, top)
    absorb(out, ch)
    leadW = ch.width; leadH = ch.height
    x += ch.width + CELL_GAP.x
  }
  let grid = null
  if (cells.length) {
    grid = placeGrid(cells, { x, y: top, cols: gridColumns(cells.length), gapX: CELL_GAP.x, gapY: CELL_GAP.y })
    cells.forEach((c, i) => absorb(out, moveCell(c, grid.places[i].x, grid.places[i].y)))
  }
  const width = (grid ? x + grid.width : x - CELL_GAP.x) + FRAME_PAD
  const height = top + Math.max(leadH, grid?.height || 0) + FRAME_PAD
  if (railed.length >= 2) railCell(out, railed, era, ctx, FRAME_PAD, width - FRAME_PAD, railTop, steps[0].id)
  if (head && !ctx.callouts) out.phone.push(bannerPhone(steps[0].id, era, head, out.nodes.filter((n) => /__rail-(?:pin|title)$/.test(n.id)), looks(p, T)))
  const frameId = noteId(steps[0].id, 'frame')
  const label = era.span && era.span !== era.title ? `${era.span} · ${era.title}` : era.title
  // a section a chapter opens is labelled by it; any other carries the era's name across its top
  const strips = frameStrips({ lead: lead && { width: leadW, height: leadH }, grid, width, height, top })
  if (railed.length >= 2) {
    // camera journeys: three rows of tiles, each cut where nothing on it is crossed: the banner (or the label) row,
    // the rail's row (cut between its pins), then the era's tiles under them along its gutters
    const y1 = railTop - 40, y2 = top - 40
    const below = backdrop(frameId, 0, y2, width, height - y2, p.bg, p.bg2, strips.map((st) => ({ ...st, cuts: st.cuts.map((c) => c - y2).filter((c) => c > 0) })))
    const pins = out.regions.filter((r) => r.kind === 'pin').map((r) => [r.box.x - 20, r.box.x + r.box.width + 20])
    const railRow = backdrop('rail', 0, y1, width, y2 - y1 + 4, p.bg, p.bg2, stripsAvoiding(width, pins))
    const lab = !head && !lead ? FRAME_PAD + labelWidth(0, grid) + 40 : 0
    const cut = head ? Math.min(width, BANNER_TILE) : lab
    const topRow = backdrop('top', 0, 0, width, y1 + 4, p.bg, p.bg2, cut && cut < width ? [{ x0: 0, x1: cut, cuts: [] }, { x0: cut, x1: width, cuts: [] }] : [{ x0: 0, x1: width, cuts: [] }])
    const rows = [...railRow, ...topRow].map((t, i) => ({ ...t, id: `${frameId}-${below.length + i + 1}` }))
    out.nodes.unshift(...below, ...rows, ...(head ? head.nodes : lead ? [] : [words(noteId(steps[0].id, 'frame-label'), FRAME_PAD, LABEL_Y, labelWidth(0, grid), 90, label, { family: T.mono, size: 64, color: p.accent, tracking: 0.16, upper: true })]))
  } else if (head) {
    // the banner's row of tiles (its own x cuts: the first tile holds the banner), then the era's tiles under it
    const below = backdrop(frameId, 0, head.height, width, height - head.height, p.bg, p.bg2,
      strips.map((st) => ({ ...st, cuts: st.cuts.map((c) => c - head.height).filter((c) => c > 0) })))
    const cut = Math.min(width, BANNER_TILE)
    const row = backdrop('banner', 0, 0, width, head.height + 4, p.bg, p.bg2, [{ x0: 0, x1: cut, cuts: [] }, ...(cut < width ? [{ x0: cut, x1: width, cuts: [] }] : [])])
      .map((t, i) => ({ ...t, id: `${frameId}-${below.length + i + 1}` }))
    out.nodes.unshift(...below, ...row, ...head.nodes)
  } else {
    out.nodes.unshift(
      ...backdrop(frameId, 0, 0, width, height, p.bg, p.bg2, strips),
      ...(lead ? [] : [words(noteId(steps[0].id, 'frame-label'), FRAME_PAD, LABEL_Y, labelWidth(0, grid), 90, label, { family: T.mono, size: 64, color: p.accent, tracking: 0.16, upper: true })]),
    )
  }
  out.width = width; out.height = height
  out.answers = answers
  out.frame = { era: era.id, box: { x: 0, y: 0, width, height }, note: frameId }
  // camera journeys: a phone frames the era's overview closer, its title and its first two moments (the whole era drew
  // its words at a pixel or two there); learnMode.mjs stopBox
  if (ctx.camera) {
    const title = head
      ? { x: FRAME_PAD, y: LABEL_Y, width: Math.min(width, BANNER_TILE) - FRAME_PAD - 80, height: Math.max(1, head.height - LABEL_Y - 160) }
      : lead ? out.stops.get(lead.id)?.box : { x: FRAME_PAD, y: LABEL_Y, width: labelWidth(0, grid), height: 90 }
    const byX = (kind) => out.regions.filter((r) => r.kind === kind).sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x)
    const pins = byX('pin').sort((a, b) => a.box.x - b.box.x)
    const firstTwo = (pins.length ? pins : byX('moment')).slice(0, 2).map((r) => r.box)
    const narrow = firstTwo.length ? unionBox([title, ...firstTwo]) : null
    if (narrow && (narrow.width < width || narrow.height < height)) out.frame.narrow = narrow
  }
  mark(out, ctx, `section:${steps[0].id}`, 'section', out.frame.box, { era: era.id })
  return out
}

/** The door to an era's own slate, on the overview (split courses): the note the tour drills into. */
function doorsSection(doors, era, ctx) {
  const p = era.palette, T = ctx.T
  const out = cell()
  const cells = doors.map(({ era: e, chapter }) => {
    const c = cell()
    const q = e.palette, W = 1600, H = 1000
    const id = (part) => noteId(e.id, part)
    c.nodes.push(panel(id('door'), 0, 0, W, H, { fill: q.bg, gradient: gradient(q.bg, q.bg2, 30), edge: q.accent, edgeWidth: 4 }))
    const scene = chapter?.hero?.scene && art(chapter.hero.scene, sceneTokens(q))
    if (scene) c.nodes.push(artNote(id('door-art'), 80, 80, W - 160, 520, scene, q.bg2))
    c.nodes.push(words(id('door-span'), 80, 640, W - 160, 50, e.span || '', { family: T.mono, size: 36, color: q.accent, tracking: 0.14, upper: true }))
    c.nodes.push(words(id('door-title'), 80, 710, W - 160, 200, e.title, { family: T.display, size: 96, color: q.ink, weight: 600 }))
    c.width = W; c.height = H
    c.stops.set(`${e.id}~door`, { box: { x: 0, y: 0, width: W, height: H }, door: { era: e.id, note: id('door') } })
    return c
  })
  const grid = placeGrid(cells, { x: FRAME_PAD, y: FRAME_TOP, cols: gridColumns(cells.length), gapX: CELL_GAP.x, gapY: CELL_GAP.y })
  cells.forEach((c, i) => absorb(out, moveCell(c, grid.places[i].x, grid.places[i].y)))
  const width = grid.width + 2 * FRAME_PAD, height = FRAME_TOP + grid.height + FRAME_PAD
  out.nodes.unshift(
    ...backdrop('eras__frame', 0, 0, width, height, p.bg, p.bg2, frameStrips({ grid, width, height })),
    words('eras__frame-label', FRAME_PAD, LABEL_Y, labelWidth(0, grid), 90, 'The eras · zoom in', { family: T.mono, size: 64, color: p.accent, tracking: 0.16, upper: true }),
  )
  out.width = width; out.height = height
  out.frame = { era: 'eras', box: { x: 0, y: 0, width, height }, note: 'eras__frame' }
  out.answers = []
  return out
}

// ---- the cover and the map: the two stops the course opens on ----------------------------------------------------

/**
 * What the cover's art strip and the map show: each era that holds moments (its span, title, chapter scene, palette and
 * how many moments it has), or, for a course of one such era, each of its moments. `to` is filled in once the tour is
 * made: the first stop of that era (its frame or door), or the moment's own stop.
 */
function mapEntries(runs) {
  const eras = []
  for (const run of runs) {
    const moments = run.steps.filter((s) => s.kind === 'exhibit')
    if (!moments.length) continue
    let e = eras.find((x) => x.era.id === run.era.id)
    if (!e) { e = { era: run.era, chapter: null, moments: [], checks: 0 }; eras.push(e) }
    e.chapter ||= run.steps.find((s) => s.kind === 'chapter') || null
    e.moments.push(...moments)
    e.checks += run.steps.filter((s) => s.kind === 'eraCheck').length
  }
  if (eras.length >= 2) {
    return eras.map((e) => ({
      key: e.era.id, kind: 'era', era: e.era.id, palette: e.era.palette, kicker: e.era.span || '', title: e.era.title,
      scene: e.chapter?.hero?.scene || e.moments.find((m) => m.hero?.scene)?.hero?.scene || null,
      foot: `${e.moments.length} ${e.moments.length === 1 ? 'moment' : 'moments'}${e.checks ? ` · ${e.checks === 1 ? 'a check' : `${e.checks} checks`}` : ''}`,
    }))
  }
  const one = eras[0]
  if (!one) return []
  return one.moments.slice(0, 6).map((m, i) => ({
    key: m.id, kind: 'moment', era: one.era.id, palette: one.era.palette, kicker: `${i + 1} of ${Math.min(6, one.moments.length)}`, title: text(m.title) || m.id,
    scene: m.hero?.scene || one.chapter?.hero?.scene || null, foot: text(m.when) || '', step: m.id,
  }))
}

/** A section of the course's own (the cover, the map): its cells on the era's backdrop, framed as an era is. */
function ownSection(id, era, ctx, draw) {
  const p = era.palette, out = cell()
  const inner = draw(out, p, looks(p, ctx.T))
  // wide enough for a wide screen framing it whole (a tall map is framed by its height): the ground never runs out
  const padX = Math.max(FRAME_PAD, Math.ceil(((FRAME_TOP + inner.height + FRAME_PAD) * 2 - inner.width) / 2))
  shift(out.nodes, padX, FRAME_TOP)
  for (const stop of out.stops.values()) stop.box = { ...stop.box, x: stop.box.x + padX, y: stop.box.y + FRAME_TOP }
  const width = inner.width + 2 * padX, height = FRAME_TOP + inner.height + FRAME_PAD
  // tiled as an era is: the margins are tiles of their own, so what the section holds sits wholly on one tile
  const edges = [FRAME_TOP - 40, height - FRAME_PAD + 40]
  const strips = [{ x0: 0, x1: padX - 40, cuts: edges }, { x0: padX - 40, x1: padX + inner.width + 40, cuts: edges }, { x0: padX + inner.width + 40, x1: width, cuts: edges }]
  out.nodes.unshift(...backdrop(`${id}__frame`, 0, 0, width, height, p.bg, p.bg2, strips))
  out.width = width; out.height = height
  out.frame = { era: id, box: { x: 0, y: 0, width, height }, note: `${id}__frame` }
  out.answers = []
  shiftRegions(out.regions, padX, FRAME_TOP)
  mark(out, ctx, id, id, { x: 0, y: 0, width, height })
  return out
}

/** The cover on a phone: the kicker and the title, then the same panels two to a row, each over its name. */
function coverPhone(tiles, { kicker, title }, L) {
  const w = PAGE.phone.width - 2 * PAGE.phone.pad
  const line = (id, words_, look) => { const height = textHeight(words_, look, w); return { nodes: [words(id, 0, 0, w, height, words_, look)], height } }
  const across = tiles.length === 1 ? 1 : 2, gap = 24, tw = (w - gap * (across - 1)) / across, th = Math.round(tw * 0.5)
  const name = L.display(23), label = L.kicker(18)
  const blocks = [line('cover__kicker', kicker, L.kicker(22)), line('cover__title', title, L.display(title.length > 30 ? 46 : 58))]
  for (let i = 0; i < tiles.length; i += across) {
    const nodes = []
    let height = 0
    tiles.slice(i, i + across).forEach((t, k) => {
      const x = k * (tw + gap)
      nodes.push({ id: noteId(t.key, 'cover-art'), x, y: 0, width: tw, height: th })
      let y = th + 10
      if (t.kicker) { const h = textHeight(t.kicker, label, tw); nodes.push(words(noteId(t.key, 'cover-label'), x, y, tw, h, t.kicker, label)); y += h + 2 }
      if (t.title) { const h = textHeight(t.title, name, tw); nodes.push(words(noteId(t.key, 'cover-name'), x, y, tw, h, t.title, name)); y += h }
      height = Math.max(height, y)
    })
    blocks.push({ nodes, height })
  }
  return phoneReading('~overview', blocks, { gap: 20 })
}

/** The cover: the course's kicker, its title in large type and a strip of art, one panel per era (or moment). */
function coverSection(script, era, runs, entries, ctx) {
  return ownSection('cover', era, ctx, (out, p, L) => {
    const W = 3000
    const opening = runs[0]?.steps.find((s) => s.kind === 'chapter') || null
    const kicker = text(opening?.kicker) || 'A Slatebox course'
    let y = 0
    out.nodes.push(words('cover__kicker', 0, y, W, 70, kicker, L.kicker(56, p.accent)))
    y += 110
    const title = text(script.title) || opening?.title || 'Course'
    // the title as large as it goes on one line (250 down to 170), else on two lines at 190
    let size = 250
    while (size > 170 && textHeight(title, L.display(size, p.ink, 600), W) > size * LINE * 1.2) size -= 10
    if (textHeight(title, L.display(size, p.ink, 600), W) > size * LINE * 1.2) size = 190
    const tLook = L.display(size, p.ink, 600)
    const th = textHeight(title, tLook, W)
    out.nodes.push(words('cover__title', 0, y, W, th, title, tLook))
    y += th + 90
    const tiles = entries.length ? entries : [{ key: 'opening', palette: p, kicker: '', title: '', scene: opening?.hero?.scene || null }]
    const gap = 60, n = tiles.length
    const tw = (W - gap * (n - 1)) / n, tH = Math.round(Math.min(560, tw * (n > 3 ? 0.62 : 0.5)))
    tiles.forEach((t, i) => {
      const q = t.palette || p, x = i * (tw + gap)
      const scene = t.scene && art(t.scene, sceneTokens(q))
      if (scene) out.nodes.push(artNote(noteId(t.key, 'cover-art'), x, y, tw, tH, scene, q.bg2))
      else out.nodes.push(panel(noteId(t.key, 'cover-art'), x, y, tw, tH, { fill: q.bg2, gradient: gradient(q.bg2, q.bg, 135) }))
      // under each panel: its span in the era's accent, then its title in the era's ink
      if (t.kicker) out.nodes.push(words(noteId(t.key, 'cover-label'), x, y + tH + 28, tw, 46, t.kicker, { ...L.kicker(n > 3 ? 30 : 36, q.accent), tracking: 0.12 }))
      if (t.title) out.nodes.push(words(noteId(t.key, 'cover-name'), x, y + tH + 84, tw, 64, t.title, L.display(n > 3 ? 40 : 50, q.ink, 600)))
    })
    y += tH + (tiles.some((t) => t.kicker || t.title) ? 170 : 0)
    out.stops.set('~overview', { box: { x: 0, y: 0, width: W, height: y } })
    if (!ctx.callouts) out.phone.push(coverPhone(tiles, { kicker, title }, L))
    return { width: W, height: y }
  })
}

/** The map on a phone: its eras one under the other, each a row of its scene and its name (the same notes, still doors). */
function mapPhone(entries, drawn, head, hint, L, ctx) {
  const m = PAGE.phone, w = m.width - 2 * m.pad, row = 128, tx = 190, tw = w - tx - 14
  const line = (id, words_, look) => { const height = textHeight(words_, look, w); return { nodes: [words(id, 0, 0, w, height, words_, look)], height } }
  const blocks = [line('map__kicker', 'The map', L.kicker(22)), line('map__title', head, L.display(38)), line('map__hint', hint, L.body(25))]
  entries.forEach((e, i) => {
    const id = (part) => noteId(e.key, 'map-' + part)
    const look = L.display(27)
    const kh = e.kicker ? 30 : 0, fh = e.foot ? 30 : 0
    const th = textHeight(e.title, look, tw)
    const height = Math.max(row, kh + th + fh + 28)
    const top = (height - kh - th - fh) / 2
    blocks.push({ nodes: [
      { id: id('card'), x: 0, y: 0, width: w, height },
      { id: id('art'), x: 12, y: (height - 80) / 2, width: 160, height: 80 },
      { id: id('kicker'), x: tx, y: top, width: tw, height: 28, text: 'k', style: { fontSize: 20 } },
      { id: id('title'), x: tx, y: top + kh, width: tw, height: th, text: 't', style: { fontSize: 27 } },
      { id: id('foot'), x: tx, y: top + kh + th + 2, width: tw, height: 28, text: 'f', style: { fontSize: 20 } },
    ].filter((n) => drawn[i].notes.includes(n.id)), height })
  })
  return phoneReading('~map', blocks, { gap: 16 })
}

/** The map: a card per entry (an era, or a moment), each a set of notes the learner presses to go there. */
function mapSection(era, entries, ctx) {
  const notes = []
  const cellOut = ownSection('map', era, ctx, (out, p, L) => {
    const T = ctx.T, n = entries.length
    const cols = n <= 3 ? n : n === 4 ? 2 : n <= 6 || ctx.callouts ? 3 : 4
    // the map's small words, read from as far as the whole map is (a walked version keeps its sizes)
    const big = !ctx.callouts
    const KS = big ? 60 : 44, FS = big ? 54 : 36, HS = big ? 72 : 48
    const CW = 1000, gap = 120
    const W = cols * CW + (cols - 1) * gap
    let y = 0
    out.nodes.push(words('map__kicker', 0, y, W, 66, 'The map', L.kicker(52, p.accent)))
    y += 96
    const moments = entries.every((e) => e.kind === 'moment')
    const head = moments ? 'What you will walk through' : 'Where this course goes'
    out.nodes.push(words('map__title', 0, y, W, 150, head, L.display(120, p.ink, 600)))
    y += 170
    const hint = 'Press an era you have reached to go straight back to it.'
    out.nodes.push(words('map__hint', 0, y, W, big ? HS + 20 : 64, moments ? 'Press a moment you have reached to go straight back to it.' : hint, L.body(HS, p.muted)))
    y += 120
    const artH = big ? 340 : 460
    const titleLook = (q) => L.display(n > 3 && !big ? 80 : 92, q.ink, 600)
    const titleH = Math.max(...entries.map((e) => textHeight(e.title, titleLook(e.palette || p), CW - 80)))
    const footH = entries.some((e) => e.foot) ? 24 + FS + 14 : 0
    const CH = 40 + artH + 36 + (KS + 12) + 16 + titleH + footH + 40
    entries.forEach((e, i) => {
      const q = e.palette || p
      const x = (i % cols) * (CW + gap), cy = y + Math.floor(i / cols) * (CH + gap)
      const id = (part) => noteId(e.key, 'map-' + part)
      const own = []
      const put = (note) => { out.nodes.push(note); own.push(note.id) }
      put(panel(id('card'), x, cy, CW, CH, { fill: q.bg, gradient: gradient(q.bg, q.bg2, 30), edge: q.accent, edgeWidth: 4 }))
      const scene = e.scene && art(e.scene, sceneTokens(q))
      if (scene) put(artNote(id('art'), x + 40, cy + 40, CW - 80, artH, scene, q.bg2))
      let ty = cy + 40 + artH + 36
      if (e.kicker) put(words(id('kicker'), x + 40, ty, CW - 80, KS + 12, e.kicker, L.kicker(KS, q.accent)))
      ty += KS + 12 + 16
      put(words(id('title'), x + 40, ty, CW - 80, titleH, e.title, titleLook(q)))
      ty += titleH + 24
      if (e.foot) put(words(id('foot'), x + 40, ty, CW - 80, FS + 14, e.foot, { family: T.mono, size: FS, color: q.muted, tracking: 0.06 }))
      notes.push({ key: e.key, notes: own })
    })
    const rows = Math.ceil(n / cols)
    y += rows * CH + (rows - 1) * gap
    out.stops.set('~map', { box: { x: 0, y: 0, width: W, height: y }, ...(big && { fill: PAGE_FILL }) })
    if (big) out.phone.push(mapPhone(entries, notes, head, out.nodes.find((q) => q.id === 'map__hint').text, L, ctx))
    return { width: W, height: y }
  })
  cellOut.mapNotes = notes
  return cellOut
}

// ---- the course ----------------------------------------------------------------------------------------------------

/** The runs of consecutive steps in one era, in script order. */
export function sections(script) {
  const eraOf = new Map((script.eras || []).map((e) => [e.id, e]))
  const runs = []
  for (const step of script.steps || []) {
    const last = runs[runs.length - 1]
    if (last && last.era.id === step.era) last.steps.push(step)
    else runs.push({ era: eraOf.get(step.era) || { id: step.era, title: step.era, span: '', palette: ERA_PALETTES.opening }, steps: [step] })
  }
  return runs
}

/** Lay sections side by side into one slate. → the slate and its sections' stops, in order. */
function assemble(key, title, up, laid, background, ctx) {
  const slate = { key, title, up, background, palette: laid[0]?.era?.palette, type: ctx.T, nodes: [], lines: [], boards: [], frames: [], media: [], claims: [], ...(ctx.camera && { regions: [] }) }
  let x = 0
  const ordered = []
  for (const part of laid) {
    const c = part.cell
    moveCell(c, x, 0)
    c.frame.box = { ...c.frame.box, x: c.frame.box.x + x }
    if (c.frame.narrow) c.frame.narrow = { ...c.frame.narrow, x: c.frame.narrow.x + x }
    slate.nodes.push(...c.nodes); slate.lines.push(...c.lines); slate.boards.push(...c.boards); slate.media.push(...c.media); slate.claims.push(...c.claims)
    if (ctx.camera) slate.regions.push(...c.regions)
    slate.frames.push(c.frame)
    ordered.push({ part, stops: c.stops })
    x += c.width + SECTION_GAP
  }
  // holders first (backdrop tiles, rooms, plates, trays, cards), so every slate line paints over them (paintOrder)
  slate.nodes = paintOrder(slate.nodes)
  slate.lines = slate.lines.map((line, i) => ({ id: `${key}-line-${i + 1}`.slice(0, 64), ...line }))
  return { slate, ordered }
}

// ---- the course map (camera journeys, L0): plaques, the spine, a mark per moment, threads ---------------------------

/** Where the course map sits, above every frame (slate units; the frames start at y 0). */
const BAND = Object.freeze({ plaqueTop: -5100, plaqueH: 2500, rowTop: -2440, markTop: -1900, markH: 480, laneTop: -1000, lane: 190, lanes: 5, bottom: -40 })
const TILE_MAX = 4800
// a moment's mark on the spine: as wide as its label, never wider than the engine draws a note (5000). A long label (an
// undated lesson road's era span, TEST 2026-12-06: 41 characters made a 6301-wide pill and publish was refused) is set
// smaller, then cut at a word with an ellipsis; a label that fits is drawn exactly as before.
export const MARK_MAX = 5000
const markWidth = (label, size) => label.length * size * 0.62 + 200
export function markLabel(given) {
  let label = String(given || '')
  let size = label.length > 6 ? 240 : 340
  while (markWidth(label, size) > MARK_MAX && size > 160) size -= 20
  if (markWidth(label, size) > MARK_MAX) {
    const room = Math.floor((MARK_MAX - 200) / (size * 0.62)) - 1
    const cut = label.slice(0, room + 1)
    const space = cut.lastIndexOf(' ')
    label = `${(space > room / 2 ? cut.slice(0, space) : cut.slice(0, room)).replace(/[\s,;:.-]+$/, '')}…`
  }
  return { label, size }
}

/**
 * The course read from far out (camera journeys, L0), drawn above the frames of a one-slate course: a plaque per era of
 * moments (its span and title), a mark per moment (its year on a pill in its era's accent, in date order across its
 * era), one spine through every mark (slate lines: a time axis from the course's start to its end), and a thread for
 * every buildsOn: from the earlier moment's mark down to its label on a lane under the spine and on to the later
 * moment. Each part stands on tiles of the slate's own ground, cut where nothing on them is crossed. A slate holds at
 * most 1000 notes (the engine's applier): the map is drawn in as few as it reads with. Regions: spine, plaque:<era>,
 * era:<era>, mark:<exhibit>, thread:<to>><from>.
 */
function courseBand(slate, laid, script, ctx) {
  const T = ctx.T
  const root = laid[0]?.era?.palette || ERA_PALETTES.opening
  const frames = laid.map((part) => ({ part, box: part.cell.frame.box }))
  if (!frames.length) return
  const X0 = frames[0].box.x, X1 = frames[frames.length - 1].box.x + frames[frames.length - 1].box.width
  const notes = [], tiles = [], lines = [], regions = []
  const clusters = [] // per frame of moments: its stretch under the spine, the zones on it
  const marks = new Map()
  const plaqued = new Set()
  const order = [] // every mark, left to right
  const ground = (id, x, y, w, h, strips) => tiles.push(...backdrop(id, x, y, w, h, root.bg, root.bg, strips).map((t, i) => ({ ...t, id: i ? `${id}-${i + 1}` : id })))
  for (const { part, box } of frames) {
    const exhibits = part.run ? part.run.steps.filter((st) => st.kind === 'exhibit') : []
    if (!exhibits.length) continue
    const era = part.era, p = era.palette, L = looks(p, T)
    if (!plaqued.has(era.id)) {
      plaqued.add(era.id)
      const pw = Math.min(TILE_MAX - 200, box.width)
      const inner = pw - 440
      const id = (part_) => noteId(era.id, part_)
      notes.push(panel(id('plaque'), box.x, BAND.plaqueTop, pw, BAND.plaqueH, { fill: p.bg, gradient: gradient(p.bg2, p.bg, 160), edge: p.accent, edgeWidth: 24, edgeOpacity: 0.9 }))
      let y = BAND.plaqueTop + 200
      if (era.span && era.span !== era.title) {
        notes.push(words(id('plaque-span'), box.x + 220, y, inner, 380, era.span, { ...L.kicker(280, p.accent), tracking: 0.1 }))
        y += 440
      }
      // the engine's largest type (500): read from the era's way in (out over the spine), a block of color from further out
      let size = 500
      while (size > 340 && textHeight(era.title, L.display(size, p.ink, 600), inner) > size * LINE * 2.05) size -= 20
      const th = textHeight(era.title, L.display(size, p.ink, 600), inner)
      notes.push(words(id('plaque-title'), box.x + 220, y, inner, th, era.title, L.display(size, p.ink, 600)))
      ground(`${slugKey(era.id)}-plaque__frame`, box.x - 40, BAND.plaqueTop - 40, pw + 80, BAND.plaqueH + 80, [{ x0: 0, x1: pw + 80, cuts: [] }])
      regions.push(region(`plaque:${era.id}`, 'plaque', { x: box.x, y: BAND.plaqueTop, width: pw, height: BAND.plaqueH }, { era: era.id }))
      regions.push(region(`era:${era.id}`, 'era', box, { era: era.id }))
    }
    const list = [...exhibits].sort((a, b) => dateKey(a.when).localeCompare(dateKey(b.when)))
    const x0 = box.x + 900, x1 = box.x + box.width - 900
    const pitch = (x1 - x0) / list.length
    const cluster = { era, x0: box.x + 200, x1: box.x + box.width - 200, zones: [] }
    clusters.push(cluster)
    list.forEach((x, k) => {
      const cx = Math.round(x0 + pitch * (k + 0.5))
      // a dated moment shows its year; a course without dates (a lesson road) shows the era's own label
      const { label, size } = markLabel(list.length === 1 && text(era.span) && text(era.span) !== text(era.title) ? text(era.span) : markYear(x.when) || `${k + 1}`)
      const mw = Math.round(Math.min(pitch - 80, Math.max(900, markWidth(label, size))))
      const pill = panel(noteId(x.id, 'mark'), cx - mw / 2, BAND.markTop, mw, BAND.markH, { fill: p.accent, edge: root.bg, edgeWidth: 30, text: label, type: { family: T.display, size, color: p.bg, weight: 700 } })
      notes.push(pill)
      cluster.zones.push([cx - mw / 2 - 20, cx + mw / 2 + 20])
      const markBox = { x: cx - mw / 2, y: BAND.markTop, width: mw, height: BAND.markH }
      const m = { id: pill.id, cx, box: markBox, palette: p, cluster }
      marks.set(x.id, m)
      order.push(m)
      regions.push(region(`mark:${x.id}`, 'mark', markBox, { era: era.id, of: x.id }))
    })
  }
  if (!order.length) return
  order.sort((a, b) => a.cx - b.cx)
  // the spine: slate lines from the course's start through every mark to its end (anchored on two small end notes)
  const endNote = (id, x) => {
    notes.push({ id, shape: 'ellipse', x: x - 90, y: BAND.markTop + BAND.markH / 2 - 90, width: 180, height: 180, style: { opacity: 1, backgroundColor: root.muted, borderColor: root.bg, borderWidth: 0, borderOpacity: 0, locked: true } })
    ground(`${id}__frame`, x - 140, BAND.markTop + BAND.markH / 2 - 140, 280, 280, [{ x0: 0, x1: 280, cuts: [] }])
    return id
  }
  const startId = endNote('course-spine-start', X0 + 400)
  const endId = endNote('course-spine-end', X1 - 400)
  const spineLook = (color) => ({ lineColor: color, lineWidth: 100, lineType: 'straight', showChildArrow: false })
  lines.push({ from: startId, to: order[0].id, style: spineLook(root.muted) })
  for (let i = 1; i < order.length; i++) lines.push({ from: order[i - 1].id, to: order[i].id, style: spineLook(order[i].palette.accent) })
  lines.push({ from: order[order.length - 1].id, to: endId, style: spineLook(root.muted) })
  // threads: an exhibit's buildsOn, each label on the lowest lane its stretch does not share with another
  const threads = []
  for (const step of script.steps || []) {
    if (step.kind !== 'exhibit') continue
    for (const b of buildsOnList(step)) if (marks.has(step.id) && marks.has(b.id)) threads.push({ to: step.id, from: b.id, label: b.label || 'Builds on' })
  }
  threads.sort((a, b) => Math.abs(marks.get(a.to).cx - marks.get(a.from).cx) - Math.abs(marks.get(b.to).cx - marks.get(b.from).cx))
  const lanes = Array.from({ length: BAND.lanes }, () => [])
  for (const t of threads) {
    const from = marks.get(t.from), to = marks.get(t.to)
    const c = to.cluster
    // the label sits on its lane just short of the later moment, on that moment's era's ground
    const lw = 1500
    const toward = to.cx >= from.cx ? -1 : 1
    let lx = toward < 0 ? to.cx - 260 - lw : to.cx + 260
    lx = Math.max(c.x0 + 40, Math.min(c.x1 - 40 - lw, lx))
    const span = [Math.min(lx, from.cx) - 200, Math.max(lx + lw, to.cx) + 200]
    const lane = lanes.findIndex((spans) => spans.every(([a, b]) => span[1] <= a || span[0] >= b))
    if (lane < 0) continue // more threads cross here than there are lanes: the rest stay on the rails
    lanes[lane].push(span)
    const y = BAND.laneTop + lane * BAND.lane
    const labelNote = panel(noteId(t.to, `thread-${t.from}`), lx, y, lw, 150, { fill: root.bg, edge: to.palette.accent2, edgeWidth: 12, text: t.label, type: { family: T.mono, size: 76, color: to.palette.accent2, tracking: 0.06, upper: true } })
    notes.push(labelNote)
    c.zones.push([lx - 20, lx + lw + 20])
    const look = { lineColor: to.palette.accent2, lineWidth: 40, lineType: 'straight' }
    lines.push({ from: from.id, to: labelNote.id, style: { ...look, showChildArrow: false } }, { from: labelNote.id, to: to.id, style: { ...look, showChildArrow: true } })
    regions.push(region(`thread:${t.to}>${t.from}`, 'thread', unionOf([from.box, to.box, { x: lx, y, width: lw, height: 150 }]), { of: t.to }))
  }
  // each era's stretch of the spine stands on its own row of tiles, cut between its marks and labels
  for (const c of clusters) {
    const w = c.x1 - c.x0
    ground(`${slugKey(c.era.id)}-marks__frame`, c.x0, BAND.rowTop, w, BAND.bottom - BAND.rowTop, stripsAvoiding(w, c.zones.map(([a, b]) => [a - c.x0, b - c.x0])))
  }
  const spine = unionOf([...order.map((m) => m.box), { x: X0 + 310, y: BAND.markTop, width: X1 - X0 - 620, height: BAND.markH }])
  regions.push(region('spine', 'spine', spine))
  const base = slate.lines.length
  slate.nodes = paintOrder([...tiles, ...slate.nodes, ...notes])
  slate.lines.push(...lines.map((line, i) => ({ id: `${slate.key}-line-${base + i + 1}`.slice(0, 64), ...line })))
  slate.regions.push(...regions)
}

/** One tour step (a version 5 deck step with the learn-mode fields). */
/** An era's frame as a stop: its box, and its closer framing on a phone when it has one. */
const frameStop = (frame) => (frame.narrow ? { box: frame.box, narrow: frame.narrow } : {})

function tourStep({ id, slate, era, kind, title, box, via = 'pan', stop = {}, pathStepId, stationFill = STATION_FILL }) {
  return {
    id, slate, era: era.id, kind, title: String(title || ''), kicker: era.span && era.span !== era.title ? `${era.span} · ${era.title}` : era.title,
    // a station is framed closer (its plate is its own margin): its board's words read larger at the stop
    box: boxOf(stop.box || box), lit: 'all', camera: { fill: stop.fill ? stop.fill : stop.deep ? 0.8 : stop.gate || stop.boards ? stationFill : 0.86 }, via,
    ...(stop.pages && { pages: stop.pages.map(boxOf) }),
    ...(stop.narrow && { narrow: boxOf(stop.narrow) }),
    ...(stop.deep && { deep: true }), ...(stop.explore && { explore: stop.explore }), ...(stop.gate && { gate: stop.gate }), ...(stop.effect && { effect: stop.effect }),
    ...(stop.boards && { boards: [...stop.boards] }),
    ...(pathStepId && { pathStepId }),
  }
}

function build(script, ctx, split) {
  const runs = sections(script)
  const momentEras = new Set(runs.filter((r) => r.steps.some((s) => s.kind === 'exhibit')).map((r) => r.era.id))
  const rootKey = slugKey(script.courseId || 'course')
  const rootEra = runs[0]?.era || { id: 'course', title: '', span: '', palette: ERA_PALETTES.opening }
  const plan = new Map() // slate key -> [{ kind: 'section'|'doors', run?, cell }]
  const add = (key, part) => { if (!plan.has(key)) plan.set(key, []); plan.get(key).push(part) }
  const slateOfRun = (run) => (split && momentEras.has(run.era.id) ? slugKey(run.era.id) : rootKey)
  // the course opens on its cover, then its map (a split course's map is its doors: the eras to drill into)
  const entries = mapEntries(runs)
  add(rootKey, { kind: 'cover', cell: coverSection(script, rootEra, runs, entries, ctx) })
  let doorsAt = null
  const doors = []
  if (split) {
    doorsAt = { kind: 'doors' }
    add(rootKey, doorsAt)
  } else if (entries.length) add(rootKey, { kind: 'map', cell: mapSection(rootEra, entries, ctx) })
  for (const run of runs) {
    const key = slateOfRun(run)
    if (key !== rootKey && !doors.some((d) => d.era.id === run.era.id)) {
      doors.push({ era: run.era, chapter: run.steps.find((s) => s.kind === 'chapter') })
    }
    // every era after the first is framed whole on the tour (its frame stop, or the drill into its own slate): a banner
    add(key, { kind: 'section', run, cell: layoutSection(run, ctx, { banner: run !== runs[0] || key !== rootKey }) })
  }
  if (doorsAt && doors.length) doorsAt.cell = doorsSection(doors, rootEra, ctx)
  else if (doorsAt) plan.set(rootKey, plan.get(rootKey).filter((part) => part !== doorsAt))
  for (const [, parts] of plan) for (const part of parts) part.era = part.run?.era || rootEra
  const slates = []
  const stopsBySlate = new Map()
  for (const [key, parts] of plan) {
    const era = parts.find((p) => p.run)?.era || rootEra
    const isRoot = key === rootKey
    const title = isRoot ? (script.title || script.eras?.find((e) => e.id === 'opening')?.title || script.courseId || 'Course') : `${era.span ? era.span + ': ' : ''}${era.title}`
    const { slate, ordered } = assemble(key, String(title), isRoot ? null : rootKey, parts, era.palette.bg, ctx)
    // camera journeys: a one-slate course carries its map above its frames; every slate names its whole as 'course'
    if (ctx.camera && isRoot && !split) courseBand(slate, parts, script, ctx)
    if (ctx.camera) slate.regions.push(region('course', 'course', unionBox(slate.nodes)))
    slates.push(slate)
    stopsBySlate.set(key, ordered)
  }
  // ---- the tour: script order; an overview first; each later era opens on its frame; doors drill between slates
  const steps = []
  // a walked version's stations are framed as they walked (0.86); every other course's closer (STATION_FILL)
  const stationFill = ctx.callouts ? 0.86 : STATION_FILL
  const stopOf = new Map()
  for (const [key, ordered] of stopsBySlate) for (const { part, stops } of ordered) for (const [id, stop] of stops) stopOf.set(id, { ...stop, slate: key, part })
  const root = slates.find((s) => s.key === rootKey)
  const own = (kind) => stopsBySlate.get(rootKey)?.find((o) => o.part.kind === kind)?.part || null
  const cover = own('cover')
  if (root) steps.push(tourStep({ id: '~overview', slate: rootKey, era: rootEra, kind: 'overview', title: script.title || rootEra.title, box: cover ? cover.cell.stops.get('~overview').box : unionBox(root.frames.map((f) => f.box)) }))
  const mapPart = own('map') || own('doors')
  const mapStep = mapPart && root ? tourStep({ id: '~map', slate: rootKey, era: rootEra, kind: 'map', title: 'The map', box: mapPart.cell.stops.get('~map')?.box || mapPart.cell.frame.box }) : null
  if (mapStep) steps.push(mapStep)
  let here = rootKey
  let first = true
  const exit = (id) => {
    const leaving = slates.find((s) => s.key === here)
    const d = stopOf.get(`${leaving.frames[0].era}~door`)
    const step = tourStep({ id, slate: rootKey, era: rootEra, kind: 'door', title: 'Back to the eras', box: d.box, via: 'drill' })
    steps.push({ ...step, drill: { from: here, to: rootKey, note: d.door.note, exit: true } })
    here = rootKey
  }
  for (const run of runs) {
    const key = slateOfRun(run)
    const head = run.steps[0].id
    const part = stopsBySlate.get(key).find((o) => o.part.run === run).part
    let framed = false
    if (key !== here) {
      if (here !== rootKey) exit(`${head}~back`)
      if (key !== rootKey) {
        const d = stopOf.get(`${run.era.id}~door`)
        steps.push(tourStep({ id: `${head}~door`, slate: rootKey, era: run.era, kind: 'door', title: run.era.title, box: d.box }))
        const step = tourStep({ id: `${head}~frame`, slate: key, era: run.era, kind: 'frame', title: run.era.title, box: part.cell.frame.box, stop: frameStop(part.cell.frame), via: 'drill' })
        steps.push({ ...step, drill: { from: rootKey, to: key, note: d.door.note } })
        here = key
        framed = true
      }
    }
    if (!framed && !first) steps.push(tourStep({ id: `${head}~frame`, slate: key, era: run.era, kind: 'frame', title: run.era.title, box: part.cell.frame.box, stop: frameStop(part.cell.frame) }))
    first = false
    for (const s of run.steps) {
      const stop = stopOf.get(s.id)
      if (stop) steps.push(tourStep({ id: s.id, slate: key, era: run.era, kind: s.kind, title: stop.title || s.title, stop, pathStepId: s.pathStepId, stationFill }))
      // a check group stops at each of its questions in turn
      for (const more of stop?.more || []) steps.push(tourStep({ id: more, slate: key, era: run.era, kind: s.kind, title: stopOf.get(more).title || s.title, stop: stopOf.get(more), pathStepId: s.pathStepId, stationFill }))
    }
  }
  if (here !== rootKey && root) exit('~end')
  // the map's entries go to the first stop of their era (its frame, or its door on a split course) or to their moment
  if (mapStep) {
    const firstOf = (eraId) => steps.find((s) => s.era === eraId && s.slate === rootKey && s.kind === 'door')?.id || steps.find((s) => s.era === eraId)?.id || null
    const list = mapPart.kind === 'doors'
      ? doors.map(({ era: e }) => ({ to: firstOf(e.id), notes: ['door', 'door-art', 'door-span', 'door-title'].map((part) => noteId(e.id, part)) }))
      : mapPart.cell.mapNotes.map((m) => {
        const entry = entries.find((e) => e.key === m.key)
        return { to: entry?.step || firstOf(entry?.era), notes: m.notes }
      })
    const map = list.filter((m) => m.to && m.notes.length)
    if (map.length) mapStep.map = map
  }
  // ---- the phone column of each slate (course-phone.mjs): every unit in the order the tour stops at it. A walked
  // version has none: production's slates stay byte for byte the ones that walked (a phone frames them as it did then)
  const order = new Map(steps.map((s, i) => [s.id, i]))
  for (const slate of ctx.callouts ? [] : slates) {
    const units = []
    for (const { part } of stopsBySlate.get(slate.key) || []) units.push(...(part.cell?.phone || []))
    const first = (u) => Math.min(...Object.keys(u.stops).map((id) => order.get(id) ?? Infinity))
    placePhoneColumn(slate, units.sort((a, b) => first(a) - first(b)))
  }
  // ---- the answers, server side
  const keys = {}, releases = {}
  for (const [key, ordered] of stopsBySlate) {
    for (const { part } of ordered) {
      for (const a of part.cell.answers || []) {
        if (a.keys) (keys[key] ||= {})[a.boardId] = a.keys
        if (a.release) releases[a.boardId] = a.release
      }
    }
  }
  return { slates, tour: { version: 5, decor: [], steps }, keys, releases }
}

/** What each slate weighs against the budget, and every limit it is over. */
export function courseStats(slates, tour, budget = COURSE_BUDGET) {
  const per = slates.map((s) => {
    const boardNotes = s.boards.reduce((sum, b) => sum + (b.notes || 0), 0)
    const row = {
      key: s.key, notes: s.nodes.length, boardNotes, drawn: s.nodes.length + boardNotes, boards: s.boards.length,
      steps: tour.steps.filter((t) => t.slate === s.key).length,
      artBytes: s.nodes.reduce((sum, n) => sum + (n.style?.artwork?.svg?.length || 0), 0),
      bytes: JSON.stringify(s).length,
    }
    return row
  })
  const over = []
  for (const row of per) for (const [limit, max] of Object.entries(budget)) if (row[limit] > max) over.push({ slate: row.key, limit, value: row[limit], max })
  return { slates: per, over }
}

/**
 * The course script as slates, a tour and its answers. `path` is the course's path steps (a library entry's steps):
 * the era checks' questions and the exercises come from it. `split`: 'auto' (one slate unless the budget is passed),
 * 'era' (always one slate per era) or 'never'. The script must be the whole one (with its answers): the keys come out
 * of it. `callouts`: a walked library version only (library-courses WALKED_LIBRARY_VERSIONS), drawn as it walked (a
 * callout pill and arrow on each station, at its old sizes). Throws when the script breaks its own schema.
 */
export function compileCourse(script, { path = [], budget = COURSE_BUDGET, split = 'auto', callouts = false } = {}) {
  const checked = validateScript(script)
  if (!checked.ok) throw Object.assign(new Error(`compileCourse: the script has problems: ${checked.problems.map((p) => p.message).join(' ')}`), { problems: checked.problems })
  const ctx = {
    camera: script.camera === 2,
    T: { ...DEFAULT_TYPE, ...(script.type || {}) },
    checks: new Map(path.filter((s) => s.kind === 'check').map((s) => [s.stepId, s])),
    exercises: new Map(path.filter((s) => s.kind === 'exercise').map((s) => [s.stepId, s])),
    keyFacts: keyFactsByExhibit(script, path),
    callouts: callouts === true,
  }
  let out = build(script, ctx, split === 'era')
  let stats = courseStats(out.slates, out.tour, budget)
  let splitDone = split === 'era'
  if (split === 'auto' && stats.over.length) {
    out = build(script, ctx, true)
    stats = courseStats(out.slates, out.tour, budget)
    splitDone = true
  }
  if (ctx.camera) {
    // camera journeys: every stop's beats; a move the script aims at a region this slate lacks is refused, said plainly
    const problems = planJourneys(script, out.tour, out.slates)
    if (problems.length) throw Object.assign(new Error(`compileCourse: the script has problems: ${problems.map((p) => p.message).join(' ')}`), { problems })
  }
  turnPages(out.tour)
  checkIds(out)
  // the quick run (course-quick.mjs): the script's own marks, else picked for it and taught first (course-quick-teach)
  const quick = markedQuick(script).length ? markedQuick(script) : wantsQuick(script) ? taughtQuick(out, { script, path }).ids : []
  if (quick.length) out.tour.quick = quick
  return { v: ctx.camera ? CAMERA_COMPILE_VERSION : COMPILE_VERSION, courseId: script.courseId || '', ...out, stats: { ...stats, split: splitDone ? 'era' : 'none' } }
}

/** Every note id unique on its slate, every stop id unique in the tour, every board id unique in the course. */
function checkIds({ slates, tour }) {
  const twice = (list, what) => {
    const seen = new Set()
    for (const id of list) { if (seen.has(id)) throw new Error(`compileCourse: two ${what} are called ${id}.`); seen.add(id) }
  }
  for (const s of slates) twice(s.nodes.map((n) => n.id), 'notes')
  twice(tour.steps.map((t) => t.id), 'stops')
  twice(slates.flatMap((s) => s.boards.map((b) => b.id)), 'boards')
  twice(slates.flatMap((s) => s.boards.map((b) => b.scope)), 'board scopes')
}

/** What a browser may hold: never the keys or the releases. */
export function forClient({ v, courseId, slates, tour, stats }) {
  return { v, courseId, slates, tour, stats }
}

/**
 * A compiled slate as the operations the engine's own applier draws (applyPlanToJSON, at most 50 to a plan): its notes,
 * then its lines, then the lock on every note (a locked note takes no new line, so the lock comes last).
 */
export function slateOperations(slate) {
  const ops = slate.nodes.map((n) => {
    const { locked: _locked, ...style } = n.style
    return {
      kind: 'add_nodes', count: 1, ids: [n.id], ...(n.shape && { shape: n.shape }), ...(n.text && { text: n.text }),
      x: n.x, y: n.y, width: n.width, height: n.height, ...(n.media && { media: n.media }), style,
    }
  })
  for (const line of slate.lines) ops.push({ kind: 'connect_nodes', from: { ids: [line.from] }, to: { ids: [line.to] }, style: line.style })
  const locked = slate.nodes.filter((n) => n.style.locked).map((n) => n.id)
  for (let i = 0; i < locked.length; i += 20) ops.push({ kind: 'update_nodes', target: { ids: locked.slice(i, i + 20) }, changes: { locked: true } })
  return ops
}
