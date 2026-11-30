// The compliance-tool connectors (enterprise/server/evidence/connectors), each against a faked tool:
// the requests its vendor documents (method, address, auth header, body), what it reads back, and
// its own error words. The vendor pages each one was built from are named in its file.
// Run with --import ./scripts/enterprise-resolve.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { drata } from '../enterprise/server/evidence/connectors/drata.mjs'
import { sprinto } from '../enterprise/server/evidence/connectors/sprinto.mjs'
import { strikegraph } from '../enterprise/server/evidence/connectors/strikegraph.mjs'
import { oneleet } from '../enterprise/server/evidence/connectors/oneleet.mjs'
import { trustcloud } from '../enterprise/server/evidence/connectors/trustcloud.mjs'
import { compai } from '../enterprise/server/evidence/connectors/compai.mjs'
import { probo, PROBO_MUTATION } from '../enterprise/server/evidence/connectors/probo.mjs'
import { hyperproof } from '../enterprise/server/evidence/connectors/hyperproof.mjs'
import { onetrust } from '../enterprise/server/evidence/connectors/onetrust.mjs'
import { auditboard } from '../enterprise/server/evidence/connectors/auditboard.mjs'
import { PDF_BYTES, PERSON, ZIP_BYTES, everything, readMultipart, reply, rig } from './evidence-rig.mjs'

const TENANT = '2c5b8a4e-0000-4000-8000-00000000a001'
const CONTROL = '9d3c1f00-0000-4000-8000-00000000b001'
const keyNeverLeaks = (r, ...secrets) => {
  for (const s of secrets) assert.equal(everything(r).includes(s), false, `${s} stayed out of rows, history, the log and audits`)
}

test('Drata: Bearer key in its region, the workspace found at connect, controls listed by cursor, file then evidence linked to the control', async () => {
  const seen = []
  const r = rig([drata], async (url, init) => {
    seen.push(`${init.method} ${url}`)
    assert.equal(init.headers.authorization, 'Bearer drata_key_1')
    const u = new URL(url)
    assert.equal(u.host, 'public-api.eu.drata.com')
    if (u.pathname === '/public/v2/workspaces') return reply(200, { data: [{ id: 7, name: 'Main' }] })
    if (u.pathname === '/public/v2/workspaces/7/controls') {
      assert.equal(u.searchParams.get('size'), '500')
      return u.searchParams.get('cursor') ? reply(200, { data: [{ id: 2, code: 'DCF-2', name: 'Monitoring' }], pagination: { cursor: null } }) : reply(200, { data: [{ id: 1, code: 'DCF-1', name: 'Access' }], pagination: { cursor: 'next1' } })
    }
    if (u.pathname === '/public/v2/workspaces/7/evidence-files') {
      const parts = readMultipart(init)
      assert.deepEqual(parts.map((p) => [p.name, p.contentType]), [['file', 'application/zip']])
      assert.deepEqual(parts[0].bytes, ZIP_BYTES)
      return reply(201, { fileKey: 'fk_1' })
    }
    if (u.pathname === '/public/v2/workspaces/7/evidence') {
      const body = JSON.parse(init.body)
      assert.deepEqual(body.controlIds, [1])
      assert.equal(body.renewalScheduleType, 'ONE_YEAR')
      // Drata's schema: each artifact requires type and filedAt; S3_FILE for a fileKey from /evidence-files.
      assert.deepEqual(body.artifacts, [{ type: 'S3_FILE', artifactName: 'slatebox-evidence-att1.zip', fileKey: 'fk_1', filedAt: '2026-11-29' }])
      assert.ok(body.name.startsWith('Slatebox: ') && body.name.length <= 191)
      return reply(201, { id: 555 })
    }
    return reply(404, {})
  })
  assert.deepEqual(await r.service.connect(PERSON, { destination: 'drata', fields: { apiKey: 'drata_key_1', region: 'eu' } }), { connected: true, destination: 'drata', account: 'Main', checked: true })
  assert.deepEqual(r.accounts.get('u1:drata').config, { region: 'eu', workspaceId: '7' })
  assert.deepEqual((await r.service.targets(PERSON, { destination: 'drata' })).targets, [{ id: '1', label: 'DCF-1 Access' }, { id: '2', label: 'DCF-2 Monitoring' }])
  const out = await r.service.send(PERSON, { destination: 'drata', attestationId: 'att1', target: 'https://app.drata.com/workspaces/7/governance/controls/1/overview', format: 'zip' })
  assert.deepEqual([out.ref, out.format, out.target], ['555', 'zip', '1'])
  keyNeverLeaks(r, 'drata_key_1')
})

