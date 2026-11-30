// Slatebox Cloud Connect: pairing a self-hosted install with a Cloud team (docs/cloud-connect.md §3).
// The device purpose and its scope isolation, registration with the device token, the per-request
// assertion (signature, audience, method and URL, body hash, lifetime, single use, bad signatures
// counted by address and staff alerted), the binding of a pairing to one key and address, key rotation,
// the team's server cap, and that nothing answers with the flag off.
// Real code on both sides over HTTP on this computer (scripts/connect-test-kit.mjs).
import test from 'node:test'
import assert from 'node:assert/strict'
import { DEVICE_CLIENTS, createDeviceFlow, memoryWindowCounter } from '../web/app/server/oauth/device.mjs'
import { memoryCollection, memoryDb } from './team-export-store.mjs'
import { CONNECT_PATHS, CONNECT_SCOPE, connectHubFlags, installConnectOn } from '../web/app/imports/api/common/connect-protocol.mjs'
import { openIdentity } from '../web/app/server/cloud-connect/identity.mjs'
import { ADMIN, PERSON, cloudWithInstall, pair, startInstall, testMaster } from './connect-test-kit.mjs'

const KEY = 'k'.repeat(43)

test('the device purpose: its own scope, resource and words; never mixed with another purpose; off unless enabled', async () => {
  const purpose = DEVICE_CLIENTS['slatebox-server'].purposes.connect
  assert.deepEqual([...purpose.scopes], [CONNECT_SCOPE])
  assert.equal(purpose.resourcePath, CONNECT_PATHS.installs)
  assert.equal(purpose.tokenSeconds, 900)
  assert.ok(purpose.shows.dataFlows.length >= 7, '/device shows what passes through Cloud')
  assert.ok(purpose.shows.terms.length >= 3, '/device shows the Connect terms')
  const db = memoryDb()
  const meteorView = (c) => ({ insertAsync: async (doc) => (await c.insertOne({ _id: String(Math.random()), ...doc })).insertedId, findOneAsync: async (s) => (await c.findOne(s)) ?? undefined, updateAsync: async (s, u) => (await c.updateOne(s, u)).matchedCount, find: (s) => ({ fetchAsync: () => c.find(s).toArray() }) })
  const flow = (enabled) => createDeviceFlow({ grants: meteorView(memoryCollection('g')), apiTokens: meteorView(db.apiTokens), users: meteorView(db.users), origin: 'https://app.slatebox.com', counter: memoryWindowCounter(), enabled })
  await assert.rejects(flow((p) => p !== 'connect').authorize({ clientId: 'slatebox-server', scope: CONNECT_SCOPE, ip: '1.2.3.4' }), { error: 'invalid_scope' })
  await assert.rejects(flow(() => true).authorize({ clientId: 'slatebox-server', scope: `${CONNECT_SCOPE} team:export`, ip: '1.2.3.4' }), { error: 'invalid_scope' })
  await assert.rejects(flow(() => true).authorize({ clientId: 'slatebox-cli', scope: CONNECT_SCOPE, ip: '1.2.3.4' }), { error: 'invalid_scope' }, 'the installer client never pairs')
  // bound to one server: its signing key and its address, or no sign-in at all
  await assert.rejects(flow(() => true).authorize({ clientId: 'slatebox-server', scope: CONNECT_SCOPE, ip: '1.2.3.4' }), { error: 'invalid_request' }, 'no key, no address')
  await assert.rejects(flow(() => true).authorize({ clientId: 'slatebox-server', scope: CONNECT_SCOPE, ip: '1.2.3.4', binding: { signingKey: KEY, origin: 'http://slatebox.example.com' } }), { error: 'invalid_request' }, 'plain http on a public address')
  const granted = await flow(() => true).authorize({ clientId: 'slatebox-server', scope: CONNECT_SCOPE, ip: '1.2.3.4', binding: { signingKey: KEY, origin: 'https://slatebox.example.com/path?x=1' } })
  assert.match(granted.user_code, /^[A-Z]{4}-[A-Z]{4}$/)
})

test('/device shows the server it pairs: the key\'s fingerprint, the address, and the approver\'s team', async (t) => {
  const { cloud, install } = await cloudWithInstall()
  t.after(() => cloud.close())
  const started = await install.pairing.start(ADMIN)
  assert.equal(started.origin, 'https://slatebox.acme.internal', 'the server\'s page shows its address to compare')
  const shown = await cloud.device.describe({ userCode: started.signIn.userCode, user: { _id: cloud.account._id } })
  assert.deepEqual(shown.server, { origin: 'https://slatebox.acme.internal', fingerprint: started.fingerprint })
  assert.deepEqual(shown.approver, { team: 'Acme', teamAdmin: true })
})

