// Slatebox Cloud Connect: renewing and ending what was connected through Cloud (docs/cloud-connect.md
// §4, §5). The split key (Cloud alone can't open a grant, the install alone holds no refresh token),
// renewals through Cloud with backoff when it can't be reached, the vendor's refusal, revocation from
// both sides, a person removed on the install, and 90-day expiry.
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { createGrants, openRefresh } from '../enterprise/server/connect-hub/grants.mjs'
import { memoryTable } from '../enterprise/server/connect-hub/store.mjs'
import { CONNECT_PATHS } from '../web/app/imports/api/common/connect-protocol.mjs'
import { ADMIN, PERSON, cloudWithInstall, connectVendor, installBroker, pair } from './connect-test-kit.mjs'

const RESOURCE = 'https://mcp.hubspot.com'

async function connected(t, { vendorFetch } = {}) {
  const { cloud, install, hub } = await cloudWithInstall()
  t.after(() => cloud.close())
  await pair(install, cloud)
  await install.pairing.setServices(ADMIN, { broker: true })
  const side = await installBroker(install, { vendorFetch })
  const flow = await connectVendor({ cloud, install, broker: side.broker, userId: PERSON })
  await side.broker.finish({ handoff: flow.back.searchParams.get('handoff'), installState: flow.back.searchParams.get('installState'), binding: flow.started.binding })
  const grant = [...hub.tables.grants.rows.values()][0]
  return { cloud, install, hub, grant, ...side }
}

test('split key: Cloud alone cannot open a grant; the right grantKey does, once per request', async () => {
  const kek = randomBytes(32)
  const grants = createGrants({ rows: memoryTable(), kek })
  const { grantId, grantKey } = await grants.issue({ installId: 'ci_a', subject: 's'.repeat(32), vendor: 'hubspot', resource: RESOURCE, refreshToken: 'vrt_secret' })
  const doc = await grants.get(grantId)
  assert.ok(!JSON.stringify(doc).includes('vrt_secret'))
  assert.ok(!JSON.stringify(doc).includes(grantKey), 'the grantKey is never stored on Cloud')
  assert.throws(() => openRefresh({ kek, grantId, grantKey: randomBytes(32).toString('base64url'), sealed: doc.sealedRefresh }), { code: 'bad_grant_key' })
  assert.throws(() => openRefresh({ kek: randomBytes(32), grantId, grantKey, sealed: doc.sealedRefresh }), { code: 'bad_grant_key' }, 'the install\'s key alone does not open it either')
  assert.equal((await grants.open({ grantId, installId: 'ci_a', grantKey })).refreshToken, 'vrt_secret')
  await assert.rejects(grants.open({ grantId, installId: 'ci_b', grantKey }), { code: 'grant_not_found' }, 'another install')
})

test('renewing goes through Cloud: a new access token sealed to the install, the refresh token rotated on Cloud', async (t) => {
  const { install, hub, vault, store, grant } = await connected(t)
  const first = await vault.tokenFor(PERSON, RESOURCE)
  const renewed = await vault.tokenFor(PERSON, RESOURCE, { force: true })
  assert.match(renewed, /^vat_/)
  assert.notEqual(renewed, first)
  const after = await hub.tables.grants.get(grant._id)
  assert.notDeepEqual(after.sealedRefresh, grant.sealedRefresh, 'rotated')
  assert.ok(after.renewedAt)
  assert.equal([...store.rows.values()][0].status, 'ok')
  assert.ok(install.net.requests.includes(`POST ${CONNECT_PATHS.grants}/${grant._id}/refresh`))
})