test('Drata: 412 until the API terms are accepted, a key from another region, a workspace that is not there', async () => {
  const terms = rig([drata], async () => reply(412, { message: 'terms' }))
  await assert.rejects(terms.service.connect(PERSON, { destination: 'drata', fields: { apiKey: 'k', region: 'na' } }), { status: 412, code: 'terms', message: /accept its API terms/ })
  const region = rig([drata], async () => reply(401, {}))
  await assert.rejects(region.service.connect(PERSON, { destination: 'drata', fields: { apiKey: 'k', region: 'apac' } }), { code: 'bad_key', message: /for this region/ })
  const space = rig([drata], async () => reply(200, { data: [{ id: 1, name: 'A' }] }))
  await assert.rejects(space.service.connect(PERSON, { destination: 'drata', fields: { apiKey: 'k', region: 'na', workspaceId: '9' } }), { message: /no workspace with that id/ })
  await assert.rejects(space.service.connect(PERSON, { destination: 'drata', fields: { apiKey: 'k', region: 'na', workspaceId: 'abc' } }), { code: 'invalid_request' })
})

test('Sprinto: api-token header, multipart monitor_pk and files, its success:false read as a refusal, 10 MB', async () => {
  const r = rig([sprinto], async (url, init) => {
    assert.equal(url, 'https://app.sprinto.com/api/v1/uploadEvidence')
    assert.equal(init.method, 'POST')
    assert.equal(init.headers['api-token'], 'spr_tok')
    assert.equal(init.headers.authorization, undefined)
    const parts = readMultipart(init)
    assert.deepEqual(parts.map((p) => p.name), ['monitor_pk', 'files'])
    if (parts[0].text === 'missing') return reply(400, { success: false, error: 'Monitor with pk missing not found.' })
    assert.equal(parts[0].text, 'mon_42')
    assert.equal(parts[1].fileName, 'slatebox-report-att1.pdf')
    assert.deepEqual(parts[1].bytes, PDF_BYTES)
    return reply(201, { success: true, error: '' })
  })
  assert.equal((await r.service.connect(PERSON, { destination: 'sprinto', fields: { apiKey: 'spr_tok' } })).checked, false, 'kept as not checked yet')
  assert.equal(r.calls.length, 0, 'Sprinto documents no call to check a token: nothing is sent at connect')
  assert.equal((await r.service.send(PERSON, { destination: 'sprinto', attestationId: 'att1', target: 'mon_42' })).sent, true)
  assert.equal(r.accounts.get('u1:sprinto').checked, true, 'the first good send checked it')
  await assert.rejects(r.service.send(PERSON, { destination: 'sprinto', attestationId: 'att1', target: 'missing' }), { status: 400, message: 'Sprinto did not take the file: Monitor with pk missing not found.' })
  assert.equal(sprinto.maxBytes, 10 * 1024 * 1024)
  const big = rig([sprinto], async () => reply(201, { success: true }), { bundle: { bytes: Buffer.alloc(11 * 1024 * 1024) } })
  await big.service.connect(PERSON, { destination: 'sprinto', fields: { apiKey: 'spr_tok' } })
  await assert.rejects(big.service.send(PERSON, { destination: 'sprinto', attestationId: 'att1', target: 'mon_42', format: 'zip' }), { code: 'too_large', message: 'Sprinto takes files up to 10 MB, and this one is larger. Send the PDF report instead.' })
  const bad = rig([sprinto], async () => reply(401, { success: false, error: { message: 'api-token not found' } }))
  await bad.service.connect(PERSON, { destination: 'sprinto', fields: { apiKey: 'nope' } })
  await assert.rejects(bad.service.send(PERSON, { destination: 'sprinto', attestationId: 'att1', target: 'mon_42' }), { code: 'bad_key', message: /Settings › Developer API/ })
})

