// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The library's recipe hooks (web/app/server/library/recipe-hooks.mjs), filled from the running
// recipes service: what a spec must pass to be banked, what a person's recipe becomes as a spec
// (nothing personal: no picks, permissions, hooks or secrets), the facts a reviewer reads (with a dry
// run on fixture samples, enterprise/common/recipes/samples.mjs, never the reviewer's own sign-ins),
// installing an item into a project as a draft that waits for its new owner's own picks, and a
// reviewer's change in words (recipes.draft).
import { PRESET_FIELDS, specIntegrations, stripRecipe, validateSpec } from '/imports/api/common/recipe-spec.mjs'
import { costOf, manifestForSpec, runsPerDay } from '../../recipes/custom/compile.mjs'
import run from '../../recipes/custom/run.mjs'
import { SAMPLE_PICKS, SAMPLE_SESSIONS, SAMPLE_SLATE, SAMPLE_TRIGGERS } from '../../common/recipes/samples.mjs'

const CATEGORY_OF = Object.freeze({ github: 'map', linear: 'plan', slack: 'decide', google: 'track' })

/** A built-in recipe's non-personal preset, from an instance: how it looks and when it runs, never what it reads. */
export function presetOf(manifest, instance) {
  const config = instance.config || {}
  const preset = {}
  for (const key of PRESET_FIELDS) {
    if (key === 'cron' || config[key] === undefined || !manifest.configSchema.properties[key]) continue
    const value = config[key]
    if (['string', 'boolean'].includes(typeof value) || (Array.isArray(value) && value.every((v) => typeof v === 'string'))) preset[key] = structuredClone(value)
  }
  const schedule = (instance.triggers || []).find((t) => t.kind === 'schedule')
  if (schedule?.cron) preset.cron = schedule.cron
  return preset
}

/** What installing a built-in's preset sets: the config fields its settings have, and its schedule when it runs on one. */
export function presetCreate(manifest, preset = {}) {
  const config = Object.fromEntries(Object.entries(preset).filter(([key]) => key !== 'cron' && manifest.configSchema.properties[key]))
  const schedule = preset.cron && manifest.triggers.some((t) => t.kind === 'schedule') ? [{ kind: 'schedule', cron: preset.cron }, ...manifest.triggers.filter((t) => t.kind !== 'schedule' && t.default).map((t) => ({ kind: t.kind, ...(t.event && { event: t.event }) }))] : null
  return { config, ...(schedule && { triggers: schedule }) }
}

/** A recipe built from words run once on fixture samples: what it would keep and post. → { ok, cards?, notes?, wouldPost, problem? } */
export async function sampleRun(spec) {
  const config = Object.fromEntries(Object.entries(spec.slots || {}).map(([name, slot]) => [name, SAMPLE_PICKS[slot.picker] || []]))
  const logs = []
  const ctx = {
    instance: { id: 'sample', name: spec.name, config, cursor: {}, projectId: 'sample', spec },
    run: { id: 'sample', trigger: structuredClone(SAMPLE_TRIGGERS[spec.when?.kind] || SAMPLE_TRIGGERS.manual), mode: 'preview' },
    now: () => Date.UTC(2026, 10, 30, 12),
    vendor: SAMPLE_SESSIONS,
    // The dry run never asks a model: its agent's part is said, not run.
    ai: { json: async () => null },
    slates: { read: async () => structuredClone(SAMPLE_SLATE) },
    quarantine: (v) => v,
    setCursor() {},
    log: (level, code, msg) => logs.push({ level, code, msg }),
    emit() {},
  }
  if (spec.make?.via === 'agent') return { ok: true, agent: true, wouldPost: (spec.write || []).length, note: 'Its agent makes what it keeps; the dry run reads the samples only.' }
  try {
    const out = await run(ctx)
    const [slate] = out.desired.slates
    return { ok: true, cards: (slate.boards || []).reduce((n, b) => n + b.cards.length, 0), notes: slate.graph?.nodes?.length || 0, wouldPost: out.writes.length }
  } catch (error) {
    return { ok: false, problem: String(error?.message || 'It did not run on the samples.').slice(0, 300) }
  }
}

/**
 * deps: { service (createRecipeService), recipeFor }
 * → { validate, snapshot, check, install, refine, changed }
 */
