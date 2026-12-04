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
//     holding a callout ("Your turn", "Predict") joined by a slate line to the prompt, and the board, which takes the
//     era's palette (appearance.palette: its columns, headers, counters, cards and chrome, every word at 4.5:1).
//   - the exercise card, and the finale: badge art, an effect target and the certificate-claim note.
//
// Too big for one engine instance (COURSE_BUDGET)? The course is split per era: an overview slate keeps the opening
// and closing and gets a door note per era; each era becomes its own slate (up: the overview) and the tour drills in
// and out through its door (via: 'drill').
//
// Returns { slates, tour, keys, releases, stats }:
//   slates   [{ key, title, up, background, palette, type, nodes, lines, boards, frames, media, claims }]
//            nodes: the engine's add_nodes in one object each (slateOperations); boards: [{ id (the componentId),
//            stepId, kind (catalog kind), role, scope, origin, model (an engine Workshop: never an answer), style,
//            footprint, callout, prompt, plate, reveal?, need }]
//   tour     a version 5 deck: { version: 5, decor: [], steps: [{ id (stable resume key: the script step id, or
//            '<stepId>~frame', '<eraId>~door', '~overview'), slate, era, kind, title, kicker, box, lit, camera, via,
//            drill?, deep?, explore?, gate?, effect?, pathStepId? }] }
//   keys     server only (keys.mjs): { [slateKey]: { [boardId]: { [keyRef]: QuizKeyEntry } } }
//   releases server only: what a learner is given once they answer: { [boardId]: { reveal?, explain?: { [qid]: text } } }
//   stats    { slates: [{ key, notes, boardNotes, drawn, boards, steps, artBytes, bytes }], split, over: [] }
// forClient(compiled) is what a browser may hold: the slates, the tour and the stats, never keys or releases.
import { parseMediaUrl } from 'slateboxjs/operations'
import { kitArtwork, kitPiece } from '../infographics/kit/index.mjs'
import { buildQuizBoard, keyRefFor } from './quiz.mjs'
import { DEFAULT_TYPE, ERA_PALETTES, questionChoices, sceneTokens, validateScript, ARTIFACT_WORDS } from './course-script.mjs'
import {
  BOARD_TITLE_ROOM, artNote, backdrop, boardFootprint, boardScope, boxOf, fingerprint, gradient, gridColumns, noteId, paintOrder, panel, placeGrid, shift,
  textHeight, unionBox, videoNote, words,
} from './course-layout.mjs'

export const COMPILE_VERSION = 1

/**
 * What one engine instance plays smoothly (one slate): notes drawn (the compiled notes plus every board's own), boards,
 * stops, artwork markup and the slate's stored size (a quarter of MongoDB's 16 MB document, as the library keeps a
 * course version). A slate past any of these splits the course per era.
 */
export const COURSE_BUDGET = Object.freeze({ drawn: 2400, boards: 40, steps: 140, artBytes: 600_000, bytes: 4_000_000 })

/** The smart component a script kind becomes (the engine catalog's kinds), and the words on its callout. */
export const STATION_KINDS = Object.freeze({
  poll: { kind: 'quick-poll', callout: 'Your turn', need: 'answered' },
  confidence: { kind: 'confidence-scale', callout: 'How sure?', need: 'answered' },
  predict: { kind: 'predict', callout: 'Predict', need: 'answered' },
  check: { kind: 'quiz', role: 'check', callout: 'Check', need: 'passed' },
  reflect: { kind: 'reflect', callout: 'Reflect', need: 'answered' },
  eraCheck: { kind: 'quiz', role: 'era-check', callout: 'Era check', need: 'passed' },
})

const SET = Object.freeze({ by: 'Slatebox course compiler', at: '2026-12-03T00:00:00.000Z', via: 'preset' })
const ROOM_W = 1800
const CELL_GAP = { x: 320, y: 280 }
const FRAME_PAD = 260
const FRAME_TOP = 420
const SECTION_GAP = 900
const text = (value) => (typeof value === 'string' ? value.trim() : '')
const indexIn = (choices, answer) => (typeof answer === 'number' ? answer : choices.findIndex((c) => text(c).toLowerCase() === text(answer).toLowerCase()))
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

/** The host style a station's board is attached with: the era's faces (its colors come from appearance.palette). */
export function boardStyle(p, T) {
  return { fontFamily: T.text, fontSize: 20, laneFontSize: 20, captionFontSize: 16, cornerRadius: 14 }
}

/**
 * A board on a course slate takes its era's palette (the engine's appearance.palette: columns, headers, counters, cards
 * and chrome worked out from ink, paper and accent, every word at 4.5:1): it sits on its station's plate, the era's
 * second background, so it reads as part of the era rather than a light widget dropped on a dark slate.
 */
