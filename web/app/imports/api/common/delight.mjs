// Delight, as data (owner 2026-12-03: "make it super fun and engaging", then "ditto for any smart component that
// captures feedback"). Each kind of smart component that takes a contribution says which of its events celebrate and
// how: an effect on the note that changed (ripple, pulse, glow, shake: the engine's slate.effect), a short sound (off
// until the person turns sounds on), and a burst of confetti over the canvas for a round, a pass or a reveal. A
// component may carry its own `celebrate` map (the same shape) to change or turn off any of them: behavior is data,
// one rulebook. Pure: no DOM; ui/delight plays the plan.
//
// Never says right or wrong before the component itself does: a knowledge check graded at Submit ripples a chip as it
// lands (the same for every answer), and only marks it right (glow) or not (shake) once the server has graded it.

/** Effects on one note (slateboxjs core/effects). */
export const NODE_EFFECTS = Object.freeze(['ripple', 'pulse', 'glow', 'shake'])
/**
 * Effects across several notes (slateboxjs core/effects, round 2): a flow running along a connector, a packet
 * travelling a path of notes, a glow sweeping from the first note to the last. With reduced motion the engine draws one
 * still glow on the end note instead, and stillPlan here says the same.
 */
export const PATH_EFFECTS = Object.freeze(['flow', 'travel', 'sweep'])
/** Sounds (ui/delight/sounds): short tones made in the page, no files. */
export const SOUNDS = Object.freeze(['tick', 'pop', 'chime', 'soft', 'fanfare'])
/** Bursts over the canvas, smallest first. */
export const BURSTS = Object.freeze(['small', 'medium', 'big'])

/**
 * The events each kind of component celebrates. `node`: the effect on the note that changed (a chip, a vote, a
 * card); `lane`: on the lane or column it landed in; `path`: an effect across several notes (PATH_EFFECTS); `sound`;
 * `burst`. Kinds without an entry celebrate nothing.
 *
 * Round 2's interactions (timeline, estimate, spectrum, rank, tree, pipeline) each celebrate in their own way, chosen
 * for what they teach. Every placement ripples the same whatever the answer; only once the component has graded do
 * the right ones glow, sweep or run (and a wrong pipeline slot shake). An estimate never shakes: estimating is not
 * failing, the drift line to the truth does the teaching.
 */
