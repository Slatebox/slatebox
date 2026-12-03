// Canva on its Connect API (enterprise/server/canva/): one-click connect (OAuth 2.0 with PKCE, Basic
// client auth, tokens sealed in the vault and renewed with Canva's single-use refresh tokens, revoked on
// disconnect), the async jobs Save to Canva and Import from Canva use (design import, asset upload,
// export), polling with a timeout, Canva's refusals in plain words, and the not-set-up state that
// replaces every Connect button with "Canva isn't set up on this server yet". Against a stubbed Canva
// (scripts/canva-fake.mjs): no network.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/canva-connect.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CANVA_ADDRESS, CANVA_LIMITS, CANVA_NOT_SET_UP, CANVA_SCOPES, canvaAuthorizeUrl, canvaName, canvaOnlyFetch, designOf, withCanvaEnv } from '../enterprise/server/canva/canva.mjs'
import { canvaActions } from '../enterprise/server/canva/actions.mjs'
import { createCanvaHandoff } from '../enterprise/server/canva-handoff.mjs'
import { NATIVE_APPS } from '../enterprise/server/native-apps.mjs'
import { APP_PROVIDERS, EDITABLE_PROVIDERS, VENDOR_CONSOLES, createIntegrationApps } from '../enterprise/server/integration-apps.mjs'
import { randomBytes } from 'node:crypto'
import { loadMasterKey } from '../web/app/server/metering/vault.mjs'
import { credentialKind, createAccountRecords } from '../enterprise/server/credential-accounts.mjs'
import { clientIdProblem, SECRET_IN_ID } from '../web/app/imports/api/common/integration-client-ids.mjs'
import { buildTiles, CANVA_NOT_SET_UP as TILE_WORDS } from '../enterprise/common/integrations-overview.mjs'
import { importPickState } from '../enterprise/client/places/place-model.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { BASIC, CLIENT, canvaRig } from './canva-fake.mjs'

const ana = { kind: 'person', userId: 'ana', scopes: ['slates:read', 'slates:write'] }
const PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

// ---------- set up once, by the operator ----------

