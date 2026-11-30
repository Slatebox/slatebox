// Vanta, for evidence (enterprise/server/vanta/): one-click connect through the public Vanta app,
// and a signed-off version's PDF uploaded into the Vanta document a person picks, against a faked
// Vanta API (the calls developer.vanta.com documents: /oauth/authorize, /oauth/token in JSON,
// /v1/documents/{id}/uploads as multipart, /v1/oauth/token/suspend).
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/vanta-evidence.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { createVantaService, documentIdOf, multipartBody, sourceIdOf, vantaAuthorizeUrl, vantaOnlyFetch, VANTA_ADDRESS, VANTA_FILE_TYPES, VANTA_SCOPES } from '../enterprise/server/vanta/vanta.mjs'
import { vantaActions } from '../enterprise/server/vanta/actions.mjs'
import { createVault, credentialId } from '../enterprise/server/credentials.mjs'
import { createSignIn } from '../enterprise/server/signin.mjs'
import { NATIVE_APPS } from '../enterprise/server/native-apps.mjs'
import { APP_PROVIDERS, EDITABLE_PROVIDERS, VENDOR_CONSOLES } from '../enterprise/server/integration-apps.mjs'
import { refreshTokens, revokeToken } from '../enterprise/server/oauth.mjs'
import { loadMasterKey } from '../web/app/server/metering/vault.mjs'
import { clientIdProblem, SECRET_IN_ID } from '../web/app/imports/api/common/integration-client-ids.mjs'
import { checkBundle, evidenceBundleFor, registerEvidenceBundles, evidenceBundlesReady } from '../web/app/server/evidence/bundles.mjs'
import { specProblem } from '../web/app/server/audit/action-specs.mjs'
import { AUDIT_ACTIONS, buildEntry, describeEntry } from '../web/app/server/audit/events.mjs'

const ORIGIN = 'https://app.example'
const APP = { clientId: 'vci_test_client', clientSecret: 'vcs_test_secret' }
const PDF = Buffer.from('%PDF-1.7\n% signed-off version\n%%EOF\n')
const T0 = Date.UTC(2026, 10, 29, 12)

function memory() {
  const rows = new Map()
  return {
    rows,
    get: async (id) => (rows.has(id) ? structuredClone(rows.get(id)) : null),
    put: async (doc) => void rows.set(doc._id, structuredClone(doc)),
    update: async (id, set) => void (rows.has(id) && Object.assign(rows.get(id), structuredClone(set))),
    async claim(id, leaseId, until, at) {
      const row = rows.get(id)
      if (!row || (row.lease && new Date(row.lease.until) > at)) return false
      row.lease = { id: leaseId, until }
      return true
    },
    release: async (id, leaseId) => void (rows.get(id)?.lease?.id === leaseId && (rows.get(id).lease = null)),
    remove: async (id) => void rows.delete(id),
  }
}

function flowMemory() {
  const rows = new Map()
  return {
    insert: async (doc) => void rows.set(doc._id, structuredClone(doc)),
    get: async (id) => (rows.has(id) ? structuredClone(rows.get(id)) : null),
    async claim(id, from, set) {
      const row = rows.get(id)
      if (!row || row.status !== from) return null
      Object.assign(row, set)
      return structuredClone(row)
    },
    async takeByState(stateHash) {
      const row = [...rows.values()].find((r) => r.stateHash === stateHash && r.status === 'opened')
      if (!row) return null
      Object.assign(row, { status: 'used', authorizeUrl: null })
      return structuredClone(row)
    },
    update: async (id, set) => void (rows.has(id) && Object.assign(rows.get(id), set)),
  }
}

