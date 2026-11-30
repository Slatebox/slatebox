// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Which recipe an instance runs: a built-in by its recipeId, or, for a recipe built from words
// (recipeId custom), its own spec compiled (enterprise/recipes/custom): { manifest, run, matchFor,
// watchSlates }. Compiled once per spec (by specHash) and kept for the process. A spec that no longer
// checks answers null, so the runner pauses its instance as it would one whose recipe is gone.
import custom from '../../recipes/custom/index.mjs'
import { specHash } from '/imports/api/common/recipe-spec.mjs'

export const COMPILED_KEPT = 500

/** recipeFor({ recipeId, spec? }) → { manifest, run, ... } | null, over the built-in recipe modules. */
export function createRecipeFor(modules) {
  const byId = new Map(modules.map((m) => [m.manifest.id, m]))
  const compiled = new Map()
  return function recipeFor(instance) {
    const recipeId = instance?.recipeId
    if (recipeId !== custom.manifest.id) return byId.get(recipeId) || null
    if (!instance.spec) return custom
    const hash = instance.specHash || specHash(instance.spec)
    if (!compiled.has(hash)) {
      let entry = null
      try {
        entry = custom.compile(instance.spec)
      } catch {
        entry = null
      }
      if (compiled.size >= COMPILED_KEPT) compiled.delete(compiled.keys().next().value)
      compiled.set(hash, entry)
    }
    return compiled.get(hash)
  }
}

/** Compiles a spec, or throws its problems (SpecError: status 400, code bad_spec, problems[]). */
export const compileSpec = (spec) => custom.compile(spec)