export const boardPalette = (p) => ({ ink: p.ink, paper: p.bg2, accent: p.accent })
const themed = (model, p) => ({ ...model, appearance: { ...(model.appearance || {}), palette: boardPalette(p) } })

// ---- the boards (smart components), one per interactive step ------------------------------------------------------

const rule = (id, kind, fields) => ({ id, kind, on: true, severity: 'warn', set: { ...SET }, ...fields })
const choiceLanes = (tray, labels) => [{ id: 'tray', label: tray }, ...labels.map((label, i) => ({ id: 'c' + (i + 1), label }))]
function oneQuestion({ title, tray, labels, chips, prompt, mode, rules }) {
  const lanes = choiceLanes(tray, labels)
  return {
    version: 1, title, lanes,
    cards: chips.map((chip) => ({ ...chip, laneId: 'tray' })),
    quiz: { mode, tray: 'tray', questions: [{ qid: 'q1', prompt, lanes: lanes.slice(1).map((l) => l.id), cards: chips.map((c) => c.id) }] },
    behaviour: { version: 1, rev: 0, rules },
  }
}

/**
 * The board for an interactive step, its answers (server only) and what is released once it is answered.
 * → { model, keys: { [keyRef]: entry } | null, release: { reveal?, explain? } | null, reveal: boolean }
 */
export function stationBoard(step, { checks = new Map(), revealNote = null } = {}) {
  switch (step.kind) {
    case 'poll':
      return {
        model: oneQuestion({ title: 'Drag your vote into a column', tray: 'Your vote', labels: step.options.map(text), chips: [{ id: 'vote', label: 'My vote' }], prompt: step.prompt, mode: 'practice', rules: [rule('rule-1', 'tally', { show: 'after-answer' })] }),
        keys: null, release: null,
      }
    case 'confidence': {
      const scale = step.scale || 5
      const [low, high] = step.labels || ['Not at all', 'Very well']
      const labels = Array.from({ length: scale }, (_, i) => (i === 0 ? `1 · ${low}` : i === scale - 1 ? `${scale} · ${high}` : String(i + 1)))
      return {
        model: oneQuestion({ title: 'Drag your chip to how sure you are', tray: 'You', labels, chips: [{ id: 'me', label: 'Me' }], prompt: step.prompt, mode: 'practice', rules: [rule('rule-1', 'tally', { show: 'after-answer' })] }),
        keys: null, release: null,
      }
    }
    case 'predict': {
      const keyRef = keyRefFor('q1')
      const at = indexIn(step.choices, step.answer)
      const rules = [rule('rule-1', 'answer', { questions: [{ qid: 'q1', type: 'single', keyRef }] })]
      if (revealNote) rules.push(rule('rule-2', 'reveal', { after: 'answer', notes: [revealNote] }))
      return {
        model: oneQuestion({ title: 'Drag your guess into a column', tray: 'Your guess', labels: step.choices.map(text), chips: [{ id: 'guess', label: 'My guess' }], prompt: step.prompt, mode: 'practice', rules }),
        keys: at >= 0 ? { [keyRef]: { lane: 'c' + (at + 1) } } : null,
        release: text(step.reveal) ? { reveal: text(step.reveal) } : null,
      }
    }
    case 'check': {
      const q = step.question
      const keyRef = keyRefFor('q1')
      const labels = questionChoices(q).map(text)
      const multi = q.type === 'multi'
      const chips = multi ? labels.map((_, i) => ({ id: 'pick' + (i + 1), label: 'Pick' })) : [{ id: 'answer', label: 'My answer' }]
      let key = null
      if (q.type === 'truefalse' && typeof q.answer === 'boolean') key = { lane: q.answer ? 'c1' : 'c2' }
      else if (multi && Array.isArray(q.answer)) key = { lanes: [...new Set(q.answer.map((a) => indexIn(labels, a)))].filter((i) => i >= 0).sort((a, b) => a - b).map((i) => 'c' + (i + 1)) }
      else if (!multi && q.answer !== undefined && indexIn(labels, q.answer) >= 0) key = { lane: 'c' + (indexIn(labels, q.answer) + 1) }
      return {
        model: oneQuestion({
          title: multi ? 'Drag a pick into every right column' : 'Drag your answer into a column', tray: multi ? 'Your picks' : 'Your answer', labels, chips,
          prompt: q.prompt, mode: 'graded', rules: [rule('rule-1', 'answer', { questions: [{ qid: 'q1', type: q.type, keyRef }] })],
        }),
        keys: key ? { [keyRef]: key } : null,
        release: text(q.explain) ? { explain: { q1: text(q.explain) } } : null,
      }
    }
    case 'reflect':
      // the learner's own card, written where it sits; private: the host keeps the words for that learner alone
      return {
        model: {
          version: 1, title: 'Only you see what you write here', lanes: [{ id: 'mine', label: 'Your reflection' }],
          cards: [{ id: 'words', label: 'Write your answer here', laneId: 'mine' }],
          behaviour: { version: 1, rev: 0, rules: [rule('rule-1', 'write', { card: 'words', maxChars: step.maxChars || 600, private: true })] },
        },
        keys: null, release: null,
      }
    case 'eraCheck': {
      const check = checks.get(step.pathStepId)
      if (!check?.questions?.length) throw new Error(`compileCourse: ${step.id} plays check ${step.pathStepId}, which has no questions.`)
      const built = buildQuizBoard({ title: step.title, mode: 'graded', questions: check.questions.map(({ factId: _f, ...q }) => q), by: SET.by, at: SET.at })
      const { workshop, keys } = opaqueChips(built.workshop, built.keys)
      // the explanations are said once a question is graded: released by the server, never on the board
      const explain = {}
      for (const r of workshop.behaviour.rules) {
        if (r.kind !== 'answer') continue
        r.questions = r.questions.map(({ explain: words, ...q }) => { if (words) explain[q.qid] = words; return q })
      }
      return { model: workshop, keys, release: Object.keys(explain).length ? { explain } : null }
    }
    default:
      throw new Error(`compileCourse: ${step.kind} takes no board.`)
  }
}

