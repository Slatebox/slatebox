// The stations of a compiled course (course-compile.mjs): the smart component board each interactive step becomes, its
// answers (server only), what is released once it is answered, and the size it is drawn at. One builder per script
// kind (STATION_BUILDERS), so the compiler only lays stations out and never grows a branch per kind. Pure: no Meteor,
// no clock, no chance; the same step gives the same board, byte for byte.
//
// Round 2 (interactions that teach better than a column; course-interactions-r2 design, sections 2 and 3): every new
// kind is a real smart component of the engine catalog under the same name, the same board a team adds to its own slate
// (add_component through chat, MCP or exec):
//   timeline  an axis board placing chips on a line of years, months or days: it shows distance in time, not only order
//   estimate  an axis board with one marker (or a range's two ends) on a linear or log line: commit to a size; calibrate
//   spectrum  an axis board with no key and the class's spread after you answer: opinions are continuous
//   rank      one ordered column (a top n when it has one): a trade-off, compared with the class (Borda)
//   tree      a nest tree under a fixed root: "is a kind of", which columns flatten
//   pipeline  slots joined by fixed arrows, a piece per slot: order plus what feeds what
// A truth (a timeline's dates, an estimate's number, a ranking's order, a tree's parents, a pipeline's slots and their
// captions) is only ever in the keys, never on a board; release.truth names the key the server draws the truth from once
// the learner has answered (the engine's Workshop.truth, handed in after grading, never saved).
//
// A builder returns { model, keys, release, size?, kind?, role?, need? }:
//   model    the engine Workshop (never an answer)
//   keys     { [keyRef]: entry } for the key store (keys.mjs), or null
//   release  { reveal?, explain?: { [qid]: text }, truth?: 'place'|'estimate'|'rank'|'tree'|'slot' } or null
//   size     { width, height, notes } a round 2 board's natural size (a classic board is measured: boardFootprint);
//            measure: true when the engine can measure it too (a ranking, a pipeline: lanes, stations; a tree is the nest kit's own size), so
//            the station takes the larger of the two and the board never spills off its plate
//   kind, role, need  where a board stands for something other than its script kind's STATION_KINDS entry (a check
//            group's questions are graded era-check boards of their own kind)
import { estimateLine, pipelineBoard, rankBoard, treeBoard } from 'slateboxjs/workshops/rules'
import { axisLessonSize } from './course-phone.mjs'
import { buildQuizBoard, keyRefFor } from './quiz.mjs'
import { GROUP_TYPES, axisValue, questionChoices, rankItemIds, splitRound2 } from './course-script.mjs'
import { RATING_WORDS } from './recall.mjs'
import { fingerprint } from './course-layout.mjs'

export const SET = Object.freeze({ by: 'Slatebox course compiler', at: '2026-12-03T00:00:00.000Z', via: 'preset' })

/** The smart component a script kind becomes (the engine catalog's kinds), and the words on its callout (a walked version's only). */
export const STATION_KINDS = Object.freeze({
  poll: { kind: 'quick-poll', callout: 'Your turn', need: 'answered' },
  confidence: { kind: 'confidence-scale', callout: 'How sure?', need: 'answered' },
  predict: { kind: 'predict', callout: 'Predict', need: 'answered' },
  check: { kind: 'quiz', role: 'check', callout: 'Check', need: 'passed' },
  reflect: { kind: 'reflect', callout: 'Reflect', need: 'answered' },
  eraCheck: { kind: 'quiz', role: 'era-check', callout: 'Era check', need: 'passed' },
  // round 2: a step on its own is practice in the flow (its truth is revealed once answered, never held against the
  // learner); what counts toward the certificate is graded in an era check's group
  timeline: { kind: 'timeline', callout: 'Place it', need: 'answered' },
  estimate: { kind: 'estimate', callout: 'Estimate', need: 'answered' },
  spectrum: { kind: 'spectrum', callout: 'Your view', need: 'answered' },
  rank: { kind: 'rank', callout: 'Rank it', need: 'answered' },
  tree: { kind: 'tree', callout: 'Sort it', need: 'answered' },
  pipeline: { kind: 'pipeline', callout: 'Build it', need: 'answered' },
})

