// The boxes for a person's own AI or call key, on the real methods: Credits (keys.save) and Models (ai.update,
// Save, and ai.check, Test connection), and the administrator's for the server's keys (ai.keys.*). What is no key is refused in plain words before a provider is asked and
// before anything is kept; every provider's real keys go through.
// The provider is a stand-in in this process (node-fetch is replaced), so nothing leaves the machine.
// Run: node --import ./scripts/one-engine.mjs --test scripts/own-key-save.test.mjs
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

process.env.SLATEBOX_KEY_ENCRYPTION_KEY = randomBytes(32).toString('base64')
const sent = []
let status = 200
meteor.mock('node-fetch', { default: async (url, options = {}) => { sent.push({ url: String(url), key: options.headers?.Authorization ?? null }); return { ok: status === 200, status, headers: new Map(), body: null } } })
meteor.mock('server/cloud-lock-meteor', { cloudOn: () => true, paymentsOn: () => false, requireCloudLicense() {} })
meteor.Meteor.settings.metering = { enabled: true }
meteor.Meteor.settings.public.env = 'prod'
await import('../web/app/server/metering/meteor.js')
const { default: CONSTANTS } = await import('../web/app/imports/api/common/constants.js')
const { Accounts, db } = meteor
const cloud = (await import('../web/app/server/methods/ai/ai-settings.js')).aiSettings
// whether this is Slatebox Cloud is read once, when the file loads: a second copy of it is a self-hosted server
meteor.Meteor.settings.public.env = 'selfhost'
const onOwnServer = await import('../web/app/server/methods/ai/ai-settings.js?own-server')
assert.equal(onOwnServer.hosted, false)
const SERVERS = { cloud, 'self-hosted': onOwnServer.aiSettings }

// the administrators' actions as the page calls them, on the server's own key store
const { aiKeys, aiControlStore } = await import('../web/app/server/ai-control/index.mjs')
const { createAppRegistry } = await import('../web/app/server/actions/index.mjs')
const { principalFromUser } = await import('../web/app/server/actions/principal.mjs')
const { API_TOKEN_SCOPES } = await import('../web/app/server/api-token-core.mjs')
const registry = createAppRegistry({ deps: { aiKeys, aiControlStore, aiControlAdmin: async () => true } })

const PASSWORD = 'Correct-Horse-Battery-Staple-2026' // longer than any provider's shortest key
const DEEPINFRA = 'q7RkT2mZx9LwB4nVc8HsJ1dFg6PyA3eU'
const DAILY = '3f9a1c7e5b2d8046a1f3c5e7092b4d6883aa57c1e0f2946bd8375a6c1e4f0b29'
const OWN = { provider: 'openai-compatible', baseUrl: 'https://93.184.216.34/v1', model: 'desk' }
const compared = []
// Meteor's own check, with a quick hash in the place of bcrypt: the database never holds the words themselves
const hashOf = (words) => createHash('sha256').update(words).digest('hex')
Accounts._checkPasswordAsync = async (user, typed) => { // eslint-disable-line no-underscore-dangle
  compared.push(user._id)
  return user.services.password.bcrypt === hashOf(typed) ? { userId: user._id } : { userId: user._id, error: new meteor.Meteor.Error(403, 'Incorrect password') }
}