export const DELIGHT_EVENTS = Object.freeze({
  'knowledge-check': Object.freeze({
    drop: { node: 'ripple', lane: 'pulse', sound: 'tick' },
    right: { node: 'glow', sound: 'chime' },
    wrong: { node: 'shake', sound: 'soft' },
    pass: { burst: 'medium', sound: 'fanfare' },
    finish: { burst: 'big', sound: 'fanfare' },
    credential: { burst: 'big', sound: 'fanfare' },
  }),
  // Place on a timeline: a ripple and a tick on each drop; on reveal each chip within tolerance glows in turn, left to
  // right; every chip within the half mark is a medium burst and a chime, every chip exact a big burst and a fanfare.
  timeline: Object.freeze({
    drop: { node: 'ripple', sound: 'tick' },
    close: { node: 'glow' },
    half: { burst: 'medium', sound: 'chime' },
    exact: { burst: 'big', sound: 'fanfare' },
  }),
  // An estimate: a ripple on the marker; within 10% of the truth a small burst; closer than most of the class (the
  // server says so from aggregates) a glow on the marker. No event for way off: nothing shakes.
  estimate: Object.freeze({
    drop: { node: 'ripple', sound: 'tick' },
    near: { burst: 'small', sound: 'pop' },
    closer: { node: 'glow' },
  }),
  // Where do you stand: a ripple on the drop; on a paired spectrum the shift arrow from the earlier answer draws with a
  // pulse on the marker.
  spectrum: Object.freeze({
    drop: { node: 'ripple', sound: 'tick' },
    shift: { node: 'pulse', sound: 'pop' },
  }),
  // Rank: a soft tick when the order changes; once the class order is in, each card where you match the class glows,
  // and the same top pick as the class is a small burst.
  rank: Object.freeze({
    swap: { node: 'ripple', sound: 'tick' },
    agree: { node: 'glow' },
    top: { burst: 'small', sound: 'pop' },
  }),
  // Sort into a tree: a ripple on the drop; graded, each right branch sweeps from the root to its tip, and a whole tree
  // right is a medium burst.
  tree: Object.freeze({
    drop: { node: 'ripple', sound: 'tick' },
    branch: { path: 'sweep' },
    whole: { burst: 'medium', sound: 'chime' },
  }),
  // Assemble the flow: a ripple on the drop; complete and right, a packet travels station to station, then a medium
  // burst; graded, a piece in a wrong slot shakes gently.
  pipeline: Object.freeze({
    drop: { node: 'ripple', sound: 'tick' },
    run: { path: 'travel' },
    complete: { burst: 'medium', sound: 'fanfare' },
    wrong: { node: 'shake', sound: 'soft' },
  }),
  // A course's own moments beyond its boards' answers (a course IS a slate: each board's drop, right and wrong play the
  // knowledge check's): finish / credential when the learner lands on the finale with the course done or a certificate
  // earned, rate when they answer the finale's "Was this worth your time?", pass when every question of a quick
  // recall came back right, or when they reach the end of a course's quick run (course-quick.mjs).
  course: Object.freeze({
    finish: { burst: 'big', sound: 'fanfare' },
    credential: { burst: 'big', sound: 'fanfare' },
    rate: { burst: 'small', sound: 'pop' },
    pass: { burst: 'medium', sound: 'fanfare' },
  }),
  // Feedback outside Learn (owner 2026-12-03: "ditto for any smart component that captures feedback"): every
  // contribution ripples (or pulses) with a tick; a round that closes or a tally that comes in is a medium burst.
  // A dot on a note (the voting bar): a ripple on the note it went on; the reveal is a medium burst.
  vote: Object.freeze({
    cast: { node: 'ripple', sound: 'tick' },
    reveal: { burst: 'medium', sound: 'chime' },
  }),
  // A private idea (the ideas bar): it is not on the slate yet, so a small burst from the Add button and a tick; the
  // reveal, when every idea lands as a note, is a medium burst.
  idea: Object.freeze({
    add: { sound: 'tick', burst: 'small' },
    reveal: { burst: 'medium', sound: 'chime' },
  }),
  // A quick poll: the vote chip ripples where it landed and its column pulses; the class's counts coming in once
  // this person has voted is a medium burst.
  poll: Object.freeze({
    drop: { node: 'ripple', lane: 'pulse', sound: 'tick' },
    tally: { burst: 'medium', sound: 'chime' },
  }),
  // A rating (how sure are you, 1 to 5): the same as a poll.
  rating: Object.freeze({
    drop: { node: 'ripple', lane: 'pulse', sound: 'tick' },
    tally: { burst: 'medium', sound: 'chime' },
  }),
  // A card dropped on a workshop board (a retro, a team board, pros and cons…), once the board kept it.
  'workshop-card': Object.freeze({
    drop: { node: 'ripple', lane: 'pulse', sound: 'tick' },
  }),
  // A phone in the room answered: the question's note on the host's slate pulses (the phone pops on its own page).
  'phone-answer': Object.freeze({
    arrive: { node: 'pulse', sound: 'pop' },
  }),
  // A person's first board lands on the canvas: a glow sweeps across it and a small burst.
  'first-board': Object.freeze({
    landed: { path: 'sweep', burst: 'small', sound: 'chime' },
  }),
})

/**
 * Which delight each catalog component (slateboxjs/catalog, by id) plays when someone contributes to it: a
 * DELIGHT_EVENTS kind, or false for a component that celebrates nothing on purpose (an editor's tool, not a
 * contribution: a plan, a budget, a printable page). Every component that takes a contribution is listed
 * (scripts/learn-check-delight.test.mjs checks the catalog against this).
 */