test('Strike Graph: JSON client-credentials token with its audience, raw bytes with the file\'s type and a filename, its 403 and 404', async () => {
  const r = rig([strikegraph], async (url, init) => {
    if (url === 'https://login.grc.strikegraph.com/oauth/token') {
      assert.equal(init.headers['content-type'], 'application/json')
      assert.deepEqual(JSON.parse(init.body), { grant_type: 'client_credentials', client_id: 'sg_cid', client_secret: 'sg_secret', audience: 'urn:sg:public-api' })
      return reply(200, { access_token: 'sg_tok', expires_in: 7200 })
    }
    const u = new URL(url)
    assert.equal(u.origin, 'https://api.grc.strikegraph.com')
    assert.equal(init.headers.authorization, 'Bearer sg_tok')
    if (u.pathname === '/v1/evidence/ev-404/attachment') return reply(404, { errorCode: 'EVIDENCE_NOT_FOUND' })
    if (u.pathname === '/v1/evidence/ev-403/attachment') return reply(403, { errorCode: 'FORBIDDEN' })
    assert.equal(u.pathname, '/v1/evidence/ev-1/attachment')
    assert.equal(u.searchParams.get('filename'), 'slatebox-report-att1')
    assert.equal(init.headers['content-type'], 'application/pdf')
    assert.match(init.headers['request-id'], /^[0-9a-f-]{36}$/)
    assert.deepEqual(Buffer.from(init.body), PDF_BYTES)
    return reply(201, { requestId: 'rq1', attachmentUrl: 'https://app.grc.strikegraph.com/attachments/a1' })
  })
  await r.service.connect(PERSON, { destination: 'strikegraph', fields: { clientId: 'sg_cid', clientSecret: 'sg_secret' } })
  const out = await r.service.send(PERSON, { destination: 'strikegraph', attestationId: 'att1', target: 'https://api.grc.strikegraph.com/v1/evidence/ev-1/attachment' })
  assert.deepEqual([out.target, out.ref, out.url], ['ev-1', 'rq1', 'https://app.grc.strikegraph.com/attachments/a1'])
  await assert.rejects(r.service.send(PERSON, { destination: 'strikegraph', attestationId: 'att1', target: 'ev-404' }), { status: 404, message: /Copy its API Route again/ })
  await assert.rejects(r.service.send(PERSON, { destination: 'strikegraph', attestationId: 'att1', target: 'ev-403' }), { status: 403, message: /sg:attachments:create/ })
  assert.deepEqual(strikegraph.accept, ['application/pdf'], 'Strike Graph takes no ZIP')
  const wrong = rig([strikegraph], async () => reply(401, { error: 'access_denied' }))
  await assert.rejects(wrong.service.connect(PERSON, { destination: 'strikegraph', fields: { clientId: 'x', clientSecret: 'y' } }), { code: 'bad_key', message: /client id and secret/ })
  keyNeverLeaks(r, 'sg_secret', 'sg_tok')
})