/**
 * An order or match question's chips under ids that say nothing of the answer. buildQuizBoard numbers an order
 * question's chips first to last (q1-i1, q1-i2...) and only moves each one place on, and a match question's chips
 * keep the order of their pairs, so a course slate (which anyone it is shared with can read) would carry the key in its
 * chip ids and in its tray order. Here each such chip is named by its own words (a fingerprint, never its place), the
 * tray holds them in that name's order, and the keys follow the new ids. Pure: the same board gives the same ids.
 */
export function opaqueChips(workshop, keys) {
  const answer = (workshop.behaviour?.rules || []).find((r) => r.kind === 'answer')
  const cardOf = new Map((workshop.cards || []).map((c) => [c.id, c]))
  const rename = new Map()
  let cards = workshop.cards || []
  const stages = (workshop.quiz?.questions || []).map((stage) => {
    const q = answer?.questions?.find((item) => item.qid === stage.qid)
    if (!q || (q.type !== 'order' && q.type !== 'match')) return stage
    const used = new Set()
    const fresh = new Map()
    for (const id of stage.cards) {
      const base = `${stage.qid}-${fingerprint(`${q.type}:${String(cardOf.get(id)?.label || '').toLowerCase()}`)}`
      let next = base
      for (let n = 2; used.has(next); n++) next = `${base}x${n}`
      used.add(next)
      rename.set(id, next)
      fresh.set(next, { ...cardOf.get(id), id: next })
    }
    const sorted = [...fresh.keys()].sort()
    // the question's chips keep their places in the tray, filled in the new order
    const mine = new Set(stage.cards)
    let k = 0
    cards = cards.map((c) => (mine.has(c.id) ? fresh.get(sorted[k++]) : c))
    return { ...stage, cards: sorted }
  })
  if (!rename.size) return { workshop, keys }
  const out = {}
  for (const [ref, key] of Object.entries(keys)) {
    if (Array.isArray(key?.order)) out[ref] = { ...key, order: key.order.map((id) => rename.get(id) || id) }
    else if (key?.pairs) out[ref] = { ...key, pairs: Object.fromEntries(Object.entries(key.pairs).map(([id, lane]) => [rename.get(id) || id, lane])) }
    else out[ref] = key
  }
  return { workshop: { ...workshop, cards, quiz: { ...workshop.quiz, questions: stages } }, keys: out }
}

// ---- the parts of an era ------------------------------------------------------------------------------------------

/** A cell of an era's grid, drawn at its own (0, 0): notes, lines, boards and the stops it holds, moved together. */
function cell() {
  return { nodes: [], lines: [], boards: [], stops: new Map(), media: [], claims: [], width: 0, height: 0 }
}
function moveCell(c, dx, dy) {
  shift(c.nodes, dx, dy)
  for (const b of c.boards) { b.origin = { x: Math.round(b.origin.x + dx), y: Math.round(b.origin.y + dy) } }
  for (const stop of c.stops.values()) {
    stop.box = { ...stop.box, x: Math.round(stop.box.x + dx), y: Math.round(stop.box.y + dy) }
    if (stop.explore) stop.explore = { box: { ...stop.explore.box, x: Math.round(stop.explore.box.x + dx), y: Math.round(stop.explore.box.y + dy) } }
  }
  return c
}
function absorb(into, c) {
  into.nodes.push(...c.nodes); into.lines.push(...c.lines); into.boards.push(...c.boards); into.media.push(...c.media); into.claims.push(...c.claims)
  for (const [k, v] of c.stops) into.stops.set(k, v)
}
const art = (id, tokens) => (kitPiece(id) ? kitArtwork(id, tokens) : null)

