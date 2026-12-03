// What the Bindings, Overview and "What a person gets" tabs say, without React (so it is tested
// under node): where a part's model comes from, a route in words ("Meta (Muse) · Muse Ember"), the
// options of a part's one dropdown, and what a Save sends.

/** A route in words: what the provider is and the model's name, or why it cannot answer. */
export function routeText(route) {
  if (!route) return '—'
  if (route.error) return route.error
  if (route.aux) return route.label || 'Built-in image service'
  // the effort it is asked at (the part's binding's, else the model's), so a part bound at its own effort says so
  return `${route.providerLabel || route.provider} · ${route.label || route.model}${route.reasoningEffort ? ` (${route.reasoningEffort} effort)` : ''}${route.imageQuality ? ` (${route.imageQuality} quality)` : ''}`
}

/** Where a part's model comes from, in words. titles: { [surfaceId]: title } */
export function sourceText(resolved, titles = {}) {
  if (!resolved) return ''
  if (resolved.own) return `Their own AI (${resolved.own.label})`
  switch (resolved.source) {
    case 'off-global': return 'AI is off for everyone'
    case 'off': return resolved.disabledBy ? `Turned off (follows ${titles[resolved.disabledBy] || resolved.disabledBy})` : 'Turned off'
    case 'part': return 'Set for this part'
    case 'followed': return `Follows ${titles[resolved.followed] || resolved.followed}`
    case 'stability': return 'Built-in image service'
    case 'default': return 'The default'
    case 'builtin': return 'The built-in default'
    case 'service': return 'The Deepgram key under Services'
    case 'unset': return 'Nothing set'
    default: return resolved.source || ''
  }
}

const VERB = { tools: 'cannot call tools', vision: 'cannot read images', images: 'cannot make images', listen: 'cannot turn speech into text' }
/**
 * Why a model cannot serve a part (its flags miss what the part needs), or null. A listen part takes
 * only a listening model, and a listening model serves nothing else.
 */
export function gapOf(needs = [], model = {}) {
  const caps = model.capabilities || {}
  if (needs.includes('listen')) return caps.listen === true ? null : VERB.listen
  if (caps.listen === true) return 'only turns speech into text'
  const need = needs.find((n) => (n === 'images' ? caps.images !== true : caps[n] === false))
  return need ? VERB[need] : null
}

/**
 * The options of one part's dropdown, grouped by provider: every enabled model, disabled with the
 * reason when it cannot do what the part needs; a provider with no key says so.
 * → [{ provider, label, hasKey, items: [{ value, label, disabled, reason }] }]
 */
export function choiceGroups({ providers = [], models = [], keys = {}, needs = [] }) {
  return providers
    .filter((p) => !p.aux && p.status !== 'archived')
    .map((p) => ({
      provider: p.id, label: p.label, hasKey: Boolean(keys[p.id]),
      items: models.filter((m) => m.provider === p.id && m.status !== 'disabled').map((m) => {
        const reason = gapOf(needs, m)
        return { value: m._id, label: m.label || m.model, disabled: Boolean(reason), reason }
      }),
    }))
    .filter((group) => group.items.length)
}

/**
 * "Use the default (…)": what the default resolves to for this part. surface: a row of
 * ai.bindings.list; rows: every row (for the parent it follows); defaultRoute: ai.control.get's.
 */
export function defaultChoiceText(surface, rows = [], defaultRoute = null) {
  if (surface.surface === 'default') return `Use the built-in default (Meta (Muse) · Muse Ember)`
  if (surface.surface === 'images') return 'Use the default (the built-in image service, Stability)'
  // a listen part never follows a text model: unset, it uses the Deepgram key under Services, if any
  if ((surface.needs || []).includes('listen')) {
    return surface.resolved?.source === 'service' ? 'Use the default (the Deepgram key under Services)' : 'Use the default (nothing: add a Deepgram key under Services, or choose a listening model)'
  }
  const parent = surface.follows && surface.follows !== 'default' ? rows.find((r) => r.surface === surface.follows) : null
  if (parent && parent.binding?.use !== 'default') {
    const route = parent.binding.use === 'off' ? 'turned off' : routeText(parent.resolved?.route)
    return `Use the default (follows ${parent.title}: ${route})`
  }
  if (parent?.resolved?.followed || parent?.resolved?.source === 'followed') return `Use the default (follows ${parent.title}: ${routeText(parent.resolved.route)})`
  return `Use the default (${routeText(defaultRoute)})`
}

