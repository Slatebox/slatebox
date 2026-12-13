// The round 2 interaction steps the library courses' scripts use (course-script.mjs has the schema): a timeline, an
// estimate, a spectrum, a ranking, a tree and a pipeline, each a real smart component a team can add to any slate. One
// set of constructors, so the AI course and Security awareness write their steps the same way.
//
// Standing rule for every course (AGENTS.md, Learn): each interactive step names what it `teaches`, and its kind is
// picked from that concept (course-quality.mjs FIT), never by habit. A column sort is fine for "pick one of four";
// everything else uses the component that shows the idea better. Every graded truth (a date, a number, a slot, a
// parent) names the fact it rests on (`factId`), and that fact already has its source and check phrase in the course,
// so scripts/learn-course-sources.mjs confirms it. Answers go to the course pack's secrets (splitScript), never onto a
// slate. Lowercase prose in anything seeded; plain words and US spelling.

/**
 * A month on a month timeline: whole months counted from year 0, the engine's axis unit (Feb 2019 is ym(2019, 2) =
 * 2019 * 12 + 1). A number, which course-script.mjs axisValue takes as it is and course-quality.mjs can range-check.
 */
export const ym = (year, month) => year * 12 + (month - 1)

/** A decoy piece of a pipeline: a piece with no slot (slot: null), its id made from its words. */
const decoyPieces = (decoys) => decoys.map((label) => ({ id: 'd-' + label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40), label, slot: null }))

const base = (id, pathStepId, era, kind, title, teaches, prompt) => ({ id, pathStepId, era, kind, title, interactionId: id, teaches, prompt })

/** Where do you stand: a marker on a line between two ends, the class spread after you answer. Ungraded. */
export const spectrum = (id, pathStepId, era, prompt, labels, { pairsWith, title = 'Where do you stand?' } = {}) => ({
  ...base(id, pathStepId, era, 'spectrum', title, 'stance', prompt), labels: [...labels], ...(pairsWith && { pairsWith }),
})

/**
 * Rank, then see the class: a forced order (ungraded unless `answer` is given, the secret order). `direction` is what
 * the top of the order means, in the question's own words ("highest risk first"): the board's instruction line says
 * it (course-stations.mjs rank), so it never asks "most important first" of a question about risk.
 */
export const rank = (id, pathStepId, era, prompt, items, { top, title = 'Rank it', teaches = 'priority', direction } = {}) => ({
  ...base(id, pathStepId, era, 'rank', title, teaches, prompt), items: [...items], ...(top && { top }), ...(direction && { direction }),
})

/**
 * Estimate on a number line: one marker (mode 'point') or a range (mode 'range'), on a linear or log scale. `answer`
 * and `reveal` are secrets; `anchors` are sourced values shown from the start.
 */
export const estimate = (id, pathStepId, era, prompt, { scale = 'linear', range, unit, format, mode = 'point', answer, tolerance, anchors, reveal, factId, needs, derive = false, title = 'Estimate it' }) => ({
  ...base(id, pathStepId, era, 'estimate', title, 'how-much', prompt),
  scale, range: [...range], unit, ...(format && { format }), mode, answer, ...(tolerance && { tolerance }),
  ...(anchors && { anchors: anchors.map((a) => ({ ...a })) }), reveal, factId,
  // the other facts its answer rests on (course-coverage.mjs): each must be covered before it is asked
  ...(needs && { needs: [...needs] }),
  // worked out from what was taught and what the prompt gives (27 x 27): the teach-before-test gate needs only its facts
  ...(derive && { derive: true }),
})

/**
 * Place moments on a timeline. Each chip's `at` is a secret and names its fact. graded: false is practice (the true
 * spots draw after you place them, nothing counts); graded steps live in an era check.
 */
export const timeline = (id, pathStepId, era, prompt, { unit = 'year', range, chips, tolerance, graded = false, title = 'Place it on the timeline' }) => ({
  ...base(id, pathStepId, era, 'timeline', title, 'when', prompt),
  unit, range: [...range], chips: chips.map((c) => ({ ...c })), ...(tolerance && { tolerance }), graded,
})