export const COMPONENT_DELIGHT = Object.freeze({
  'now-next-later': 'workshop-card',
  'pros-cons': 'workshop-card',
  'must-should-could': 'workshop-card',
  'decision-path': 'workshop-card',
  retro: 'workshop-card',
  triage: 'workshop-card',
  'team-board': 'workshop-card',
  'sort-evidence': 'workshop-card',
  'discovery-tree': 'workshop-card',
  'break-down-problem': 'workshop-card',
  'incident-review': 'workshop-card',
  'impact-effort': 'workshop-card',
  'reorg-sandbox': 'workshop-card',
  'goals-owners': 'workshop-card',
  'sales-pipeline': 'workshop-card',
  'quick-poll': 'poll',
  'confidence-scale': 'rating',
  predict: 'knowledge-check',
  reflect: 'knowledge-check',
  'graded-sort': 'knowledge-check',
  timeline: 'timeline',
  estimate: 'estimate',
  spectrum: 'spectrum',
  rank: 'rank',
  tree: 'tree',
  pipeline: 'pipeline',
  // an editor's tools, not a contribution: moving a date, a hire or money is planning, not feedback
  'launch-plan': false,
  'customer-go-live': false,
  'hiring-plan': false,
  budget: false,
  'printable-page': false,
})

/**
 * The workshop kinds (a model's `workshop.kind`) of the components above that celebrate nothing: a launch plan
 * (and a customer go-live), a hiring plan, a budget, a printable page (a grid).
 */
export const QUIET_BOARD_KINDS = Object.freeze(['launch-plan', 'hiring-plan', 'budget', 'grid'])

/** What a card placed on a workshop board of this kind plays: 'workshop-card', or null for a quiet board. */
export const workshopDelightKind = (workshopKind) => (QUIET_BOARD_KINDS.includes(workshopKind) ? null : 'workshop-card')

/** Kinds whose drop plays on the chip and its column (a ripple and a pulse), as the knowledge check's does. */
export const LANE_DROP_KINDS = Object.freeze(['knowledge-check', 'poll', 'rating'])

/** The catalog edits that are someone's contribution (a card placed, nested, scored, a value set, a tile placed). */
export const CONTRIBUTION_EDITS = Object.freeze(['move_card', 'nest_card', 'place_card', 'set_value', 'score_card', 'place_tile'])

/**
 * Whether a board change is a card placed by a person (a drag or a Move to): a card that went somewhere, never a
 * rename, a rule edit, or a card turned into a note and back.
 */
export function isPlacement(change) {
  if (!change || typeof change !== 'object' || !change.cardId) return false
  if (change.rename || change.edits || change.cardToNote || change.noteToCard) return false
  return Boolean(change.laneId || change.parentId || Number.isFinite(change.at))
}

const pick = (value, allowed) => (typeof value === 'string' && allowed.includes(value) ? value : null)

/** A component's own `celebrate` map, read: only known events and known effects; null turns an event off. */
export function readCelebrate(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {}
  const out = {}
  for (const [event, plan] of Object.entries(input).slice(0, 16)) {
    if (!/^[a-z][a-z-]{0,23}$/.test(event)) continue
    if (plan === null || plan === false) { out[event] = null; continue }
    if (!plan || typeof plan !== 'object') continue
    const path = pick(plan.path, PATH_EFFECTS)
    out[event] = { node: pick(plan.node, NODE_EFFECTS), lane: pick(plan.lane, NODE_EFFECTS), ...(path && { path }), sound: pick(plan.sound, SOUNDS), burst: pick(plan.burst, BURSTS) }
  }
  return out
}

/**
 * What one event of one kind of component plays: { node, lane, sound, burst } (each null when it plays none), or null
 * when the event celebrates nothing. `declared`: the component's own celebrate map, which wins over the kind's.
 */
