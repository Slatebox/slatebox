// GET /api/v1/client.json (agent parity, 2026-11-30): a server says which methods a token may call on it, and their
// typed MCP tools, enterprise actions included where they run (recipes, integrations, Google), so the published
// slatebox-mcp package and the slatebox CLI reach them, not only what their release carried. Public, like
// openapi.json; data only. Every method the server serves passes the package's own checks (none is dropped), and
// what is never bound (token management, exec itself, recipe grants) is never served.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/served-client.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { buildClientManifest } from '../web/app/server/actions/client-render.mjs'
import { recipeActions } from '../enterprise/server/recipes/actions.mjs'
import { githubAppActions } from '../enterprise/server/recipes/vendors/github/actions.mjs'
import { connectorActions, integrationActions } from '../enterprise/server/actions.mjs'
import { googleActions } from '../enterprise/server/google/actions.mjs'
import { serve } from './action-test-stores.mjs'
import { defaultGenerated, withServedClient } from '../packages/slatebox-mcp/src/generated.js'
import { createClient } from '../packages/slatebox-mcp/src/client/index.js'

const none = () => ({})
const enterprise = () => [...recipeActions(none), ...githubAppActions(() => null), ...connectorActions(none), ...integrationActions(none), ...googleActions(none)]

test('a server serves its own exec client: every bound action, enterprise ones too, with their typed tools, to anyone', async (t) => {
  const registry = createAppRegistry({ extraActions: enterprise() })
  const call = await serve(t, registry, async () => null)
  const answer = await call('/api/v1/client.json')
  assert.equal(answer.status, 200)
  assert.equal(answer.headers.get('cache-control'), 'no-store')
  const names = answer.body.methods.map((method) => method.name)
  assert.deepEqual(names, buildClientManifest(registry).methods.map((method) => method.name))
  for (const id of ['recipes.draft', 'recipes.create', 'recipes.update', 'recipes.activate', 'recipes.pause', 'recipes.run', 'recipes.hooks.add', 'integrations.list', 'smartComponents.draft'])
    assert.ok(names.includes(id), id)
  for (const never of ['apiTokens.create', 'exec.run', 'recipes.grant', 'recipes.decideWrite', 'recipes.pauseMine'])
    assert.equal(names.includes(never), false, never)
  assert.ok(answer.body.typed.some((tool) => tool.method === 'recipes.create'), 'a typed tool for each')
  // the package takes every one of them: the server's routes pass its checks
  const merged = withServedClient(defaultGenerated(), answer.body)
  assert.deepEqual([...merged.methods.keys()], names)
  assert.equal(merged.tools.typed.length, answer.body.typed.length)
  const client = createClient({ baseUrl: 'https://slatebox.example', token: 'sbx_t', generated: merged, fetch: async () => new Response('{}') })
  assert.equal(typeof client.recipes.update, 'function')
  // a server without enterprise code serves the app's own: no recipes
  const plain = await serve(t, createAppRegistry(), async () => null)
  assert.equal((await plain('/api/v1/client.json')).body.methods.some((method) => method.name.startsWith('recipes.')), false)
})