test('Oneleet: Bearer service key, checked with service-keys/current (no permission needed), the workspace from the key, controls paged, multipart type=FILE', async () => {
  // A faked Oneleet that enforces each call's scope, as its OpenAPI says.
  const KEYS = {
    service_good: { scopes: ['WRITE_EVIDENCE', 'READ_CONTROLS'], tenantId: TENANT, name: 'slatebox' },
    service_readonly: { scopes: ['READ_CONTROLS'], tenantId: TENANT, name: 'ro' },
  }
  const oneleetFake = async (url, init) => {
    const key = KEYS[(init.headers.authorization || '').replace(/^Bearer /, '')]
    if (!key) return reply(401, { message: 'unauthorized' })
    const u = new URL(url)
    const needs = (scope) => (key.scopes.includes(scope) ? null : reply(403, { message: `missing scope ${scope}` }))
    if (u.pathname === '/api/v1/service-keys/current') return reply(200, { credentialType: 'SERVICE_KEY', scopes: key.scopes, tenantId: key.tenantId, serviceKey: { name: key.name } })
    if (u.pathname === `/api/v1/tenants/${TENANT}`) return needs('READ_TENANT') || reply(200, { name: 'Acme' })
    if (u.pathname === `/api/v1/tenants/${TENANT}/controls`) {
      assert.equal(u.searchParams.get('limit'), '200')
      return needs('READ_CONTROLS') || reply(200, { rows: [{ id: CONTROL, controlType: { title: 'Access reviews' } }], pagination: {} })
    }
    if (u.pathname === `/api/v1/tenants/${TENANT}/evidence` && init.method === 'POST') {
      const refused = needs('WRITE_EVIDENCE')
      if (refused) return refused
      const parts = readMultipart(init)
      assert.deepEqual(parts.map((p) => p.name), ['type', 'name', 'note', 'controlId', 'upload'])
      assert.equal(parts[0].text, 'FILE')
      assert.equal(parts[3].text, CONTROL)
      assert.equal(parts[4].contentType, 'application/pdf')
      return reply(201, { id: 'ev-uuid' })
    }
    return reply(404, {})
  }
  const r = rig([oneleet], oneleetFake)
  await assert.rejects(r.service.connect(PERSON, { destination: 'oneleet', fields: { apiKey: 'service_good', tenantId: 'not-a-tenant' } }), { code: 'invalid_request' })
  // Exactly the permissions the help text asks for (Write evidence, Read controls), no tenant id: connects.
  const out = await r.service.connect(PERSON, { destination: 'oneleet', fields: { apiKey: 'service_good' } })
  assert.deepEqual([out.connected, out.account, out.checked], [true, 'Key slatebox', true])
  assert.equal(r.accounts.get('u1:oneleet').config.tenantId, TENANT, 'the workspace comes from the key')
  assert.deepEqual((await r.service.targets(PERSON, { destination: 'oneleet' })).targets, [{ id: CONTROL, label: 'Access reviews' }])
  assert.equal((await r.service.send(PERSON, { destination: 'oneleet', attestationId: 'att1', target: CONTROL })).ref, 'ev-uuid')
  // A tenant id pasted from the address still works, and must be the key's own.
  const pasted = rig([oneleet], oneleetFake)
  await pasted.service.connect(PERSON, { destination: 'oneleet', fields: { apiKey: 'service_good', tenantId: `https://app.oneleet.com/${TENANT}/controls` } })
  const other = rig([oneleet], oneleetFake)
  await assert.rejects(other.service.connect(PERSON, { destination: 'oneleet', fields: { apiKey: 'service_good', tenantId: CONTROL } }), { code: 'invalid_request', message: /another workspace/ })
  // A key that may not add evidence is refused at connect, in words that name the permission.
  const ro = rig([oneleet], oneleetFake)
  await assert.rejects(ro.service.connect(PERSON, { destination: 'oneleet', fields: { apiKey: 'service_readonly' } }), { status: 403, message: /Write evidence/ })
  assert.equal(ro.sealed.size, 0)
  const wrong = rig([oneleet], oneleetFake)
  await assert.rejects(wrong.service.connect(PERSON, { destination: 'oneleet', fields: { apiKey: 'service_nope' } }), { status: 401, code: 'bad_key' })
  keyNeverLeaks(r, 'service_good')
})

test('TrustCloud: the key alone (Bearer when TrustCloud wants it), its version header, tests listed, multipart file evidence with yyyy/mm/dd', async () => {
  // TrustCloud's examples send the key alone and with Bearer: alone first, then Bearer once if refused.
  const r2 = rig([trustcloud], async (url, init) => {
    if (init.headers.authorization === 'tc_key') return reply(401, {})
    const u = new URL(url)
    if (u.pathname === '/tests') return reply(200, [{ id: CONTROL, testId: 'TST-1', name: 'Diagram current', control: { name: 'Network' } }])
    if (u.pathname === `/tests/${CONTROL}/evidence`) {
      const parts = readMultipart(init)
      assert.deepEqual(parts.map((p) => p.name), ['type', 'description', 'evidenceDate', 'file'])
      assert.equal(parts[0].text, 'file')
      assert.equal(parts[2].text, '2026/11/29')
      return reply(201, { id: 'tce1' })
    }
    return reply(404, {})
  })
  await r2.service.connect(PERSON, { destination: 'trustcloud', fields: { apiKey: 'tc_key' } })
  assert.deepEqual(r2.calls.slice(0, 2).map((c) => [c.init.headers.authorization, c.init.headers['x-trustcloud-api-version']]), [['tc_key', '1'], ['Bearer tc_key', '1']])
  assert.equal(r2.accounts.get('u1:trustcloud').config.bearer, true)
  assert.deepEqual((await r2.service.targets(PERSON, { destination: 'trustcloud' })).targets, [{ id: CONTROL, label: 'TST-1 Diagram current (Network)' }])
  assert.equal((await r2.service.send(PERSON, { destination: 'trustcloud', attestationId: 'att1', target: CONTROL })).ref, 'tce1')
  // The address needs the test's id (a UUID), not its slug: a pasted slug is refused before any call.
  const before = r2.calls.length
  await assert.rejects(r2.service.send(PERSON, { destination: 'trustcloud', attestationId: 'att1', target: 'change-management' }), { code: 'invalid_request' })
  assert.equal(r2.calls.length, before)
  assert.equal(r2.calls.at(-1).init.headers.authorization, 'Bearer tc_key')
  // A key TrustCloud takes alone stays alone.
  const r3 = rig([trustcloud], async (url, init) => {
    assert.equal(init.headers.authorization, 'tc_key')
    return new URL(url).pathname === '/tests' ? reply(200, []) : reply(201, { id: 'x' })
  })
  await r3.service.connect(PERSON, { destination: 'trustcloud', fields: { apiKey: 'tc_key' } })
  await r3.service.send(PERSON, { destination: 'trustcloud', attestationId: 'att1', target: CONTROL })
  assert.equal(r3.accounts.get('u1:trustcloud').config.bearer, undefined)
})