export function delightFor(kind, event, declared = null) {
  const own = readCelebrate(declared)
  if (Object.prototype.hasOwnProperty.call(own, event)) return own[event] && (own[event].node || own[event].lane || own[event].path || own[event].sound || own[event].burst) ? own[event] : null
  const plan = DELIGHT_EVENTS[kind]?.[event]
  return plan ? { node: plan.node ?? null, lane: plan.lane ?? null, ...(plan.path && { path: plan.path }), sound: plan.sound ?? null, burst: plan.burst ?? null } : null
}

/**
 * Whether a graded attempt passed: at or over the step's pass mark (a percentage), or every point when there is none.
 */
export function attemptPassed({ score, max, passMark = null } = {}) {
  if (!Number.isFinite(score) || !Number.isFinite(max) || max <= 0) return false
  if (Number.isFinite(passMark) && passMark > 0) return (score / max) * 100 >= passMark
  return score >= max
}

/**
 * What a graded attempt celebrates, in order: one `right` or `wrong` per placed chip of the question shown (from its
 * marks), then `credential` (a certificate earned just now), `pass`, or nothing. Chips are named by their card id.
 */
export function gradedDelight(attempt, { qid = null, passMark = null } = {}) {
  if (attempt?.state !== 'submitted' || !Array.isArray(attempt.perQuestion)) return { marks: [], finale: null }
  const question = attempt.perQuestion.find((item) => item.qid === qid) ?? null
  const marks = Object.entries(question?.marks ?? {}).map(([cardId, right]) => ({ cardId, event: right ? 'right' : 'wrong' }))
  const finale = attempt.credential?.verifyUrl ? 'credential' : attemptPassed({ score: attempt.score, max: attempt.max, passMark }) ? 'pass' : null
  return { marks, finale }
}

/**
 * The finale's event when the learner lands on it: 'credential' (a certificate earned: its verify address is there),
 * 'finish' (every required step done), or null (steps left: nothing to celebrate yet).
 */
export function finaleDelightEvent(progress) {
  if (!progress || typeof progress !== 'object') return null
  if (progress.complete && progress.credential?.verifyUrl) return 'credential'
  return progress.complete ? 'finish' : null
}

/**
 * A quick recall's event once its last question is answered (courses.recallAnswer's round): 'pass' when every
 * question came back right, else null (each board's own right or wrong has played already).
 */
export function recallDelight(round) {
  if (!round?.done) return null
  return Number.isFinite(round.score) && round.max > 0 && round.score === round.max ? 'pass' : null
}

// ---- round 2 interactions: what each moment plays -----------------------------------------------------------------
//
// A moment is a list of beats, each { event, delay (ms after the moment), cards: [card ids] for a note effect, path:
// [card ids] for a path effect }. The host plays each beat's plan (delightFor) on the cards' notes. Pure: the host
// reads the learner's own answer (their QuizResponse) and the board, and passes what the server graded.

/** Round 2 kinds with their own delight. Every other answerable board plays the knowledge check's. */
export const INTERACTION_DELIGHT_KINDS = Object.freeze(['timeline', 'estimate', 'spectrum', 'rank', 'tree', 'pipeline'])
const AXIS_KIND = Object.freeze({ place: 'timeline', estimate: 'estimate', spectrum: 'spectrum' })
/** Gaps between beats that play one after another, in ms. */
export const BEAT_MS = Object.freeze({ chip: 140, branch: 260, shake: 120, travel: 1800, finale: 220 })
/** An estimate within this share of the truth earns its small burst. */
export const NEAR_SHARE = 0.1

const isPlain = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const arr = (value) => (Array.isArray(value) ? value : [])

/** Which kind's delight a board plays: a round 2 kind (by its shape), a poll or a rating, else 'knowledge-check'. */
export function delightKindOf(board) {
  if (!isPlain(board)) return 'knowledge-check'
  if (board.kind === 'axis' && AXIS_KIND[board.axis?.mode]) return AXIS_KIND[board.axis.mode]
  if (isPlain(board.rank)) return 'rank'
  if (board.kind === 'nest' && board.nest?.layout === 'tree') return 'tree'
  if (board.quiz && arr(board.lanes).some((lane) => isPlain(lane?.station))) return 'pipeline'
  // a board whose class shares only show (a tally rule) and that grades nothing: a poll, or a rating on a 1-to-5 scale
  const rules = arr(board.behaviour?.rules)
  if (board.quiz && rules.some((rule) => rule?.kind === 'tally') && !rules.some((rule) => rule?.kind === 'answer')) {
    const asked = arr(board.quiz.questions).flatMap((q) => arr(q?.lanes))
    return asked.length && asked.every((id) => /^level-\d+$/.test(String(id))) ? 'rating' : 'poll'
  }
  return 'knowledge-check'
}

