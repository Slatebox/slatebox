// The projects actions (server/actions/projects-*.mjs) are one surface: a Meteor method, an /api/v1
// route, an exec call, an MCP tool and a CLI command each, with their scopes; the generated contract
// holds all seventeen (restated, project folders 2026-11-30: moving slates between folders, a person's
// view, and Auto-organize's propose, get, apply and undo joined the nine; Learn U1 2026-12-03 added
// adding a library item and listing a project's items by kind); what widens access, deletes
// or keeps an Auto-organize is held in a script; and each runs the projects core through the registry
// with its checks.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { API_TOKEN_SCOPES } from '../web/app/server/api-token-core.mjs'
import { ACTION_AUDIT } from '../web/app/server/audit/action-specs.mjs'
import { tokenPermissions } from '../web/app/imports/api/common/token-permissions.mjs'
import { checkPlacement } from '../web/app/server/projects/place.mjs'
import { projectWorld } from './project-test-stores.mjs'

const generated = (name) => JSON.parse(readFileSync(new URL(`../web/app/server/actions/generated/${name}`, import.meta.url), 'utf8'))

const EXPECTED = {
  'projects.list': ['read', 'projects:read', 'GET /api/v1/projects', 'list_projects'],
  'projects.get': ['read', 'projects:read', 'GET /api/v1/projects/{projectId}', 'get_project'],
  'projects.create': ['write', 'projects:write', 'POST /api/v1/projects', 'create_project'],
  'projects.update': ['write', 'projects:write', 'PATCH /api/v1/projects/{projectId}', 'update_project'],
  'projects.delete': ['write', 'projects:write', 'DELETE /api/v1/projects/{projectId}', 'delete_project'],
  'projects.slates': ['read', 'projects:read', 'GET /api/v1/projects/{projectId}/slates', 'list_project_slates'],
  'projects.moveSlate': ['write', 'projects:write', 'POST /api/v1/slates/{shareId}/project', 'move_slate_to_project'],
  'projects.access': ['read', 'projects:share', 'GET /api/v1/projects/{projectId}/access', 'get_project_sharing'],
  'projects.share': ['write', 'projects:share', 'POST /api/v1/projects/{projectId}/access', 'share_project'],
  'projects.organize.moveSlates': ['write', 'projects:write', 'POST /api/v1/projects/{projectId}/slates/move', 'move_slates'],
  'projects.view.set': ['write', 'projects:write', 'PUT /api/v1/projects/{projectId}/view', 'set_project_view'],
  'projects.organize.propose': ['write', 'projects:write', 'POST /api/v1/projects/{projectId}/organize', 'propose_project_organization'],
  'projects.organize.get': ['read', 'projects:read', 'GET /api/v1/projects/{projectId}/organize', 'get_project_organization'],
  'projects.organize.apply': ['write', 'projects:write', 'POST /api/v1/projects/organize/{proposalId}/apply', 'apply_project_organization'],
  'projects.organize.undo': ['write', 'projects:write', 'POST /api/v1/projects/organize/{proposalId}/undo', 'undo_project_organization'],
  // library items in a project (Learn U1, 2026-12-03): add a copy of one, list what a project holds by kind
  'projects.items.add': ['write', 'projects:write', 'POST /api/v1/projects/{projectId}/items', 'add_library_item_to_project'],
  'projects.items.list': ['read', 'projects:read', 'GET /api/v1/projects/{projectId}/items', 'list_project_items'],
}

