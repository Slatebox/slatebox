// What AppC's infographics actions share (docs/infographics-contract.md §8): the service they run through
// (deps.infographics, server/infographics/meteor.js), the record read and check, the refusals as API problems, and
// the inputs and outputs every one of them names the same way.
import { ActionError, problem } from '../errors.mjs'
import { currentAIAction } from '../../metering/context.mjs'
import { CONFIG_DEFAULTS, FRAME_IDS, LAYOUTS, THEME_IDS } from '../../../imports/api/common/infographics/contract.mjs'
import { placedNoteIds } from '../../../imports/api/common/infographics/compile.mjs'
import { recordView } from '../../../imports/api/common/infographics/model.mjs'
import { CONTENT_SCHEMA, FACT_SCHEMA } from '../../../imports/api/common/infographics/schema.mjs'
import { InfographicError } from '../../infographics/pipeline.mjs'
import { failedWords, notCharged } from '../../infographics/budget.mjs'
import { landAndSettle, landedOf } from '../../infographics/kept.mjs'

export const TOOLSET = 'infographics'

/**
 * Puts what a run made on a slate, and settles who pays for it (infographics/kept.mjs): the person is charged when it got
 * there, and nobody is when it did not. A preview puts nothing anywhere, so its plan's bill waits for the save.
 * what: { planId } or { bill }, with shareId (null: a new slate), mark, and once for a change used one time.
 */
export async function landing(service, principal, ctx, what, land) {
  if (ctx.mode === 'preview' || !service.landing || !(what.planId || what.bill)) return land()
  return landAndSettle(await service.landing({ userId: principal.userId, ...what }), land,
    () => problem(404, 'plan_expired', 'That plan is gone (plans are kept 30 minutes). Plan it again.'))
}

// Still open: the numbers may get their yes, and then the plan is used and paid for. Or there is no plan to speak of.
const NOT_OVER = new Set(['needs_approval', 'plan_expired'])
/**
 * An action's handler whose failures say that nobody was charged, where that is so (metering/when-made.mjs): a refusal in
 * its own words, and an error of ours, which says nothing about itself, in ours. handler(principal, input, ctx, made): it
 * writes what a run made on `made`: { planId } (a kept plan) or { payer: { route, inside } }.
 *
 * A plan it failed with is given back at once, whatever the reason, so nothing is held for it and one message is one
 * failure. Two are not: numbers that wait for a yes, and one whose saving was not answered, which may be on the slate
 * (kept.mjs leaves that to the call tick).
 */
export const sayingUncharged = (failure, handler) => async (principal, input, ctx) => {
  const made = {}
  try {
    return await handler(principal, input, ctx, made)
  } catch (error) {
    throw await saidUncharged(error, failure, { ...made, fresh: input?.shareId === undefined }, ctx.deps.infographics)
  }
}
async function saidUncharged(error, failure, { planId = null, payer = null, fresh }, service) {
  // something was put on the slate with the ids this one was made with: the engine's words are for a program
  if (error?.code === 'id_taken') error = problem(409, 'id_taken', 'The slate changed while this was made, so it was not added. Try again.')
  if (NOT_OVER.has(error?.code)) {
    if (planId && error.code === 'needs_approval') await service?.plans?.refused?.(planId)
    return error
  }
  const landed = landedOf(error)
  const who = error?.unmade || payer || (planId && service?.plans?.payer ? await service.plans.payer(planId).catch(() => null) : null)
  // (one that cannot be given back now comes back with the call tick)
  if (planId && (landed === undefined || landed === 'nothing')) await service?.plans?.drop?.(planId).catch((wrong) => console.error('[infographics] a plan could not be given back yet', wrong.message))
  const words = who && error?.code !== 'needs_facts' ? notCharged(who) : ''
  if (!words && landed !== 'made') return error
  if (landed !== 'made' && (error instanceof ActionError || (error?.status >= 400 && error.status < 500 && typeof error.code === 'string')))
    return problem(error.status, error.code, `${error.message} ${words}`, { details: error.details, retryAfter: error.retryAfter })
  return Object.assign(problem(500, failure.code, failedWords(failure.message.replace(/ Retry with the same key\.$/, ''), { ...who, landed: landed === undefined ? 'nothing' : landed, fresh })), { cause: error })
}
/**
 * The finished page of a plan is on its way to the person, with nothing put on a slate: what that costs them, in words, or ''
 * (infographics/kept.mjs shown). In a request of Ask Slatebox the turn shows it, or not (methods/canvas-conversation.js).
 */