const as = (userId) => ({ userId, connection: { id: `c-${userId}`, clientAddress: '127.0.0.1' } })
const save = (input, userId = 'ana') => meteor.call('keys.save', as(userId), { owner: 'me', provider: 'deepinfra', ...(input.owner === 'team' && { teamId: 'A' }), ...input })
const said = async (input, userId) => {
  try { await save(input, userId); return null } catch (error) { assert.equal(error.error, 'invalid-key', error.message); return error.reason }
}
/** The same for the box under Models: how is 'update' (Save) or 'check' (Test connection). */
const models = (how, { ai = cloud, level = 'me' } = {}) => async ({ key, ...input }, userId = 'ana') => {
  const connection = { name: 'mine', type: 'openai', model: 'desk', ...input, ...(key !== undefined && { apiKey: key }) }
  try {
    await ai[how](userId, how === 'update' ? { level, connections: [connection] } : { level, connection })
    return null
  } catch (error) { assert.equal(error.code, 'invalid_request', error.message); return error.message }
}
/** The same for the administrator's box: how is 'add', 'rotate' or 'test'. */
const serverKeys = (how) => async ({ key, provider = 'deepgram', model, label }, userId = 'ana') => {
  try {
    await registry.run(principalFromUser({ _id: userId }, API_TOKEN_SCOPES), `ai.keys.${how}`, { provider, apiKey: key, ...(model && { model }), ...(label && { label }) })
    return null
  } catch (error) { assert.equal(error.status, 400, error.message); return error.message }
}
/** Refused in these words, and nobody but the person ever saw what they typed: no request, no row, no line in the log. */
async function refused(input, words, userId, box = said, what = input.key) {
  const lines = []
  const original = { ...console }
  for (const level of ['log', 'info', 'warn', 'error', 'debug']) console[level] = (...args) => lines.push(args.map(String).join(' '))
  let reason
  try { reason = await box(input, userId) } finally { Object.assign(console, original) }
  assert.match(reason || 'it was taken', words)
  assert.deepEqual(sent, [], 'the provider is not asked')
  assert.equal(db.providerKeys.docs.size, 0, 'nothing is kept')
  const typed = what.trim()
  assert.ok(![reason, ...lines].join('\n').includes(typed), 'and it is repeated nowhere')
  // (an email address is in the database as the account's own)
  if (!typed.includes('@')) assert.ok(!meteor.snapshot().includes(typed), 'nor written down')
}
/** How many tries of this account are counted in the quarter of an hour running now. */
const tries = (userId) => [...db.apiRateWindows.docs.values()].find((doc) => doc._id.startsWith(`quota:key-box:${userId}:900:`))?.count ?? 0
/** Everybody's count starts again. */
const freshTries = () => db.apiRateWindows.docs.clear()

beforeEach(async () => {
  meteor.resetDb()
  sent.length = 0
  compared.length = 0
  status = 200
  meteor.Meteor.settings.public.env = 'prod'
  const person = (_id, password) => ({
    _id, orgId: 'A', isOrgOwner: true, isAnonymous: false, createdAt: new Date('2026-01-01'), profile: { firstName: _id }, emails: [{ address: `${_id}@x.example`, verified: true }], services: password ? { password: { bcrypt: hashOf(password) } } : { google: { id: 'g1' } },
  })
  await db.organizations.insertOne({ _id: 'A', name: 'Team A' })
  for (const doc of [person('ana', PASSWORD), person('bo', 'tulip-River-Seven'), person('gil', null), person('eve', `${PASSWORD} `), person('dee', PASSWORD), person('kim', PASSWORD), person('lea', PASSWORD), person('mia', PASSWORD), person('zoe', PASSWORD), person('noa', PASSWORD)]) await db.users.insertOne(doc)
  for (const userId of ['ana', 'dee', 'kim', 'lea', 'mia', 'noa', 'zoe']) await db.permissions.insertOne({ _id: `p-${userId}`, userId, orgId: 'A', claimId: CONSTANTS.claims.admin._id })
})

test("the person's own sign-in is refused for every provider, for themselves and for their team", async () => {
  for (const input of [{ provider: 'deepinfra' }, { provider: 'daily' }, OWN]) {
    for (const owner of ['me', 'team']) await refused({ ...input, owner, key: PASSWORD }, /^That is your Slatebox password, not a key\..*paste the key itself\.$/)
  }
  await refused({ key: `  ${PASSWORD} ` }, /your Slatebox password/)
  await refused({ key: 'ana@x.example' }, /your Slatebox email address/)
})