/** A row's choice as the dropdown's value: 'default', 'off' or a model id. */
export const choiceValue = (binding) => (!binding || binding.use === 'default' ? 'default' : binding.use === 'off' ? 'off' : binding.model)

/** A row's fallback model as its dropdown's value: a model id, or '' (none). Only a part that uses a model has one. */
export const fallbackValue = (binding) => (binding?.use === 'model' && binding.fallback ? binding.fallback : '')

/** A row's fallback effort as its dropdown's value: an effort, or '' (the fallback model's own). */
export const fallbackEffortValue = (binding) => (binding?.use === 'model' && binding.fallback && binding.fallbackReasoningEffort ? binding.fallbackReasoningEffort : '')

/** The efforts a fallback may be asked at (models.mjs REASONING_EFFORTS). */
export const FALLBACK_EFFORTS = Object.freeze(['minimal', 'low', 'medium', 'high', 'xhigh', 'max'])

/**
 * The options of a part's fallback dropdown: the part's own choices (choiceGroups), less the model it already uses.
 * → the same groups, without that model
 */
export function fallbackGroups(groups = [], chosen = null) {
  return groups.map((g) => ({ ...g, items: g.items.filter((item) => item.value !== chosen) })).filter((g) => g.items.length)
}

/**
 * What a Save sends: only the rows whose choice changed. saved/draft: { [surface]: value }. savedFallback/fallbacks:
 * { [surface]: model id or '' } (a part on a model only). kept: { [surface]: the saved binding }, so a row whose
 * model stays keeps the voice and reasoning effort it was saved with when only its fallback changes.
 * savedFallbackEffort/fallbackEfforts: { [surface]: effort or '' }: the fallback model's own effort for this part
 * (sent only with a fallback).
 */
export function changesOf(saved = {}, draft = {}, savedFallback = {}, fallbacks = {}, kept = {}, savedFallbackEffort = {}, fallbackEfforts = {}) {
  return Object.entries(draft)
    .filter(([surface, value]) => {
      if ((saved[surface] ?? 'default') !== value) return true
      if (value === 'default' || value === 'off') return false
      return (savedFallback[surface] ?? '') !== (fallbacks[surface] ?? '') || (savedFallbackEffort[surface] ?? '') !== (fallbackEfforts[surface] ?? '')
    })
    .map(([surface, value]) => {
      if (value === 'default' || value === 'off') return { surface, use: value }
      const before = kept[surface]
      const same = before?.use === 'model' && before.model === value
      const fallback = fallbacks[surface] && fallbacks[surface] !== value ? fallbacks[surface] : null
      const fallbackEffort = fallback && fallbackEfforts[surface] ? fallbackEfforts[surface] : null
      return {
        surface, use: 'model', model: value,
        ...(same && before.voice && { voice: before.voice }), ...(same && before.reasoningEffort && { reasoningEffort: before.reasoningEffort }), ...(same && before.imageQuality && { imageQuality: before.imageQuality }),
        ...(fallback && { fallback }), ...(fallbackEffort && { fallbackReasoningEffort: fallbackEffort }),
      }
    })
}

/** "If it fails, it asks …": a bound part's fallback in words, for the row's caption. models: snapshot models. */
export function fallbackText(binding, models = []) {
  if (binding?.use !== 'model' || !binding.fallback) return ''
  const model = models.find((m) => m._id === binding.fallback)
  return `If it fails, it asks ${model ? model.label || model.model : binding.fallback}${binding.fallbackReasoningEffort ? ` (${binding.fallbackReasoningEffort} effort)` : ''}`
}
