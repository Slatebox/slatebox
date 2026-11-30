// Where recipes banked in the library (kind 'recipe') meet the code that runs recipes. That code is
// enterprise/ (enterprise/server/recipes), loaded only where it is unlocked and recipes are on; the
// library core (MIT) never imports it. Enterprise fills these at start (enterprise/server/recipes/
// meteor.js through setLibraryRecipes); where it is not running the core takes no recipe (404
// recipes_off) and lists none, so the Recipes filter never shows on such an install.
//
//   validate(spec)  → { ok, problems }  the spec format's check (MIT recipe-spec.mjs validateSpec, plus the
//       engine's own: a custom spec must compile)
//   snapshot(principal, { instanceId?, spec? }) → spec   what a person saves: one of their recipes (its own
//       spec, or which built-in it is with its preset), stripped of every pick, permission, hook and secret
//   check(spec) → { integrations, scopes, writes, trigger, runsPerDay, cost, agent, findings, samples }  the
//       facts a reviewer reads, with a dry run on fixture samples (never the reviewer's own sign-ins)
//   install(principal, { itemId, version, spec, projectId, title }) → { instanceId, slots, missing }  a draft
//       recipe in the person's project, from the item's spec, that waits for their own picks
//   refine(principal, { spec, message }) → { spec, lines, changes, problems }  a reviewer's change in words
//   changed() → called after a decision that changes what the library lists
//   on() → boolean, read synchronously: recipes are on here now (the install switch, the server's)

const hooks = { validate: null, snapshot: null, check: null, install: null, refine: null, changed: null, on: null }

export function setLibraryRecipes(next = {}) {
  for (const key of Object.keys(hooks)) hooks[key] = typeof next[key] === 'function' ? next[key] : null
}

/** The hooks as the core reads them: null when recipes are not running here. */
export const libraryRecipes = () => (hooks.validate && hooks.snapshot && hooks.install && (!hooks.on || hooks.on()) ? hooks : null)