export function libraryRecipeHooks({ service, recipeFor }) {
  function validate(spec) {
    const checked = validateSpec(spec)
    if (!checked.ok) return checked
    if (spec.engine && spec.engine !== 'custom') return recipeFor({ recipeId: spec.engine }) ? checked : { ok: false, problems: [`This server does not carry the recipe ${spec.engine}.`] }
    try {
      manifestForSpec(spec)
      return checked
    } catch (error) {
      return { ok: false, problems: error.problems || [error.message] }
    }
  }
  return {
    validate,
    async snapshot(principal, { instanceId = null, spec = null } = {}) {
      if (!instanceId) return stripRecipe(spec)
      const { recipe } = await service.get(principal, instanceId)
      // Only the person it runs for banks a recipe: a viewer of the project never saves someone else's as their own.
      if (!recipe.mine) throw Object.assign(new Error('Only the person this recipe runs for can save it to the library.'), { status: 403, code: 'not_owner' })
      if (recipe.spec) return stripRecipe(recipe.spec)
      const manifest = recipeFor({ recipeId: recipe.recipeId })?.manifest
      if (!manifest) throw Object.assign(new Error('This server no longer carries this recipe.'), { status: 409, code: 'unknown_recipe' })
      const preset = presetOf(manifest, recipe)
      return stripRecipe({ schema: 'slatebox.recipe/1', engine: manifest.id, name: String(recipe.name || manifest.label).replace(/ · .*$/, '').slice(0, 80), summary: manifest.summary.slice(0, 280), agentName: manifest.agentName, category: CATEGORY_OF[manifest.integration] || 'track', ...(Object.keys(preset).length && { preset }) })
    },
    async check(spec) {
      const checked = validate(spec)
      if (spec.engine && spec.engine !== 'custom') {
        const manifest = recipeFor({ recipeId: spec.engine })?.manifest
        return { builtin: spec.engine, integrations: [manifest?.integration, ...Object.keys(manifest?.needs || {})].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i), scopes: manifest?.needs || {}, writes: (manifest?.writes || []).map((w) => ({ kind: w.kind, mode: 'approve' })), cost: manifest?.cost?.class || null, agent: (manifest?.cost?.tokensPerRun?.[1] || 0) > 0, findings: checked.problems, samples: null }
      }
      let manifest = null
      try { manifest = manifestForSpec(spec) } catch { manifest = null }
      return {
        integrations: specIntegrations(spec), scopes: manifest?.needs || {}, writes: (spec.write || []).map((w) => ({ kind: w.kind, mode: w.mode, to: w.to, text: w.text })),
        // every template it fills in, as written, so the reviewer reads exactly what its cards and slate say
        templates: { ...(spec.make?.cards && { cards: structuredClone(spec.make.cards) }), ...(spec.into?.name && { slateName: spec.into.name }), ...(spec.make?.instruction && { instruction: spec.make.instruction }) },
        trigger: spec.when?.kind || null, runsPerDay: Math.round(runsPerDay(spec) * 10) / 10, cost: costOf(spec).class, agent: spec.make?.via === 'agent',
        findings: checked.problems, samples: checked.ok ? await sampleRun(stripRecipe(spec)) : null,
      }
    },
    async install(principal, { itemId, version, spec, projectId, title }) {
      const clean = stripRecipe(spec)
      if (!clean) throw Object.assign(new Error('That library item holds no recipe.'), { status: 409, code: 'no_board' })
      if (!clean.engine || clean.engine === 'custom') {
        const made = await service.create(principal, projectId, { recipeId: 'custom', spec: clean, partial: true, libraryItemId: itemId, libraryVersion: version, name: title })
        return { instanceId: made.recipe.instanceId, slots: made.slots, missing: made.missing }
      }
      const manifest = recipeFor({ recipeId: clean.engine })?.manifest
      if (!manifest) throw Object.assign(new Error('This server does not carry that recipe.'), { status: 404, code: 'unknown_recipe' })
      const made = await service.create(principal, projectId, { recipeId: clean.engine, ...presetCreate(manifest, clean.preset), partial: true, libraryItemId: itemId, libraryVersion: version, name: title })
      return { instanceId: made.recipe.instanceId, slots: made.slots, missing: made.missing }
    },
    // a reviewer's change, drafted blind: nothing the reviewer connected or keeps goes to the model
    refine: (principal, { spec, message }) => service.draft(principal, { words: message, spec }, { blind: true }),
    changed: async () => {},
  }
}