/**
 * A placement's moment, the same for every answer (nothing here knows the key): a ripple on the card that landed, and
 * for a ranking a tick when the order changed. `change` { cardId, orderChanged? }.
 */
export function dropDelight(kind, change = {}) {
  const cards = change?.cardId ? [change.cardId] : []
  if (kind === 'rank') return change?.orderChanged === false ? [] : [{ event: 'swap', delay: 0, cards, path: null }]
  return [{ event: 'drop', delay: 0, cards, path: null }]
}

// The flow order of a pipeline's slots: from the slot no arrow points to, along each station's next (a loop starts at
// its first slot), then any slot the arrows never reached.
function slotRun(board) {
  const named = new Set(arr(board?.quiz?.questions).flatMap((q) => arr(q?.lanes)))
  const slots = arr(board?.lanes).filter((lane) => named.has(lane?.id) && isPlain(lane.station))
  const ids = slots.map((lane) => lane.id)
  const pointed = new Set(slots.flatMap((lane) => arr(lane.station.next)))
  const start = ids.find((id) => !pointed.has(id)) ?? ids[0]
  const run = []
  const walk = (id) => {
    if (!id || run.includes(id) || !ids.includes(id)) return
    run.push(id)
    walk(arr(slots.find((lane) => lane.id === id).station.next).find((next) => ids.includes(next)))
  }
  walk(start)
  // a loop's packet comes back to where it started (the engine's pipelineRun does the same)
  const last = slots.find((lane) => lane.id === run[run.length - 1])
  const loops = run.length > 1 && arr(last?.station?.next).includes(run[0])
  return [...run, ...ids.filter((id) => !run.includes(id)), ...(loops ? [run[0]] : [])]
}

/**
 * What a moment needs to know of the learner's own answer, from the board and their response (QuizResponse): chip
 * values (timeline, estimate, spectrum), each card's parent (the board's fixed cards, then theirs), the pieces in flow
 * order (null for an empty slot), their ranking.
 */
export function delightContext(board, response = null) {
  const cards = arr(board?.cards)
  const at = response?.t === 'values' && isPlain(response.at) ? { ...response.at } : Object.fromEntries(cards.filter((c) => Number.isFinite(c?.at)).map((c) => [c.id, c.at]))
  const ranges = response?.t === 'ranges' && isPlain(response.ranges ?? response.at) ? { ...(response.ranges ?? response.at) } : {}
  const parent = Object.fromEntries(cards.filter((c) => c?.id).map((c) => [c.id, c.parentId ?? null]))
  if (response?.t === 'parents' && isPlain(response.parent)) Object.assign(parent, response.parent)
  const placements = response?.t === 'placements' ? arr(response.placements) : cards.map((c) => ({ cardId: c.id, laneId: c.laneId, index: c.order }))
  const run = slotRun(board).map((slot) => placements.find((p) => p?.laneId === slot)?.cardId ?? null)
  const rankLane = board?.rank?.lane
  const ranked = placements.filter((p) => rankLane && p?.laneId === rankLane).sort((a, b) => (Number(a.index) || 0) - (Number(b.index) || 0) || String(a.index ?? '').localeCompare(String(b.index ?? '')))
  const order = response?.t === 'order' ? arr(response.order) : ranked.map((p) => p.cardId)
  return { at, ranges, parent, run, order }
}