test("an own model's short key goes through, and a short sign-in does not", async () => {
  await refused({ ...OWN, key: 'tulip-River-Seven' }, /your Slatebox password/, 'bo')
  for (const env of ['prod', 'selfhost']) {
    meteor.Meteor.settings.public.env = env
    freshTries()
    for (const key of ['ollama', 'EMPTY', 'x']) assert.equal(await said({ ...OWN, key }), null, `${env} ${key}`)
    freshTries()
    assert.equal(await said({ ...OWN, key: '' }), null, 'a model that needs no key')
    assert.equal(tries('ana'), 0, 'and is no try')
  }
  assert.deepEqual(sent.map((row) => row.key), ['Bearer ollama', 'Bearer EMPTY', 'Bearer x', null], 'the stand-in is asked on Cloud only')
})

test('spaces inside, or fewer characters than a key of that provider ever has: said so, and nothing is compared', async () => {
  for (const input of [{ provider: 'deepinfra' }, { provider: 'daily' }, OWN]) {
    await refused({ ...input, key: 'four words with spaces in them' }, /^A key has no spaces in it\./)
    await refused({ ...input, key: `Bearer ${DAILY}` }, /^A key has no spaces in it\./)
  }
  await refused({ provider: 'deepinfra', key: 'Summer-2026-in-Lisbon' }, /^That is too short to be a DeepInfra key\. Copy the whole key from DeepInfra\./)
  await refused({ provider: 'daily', key: 'Summer-2026-in-Lisbon' }, /^That is too short to be a Daily key\. Copy the whole key from Daily\./)
  assert.equal(await said({ key: '   ' }), 'Paste the whole key.')
  assert.deepEqual(compared, [])
})

test("each provider's real keys go through, asked once and kept sealed", async () => {
  for (const [input, host] of [
    [{ provider: 'deepinfra', key: DEEPINFRA }, 'api.deepinfra.com'],
    [{ provider: 'deepinfra', key: `jwt:${DEEPINFRA}.${DEEPINFRA}.${DEEPINFRA}` }, 'api.deepinfra.com'],
    [{ provider: 'daily', key: DAILY }, 'api.daily.co'],
    [{ ...OWN, key: 'sk-proj-Zk3_9f-Qp7LmT2xVb8Ns' }, '93.184.216.34'],
  ]) {
    sent.length = 0
    const row = await save({ ...input, key: ` ${input.key} ` })
    assert.equal(row.lastError, null)
    assert.deepEqual(sent.map((one) => [new URL(one.url).host, one.key]), [[host, `Bearer ${input.key}`]])
    assert.ok(!meteor.snapshot().includes(input.key), 'sealed')
  }
  // who signs in another way has no password here to compare with
  compared.length = 0
  assert.equal(await said({ key: DEEPINFRA }, 'gil'), null)
  assert.deepEqual(compared, [])
})

test('comparing is a try at a password: counted per account in the database, and past the limit nothing is compared, kept or sent', async () => {
  const guess = (i) => `${DEEPINFRA}${String(i).padStart(3, '0')}`
  for (let i = 0; i < 10; i += 1) assert.equal(await said({ key: guess(i) }), null)
  assert.equal(compared.length, 10)
  db.providerKeys.docs.clear()
  sent.length = 0
  // the right one is not told apart from any other now
  for (const key of [guess(10), PASSWORD, DEEPINFRA]) await refused({ key }, /^Too many tries\. Wait a few minutes, then try again\.$/)
  assert.equal(compared.length, 10)
  // another connection, another provider, the team's box: the same account, the same count
  await refused({ provider: 'daily', owner: 'team', key: DAILY }, /^Too many tries/)
  assert.equal(await said({ key: DEEPINFRA }, 'bo'), null, "somebody else's tries are their own")
  // the next quarter of an hour opens it again, up to 20 in an hour
  const { createWindowQuota } = await import('../web/app/server/actions/rate-limit.mjs')
  const { createKeyBox } = await import('../web/app/server/metering/key-box.mjs')
  let at = Date.UTC(2026, 11, 24, 9)
  let asked = 0
  const box = createKeyBox({ tries: createWindowQuota({ collection: db.apiRateWindows, now: () => at }), checkPassword: async () => { asked += 1; return false } })
  const quarter = async () => { for (let i = 0; i < 12; i += 1) await box({ _id: 'cy', services: { password: { argon2: 'hash' } } }, guess(i)); at += 15 * 60_000 }
  await quarter(); assert.equal(asked, 10)
  await quarter(); assert.equal(asked, 20)
  await quarter(); await quarter(); assert.equal(asked, 20)
  await quarter(); assert.equal(asked, 30, 'the next hour')
})