test('Cloud unreachable: the sign-in is renewing with backoff, never needs_sign_in', async (t) => {
  const { install, vault, store, vaultClock } = await connected(t)
  install.net.down = true
  await assert.rejects(vault.tokenFor(PERSON, RESOURCE, { force: true }), { code: 'renewing', message: 'Renewing through Slatebox Cloud…' })
  let row = [...store.rows.values()][0]
  assert.equal(row.status, 'renewing')
  assert.equal(row.renewAttempts, 1)
  assert.ok(new Date(row.renewAt).getTime() - vaultClock.now() <= 30_000 + 50)
  // within the backoff nothing is sent
  const sent = install.net.requests.length
  await assert.rejects(vault.tokenFor(PERSON, RESOURCE, { force: true }), { code: 'renewing' })
  assert.equal(install.net.requests.length, sent)
  vaultClock.advance(31_000)
  await assert.rejects(vault.tokenFor(PERSON, RESOURCE, { force: true }), { code: 'renewing' })
  row = [...store.rows.values()][0]
  assert.equal(row.renewAttempts, 2)
  assert.ok(new Date(row.renewAt).getTime() - vaultClock.now() > 50_000, 'backs off to a minute')
  install.net.down = false
  vaultClock.advance(61_000)
  assert.match(await vault.tokenFor(PERSON, RESOURCE, { force: true }), /^vat_/)
  row = [...store.rows.values()][0]
  assert.equal(row.status, 'ok')
  assert.equal(row.renewAttempts, 0)
})

test('the vendor refuses a renewal: needs sign-in on both sides, no retry loop', async (t) => {
  const { hub, vault, store, grant } = await connected(t)
  hub.vendor.refresh.clear()
  await assert.rejects(vault.tokenFor(PERSON, RESOURCE, { force: true }), { code: 'needs_sign_in' })
  assert.equal([...store.rows.values()][0].status, 'needs_sign_in')
  const onCloud = await hub.tables.grants.get(grant._id)
  assert.equal(onCloud.status, 'needs_sign_in')
  assert.equal(onCloud.sealedRefresh, undefined)
})

test('Disconnect on the install: every grant revoked at the vendor through Cloud, Cloud told, keys wiped here', async (t) => {
  const { install, hub, store, grant, audits } = await connected(t)
  const installId = install.state.peek().installId
  const out = await install.pairing.disconnect(ADMIN)
  assert.deepEqual(out, { state: 'unpaired' })
  assert.equal(hub.vendor.revoked.length, 1, 'the refresh token ended at the vendor')
  assert.equal((await hub.tables.grants.get(grant._id)).status, 'revoked')
  assert.equal((await hub.tables.grants.get(grant._id)).sealedRefresh, undefined)
  const onCloud = await hub.tables.installs.get(installId)
  assert.equal(onCloud.status, 'revoked')
  assert.equal(onCloud.signJwk, undefined)
  assert.equal(store.rows.size, 0)
  assert.equal(install.state.peek().identity, undefined, 'keys wiped here')
  assert.ok(audits.some((a) => a.action === 'cloudConnect.vendorDisconnected'))
  assert.ok(install.audits.some((a) => a.action === 'cloudConnect.disconnected'))
  assert.ok(hub.audits.some((a) => a.action === 'connectGrant.revoked') && hub.audits.some((a) => a.action === 'connectInstall.removed'))
})

test('Disconnect while Cloud is unreachable: wiped here at once, the delete retried until Cloud hears it', async (t) => {
  const { install, hub, store } = await connected(t)
  const installId = install.state.peek().installId
  install.net.down = true
  const out = await install.pairing.disconnect(ADMIN)
  assert.equal(out.pendingDelete, true)
  assert.equal(store.rows.size, 0)
  const row = install.state.peek()
  assert.equal(row.state, 'unpaired')
  assert.equal(row.identity, undefined)
  assert.deepEqual(Object.keys(row.pendingDelete.sealed), ['sign'], 'only the signing key is kept, for the delete')
  assert.equal(await install.pairing.current(), null, 'nothing else can be signed')
  install.net.down = false
  await install.pairing.status(ADMIN)
  assert.equal(install.state.peek().pendingDelete, undefined)
  assert.equal((await hub.tables.installs.get(installId)).status, 'revoked')
})