/**
 * The finale's rating station (no script kind of its own: every finale has one). A scale of five columns, one chip,
 * no key and no tally: a learner's rating is their own (courses.rate keeps it; the course keeps only the sum and count).
 */
export const RATING_STATION = Object.freeze({ kind: 'confidence-scale', role: 'rating', callout: 'Your say', need: 'answered' })

/**
 * The natural sizes of round 2 boards: a line is a wide strip (a row adds its height), a ranking or a tree is tall (a
 * tree as wide as its cards spread on one row once placed), a pipeline as wide as its slots.
 */
export const STATION_SIZES = Object.freeze({
  axis: Object.freeze({ width: 1600, height: 420, row: 140 }),
  tall: Object.freeze({ width: 760, top: 120, per: 96 }),
  // a tree is drawn a size up in learn mode (the nest kit's lesson): its tray and its cards' spread are wider
  // its height is the lesson kit's too: the tray's header (top), a card and its gap a row (per), a level of the tree (rise)
  // (learn mode's tree is set closer: a card 70 tall, a level 109: the nest kit's lesson card and stem)
  tree: Object.freeze({ tray: 302, leaf: 250, pad: 8, top: 110, per: 78, rise: 109, foot: 31, levels: 4 }),
  pipeline: Object.freeze({ pad: 120, pitch: 272, height: 520 }),
})

const text = (value) => (typeof value === 'string' ? value.trim() : '')
const indexIn = (choices, answer) => (typeof answer === 'number' ? answer : choices.findIndex((c) => text(c).toLowerCase() === text(answer).toLowerCase()))
export const rule = (id, kind, fields) => ({ id, kind, on: true, severity: 'warn', set: { ...SET }, ...fields })
/** An engine builder's rules, stamped as the compiler's own (the same board every time). */
const stamped = (model) => ({ ...model, behaviour: { ...model.behaviour, rules: model.behaviour.rules.map((r) => ({ ...r, set: { ...SET } })) } })
/**
 * A list in an order that says nothing of the answer: by a fingerprint of each item's own words. `answer` (the items'
 * words in the answer's order, when there is one) keeps the fingerprint from landing on the answer itself: a short
 * list comes out in its answer order often (three pieces: one time in six), and then the tray IS the key, so the first
 * answer item moves to just after the last one.
 */
const unordered = (list, words, salt, answer = null) => {
  const out = [...list].sort((a, b) => {
    const fa = fingerprint(`${salt}:${words(a).toLowerCase()}`), fb = fingerprint(`${salt}:${words(b).toLowerCase()}`)
    return fa < fb ? -1 : fa > fb ? 1 : 0
  })
  const want = (answer || []).map((w) => text(w).toLowerCase())
  if (want.length < 2) return out
  const at = out.map((item, i) => (want.includes(words(item).toLowerCase()) ? i : -1)).filter((i) => i >= 0)
  if (at.map((i) => words(out[i]).toLowerCase()).join('\n') !== want.join('\n')) return out
  const [first] = out.splice(at[0], 1)
  out.splice(at.at(-1), 0, first)
  return out
}

// ---- the classic boards ------------------------------------------------------------------------------------------