test('a sign-in that ends in a space is compared as it was typed, in every box', async () => {
  const key = `${PASSWORD} `
  for (const input of [{ provider: 'deepinfra' }, { provider: 'daily' }, OWN]) await refused({ ...input, key }, /^That is your Slatebox password/, 'eve')
  for (const how of ['update', 'check']) await refused({ key }, /^That is your Slatebox password/, 'eve', models(how))
})

// the providers of the box under Models: one with its own address, DeepInfra, another wire protocol, any address
const KINDS = [{ type: 'openai' }, { type: 'deepinfra' }, { type: 'anthropic' }, { type: 'openai-compatible', baseUrl: OWN.baseUrl }]

test("Models, Save and Test connection: the person's own sign-in is refused for every provider, for themselves and for their team", async () => {
  for (const how of ['update', 'check']) {
    for (const [server, userId] of [['cloud', 'dee'], ['self-hosted', 'kim']]) {
      for (const level of ['me', 'team']) {
        freshTries()
        const box = models(how, { ai: SERVERS[server], level })
        for (const kind of KINDS) await refused({ ...kind, key: PASSWORD }, /^That is your Slatebox password, not a key\..*paste the key itself\.$/, userId, box)
        await refused({ key: ` ${PASSWORD}  ` }, /^That is your Slatebox password/, userId, box)
        await refused({ key: `${userId}@x.example` }, /^That is your Slatebox email address/, userId, box)
        await refused({ key: 'someone@else.example' }, /^That looks like an email address/, userId, box)
      }
    }
  }
})

test('Models: spaces inside, or too short for that provider: said so, and nothing is compared', async () => {
  for (const how of ['update', 'check']) {
    for (const kind of KINDS) await refused({ ...kind, key: 'four words with spaces in them' }, /^A key has no spaces in it\./, 'lea', models(how))
    await refused({ type: 'deepinfra', key: 'Summer-2026-in-Lisbon' }, /^That is too short to be a DeepInfra key\./, 'lea', models(how))
  }
  assert.deepEqual(compared, [])
})

test('Models: real keys go through, a short one of an own model and none at all too, and a saved key stays without a try', async () => {
  for (const [server, ai] of Object.entries(SERVERS)) {
    freshTries()
    sent.length = 0
    const [store, check] = [models('update', { ai }), models('check', { ai })]
    const own = { name: 'desk', type: 'openai-compatible', baseUrl: OWN.baseUrl }
    for (const input of [{ key: 'sk-proj-Zk3_9f-Qp7LmT2xVb8Ns' }, { name: 'infra', type: 'deepinfra', key: DEEPINFRA }, { ...own, key: 'ollama' }]) {
      sent.length = 0
      freshTries()
      assert.equal(await check(input, 'bo'), null, server)
      assert.ok(sent.length && sent.every((row) => row.key === `Bearer ${input.key}`), `${server}: tested with the key`)
      sent.length = 0
      assert.equal(await store(input, 'bo'), null, server)
      assert.deepEqual(sent, [], 'saving asks nobody')
      assert.ok(input.key === 'ollama' || !meteor.snapshot().includes(input.key), 'sealed')
    }
    compared.length = 0
    // saved or tested again without typing the key or another model: they are the ones that were saved
    assert.equal(await store({ ...own }, 'bo'), null)
    assert.equal(await check({ ...own }, 'bo'), null)
    assert.ok(sent.length && sent.every((row) => row.key === 'Bearer ollama'), server)
    assert.equal(await store({ ...own, key: '' }, 'bo'), null, 'a model that needs no key')
    // who signs in another way has no password here to compare with
    assert.equal(await store({ key: DEEPINFRA }, 'gil'), null)
    assert.deepEqual(compared, [])
    // another model for the saved key: nobody typed a key, so nothing is compared
    assert.equal(await store({ ...own, model: 'other' }, 'bo'), null)
    assert.deepEqual(compared, [])
  }
})