test('Canva is a native app an admin enters once (client id and secret), never a vendor MCP server', () => {
  assert.equal(NATIVE_APPS.canva.signingSecret, false)
  assert.ok(APP_PROVIDERS.includes('canva'))
  assert.match(VENDOR_CONSOLES.canva.url, /^https:\/\/www\.canva\.com\/developers\//)
  // Canva's secrets start with cnvca: pasted in the client id field, they are refused with a hint.
  assert.equal(clientIdProblem('canva', 'cnvca_abc123'), SECRET_IN_ID)
  assert.equal(clientIdProblem('canva', 'OC-AZabc123'), null)
  // the environment fallback: both or neither, never over an entered app
  assert.deepEqual(withCanvaEnv({}, { SLATEBOX_CANVA_CLIENT_ID: 'OC-1', SLATEBOX_CANVA_CLIENT_SECRET: 'cnvca_s' }), { canva: { clientId: 'OC-1', clientSecret: 'cnvca_s' } })
  assert.deepEqual(withCanvaEnv({}, { SLATEBOX_CANVA_CLIENT_ID: 'OC-1' }), {})
  assert.deepEqual(withCanvaEnv({ canva: { clientId: 'OC-set' } }, { SLATEBOX_CANVA_CLIENT_ID: 'OC-1', SLATEBOX_CANVA_CLIENT_SECRET: 'x' }).canva.clientId, 'OC-set')
  // the sweep keeps a connected person's Canva sign-in (its own account row), never revokes on doubt
  assert.equal(credentialKind(CANVA_ADDRESS), 'canva')
})

test('Canva\'s app entered in Admin › Integration apps: an OC- client id, its secret sealed, read on the next use with no restart; the environment stays the fallback', async () => {
  assert.ok(EDITABLE_PROVIDERS.includes('canva'), 'an administrator can enter Canva\'s app')
  const docs = new Map()
  const rows = {
    docs,
    get: async (id) => (docs.has(id) ? structuredClone(docs.get(id)) : null),
    all: async () => [...docs.values()].map((doc) => structuredClone(doc)),
    put: async (id, doc) => void docs.set(id, structuredClone({ ...doc, _id: id })),
    remove: async (id) => void docs.delete(id),
  }
  const env = { SLATEBOX_CANVA_CLIENT_ID: 'OC-fromEnv1', SLATEBOX_CANVA_CLIENT_SECRET: 'cnvca_env_secret' }
  const clock = { t: Date.parse('2026-12-03T14:00:00Z') }
  const audited = []
  const master = loadMasterKey({ SLATEBOX_KEY_ENCRYPTION_KEY: randomBytes(32).toString('base64') })
  const store = createIntegrationApps({ rows, master, settingsApps: () => withCanvaEnv({}, env), now: () => clock.t, audit: async (entry) => void audited.push(entry), log: { warn() {} } })
  // nothing entered yet: the environment's app serves
  assert.deepEqual((await store.apps()).canva, { clientId: 'OC-fromEnv1', clientSecret: 'cnvca_env_secret' })
  // a secret pasted in the client id field, or an id of the wrong shape, is refused and nothing is stored
  await assert.rejects(store.set({ actor: { userId: 'root' }, provider: 'canva', clientId: 'cnvca_pasted_secret' }), (error) => error.status === 400 && /Client secret instead/.test(error.message))
  await assert.rejects(store.set({ actor: { userId: 'root' }, provider: 'canva', clientId: 'my-canva-app', clientSecret: 'cnvca_s' }), (error) => error.status === 400 && /starts with OC-/.test(error.message))
  assert.equal(docs.size, 0)
  // entered in Admin: the id as is, the secret sealed (a fingerprint only), audited
  const row = await store.set({ actor: { userId: 'root' }, provider: 'canva', clientId: 'OC-AaI8JyeJc_eN', clientSecret: 'cnvca_admin_secret_0123456789' })
  assert.equal(row.clientId, 'OC-AaI8JyeJc_eN')
  assert.equal(row.source, 'admin')
  assert.match(row.secretFingerprint, /^sha256:/)
  assert.ok(!JSON.stringify(docs.get('canva')).includes('cnvca_admin_secret_0123456789'), 'never stored in the clear')
  assert.equal(audited.at(-1).action, 'connectors.apps.set')
  // the very next use reads it (no restart, no wait for the cache): Admin wins over the environment
  assert.deepEqual((await store.apps()).canva, { clientId: 'OC-AaI8JyeJc_eN', clientSecret: 'cnvca_admin_secret_0123456789' })
  // forgotten in Admin: the environment serves again
  await store.clear({ actor: { userId: 'root' }, provider: 'canva' })
  assert.deepEqual((await store.apps()).canva, { clientId: 'OC-fromEnv1', clientSecret: 'cnvca_env_secret' })
})

test('the sweep keeps a Canva sign-in while its Canva row exists', async () => {
  const has = createAccountRecords({ linear: {}, miro: {}, vanta: {}, evidence: {}, canva: { get: async (id) => (id === 'ana' ? { _id: 'ana' } : null) } })
  assert.equal(await has({ ownerId: 'ana', address: CANVA_ADDRESS }), true)
  assert.equal(await has({ ownerId: 'bo', address: CANVA_ADDRESS }), false)
})

// ---------- connecting: OAuth 2.0 with PKCE ----------

test('Connect opens Canva\'s own page with PKCE (S256), the five scopes and our callback', async () => {
  const rig = await canvaRig({ connected: false })
  const started = await rig.service.connect(ana)
  assert.equal(started.authHost, 'www.canva.com')
  const [args] = rig.started
  assert.equal(args.kind, 'canva')
  assert.equal(args.pkce, true, 'the verifier is sealed on the flow and handed back to finishInstall')
  assert.deepEqual(args.scopes, [...CANVA_SCOPES])
  const url = new URL(args.authorize('state1', 'https://app.slatebox.com/connectors/oauth/callback', 'C'.repeat(43)))
  assert.equal(url.origin + url.pathname, 'https://www.canva.com/api/oauth/authorize')
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    response_type: 'code', client_id: CLIENT.clientId, redirect_uri: 'https://app.slatebox.com/connectors/oauth/callback', state: 'state1',
    scope: 'design:content:read design:content:write design:meta:read asset:read asset:write', code_challenge: 'C'.repeat(43), code_challenge_method: 'S256',
  })
  // Canva wants %20 between scopes
  assert.match(canvaAuthorizeUrl({ clientId: 'x', state: 's', redirectUri: 'r', challenge: 'c' }), /scope=design%3Acontent%3Aread%20design/)
  // a guest is asked to save their account first
  await assert.rejects(rig.service.connect({ kind: 'guest', userId: 'g' }), { code: 'sign_in' })
})

