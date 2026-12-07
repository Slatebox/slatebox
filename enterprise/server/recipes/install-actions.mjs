// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// recipes.install.*: the install wizard's Meteor methods (install.mjs), for the signed-in person in the
// app only: never a token, a script or MCP (no HTTP mount, so never bound into the exec client). Each
// refuses with recipes_off where recipes are off. Agents add recipes with recipes.create as before.
import { defineAction } from '/server/actions/registry.mjs'
import { obj, open, repoSyncInput } from './schemas.mjs'

const INSTALL_ID = { type: 'string', pattern: '^[A-Za-z0-9_-]{22,64}$' }
const people = { toolset: 'recipes', principals: ['person'], mounts: { ddp: true } }
const write = { kind: 'write', idempotency: 'optional', changesNoSlate: true }
const STORED = 'the recipes service records the draft it makes and its turning on (recipe.created, recipe.updated, recipe.enabled: enterprise/server/recipes/service.mjs); the setup itself is the person\'s own record, gone 7 days after its last change'
// repoSync and syncSeen: the Sync to GitHub step (patch.repoSync, patch.syncSeen on recipes.install.set)
const view = open({ installId: { type: 'string' }, plan: { type: 'array', items: { type: 'object' } }, step: { type: ['string', 'null'] }, repoSync: { type: ['object', 'null'] }, syncSeen: { type: 'boolean' } })

/** The actions, over a getter for the running install service (set at server start). */
export function installActions(install) {
  const call = (fn) => async (principal, input) => ({ status: 200, body: await fn(install(), principal, input) })
  return [
    defineAction({
      ...people,
      ...write,
      id: 'recipes.install.start',
      title: 'Start setting up a recipe',
      description: 'Starts the install wizard for a recipe: key is a built-in recipe (github-architecture), a library item, new (built from words: words, or a drafted spec and what it already picked, config) or pick (choose one); projectId puts it in that project; instanceId finishes a draft. Each person keeps at most 20 setups in progress. → the setup and its steps.',
      scope: 'recipes:write',
      input: obj({
        key: { type: 'string', pattern: '^[A-Za-z0-9_-]{1,120}$' },
        projectId: { type: 'string', pattern: '^[A-Za-z0-9]{1,40}$' },
        words: { type: 'string', maxLength: 2000 },
        spec: { type: 'object' },
        config: { type: 'object' },
        instanceId: { type: 'string', minLength: 1, maxLength: 80 },
        repoSync: repoSyncInput,
      }),
      output: view,
      audit: { inside: STORED },
      handler: call((s, p, i) => s.start(p, i)),
    }),
    // a write: reading it again notes that Connect was shown and ticks what a new connection offers
    defineAction({
      ...people,
      ...write,
      id: 'recipes.install.get',
      title: 'A recipe setup',
      description: 'Your setup in progress: the recipe, its steps and where each stands (connections read again each time; what a new connection offers is ticked by the recipe\'s rules).',
      scope: 'recipes:write',
      input: obj({ installId: INSTALL_ID }, ['installId']),
      output: view,
      audit: { inside: STORED },
      handler: call((s, p, i) => s.get(p, i)),
    }),
    defineAction({
      ...people,
      ...write,
      id: 'recipes.install.set',
      title: 'Change a recipe setup',
      description: 'Changes your setup: recipe (when picking one), where ({ projectId } or { newName }), picks, options, updates, applyAuto, tz. Checked against the recipe.',
      scope: 'recipes:write',
      input: obj({ installId: INSTALL_ID, patch: { type: 'object' } }, ['installId', 'patch']),
      output: view,
      audit: { inside: STORED },
      handler: call((s, p, i) => s.set(p, i)),
    }),
    defineAction({
      ...people,
      ...write,
      id: 'recipes.install.describe',
      title: 'Describe a recipe in words',
      description: 'For a setup built from words: drafts its recipe (recipes.draft), or changes it in words. Uses your agent allowance.',
      scope: 'recipes:write',
      input: obj({ installId: INSTALL_ID, words: { type: 'string', minLength: 1, maxLength: 2000 } }, ['installId', 'words']),
      output: view,
      audit: { inside: STORED },
      handler: call((s, p, i) => s.describe(p, i)),
    }),
    defineAction({
      ...people,
      ...write,
      id: 'recipes.install.preview',
      title: 'Preview a recipe setup',
      description: 'Makes the project (when new) and the draft once, saves the setup\'s settings on it, then shows its first run: nothing saved or posted.',
      scope: 'recipes:write',
      input: obj({ installId: INSTALL_ID }, ['installId']),
      output: view,
      audit: { inside: STORED },
      handler: call((s, p, i) => s.preview(p, i)),
    }),
    defineAction({
      ...people,
      ...write,
      id: 'recipes.install.turnOn',
      title: 'Turn on a recipe setup',
      description: 'Turns the previewed recipe on. applyAuto on: its first run saves directly, one undo per update; off: its first run suggests. A webhook recipe gets its signed address, shown once.',
      scope: 'recipes:write',
      input: obj({ installId: INSTALL_ID }, ['installId']),
      output: view,
      audit: { inside: STORED },
      handler: call((s, p, i) => s.turnOn(p, i)),
    }),
    defineAction({
      ...people,
      ...write,
      id: 'recipes.install.abandon',
      title: 'Leave a recipe setup',
      description: 'Forgets your setup (Cancel). The project its preview made goes with its draft while nothing else is in it; a draft in a project you chose stays there to finish later.',
      scope: 'recipes:write',
      input: obj({ installId: INSTALL_ID }, ['installId']),
      output: open({ abandoned: { type: 'boolean' } }),
      audit: { inside: STORED },
      handler: call((s, p, i) => s.abandon(p, i)),
    }),
  ]
}