// the learner's own marker on a confidence, rating or spectrum board: words a learner reads as theirs, never a lone
// "Me" (ptc2 2026-12-06: it read as a label cut short)
export const MY_ANSWER = 'My answer'
const choiceLanes = (tray, labels) => [{ id: 'tray', label: tray }, ...labels.map((label, i) => ({ id: 'c' + (i + 1), label }))]
export function oneQuestion({ title, tray, labels, chips, mode, rules }) {
  const lanes = choiceLanes(tray, labels)
  // The station's heading (the note leading its plate) asks the question in large type; the board shows
  // one question at a time with that question as its title (quizStageBoard), so a one-question board's question is what
  // to do ("Drag your vote into a column"): the question is said once, never twice in a row.
  return {
    version: 1, title, lanes,
    cards: chips.map((chip) => ({ ...chip, laneId: 'tray' })),
    quiz: { mode, tray: 'tray', questions: [{ qid: 'q1', prompt: title, lanes: lanes.slice(1).map((l) => l.id), cards: chips.map((c) => c.id) }] },
    behaviour: { version: 1, rev: 0, rules },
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

/** A graded knowledge check board from classic questions; their explanations are released by the server, never drawn. */
function classicCheck(title, questions) {
  const built = buildQuizBoard({ title, mode: 'graded', questions: questions.map(({ factId: _f, cites: _c, ...q }) => q), by: SET.by, at: SET.at })
  const { workshop, keys } = opaqueChips(built.workshop, built.keys)
  const explain = {}
  for (const r of workshop.behaviour.rules) {
    if (r.kind !== 'answer') continue
    r.questions = r.questions.map(({ explain: words, ...q }) => { if (words) explain[q.qid] = words; return q })
  }
  return { model: workshop, keys, release: Object.keys(explain).length ? { explain } : null }
}

function poll(step) {
  return {
    model: oneQuestion({ title: 'Drag your vote into a column', tray: 'Your vote', labels: step.options.map(text), chips: [{ id: 'vote', label: 'My vote' }], mode: 'practice', rules: [rule('rule-1', 'tally', { show: 'after-answer' })] }),
    keys: null, release: null,
  }
}

function confidence(step) {
  const scale = step.scale || 5
  const [low, high] = step.labels || ['Not at all', 'Very well']
  const labels = Array.from({ length: scale }, (_, i) => (i === 0 ? `1 · ${low}` : i === scale - 1 ? `${scale} · ${high}` : String(i + 1)))
  return {
    model: oneQuestion({ title: 'Drag your chip to how sure you are', tray: 'You', labels, chips: [{ id: 'me', label: MY_ANSWER }], mode: 'practice', rules: [rule('rule-1', 'tally', { show: 'after-answer' })] }),
    keys: null, release: null,
  }
}

function predict(step, { revealNote = null } = {}) {
  const keyRef = keyRefFor('q1')
  const at = indexIn(step.choices, step.answer)
  const rules = [rule('rule-1', 'answer', { questions: [{ qid: 'q1', type: 'single', keyRef }] })]
  if (revealNote) rules.push(rule('rule-2', 'reveal', { after: 'answer', notes: [revealNote] }))
  return {
    model: oneQuestion({ title: 'Drag your guess into a column', tray: 'Your guess', labels: step.choices.map(text), chips: [{ id: 'guess', label: 'My guess' }], mode: 'practice', rules }),
    keys: at >= 0 ? { [keyRef]: { lane: 'c' + (at + 1) } } : null,
    release: text(step.reveal) ? { reveal: text(step.reveal) } : null,
  }
}

function check(step) {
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
      mode: 'graded', rules: [rule('rule-1', 'answer', { questions: [{ qid: 'q1', type: q.type, keyRef }] })],
    }),
    keys: key ? { [keyRef]: key } : null,
    release: text(q.explain) ? { explain: { q1: text(q.explain) } } : null,
  }
}

function rating() {
  return {
    model: oneQuestion({ title: 'Drag your chip to your answer', tray: 'You', labels: RATING_WORDS.map((w, i) => `${i + 1} · ${w}`), chips: [{ id: 'me', label: MY_ANSWER }], mode: 'practice', rules: [] }),
    keys: null, release: null,
  }
}

function reflect(step) {
  // the learner's own card, written where it sits; private: the host keeps the words for that learner alone
  return {
    model: {
      version: 1, title: 'Only you see what you write here', lanes: [{ id: 'mine', label: 'Your reflection' }],
      cards: [{ id: 'words', label: 'Write your answer here', laneId: 'mine' }],
      behaviour: { version: 1, rev: 0, rules: [rule('rule-1', 'write', { card: 'words', maxChars: step.maxChars || 600, private: true })] },
    },
    keys: null, release: null,
  }
}