// A tree's branches root to tip (a tip: a card nothing sits under), by the parent map.
function branches(parent) {
  const ids = Object.keys(parent)
  const hasKids = new Set(Object.values(parent).filter(Boolean))
  const up = (id, seen = []) => (!id || seen.includes(id) ? seen : up(parent[id], [...seen, id]))
  return ids.filter((id) => !hasKids.has(id) && parent[id]).map((tip) => up(tip).reverse())
}

/**
 * A graded answer's moment, from the server's grade of the question shown (`result`: { marks, truth?, correct?,
 * partial? }) and the learner's own answer (`context`, delightContext; an estimate also takes `closerThanMost`, which
 * the server works out from aggregates). Nothing plays without a grade: a learner never hears right or wrong before
 * the component has decided. → { beats, say }
 */
export function gradedInteractionDelight(kind, result, context = {}) {
  if (!isPlain(result) || !isPlain(result.marks)) return { beats: [], say: null }
  const { marks } = result
  const beats = []
  const beat = (event, delay, cards = [], path = null) => beats.push({ event, delay, cards, path })
  switch (kind) {
    case 'timeline': {
      const close = result.truth?.t === 'values' && isPlain(result.truth.close) ? result.truth.close : null
      const chips = Object.keys(close ?? marks)
      const near = (id) => (close ? close[id] === 'full' || close[id] === 'half' : marks[id] === true)
      const x = (id) => (Number.isFinite(context.at?.[id]) ? context.at[id] : result.truth?.at?.[id] ?? 0)
      const glowing = chips.filter(near).sort((a, b) => x(a) - x(b))
      glowing.forEach((id, i) => beat('close', i * BEAT_MS.chip, [id]))
      const end = glowing.length * BEAT_MS.chip + BEAT_MS.finale
      if (chips.length && close && chips.every((id) => close[id] === 'full')) beat('exact', end)
      else if (chips.length && glowing.length === chips.length) beat('half', end)
      break
    }
    case 'estimate': {
      const truth = result.truth?.t === 'values' ? result.truth.at?.guess : undefined
      const guess = context.at?.guess
      const range = context.ranges?.guess
      const inside = Array.isArray(range) && Number.isFinite(truth) && truth >= range[0] && truth <= range[1]
      const near = Number.isFinite(truth) && Number.isFinite(guess) && Math.abs(guess - truth) <= Math.abs(truth) * NEAR_SHARE
      if (near || (inside && result.truth?.close?.guess === 'full')) beat('near', 0)
      if (context.closerThanMost === true) beat('closer', 0, ['guess'])
      break
    }
    case 'tree': {
      const placed = new Set(Object.keys(marks))
      const right = (id) => !placed.has(id) || marks[id] === true
      const lit = branches(context.parent ?? {}).filter((line) => line.some((id) => placed.has(id)) && line.every(right))
      lit.forEach((line, i) => beat('branch', i * BEAT_MS.branch, [], line))
      if (placed.size && [...placed].every((id) => marks[id] === true)) beat('whole', lit.length * BEAT_MS.branch + BEAT_MS.finale)
      break
    }
    case 'pipeline': {
      const run = arr(context.run)
      const wrong = Object.keys(marks).filter((id) => marks[id] !== true)
      const complete = run.length > 0 && run.every(Boolean)
      if (complete && !wrong.length && run.every((id) => marks[id] === true)) {
        beat('run', 0, [], run)
        beat('complete', BEAT_MS.travel)
      }
      wrong.forEach((id, i) => beat('wrong', i * BEAT_MS.shake, [id]))
      break
    }
    default:
  }
  return { beats, say: null }
}

/**
 * An ungraded reveal's moment: a ranking once the class order is in (`classOrder`, never before the learner ranked:
 * the server's rule), a paired spectrum once the learner answered (`earlier`: their own earlier answer). → { beats, say }
 */