test('one approval pairs one server: only the approved key at the approved address, and only once', async (t) => {
  const { cloud, install, hub } = await cloudWithInstall()
  t.after(() => cloud.close())
  await install.pairing.start(ADMIN)
  const { createCloudClient } = await import('../web/app/server/selfhost-options/cloud-client.mjs')
  const { newIdentity } = await import('../web/app/server/cloud-connect/identity.mjs')
  const other = newIdentity({ master: testMaster() })
  // a sign-in approved for this server's key and address, its token then used by whoever holds it
  const attacker = createCloudClient({ origin: cloud.origin })
  const grant = await attacker.deviceAuthorize({ scope: CONNECT_SCOPE, label: 'Acme intranet', binding: { signingKey: install.state.peek().identity.signJwk.x, origin: 'https://slatebox.acme.internal' } })
  await cloud.approve(grant.user_code)
  const token = await attacker.deviceToken({ deviceCode: grant.device_code })
  const register = (body) => attacker.send(CONNECT_PATHS.installs, { method: 'POST', bearer: token.access_token, json: body }).then((r) => r.data, (error) => error)
  const theirs = await register({ label: 'Acme intranet', origin: 'https://slatebox.acme.internal', signJwk: other.signJwk, boxJwk: other.boxJwk })
  assert.equal(theirs.code, 'binding_mismatch', 'another key')
  const elsewhere = await register({ label: 'Acme intranet', origin: 'https://evil.example.com', signJwk: install.state.peek().identity.signJwk, boxJwk: install.state.peek().identity.boxJwk })
  assert.equal(elsewhere.code, 'binding_mismatch', 'another address')
  // the approved key and address: once
  const first = await register({ label: 'Acme intranet', origin: 'https://slatebox.acme.internal', signJwk: install.state.peek().identity.signJwk, boxJwk: install.state.peek().identity.boxJwk })
  assert.match(first.installId, /^ci_/)
  const again = await register({ label: 'Acme intranet', origin: 'https://slatebox.acme.internal', signJwk: install.state.peek().identity.signJwk, boxJwk: install.state.peek().identity.boxJwk })
  assert.equal(again.code, 'unauthorized', 'the token was used up')
  assert.equal((await hub.tables.installs.list({})).length, 1)
})

test('flags: everything off by default, on Cloud and on the install', () => {
  const off = connectHubFlags({})
  assert.equal(off.enabled, false)
  assert.deepEqual({ ...off.services }, { models: false, listen: false, broker: false })
  assert.deepEqual({ ...off.vendors }, { hubspot: false, dropbox: false, box: false })
  assert.equal(connectHubFlags({ cloudConnect: { services: { models: true } } }).services.models, false, 'a service needs the kill switch on')
  assert.equal(connectHubFlags({ cloudConnect: { enabled: true, services: { broker: true }, vendors: { box: true } } }).vendors.box, false, 'Box stays off until its terms are read')
  assert.equal(installConnectOn({}), false)
  assert.equal(installConnectOn({ public: { selfhost: { cloudConnect: true } } }), true)
  assert.equal(installConnectOn({ public: { edition: 'cloud', selfhost: { cloudConnect: true } } }), false, 'never on Cloud itself')
})

test('pairing: admin only, keys sealed here, public keys only on Cloud, the device token thrown away', async (t) => {
  const { cloud, install, hub } = await cloudWithInstall()
  t.after(() => cloud.close())
  await assert.rejects(install.pairing.start(PERSON), { code: 'admin_required' })
  const noVault = await startInstall({ cloud, master: null })
  await assert.rejects(noVault.pairing.start(ADMIN), { code: 'no_vault' })

  const started = await install.pairing.start(ADMIN)
  assert.equal(started.state, 'signing_in')
  assert.match(started.fingerprint, /^[0-9A-F]{4}(-[0-9A-F]{4}){3}$/)
  assert.ok(!JSON.stringify(started).includes('device_code'), 'the device code stays in memory')
  const view = await pair(install, cloud)
  assert.equal(view.team.name, 'Acme')
  assert.equal(view.pairedBy, 'Alice')
  assert.ok(!('identity' in view) && !JSON.stringify(view).includes('PRIVATE KEY'))
  const row = install.state.peek()
  assert.equal(row.state, 'paired')
  assert.ok(!JSON.stringify(row).includes('PRIVATE KEY'), 'private keys are sealed in the vault')
  assert.ok(!JSON.stringify(row).includes('sbo_'), 'no device token is kept')
  const onCloud = await hub.tables.installs.get(row.installId)
  assert.equal(onCloud.status, 'active')
  assert.equal(onCloud.orgId, 'teamAcme0000001')
  assert.equal(onCloud.signJwk.d, undefined)
  assert.equal(onCloud.fingerprint, view.fingerprint)
  assert.deepEqual(install.audits.map((a) => a.action), ['cloudConnect.paired'])
  assert.deepEqual(hub.audits.map((a) => a.action), ['connectInstall.paired'])
  // a second pairing is refused while paired
  await assert.rejects(install.pairing.start(ADMIN), { code: 'already_paired' })
})