test('the contract holds the seventeen projects actions, with their scopes, routes and tools', () => {
  const contract = generated('contract.json')
  const ids = contract.actions.filter((action) => action.id.startsWith('projects.')).map((action) => action.id).sort()
  assert.deepEqual(ids, Object.keys(EXPECTED).sort())
  for (const [id, [kind, scope, route, tool]] of Object.entries(EXPECTED)) {
    const action = contract.actions.find((item) => item.id === id)
    assert.equal(action.readOnly, kind === 'read', id)
    assert.equal(action.scope, scope, id)
    assert.equal(`${action.http.method} ${action.http.path}`, route, id)
    assert.equal(action.tool.name, tool, id)
    assert.deepEqual(action.principals.filter((p) => p !== 'guest'), ['person', 'agent'], id)
  }
  for (const scope of ['projects:read', 'projects:write', 'projects:share']) {
    assert.ok(API_TOKEN_SCOPES.includes(scope), scope)
    assert.ok(contract.scopes.some((item) => (item.scope || item) === scope || item.name === scope), `contract lists ${scope}`)
    assert.ok(tokenPermissions.some((item) => item.scope === scope), `the token form names ${scope}`)
  }
})

test('the exec client and the MCP tools carry the projects methods', () => {
  const client = generated('client.json')
  const names = (manifest) => manifest.methods.map((method) => method.name).filter((name) => name.startsWith('projects.')).sort()
  const methods = names(client)
  assert.deepEqual(methods, Object.keys(EXPECTED).sort())
  const mcp = JSON.parse(readFileSync(new URL('../packages/slatebox-mcp/generated/client.json', import.meta.url), 'utf8'))
  assert.deepEqual(names(mcp), methods, 'the MCP package has the same client')
  assert.match(readFileSync(new URL('../web/app/server/actions/generated/slatebox.d.ts', import.meta.url), 'utf8'), /moveSlate/)
})

test('what widens access is held for a yes; deleting is destructive; every write says what the log keeps', () => {
  const registry = createAppRegistry()
  assert.equal(registry.get('projects.share').confirm, true)
  assert.equal(registry.get('projects.moveSlate').confirm, true)
  assert.equal(registry.get('projects.delete').destructive, true)
  // keeping an Auto-organize, and undoing one, move many slates at once: each is held for a person's
  // yes (review of train 25: an agent undoing a person's reorganize is as silent as keeping one);
  // proposing moves nothing. Proposing costs an agent request and keeping and undoing change many
  // slates: each needs its key, so a retry or a confirmed script never charges or moves twice. Moving
  // slates between folders of one project changes no one's access: not held.
  for (const id of ['projects.organize.apply', 'projects.organize.undo']) assert.equal(registry.get(id).confirm, true, id)
  for (const id of ['projects.organize.propose', 'projects.organize.moveSlates', 'projects.view.set']) assert.equal(registry.get(id).confirm, false, id)
  for (const id of ['projects.organize.propose', 'projects.organize.apply', 'projects.organize.undo']) assert.equal(registry.get(id).idempotency, 'required', id)
  for (const id of ['projects.organize.moveSlates', 'projects.view.set']) assert.equal(registry.get(id).idempotency, 'optional', id)
  assert.deepEqual(registry.get('projects.delete').modes, ['save', 'preview'])
  for (const id of ['projects.create', 'projects.update', 'projects.delete', 'projects.moveSlate', 'projects.share', 'projects.organize.moveSlates', 'projects.organize.apply', 'projects.organize.undo', 'projects.items.add']) {
    assert.ok((ACTION_AUDIT[id] || registry.get(id).audit)?.inside, `${id} is recorded by the projects core`)
  }
  // the existing slate actions take a project
  assert.ok(registry.get('slates.list').input.properties.scope.enum.includes('project'))
  for (const id of ['slates.create', 'slates.importMermaid', 'slates.copy', 'slates.list']) assert.ok(registry.get(id).input.properties.projectId, `${id} takes projectId`)
})

function registryWorld() {
  const w = projectWorld()
  const deps = {
    projects: w.core,
    appOrigin: () => 'https://app.example',
    loadUser: (userId) => w.users.findOne({ _id: userId }),
    placeSlate: (user, projectId, options) => checkPlacement({ access: w.access }, user, projectId, options),
  }
  const built = createAppRegistry({ deps })
  // what the action answered (run gives { status, body, meta })
  const registry = { run: async (...args) => (await built.run(...args)).body }
  const token = (userId, scopes = ['projects:read', 'projects:write', 'projects:share']) => ({ kind: 'agent', userId, tokenId: `tok-${userId}`, tokenName: 't', scopes })
  return { w, registry, token, deps }
}