function eraCheck(step, { checks = new Map() } = {}) {
  const questions = checkQuestions(step, checks)
  if (!questions.length) throw new Error(`compileCourse: ${step.id} plays check ${step.pathStepId}, which has no questions.`)
  return classicCheck(step.title, questions)
}

// ---- round 2: the axis boards ----------------------------------------------------------------------------------------

/** A tick that gives a line about ten to fifteen marks. */
function tickFor(unit, span) {
  if (unit === 'year') return span <= 12 ? 1 : span <= 30 ? 2 : Math.ceil(span / 15)
  if (unit === 'month') return span <= 18 ? 1 : span <= 48 ? 3 : 12
  if (unit === 'day') return Math.max(1, Math.ceil(span / 12))
  return null
}
const axisCount = (axis) => (axis.scale === 'log' ? Math.floor(Math.log10(axis.max)) - Math.ceil(Math.log10(axis.min)) + 1 : Math.floor((axis.max - axis.min) / axis.tick) + 1)
/**
 * A line's natural size: a 1600 wide strip, 420 tall and 140 more a row, or what the axis kit draws when that is more
 * (an estimate or a spectrum keeps room under its line for the class's spread; many chips wrap the tray).
 */
function axisSize(model) {
  const { width, height, row } = STATION_SIZES.axis
  const rows = model.axis.rows?.length || 0
  // drawn as a learner takes it: learn mode's chips, bands and words a size up (the axis kit's lesson), at its tallest:
  // its tray waiting in the spread's room, or answered with the spread under the line
  const drawn = axisLessonSize(model)
  return { width: Math.max(width, drawn.width), height: Math.max(height + rows * row, drawn.height), notes: 8 + axisCount(model.axis) + 2 * model.cards.length + (model.axis.anchors?.length || 0) }
}
const axisLanes = (line, tray) => [{ id: 'line', label: line }, { id: 'tray', label: tray }]

/**
 * A timeline: its chips wait in the tray in an order that says nothing of their dates; an anchor sits on the line,
 * locked (it orients the learner and is never answered). Keyed when its chips have their dates: placed answers are
 * graded as a timeline (full within the tolerance's full mark, half within its half) and the truth is drawn once
 * answered, with a drift line from each guess.
 */
function timeline(step, { graded = false } = {}) {
  const unit = step.unit ?? 'year'
  const [min, max] = step.range.map((v) => axisValue(unit, v))
  const rows = step.rows?.map((r) => ({ id: r.id, label: text(r.label) }))
  const anchors = (step.anchors || []).map((a, i) => ({ id: `anchor-${i + 1}`, label: text(a.label), laneId: 'line', at: axisValue(unit, a.at), ...(rows && { row: rows[0].id }) }))
  // in date order the tray would be the answer: a keyed timeline's chips never wait in it that way
  const byDate = step.chips.every((c) => c.at !== undefined) && new Set(step.chips.map((c) => axisValue(unit, c.at))).size === step.chips.length
    ? [...step.chips].sort((a, b) => axisValue(unit, a.at) - axisValue(unit, b.at)).map((c) => text(c.label)) : null
  const chips = unordered(step.chips, (c) => text(c.label), 'timeline', byDate).map((c) => ({ id: c.id, label: text(c.label), laneId: 'tray' }))
  const split = splitRound2(step)
  const keyed = Boolean(split.secret)
  // a whole year, month or day; chips that land close fan out (spacing warns, never refuses)
  const rules = [rule('rule-1', 'axisSnap', { step: 1, severity: 'refuse' }), rule('rule-2', 'axisSpacing', { min: 1 })]
  if (rows) rules.push(rule(`rule-${rules.length + 1}`, 'axisRows', { cards: 'any' }))
  if (anchors.length) rules.push(rule(`rule-${rules.length + 1}`, 'locked', { cards: anchors.map((a) => a.id) }))
  const keyRef = keyRefFor('q1')
  if (keyed) {
    rules.push(rule(`rule-${rules.length + 1}`, 'answer', { questions: [{ qid: 'q1', type: 'place', keyRef }] }))
    rules.push(rule(`rule-${rules.length + 1}`, 'reveal', { after: 'answer', truth: true }))
  }
  const what = step.chips.length === 1 ? 'the chip' : 'each moment'
  const model = {
    version: 1, kind: 'axis', title: `Drag ${what} to its ${unit}`,
    // a timeline's anchors are locked chips on its line (an estimate's are marks: axis.anchors)
    axis: { scale: 'linear', min, max, unit, tick: tickFor(unit, max - min), mode: 'place', ...(rows && { rows }) },
    lanes: axisLanes('Timeline', 'To place'), cards: [...anchors, ...chips], behaviour: { version: 1, rev: 0, rules },
  }
  const key = keyed ? { at: split.secret.at, tolerance: split.secret.tolerance || { full: 0, half: 1 } } : null
  return {
    model, keys: key ? { [keyRef]: key } : null, release: keyed ? { truth: 'place', ...explainOf(step, 'q1') } : null, size: axisSize(model),
    ...(graded && { role: 'era-check', need: 'passed' }),
  }
}