test('the code is exchanged with the verifier and Basic client auth; tokens are sealed, never kept in the clear', async () => {
  const rig = await canvaRig({ connected: false })
  const done = await rig.service.finishInstall({ userId: 'ana', redirectUri: 'https://app.example/connectors/oauth/callback' }, 'CODE1', { verifier: 'v'.repeat(43) })
  assert.deepEqual(done, { host: 'www.canva.com' })
  const exchange = rig.requests.find((r) => r.path === '/rest/v1/oauth/token')
  assert.equal(exchange.headers.authorization, BASIC)
  const params = new URLSearchParams(exchange.body)
  assert.equal(params.get('grant_type'), 'authorization_code')
  assert.equal(params.get('code_verifier'), 'v'.repeat(43))
  assert.equal(params.get('redirect_uri'), 'https://app.example/connectors/oauth/callback')
  assert.equal(params.get('client_secret'), null, 'the secret goes in the Basic header only')
  assert.equal(params.get('resource'), null)
  // the person's Canva row: who they are there, never a token
  const row = rig.accounts.get('ana')
  assert.deepEqual([row.status, row.canvaUserId, row.teamId], ['active', 'UAbc1', 'TAbc1'])
  assert.ok(!JSON.stringify(row).includes('AT1') && !JSON.stringify(row).includes('RT1'))
  assert.equal(await rig.vault.tokenFor('ana', CANVA_ADDRESS), 'AT1')
  assert.deepEqual(rig.audits.map((a) => a.action), ['canva.connected'])
  const status = await rig.service.status(ana)
  assert.deepEqual([status.configured, status.connected, status.status], [true, true, 'active'])
  assert.ok(!JSON.stringify(status).includes('AT1'))
})