test('through the registry: a token makes a project and a folder, lists them and its slates', async () => {
  const { w, registry, token } = registryWorld()
  const drive = await registry.run(token('ana'), 'projects.create', { name: 'Platform' })
  assert.equal(drive.mode, 'save')
  const folder = await registry.run(token('ana'), 'projects.create', { name: 'Services', parentId: drive.projectId })
  assert.equal(folder.kind, 'folder')
  const listed = await registry.run(token('ana'), 'projects.list', {})
  assert.deepEqual(listed.projects.map((p) => p.name), ['Platform'])
  const got = await registry.run(token('ana'), 'projects.get', { projectId: folder.projectId })
  assert.deepEqual(got.path.map((p) => p.name), ['Platform'])
  await w.slate('a1', 'ana', folder.projectId)
  const slates = await registry.run(token('ana'), 'projects.slates', { projectId: drive.projectId })
  assert.deepEqual(slates.slates.map((s) => [s.shareId, s.owner, s.url]), [['s-a1', 'you', 'https://app.example/canvas/s-a1']])
})

test('through the registry: scopes are required; a missing role answers 404; the share form is checked first', async () => {
  const { registry, token } = registryWorld()
  await assert.rejects(registry.run(token('ana', ['projects:read']), 'projects.create', { name: 'x' }), { status: 403, code: 'insufficient_scope' })
  const drive = await registry.run(token('ana'), 'projects.create', { name: 'Platform' })
  await assert.rejects(registry.run(token('ben'), 'projects.get', { projectId: drive.projectId }), { status: 404 })
  await assert.rejects(registry.run(token('ana', ['projects:read', 'projects:write']), 'projects.share', { projectId: drive.projectId, userId: 'ben', role: 'viewer' }), { status: 403, code: 'insufficient_scope' })
  await assert.rejects(registry.run(token('ana'), 'projects.share', { projectId: drive.projectId, userId: 'ben' }), { status: 400 })
  await assert.rejects(registry.run(token('ana'), 'projects.share', { projectId: drive.projectId, userId: 'ben', email: 'b@example.com', role: 'viewer' }), { status: 400 })
  await assert.rejects(registry.run(token('ana'), 'projects.share', { projectId: drive.projectId, link: 'viewer', role: 'viewer' }), { status: 400 })
  const shared = await registry.run(token('ana'), 'projects.share', { projectId: drive.projectId, userId: 'ben', role: 'viewer' })
  assert.equal(shared.grants[0].role, 'viewer')
  const access = await registry.run(token('ana'), 'projects.access', { projectId: drive.projectId })
  assert.equal(access.owner.userId, 'ana')
  await assert.rejects(registry.run(token('ana'), 'projects.create', { name: 'x', extra: 1 }), { status: 400 })
})

test('through the registry: move a slate in, preview and delete the project', async () => {
  const { w, registry, token } = registryWorld()
  const drive = await registry.run(token('ana'), 'projects.create', { name: 'Platform' })
  await w.slate('a1', 'ana')
  const moved = await registry.run(token('ana'), 'projects.moveSlate', { shareId: 's-a1', projectId: drive.projectId })
  assert.deepEqual([moved.projectId, moved.moved], [drive.projectId, true])
  const preview = await registry.run(token('ana'), 'projects.delete', { projectId: drive.projectId, mode: 'preview' })
  assert.deepEqual([preview.mode, preview.deleted, preview.deletedSlates], ['preview', false, 1])
  const out = await registry.run(token('ana'), 'projects.moveSlate', { shareId: 's-a1', projectId: null })
  assert.equal(out.projectId, null)
  const done = await registry.run(token('ana'), 'projects.delete', { projectId: drive.projectId })
  assert.deepEqual([done.deleted, done.deletedSlates], [true, 0])
})