/**
 * An estimate: one marker (or a range's two ends) on a linear or log line, sourced anchors shown from the start. Graded
 * as an estimate (a log line by how many times off, a linear one by how far); the truth lands once answered and, after
 * that, the class's spread (a distribution: aggregates only).
 */
function estimate(step, { graded = false, revealNote = null } = {}) {
  const unit = step.unit ?? 'number'
  const scale = step.scale ?? 'linear'
  const [min, max] = step.range.map((v) => axisValue(unit, v))
  const range = step.mode === 'range'
  const split = splitRound2(step)
  const keyRef = keyRefFor('q1')
  // a whole-number line (4 to 32 characters) ticks and snaps on whole numbers, so a whole answer can be placed exactly
  const line = estimateLine({ scale, min, max, unit })
  const rules = [
    rule('rule-1', 'answer', { questions: [{ qid: 'q1', type: 'estimate', keyRef }] }),
    rule('rule-2', 'reveal', { after: 'answer', truth: true, ...(revealNote && { notes: [revealNote] }) }),
    rule('rule-3', 'tally', { show: 'after-answer', as: 'distribution' }),
    ...(line.step ? [rule('rule-4', 'axisSnap', { step: line.step, severity: 'refuse' })] : []),
  ]
  const model = {
    version: 1, kind: 'axis', title: range ? 'Drag both ends to a range you are sure of' : 'Drag your marker to your best guess',
    axis: {
      scale, min, max, unit, tick: line.tick, mode: 'estimate', ...(range && { range: true }), ...(step.format && { format: step.format }),
      ...(step.anchors?.length && { anchors: step.anchors.map((a) => ({ label: text(a.label), at: axisValue(unit, a.at) })) }),
    },
    lanes: axisLanes('Your estimate', range ? 'Your range' : 'Your marker'), cards: [{ id: 'guess', label: range ? 'My range' : 'My guess', laneId: 'tray' }],
    behaviour: { version: 1, rev: 0, rules },
  }
  const key = { value: split.secret.answer, ...(split.secret.tolerance && { tolerance: split.secret.tolerance }) }
  return {
    model, keys: { [keyRef]: key }, release: { truth: 'estimate', ...(split.secret.reveal && { reveal: split.secret.reveal }), ...explainOf(step, 'q1') }, size: axisSize(model),
    ...(graded && { role: 'era-check', need: 'passed' }),
  }
}

/**
 * A spectrum: where do you stand between two ends (0 to 100, in fives). No key; the class's spread shows once you have
 * answered. A spectrum that pairs with an earlier one draws a shift arrow from the learner's own earlier answer (the
 * server hands in theirs alone: board.pairsWith names it).
 */
