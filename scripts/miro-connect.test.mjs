// Disconnect Miro (miro.disconnect, enterprise/server/miro): the person's grant is ended at Miro and
// forgotten here, through the real sealed vault (enterprise/server/credentials.mjs) and the action
// registry. Mirrors linear-connect.test.mjs for the one Miro action no test covered:
//   - a connected person disconnects: Miro's revoke gets that person's token and the app's id, and
//     the sealed token and the account row are gone;
//   - Miro refusing (or not answering) the revoke still forgets the grant here, and says revoked false;
//   - another person, an agent or an app connected to Slatebox cannot end someone's Miro connection.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/miro-connect.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import { randomBytes } from 'node:crypto'
import { createMiroService, MIRO_ADDRESS, MIRO_SCOPES } from '../enterprise/server/miro/miro.mjs'
import { miroActions } from '../enterprise/server/miro/actions.mjs'
import { createVault, credentialId } from '../enterprise/server/credentials.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { loadMasterKey } from '../web/app/server/metering/vault.mjs'

const APP = { clientId: '3458764500000000000', clientSecret: 'miro-app-secret' }
const json = (status, body) => ({ status, ok: status >= 200 && status < 300, text: async () => JSON.stringify(body), json: async () => body })
const person = (userId) => ({ kind: 'person', userId, scopes: ['slates:read', 'slates:write'] })
const ana = person('ana')
// What disconnect answers (the registry adds its own mode field).
const ended = ({ disconnected, revoked }) => ({ disconnected, revoked })

function credentialMemory() {
  const rows = new Map()
  return {
    rows,
    get: async (id) => (rows.has(id) ? structuredClone(rows.get(id)) : null),
    put: async (doc) => void rows.set(doc._id, structuredClone(doc)),
    update: async (id, set) => void (rows.has(id) && Object.assign(rows.get(id), structuredClone(set))),
    claim: async () => true,
    release: async () => {},
    remove: async (id) => void rows.delete(id),
  }
}

// A stand-in Miro: each person's sign-in gets its own access token; revoke answers `revokeStatus`.
function rig({ revokeStatus = 204, revokeThrows = false } = {}) {
  const revokes = []
  let issued = 0
  const fetch = async (url, init = {}) => {
    const u = new URL(url)
    if (u.pathname === '/v1/oauth/token') {
      issued += 1
      return json(200, { access_token: `miro_at_${issued}`, token_type: 'bearer', expires_in: 3599, scope: 'boards:read', refresh_token: `miro_rt_${issued}` })
    }
    if (u.pathname === '/v1/oauth-token') return json(200, { team: { id: '3074457', name: 'Acme' }, user: { id: '30744', name: 'Ana' } })
    if (u.pathname === '/v2/oauth/revoke') {
      revokes.push({ method: init.method, body: JSON.parse(init.body) })
      if (revokeThrows) throw new Error('socket hang up')
      return json(revokeStatus, {})
    }
    return json(404, {})
  }
  const store = credentialMemory()
  const vaultLog = []
  const vault = createVault({
    store,
    master: loadMasterKey({ SLATEBOX_KEY_ENCRYPTION_KEY: randomBytes(32).toString('base64') }),
    fetch,
    secretFor: (registration) => (registration.provider === 'miro' ? APP.clientSecret : null),
    log: (entry) => vaultLog.push(entry),
  })
  const accounts = new Map()
  const accountStore = { get: async (id) => accounts.get(id) || null, put: async (doc) => void accounts.set(doc._id, doc), remove: async (id) => void accounts.delete(id), all: async () => [...accounts.values()] }
  const audits = []
  const service = createMiroService({ vault, accounts: accountStore, signIn: { startNative: async () => ({ flowId: 'f1', authHost: 'miro.com' }) }, fetch, apps: async () => ({ miro: APP }), audit: (e) => audits.push(e), log: { warn: () => {} } })
  const registry = createAppRegistry({ extraActions: miroActions(() => service), deps: { loadUser: async (id) => ({ _id: id, orgId: 'org' }) } })
  const connect = (userId) => service.finishInstall({ userId, redirectUri: 'https://app.example/connectors/oauth/callback', scopes: [...MIRO_SCOPES] }, `code-${userId}`)
  const sealed = (userId) => store.rows.get(credentialId(userId, MIRO_ADDRESS)) || null
  return { service, registry, connect, sealed, store, accounts, revokes, audits, vaultLog }
}