test('Comp AI: X-API-Key, JSON with base64 fileData, fileType, userId and a description of at most 500 characters', async () => {
  const r = rig([compai], async (url, init) => {
    if (init.headers['x-api-key'] === 'wrong') return reply(401, { message: 'Unauthorized' })
    assert.equal(init.headers['x-api-key'], 'comp_key')
    if (url === 'https://api.trycomp.ai/v1/tasks' && init.method === 'GET') return reply(200, { data: [{ id: 'tsk_abc123', title: 'Network diagram', status: 'todo' }, { id: 'not-a-task', title: 'x' }] })
    assert.equal(url, 'https://api.trycomp.ai/v1/tasks/tsk_abc123/attachments')
    const body = JSON.parse(init.body)
    assert.deepEqual(Object.keys(body).sort(), ['description', 'fileData', 'fileName', 'fileType', 'userId'])
    assert.equal(body.fileType, 'application/pdf')
    assert.deepEqual(Buffer.from(body.fileData, 'base64'), PDF_BYTES)
    assert.equal(body.userId, 'usr_1')
    assert.ok(body.description.length <= 500)
    return reply(201, { id: 'att_9', name: body.fileName })
  })
  await assert.rejects(r.service.connect(PERSON, { destination: 'compai', fields: { apiKey: 'comp_key', userId: 'bad user' } }), { code: 'invalid_request' })
  assert.equal((await r.service.connect(PERSON, { destination: 'compai', fields: { apiKey: 'comp_key', userId: 'usr_1' } })).checked, true, 'checked against the task list')
  assert.deepEqual((await r.service.targets(PERSON, { destination: 'compai' })).targets, [{ id: 'tsk_abc123', label: 'Network diagram (todo)' }])
  await assert.rejects(r.service.connect(PERSON, { destination: 'compai', fields: { apiKey: 'wrong', userId: 'usr_1' } }), { status: 401, code: 'bad_key' })
  // A good key without task read can still upload: kept, and the person pastes the task.
  const noRead = rig([compai], async (url) => (url.endsWith('/v1/tasks') ? reply(403, { message: 'Forbidden' }) : reply(201, { id: 'att_1' })))
  assert.equal((await noRead.service.connect(PERSON, { destination: 'compai', fields: { apiKey: 'comp_key', userId: 'usr_1' } })).connected, true)
  assert.equal((await r.service.send(PERSON, { destination: 'compai', attestationId: 'att1', target: 'https://app.trycomp.ai/org_1/tasks/tsk_abc123' })).ref, 'att_9')
  await assert.rejects(r.service.send(PERSON, { destination: 'compai', attestationId: 'att1', target: 'task 1' }), { code: 'invalid_request', message: /tsk_/ })
})

