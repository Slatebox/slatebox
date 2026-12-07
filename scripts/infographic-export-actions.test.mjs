// The infographic export actions through the one action contract (docs/infographics-contract.md §8):
// infographics.export (export_infographic, POST /api/v1/slates/{shareId}/infographic/export),
// infographics.sendToCanva (send_infographic_to_canva, POST .../infographic/canva) and the Export
// menu's infographics.fonts (a Meteor method only). A token that may read the slate gets a download
// address; the PPTX it downloads is the editable file; a slate that is not an infographic is said.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/infographic-export-actions.test.mjs
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import express from 'express'
import { mountHttp } from '../web/app/server/actions/http.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { buildContract } from '../web/app/server/actions/contract.mjs'
import { buildClientManifest } from '../web/app/server/actions/client-render.mjs'
import { createIdempotencyStore } from '../web/app/server/actions/idempotency.mjs'
import { principalFromToken, principalFromUser } from '../web/app/server/actions/principal.mjs'
import { createApiTokenService } from '../web/app/server/api-token-core.mjs'
import { createExportFiles, exportParentActive, mountExportFiles } from '../web/app/server/actions/export-files.mjs'
import { viewParentActive } from '../web/app/server/mcp/slate-view.mjs'
import { createExportLane } from '../web/app/server/common/slate-export.mjs'
import { ACTION_AUDIT } from '../web/app/server/audit/action-specs.mjs'
import { setCanvaHandoff } from '../web/app/server/infographics/export.mjs'
import { ACTIONS, PERSON_ACTIONS } from '../web/app/imports/api/common/infographics/contract.mjs'
import { memoryDriverCollection, memoryMeteorCollection } from './action-test-stores.mjs'
import { sampleSlate } from './fixtures-infographic-export.mjs'

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])
let world

function makeWorld() {
  const users = memoryMeteorCollection('user')
  users.docs.push({ _id: 'owner' }, { _id: 'stranger' })
  const tokens = memoryMeteorCollection('token')
  const grants = memoryMeteorCollection('grant')
  const infographic = { _id: 'slate-ig', userId: 'owner', revision: 1, lastSaved: Date.UTC(2026, 11, 2), ...sampleSlate() }
  infographic.shareId = 'Info1'
  infographic.options.isPrivate = true
  const plain = { _id: 'slate-2', shareId: 'Plain1', userId: 'owner', revision: 1, options: { name: 'Plain', isPrivate: true }, nodes: [] }
  const slates = [infographic, plain]
  const service = createApiTokenService({
    apiTokens: tokens,
    users,
    slates: { findOneAsync: async ({ shareId }) => slates.find((s) => s.shareId === shareId) ?? null },
    slateAccess: grants,
    now: () => 5000,
  })
  const fileRows = memoryDriverCollection()
  const exportFiles = createExportFiles({
    collection: fileRows,
    now: () => 10_000,
    parentActive: exportParentActive({ tokenActive: viewParentActive({ apiTokens: tokens, users }), users }),
    canRead: async (userId, shareId) => (await service.authorizeTokenForSlate({ _id: null, userId, name: null }, shareId, false)).authorized,
  })
  const deps = {
    apiTokens: service,
    authorizeTokenForSlate: service.authorizeTokenForSlate,
    appOrigin: () => 'https://app.example',
    exportFiles,
    loadUser: (userId) => users.findOneAsync({ _id: userId }),
    exportLane: createExportLane(),
    renderSvgToPng: async () => ({ png: PNG, width: 10, height: 10 }),
  }
  const registry = createAppRegistry({ deps, infographics: true, now: () => 3000, idempotency: createIdempotencyStore({ collection: memoryDriverCollection(), now: () => 3000 }) })
  const mint = (scopes = ['slates:read'], userId = 'owner') => service.createApiToken({ userId, name: 'Agent', scopes })
  return { registry, service, mint, exportFiles, fileRows }
}