export const shownWords = async (service, planId) => (planId && !insideAsk() ? await service.plans?.shown?.(planId) || '' : '')
/** Whether what runs now is inside a request of Ask Slatebox, which is charged for itself. */
export const insideAsk = () => Boolean(currentAIAction())

/** The service, or 501 where this server has none. */
export function serviceOf(deps) {
  if (!deps.infographics) throw problem(501, 'not_available', 'Infographics are not available on this server.')
  return deps.infographics
}

/** A pipeline refusal as the API's answer; anything else as it is. */
export function asProblem(error) {
  if (error instanceof InfographicError) return problem(error.status, error.code, error.message, error.details !== undefined ? { details: error.details } : undefined)
  // AppA's compiler or AppB's themes not in this build yet (their contract stubs)
  if (/^infographics: .* is not built yet/.test(error?.message || '')) return problem(501, 'not_available', 'Infographics are not ready on this server yet.')
  return error
}

export async function run(fn) {
  try {
    return await fn()
  } catch (error) {
    throw asProblem(error)
  }
}

/**
 * What a slate was built from (options.infographic provenance, v2; a v1 record not yet migrated reads the same), as a
 * view an agent re-lays out from (model.mjs recordView: content, look, where each section is now), or null when it was
 * built from none, or none of its notes are on it any more.
 */
export const recordOf = (slate) => {
  const record = recordView(slate)
  // the record outlives the page it is of (its notes were deleted): laid out from it, that page would be drawn again
  return record && placedNoteIds(slate, record).length ? record : null
}
/** The refusal where recordOf is null: words, or that the page made last was taken off the slate. */
export const noInfographic = (slate, words) => problem(404, 'no_infographic', recordView(slate)
  ? 'The infographic made last was taken off this slate. Change the notes of any other with edit_slate, or make a new one with infographics.create.' : words)

/** The settings in use (config.mjs). */
export const configOf = (service) => (typeof service.config === 'function' ? service.config() : CONFIG_DEFAULTS)

// ---------- schemas ----------

export const frameInput = { type: 'string', enum: [...FRAME_IDS], description: `The page: ${FRAME_IDS.join(', ')} (portrait 1080 x 1350 by default).` }
export const themeInput = { type: 'string', enum: [...THEME_IDS] }
export const layoutInput = { type: 'string', enum: [...LAYOUTS] }
export const approveInput = { type: 'array', maxItems: 40, items: { type: 'string', pattern: '^[A-Za-z0-9_-]{1,64}$' }, description: 'Ids of unsourced facts the person said yes to (only ask them, never decide for them).' }
export const sourcesInput = {
  brief: { type: 'string', minLength: 1, maxLength: 4000, description: 'What the infographic is about, in the person\'s words.' },
  text: { type: 'string', minLength: 1, maxLength: 40000, description: 'Text to make it from (an article, notes, a report).' },
  urls: { type: 'array', maxItems: 3, items: { type: 'string', minLength: 9, maxLength: 2000, pattern: '^https://' }, description: 'Public https pages to make it from (read through the safe reader).' },
  noteIds: { type: 'array', maxItems: 200, items: { type: 'string', minLength: 1, maxLength: 80 }, description: 'With shareId: the selected notes to make it from (else the whole slate when fromSlate is true).' },
  fromSlate: { type: 'boolean', description: 'With shareId and no noteIds: make it from every note on the slate.' },
}
export const contentInput = { ...CONTENT_SCHEMA, description: 'Content you planned yourself (words and fact references only; see infographics.themes for the kinds).' }

const factOut = { ...FACT_SCHEMA, additionalProperties: true }
export const factSheetOutput = {
  type: 'object',
  properties: {
    facts: { type: 'array', items: factOut },
    checks: { type: 'object', description: 'Fact id: why it is unsourced (the person decides whether to use it).' },
    gaps: { type: 'array', items: { type: 'string' } },
    sources: { type: 'array', items: { type: 'object' } },
  },
}
export const costOutput = { type: 'object', properties: { route: { type: 'string' }, micros: { type: 'integer' } } }

/** The facts that need the person's yes, as a person reads them. */
export const askFor = (facts, ids) => facts.filter((f) => ids.includes(f.id)).map((f) => ({ id: f.id, text: f.text, display: f.display }))