test('Probo: the person\'s own Probo address, Bearer token, a GraphQL multipart upload (operations, map, part 0), GraphQL errors in its words', async () => {
  const r = rig([probo], async (url, init) => {
    assert.equal(url, 'https://probo.acme.example/api/console/v1/graphql')
    if (init.headers['content-type'] === 'application/json') {
      // The check at connect: the console schema's Query.viewer.
      assert.match(JSON.parse(init.body).query, /viewer \{ id \}/)
      if (init.headers.authorization !== 'Bearer probo_tok') return reply(200, { errors: [{ message: 'authentication required' }], data: null })
      return reply(200, { data: { viewer: { id: 'usr_1' } } })
    }
    assert.equal(init.headers.authorization, 'Bearer probo_tok')
    const parts = readMultipart(init)
    assert.deepEqual(parts.map((p) => p.name), ['operations', 'map', '0'])
    const ops = JSON.parse(parts[0].text)
    assert.equal(ops.query, PROBO_MUTATION)
    assert.deepEqual(JSON.parse(parts[1].text), { 0: ['variables.input.file'] })
    assert.equal(parts[2].contentType, 'application/pdf', 'not application/octet-stream, which Probo refuses')
    if (ops.variables.input.internalControlId === 'ic_bad') return reply(200, { errors: [{ message: 'internal control not found' }] })
    assert.deepEqual(ops.variables.input, { internalControlId: 'ic_1234', file: null })
    return reply(200, { data: { uploadInternalControlEvidence: { evidenceEdge: { node: { id: 'evd_1' } } } } })
  })
  await assert.rejects(r.service.connect(PERSON, { destination: 'probo', fields: { address: 'http://probo.acme.example', apiKey: 'probo_tok' } }), { message: /https address/ })
  await r.service.connect(PERSON, { destination: 'probo', fields: { address: 'probo.acme.example/', apiKey: 'probo_tok' } })
  assert.deepEqual(r.accounts.get('u1:probo').config, { address: 'https://probo.acme.example' })
  assert.equal(r.accounts.get('u1:probo').checked, true)
  await assert.rejects(r.service.connect(PERSON, { destination: 'probo', fields: { address: 'probo.acme.example', apiKey: 'typo' } }), { status: 401, code: 'bad_key' })
  // An address that is not Probo's: nothing kept.
  const notProbo = rig([probo], async () => reply(200, '<html>hello</html>', { 'content-type': 'text/html' }))
  await assert.rejects(notProbo.service.connect(PERSON, { destination: 'probo', fields: { address: 'www.example.com', apiKey: 'probo_tok' } }), { code: 'invalid_request', message: /did not answer like Probo/ })
  assert.equal(notProbo.sealed.size, 0)
  assert.equal((await r.service.send(PERSON, { destination: 'probo', attestationId: 'att1', target: 'ic_1234' })).ref, 'evd_1')
  await assert.rejects(r.service.send(PERSON, { destination: 'probo', attestationId: 'att1', target: 'ic_bad' }), { status: 400, message: 'Probo did not take the file: internal control not found' })
})

test('Hyperproof (an operator turns it on): client credentials as a form per region, controls listed, the file as `proof` on the control', async () => {
  const r = rig([hyperproof], async (url, init) => {
    if (url === 'https://accounts.hyperproof.eu/oauth/token') {
      assert.equal(init.headers['content-type'], 'application/x-www-form-urlencoded')
      const form = new URLSearchParams(init.body)
      assert.deepEqual([form.get('grant_type'), form.get('client_id'), form.get('client_secret')], ['client_credentials', 'hp_cid', 'hp_secret'])
      return reply(200, { access_token: 'hp_tok', expires_in: 3600 })
    }
    assert.equal(init.headers.authorization, 'Bearer hp_tok')
    if (url === 'https://api.hyperproof.eu/v1/controls') return reply(200, [{ id: 'ctl1', controlIdentifier: 'AC-1', name: 'Access policy' }])
    if (url === 'https://api.hyperproof.eu/v1/controls/ctl1/proof') {
      assert.deepEqual(readMultipart(init).map((p) => p.name), ['proof'])
      return reply(201, { id: 'proof1' })
    }
    return reply(404, {})
  }, { settings: { enable: ['hyperproof'] } })
  await r.service.connect(PERSON, { destination: 'hyperproof', fields: { clientId: 'hp_cid', clientSecret: 'hp_secret', region: 'eu' } })
  assert.deepEqual((await r.service.targets(PERSON, { destination: 'hyperproof' })).targets, [{ id: 'ctl1', label: 'AC-1 Access policy' }])
  assert.equal((await r.service.send(PERSON, { destination: 'hyperproof', attestationId: 'att1', target: 'ctl1' })).ref, 'proof1')
  const hidden = rig([hyperproof], async () => reply(200, {}))
  await assert.rejects(hidden.service.connect(PERSON, { destination: 'hyperproof', fields: {} }), { code: 'no_destination' })
  const moved = rig([hyperproof], async (url) => (url === 'https://login.hyperproof.example/token' ? reply(200, { access_token: 't' }) : reply(404, {})), { settings: { enable: ['hyperproof'], hyperproof: { tokenUrl: { us: 'https://login.hyperproof.example/token' } } } })
  await moved.service.connect(PERSON, { destination: 'hyperproof', fields: { clientId: 'a', clientSecret: 'b', region: 'us' } })
  assert.equal(moved.calls[0].url, 'https://login.hyperproof.example/token', 'an operator may enter the token address')
})

