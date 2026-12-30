// What the growth.own method and the page's error reports count (imports/api/common/own-counts.mjs), as totals by day in growthDays,
// and on Slatebox Cloud as "ever" on the account's own funnel row. Pure: the Meteor glue (meteor.js) hands in the reads and the counters.
import { BROKE_STEP, COPY_STEP, EVER_STEPS, REFUSED_STEP, ownKind } from '../../imports/api/common/own-counts.mjs'

const STEPS = { started: 'video-started', finished: 'video-finished', failed: 'video-failed', copied: COPY_STEP, kept: 'agent-kept', discarded: 'agent-discarded', refused: REFUSED_STEP }
/** A copy is counted while it is this new, once. */
export const COPY_FRESH_MS = 10 * 60_000
const REMEMBERED = 5000

/**
 * on(): whether this server counts. person(userId) → { source, campaign, probe } | null (nobody, a student, Slatebox's own people).
 * copyOf(shareId, userId) → { id, created } of that person's own slate when a presentation came with it, else null.
 * count({ step, kind, source, campaign, probe, headers }) → whether it counted (funnel-core anonymousStep: no account id).
 * ever({ userId, step, kind }): the account's row remembers that it happened, no more (funnel-core ever).
 * → { page({ userId, input, headers }), broke({ userId, how, headers }) }
 */
export function createOwnCounting({ on, person, copyOf, count, ever = async () => {}, now = Date.now }) {
  const counted = new Set()

  async function add({ userId, step, kind, headers, ...rest }) {
    const done = await count({ step, kind, headers, ...rest })
    if (done && userId && !rest.probe && EVER_STEPS.includes(step)) await ever({ userId, step, kind })
    return done
  }

  async function page({ userId, input, headers = {} }) {
    if (!on() || !userId || !input || typeof input !== 'object') return false
    const step = Object.hasOwn(STEPS, input.step) ? STEPS[input.step] : null
    const kind = step ? ownKind(step, input.kind) : null
    if (!kind) return false
    const who = await person(userId)
    if (!who) return false
    const probe = who.probe === true || input.probe === true
    if (step !== COPY_STEP) return add({ userId, step, kind, probe, headers })
    if (typeof input.shareId !== 'string' || !input.shareId || input.shareId.length > 128) return false
    const copy = await copyOf(input.shareId, userId)
    if (!copy || counted.has(copy.id) || !(now() - Number(new Date(copy.created)) < COPY_FRESH_MS)) return false
    if (counted.size >= REMEMBERED) counted.clear()
    counted.add(copy.id)
    return count({ step, kind, source: who.source ?? input.source ?? null, campaign: who.source ? who.campaign : input.campaign ?? null, probe, headers })
  }

  /** A page that broke (server/metrics/page-errors.mjs took its report). Somebody without an account met it too. */
  async function broke({ userId = null, how, headers = {} }) {
    const kind = ownKind(BROKE_STEP, how)
    if (!on() || !kind) return false
    const who = userId ? await person(userId) : {}
    return who ? add({ userId, step: BROKE_STEP, kind, probe: who.probe === true, headers }) : false
  }
  return { page, broke }
}