test('one count of tries for every box: ten keys in a quarter of an hour, and a model beside a key is no try', async () => {
  const guess = (i) => `${DEEPINFRA}${String(i).padStart(3, '0')}`
  const boxes = [said, models('update'), models('check'), models('update', { ai: SERVERS['self-hosted'], level: 'team' })]
  for (let i = 0; i < 10; i += 1) assert.equal(await boxes[i % boxes.length]({ key: guess(i), ...(i % 4 && { model: `desk-${i}` }) }, 'lea'), null)
  assert.deepEqual([tries('lea'), compared.length], [10, 10])
  db.providerKeys.docs.clear()
  sent.length = 0
  compared.length = 0
  for (const box of [...boxes, serverKeys('add')]) for (const key of [guess(10), PASSWORD]) await refused({ key }, /^Too many tries\. Wait a few minutes, then try again\.$/, 'lea', box)
  assert.deepEqual(compared, [])
  // two tries left, a key of three values: the third is not compared any more
  freshTries()
  for (let i = 0; i < 8; i += 1) assert.equal(await said({ key: guess(i) }, 'dee'), null)
  db.providerKeys.docs.clear()
  sent.length = 0
  compared.length = 0
  for (const key of [`${DEEPINFRA}:${PASSWORD}`, `${DEEPINFRA}:${DAILY}`]) await refused({ provider: 'nounproject', key }, /^Too many tries/, 'dee', serverKeys('test'))
  assert.equal(compared.length, 2)
})

test('five connections with a new model each, tested and then saved in a row, all go through; the sixth waits', async () => {
  for (const [server, ai] of Object.entries(SERVERS)) {
    freshTries()
    sent.length = 0
    compared.length = 0
    const [check, store] = [models('check', { ai }), models('update', { ai })]
    const desk = (i) => ({ name: `desk-${i}`, model: `own/model-${i}`, key: `${DEEPINFRA}${i}` })
    for (let i = 1; i <= 5; i += 1) for (const box of [check, store]) assert.equal(await box(desk(i), 'lea'), null, `${server}: ${i}`)
    assert.deepEqual([tries('lea'), compared.length], [10, 10], server)
    db.providerKeys.docs.clear()
    sent.length = 0
    for (const box of [check, store]) await refused(desk(6), /^Too many tries\. Wait a few minutes, then try again\.$/, 'lea', box)
    assert.equal(compared.length, 10, 'past the limit nothing is compared')
  }
})

test('a change of the model alone is no try and is never refused, for any number of connections, with every try used up too', async () => {
  for (const [server, userId] of [['cloud', 'mia'], ['self-hosted', 'noa']]) {
    const ai = SERVERS[server]
    const list = (model, key, from = 0, to = 12) => Array.from({ length: to - from }, (_, i) => ({ name: `m${from + i}`, type: 'openai', model, ...(key && { apiKey: `${DEEPINFRA}${from + i}` }) }))
    const store = (connections) => ai.update(userId, { level: 'me', connections })
    for (const [from, to] of [[0, 10], [10, 12]]) { freshTries(); await store(list('one', true, from, to)) }
    freshTries()
    compared.length = 0
    await store(list('two'))
    assert.deepEqual([tries(userId), compared.length], [0, 0], server)
    for (let i = 0; i < 10; i += 1) await said({ key: `${DEEPINFRA}x${i}` }, userId)
    assert.match(await said({ key: DEEPINFRA }, userId), /^Too many tries/)
    await store(list('three'))
    assert.deepEqual([...db.providerKeys.docs.values()].filter((doc) => doc.model === 'three').length, 12, server)
    sent.length = 0
    assert.equal(await models('check', { ai })({ name: 'm0', model: 'four' }, userId), null)
    assert.ok(sent.length > 0, 'tested with the saved key')
    db.providerKeys.docs.clear()
  }
})