test('Remove server on Cloud: refreshes stop at once; the install wipes its connections on its next call', async (t) => {
  const dropboxRevokes = []
  const { install, hub, vault, store } = await connected(t, { vendorFetch: async (url, init) => dropboxRevokes.push([url, init.headers.authorization]) })
  const installId = install.state.peek().installId
  await hub.hub.installs.revoke(installId, { by: 'team-admin', reason: 'team' })
  assert.equal([...hub.tables.grants.rows.values()].every((g) => g.sealedRefresh === undefined), true, 'every sealed refresh token deleted')
  // the access token already handed out still works at the vendor until it expires (the Remove dialog says so)
  assert.match(await vault.tokenFor(PERSON, RESOURCE), /^vat_/)
  // the install's next call learns it was removed
  await install.pairing.remote(ADMIN)
  const row = install.state.peek()
  assert.equal(row.state, 'revoked')
  assert.ok(row.removedAt)
  assert.equal(row.identity, undefined)
  assert.equal(store.rows.size, 0, 'connections made through Cloud are gone here')
  assert.ok(install.audits.some((a) => a.action === 'cloudConnect.removedByCloud'))
  assert.equal((await install.pairing.status(ADMIN)).state, 'revoked')
  // suspended (reversible) answers install_suspended, and nothing is wiped
  const other = await cloudWithInstall()
  t.after(() => other.cloud.close())
  await pair(other.install, other.cloud)
  await other.hub.hub.installs.suspend(other.install.state.peek().installId)
  const remote = await other.install.pairing.remote(ADMIN)
  assert.equal(remote.status.status, 'suspended')
  assert.equal(other.install.state.peek().state, 'paired')
  assert.equal(dropboxRevokes.length, 0, 'HubSpot takes no access-token-only revocation')
})

test('a person removed on the install: Cloud forgets their grants', async (t) => {
  const { install, hub, grant } = await connected(t)
  assert.equal(await install.pairing.forgetPerson(PERSON), true)
  assert.equal((await hub.tables.grants.get(grant._id)).status, 'revoked')
})

test('one connection disconnected while Cloud is unreachable: removed here, its revoke retried, forgotten after 7 days', async (t) => {
  const { install, hub, vault, store, grant, pendingRevokes, vaultClock } = await connected(t)
  install.net.down = true
  const out = await vault.remove(PERSON, RESOURCE)
  assert.deepEqual({ removed: out.removed, revokePending: out.revokePending }, { removed: true, revokePending: true })
  assert.equal(store.rows.size, 0, 'gone here at once')
  const [kept] = pendingRevokes.rows.values()
  assert.equal(kept.grantId, grant._id)
  assert.ok(kept.grantKey?.data && !JSON.stringify(kept).includes('vrt_'), 'only the grantKey, sealed')
  assert.equal((await hub.tables.grants.get(grant._id)).status, 'active', 'Cloud has not heard yet')
  // still down: tried again, kept
  assert.deepEqual(await vault.retryConnectRevokes(), { done: 0, left: 1 })
  // Cloud back: ended at the vendor through Cloud, and forgotten there
  install.net.down = false
  const revokedBefore = hub.vendor.revoked.length
  assert.deepEqual(await vault.retryConnectRevokes(), { done: 1, left: 0 })
  assert.equal((await hub.tables.grants.get(grant._id)).status, 'revoked')
  assert.equal(hub.vendor.revoked.length, revokedBefore + 1, 'the refresh token ended at the vendor')
  assert.equal(pendingRevokes.rows.size, 0)
  // a revoke that never got through: after 7 days Cloud is told to forget it (no key needed)
  await pendingRevokes.put({ ...kept, _id: 'cg_lost', grantId: grant._id, grantKey: { v: 1, keyId: 'gone', iv: '', tag: '', data: '' } })
  await hub.tables.grants.set(grant._id, { status: 'active', sealedRefresh: { v: 1 } })
  install.net.down = true
  assert.deepEqual(await vault.retryConnectRevokes(), { done: 0, left: 1 })
  install.net.down = false
  vaultClock.advance(8 * 86_400_000)
  assert.deepEqual(await vault.retryConnectRevokes(), { done: 1, left: 0 })
  const forgotten = await hub.tables.grants.get(grant._id)
  assert.equal(forgotten.status, 'revoked')
  assert.equal(forgotten.reason, 'forgotten')
  assert.equal(forgotten.sealedRefresh, undefined)
})