/**
 * Assemble the flow: slots joined by fixed arrows, a piece for each (its slot a secret) and decoys that fit nowhere.
 * Each slot's caption is a secret too: it shows once the flow is checked.
 */
export const pipeline = (id, pathStepId, era, prompt, { slots, pieces, decoys = [], factId, graded = true, title = 'Assemble the flow' }) => ({
  ...base(id, pathStepId, era, 'pipeline', title, 'flow', prompt),
  slots: slots.map((s) => ({ ...s })), pieces: [...pieces.map((p) => ({ ...p })), ...decoyPieces(decoys)], factId, graded,
})

/** Private reflection; toRetro: the learner may carry it into the course's retro as a starter card of their own. */
export const reflect = (id, pathStepId, era, prompt, { toRetro = false } = {}) => ({
  id, pathStepId, era, kind: 'reflect', title: 'Reflect', interactionId: id, teaches: 'reflect', prompt, maxChars: 600, private: true, ...(toRetro && { toRetro: true }),
})

// ---- era-check questions of the new graded kinds (a check step's questions; their keys go to the key store) --------

// factIds: the other facts a question rests on beyond its factId (a choice to rule out, the second half of a flow): the
// room draws them and the gate checks them, as it does each chip's, piece's, card's and match pair's factId.
// derive: true marks a question whose answer is worked out from what the course taught (27 x 27, ln 65, a deadline a
// month on), not a date or number it states: the teach-before-test gate (course-teach.mjs) then needs only its facts
// taught before it, never the answer itself written out.

/** A graded timeline question: { type: 'place' }, each chip's true spot from its fact. */
export const placeQuestion = (prompt, { unit = 'year', range, chips, tolerance = { full: 0, half: 1 }, explain, factId, factIds, derive = false }) => ({
  type: 'place', teaches: 'when', prompt, unit, range: [...range], chips: chips.map((c) => ({ ...c })), tolerance: { ...tolerance }, explain, factId, ...(factIds && { factIds: [...factIds] }), ...(derive && { derive: true }),
})

/** A graded estimate question: { type: 'estimate' }, one marker. */
export const estimateQuestion = (prompt, { scale = 'linear', range, unit, format, answer, tolerance, explain, factId, factIds, derive = false }) => ({
  type: 'estimate', teaches: 'how-much', prompt, scale, range: [...range], unit, ...(format && { format }), mode: 'point', answer, ...(tolerance && { tolerance: { ...tolerance } }), explain, factId, ...(factIds && { factIds: [...factIds] }), ...(derive && { derive: true }),
})

/** A graded tree question: { type: 'tree' }, a root, parents (given, each with an id), and cards each under its parent's id. */
export const treeQuestion = (prompt, { root, parents, cards, explain, factId, factIds }) => ({
  type: 'tree', teaches: 'is-a', prompt, root, parents: parents.map((p) => ({ ...p })), cards: cards.map((c) => ({ ...c })), explain, factId, ...(factIds && { factIds: [...factIds] }),
})

/** A graded pipeline question: { type: 'slot' }, each slot's piece and caption. */
export const slotQuestion = (prompt, { slots, pieces, decoys = [], explain, factId, factIds }) => ({
  type: 'slot', teaches: 'flow', prompt, slots: slots.map((s) => ({ ...s })), pieces: [...pieces.map((p) => ({ ...p })), ...decoyPieces(decoys)], explain, factId, ...(factIds && { factIds: [...factIds] }),
})

/** Every fact id a step or question rests on: its own factId (and factIds), and each chip's, piece's, card's or match pair's. */
export function factIdsOf(item) {
  return [item?.factId, ...(item?.factIds || []), ...(item?.chips || []).map((c) => c.factId), ...(item?.pieces || []).map((p) => p.factId), ...(item?.cards || []).map((c) => c.factId), ...(item?.pairs || []).map((p) => p.factId)].filter(Boolean)
}

/** Throws when a step or question names a fact the course does not hold (source discipline: no unsourced truth). */
export function assertSourced(items, facts, where) {
  const known = new Set(facts.map((f) => f.id))
  for (const item of items) for (const id of factIdsOf(item)) if (!known.has(id)) throw new Error(`${where}: ${item.id || item.prompt} rests on ${id}, which is not a fact of the course`)
}
