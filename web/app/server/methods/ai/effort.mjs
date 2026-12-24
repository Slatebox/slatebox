// How hard a thinking model thinks where nothing in AI control says so, and what happens when its answer was cut off.
// A thinking model's cap holds its thinking and its answer together (workshop-provider.mjs). Asked with no effort, Muse
// Ember used 14,929 of 16,384 tokens to think and its drawing was cut off (TEST 2026-12-24): the slate stayed empty.
// Pure (scripts/ai-default-effort.test.mjs); req.js reads it for every request.
import { followChain, surfaceForRequest } from '../../ai-control/catalogue.mjs'

/**
 * The effort a part is asked at when neither its binding nor its model's row names one. A part not listed takes the one
 * it follows (catalogue.mjs); reading pictures has none: the model's own default, as before.
 *   low: someone is waiting, and the answer is drawing, choosing or sorting (Ask Slatebox runs at low since 2026-12-07)
 *   medium: a longer piece written once, where a weaker plan costs more than a few seconds
 */
export const DEFAULT_EFFORTS = Object.freeze({
  chat: 'low',
  generation: 'low',
  presentation: 'low',
  shape: 'low',
  infographic: 'low',
  'workshop.draft': 'medium',
  learn: 'medium',
  'recipes.architecture': 'medium',
})

// Models known to take reasoning_effort at these levels: any other is asked as before (some refuse the field).
const THINKS = /(?:^|\/)muse-ember-\d/i
export const takesEffort = (model) => typeof model === 'string' && THINKS.test(model)

/** The effort for one request, or null: what AI control says, else the part's own default on a model that takes one. */
export function effortFor({ said = null, model, surface = null, feature = null }) {
  if (said) return said
  if (!takesEffort(model)) return null
  const at = followChain(surface || (feature && surfaceForRequest(feature)) || '').find((id) => Object.hasOwn(DEFAULT_EFFORTS, id))
  return at ? DEFAULT_EFFORTS[at] : null
}

const DOWN = Object.freeze({ max: 'medium', xhigh: 'medium', high: 'medium', medium: 'low', low: 'minimal' })
/** Less thinking than `effort`, for asking again after a cut answer; null: there is none, the same would be cut again. */
export const lessEffort = (effort, model) => (effort ? DOWN[effort] ?? null : takesEffort(model) ? 'low' : null)

/** Whether an answer stopped at its cap: what it holds is a part of one. */
export const answerCut = (response) => response?.choices?.[0]?.finish_reason === 'length' || response?.stop_reason === 'max_tokens'

/** What an unusable answer was, for the log: figures only, never its words. */
export function unusableAnswer({ message, toolCall, text }) {
  const written = typeof message?.content === 'string' ? message.content : ''
  return { was: toolCall ? 'call' : /<[\w:-]*invoke\s/.test(written) ? 'call as text' : written.trim() ? 'text' : 'nothing', letters: typeof text === 'string' ? text.length : 0 }
}