async function signedFetch({ cloud, install, method = 'GET', path, body, mutate = (p) => p, tokenOverride }) {
  const paired = await install.pairing.current()
  const raw = body === undefined ? '' : JSON.stringify(body)
  const token = tokenOverride || paired.identity.mint({ installId: paired.installId, htm: method, htu: cloud.origin + path, body: raw, audience: cloud.origin })
  const finalToken = mutate(token)
  const response = await fetch(cloud.origin + path, { method, headers: { authorization: `Bearer ${finalToken}`, ...(body !== undefined && { 'content-type': 'application/json' }) }, ...(body !== undefined && { body: raw }) })
  return { status: response.status, json: await response.json().catch(() => null), token }
}

test('assertions: signature, audience, method, URL, body, lifetime, single use; bad signatures counted by address', async (t) => {
  const { cloud, install, hub } = await cloudWithInstall()
  t.after(() => cloud.close())
  await pair(install, cloud)
  const ok = await signedFetch({ cloud, install, path: CONNECT_PATHS.status })
  assert.equal(ok.status, 200)
  assert.equal(ok.json.status, 'active')
  assert.deepEqual(ok.json.services, { models: true, listen: true, broker: true })
  assert.ok(!JSON.stringify(ok.json).match(/\$\d|USD|price/i), 'no prices for a self-hosted server')

  assert.equal((await fetch(cloud.origin + CONNECT_PATHS.status)).status, 401, 'unsigned')
  const paired = await install.pairing.current()
  const mint = (fields) => paired.identity.mint({ installId: paired.installId, htm: 'GET', htu: cloud.origin + CONNECT_PATHS.status, body: '', audience: cloud.origin, ...fields })
  assert.equal((await signedFetch({ cloud, install, path: CONNECT_PATHS.status, tokenOverride: mint({ audience: 'https://elsewhere.test' }) })).json.error.code, 'bad_assertion', 'another audience')
  assert.equal((await signedFetch({ cloud, install, path: CONNECT_PATHS.status, tokenOverride: mint({ htm: 'POST' }) })).status, 401, 'another method')
  assert.equal((await signedFetch({ cloud, install, path: CONNECT_PATHS.status, tokenOverride: mint({ htu: cloud.origin + CONNECT_PATHS.usage }) })).status, 401, 'another URL')
  // a body that is not the one signed
  const tampered = await fetch(cloud.origin + CONNECT_PATHS.keys, { method: 'POST', headers: { authorization: `Bearer ${paired.identity.mint({ installId: paired.installId, htm: 'POST', htu: cloud.origin + CONNECT_PATHS.keys, body: '{"a":1}', audience: cloud.origin })}` }, body: '{"a":2}' })
  assert.equal(tampered.status, 401)
  // an expired assertion (minted 10 minutes ago)
  const old = openIdentity({ master: install.master, stored: install.state.peek().identity, now: () => Date.now() - 600_000 })
  assert.equal((await signedFetch({ cloud, install, path: CONNECT_PATHS.status, tokenOverride: old.mint({ installId: paired.installId, htm: 'GET', htu: cloud.origin + CONNECT_PATHS.status, body: '', audience: cloud.origin }) })).status, 401)

  // used once: the same assertion again is refused, and locks nothing out (a retry signs afresh)
  const once = mint({})
  assert.equal((await signedFetch({ cloud, install, path: CONNECT_PATHS.status, tokenOverride: once })).status, 200)
  const replay = await signedFetch({ cloud, install, path: CONNECT_PATHS.status, tokenOverride: once })
  assert.equal(replay.status, 401)
  assert.equal(replay.json.error.code, 'replay')
  assert.equal((await signedFetch({ cloud, install, path: CONNECT_PATHS.status })).status, 200, 'not locked out')
  // forged signatures naming this server: counted against the address they come from, never the
  // server; past the limit that address waits, and three times in an hour tell staff
  const forged = (token) => token.slice(0, -4) + (token.endsWith('AAAA') ? 'BBBB' : 'AAAA')
  for (let i = 0; i < 20; i += 1) assert.equal((await signedFetch({ cloud, install, path: CONNECT_PATHS.status, mutate: forged })).status, 401)
  const limited = await signedFetch({ cloud, install, path: CONNECT_PATHS.status, mutate: forged })
  assert.equal(limited.status, 429)
  assert.equal(limited.json.error.code, 'rate_limited')
  assert.deepEqual(hub.alerts, [])
  await signedFetch({ cloud, install, path: CONNECT_PATHS.status, mutate: forged })
  await signedFetch({ cloud, install, path: CONNECT_PATHS.status, mutate: forged })
  assert.equal(hub.alerts.length, 1)
  assert.equal(hub.alerts[0].kind, 'connect_bad_signatures')
  assert.ok(!JSON.stringify(hub.alerts).includes('127.0.0.1'), 'a hash of the address, not the address')
  // the server they named is not locked out: a request it really signed goes through
  const real = await install.pairing.client.get(CONNECT_PATHS.status).catch((error) => error)
  assert.equal(real.status, 'active', 'its own requests still work (they come from the same test address, but sign properly)')
  // the logs keep the route template and the status, never a body or a header
  assert.ok(hub.routeLog.every((entry) => Object.keys(entry).every((k) => ['kind', 'route', 'status', 'ms', 'error'].includes(k))))
  assert.ok(!JSON.stringify(hub.routeLog).includes('Bearer'))
})