/** A faked Vanta: records every call; answers as Vanta documents. */
function fakeVanta({ grantScope = undefined, uploadStatus = 201, firstUploadStatus = null } = {}) {
  const calls = []
  let n = 0
  let uploads = 0
  const answer = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  const fetch = async (url, init = {}) => {
    const u = new URL(url)
    const body = init.body
    calls.push({ url: u.href, method: init.method, headers: init.headers || {}, body })
    if (u.pathname === '/oauth/token') {
      const sent = JSON.parse(String(body))
      n += 1
      if (sent.grant_type === 'authorization_code' && sent.code !== 'vac_good') return answer(400, { error: 'invalid_grant' })
      return answer(200, { access_token: `vat_${n}`, refresh_token: `vrt_${n}`, expires_in: 3600, token_type: 'Bearer', ...(grantScope && { scope: grantScope }) })
    }
    if (u.pathname === '/v1/oauth/token/suspend') return answer(200, {})
    const m = u.pathname.match(/^\/v1\/documents\/([^/]+)\/uploads$/)
    if (m) {
      uploads += 1
      const status = uploads === 1 && firstUploadStatus ? firstUploadStatus : uploadStatus
      if (status !== 201) return answer(status, { message: 'no', statusCode: status })
      return answer(201, { id: '66a935ff0dfddd9e7c568558', fileName: 'evidence.pdf', title: 'Manual Evidence', url: 'https://app.vanta.com/acme/doc/Manual%20Evidence-1', mimeType: 'application/pdf', creationDate: '2026-11-29T12:00:00.000Z' })
    }
    return answer(404, {})
  }
  return { fetch, calls }
}

function rig({ vanta = fakeVanta(), app = APP, bundle = { fileName: 'slatebox-evidence-att1.pdf', mimeType: 'application/pdf', bytes: PDF, description: 'Signed off by Ana on 2026-11-29 (commit abc1234, sha256 0f0f…)', effectiveAt: '2026-11-29T11:00:00.000Z' }, clock = { now: T0 }, log = { warn: () => {} } } = {}) {
  const master = loadMasterKey({ SLATEBOX_KEY_ENCRYPTION_KEY: randomBytes(32).toString('base64') })
  const credentials = memory()
  const apps = async () => ({ vanta: app })
  const now = () => clock.now
  const vault = createVault({ store: credentials, master, fetch: vanta.fetch, secretFor: async (reg) => (await apps())[reg.provider]?.clientSecret || null, now, sleep: async () => {} })
  const natives = {}
  const signIn = createSignIn({ flows: flowMemory(), clients: { get: async () => null, put: async () => {} }, vault, master, fetch: async () => { throw new Error('no fetch') }, origin: () => ORIGIN, natives, now })
  const accounts = memory()
  const sent = []
  let insertFails = false
  const deliveries = { insert: async (doc) => { if (insertFails) throw new Error('write failed'); sent.push(doc) }, forAttestation: async (owner, id) => sent.filter((d) => d.ownerId === owner && d.attestationId === id).reverse(), removeFor: async () => {} }
  const asked = []
  const bundles = (principal, id, options) => {
    asked.push({ principal, id, options })
    return evidenceBundleFor(principal, id, { ...options, from: async (p, a) => (a === 'att1' && p.userId === 'u1' ? bundle : null) })
  }
  const audits = []
  const recorded = []
  const service = createVantaService({ vault, accounts, deliveries, signIn, fetch: vanta.fetch, apps, bundles, ready: () => true, audit: (e) => audits.push(e), record: async (e) => recorded.push(e), now, log })
  natives.vanta = (flow, code) => service.finishInstall(flow, code)
  const person = { kind: 'person', userId: 'u1' }
  async function connectAndAllow({ region = 'us', code = 'vac_good' } = {}) {
    const started = await service.connect(person, { region })
    const { authorizeUrl, binding } = await signIn.begin({ flowId: started.flowId, userId: 'u1' })
    const done = await signIn.finish({ query: { state: new URL(authorizeUrl).searchParams.get('state'), code }, bindingFor: () => binding })
    return { started, authorizeUrl: new URL(authorizeUrl), done }
  }
  return { service, vanta, credentials, accounts, sent, audits, recorded, asked, person, connectAndAllow, clock, failInsert: () => { insertFails = true } }
}

const multipartOf = (call) => {
  const type = call.headers['content-type']
  const boundary = type.match(/boundary=(.+)$/)[1]
  const text = Buffer.from(call.body).toString('latin1')
  const parts = text.split(`--${boundary}`).slice(1, -1)
  const out = {}
  for (const part of parts) {
    const [head, ...rest] = part.split('\r\n\r\n')
    const name = head.match(/name="([^"]+)"/)[1]
    out[name] = { head, value: rest.join('\r\n\r\n').replace(/\r\n$/, '') }
  }
  return out
}