test('through the registry: slates.copy into a project needs an editor of it', async () => {
  const { w, registry, token, deps } = registryWorld()
  const drive = await registry.run(token('ana'), 'projects.create', { name: 'Platform' })
  await w.slate('b1', 'ben', null, { options: { name: 'Ben\'s', isPublic: true } })
  const copyDeps = {
    resolveSlateForUser: async (shareId) => ({ slate: await w.slates.findOne({ shareId }), canRead: true, canEdit: false }),
    publishedPresentation: async () => null,
    generateShareId: async () => 'copy1',
    newId: () => 'copy1id',
    saveCore: { create: async ({ row }) => { await w.slates.insertOne(row); return { revision: 1 } } },
  }
  const built2 = createAppRegistry({ deps: { ...deps, ...copyDeps } })
  const registry2 = { run: async (...args) => (await built2.run(...args)).body }
  const scoped = { ...token('cy'), scopes: ['slates:write'] }
  await assert.rejects(registry2.run(scoped, 'slates.copy', { shareId: 's-b1', projectId: drive.projectId }), { status: 404 })
  await registry.run(token('ana'), 'projects.share', { projectId: drive.projectId, userId: 'cy', role: 'editor' })
  const copied = await registry2.run(scoped, 'slates.copy', { shareId: 's-b1', projectId: drive.projectId })
  const row = await w.slates.findOne({ shareId: copied.shareId })
  assert.deepEqual([row.userId, row.projectId, row.orgId], ['cy', drive.projectId, 't1'])
})

test('through the registry: a project\'s owner deletes a slate in it; a manager does not', async () => {
  const { w, registry, token, deps } = registryWorld()
  const drive = await registry.run(token('ana'), 'projects.create', { name: 'Platform' })
  await registry.run(token('ana'), 'projects.share', { projectId: drive.projectId, userId: 'ben', role: 'manager' })
  await w.slate('e1', 'eve', drive.projectId)
  const gone = []
  const built = createAppRegistry({ deps: {
    ...deps,
    authorizeTokenForSlate: async (_token, shareId) => ({ slate: await w.slates.findOne({ shareId }), authorized: true, access: { role: 'EDIT', canEdit: true, isOwner: false } }),
    deleteSlate: async (slate) => gone.push(slate.shareId),
  } })
  const remove = (userId) => built.run({ ...token(userId), scopes: ['slates:delete'] }, 'slates.delete', { shareId: 's-e1' })
  await assert.rejects(remove('ben'), { status: 403 })
  assert.equal((await remove('ana')).body.deleted, true)
  assert.deepEqual(gone, ['s-e1'])
})

