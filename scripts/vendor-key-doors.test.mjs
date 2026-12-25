// Every box that takes another service's key: the person's own Slatebox password or address, which a browser may have
// filled in, is refused in plain words, and neither sent to that service nor kept. The real services on the real check
// (server/metering/key-box-meteor.js); the other side is a stand-in in this process.
import './enterprise-resolve.mjs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

await import('../web/app/server/metering/key-box-meteor.js')
const { createRecipeService } = await import('../enterprise/server/recipes/service.mjs')
const { rig, reply } = await import('./evidence-rig.mjs')
const { Accounts, db } = meteor

const PASSWORD = 'Correct-Horse-Battery-Staple-2026'
const TOKEN = 'Ab3dEf6hIj9kLm2nOp5qRs8tUv1wXy4zAb3dEf6hIj9kLm2nOp5qRs8tUv1wXy4z', UUID = '11111111-2222-3333-4444-555555555555'
const REAL = 'q7RkT2mZx9LwB4nVc8HsJ1dFg6PyA3eU'
const hashOf = (words) => createHash('sha256').update(words).digest('hex')
const compared = []
Accounts._checkPasswordAsync = async (user, typed) => { // eslint-disable-line no-underscore-dangle
  compared.push(typed)
  return user.services.password.bcrypt === hashOf(typed) ? { userId: user._id } : { userId: user._id, error: new meteor.Meteor.Error(403, 'Incorrect password') }
}
const person = (userId) => ({ kind: 'person', userId, scopes: ['slates:write'] })
const tries = (userId) => [...db.apiRateWindows.docs.values()].find((doc) => doc._id.startsWith(`quota:key-box:${userId}:900:`))?.count ?? 0

// their passwords: one like any other, one shaped like a cloud's token, one like its secret key
const PEOPLE = { ana: PASSWORD, tok: TOKEN, uid: UUID }
beforeEach(async () => {
  meteor.resetDb()
  compared.length = 0
  for (const [_id, password] of Object.entries(PEOPLE)) await db.users.insertOne({ _id, orgId: 'A', profile: { firstName: _id }, emails: [{ address: `${_id}@x.example`, verified: true }], services: { password: { bcrypt: hashOf(password) } } })
})

/** Refused in these words; nothing in `out` (what was sent, what was kept) and the words do not repeat what was typed. */
async function refused(asked, words, out, typed = PASSWORD) {
  const error = await asked.then(() => ({ message: 'it was taken' }), (e) => e)
  assert.match(error.message, words)
  assert.equal(error.status ?? 400, 400)
  assert.deepEqual(out, [], 'nothing sent, nothing kept')
  assert.ok(!error.message.includes(typed))
}