test('Cloud forgets a grant its install signs for, with no key or a key that does not open it; never another install\'s', async (t) => {
  const { install, hub, grant } = await connected(t)
  // another install can't forget it
  const stranger = await hub.hub.broker.forget({ _id: 'ci_someoneelse0000000000', orgId: 'x' }, grant._id).catch((error) => error)
  assert.equal(stranger.code, 'grant_not_found')
  // a revoke with a key that does not open it: forgotten all the same
  const wrong = await install.pairing.client.post(`${CONNECT_PATHS.grants}/${grant._id}/revoke`, { grantKey: 'x'.repeat(43) })
  assert.equal(wrong.revoked, false)
  assert.equal((await hub.tables.grants.get(grant._id)).status, 'revoked')
})

test('a vendor switched off on Cloud stops renewals too (sign in again with your own app); revoking still works', async (t) => {
  const { install, hub, vault, store, grant } = await connected(t)
  hub.state.settings = { cloudConnect: { ...hub.state.settings.cloudConnect, vendors: { hubspot: false, dropbox: false, box: false } } }
  await assert.rejects(vault.tokenFor(PERSON, RESOURCE, { force: true }), { code: 'needs_sign_in' })
  assert.equal([...store.rows.values()][0].status, 'needs_sign_in', 'no retry loop')
  // the broker switched off entirely: renewals stop as well, revoke still ends it
  hub.state.settings = { cloudConnect: { ...hub.state.settings.cloudConnect, services: { models: true, listen: true, broker: false }, vendors: { hubspot: true } } }
  const refused = await install.pairing.client.post(`${CONNECT_PATHS.grants}/${grant._id}/refresh`, { grantKey: 'x'.repeat(43) }).catch((error) => error)
  assert.ok(['vendor_not_eligible', 'bad_grant_key'].includes(refused.code), refused.code)
  const out = await vault.remove(PERSON, RESOURCE)
  assert.equal(out.removed, true)
  assert.equal((await hub.tables.grants.get(grant._id)).status, 'revoked')
})

test('a hand-off that does not open asks for a new sign-in, never retries forever', async () => {
  const { createVault } = await import('../enterprise/server/credentials.mjs')
  const { memoryCredentials, testMaster } = await import('./connect-test-kit.mjs')
  const store = memoryCredentials()
  const master = testMaster()
  const vault = createVault({ store, master, fetch, connect: { refresh: async () => { throw Object.assign(new Error('x'), { code: 'bad_handoff' }) }, revoke: async () => true } })
  await vault.save({ userId: PERSON, address: RESOURCE, resource: RESOURCE, issuer: 'https://i', kind: 'oauth', tokens: { accessToken: 'a', expiresAt: Date.now() - 1 }, via: { kind: 'connect', grantId: 'cg_' + 'a'.repeat(24), grantKey: 'k'.repeat(43), vendor: 'hubspot' } })
  await assert.rejects(vault.tokenFor(PERSON, RESOURCE), { code: 'needs_sign_in' })
})

test('a person removed while Cloud is unreachable: forgotten on Cloud once it is back', async (t) => {
  const { install, hub, grant } = await connected(t)
  install.net.down = true
  assert.equal(await install.pairing.forgetPerson(PERSON), false)
  assert.equal(install.state.peek().pendingForget.length, 1)
  assert.ok(!install.state.peek().pendingForget.includes(PERSON), 'the pseudonymous id, not the account id')
  install.net.down = false
  await install.pairing.status(ADMIN)
  assert.deepEqual(install.state.peek().pendingForget, [])
  assert.equal((await hub.tables.grants.get(grant._id)).status, 'revoked')
})

test('a server not seen for 90 days expires: keys and sealed refresh tokens deleted', async (t) => {
  const { install, hub, grant } = await connected(t)
  const installId = install.state.peek().installId
  await hub.tables.installs.set(installId, { lastSeenAt: Date.now() - 91 * 86_400_000 })
  assert.equal(await hub.hub.installs.expireStale(), 1)
  const doc = await hub.tables.installs.get(installId)
  assert.equal(doc.status, 'expired')
  assert.equal(doc.signJwk, undefined)
  assert.equal((await hub.tables.grants.get(grant._id)).sealedRefresh, undefined)
  assert.ok(hub.audits.some((a) => a.action === 'connectInstall.expired'))
})
