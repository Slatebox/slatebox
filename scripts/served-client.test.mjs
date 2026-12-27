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
import { slackActions } from '../enterprise/server/slack/actions.mjs'
import { linearActions } from '../enterprise/server/linear/actions.mjs'
import { miroActions } from '../enterprise/server/miro/actions.mjs'
import { vantaActions } from '../enterprise/server/vanta/actions.mjs'
import { evidenceActions } from '../enterprise/server/evidence/actions.mjs'
import { galleryActions } from '../enterprise/server/gallery-admin.mjs'
import { integrationAppActions } from '../enterprise/server/integration-apps.mjs'
import { liveActions } from '../enterprise/server/live/actions.mjs'
import { serve } from './action-test-stores.mjs'
import { defaultGenerated, withServedClient } from '../packages/slatebox-mcp/src/generated.js'
import { createClient } from '../packages/slatebox-mcp/src/client/index.js'
import { picturesOn } from './pictures-on.mjs'

const none = () => ({})
const enterprise = () => [...recipeActions(none), ...githubAppActions(() => null), ...connectorActions(none), ...integrationActions(none), ...googleActions(none)]

test('a server serves its own exec client: every bound action, enterprise ones too, with their typed tools, to anyone', async (t) => {
  // Restated (the studio's switch, 2026-12-23): what is off on a server is not in its client, so every switch is on here;
  // off, it is the same list without the studio's, and nothing else is missing.
  const studio = process.env.SLATEBOX_DESIGN
  t.after(() => { if (studio === undefined) delete process.env.SLATEBOX_DESIGN; else process.env.SLATEBOX_DESIGN = studio; delete process.env.SLATEBOX_CUTOUT_DIR })
  delete process.env.SLATEBOX_DESIGN
  const without = createAppRegistry({ extraActions: enterprise() })
  const fewer = (await (await serve(t, without, async () => null))('/api/v1/client.json')).body.methods.map((method) => method.name)
  const all = buildClientManifest(without).methods.map((method) => method.name)
  const studios = /^(designs|drawings|fonts|photoLinks|pictures)\.|^slates\.add(Photo|Picture)$/
  assert.deepEqual(fewer, all.filter((name) => !studios.test(name)))
  process.env.SLATEBOX_DESIGN = '1'
  t.after(picturesOn())
  process.env.SLATEBOX_CUTOUT_DIR = '/srv/cutout' // (cutting a photo out is on where its files have a folder, 2026-12-26)
  const registry = createAppRegistry({ extraActions: enterprise(), photoLinks: true })
  const call = await serve(t, registry, async () => null)
  const answer = await call('/api/v1/client.json')
  assert.equal(answer.status, 200)
  assert.equal(answer.headers.get('cache-control'), 'no-store')
  const names = answer.body.methods.map((method) => method.name)
  assert.deepEqual(names, buildClientManifest(registry).methods.map((method) => method.name))
  for (const id of ['recipes.draft', 'recipes.create', 'recipes.update', 'recipes.activate', 'recipes.pause', 'recipes.run', 'recipes.hooks.add', 'integrations.list', 'smartComponents.draft'])
    assert.ok(names.includes(id), id)
  // recipes.pauseMine reaches agents since agent parity 2, and a person's permissions outside Slatebox since
  // 2026-11-30 (recipes.grant, recipes.decideWrite, behind recipes:grant); a team's switch (recipes.team.set) never does
  for (const id of ['recipes.grant', 'recipes.revoke', 'recipes.decideWrite']) assert.ok(names.includes(id), id)
  for (const never of ['apiTokens.create', 'exec.run', 'recipes.team.set', 'recipes.admin.setEnabled'])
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

// Every action the server runs, as enterprise/server/index.js and its recipes and Live add them.
const everything = () => [...enterprise(), ...slackActions(none), ...linearActions(none), ...miroActions(none), ...vantaActions(none), ...evidenceActions(none),
  ...galleryActions(none, none, none), ...integrationAppActions(none), ...liveActions(none)]

test('an action that names agents among its callers has a route a token reaches (no dead agent principal)', () => {
  const registry = createAppRegistry({ extraActions: everything() })
  const dead = registry.list().filter((action) => action.principals.includes('agent') && !action.mounts.http).map((action) => action.id)
  assert.deepEqual(dead, [])
  // the ones that had none: Miro import (status, boards, a board), the vendors' connection status, the compliance tools, the Slack app manifest
  for (const id of ['miro.status', 'miro.boards', 'miro.importBoard', 'slack.status', 'linear.status', 'vanta.status', 'evidence.destinations', 'connectors.apps.slackManifest'])
    assert.ok(registry.get(id).mounts.http, id)
  assert.deepEqual(registry.get('miro.importBoard').mounts.http, { method: 'POST', path: '/slates/miro', operationId: 'importMiroBoard' })
  // a person's own steps stay theirs: connecting, sending, attesting
  for (const id of ['miro.connect', 'slack.connect', 'vanta.send', 'evidence.send', 'evidence.connect'])
    assert.equal(registry.get(id).principals.includes('agent'), false, id)
})

test('an agent imports a Miro board over HTTP as the app does; a connected app (OAuth) never reaches Miro', async (t) => {
  const calls = []
  const service = { status: async (principal) => { calls.push(['status', principal.kind]); return { enabled: true, configured: true, connected: true, status: 'connected', team: 'Acme', scopes: ['boards:read'] } } }
  const registry = createAppRegistry({ extraActions: miroActions(() => service) })
  const agent = { kind: 'agent', userId: 'ana', tokenId: 't1', scopes: ['slates:read'] }
  const call = await serve(t, registry, async () => agent)
  const answer = await call('/api/v1/miro/status', { token: 'sbx_x' })
  assert.equal(answer.status, 200)
  assert.equal(answer.body.connected, true)
  assert.deepEqual(calls, [['status', 'agent']])
  const app = await serve(t, registry, async () => ({ ...agent, oauth: { clientId: 'c1' } }))
  const refused = await app('/api/v1/miro/status', { token: 'sbx_x' })
  assert.equal(refused.status, 403)
  assert.equal(refused.body.error.code, 'connected_app_refused')
  // slates:write to import, refused before Miro is asked
  const denied = await call('/api/v1/slates/miro', { token: 'sbx_x', method: 'POST', body: { board: 'uXjVOab12cd=' } })
  assert.equal(denied.status, 403)
  assert.equal(denied.body.error.code, 'insufficient_scope')
})

// Review fix (agent parity, 2026-11-30): every enterprise-only token scope is needed by some enterprise action, and
// the MIT registry alone needs none of them (so a self-host without the enterprise code never has a dead scope).
test('every enterprise-only scope is needed by the enterprise registry, and by nothing in the MIT core', async () => {
  const { ENTERPRISE_ONLY_SCOPES } = await import('../web/app/server/api-token-core.mjs')
  const withEnterprise = new Set(createAppRegistry({ extraActions: everything() }).neededScopes())
  const core = new Set(createAppRegistry().neededScopes())
  for (const scope of ENTERPRISE_ONLY_SCOPES) {
    assert.ok(withEnterprise.has(scope), `${scope}: needed by an enterprise action`)
    assert.equal(core.has(scope), false, `${scope}: not needed by the MIT core`)
  }
})