test('Vanta is a native app an admin enters in Integration apps; its client id has Vanta\'s shape', () => {
  assert.equal(NATIVE_APPS.vanta.name, 'Vanta')
  assert.ok(APP_PROVIDERS.includes('vanta') && EDITABLE_PROVIDERS.includes('vanta'))
  assert.equal(VENDOR_CONSOLES.vanta.url, 'https://app.vanta.com/settings/developer-console')
  assert.equal(clientIdProblem('vanta', 'vci_abc123'), null)
  assert.match(clientIdProblem('vanta', 'abc123'), /starts with vci_/)
  assert.equal(clientIdProblem('vanta', 'vcs_secret_value'), SECRET_IN_ID)
})

test('the sign-in goes to the person\'s own region\'s Vanta page, asks to upload documents only, and names the Slatebox account', async () => {
  const { connectAndAllow } = rig()
  for (const [region, host] of [['us', 'app.vanta.com'], ['eu', 'app.eu.vanta.com'], ['aus', 'app.aus.vanta.com']]) {
    const url = new URL(vantaAuthorizeUrl({ clientId: 'vci_x', state: 's', redirectUri: `${ORIGIN}/connectors/oauth/callback`, region, sourceId: 'slatebox-u1' }))
    assert.equal(url.host, host)
    assert.equal(url.pathname, '/oauth/authorize')
  }
  const { started, authorizeUrl } = await connectAndAllow({ region: 'eu' })
  assert.equal(started.authHost, 'app.eu.vanta.com')
  assert.equal(authorizeUrl.searchParams.get('scope'), 'self:write-document')
  assert.deepEqual([...VANTA_SCOPES], ['self:write-document'])
  assert.equal(authorizeUrl.searchParams.get('response_type'), 'code')
  assert.equal(authorizeUrl.searchParams.get('client_id'), APP.clientId)
  assert.equal(authorizeUrl.searchParams.get('source_id'), sourceIdOf('u1'))
  assert.equal(authorizeUrl.searchParams.get('redirect_uri'), `${ORIGIN}/connectors/oauth/callback`)
})

test('Allow on Vanta: the code is exchanged in JSON with source_id at api.vanta.com, the grant sealed, no token in the account row', async () => {
  const { connectAndAllow, vanta, credentials, accounts, service, person } = rig()
  const { done } = await connectAndAllow({ region: 'eu' })
  assert.equal(done.ok, true, done.message)
  const exchange = vanta.calls.find((c) => c.url === 'https://api.vanta.com/oauth/token')
  assert.equal(exchange.headers['content-type'], 'application/json')
  const body = JSON.parse(exchange.body)
  assert.deepEqual(Object.keys(body).sort(), ['client_id', 'client_secret', 'code', 'grant_type', 'redirect_uri', 'source_id'])
  assert.equal(body.grant_type, 'authorization_code')
  assert.equal(body.source_id, sourceIdOf('u1'))
  const row = credentials.rows.get(credentialId('u1', VANTA_ADDRESS))
  assert.ok(row.access && !JSON.stringify(row).includes('vat_1'), 'the token is sealed')
  assert.equal(row.server.tokenBody, 'json')
  assert.equal(row.server.revocation, 'vanta')
  assert.equal(row.server.tokenEndpoint, 'https://api.vanta.com/oauth/token')
  const account = await accounts.get('u1')
  assert.equal(account.region, 'eu')
  assert.ok(!JSON.stringify(account).includes('vat_'), 'no token outside the vault')
  const status = await service.status(person)
  assert.equal(status.connected, true)
  assert.equal(status.region, 'eu')
  assert.ok(!JSON.stringify(status).includes('vat_'))
})

test('Vanta Gov is not offered: it is a separate deployment with its own client ids', async () => {
  const { service, person } = rig()
  await assert.rejects(service.connect(person, { region: 'gov' }), { code: 'invalid_request' })
  assert.deepEqual((await service.status(person)).regions.map((r) => r.id), ['us', 'eu', 'aus'])
  assert.deepEqual(vantaActions(() => ({})).find((a) => a.id === 'vanta.connect').input.properties.region.enum, ['us', 'eu', 'aus'])
  assert.equal(documentIdOf('https://app.vanta-gov.com/documents/arch/overview'), null)
})