function spectrum(step) {
  const model = {
    version: 1, kind: 'axis', title: 'Drag your marker to where you stand',
    axis: { scale: 'linear', min: 0, max: 100, unit: 'number', tick: 10, mode: 'spectrum', labels: step.labels.map(text) },
    lanes: axisLanes('Your answer', 'Your marker'), cards: [{ id: 'me', label: MY_ANSWER, laneId: 'tray' }],
    behaviour: { version: 1, rev: 0, rules: [rule('rule-1', 'axisSnap', { step: 5, severity: 'refuse' }), rule('rule-2', 'tally', { show: 'after-answer', as: 'distribution' })] },
  }
  return { model, keys: null, release: null, size: axisSize(model) }
}

// ---- round 2: rank, tree, pipeline (the engine's own builders) ------------------------------------------------------

function tallSize(model) {
  const { width, top, per } = STATION_SIZES.tall
  const n = model.cards.length
  return { width, height: top + n * per, notes: 6 + 2 * n }
}
/**
 * A tree spreads its cards side by side as it fills: room for its tray and every card on one row under the root. It is as
 * tall as the lesson kit draws it at its tallest: the full tray at the start, or a tree four levels deep at the end (a
 * ranking's per-card height overstated it by a quarter, and the station was framed from further out for it).
 */
function treeSize(model) {
  const { tray, leaf, pad, top, per, rise, foot, levels } = STATION_SIZES.tree
  const tall = tallSize(model)
  const leaves = model.cards.filter((c) => c.laneId === 'tray').length
  // (a lesson's full tray keeps no empty slot under its last card)
  return { ...tall, width: Math.max(tall.width, tray + leaves * leaf + pad), height: Math.max(top + leaves * per, top + levels * rise + foot) }
}
/** A board on its own is practice (truth revealed, nothing held against the learner); in a check group it is graded. */
const asMode = (model, graded) => (model.quiz ? { ...model, quiz: { ...model.quiz, mode: graded ? 'graded' : 'practice' } } : model)
const withoutCallout = ({ callout: _c, ...model }) => model
const explainOf = (step, qid) => (text(step.explain) ? { explain: { [qid]: text(step.explain) } } : {})

/**
 * A ranking: the items wait in the tray (a graded one's in an order that says nothing of the answer), the ranked column
 * takes them in order (its top n when it has one), and the class's order shows once you have ranked. Graded (an answer
 * in the script) as a ranking: Kendall tau distance, partial points.
 */
function rank(step, { graded = false } = {}) {
  const items = step.items.map(text)
  const ids = rankItemIds(items)
  const idOf = new Map(items.map((item, i) => [item.toLowerCase(), ids[i]]))
  const keyed = step.answer !== undefined
  const shown = keyed ? unordered(items, (item) => item, 'rank', splitRound2(step).secret.answer.map((i) => items[i])) : items
  // the order's direction in the question's words (step.direction: "highest risk first"), else most important first
  const direction = text(step.direction) || 'most important first'
  const title = step.top ? `Drag your top ${step.top} into the column, ${keyed ? 'in order' : direction}` : `Drag the cards into order, ${keyed ? 'first to last' : direction}`
  const built = rankBoard({ title: step.title, items: shown, ...(step.top && { top: step.top }), graded: keyed, prompt: title })
  const rename = new Map(built.board.cards.map((card) => [card.id, idOf.get(card.label.toLowerCase())]))
  const model = stamped(withoutCallout({
    ...built.board, title,
    cards: built.board.cards.map((card) => ({ ...card, id: rename.get(card.id) })),
    quiz: { ...built.board.quiz, questions: built.board.quiz.questions.map((q) => ({ ...q, cards: q.cards.map((id) => rename.get(id)) })) },
  }))
  const order = keyed ? splitRound2(step).secret.answer.map((i) => ids[i]).slice(0, step.top ?? ids.length) : null
  return {
    model: asMode(model, graded), keys: keyed ? { rank: { order } } : null, release: keyed ? { truth: 'rank', ...explainOf(step, 'rank') } : null, size: tallSize(model), measure: true,
    ...(graded && { role: 'era-check', need: 'passed' }),
  }
}

