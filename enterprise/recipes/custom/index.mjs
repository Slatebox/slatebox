// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Recipes built from words: one engine that runs any spec that checks (slatebox.recipe/1,
// web/app/imports/api/common/recipe-spec.mjs). compile(spec) answers what the runtime needs for one
// instance: its manifest (compile.mjs), the run (run.mjs), how vendor events find it (matchFor), the
// slates it watches (watchSlates).
import { manifestForSpec, matchForSpec, watchSlatesForSpec } from './compile.mjs'
import { manifest } from './manifest.mjs'
import run from './run.mjs'

export function compile(spec) {
  const compiled = manifestForSpec(spec)
  return Object.freeze({
    manifest: compiled,
    run,
    matchFor: (config) => matchForSpec(spec, config),
    watchSlates: (config) => watchSlatesForSpec(spec, config),
  })
}

export default Object.freeze({ manifest, run, compile })