test('a grant that also carries self:read-document is suspended: only what was asked for is kept', async () => {
  const { connectAndAllow, vanta, accounts } = rig({ vanta: fakeVanta({ grantScope: 'self:write-document self:read-document' }) })
  const { done } = await connectAndAllow()
  assert.equal(done.code, 'scope_wrong')
  assert.ok(vanta.calls.some((c) => c.url === 'https://api.vanta.com/v1/oauth/token/suspend'))
  assert.equal(await accounts.get('u1'), null)
})

test('the activity log: a connect is recorded when Vanta\'s Allow finishes, never when it only starts', async () => {
  const { service, person, recorded, connectAndAllow } = rig()
  await service.connect(person, { region: 'us' })
  assert.equal(recorded.length, 0, 'an abandoned connect changed nothing')
  await connectAndAllow()
  assert.deepEqual(recorded.map((e) => [e.action, e.actor, e.details]), [['integration.changed', { kind: 'person', userId: 'u1' }, { actionId: 'vanta.connect' }]])
  assert.match(vantaActions(() => ({})).find((a) => a.id === 'vanta.connect').audit.inside, /finishInstall/)
})

test('a send Vanta took is a success even when its history row fails to save (no second upload)', async () => {
  const warned = []
  const r = rig({ log: { warn: (...a) => warned.push(a) } })
  await r.connectAndAllow()
  r.failInsert()
  const out = await r.service.send(r.person, { attestationId: 'att1', document: 'access-requests' })
  assert.equal(out.sent, true)
  assert.equal(r.vanta.calls.filter((c) => c.url.endsWith('/uploads')).length, 1)
  assert.deepEqual(warned[0], ['[vanta] delivery_record_failed', 'u1'])
})

test('a grant wider than documents is suspended at Vanta and not kept', async () => {
  const { connectAndAllow, vanta, accounts } = rig({ vanta: fakeVanta({ grantScope: 'self:write-document connectors.self:write-resource' }) })
  const { done } = await connectAndAllow()
  assert.equal(done.ok, false)
  assert.equal(done.code, 'scope_wrong')
  assert.ok(vanta.calls.some((c) => c.url === 'https://api.vanta.com/v1/oauth/token/suspend'))
  assert.equal(await accounts.get('u1'), null)
})

test('a refused code leaves nothing saved', async () => {
  const { connectAndAllow, accounts } = rig()
  const { done } = await connectAndAllow({ code: 'vac_stale' })
  assert.equal(done.ok, false)
  assert.equal(await accounts.get('u1'), null)
})

test('Send: the signed-off version\'s PDF goes to the picked document as multipart, with its description and effective date', async () => {
  const { connectAndAllow, vanta, service, person, sent, asked, audits } = rig()
  await connectAndAllow()
  const out = await service.send(person, { attestationId: 'att1', document: 'https://app.vanta.com/documents/access-requests?tab=evidence' })
  assert.equal(out.sent, true)
  assert.equal(out.documentId, 'access-requests')
  assert.equal(out.uploadId, '66a935ff0dfddd9e7c568558')
  assert.equal(out.url, 'https://app.vanta.com/acme/doc/Manual%20Evidence-1')
  assert.deepEqual(asked[0].options, { accept: [...VANTA_FILE_TYPES] }, 'Vanta asks for the PDF')
  const call = vanta.calls.find((c) => c.url.endsWith('/uploads'))
  assert.equal(call.url, 'https://api.vanta.com/v1/documents/access-requests/uploads')
  assert.equal(call.method, 'POST')
  assert.equal(call.headers.authorization, 'Bearer vat_1')
  assert.match(call.headers['content-type'], /^multipart\/form-data; boundary=/)
  const form = multipartOf(call)
  assert.match(form.file.head, /filename="slatebox-evidence-att1\.pdf"/)
  assert.match(form.file.head, /Content-Type: application\/pdf/)
  assert.equal(form.file.value, PDF.toString('latin1'))
  assert.match(form.description.value, /^Signed off by Ana/)
  assert.equal(form.effectiveAtDate.value, '2026-11-29T11:00:00.000Z')
  assert.equal(sent.length, 1)
  assert.equal(sent[0].documentId, 'access-requests')
  assert.ok(audits.some((a) => a.action === 'vanta.evidence.sent'))
  const listed = await service.sent(person, { attestationId: 'att1' })
  assert.equal(listed.deliveries[0].documentId, 'access-requests')
})