/**
 * A tree: the root is fixed, a given parent hangs from it, a parent to place waits in the tray with the cards (in an
 * order that says nothing of where they go). Graded as a tree: a card under its right parent scores, under its right
 * grandparent half; the expert tree is drawn as ghost lines once answered.
 */
function tree(step, { graded = false } = {}) {
  const labelOf = new Map([['root', text(step.root)], ...step.parents.map((p) => [p.id, text(p.label)])])
  const title = 'Drag each card under the kind it belongs to'
  const built = treeBoard({
    title: step.title, root: text(step.root), graded: true, prompt: title,
    parents: step.parents.map((p) => ({ label: text(p.label), ...(p.place && { place: true }), ...(p.under && p.under !== 'root' && { under: labelOf.get(p.under) }) })),
    cards: unordered(step.cards, (c) => text(c.label), 'tree').map((c) => ({ label: text(c.label), under: labelOf.get(c.under) })),
  })
  const model = stamped(withoutCallout({ ...built.board, title }))
  return {
    // its size is the nest kit's own (treeSize, the lesson geometry): measured as plain columns, its nine cards stacked in
    // one column reserved a third more height than the kit ever draws, and the stop was framed further out for it
    model: asMode(model, graded), keys: built.key, release: { truth: 'tree', ...explainOf(step, 'tree') }, size: treeSize(model),
    ...(graded && { role: 'era-check', need: 'passed' }),
  }
}

/**
 * A pipeline: its slots left to right joined by fixed arrows (a loop's last arrow back to the first), a piece per slot
 * and the decoys in the tray. Graded slot by slot; each slot's caption is in the key and shown only once answered.
 */
function pipeline(step, { graded = false } = {}) {
  const title = 'Drag each piece into its place in the flow'
  const split = splitRound2(step)
  const pieceIn = (slotId) => step.pieces.find((pc) => split.secret.slot[pc.id] === slotId)
  const built = pipelineBoard({
    title: step.title, prompt: title, graded: true, ...(step.loop && { loop: true }),
    stations: step.slots.map((sl, i) => ({ label: text(sl.label) || `Step ${i + 1}`, ...(split.secret.captions?.[sl.id] && { caption: split.secret.captions[sl.id] }) })),
    pieces: step.slots.map((sl) => text(pieceIn(sl.id).label)),
    decoys: step.pieces.filter((pc) => split.secret.slot[pc.id] === null).map((pc) => text(pc.label)),
  })
  // the engine shuffles its pieces by a fixed stride of their count, which anyone can undo (the pieces go in slot order),
  // so the tray holds them in the order of a fingerprint of their own words: it says nothing of which slot takes which
  const tray = unordered(built.board.cards, (c) => c.label, 'pipeline', step.slots.map((sl) => text(pieceIn(sl.id).label)))
  const trayIds = tray.map((c) => c.id)
  // the pieces wait on the flow's left, on its row (the engine's builder puts them on a row of their own under it, which
  // a station's frame then has to hold: the flow drawn half the size at the stop), and the slots follow left to right
  const lanes = built.board.lanes.map((lane) => (lane.id === built.board.quiz.tray ? { ...lane, station: { ...lane.station, column: 0, row: 0 } }
    : { ...lane, station: { ...lane.station, column: lane.station.column + 1 } }))
  const model = stamped(withoutCallout({
    ...built.board, title, lanes, cards: tray,
    quiz: { ...built.board.quiz, questions: built.board.quiz.questions.map((q) => ({ ...q, cards: trayIds.filter((id) => q.cards.includes(id)) })) },
  }))
  const slots = step.slots.length
  const { pad, pitch, height } = STATION_SIZES.pipeline
  return {
    model: asMode(model, graded), keys: built.key, release: { truth: 'slot', ...explainOf(step, 'flow') },
    size: { width: Math.max(STATION_SIZES.tall.width, pad + slots * pitch), height, notes: 4 + 3 * slots + 2 * step.pieces.length }, measure: true,
    ...(graded && { role: 'era-check', need: 'passed' }),
  }
}