test('a connected person disconnects: Miro ends their grant, and the sealed token and the account row are gone', async () => {
  const r = rig()
  await r.connect('ana')
  assert.ok(r.sealed('ana'), 'connected: a sealed grant')
  assert.ok(!JSON.stringify(r.sealed('ana')).includes('miro_at_1'), 'sealed, never in the clear')
  assert.equal((await r.registry.run(ana, 'miro.status', {})).body.connected, true)

  const out = await r.registry.run(ana, 'miro.disconnect', {})
  assert.equal(out.status, 200)
  assert.deepEqual(ended(out.body), { disconnected: true, revoked: true })
  assert.equal(r.revokes.length, 1)
  assert.equal(r.revokes[0].method, 'POST')
  assert.deepEqual(r.revokes[0].body, { accessToken: 'miro_at_1', clientId: APP.clientId, clientSecret: APP.clientSecret })
  assert.equal(r.sealed('ana'), null, 'the sealed token is gone')
  assert.equal(r.accounts.has('ana'), false, 'the Miro account row is gone')
  assert.equal((await r.registry.run(ana, 'miro.status', {})).body.connected, false)
  assert.deepEqual(r.audits.at(-1), { action: 'miro.disconnected', userId: 'ana' })
  assert.ok(!JSON.stringify(r.audits).includes('miro_at'), 'no token in the audit trail')
  // A second disconnect has nothing to end and says so plainly.
  assert.deepEqual(ended((await r.registry.run(ana, 'miro.disconnect', {})).body), { disconnected: true, revoked: false })
  assert.equal(r.revokes.length, 1)
})

for (const [name, options] of [['refuses', { revokeStatus: 400 }], ['is not answering', { revokeThrows: true }]]) {
  test(`Miro ${name} the revoke: the grant is still forgotten here, and revoked says false`, async () => {
    const r = rig(options)
    await r.connect('ana')
    const out = await r.registry.run(ana, 'miro.disconnect', {})
    assert.deepEqual(ended(out.body), { disconnected: true, revoked: false })
    assert.equal(r.revokes.length, 1, 'Miro was asked')
    assert.equal(r.sealed('ana'), null, 'a failed revoke never keeps the token')
    assert.equal(r.accounts.has('ana'), false)
    assert.equal(r.vaultLog.at(-1)?.kind, 'revoke_failed')
    assert.ok(!JSON.stringify(r.vaultLog).includes('miro_at'), 'the log names no token')
  })
}

test("another person, an agent or a connected app cannot end someone's Miro connection", async () => {
  const r = rig()
  await r.connect('ana')
  // Bo disconnects: only Bo's own (absent) connection is touched.
  assert.deepEqual(ended((await r.registry.run(person('bo'), 'miro.disconnect', {})).body), { disconnected: true, revoked: false })
  // An agent token: people only.
  await assert.rejects(r.registry.run({ kind: 'agent', userId: 'ana', tokenId: 't1', scopes: ['slates:read', 'slates:write'] }, 'miro.disconnect', {}), { status: 403, code: 'session_required' })
  // An app connected to Slatebox (OAuth) acting for Ana.
  await assert.rejects(miroActions(() => r.service).find((a) => a.id === 'miro.disconnect').handler({ ...ana, oauth: { clientId: 'some-app' } }, {}), { status: 403, code: 'connected_app_refused' })
  assert.equal(r.revokes.length, 0, 'Miro was never asked to end Ana\'s grant')
  assert.ok(r.sealed('ana'), "Ana's grant is still there")
  assert.equal((await r.registry.run(ana, 'miro.status', {})).body.connected, true)
})