export function revealDelight(kind, context = {}) {
  if (kind === 'rank') {
    const yours = arr(context.order)
    const theirs = arr(context.classOrder)
    // only a finished ranking (its top n full, or every item ranked: `need`) is compared, as the engine shows the class
    // order only then; a half-done ranking would lock in a reveal of the first card alone
    const need = Number.isInteger(context.need) && context.need > 0 ? context.need : 1
    if (yours.length < need || !theirs.length) return { beats: [], say: null }
    const same = yours.filter((id, i) => theirs[i] === id)
    const beats = same.map((id, i) => ({ event: 'agree', delay: i * BEAT_MS.chip, cards: [id], path: null }))
    const agree = yours[0] === theirs[0]
    if (agree) beats.push({ event: 'top', delay: same.length * BEAT_MS.chip + BEAT_MS.finale, cards: [], path: null })
    return { beats, say: agree ? 'You and the class agree on the top pick.' : null }
  }
  if (kind === 'spectrum' && isPlain(context.earlier) && Number.isFinite(context.earlier.me)) return { beats: [{ event: 'shift', delay: 0, cards: ['me'], path: null }], say: null }
  return { beats: [], say: null }
}

/**
 * Fewer answers than this and there is no class order to compare with: with a class of two, "where you match the class"
 * would show one other person's ranking (slateboxjs rankLimits.minClass).
 */
export const RANK_MIN_CLASS = 3
/** The class's ranking from a rank tally ({ as: 'rank', points, n }: Borda points by card), most points first. */
export const classOrderOf = (tally) => (tally?.as === 'rank' && isPlain(tally.points) && Number(tally.n) >= RANK_MIN_CLASS ? Object.entries(tally.points).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([id]) => id) : [])

/**
 * A ranking's class view from learn.tally's answer ({ componentId, as: 'rank', tally: { as: 'rank', points, n }, total }:
 * the engine's Workshop.tally one level in), or from the tally itself: the class order, and, while fewer than
 * RANK_MIN_CLASS have ranked (the order would show one other person's), the words that say when it shows. Nothing for
 * any other tally.
 */
export function rankClassOf(answer) {
  const tally = isPlain(answer?.tally) ? answer.tally : answer
  if (tally?.as !== 'rank') return { order: [], wait: '' }
  const order = classOrderOf(tally)
  if (order.length) return { order, wait: '' }
  const n = Math.max(1, Math.round(Number(tally.n) || 0))
  return { order, wait: `You are one of the first to rank this. The class order shows here once ${RANK_MIN_CLASS} people have ranked (${n} so far).` }
}

/** How many cards a learner's ranking holds once it is finished: the board's top n, else every card it ranks. */
export function rankNeed(board) {
  if (!isPlain(board?.rank)) return 0
  if (Number.isInteger(board.rank.top) && board.rank.top > 0) return board.rank.top
  const asked = arr(board.quiz?.questions).flatMap((q) => arr(q?.cards))
  return asked.length || arr(board.cards).filter((card) => card?.laneId === board.rank.lane || card?.laneId === board.quiz?.tray).length
}

/** The color of a still, neutral outline: the ripple's soft blue (slateboxjs EFFECT_COLORS), never right's green. */
export const STILL_COLOR = '#2d6cdf'

/**
 * A plan with reduced motion asked for: a still outline instead of any motion. A ripple or pulse becomes a still
 * outline in the ripple's neutral blue ('still': it says nothing about right or wrong, as the ripple did not); a glow
 * stays a glow; a sweep or travel becomes one glow on its path's end note (they only ever play on a right answer); a
 * shake becomes nothing (a still outline would read as right: the grade's own words say it). Sounds stay; a burst is
 * the kit's calm, still "well done".
 */
export function stillPlan(plan) {
  if (!plan) return null
  const still = (effect) => {
    if (effect === 'glow') return 'glow'
    return effect === 'ripple' || effect === 'pulse' ? 'still' : null
  }
  const out = { node: still(plan.node), lane: still(plan.lane), sound: plan.sound ?? null, burst: plan.burst ?? null, ...(plan.path && plan.path !== 'flow' && { pathEnd: 'glow' }), ...(plan.path === 'flow' && { pathEnd: 'still' }) }
  return out.node || out.lane || out.pathEnd || out.sound || out.burst ? out : null
}