// ---------- the model's name beside a key ----------

test("a model's name is not the person's own address, with a key typed beside it or a saved one; it is never compared with the password", async () => {
  for (const owner of ['me', 'team']) await refused({ ...OWN, key: 'ollama', owner, model: ' Ana@x.example ' }, /^That is your Slatebox email address, not a model name\./, 'ana', said, 'ana@x.example')
  for (const [server, userId] of [['cloud', 'mia'], ['self-hosted', 'noa']]) {
    const ai = SERVERS[server]
    for (const how of ['update', 'check']) for (const level of ['me', 'team']) {
      freshTries()
      compared.length = 0
      for (const input of [{ type: 'openai', key: DEEPINFRA }, { type: 'deepinfra', key: DEEPINFRA }, { type: 'openai-compatible', baseUrl: OWN.baseUrl }]) {
        await refused({ ...input, model: `${userId}@x.example` }, /^That is your Slatebox email address, not a model name/, userId, models(how, { ai, level }), `${userId}@x.example`)
      }
      assert.deepEqual([tries(userId), compared], [0, []])
    }
    // the key was saved before
    assert.equal(await models('update', { ai })({ key: DEEPINFRA }, userId), null)
    freshTries()
    for (const how of ['update', 'check']) assert.match(await models(how, { ai })({ model: `${userId}@x.example` }, userId), /^That is your Slatebox email address, not a model name/)
    assert.equal([...db.providerKeys.docs.values()][0].model, 'desk')
    assert.equal(tries(userId), 0)
    // what was saved in earlier days and stays is not asked about again
    for (const doc of db.providerKeys.docs.values()) doc.model = `${userId}@x.example`
    for (const how of ['update', 'check']) assert.equal(await models(how, { ai })({ model: `${userId}@x.example` }, userId), null)
    db.providerKeys.docs.clear()
    sent.length = 0
  }
  // no try, and no answer about the password either
  assert.equal(await models('check')({ key: DEEPINFRA, model: PASSWORD }, 'mia'), null)
  assert.equal(tries('mia'), 1)
})

test("a model's real name goes through, one shaped like an address too", async () => {
  const names = ['llama3.2:latest', '@cf/meta/llama-3.1-8b-instruct', 'publishers/anthropic/models/claude-sonnet@v1.2', 'desk@lab.example']
  for (const model of names) {
    assert.equal(await said({ ...OWN, key: 'ollama', model }), null, model)
    freshTries()
    for (const how of ['update', 'check']) assert.equal(await models(how)({ key: DEEPINFRA, model }), null, `${how} ${model}`)
  }
})

test('Models: more keys at once than could ever be taken is said before a try is used', async () => {
  const save = (count, one) => cloud.update('zoe', { level: 'me', connections: Array.from({ length: count }, (_, i) => ({ name: `m${i}`, type: 'openai-compatible', baseUrl: OWN.baseUrl, model: `desk-${i}`, ...one(i) })) }).then(() => null, (error) => error.message)
  const keyed = (i) => ({ apiKey: `${DEEPINFRA}${i}` })
  assert.equal(await save(11, keyed), 'Add at most 10 keys at a time.')
  assert.equal(tries('zoe'), 0)
  assert.equal(db.providerKeys.docs.size, 0)
  assert.equal(await save(10, keyed), null, 'each with a new model')
  assert.equal(tries('zoe'), 10)
  // what is saved and stays is no try, however many there are
  assert.equal(await save(10, () => ({})), null)
  assert.equal(tries('zoe'), 10)
})