test('an hour later the token is renewed in JSON under the lease, and the new refresh token kept', async () => {
  const { connectAndAllow, vanta, service, person, clock, credentials } = rig()
  await connectAndAllow()
  const before = credentials.rows.get(credentialId('u1', VANTA_ADDRESS)).refresh
  clock.now = T0 + 3600 * 1000 + 1
  await service.send(person, { attestationId: 'att1', document: 'access-requests' })
  const refresh = vanta.calls.filter((c) => c.url === 'https://api.vanta.com/oauth/token').at(-1)
  assert.equal(refresh.headers['content-type'], 'application/json')
  const body = JSON.parse(refresh.body)
  assert.equal(body.grant_type, 'refresh_token')
  assert.equal(body.refresh_token, 'vrt_1')
  assert.equal(body.client_id, APP.clientId)
  assert.equal(vanta.calls.find((c) => c.url.endsWith('/uploads')).headers.authorization, 'Bearer vat_2')
  assert.notEqual(credentials.rows.get(credentialId('u1', VANTA_ADDRESS)).refresh, before, 'the rotated refresh token is saved')
})

test('a 401 on upload renews once and sends again', async () => {
  const { connectAndAllow, vanta, service, person } = rig({ vanta: fakeVanta({ firstUploadStatus: 401 }) })
  await connectAndAllow()
  const out = await service.send(person, { attestationId: 'att1', document: 'access-requests' })
  assert.equal(out.sent, true)
  const uploads = vanta.calls.filter((c) => c.url.endsWith('/uploads'))
  assert.deepEqual(uploads.map((c) => c.headers.authorization), ['Bearer vat_1', 'Bearer vat_2'])
})

test('Vanta\'s refusals reach the person in plain words', async () => {
  for (const [status, code] of [[403, 'forbidden'], [404, 'no_document'], [429, 'rate_limited'], [500, 'vanta_failed']]) {
    const { connectAndAllow, service, person } = rig({ vanta: fakeVanta({ uploadStatus: status }) })
    await connectAndAllow()
    await assert.rejects(service.send(person, { attestationId: 'att1', document: 'access-requests' }), { code })
  }
})

test('Send is refused before Vanta is called: not set up, not connected, a bad link, someone else\'s version', async () => {
  const unset = rig({ app: { clientId: 'vci_x' } })
  await assert.rejects(unset.service.connect(unset.person, {}), { code: 'not_configured' })
  assert.equal((await unset.service.status(unset.person)).configured, false)
  await assert.rejects(unset.service.send(unset.person, { attestationId: 'att1', document: 'access-requests' }), { code: 'not_configured' })
  const fresh = rig()
  await assert.rejects(fresh.service.send(fresh.person, { attestationId: 'att1', document: 'access-requests' }), { code: 'not_connected' })
  await assert.rejects(fresh.service.send(fresh.person, { attestationId: 'att1', document: 'https://evil.example/documents/x' }), { code: 'invalid_request' })
  await fresh.connectAndAllow()
  await assert.rejects(fresh.service.send({ kind: 'person', userId: 'u2' }, { attestationId: 'att1', document: 'access-requests' }), { code: 'not_connected' })
  await assert.rejects(fresh.service.send(fresh.person, { attestationId: 'att-other', document: 'access-requests' }), { code: 'not_found' })
  await assert.rejects(fresh.service.connect({ kind: 'guest', userId: 'g' }, {}), { code: 'sign_in' })
  await assert.rejects(fresh.service.connect(fresh.person, { region: 'mars' }), { code: 'invalid_request' })
  assert.equal(fresh.vanta.calls.filter((c) => c.url.endsWith('/uploads')).length, 0)
})