test('key rotation: signed with the old key; the old key stops working; people keep their ids', async (t) => {
  const { cloud, install, hub } = await cloudWithInstall()
  t.after(() => cloud.close())
  await pair(install, cloud)
  const before = await install.pairing.current()
  const subject = before.identity.subjectFor(PERSON)
  const oldToken = before.identity.mint({ installId: before.installId, htm: 'GET', htu: cloud.origin + CONNECT_PATHS.status, body: '', audience: cloud.origin })
  const rotated = await install.pairing.rotateKeys(ADMIN)
  assert.notEqual(rotated.fingerprint, before.identity.fingerprint)
  assert.equal((await signedFetch({ cloud, install, path: CONNECT_PATHS.status })).status, 200, 'the new key works')
  assert.equal((await signedFetch({ cloud, install, path: CONNECT_PATHS.status, tokenOverride: oldToken })).status, 401, 'the old key no longer checks out')
  assert.equal(install.state.peek().nextIdentity, undefined, 'the next key is served only during the rotation')
  assert.deepEqual(await install.pairing.wellKnown(), { signingKeys: [install.state.peek().identity.signJwk.x] })
  assert.equal((await install.pairing.current()).identity.subjectFor(PERSON), subject)
  assert.ok(hub.audits.some((a) => a.action === 'connectInstall.keysRotated'))
})

test('a team pairs at most 3 servers; a team not on the allowlist pairs none', async (t) => {
  const { cloud, hub } = await cloudWithInstall()
  t.after(() => cloud.close())
  for (let i = 0; i < 3; i += 1) await pair(await startInstall({ cloud }), cloud)
  const fourth = await startInstall({ cloud })
  const started = await fourth.pairing.start(ADMIN)
  await cloud.approve(started.signIn.userCode)
  fourth.clock.advance(6000)
  const refused = await fourth.pairing.follow(ADMIN)
  assert.equal(refused.state, 'failed')
  assert.equal(refused.error.code, 'connect_cap')
  hub.state.settings = { cloudConnect: { ...hub.state.settings.cloudConnect, orgs: [] } }
  const other = await startInstall({ cloud })
  const s2 = await other.pairing.start(ADMIN)
  await cloud.approve(s2.signIn.userCode)
  other.clock.advance(6000)
  assert.equal((await other.pairing.follow(ADMIN)).error.code, 'service_off')
})

test('with the flag off nothing answers, and an unpaired install never contacts Cloud', async (t) => {
  const { cloud, install, hub } = await cloudWithInstall()
  t.after(() => cloud.close())
  await pair(install, cloud)
  hub.state.on = false
  for (const path of [CONNECT_PATHS.status, CONNECT_PATHS.usage, CONNECT_PATHS.consent])
    assert.equal((await fetch(cloud.origin + path)).status, 404, path)
  assert.equal((await fetch(cloud.origin + CONNECT_PATHS.installs, { method: 'POST' })).status, 404)
  // an install that is not paired makes no request at all
  let calls = 0
  const { createPairing, memoryConnectState } = await import('../web/app/server/cloud-connect/pairing.mjs')
  const quiet = createPairing({
    cloud: { origin: 'https://app.slatebox.com', send: async () => { calls += 1 }, deviceAuthorize: async () => { calls += 1 }, deviceToken: async () => { calls += 1 } },
    state: memoryConnectState(), master: testMaster(), isServerAdmin: async () => true, install: { label: 'x', origin: 'https://x.internal', version: '1' },
  })
  assert.equal((await quiet.status(ADMIN)).state, 'unpaired')
  assert.equal(await quiet.serviceOn('models'), false)
  assert.equal(await quiet.remote(ADMIN), null)
  assert.equal(await quiet.forgetPerson(PERSON), false)
  assert.equal(calls, 0)
})