test("a cloud's key for recipes", async () => {
  const sent = []
  const service = createRecipeService({
    store: {}, queue: {}, runner: {}, audit: async () => {}, emailsOf: async (userId) => [`${userId}@x.example`],
    clouds: { connectKey: async (userId, provider, given) => { sent.push(given); return { connected: true } } },
  })
  const connect = (userId, given) => service.cloudsConnect(person(userId), given)
  for (const provider of ['hetzner', 'linode']) await refused(connect('tok', { provider, token: TOKEN }), /^That is your Slatebox password, not a read-only .*token\./, sent, TOKEN)
  const keys = { accessKey: 'SCWABCDEFGHIJKLMNOPQ', projectId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' }
  await refused(connect('uid', { provider: 'scaleway', ...keys, secretKey: UUID }), /^That is your Slatebox password, not a secret key\./, sent, UUID)
  assert.equal(tries('uid'), 2, 'the access key, then the secret key: each compared is a try, and a match ends it')
  await refused(connect('ana', { provider: 'hetzner', token: 'ana@x.example' }), /^That is your Slatebox email address/, sent, 'ana@x.example')
  await refused(connect('ana', { provider: 'hetzner', token: PASSWORD }), /does not look like a read-only API token/, sent)
  assert.equal(tries('ana'), 0, 'the look of the key comes before a try')
  for (let i = 0; i < 8; i += 1) await connect('tok', { provider: 'linode', token: REAL + String(i).padStart(9, '0') })
  assert.equal(sent.length, 8)
  // ten tries with the two refused: past them nothing is compared, sent or kept
  const before = compared.length
  await assert.rejects(connect('tok', { provider: 'linode', token: `${REAL}000000099` }), /^RecipeRefused: Too many tries\./)
  assert.deepEqual([sent.length, compared.length], [8, before])
})

const tool = Object.freeze({
  id: 'faketool', name: 'Fake Tool', auth: 'apiKey', fields: [{ id: 'clientId', label: 'Client id', secret: true, mask: false }, { id: 'apiKey', label: 'API key', secret: true }, { id: 'contact', label: 'Contact', required: false }],
  accept: ['application/pdf'], maxBytes: 1024, target: { label: 'Control', parse: (raw) => `${raw}` },
  hosts: () => ['api.fake.test'], headers: (ctx) => ({ authorization: `Bearer ${ctx.secrets.apiKey}` }),
  async verify(ctx) { const { json } = await ctx.call('GET', 'https://api.fake.test/me'); return { account: json.name } },
  async upload() { return { ref: 'e1' } },
})

test("a compliance tool's key", async () => {
  const r = rig([tool], async () => reply(200, { name: 'Acme' }), { emailsOf: async () => ['ana@x.example'] })
  const connect = (fields) => r.service.connect(person('ana'), { destination: 'faketool', fields })
  const out = () => [...r.calls, ...r.sealed.keys()]
  await refused(connect({ clientId: 'acme', apiKey: PASSWORD }), /^That is your Slatebox password, not an API key\./, out())
  await refused(connect({ clientId: PASSWORD, apiKey: REAL }), /^That is your Slatebox password, not a client id\./, out())
  assert.equal(tries('ana'), 3)
  await refused(connect({ clientId: 'acme', apiKey: 'ana@x.example' }), /^That is your Slatebox email address/, out(), 'ana@x.example')
  await refused(connect({ clientId: 'acme' }), /^Enter api key\./, out())
  assert.equal(tries('ana'), 3, 'the look of each field comes before a try')
  assert.deepEqual(out(), [], 'after all of them')
  assert.equal((await connect({ clientId: 'acme', apiKey: REAL, contact: 'ana@x.example' })).connected, true, 'their address where an address belongs')
  assert.equal(r.calls.length, 1)
})

// ---------- the other places a key or a client secret is typed ----------

const master = { key: Buffer.alloc(32, 7), keyId: 'testkey1' }
const memory = (kept) => {
  const docs = new Map()
  return { docs, get: async (id = 'app') => docs.get(id) || null, all: async () => [...docs.values()], put: async (...args) => { const doc = args.at(-1); docs.set(doc._id ?? args[0], doc); kept.push(doc) }, remove: async (id = 'app') => docs.delete(id) }
}

test("an outside agent's key, on a slate and as an integration: never sent to that server; an agent's own call has no browser", async () => {
  const { createConnectorService } = await import('../enterprise/server/service.mjs')
  const out = []
  const service = createConnectorService({ fetch: async () => {}, session: { discover: async (address, fetch, { token }) => { out.push(token) } }, vault: { available: () => true, save: async (doc) => out.push(doc.tokens.accessToken) } })
  const use = (key, kind = 'person') => service.useKey({ ...person('ana'), kind }, { address: 'https://mcp.example.com/mcp', key })
  for (const key of [PASSWORD, ` ${PASSWORD} `, `Bearer ${PASSWORD}`]) await refused(use(key), /^That is your Slatebox password, not a key\./, out)
  assert.equal(tries('ana'), 5, 'as typed, and as it would be sent')
  await use(REAL)
  assert.equal(tries('ana'), 6, 'the same value is compared once')
  assert.deepEqual(out, [REAL, REAL])
  compared.length = 0
  await use(REAL, 'agent')
  assert.deepEqual(compared, [])
})

test("an integration app's client secret and signing secret", async () => {
  const { createIntegrationApps } = await import('../enterprise/server/integration-apps.mjs')
  const kept = [], store = createIntegrationApps({ rows: memory(kept), master, log: { warn() {} } })
  const set = (values) => store.set({ actor: { kind: 'person', userId: 'ana' }, provider: 'slack', clientId: '123.456', ...values })
  await refused(set({ clientSecret: PASSWORD }), /^That is your Slatebox password, not a client secret\./, kept)
  await refused(set({ clientSecret: REAL, signingSecret: PASSWORD }), /^That is your Slatebox password, not a signing secret\./, kept)
  await refused(set({ clientSecret: 'ana@x.example' }), /^That is your Slatebox email address, not a client secret\./, kept, 'ana@x.example')
  await set({ clientSecret: REAL, signingSecret: UUID })
  assert.equal(kept.length, 1)
})

test("the GitHub App's secrets as typed; GitHub's own answer is typed by nobody", async () => {
  const { createGithubAppSettings } = await import('../enterprise/server/recipes/vendors/github/app-settings.mjs')
  const kept = [], app = createGithubAppSettings({ rows: memory(kept), master, flows: {} })
  const set = (values, more) => app.set({ actor: { kind: 'person', userId: 'ana' }, values, ...more })
  await refused(set({ clientSecret: PASSWORD }), /^That is your Slatebox password, not a client secret\./, kept)
  await refused(set({ clientSecret: REAL, webhookSecret: PASSWORD }), /^That is your Slatebox password, not a webhook secret\./, kept)
  await set({ clientSecret: REAL })
  compared.length = 0
  await set({ clientSecret: REAL }, { typed: false })
  assert.deepEqual([kept.length, compared], [2, []])
})

test("a school roster's client secret: the school's server is not asked", async () => {
  const { createRosterService } = await import('../web/app/server/roster/service.mjs')
  const { memoryCollection } = await import('./fixtures/roster/memory-store.mjs')
  const asked = [], stores = Object.fromEntries(['users', 'organizations', 'permissions', 'projects', 'projectAccess', 'slates', 'connections', 'identities', 'classes', 'runs', 'held'].map((name) => [name, memoryCollection()]))
  await stores.users.insertOne({ _id: 'ana', emails: [{ address: 'ana@x.example', verified: true }] })
  const service = createRosterService({ stores, io: { newId: () => 'r1', now: () => Date.UTC(2026, 11, 24), audit: async () => {}, log() {}, isServerAdmin: async () => true, seal: (_owner, text) => text, open: (_owner, text) => text,
    readers: { oneroster: (_connection, secret) => ({ probe: async () => { asked.push(secret); throw new Error('that is far enough') } }) } } })
  const connect = (values) => service.connectOneRoster(person('ana'), { baseUrl: 'https://sis.example.test', clientId: 'a', clientSecret: REAL, ...values })
  await refused(connect({ clientSecret: PASSWORD }), /^That is your Slatebox password, not a client secret\./, asked)
  await refused(connect({ clientId: 'ana@x.example' }), /^That is your Slatebox email address, not a client id\./, asked, 'ana@x.example')
  await assert.rejects(connect(), /that is far enough/)
  assert.deepEqual(asked, [REAL])
})

test("a sign-in provider's client secret, for this server and for a team's single sign-on", async () => {
  const { createSignInProviders } = await import('../web/app/server/social-signin/store.mjs')
  const { createTeamSso } = await import('../web/app/server/sso/admin.mjs')
  const kept = [], providers = createSignInProviders({ rows: memory(kept), master, origin: () => 'https://slate.example.com', cacheMs: 0 })
  const set = (secret) => providers.set({ service: 'github', clientId: 'Iv1.0123456789abcdef', secret }, { userId: 'ana' })
  await refused(set(PASSWORD), /^That is your Slatebox password, not a client secret\./, kept)
  await set(REAL)
  assert.equal(kept.length, 1)
  const saved = [], sso = createTeamSso({
    store: { connections: { forTeam: async () => [], insert: async (doc) => { saved.push(doc) } }, people: { teamAdmins: async () => [], person: async () => null } },
    env: { cloud: true, master, origin: 'https://slate.example.com', now: () => Date.UTC(2026, 11, 24), newId: () => 'c1', gate: async () => true, discover: async () => { saved.push('asked') } },
  })
  const save = (clientSecret) => sso.saveConnection({ _id: 'ana', orgId: 'A', isOrgOwner: true, isAdmin: true }, { preset: 'okta', issuer: 'https://acme.okta.com', clientId: 'cid', clientSecret })
  await refused(save(PASSWORD), /^That is your Slatebox password, not a client secret\./, saved)
  await save(REAL)
  assert.equal(saved.length, 2)
})