test('OneTrust (an operator turns it on): its own host only, the file uploaded with a JSON part, then attached to the control implementation', async () => {
  const r = rig([onetrust], async (url, init) => {
    const u = new URL(url)
    assert.equal(u.host, 'acme.my.onetrust.com')
    if (u.pathname === '/api/access/v1/oauth/token') return reply(200, { access_token: 'ot_tok', expires_in: 3600 })
    assert.equal(init.headers.authorization, 'Bearer ot_tok')
    if (u.pathname === '/api/document/v2/attachments') {
      const parts = readMultipart(init)
      assert.deepEqual(parts.map((p) => [p.name, p.contentType]), [['file', 'application/pdf'], ['attachment', 'application/json']])
      const meta = JSON.parse(parts[1].text)
      assert.deepEqual(meta.RefIds, [CONTROL])
      assert.equal(meta.FileName, 'slatebox-report-att1.pdf')
      return reply(201, { Id: TENANT, FileName: 'slatebox-report-att1.pdf' })
    }
    if (u.pathname === `/api/controls/v1/control-implementations/${CONTROL}/attachments`) {
      assert.deepEqual(JSON.parse(init.body).controlAttachmentRequests[0].attachmentId, TENANT)
      return reply(204)
    }
    return reply(404, {})
  }, { settings: { enable: ['onetrust'] } })
  await assert.rejects(r.service.connect(PERSON, { destination: 'onetrust', fields: { host: 'evil.example.com', clientId: 'a', clientSecret: 'b' } }), { message: /must end in onetrust.com/ })
  await r.service.connect(PERSON, { destination: 'onetrust', fields: { host: 'acme.my.onetrust.com', clientId: 'ot_cid', clientSecret: 'ot_secret' } })
  assert.equal((await r.service.send(PERSON, { destination: 'onetrust', attestationId: 'att1', target: CONTROL })).ref, TENANT)
})

test('AuditBoard (hidden until an operator enters its documented paths): client credentials on the customer\'s host, one attachment upload', async () => {
  const settings = { enable: ['auditboard'], auditboard: { tokenPath: '/oauth/token', attachmentsPath: '/api/v1/attachments', attachableType: 'Control' } }
  const r = rig([auditboard], async (url, init) => {
    if (url === 'https://acme.auditboardapp.com/oauth/token') return reply(200, { access_token: 'ab_tok' })
    assert.equal(url, 'https://acme.auditboardapp.com/api/v1/attachments')
    assert.equal(init.headers.authorization, 'Bearer ab_tok')
    const parts = readMultipart(init)
    assert.deepEqual(parts.map((p) => [p.name, p.fileName ? 'file' : p.text]), [['attachable_id', '42'], ['attachable_type', 'Control'], ['file', 'file']])
    return reply(201, { id: 9 })
  }, { settings })
  await assert.rejects(r.service.connect(PERSON, { destination: 'auditboard', fields: { host: 'acme.example.com', clientId: 'a', clientSecret: 'b' } }), { message: /auditboardapp.com/ })
  await r.service.connect(PERSON, { destination: 'auditboard', fields: { host: 'acme.auditboardapp.com', clientId: 'ab_cid', clientSecret: 'ab_secret' } })
  assert.equal((await r.service.send(PERSON, { destination: 'auditboard', attestationId: 'att1', target: '42' })).ref, '9')
  const noPaths = rig([auditboard], async () => reply(200, {}), { settings: { enable: ['auditboard'] } })
  assert.equal((await noPaths.service.list(PERSON)).destinations.length, 0)
})