test('through the registry: a token moves slates between folders, all or none; a viewer\'s token is refused', async () => {
  const { w, registry, token } = registryWorld()
  const drive = await registry.run(token('ana'), 'projects.create', { name: 'Platform' })
  const folder = await registry.run(token('ana'), 'projects.create', { name: 'Services', parentId: drive.projectId })
  await w.slate('a1', 'ana', drive.projectId)
  await w.slate('a2', 'ana', drive.projectId)
  const moved = await registry.run(token('ana'), 'projects.organize.moveSlates', { projectId: drive.projectId, moves: [{ shareId: 's-a1', projectId: folder.projectId }, { shareId: 's-a2', projectId: folder.projectId }] })
  assert.equal(moved.moved, 2)
  // the Undo: back where they were, only if still where they were put
  const back = await registry.run(token('ana'), 'projects.organize.moveSlates', { projectId: drive.projectId, moves: [{ shareId: 's-a1', projectId: drive.projectId, from: folder.projectId }] })
  assert.equal(back.moved, 1)
  await assert.rejects(registry.run(token('ana', ['projects:read']), 'projects.organize.moveSlates', { projectId: drive.projectId, moves: [{ shareId: 's-a2', projectId: drive.projectId }] }), { status: 403, code: 'insufficient_scope' })
  await registry.run(token('ana'), 'projects.share', { projectId: drive.projectId, userId: 'ben', role: 'viewer' })
  await assert.rejects(registry.run(token('ben'), 'projects.organize.moveSlates', { projectId: drive.projectId, moves: [{ shareId: 's-a2', projectId: drive.projectId }] }),
    (error) => error.status === 403 && error.details.refused[0].code === 'forbidden')
  await assert.rejects(registry.run(token('eve'), 'projects.organize.moveSlates', { projectId: drive.projectId, moves: [{ shareId: 's-a2', projectId: drive.projectId }] }), { status: 404 })
  await assert.rejects(registry.run(token('ana'), 'projects.organize.moveSlates', { projectId: drive.projectId, moves: [] }), { status: 400 })
  // the view a token sets is the person's own
  const view = await registry.run(token('ana'), 'projects.view.set', { projectId: drive.projectId, view: 'list', sort: 'name' })
  assert.deepEqual([view.view, view.sort], ['list', 'name'])
  assert.equal((await registry.run(token('ana'), 'projects.get', { projectId: drive.projectId })).view.view, 'list')
  await assert.rejects(registry.run(token('ana'), 'projects.view.set', { projectId: drive.projectId, view: 'cards' }), { status: 400 })
  // the list sorts by name
  const listed = await registry.run(token('ana'), 'projects.slates', { projectId: drive.projectId, sort: 'name', dir: 'desc' })
  assert.deepEqual(listed.slates.map((s) => s.shareId), ['s-a2', 's-a1'])
})

// Owner, 2026-11-30: agents get more power. Moving up to 100 slates between the folders of one project is
// never held for a person's yes, from a token, exec or MCP alike: who can open a slate does not change.
// (Putting a slate in a project or taking it out, projects.moveSlate, still is.)
test('agent bulk moves: a token moves 100 slates between folders in one call, never held for a yes; 101 is refused', async () => {
  const { w, registry, token } = registryWorld()
  const drive = await registry.run(token('ana'), 'projects.create', { name: 'Platform' })
  const folder = await registry.run(token('ana'), 'projects.create', { name: 'Archive', parentId: drive.projectId })
  for (let i = 0; i < 101; i += 1) await w.slate(`b${i}`, 'ana', drive.projectId)
  const moves = Array.from({ length: 100 }, (_, i) => ({ shareId: `s-b${i}`, projectId: folder.projectId }))
  const moved = await registry.run(token('ana'), 'projects.organize.moveSlates', { projectId: drive.projectId, moves })
  assert.equal(moved.moved, 100)
  assert.equal((await w.slates.find({ projectId: folder.projectId }).toArray()).length, 100)
  await assert.rejects(registry.run(token('ana'), 'projects.organize.moveSlates', { projectId: drive.projectId, moves: [...moves, { shareId: 's-b100', projectId: folder.projectId }] }), { status: 400 })
  // every surface says so: not held in the registry, the agents' client, the OpenAPI document and the MCP tool
  const reg = createAppRegistry()
  assert.equal(reg.get('projects.organize.moveSlates').confirm, false)
  assert.deepEqual(reg.get('projects.organize.moveSlates').principals, ['person', 'agent'])
  assert.equal(reg.get('projects.organize.moveSlates').input.properties.moves.maxItems, 100)
  assert.equal(reg.get('projects.moveSlate').confirm, true, 'in or out of a project changes who can open a slate: still held')
  const find = (o) => {
    if (!o || typeof o !== 'object') return null
    if (o.id === 'projects.organize.moveSlates') return o
    for (const v of Object.values(o)) { const f = find(v); if (f) return f }
    return null
  }
  const entry = find(generated('client.json'))
  assert.equal(entry.confirm, false)
  assert.equal(entry.tool.name, 'move_slates')
  assert.equal(entry.tool.annotations.destructiveHint, false)
  const openapi = generated('openapi.json')
  const op = openapi.paths['/projects/{projectId}/slates/move'].post
  assert.equal(op['x-slatebox'].confirm, false)
  assert.ok(op['x-slatebox'].principals.includes('agent'))
})