test('a version with no PDF yet is refused, not sent as another file type', async () => {
  const { connectAndAllow, service, person, vanta } = rig({ bundle: { fileName: 'slatebox-evidence-att1.zip', mimeType: 'application/zip', bytes: Buffer.from('PK..') } })
  await connectAndAllow()
  await assert.rejects(service.send(person, { attestationId: 'att1', document: 'access-requests' }), { code: 'wrong_type' })
  assert.equal(vanta.calls.filter((c) => c.url.endsWith('/uploads')).length, 0)
})

test('Disconnect suspends the grant at Vanta with the app\'s credentials and forgets it', async () => {
  const { connectAndAllow, vanta, service, person, accounts, credentials } = rig()
  await connectAndAllow()
  const out = await service.disconnect(person)
  assert.equal(out.revoked, true)
  const suspend = vanta.calls.filter((c) => c.url === 'https://api.vanta.com/v1/oauth/token/suspend')
  assert.ok(suspend.length >= 1)
  const body = JSON.parse(suspend[0].body)
  assert.deepEqual(Object.keys(body).sort(), ['client_id', 'client_secret', 'token'])
  assert.equal(suspend[0].headers['content-type'], 'application/json')
  assert.equal(await accounts.get('u1'), null)
  assert.equal(credentials.rows.size, 0)
})

test('documentIdOf takes an id or a link on any Vanta region, nothing else', () => {
  assert.equal(documentIdOf('access-requests'), 'access-requests')
  assert.equal(documentIdOf('6596e2a8f62c73fb64960581'), '6596e2a8f62c73fb64960581')
  assert.equal(documentIdOf(' https://app.eu.vanta.com/documents/network-diagram '), 'network-diagram')
  assert.equal(documentIdOf('http://app.vanta.com/documents/x'), null)
  assert.equal(documentIdOf('https://app.vanta.com.evil.example/documents/x'), null)
  assert.equal(documentIdOf('https://app.vanta.com/controls/x'), null)
  assert.equal(documentIdOf('../x'), null)
  assert.equal(documentIdOf(''), null)
})

test('the server reaches Vanta\'s API hosts only', async () => {
  const seen = []
  const f = vantaOnlyFetch(async (url) => { seen.push(url); return new Response('{}') })
  await f('https://api.vanta.com/oauth/token', {})
  assert.throws(() => f('https://api.vanta-gov.com/oauth/token', {}), { code: 'blocked' })
  assert.throws(() => f('https://app.vanta.com/oauth/token', {}), { code: 'blocked' })
  assert.throws(() => f('http://api.vanta.com/oauth/token', {}), { code: 'blocked' })
  assert.throws(() => f('https://api.vanta.com.evil.example/', {}), { code: 'blocked' })
  assert.equal(seen.length, 1)
})

test('the shared OAuth helpers: JSON token bodies and Vanta\'s suspend only where asked; forms stay forms', async () => {
  const calls = []
  const fetch = async (url, init) => { calls.push({ url, init }); return new Response(JSON.stringify({ access_token: 'a', token_type: 'Bearer', expires_in: 60 }), { status: 200 }) }
  await refreshTokens({ server: { tokenEndpoint: 'https://api.vanta.com/oauth/token', tokenBody: 'json', noResource: true }, client: { clientId: 'vci_x', clientSecret: 's' }, refreshToken: 'r', fetch })
  assert.equal(calls[0].init.headers['content-type'], 'application/json')
  assert.deepEqual(JSON.parse(calls[0].init.body), { grant_type: 'refresh_token', refresh_token: 'r', client_id: 'vci_x', client_secret: 's' })
  await refreshTokens({ server: { tokenEndpoint: 'https://example.com/token', noResource: true }, client: { clientId: 'c', clientSecret: 's' }, refreshToken: 'r', fetch })
  assert.equal(calls[1].init.headers['content-type'], 'application/x-www-form-urlencoded')
  assert.equal(await revokeToken({ server: { revocationEndpoint: 'https://api.vanta.com/v1/oauth/token/suspend', revocation: 'vanta' }, client: { clientId: 'vci_x', clientSecret: 's' }, token: 't', fetch }), true)
  assert.deepEqual(JSON.parse(calls[2].init.body), { token: 't', client_id: 'vci_x', client_secret: 's' })
  assert.equal(await revokeToken({ server: { revocationEndpoint: 'https://api.vanta.com/v1/oauth/token/suspend', revocation: 'vanta' }, client: { clientId: 'vci_x' }, token: 't', fetch }), false, 'no secret, no suspend')
})

