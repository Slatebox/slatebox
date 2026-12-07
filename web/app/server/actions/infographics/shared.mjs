// What AppC's infographics actions share (docs/infographics-contract.md §8): the service they run through
// (deps.infographics, server/infographics/meteor.js), the record read and check, the refusals as API problems, and
// the inputs and outputs every one of them names the same way.
import { problem } from '../errors.mjs'
import { CONFIG_DEFAULTS, FRAME_IDS, LAYOUTS, THEME_IDS } from '../../../imports/api/common/infographics/contract.mjs'
import { recordView } from '../../../imports/api/common/infographics/model.mjs'
import { CONTENT_SCHEMA, FACT_SCHEMA } from '../../../imports/api/common/infographics/schema.mjs'
import { InfographicError } from '../../infographics/pipeline.mjs'

export const TOOLSET = 'infographics'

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
 * view an agent re-lays out from (model.mjs recordView: content, look, where each section is now), or null.
 */
export const recordOf = (slate) => recordView(slate)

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