/** One builder per script kind: STATION_BUILDERS[kind](step, ctx) → { model, keys, release, size?, kind?, role?, need? }. */
export const STATION_BUILDERS = Object.freeze({ poll, confidence, predict, check, rating, reflect, eraCheck, timeline, estimate, spectrum, rank, tree, pipeline })

/**
 * The board for an interactive step, its answers (server only) and what is released once it is answered.
 * ctx: { checks (the path's check steps by stepId), revealNote (a predict's or an estimate's reveal slot) }.
 */
export function stationBoard(step, ctx = {}) {
  const build = STATION_BUILDERS[step.kind]
  if (!build) throw new Error(`compileCourse: ${step.kind} takes no board.`)
  return build(step, ctx)
}

// ---- check groups ----------------------------------------------------------------------------------------------------

/** An era check's questions: its own (the script's), else its path step's. */
export function checkQuestions(step, checks = new Map()) {
  return Array.isArray(step.questions) ? step.questions : checks.get(step.pathStepId)?.questions || []
}

/** Whether an era check is a check group (a board per question): any round 2 question, or layout 'group'. */
export function isCheckGroup(step, checks = new Map()) {
  if (step.kind !== 'eraCheck' || step.layout === 'board') return false
  return step.layout === 'group' || checkQuestions(step, checks).some((q) => Object.hasOwn(GROUP_TYPES, String(q?.type)))
}

/** What a classic question's board says under a heading that asks the question: how its chips answer, by its kind. */
const CLASSIC_DOING = Object.freeze({ multi: 'Drag a pick into every right column', match: 'Drag each one into the column it matches', order: 'Drag the chips into their order' })
const classicDoing = (type) => CLASSIC_DOING[type] ?? 'Drag your answer into a column'

/**
 * A check group's questions as steps of their own (each a graded board): a classic question is a one-question check
 * board, a round 2 one is its kind's board. Ids: '<stepId>-q1', '<stepId>-q2'... → [{ step, build }]
 */
export function groupMembers(step, checks = new Map()) {
  const questions = checkQuestions(step, checks)
  return questions.map((q, i) => {
    const id = `${step.id}-q${i + 1}`
    if (!Object.hasOwn(GROUP_TYPES, String(q.type))) {
      // its station's heading asks the question; its board says what to do, so the question is said once (TEST walk r2 i)
      const build = () => {
        const built = classicCheck(step.title, [q])
        for (const stage of built.model.quiz?.questions || []) stage.prompt = classicDoing(q.type)
        return { ...built, kind: 'quiz', role: 'era-check', need: 'passed' }
      }
      return { step: { id, kind: 'eraCheck', title: step.title, prompt: text(q.prompt) }, build }
    }
    const { type, ...fields } = q
    const member = { ...fields, id, kind: GROUP_TYPES[type], title: step.title }
    return { step: member, build: (ctx) => STATION_BUILDERS[member.kind](member, { ...ctx, graded: true }) }
  })
}

/**
 * Every check group of a compiled course, by its checkStepId: its boards in order, how many points it holds (one per
 * question, partial points allowed) and its pass mark (a percentage of the summed points). The server's gradeGroup
 * reads it; nothing here is an answer.
 */
export function checkGroups(slates) {
  const out = {}
  for (const slate of slates || []) {
    for (const board of slate.boards || []) {
      if (!board.checkStepId) continue
      const g = (out[board.checkStepId] ||= { slate: slate.key, pathStepId: board.pathStepId, passMark: board.group.passMark, boards: [], points: 0 })
      g.boards[board.group.index] = board.id
      g.points += board.group.points
    }
  }
  return out
}