beforeEach(() => {
  world = makeWorld()
  setCanvaHandoff(null)
})

async function serve(t) {
  const server = express()
  mountHttp(server, world.registry, { express, authenticate: async (req) => principalFromToken(await world.service.authenticateApiRequest(req)) })
  mountExportFiles(server, world.exportFiles)
  const listening = server.listen(0, '127.0.0.1')
  await new Promise((resolve) => listening.once('listening', resolve))
  t.after(() => new Promise((resolve) => listening.close(resolve)))
  const base = `http://127.0.0.1:${listening.address().port}`
  return async (path, token, body) => {
    const response = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { ...(token && { authorization: `Bearer ${token}` }), ...(body && { 'content-type': 'application/json' }) }, ...(body && { body: JSON.stringify(body) }) })
    const type = response.headers.get('content-type') || ''
    return { status: response.status, headers: response.headers, body: type.includes('json') ? await response.json() : Buffer.from(await response.arrayBuffer()) }
  }
}

test('the actions are declared as the contract names them: route, tool, owner\'s kind; the font step is a Meteor method only', () => {
  const contract = buildContract(world.registry)
  for (const id of ['infographics.export']) {
    const [, kind, route, tool] = ACTIONS[id]
    const action = world.registry.get(id)
    assert.equal(action.kind, kind)
    assert.equal(`${action.mounts.http.method} /api/v1${action.mounts.http.path}`, route)
    assert.equal(action.tool.name, tool)
    assert.ok(action.changesNoSlate, `${id} changes no slate`)
    assert.ok(JSON.stringify(contract).includes(tool))
  }
  // Send to Canva writes into the person's own Canva: a Meteor method for the person only, never an agent's tool
  const canva = world.registry.get('infographics.sendToCanva')
  assert.equal(canva.kind, PERSON_ACTIONS['infographics.sendToCanva'][1])
  assert.deepEqual(canva.principals, ['person'])
  assert.ok(!canva.mounts.http, 'no HTTP route')
  assert.ok(!canva.tool, 'no MCP tool')
  assert.ok(!JSON.stringify(contract).includes('send_infographic_to_canva'))
  assert.ok(canva.changesNoSlate)
  assert.equal(canva.openWorld, true, 'it reaches Canva')
  const fonts = world.registry.get('infographics.fonts')
  assert.equal(fonts.mounts.http, null)
  assert.equal(fonts.kind, 'read')
  // Exports' toolset: in the exec client, outside its description budget (like export_slate).
  const manifest = buildClientManifest(world.registry)
  assert.ok(JSON.stringify(manifest).includes('infographics'))
  assert.equal(ACTION_AUDIT['infographics.export'], undefined, 'the audit is on the definition')
})

test('export_infographic: pptx makes a file (201) with a download address; the file is the editable PPTX, an attachment', async (t) => {
  const call = await serve(t)
  const { token } = await world.mint()
  const res = await call('/api/v1/slates/Info1/infographic/export', token, { format: 'pptx' })
  assert.equal(res.status, 201, JSON.stringify(res.body))
  assert.equal(res.body.fileName, 'Plans-that-stay-current.pptx')
  assert.equal(res.body.width, 1080)
  assert.ok(res.body.warnings.some((w) => /no source and no OK yet: 6 h/.test(w)))
  const file = await call(new URL(res.body.url).pathname)
  assert.equal(file.status, 200)
  assert.equal(file.body.subarray(0, 2).toString(), 'PK')
  assert.equal(file.headers.get('content-type'), 'application/vnd.openxmlformats-officedocument.presentationml.presentation')
  assert.match(file.headers.get('content-disposition'), /attachment/)
  const png = await call('/api/v1/slates/Info1/infographic/export', token, { format: 'png', scale: 4 })
  assert.equal(png.status, 201, JSON.stringify(png.body))
  assert.equal(png.body.scale, 4)
})