/** The chapter: kicker, display title, body and the era's kit scene. `scale` < 1 for a chapter inside an era. */
function chapterCell(step, era, ctx, { width = 1500, scale = 1 } = {}) {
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
  const th = textHeight(title, L.display(s(150)), inner)
  c.nodes.push(words(id('title'), 0, y, inner, th, title, L.display(s(150))))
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
  return c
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
const CARD_HEAD = (T) => ({ family: T.display, size: 17, weight: 600 })
const CARD_BY = (T) => ({ family: T.text, size: 12 })
/** How tall a source card must be to hold its words at width w. */
const cardHeight = (a, w, T) => {
  const { head, by } = cardWords(a)
  return Math.max(150, 34 + textHeight(head, CARD_HEAD(T), w - 28) + 10 + textHeight(by, CARD_BY(T), w - 28) + 10)
}

/** A source card: its type and date, its headline and who made it; the card opens its page. */
function sourceCard(c, base, a, x, y, w, h, p, T) {
  const id = (part) => noteId(base, part)
  const { meta, head, by } = cardWords(a)
  c.nodes.push(panel(id('card'), x, y, w, h, { fill: p.ink, edge: p.accent2, edgeWidth: 1, edgeOpacity: 0.6, link: a.url }))
  c.nodes.push(words(id('meta'), x + 14, y + 10, w - 28, 22, meta, { family: T.mono, size: 12, color: p.bg2, tracking: 0.08, upper: true }))
  const headH = textHeight(head, CARD_HEAD(T), w - 28)
  c.nodes.push(words(id('title'), x + 14, y + 34, w - 28, headH, head, { ...CARD_HEAD(T), color: p.bg }))
  if (by) {
    const byH = textHeight(by, CARD_BY(T), w - 28)
    c.nodes.push(words(id('by'), x + 14, y + h - byH - 8, w - 28, byH, by, { ...CARD_BY(T), color: p.bg2 }))
  }
  return { x, y, width: w, height: h }
}

/** What an era check asks of the learner, in words (its board's own title already names the era). */
function eraCheckPrompt(check) {
  const n = check?.questions?.length || 0
  const mark = check?.passMark
  return `${n} ${n === 1 ? 'question' : 'questions'} on what you just walked through.${mark ? ` Get ${mark}% right to pass this era.` : ''}`
}

/** A station: its plate, the callout joined to the prompt by a line, the board and (predict) its reveal slot. */
function stationCell(step, era, ctx, minWidth) {
  const c = cell()
  const p = era.palette, T = ctx.T, L = looks(p, T)
  const spec = STATION_KINDS[step.kind]
  const id = (part) => noteId(step.id, part)
  const boardId = noteId(step.id, 'board')
  const revealNote = step.kind === 'predict' ? id('reveal') : null
  const built = stationBoard(step, { checks: ctx.checks, revealNote })
  built.model = themed(built.model, p)
  const style = boardStyle(p, T)
  const footprint = boardFootprint(built.model, style)
  const width = Math.max(minWidth, footprint.width + 120)
  const prompt = step.kind === 'eraCheck' ? eraCheckPrompt(ctx.checks.get(step.pathStepId)) : text(step.prompt || step.question?.prompt) || step.title
  const promptW = width - 400 - 56
  const promptLook = L.display(40, p.ink)
  const ph = textHeight(prompt, promptLook, promptW)
  const top = Math.max(56 + 84, 48 + ph) + 40
  const origin = { x: 60, y: top + BOARD_TITLE_ROOM }
  let bottom = origin.y + footprint.height
  if (revealNote) bottom += 30
  const revealBox = revealNote ? { x: 60, y: bottom, width: width - 120, height: 130 } : null
  if (revealBox) bottom += revealBox.height
  const height = bottom + 60
  c.nodes.push(panel(id('plate'), 0, 0, width, height, { fill: p.bg2, edge: p.accent, edgeWidth: 3, edgeOpacity: 0.7 }))
  c.nodes.push(panel(id('callout'), 56, 56, 300, 84, { fill: p.accent, text: spec.callout, type: { family: T.mono, size: 24, color: p.bg, weight: 700, tracking: 0.14, upper: true } }))
  c.nodes.push(words(id('prompt'), 400, 48, promptW, ph, prompt, promptLook))
  c.lines.push({ from: id('callout'), to: id('prompt'), style: { lineColor: p.accent, lineWidth: 4, lineType: 'straight', showChildArrow: true } })
  if (revealBox) {
    // an empty, clear slot: the server releases the reveal once this learner has answered, and it is drawn here for them
    // it waits as a dashed outline saying so; the words in it are only ever the hint, never the answer
    c.nodes.push({
      id: revealNote, shape: 'roundedrectangle', text: 'Make your guess: what really happened appears here.', ...revealBox,
      style: { opacity: 0, borderColor: p.muted, borderOpacity: 0.6, borderWidth: 2, borderStyle: 'dashed', fontFamily: T.text, fontSize: 26, fontStyle: 'italic', foregroundColor: p.muted, textXAlign: 'middle', textYAlign: 'middle', locked: true },
    })
  }
  c.boards.push({
    id: boardId, stepId: step.id, kind: spec.kind, ...(spec.role && { role: spec.role }), scope: boardScope(step.id), origin, model: built.model, style,
    footprint: { width: footprint.width, height: footprint.height }, notes: footprint.notes, callout: id('callout'), prompt: id('prompt'), plate: id('plate'),
    ...(revealNote && { reveal: { note: revealNote, look: { fill: p.bg, color: p.ink, edge: p.accent2, family: T.text, size: 26 } } }), need: spec.need,
    ...(step.interactionId && { interactionId: step.interactionId }), ...(step.kind === 'eraCheck' && { pathStepId: step.pathStepId }),
  })
  c.answers = { boardId, keys: built.keys, release: built.release }
  c.width = width; c.height = height
  c.stops.set(step.id, { box: { x: 0, y: 0, width, height }, gate: { component: boardId, need: spec.need, callout: id('callout') } })
  return c
}

/** A room: one moment, with its videos, its sources and the stations that test it underneath. */
function roomCell(room, era, ctx) {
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
  const colW = (LW - 40) / 2
  const pair = [['changed', 'What changed', x.whatChanged], ['why', 'Why it mattered', x.whyItMattered]]
  let pairH = 0
  pair.forEach(([part, kicker, story], i) => {
    const kx = LX + i * (colW + 40)
    body.push(words(id(part + '-k'), kx, y, colW, 30, kicker, L.kicker(18)))
    const h = textHeight(story, L.body(26), colW)
    body.push(words(id(part), kx, y + 40, colW, h, story, L.body(26)))
    pairH = Math.max(pairH, 40 + h)
  })
  y += pairH + 50
  if (x.quote) {
    const q = '“' + text(x.quote.text) + '”'
    const qh = textHeight(q, { ...L.display(32, p.ink, 400), italic: true }, LW - 40)
    const byH = textHeight('— ' + x.quote.by, L.kicker(18, p.muted), LW - 40)
    body.push(panel(id('quote-bar'), LX, y, 20, qh + byH + 16, { fill: p.accent, shape: 'rectangle' }))
    body.push(words(id('quote'), LX + 44, y, LW - 44, qh, q, { ...L.display(32, p.ink, 400), italic: true }))
    body.push(words(id('quote-by'), LX + 44, y + qh + 12, LW - 44, byH, '— ' + x.quote.by, { family: T.mono, size: 18, color: p.muted }))
    y += qh + byH + 60
  }
  if (x.beforeAfter) {
    const w = 440
    const h = Math.max(110, 40 + Math.max(...[x.beforeAfter.before, x.beforeAfter.after].map((t) => textHeight(t, L.body(24), w - 40))))
    body.push(words(id('before-k'), LX, y, w, 30, 'Before', L.kicker(18, p.muted)))
    body.push(words(id('after-k'), LX + LW - w, y, w, 30, 'After', L.kicker(18, p.accent)))
    y += 40
    body.push(panel(id('before'), LX, y, w, h, { fill: p.bg, edge: p.muted, edgeWidth: 2, text: x.beforeAfter.before, type: { family: T.text, size: 24, color: p.muted } }))
    body.push(panel(id('after'), LX + LW - w, y, w, h, { fill: p.accent, text: x.beforeAfter.after, type: { family: T.text, size: 24, color: p.bg, weight: 600 } }))
    c.lines.push({ from: id('before'), to: id('after'), style: { lineColor: p.accent, lineWidth: 4, lineType: 'straight', showChildArrow: true } })
    y += h + 40
  }
  const leftBottom = y
  // ---- the right column: the art, the videos, the sources
  let ry = 60
  const spot = x.hero?.scene && art(x.hero.scene, sceneTokens(p))
  if (spot) { body.push(artNote(id('art'), RX + (RW - 380) / 2, ry, 380, 380, spot)); ry += 420 }
  for (const v of room.videos) {
    const vid = (part) => noteId(v.id, part)
    const parsed = parseMediaUrl(v.media.url)
    const vh = Math.round(RW * 9 / 16)
    const media = { ...parsed, title: text(v.media.title).slice(0, 200), author: text(v.media.publisher).slice(0, 120) }
    body.push(videoNote(vid('video'), RX, ry, RW, vh, media))
    c.media.push({ note: vid('video'), provider: parsed.provider, id: parsed.id })
    const cap = [v.title, v.media.publisher].filter(Boolean).join(' · ')
    const ch = textHeight(cap, { family: T.mono, size: 16 }, RW)
    body.push(words(vid('caption'), RX, ry + vh + 10, RW, ch, cap, { family: T.mono, size: 16, color: p.muted }))
    c.stops.set(v.id, { box: unionBox([{ x: RX, y: ry, width: RW, height: vh + 10 + ch }]) })
    ry += vh + 10 + ch + 40
  }
  const cards = [...x.artifacts]
  for (const a of room.readers) if (!cards.some((item) => item.url === a.artifact.url)) cards.push(a.artifact)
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
  const height = Math.max(leftBottom, ry) + 40
  // drawn bottom to top: the room, its story and trays, then the source cards on their tray
  c.nodes = [panel(id('room'), 0, 0, ROOM_W, height, { fill: p.bg2, gradient: gradient(p.bg2, p.bg, 135), edge: p.accent, edgeWidth: 2, edgeOpacity: 0.35 }), ...body, ...c.nodes]
  const roomBox = { x: 0, y: 0, width: ROOM_W, height }
  c.stops.set(x.id, { box: roomBox })
  for (const r of room.readers) {
    const b = room.cardBox?.get(r.artifact.url)
    if (b) c.stops.set(r.id, { box: b, deep: true, explore: { box: roomBox } })
  }
  // the stations that test this moment, under it
  let sy = height + 90
  let width = ROOM_W
  for (const s of room.stations) {
    const st = moveCell(stationCell(s, era, ctx, ROOM_W), 0, sy)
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
  let y = 70
  const body = []
  body.push(words(id('kicker'), 80, y, inner, 30, 'With your team', L.kicker(22))); y += 50
  const title = text(ex.title) || step.title
  const th = textHeight(title, L.display(64), inner - 460)
  body.push(words(id('title'), 80, y, inner - 460, th, title, L.display(64))); y += th + 24
  if (text(ex.prompt)) {
    const h = textHeight(ex.prompt, L.body(28, p.muted), inner - 460)
    body.push(words(id('prompt'), 80, y, inner - 460, h, ex.prompt, L.body(28, p.muted))); y += h + 24
  }
  const how = ex.minPeople ? `For ${ex.minPeople} or more people, in a session of its own` : 'Run it together, in a session of its own'
  body.push(words(id('how'), 80, y, inner - 460, 30, how, { family: T.mono, size: 18, color: p.accent })); y += 60
  const scene = art('team-meeting', sceneTokens(p))
  if (scene) body.push(artNote(id('art'), W - 80 - 420, 70, 420, 300, scene, p.bg))
  const height = Math.max(y, 450) + 30
  c.nodes.push(panel(id('card'), 0, 0, W, height, { fill: p.bg2, gradient: gradient(p.bg2, p.bg, 160), edge: p.accent2, edgeWidth: 2, edgeOpacity: 0.6 }), ...body)
  c.width = W; c.height = height
  c.stops.set(step.id, { box: { x: 0, y: 0, width: W, height } })
  return c
}

/** The finale: badge art (the celebration's effect target), the headline and the certificate-claim note. */
function finaleCell(step, era, ctx) {
  const c = cell()
  const p = era.palette, T = ctx.T, L = looks(p, T)
  const id = (part) => noteId(step.id, part)
  const W = 1500, inner = W - 200
  const body = []
  let y = 80
  const trophy = art('trophy', sceneTokens(p))
  if (trophy) { body.push(artNote(id('badge'), (W - 360) / 2, y, 360, 360, trophy)); y += 400 }
  body.push(words(id('kicker'), 100, y, inner, 36, 'Course complete', { ...L.kicker(26, p.accent), align: 'middle' })); y += 60
  const head = text(step.headline) || step.title
  const hh = textHeight(head, L.display(72), inner)
  body.push(words(id('headline'), 100, y, inner, hh, head, { ...L.display(72), align: 'middle' })); y += hh + 24
  if (text(step.body)) {
    const bh = textHeight(step.body, L.body(30, p.muted), inner)
    body.push(words(id('body'), 100, y, inner, bh, step.body, { ...L.body(30, p.muted), align: 'middle' })); y += bh + 40
  }
  body.push(panel(id('claim'), (W - 560) / 2, y, 560, 104, { fill: p.accent, text: 'Claim your badge', type: { family: T.mono, size: 26, color: p.bg, weight: 700, tracking: 0.12, upper: true } }))
  c.claims.push(id('claim'))
  y += 104 + 80
  c.nodes.push(panel(id('card'), 0, 0, W, y, { fill: p.bg2, gradient: gradient(p.bg2, p.bg, 45), edge: p.accent, edgeWidth: 3 }), ...body)
  c.width = W; c.height = y
  c.stops.set(step.id, { box: { x: 0, y: 0, width: W, height: y }, ...(trophy && { effect: { node: id('badge'), kind: 'glow' } }) })
  return c
}

/** A video or a paper with no room to sit in: a card of its own. */
function looseCell(step, era, ctx) {
  const c = cell()
  const p = era.palette, T = ctx.T
  const id = (part) => noteId(step.id, part)
  if (step.kind === 'video') {
    const parsed = parseMediaUrl(step.media.url)
    const media = { ...parsed, title: text(step.media.title).slice(0, 200), author: text(step.media.publisher).slice(0, 120) }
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
  return c
}

// ---- a section: one run of an era's steps, framed ------------------------------------------------------------------

/**
 * Where an era's backdrop may be cut so each tile wholly holds what sits on it: a strip for the chapter column and one
 * per grid column, split at the gutters (the middle of each gap), each strip cut across between its rows.
 */
function frameStrips({ lead, grid, width, height }) {
  const strips = []
  let x0 = 0
  if (lead) {
    const x1 = grid ? FRAME_PAD + lead.width + CELL_GAP.x / 2 : width
    strips.push({ x0, x1, cuts: [FRAME_TOP + lead.height + CELL_GAP.y / 2] })
    x0 = x1
  }
  if (grid) {
    grid.colX.forEach((cx, c) => {
      const x1 = c === grid.colX.length - 1 ? width : cx + grid.colW[c] + CELL_GAP.x / 2
      strips.push({ x0, x1, cuts: grid.rowY.slice(0, -1).map((ry, r) => ry + grid.rowH[r] + CELL_GAP.y / 2) })
      x0 = x1
    })
  }
  return strips.length ? strips : [{ x0: 0, x1: width, cuts: [] }]
}
/** The era's label sits inside the first strip, so no tile is crossed by it. */
const labelWidth = (leadWidth, grid) => Math.max(600, (leadWidth || grid?.colW?.[0] || 1200) - 40)


function layoutSection(section, ctx) {
  const era = section.era, p = era.palette, T = ctx.T
  const steps = section.steps
  const lead = steps[0].kind === 'chapter' ? steps[0] : null
  const rooms = new Map()
  for (const s of steps) if (s.kind === 'exhibit') rooms.set(s.pathStepId, { exhibit: s, videos: [], readers: [], stations: [] })
  const roomFor = (s) => rooms.get(factRoom(s.factId)) || rooms.get(s.pathStepId) || null
  const order = [] // cells, in the order the script first reaches them
  for (const s of steps) {
    if (s === lead) continue
    if (s.kind === 'exhibit') order.push({ room: rooms.get(s.pathStepId) })
    else if (s.kind === 'video' || s.kind === 'artifact') {
      const room = rooms.get(s.pathStepId)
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
    const c = o.room ? roomCell(o.room, era, ctx) : o.station ? stationCell(o.station, era, ctx, 1500)
      : o.loose ? looseCell(o.loose, era, ctx) : o.chapter ? chapterCell(o.chapter, era, ctx, { width: ROOM_W, scale: 0.6 })
        : o.exercise ? exerciseCell(o.exercise, era, ctx) : finaleCell(o.finale, era, ctx)
    if (c.answers) answers.push(...[].concat(c.answers))
    return c
  })
  const out = cell()
  let x = FRAME_PAD
  const top = FRAME_TOP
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
  const frameId = noteId(steps[0].id, 'frame')
  const label = era.span && era.span !== era.title ? `${era.span} · ${era.title}` : era.title
  // a section a chapter opens is labelled by it; any other carries the era's name across its top
  out.nodes.unshift(
    ...backdrop(frameId, 0, 0, width, height, p.bg, p.bg2, frameStrips({ lead: lead && { width: leadW, height: leadH }, grid, width, height })),
    ...(lead ? [] : [words(noteId(steps[0].id, 'frame-label'), FRAME_PAD, 150, labelWidth(0, grid), 90, label, { family: T.mono, size: 64, color: p.accent, tracking: 0.16, upper: true })]),
  )
  out.width = width; out.height = height
  out.answers = answers
  out.frame = { era: era.id, box: { x: 0, y: 0, width, height }, note: frameId }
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
    words('eras__frame-label', FRAME_PAD, 150, labelWidth(0, grid), 90, 'The eras · zoom in', { family: T.mono, size: 64, color: p.accent, tracking: 0.16, upper: true }),
  )
  out.width = width; out.height = height
  out.frame = { era: 'eras', box: { x: 0, y: 0, width, height }, note: 'eras__frame' }
  out.answers = []
  return out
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
  const slate = { key, title, up, background, palette: laid[0]?.era?.palette, type: ctx.T, nodes: [], lines: [], boards: [], frames: [], media: [], claims: [] }
  let x = 0
  const ordered = []
  for (const part of laid) {
    const c = part.cell
    moveCell(c, x, 0)
    c.frame.box = { ...c.frame.box, x: c.frame.box.x + x }
    slate.nodes.push(...c.nodes); slate.lines.push(...c.lines); slate.boards.push(...c.boards); slate.media.push(...c.media); slate.claims.push(...c.claims)
    slate.frames.push(c.frame)
    ordered.push({ part, stops: c.stops })
    x += c.width + SECTION_GAP
  }
  // holders first (backdrop tiles, rooms, plates, trays, cards), so every slate line paints over them (paintOrder)
  slate.nodes = paintOrder(slate.nodes)
  slate.lines = slate.lines.map((line, i) => ({ id: `${key}-line-${i + 1}`.slice(0, 64), ...line }))
  return { slate, ordered }
}

/** One tour step (a version 5 deck step with the learn-mode fields). */
function tourStep({ id, slate, era, kind, title, box, via = 'pan', stop = {}, pathStepId }) {
  return {
    id, slate, era: era.id, kind, title: String(title || ''), kicker: era.span && era.span !== era.title ? `${era.span} · ${era.title}` : era.title,
    box: boxOf(stop.box || box), lit: 'all', camera: { fill: stop.deep ? 0.8 : 0.86 }, via,
    ...(stop.deep && { deep: true }), ...(stop.explore && { explore: stop.explore }), ...(stop.gate && { gate: stop.gate }), ...(stop.effect && { effect: stop.effect }),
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
  let doorsAt = null
  const doors = []
  for (const run of runs) {
    const key = slateOfRun(run)
    if (key !== rootKey && !doors.some((d) => d.era.id === run.era.id)) {
      doors.push({ era: run.era, chapter: run.steps.find((s) => s.kind === 'chapter') })
      if (!doorsAt) { doorsAt = { kind: 'doors' }; add(rootKey, doorsAt) }
    }
    add(key, { kind: 'section', run, cell: layoutSection(run, ctx) })
  }
  if (doorsAt) doorsAt.cell = doorsSection(doors, rootEra, ctx)
  for (const [, parts] of plan) for (const part of parts) part.era = part.run?.era || rootEra
  const slates = []
  const stopsBySlate = new Map()
  for (const [key, parts] of plan) {
    const era = parts.find((p) => p.run)?.era || rootEra
    const isRoot = key === rootKey
    const title = isRoot ? (script.title || script.eras?.find((e) => e.id === 'opening')?.title || script.courseId || 'Course') : `${era.span ? era.span + ': ' : ''}${era.title}`
    const { slate, ordered } = assemble(key, String(title), isRoot ? null : rootKey, parts, era.palette.bg, ctx)
    slates.push(slate)
    stopsBySlate.set(key, ordered)
  }
  // ---- the tour: script order; an overview first; each later era opens on its frame; doors drill between slates
  const steps = []
  const stopOf = new Map()
  for (const [key, ordered] of stopsBySlate) for (const { part, stops } of ordered) for (const [id, stop] of stops) stopOf.set(id, { ...stop, slate: key, part })
  const root = slates.find((s) => s.key === rootKey)
  if (root) steps.push(tourStep({ id: '~overview', slate: rootKey, era: rootEra, kind: 'overview', title: script.title || rootEra.title, box: unionBox(root.frames.map((f) => f.box)) }))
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
        const step = tourStep({ id: `${head}~frame`, slate: key, era: run.era, kind: 'frame', title: run.era.title, box: part.cell.frame.box, via: 'drill' })
        steps.push({ ...step, drill: { from: rootKey, to: key, note: d.door.note } })
        here = key
        framed = true
      }
    }
    if (!framed && !first) steps.push(tourStep({ id: `${head}~frame`, slate: key, era: run.era, kind: 'frame', title: run.era.title, box: part.cell.frame.box }))
    first = false
    for (const s of run.steps) {
      const stop = stopOf.get(s.id)
      if (stop) steps.push(tourStep({ id: s.id, slate: key, era: run.era, kind: s.kind, title: s.title, stop, pathStepId: s.pathStepId }))
    }
  }
  if (here !== rootKey && root) exit('~end')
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
 * of it. Throws when the script breaks its own schema.
 */
export function compileCourse(script, { path = [], budget = COURSE_BUDGET, split = 'auto' } = {}) {
  const checked = validateScript(script)
  if (!checked.ok) throw Object.assign(new Error(`compileCourse: the script has problems: ${checked.problems.map((p) => p.message).join(' ')}`), { problems: checked.problems })
  const ctx = {
    T: { ...DEFAULT_TYPE, ...(script.type || {}) },
    checks: new Map(path.filter((s) => s.kind === 'check').map((s) => [s.stepId, s])),
    exercises: new Map(path.filter((s) => s.kind === 'exercise').map((s) => [s.stepId, s])),
  }
  let out = build(script, ctx, split === 'era')
  let stats = courseStats(out.slates, out.tour, budget)
  let splitDone = split === 'era'
  if (split === 'auto' && stats.over.length) {
    out = build(script, ctx, true)
    stats = courseStats(out.slates, out.tour, budget)
    splitDone = true
  }
  checkIds(out)
  return { v: COMPILE_VERSION, courseId: script.courseId || '', ...out, stats: { ...stats, split: splitDone ? 'era' : 'none' } }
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
