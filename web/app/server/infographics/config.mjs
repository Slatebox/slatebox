// The infographic settings (docs/infographics-contract.md §5.1): CONFIG_DEFAULTS, overridden by the operator's
// settings.infographics and then by the administrator's value in AI control (stored, wins). Never a constant at a
// call site: the hero cap, the fix rounds, the smallest text, the most sections and facts all come from here.
// Pure.
import { CONFIG_DEFAULTS } from '../../imports/api/common/infographics/contract.mjs'

// Each value's bounds: a value outside them (or not a whole number) is ignored and the one below it stands.
const BOUNDS = Object.freeze({
  heroRegenerations: [0, 20],
  critiqueRounds: [0, 4],
  minTextSize: [8, 24],
  maxSections: [2, 12],
  maxFacts: [4, 40],
  factsMaxTokens: [500, 16000],
  planMaxTokens: [500, 16000],
  critiqueMaxTokens: [200, 4000],
})

const pick = (layer, out, from) => {
  if (!layer || typeof layer !== 'object') return
  for (const [key, [min, max]] of Object.entries(BOUNDS)) {
    const value = layer[key]
    if (value === undefined || value === null) continue
    if (Number.isInteger(value) && value >= min && value <= max) out[key] = value
    else console.warn(`infographics: ${from}.${key} is a whole number from ${min} to ${max}; ${JSON.stringify(value)} is ignored`)
  }
}

/** settings: Meteor.settings (its infographics), stored: AI control's infographics values or null. → the values in use. */
export function infographicsConfig(settings = {}, stored = null) {
  const out = { ...CONFIG_DEFAULTS }
  pick(settings?.infographics, out, 'settings.infographics')
  pick(stored, out, 'AI control')
  // the hero picture: on unless the operator turns it off (it still needs an image model bound in AI control)
  out.heroOn = settings?.infographics?.hero !== false && stored?.hero !== false
  return Object.freeze(out)
}