test('a sign-in without the verifier, a refused code, too few or too many scopes: refused in plain words, the grant handed back', async () => {
  const rig = await canvaRig({ connected: false })
  await assert.rejects(rig.service.finishInstall({ userId: 'ana', redirectUri: 'r' }, 'CODE1', {}), { code: 'unverified' })
  await assert.rejects(rig.service.finishInstall({ userId: 'ana', redirectUri: 'r' }, 'WRONG', { verifier: 'v'.repeat(43) }), { code: 'token_failed', message: /didn't finish/ })
  const narrow = await canvaRig({ connected: false, scope: 'design:meta:read' })
  await assert.rejects(narrow.service.finishInstall({ userId: 'ana', redirectUri: 'r' }, 'CODE1', { verifier: 'v'.repeat(43) }), { code: 'scope_missing' })
  assert.equal(narrow.state.revoked.length, 1, 'handed back at Canva')
  assert.equal(narrow.accounts.get('ana'), undefined)
  // Without asset:read Canva would take an upload but never say how it went: handed back too.
  const noRead = await canvaRig({ connected: false, scope: CANVA_SCOPES.filter((s) => s !== 'asset:read').join(' ') })
  await assert.rejects(noRead.service.finishInstall({ userId: 'ana', redirectUri: 'r' }, 'CODE1', { verifier: 'v'.repeat(43) }), { code: 'scope_missing' })
  assert.equal(noRead.state.revoked.length, 1)
  const wide = await canvaRig({ connected: false, scope: `${CANVA_SCOPES.join(' ')} folder:write` })
  await assert.rejects(wide.service.finishInstall({ userId: 'ana', redirectUri: 'r' }, 'CODE1', { verifier: 'v'.repeat(43) }), { code: 'scope_wrong' })
  assert.equal(wide.state.revoked.length, 1)
})

test('an expired access token is renewed once with the single-use refresh token; a refresh Canva refuses asks to connect again', async () => {
  const rig = await canvaRig({ expireOnce: true })
  const listed = await rig.service.designs(ana)
  assert.equal(listed.designs.length, 2)
  const refresh = rig.requests.find((r) => r.path === '/rest/v1/oauth/token')
  assert.equal(new URLSearchParams(refresh.body).get('grant_type'), 'refresh_token')
  assert.equal(new URLSearchParams(refresh.body).get('refresh_token'), 'RT1')
  assert.equal(refresh.headers.authorization, BASIC)
  assert.equal(await rig.vault.tokenFor('ana', CANVA_ADDRESS), 'AT2', 'the new pair replaces the old')
  // RT1 is spent: Canva refuses it, the grant is over, and the person is told to connect again
  rig.state.tokens.clear()
  rig.state.refreshes.clear()
  await assert.rejects(rig.service.designs(ana), { status: 409, code: 'needs_sign_in', message: /connect again/ })
  assert.equal(rig.accounts.get('ana').status, 'needs_sign_in')
  assert.equal((await rig.service.placeState('ana')), 'connect')
})

test('Disconnect ends the grant at Canva (Basic auth) and forgets it', async () => {
  const rig = await canvaRig()
  const out = await rig.service.disconnect(ana)
  assert.equal(out.disconnected, true)
  const revokes = rig.requests.filter((r) => r.path === '/rest/v1/oauth/revoke')
  assert.ok(revokes.length >= 1)
  assert.ok(revokes.every((r) => r.headers.authorization === BASIC))
  assert.ok(rig.state.revoked.includes('RT1') || rig.state.revoked.includes('AT1'))
  assert.equal(rig.accounts.get('ana'), undefined)
  assert.equal(await rig.vault.tokenFor('ana', CANVA_ADDRESS).catch(() => null), null)
  assert.equal((await rig.service.status(ana)).connected, false)
})

// ---------- not set up on this server ----------

test('without the Canva integration: configured false, every place says so, and nothing reaches Canva', async () => {
  const rig = await canvaRig({ app: null, connected: false })
  const status = await rig.service.status(ana)
  assert.deepEqual([status.configured, status.connected, status.message], [false, false, CANVA_NOT_SET_UP])
  assert.equal(CANVA_NOT_SET_UP, 'Canva isn\'t set up on this server yet.')
  assert.equal(await rig.service.placeState('ana'), 'unset')
  await assert.rejects(rig.service.connect(ana), { code: 'not_configured', message: /isn't set up on this server yet/ })
  await assert.rejects(rig.service.designs(ana), { status: 409, code: 'not_configured' })
  assert.deepEqual(await createCanvaHandoff(() => rig.service)({ principal: ana, target: 'design', title: 'T', file: { bytes: Buffer.from('PK'), mimeType: PPTX_MIME } }), { needsConnect: true, reason: 'not_configured' })
  assert.equal(rig.requests.length, 0)
  // a secret without the vault's key is not set up either (it could never be sealed)
  // the Integrations page: the Canva tile says so, for members too, and offers no Connect
  for (const isAdmin of [true, false]) {
    const tiles = buildTiles({ canva: { enabled: true, configured: false, connected: false }, isAdmin })
    const tile = tiles.tiles.find((t) => t.id === 'canva')
    assert.ok(tile, `shown (isAdmin ${isAdmin})`)
    assert.equal(tile.status, 'unset')
    assert.equal(tile.caption, TILE_WORDS)
    assert.equal(tile.primaryAction, null, 'no Connect button')
  }
  // the Import picker: the words, no Connect
  assert.deepEqual(importPickState({ connected: false, status: 'not_configured', message: CANVA_NOT_SET_UP, designs: [] }), { kind: 'unset', message: CANVA_NOT_SET_UP, again: false, items: [] })
})

test('the Canva tile: Connect when set up, Connected after, Connect again when the grant ended', () => {
  const tile = (canva) => buildTiles({ canva: { enabled: true, configured: true, ...canva } }).tiles.find((t) => t.id === 'canva')
  assert.deepEqual(tile({ connected: false }).primaryAction, { label: 'Connect', kind: 'canva' })
  assert.equal(tile({ connected: true, status: 'active' }).status, 'connected')
  assert.equal(tile({ connected: false, status: 'needs_sign_in' }).fix.kind, 'canva')
  assert.equal(buildTiles({ canva: null }).tiles.some((t) => t.id === 'canva'), false, 'no tile where enterprise code is off')
})

// ---------- Save to Canva: the design import job and the asset upload job ----------

test('a design: the PowerPoint file is sent as the body with Import-Metadata, the job polled until Canva says success', async () => {
  const rig = await canvaRig({ rounds: 2 })
  const pptx = Buffer.from('PK\u0003\u0004 a deck')
  const made = await rig.service.importFile(ana, { bytes: pptx, mimeType: PPTX_MIME, title: 'Launch plan for the Q1 product release, with every channel and owner' })
  assert.deepEqual(made, { id: 'DAFmade0001', title: 'Launch plan', url: 'https://www.canva.com/design/DAFmade0001/abc/view', editUrl: 'https://www.canva.com/design/DAFmade0001/abc/edit', pages: 1 })
  const start = rig.requests.find((r) => r.method === 'POST' && r.path === '/rest/v1/imports')
  assert.equal(start.headers['content-type'], 'application/octet-stream')
  assert.equal(start.headers.authorization, 'Bearer AT1')
  assert.deepEqual(Buffer.from(start.body), pptx, 'the file itself, not an address')
  const meta = JSON.parse(start.headers['import-metadata'])
  assert.equal(meta.mime_type, PPTX_MIME)
  const title = Buffer.from(meta.title_base64, 'base64').toString('utf8')
  assert.equal([...title].length <= 50, true, 'Canva takes titles of 50 characters at most')
  assert.ok(title.startsWith('Launch plan for the Q1'))
  assert.deepEqual(rig.requests.filter((r) => r.method === 'GET').map((r) => r.path), ['/rest/v1/imports/import-1', '/rest/v1/imports/import-1', '/rest/v1/imports/import-1'])
  assert.deepEqual(rig.sleeps, [1000, 1500, 2000], 'growing waits between polls')
})

test('a graphic: the SVG goes to the person\'s uploads (Asset-Upload-Metadata); past 3 MB it is refused before sending', async () => {
  const rig = await canvaRig()
  const asset = await rig.service.uploadAsset(ana, { bytes: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), name: 'Launch plan', mimeType: 'image/svg+xml' })
  assert.deepEqual(asset, { id: 'MAupload1', name: 'Launch plan', thumbnail: 'https://document-export.canva.com/a1.png' })
  const start = rig.requests.find((r) => r.method === 'POST' && r.path === '/rest/v1/asset-uploads')
  assert.equal(Buffer.from(JSON.parse(start.headers['asset-upload-metadata']).name_base64, 'base64').toString(), 'Launch plan')
  const before = rig.requests.length
  await assert.rejects(rig.service.uploadAsset(ana, { bytes: Buffer.alloc(CANVA_LIMITS.svgBytes + 1), name: 'Big', mimeType: 'image/svg+xml' }), { status: 413, code: 'too_large' })
  assert.equal(rig.requests.length, before, 'nothing sent')
})

test('jobs that fail or never finish: plain words, never Canva\'s raw text; a timeout says nothing was lost', async () => {
  const bad = await canvaRig({ importJob: () => ({ status: 'failed', error: { code: 'invalid_file', message: 'raw words <b>' } }) })
  await assert.rejects(bad.service.importFile(ana, { bytes: Buffer.from('x'), mimeType: PPTX_MIME, title: 'T' }), (e) => e.code === 'canva_refused' && /could not read the file/.test(e.message) && !/raw words/.test(e.message))
  const throttled = await canvaRig({ importJob: () => ({ status: 'failed', error: { code: 'design_import_throttled' } }) })
  await assert.rejects(throttled.service.importFile(ana, { bytes: Buffer.from('x'), mimeType: PPTX_MIME, title: 'T' }), { status: 429, code: 'canva_rate_limited' })
  const tooBig = await canvaRig({ uploadJob: () => ({ status: 'failed', error: { code: 'file_too_big' } }) })
  await assert.rejects(tooBig.service.uploadAsset(ana, { bytes: Buffer.from('x'), name: 'T', mimeType: 'image/png' }), { status: 413 })
  const slow = await canvaRig({ rounds: 10000 })
  await assert.rejects(slow.service.importFile(ana, { bytes: Buffer.from('x'), mimeType: PPTX_MIME, title: 'T' }), (e) => e.status === 504 && e.code === 'canva_timeout' && /nothing was lost/.test(e.message))
  const waited = slow.sleeps.reduce((a, b) => a + b, 0)
  assert.ok(waited >= CANVA_LIMITS.jobMs && waited < CANVA_LIMITS.jobMs + 10000, 'gives up at the job timeout')
})

test('Canva asking Slatebox to slow down (429) says when to try again', async () => {
  const rig = await canvaRig({ throttle: 120 })
  await assert.rejects(rig.service.designs(ana), (e) => e.status === 429 && e.code === 'canva_rate_limited' && e.extra?.retryAfter === 120 && /2 minutes/.test(e.message))
})

// ---------- Import from Canva: designs and the export job ----------

test('designs: the person\'s own, links and thumbnails only on canva.com, most recent first without words', async () => {
  const rig = await canvaRig()
  const out = await rig.service.designs(ana)
  assert.deepEqual(out, { designs: [
    { id: 'DAF_LAUNCH01', title: 'Launch plan', url: 'https://www.canva.com/design/DAF_LAUNCH01/v/view', editUrl: 'https://www.canva.com/design/DAF_LAUNCH01/e/edit', thumbnail: 'https://document-export.canva.com/t1.png', pages: 3 },
    { id: 'DAF_POSTER2', title: 'Event Poster' },
  ], continuation: 'NEXT' })
  const asked = new URL(rig.requests[0].url)
  assert.equal(asked.searchParams.get('sort_by'), 'modified_descending')
  await rig.service.designs(ana, { query: 'launch', continuation: 'NEXT' })
  const second = new URL(rig.requests[1].url)
  assert.deepEqual([second.searchParams.get('query'), second.searchParams.get('continuation'), second.searchParams.get('sort_by')], ['launch', 'NEXT', null])
  assert.equal(designOf({ id: 'x' }), null)
})

test('export: a job polled until done, its download addresses kept to canva.com; a premium element is said plainly', async () => {
  const rig = await canvaRig()
  const out = await rig.service.exportDesign(ana, 'DAF_LAUNCH01', 'pptx')
  assert.deepEqual(out, { format: 'pptx', urls: ['https://export-download.canva.com/E.pptx'] })
  const start = rig.requests.find((r) => r.method === 'POST' && r.path === '/rest/v1/exports')
  assert.deepEqual(JSON.parse(start.body), { design_id: 'DAF_LAUNCH01', format: { type: 'pptx' } })
  const off = await canvaRig({ exportJob: () => ({ status: 'success', urls: ['https://evil.example/E.pptx'] }) })
  await assert.rejects(off.service.exportDesign(ana, 'DAF_LAUNCH01', 'pptx'), { code: 'canva_export_failed' })
  const premium = await canvaRig({ exportJob: () => ({ status: 'failed', error: { code: 'license_required' } }) })
  await assert.rejects(premium.service.exportDesign(ana, 'DAF_LAUNCH01', 'pptx'), { status: 403, code: 'canva_license', message: /premium elements/ })
  await assert.rejects(rig.service.exportDesign(ana, 'not a design', 'pptx'), { status: 400 })
  await assert.rejects(rig.service.exportDesign(ana, 'DAF_LAUNCH01', 'mp4'), { status: 400 })
})

// ---------- the guards ----------

test('only Canva\'s own hosts are ever called; names Canva takes are one line of at most 50 characters', async () => {
  const calls = []
  const guarded = canvaOnlyFetch(async (url) => { calls.push(url); return new Response('{}') })
  await guarded('https://api.canva.com/rest/v1/designs')
  assert.throws(() => guarded('https://evil.example/rest/v1/designs'), { code: 'blocked' })
  assert.throws(() => guarded('http://api.canva.com/rest/v1/designs'), { code: 'blocked' })
  assert.deepEqual(calls, ['https://api.canva.com/rest/v1/designs'])
  assert.equal(canvaName('  a\nb  '), 'a b')
  assert.equal([...canvaName('é'.repeat(80))].length, 50)
  assert.equal(canvaName(''), 'Slatebox')
})

test('canva.status, canva.connect and canva.disconnect: people connect in the app; apps connected to Slatebox never reach Canva', async () => {
  const rig = await canvaRig()
  const registry = createAppRegistry({ extraActions: canvaActions(() => rig.service) })
  const status = await registry.run(ana, 'canva.status', {})
  assert.equal(status.body.connected, true)
  assert.equal(registry.get('canva.status').tool.name, 'canva_status')
  assert.ok(!registry.get('canva.connect').tool, 'connecting is a person\'s own, in the app')
  assert.ok(!registry.get('canva.connect').mounts.http)
  await assert.rejects(registry.run({ ...ana, oauth: { clientId: 'x' } }, 'canva.status', {}), { status: 403 })
  const off = await registry.run(ana, 'canva.disconnect', {})
  assert.equal(off.body.disconnected, true)
})

test('the server wires Canva in: its accounts, its sign-in finisher with the PKCE verifier, its place state, the sweep and account deletion', () => {
  const src = read('enterprise/server/meteor.js')
  assert.match(src, /natives\.canva = \(flow, code, extra\) => canvaService\.finishInstall\(flow, code, extra\)/)
  assert.match(src, /nativeState: \(address, userId\) => \(address === CANVA_ADDRESS \? canvaService\.placeState\(userId\) : null\)/)
  assert.match(src, /await canvaService\.forgetPerson\(id\)/)
  assert.match(src, /canva: canvaAccountsStore/)
  assert.match(src, /settingsApps: \(\) => withCanvaEnv\(settings\.oauthApps, process\.env\)/)
  const index = read('enterprise/server/index.js')
  assert.match(index, /setCanvaHandoff\(createCanvaHandoff\(\(\) => started\?\.canva \?\? null/)
  assert.match(index, /createCanvaImport\(\(\) => started\?\.canva \?\? null/)
  // nothing points at Canva's hosted MCP server any more
  assert.ok(!/mcp\.canva\.com/.test(read('enterprise/common/gallery.mjs')))
})