test('evidence bundles: none until the attestation code registers one; a bundle is checked', async () => {
  const p = { kind: 'person', userId: 'u1' }
  registerEvidenceBundles(null)
  assert.equal(evidenceBundlesReady(), false)
  await assert.rejects(evidenceBundleFor(p, 'att1'), { code: 'unavailable' })
  registerEvidenceBundles(async (_p, id, { accept }) => (id === 'a1' ? { fileName: 'e.pdf', mimeType: accept[0], bytes: PDF } : null))
  try {
    assert.equal(evidenceBundlesReady(), true)
    assert.equal((await evidenceBundleFor(p, 'a1', { accept: ['application/pdf'] })).mimeType, 'application/pdf')
    await assert.rejects(evidenceBundleFor(p, 'nope'), { code: 'not_found' })
    await assert.rejects(evidenceBundleFor(p, '../x'), { code: 'invalid_request' })
  } finally {
    registerEvidenceBundles(null)
  }
  assert.throws(() => checkBundle({ fileName: '../e.pdf', mimeType: 'application/pdf', bytes: PDF }), { code: 'bundle_invalid' })
  assert.throws(() => checkBundle({ fileName: 'e.pdf', mimeType: 'application/pdf', bytes: new Uint8Array(20 * 1024 * 1024 + 1) }), { code: 'too_large' })
  assert.throws(() => checkBundle({ fileName: 'e.exe', mimeType: 'application/octet-stream', bytes: PDF }), { code: 'bundle_invalid' })
})

test('multipart bodies quote names safely and end with the closing boundary', () => {
  const { body, contentType } = multipartBody({ description: 'one\nline', empty: '' }, { fileName: 'a"b.pdf', mimeType: 'application/pdf', bytes: PDF }, 'BOUND')
  const text = body.toString('latin1')
  assert.equal(contentType, 'multipart/form-data; boundary=BOUND')
  assert.match(text, /filename="a_b\.pdf"/)
  assert.match(text, /\r\n\r\none line\r\n/)
  assert.ok(!text.includes('name="empty"'))
  assert.ok(text.endsWith('--BOUND--\r\n'))
})

test('every Vanta write says what the activity log keeps, in its vocabulary', () => {
  const actions = vantaActions(() => ({}))
  const writes = actions.filter((a) => a.kind === 'write')
  assert.deepEqual(writes.map((a) => a.id).sort(), ['vanta.connect', 'vanta.disconnect', 'vanta.send'])
  for (const action of writes) {
    assert.equal(specProblem(action.audit), null, action.id)
    if (!action.audit.inside) assert.ok(AUDIT_ACTIONS[action.audit.action], `${action.audit.action} is in the log's vocabulary`)
    assert.deepEqual(action.principals, ['person'])
  }
  // A send names the slate, the signed-off version and the Vanta document; format is the file's.
  const send = actions.find((a) => a.id === 'vanta.send').audit
  assert.deepEqual(send.target({ attestationId: 'att1' }, { shareId: 'plan' }), { type: 'slate', id: 'plan' })
  assert.deepEqual(send.details({ attestationId: 'att1' }, { documentId: 'access-requests' }), { format: 'PDF', attestationId: 'att1', documentId: 'access-requests' })
  const built = buildEntry({ action: 'export.vanta', scope: 'org', at: new Date(), actor: { kind: 'person', userId: 'u1' }, via: 'app', target: { type: 'slate', id: 'plan', name: 'Payments' }, details: send.details({ attestationId: 'att1' }, { documentId: 'access-requests' }) })
  assert.equal(describeEntry(built), 'sent a signed-off version of Payments to Vanta (PDF, document access-requests)')
})
