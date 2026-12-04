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
/** Sounds (ui/delight/sounds): short tones made in the page, no files. */
export const SOUNDS = Object.freeze(['tick', 'pop', 'chime', 'soft', 'fanfare'])
/** Bursts over the canvas, smallest first. */
export const BURSTS = Object.freeze(['small', 'medium', 'big'])

/**
 * The events each kind of component celebrates. `node`: the effect on the note that changed (a chip, a vote, a
 * card); `lane`: on the lane or column it landed in; `sound`; `burst`. Kinds without an entry celebrate nothing.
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
  // A course's own moments beyond its boards' answers (a course IS a slate: each board's drop, right and wrong play the
  // knowledge check's): finish / credential when the learner lands on the finale with the course done or a certificate
  // earned, rate when they answer the finale's "Was this worth your time?", pass when every question of a quick
  // recall came back right.
  course: Object.freeze({
    finish: { burst: 'big', sound: 'fanfare' },
    credential: { burst: 'big', sound: 'fanfare' },
    rate: { burst: 'small', sound: 'pop' },
    pass: { burst: 'medium', sound: 'fanfare' },
  }),
})

const pick = (value, allowed) => (typeof value === 'string' && allowed.includes(value) ? value : null)

/** A component's own `celebrate` map, read: only known events and known effects; null turns an event off. */
export function readCelebrate(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {}
  const out = {}
  for (const [event, plan] of Object.entries(input).slice(0, 16)) {
    if (!/^[a-z][a-z-]{0,23}$/.test(event)) continue
    if (plan === null || plan === false) { out[event] = null; continue }
    if (!plan || typeof plan !== 'object') continue
    out[event] = { node: pick(plan.node, NODE_EFFECTS), lane: pick(plan.lane, NODE_EFFECTS), sound: pick(plan.sound, SOUNDS), burst: pick(plan.burst, BURSTS) }
  }
  return out
}

/**
 * What one event of one kind of component plays: { node, lane, sound, burst } (each null when it plays none), or null
 * when the event celebrates nothing. `declared`: the component's own celebrate map, which wins over the kind's.
 */
export function delightFor(kind, event, declared = null) {
  const own = readCelebrate(declared)
  if (Object.prototype.hasOwnProperty.call(own, event)) return own[event] && (own[event].node || own[event].lane || own[event].sound || own[event].burst) ? own[event] : null
  const plan = DELIGHT_EVENTS[kind]?.[event]
  return plan ? { node: plan.node ?? null, lane: plan.lane ?? null, sound: plan.sound ?? null, burst: plan.burst ?? null } : null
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