// ---------- the server's own keys ----------

test("the administrator's box for the server's keys: their own sign-in is refused by Save, Replace and Test, before the provider is asked", async () => {
  for (const how of ['add', 'rotate', 'test']) {
    freshTries()
    const box = serverKeys(how)
    await refused({ key: PASSWORD }, /^That is your Slatebox password, not a key\./, 'dee', box)
    await refused({ key: ` ${PASSWORD} ` }, /^That is your Slatebox password, not a key\./, 'dee', box)
    await refused({ key: `${PASSWORD} ` }, /^That is your Slatebox password, not a key\./, 'eve', box)
    await refused({ key: 'dee@x.example' }, /^That is your Slatebox email address, not a key\./, 'dee', box)
    await refused({ key: 'someone@else.example' }, /^That looks like an email address, not a key\./, 'dee', box)
    await refused({ key: 'four words with spaces in them' }, /^A key has no spaces in it\./, 'dee', box)
  }
  // a key of two parts: each of them, and the whole; what is asked for beside a key too
  for (const how of ['add', 'rotate', 'test']) {
    freshTries()
    const box = serverKeys(how), icons = { provider: 'nounproject' }, search = { provider: 'google-cse', key: DEEPINFRA }
    await refused({ ...icons, key: `${DEEPINFRA}:${PASSWORD}` }, /^That is your Slatebox password, not a key\./, 'dee', box, PASSWORD)
    await refused({ ...icons, key: `${PASSWORD}:${DEEPINFRA}` }, /^That is your Slatebox password, not a key\./, 'dee', box, PASSWORD)
    await refused({ ...icons, key: `dee@x.example:${DEEPINFRA}` }, /^That is your Slatebox email address, not a key\./, 'dee', box, 'dee@x.example')
    await refused({ ...search, model: 'dee@x.example' }, /^That is your Slatebox email address, not a search engine ID\./, 'dee', box, 'dee@x.example')
  }
  // what the key is called is kept as it was typed: not the password; an address may well be its name
  for (const how of ['add', 'rotate']) {
    freshTries()
    await refused({ key: DEEPINFRA, label: PASSWORD }, /^That is your Slatebox password, not a name\./, 'dee', serverKeys(how), PASSWORD)
  }
  freshTries()
  assert.equal(await serverKeys('add')({ key: DAILY, label: 'dee@x.example' }, 'dee'), null)
  db.providerKeys.docs.clear()
  freshTries()
  assert.equal(await serverKeys('test')({ provider: 'nounproject', key: `${DEEPINFRA}:${DAILY}` }, 'dee'), null)
  assert.equal(tries('dee'), 3, 'the whole and each part')
  // a real one is tested and kept
  freshTries()
  sent.length = 0
  assert.equal(await serverKeys('test')({ key: DEEPINFRA }, 'dee'), null)
  assert.ok(sent.length > 0, 'the provider is asked')
  assert.equal(await serverKeys('add')({ key: DEEPINFRA }, 'dee'), null)
  assert.equal(db.providerKeys.docs.size, 1)
  assert.equal(tries('dee'), 2)
  assert.ok(!meteor.snapshot().includes(DEEPINFRA), 'sealed')
  // a saved key tested again, and one moved here from the settings file, were typed by nobody
  compared.length = 0
  const [saved] = await aiKeys.list()
  await aiKeys.test({ actor: { userId: 'dee', principal: 'person' }, id: saved.id })
  await aiKeys.add({ actor: { userId: null, principal: 'system' }, provider: 'stability', apiKey: 'a key as the old file held it', source: 'settings', action: 'ai.keys.import' })
  assert.equal(db.providerKeys.docs.size, 2, 'moved as it is')
  assert.deepEqual(compared, [])
})