test('any slate exports (an empty one has nothing to draw), a stranger and a bad format are refused', async (t) => {
  const call = await serve(t)
  const { token } = await world.mint()
  const plain = await call('/api/v1/slates/Plain1/infographic/export', token, { format: 'pptx' })
  assert.equal(plain.status, 422)
  assert.equal(plain.body.error?.code ?? plain.body.code, 'no_frame')
  const { token: strangers } = await world.mint(['slates:read'], 'stranger')
  assert.ok([403, 404].includes((await call('/api/v1/slates/Info1/infographic/export', strangers, { format: 'pptx' })).status))
  assert.equal((await call('/api/v1/slates/Info1/infographic/export', token, { format: 'gif' })).status, 400)
})

test('Send to Canva (the person, from Slatebox): needsConnect with the download when Canva is not there; the design link when it is; never an agent', async (t) => {
  const call = await serve(t)
  const { token } = await world.mint()
  assert.equal((await call('/api/v1/slates/Info1/infographic/canva', token, { target: 'design' })).status, 404, 'no route for tokens')
  const person = principalFromUser({ _id: 'owner' }, ['slates:read'])
  const send = async (input) => {
    const out = await world.registry.run(person, 'infographics.sendToCanva', { shareId: 'Info1', ...input })
    return out?.body ?? out
  }
  setCanvaHandoff(null)
  const off = await send({ target: 'design' })
  assert.equal(off.needsConnect, true)
  assert.equal(off.label, 'Send to Canva')
  assert.match(off.download.url, /\/exports\/[A-Za-z0-9_-]{43}\/Plans-that-stay-current\.pptx$/)
  assert.equal((await call(new URL(off.download.url).pathname)).status, 200, 'Canva (or the person) can fetch it')
  setCanvaHandoff(async ({ target, url, file }) => ({ url: `https://www.canva.com/design/D1/view?from=${target}&bytes=${file.bytes.length > 0}`, editUrl: 'https://www.canva.com/design/D1/edit', name: url.split('/').pop() }))
  const sent = await send({})
  assert.equal(sent.url, 'https://www.canva.com/design/D1/view?from=design&bytes=true')
  assert.equal(sent.returnUrl, 'https://app.example/canvas/Info1')
  const graphic = await send({ target: 'graphic', svg: '<svg xmlns="http://www.w3.org/2000/svg"/>' })
  assert.equal(graphic.label, 'Send to Canva as a graphic')
  await assert.rejects(send({ target: 'design', svg: '<svg/>' }), (e) => e.status === 400)
  await assert.rejects(send({ target: 'graphic', svg: '<svg><script/></svg>' }), (e) => e.status === 400)
  // an agent with read access to the slate cannot write into the person's Canva
  const agent = { kind: 'agent', userId: 'owner', tokenId: 't1', tokenName: 'An agent', scopes: ['slates:read'] }
  await assert.rejects(world.registry.run(agent, 'infographics.sendToCanva', { shareId: 'Info1' }), (e) => [401, 403].includes(e.status))
  setCanvaHandoff(null)
})

test('the Export menu\'s font subsets: open-license theme fonts only, for a person who may read the slate', async () => {
  const person = principalFromUser({ _id: 'owner' }, ['slates:read'])
  const out = await world.registry.run(person, 'infographics.fonts', { shareId: 'Info1', fonts: [{ family: 'Inter', weight: 700, style: 'normal', characters: 'AB' }] })
  const body = out?.body ?? out
  assert.equal(body.fonts.length, 1)
  assert.equal(body.fonts[0].family, 'Inter')
  assert.ok(body.fonts[0].woff2Base64.length > 100)
  await assert.rejects(world.registry.run(person, 'infographics.fonts', { shareId: 'Info1', fonts: [{ family: 'Comic Sans', weight: 400, style: 'normal', characters: 'a' }] }), (e) => e.status === 400)
})
