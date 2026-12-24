// A sign-up counts once per person, not per account (launch day 2026-12-09: launch-watch counted 5 sign-ups for 3 people,
// because the funnel's people row goes with a deleted account and a remade account counted again). funnel-core.mjs
// firstSignup / backfillSignups / forget { signup }, server/growth/signup-keys.mjs, the Meteor glue in growth/meteor.js.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { SIGNUP_BACKFILL_MARK, SIGNUP_GONE_DAYS, SIGNUP_TTL_DAYS, createGrowthFunnel, ensureGrowthIndexes } from '../web/app/server/growth/funnel-core.mjs'
import { createSignupKeys, signupIdentities } from '../web/app/server/growth/signup-keys.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const T0 = Date.parse('2026-12-09T12:00:00Z')
const DAY = 86_400_000

const get = (doc, path) => path.split('.').reduce((v, k) => (v == null ? undefined : v[k]), doc)
function set(doc, path, value) {
  const keys = path.split('.')
  let at = doc
  for (const k of keys.slice(0, -1)) at = at[k] ??= {}
  at[keys.at(-1)] = value
}
function matches(doc, filter) {
  return Object.entries(filter).every(([path, want]) => {
    const have = get(doc, path)
    if (want && typeof want === 'object' && '$exists' in want) return (have !== undefined) === want.$exists
    if (want && typeof want === 'object' && '$in' in want) return Array.isArray(have) ? have.some((h) => want.$in.includes(h)) : want.$in.includes(have)
    return have === want
  })
}
// a stand-in raw collection; uniqueKeys: no element of `keys` on two rows (the unique multikey index)
function collection({ uniqueKeys = false } = {}) {
  const rows = new Map()
  let next = 0
  const indexes = []
  const dup = () => Object.assign(new Error('E11000'), { code: 11000 })
  const clash = (doc, self) => uniqueKeys && Array.isArray(doc.keys) && [...rows.values()].some((r) => r._id !== self && Array.isArray(r.keys) && r.keys.some((k) => doc.keys.includes(k)))
  return {
    rows,
    indexes,
    async insertOne(doc) {
      const _id = doc._id ?? `r${++next}`
      if (rows.has(_id) || clash(doc, _id)) throw dup()
      rows.set(_id, { ...structuredClone(doc), _id })
      return { insertedId: _id }
    },
    async findOne(filter) { return [...rows.values()].find((d) => matches(d, filter)) ?? null },
    find(filter) { const list = [...rows.values()].filter((d) => matches(d, filter)); return { async *[Symbol.asyncIterator]() { yield* list } } },
    async updateOne(filter, update, options = {}) {
      let doc = [...rows.values()].find((d) => matches(d, filter))
      if (!doc) {
        if (!options.upsert) return { matchedCount: 0, modifiedCount: 0 }
        doc = { _id: filter._id ?? `r${++next}` }
        for (const [k, v] of Object.entries(update.$setOnInsert || {})) set(doc, k, structuredClone(v))
        rows.set(doc._id, doc)
      }
      const nextDoc = structuredClone(doc)
      for (const [k, v] of Object.entries(update.$set || {})) set(nextDoc, k, v)
      for (const [k, v] of Object.entries(update.$inc || {})) set(nextDoc, k, (get(nextDoc, k) || 0) + v)
      for (const k of Object.keys(update.$unset || {})) delete nextDoc[k]
      for (const [k, v] of Object.entries(update.$addToSet || {})) {
        const list = get(nextDoc, k) || []
        for (const item of v.$each || [v]) if (!list.includes(item)) list.push(item)
        set(nextDoc, k, list)
      }
      if (clash(nextDoc, doc._id)) throw dup()
      rows.set(doc._id, nextDoc)
      return { matchedCount: 1, modifiedCount: 1 }
    },
    async updateMany(filter, update) {
      let n = 0
      for (const d of [...rows.values()]) if (matches(d, filter)) { const nd = structuredClone(d); for (const [k, v] of Object.entries(update.$set || {})) set(nd, k, v); rows.set(d._id, nd); n += 1 }
      return { matchedCount: n, modifiedCount: n }
    },
    async deleteOne(filter) { const d = [...rows.values()].find((x) => matches(x, filter)); if (d) rows.delete(d._id); return { deletedCount: d ? 1 : 0 } },
    async deleteMany(filter) { let n = 0; for (const d of [...rows.values()]) if (matches(d, filter)) { rows.delete(d._id); n += 1 } return { deletedCount: n } },
    async createIndex(spec, options) { indexes.push({ spec, options }) },
  }
}

// accounts: id → { createdAt, isAnonymous, emails, services }; signupKeys hashes them like the Meteor glue does
const HASH = createSignupKeys(Buffer.alloc(32, 7))
function setup({ welcome, withSignups = true, withKeys = true } = {}) {
  const clock = { at: T0 }
  const stores = { events: collection(), days: collection(), people: collection(), ...(withSignups && { signups: collection({ uniqueKeys: true }) }) }
  const accounts = {}
  const io = {
    welcome,
    account: async (id) => accounts[id] ?? null,
    state: async () => ({ slate: false, share: false, invite: false, paid: {} }),
    ...(withKeys && { signupKeys: async (id) => (accounts[id] ? HASH(accounts[id]) : []) }),
  }
  const funnel = createGrowthFunnel({ ...stores, io, on: () => true, now: () => clock.at, log: { warn() {} } })
  const signups = () => [...stores.days.rows.values()].filter((r) => r.step === 'signup').reduce((n, r) => n + r.n, 0)
  // a guest's browser reports a visit (the people row), then the guest saves with an address or a provider
  async function signUp(id, identity) {
    accounts[id] = { createdAt: new Date(clock.at), isAnonymous: true }
    await funnel.visit({ userId: id, input: { source: 'producthunt', first: true }, headers: {} })
    Object.assign(accounts[id], { isAnonymous: false }, identity)
    return funnel.step({ userId: id, step: 'signup' })
  }
  // what account deletion does (users.js deleteAccount → forgetGrowthOf)
  async function remove(id) {
    await funnel.forget(id)
    delete accounts[id]
  }
  return { funnel, stores, clock, accounts, signups, signUp, remove }
}

test('identities: each address (trimmed, lower case) and each provider id; the stored keys are keyed hashes, never the address', () => {
  const user = { emails: [{ address: ' Ana@Example.com ' }, { address: 'not-an-address' }], services: { google: { id: '1234' }, github: { id: 99 }, password: { bcrypt: 'x' } } }
  assert.deepEqual(signupIdentities(user), ['email:ana@example.com', 'google:1234', 'github:99'])
  assert.deepEqual(signupIdentities({}), [])
  assert.deepEqual(signupIdentities(null), [])
  const keys = HASH(user)
  assert.equal(keys.length, 3)
  for (const key of keys) assert.match(key, /^[0-9a-f]{32}$/)
  assert.ok(!JSON.stringify(keys).includes('ana'))
  // the same address however it is typed is the same key; another server key gives other hashes
  assert.deepEqual(HASH({ emails: [{ address: 'ANA@example.com' }] }), [keys[0]])
  assert.notDeepEqual(createSignupKeys(Buffer.alloc(32, 8))(user), keys)
  // without the server's key: no hashes at all (the funnel then counts once per account)
  assert.deepEqual(createSignupKeys(null)(user), [])
  assert.deepEqual(createSignupKeys(undefined)(user), [])
})

test('an account deleted and made again with the same address counts one sign-up, not two', async () => {
  const { signUp, remove, signups, stores } = setup()
  assert.equal(await signUp('a1', { emails: [{ address: 'ana@example.com' }] }), true)
  assert.equal(signups(), 1)
  await remove('a1')
  assert.equal(stores.people.rows.has('a1'), false)
  // same person, new account, same address typed differently
  assert.equal(await signUp('a2', { emails: [{ address: 'Ana@Example.com' }] }), false)
  assert.equal(signups(), 1)
  // and the raw events say one sign-up too
  assert.equal([...stores.events.rows.values()].filter((r) => r.step === 'signup').length, 1)
  // the person's row remembers the repeat; it holds no address and no account id
  const rows = [...stores.signups.rows.values()]
  assert.equal(rows.length, 1)
  assert.equal(rows[0].repeats, 1)
  assert.equal(rows[0].day, '2026-12-09')
  assert.ok(!/ana|a1|a2/i.test(JSON.stringify(rows[0].keys)))
  // the remade account's own people row is marked, so its visits never ask again
  assert.equal(typeof stores.people.rows.get('a2').steps.signup, 'string')
})

test('the same Google account on a new account is a repeat even with another address; a new key joins the person', async () => {
  const { signUp, remove, signups, stores } = setup()
  assert.equal(await signUp('g1', { emails: [{ address: 'bo@example.com' }], services: { google: { id: 'G-1' } } }), true)
  await remove('g1')
  assert.equal(await signUp('g2', { emails: [{ address: 'bo@work.example' }], services: { google: { id: 'G-1' } } }), false)
  assert.equal(signups(), 1)
  const [row] = [...stores.signups.rows.values()]
  assert.equal(row.keys.length, 3)
  // and then the work address alone on a third account: still the same person
  await remove('g2')
  assert.equal(await signUp('g3', { emails: [{ address: 'bo@work.example' }] }), false)
  assert.equal(signups(), 1)
})

test('different people each count; one account counts once however often signup is called', async () => {
  const { signUp, funnel, signups } = setup()
  assert.equal(await signUp('p1', { emails: [{ address: 'one@example.com' }] }), true)
  assert.equal(await signUp('p2', { emails: [{ address: 'two@example.com' }] }), true)
  assert.equal(await signUp('p3', { services: { microsoft: { id: 'm-3' } }, emails: [{ address: 'three@example.com' }] }), true)
  assert.equal(await funnel.step({ userId: 'p1', step: 'signup' }), false)
  assert.equal(signups(), 3)
})

test('two servers racing one person: the unique keys index makes the second a repeat', async () => {
  const { stores, accounts, funnel, signups } = setup()
  // the person's row is already there (another server inserted it after this one's look)
  await stores.signups.insertOne({ keys: HASH({ emails: [{ address: 'race@example.com' }] }), day: '2026-12-09', at: new Date(T0) })
  accounts.r1 = { createdAt: new Date(T0), isAnonymous: true }
  await funnel.visit({ userId: 'r1', input: { source: 'direct', first: true }, headers: {} })
  Object.assign(accounts.r1, { isAnonymous: false, emails: [{ address: 'race@example.com' }] })
  // this server looked before the other's insert landed: its look finds nothing, its insert hits the unique index
  const look = stores.signups.findOne
  stores.signups.findOne = async (filter) => (filter.keys ? null : look(filter))
  assert.equal(await funnel.step({ userId: 'r1', step: 'signup' }), false)
  assert.equal(signups(), 0)
})

test('without the store, the server key or any identity: counted once per account, as before (never lost)', async () => {
  for (const options of [{ withSignups: false }, { withKeys: false }]) {
    const { signUp, remove, signups } = setup(options)
    assert.equal(await signUp('x1', { emails: [{ address: 'x@example.com' }] }), true)
    await remove('x1')
    assert.equal(await signUp('x2', { emails: [{ address: 'x@example.com' }] }), true)
    assert.equal(signups(), 2)
  }
  const { signUp, signups } = setup()
  assert.equal(await signUp('n1', {}), true)
  assert.equal(signups(), 1)
})

test('an error in the identity check counts the sign-up rather than losing it', async () => {
  const { signUp, stores, signups } = setup()
  stores.signups.findOne = async () => { throw new Error('mongo down') }
  assert.equal(await signUp('e1', { emails: [{ address: 'e@example.com' }] }), true)
  assert.equal(signups(), 1)
})

test('account deletion keeps the identity row only SIGNUP_GONE_DAYS (goneAt); a remake clears it; "do not track" drops it', async () => {
  const { signUp, remove, funnel, stores, clock } = setup()
  await signUp('d1', { emails: [{ address: 'd@example.com' }] })
  assert.equal([...stores.signups.rows.values()][0].goneAt, undefined)
  clock.at = T0 + DAY
  await remove('d1')
  assert.equal(stores.signups.rows.size, 1)
  // marked when the account went, so the goneAt TTL index (30 days) deletes it: nothing about them kept for good
  assert.equal(SIGNUP_GONE_DAYS, 30)
  assert.equal([...stores.signups.rows.values()][0].goneAt.toISOString(), new Date(T0 + DAY).toISOString())
  // back within those days with a new account: one sign-up, and the row lives with the new account again
  assert.equal(await signUp('d3', { emails: [{ address: 'd@example.com' }] }), false)
  assert.equal([...stores.signups.rows.values()][0].goneAt, undefined)
  await signUp('d2', { emails: [{ address: 'keep@example.com' }] })
  assert.equal(stores.signups.rows.size, 2)
  assert.equal(await funnel.forget('d2', { signup: true }), true)
  assert.equal(stores.signups.rows.size, 1)
  assert.equal(stores.people.rows.has('d2'), false)
})

test('backfill: every account already counted gets its row once (one server of many), so its remake is a repeat', async () => {
  const { stores, accounts, funnel, signUp, remove, signups, clock } = setup()
  // two accounts counted before this check existed (people rows with steps.signup, no signups rows)
  accounts.old1 = { createdAt: new Date(T0 - 3 * DAY), isAnonymous: false, emails: [{ address: 'old1@example.com' }] }
  accounts.old2 = { createdAt: new Date(T0 - DAY), isAnonymous: false, services: { github: { id: 7 } } }
  accounts.gone = null
  await stores.people.insertOne({ _id: 'old1', source: 'direct', steps: { signup: '2026-12-06' } })
  await stores.people.insertOne({ _id: 'old2', source: 'hn', steps: { signup: '2026-12-08' }, probe: true })
  await stores.people.insertOne({ _id: 'gone', source: 'hn', steps: { signup: '2026-12-08' } })
  await stores.people.insertOne({ _id: 'guest', source: 'hn', steps: { slate: '2026-12-08' } })
  assert.equal(await funnel.backfillSignups(), 2)
  // a second server (or a restart) finds the mark and does nothing
  assert.equal(await funnel.backfillSignups(), null)
  assert.ok(stores.signups.rows.has(SIGNUP_BACKFILL_MARK))
  const rows = [...stores.signups.rows.values()].filter((r) => r.keys)
  assert.deepEqual(rows.map((r) => [r.day, r.backfill, r.probe ?? false]).sort(), [['2026-12-06', true, false], ['2026-12-08', true, true]])
  assert.equal(rows.find((r) => r.day === '2026-12-06').at.toISOString(), '2026-12-06T00:00:00.000Z')
  // old1 deletes their account and signs up again: one person, so no new sign-up
  clock.at = T0 + DAY
  await remove('old1')
  assert.equal(await signUp('new1', { emails: [{ address: 'old1@example.com' }] }), false)
  assert.equal(signups(), 0)
})

test('indexes: TTL on at and on goneAt, one row per identity key (unique, the mark left out), by day', async () => {
  const stores = { events: collection(), days: collection(), people: collection(), signups: collection() }
  await ensureGrowthIndexes(stores)
  const idx = stores.signups.indexes
  assert.deepEqual(idx.find((i) => i.spec.at).options, { expireAfterSeconds: SIGNUP_TTL_DAYS * 86400 })
  assert.deepEqual(idx.find((i) => i.spec.goneAt).options, { expireAfterSeconds: SIGNUP_GONE_DAYS * 86400 })
  assert.deepEqual(idx.find((i) => i.spec.keys).options, { unique: true, partialFilterExpression: { keys: { $exists: true } } })
  assert.ok(idx.find((i) => i.spec.day))
  // and still fine for a caller with no signups store
  await ensureGrowthIndexes({ events: collection(), days: collection(), people: collection() })
})

test('the Meteor glue: hashed identities under the server key, the store passed in, the opt-out drops the row, backfill at start', () => {
  const glue = read('web/app/server/growth/meteor.js')
  assert.match(glue, /new Mongo\.Collection\('growthSignups'\)/)
  assert.match(glue, /const signupKeysOf = createSignupKeys\(loadMasterKey\(\)\?\.key\)/)
  assert.match(glue, /createGrowthFunnel\(\{ events, days, people, signups, io, on \}\)/)
  assert.match(glue, /growth\.forget\(this\.userId, \{ signup: true \}\)/)
  // account deletion forgets the people row; the identity row is only marked goneAt (deleted 30 days later)
  assert.match(glue, /export const forgetGrowthOf = \(userId\) => growth\.forget\(userId\)\n/)
  assert.match(glue, /ensureGrowthIndexes\(\{ events, days, people, signups \}\)\n\s*\.then\(\(\) => growth\.backfillSignups\(\)\)/)
  // the projection reads addresses and provider ids only (no password, no tokens)
  assert.match(glue, /const SIGNUP_FIELDS = \{ emails: 1, \.\.\.Object\.fromEntries\(SIGNUP_SERVICES\.map\(\(service\) => \[`services\.\$\{service\}\.id`, 1\]\)\) \}/)
})

test('welcome only for a fresh signup, including OAuth, never a remade account or historical first visit', async () => {
  const calls = []
  const { signUp, accounts, funnel, remove } = setup({ welcome:async (...args) => calls.push(args) })
  const identity = { emails:[{ address:'first@example.org' }] }
  await signUp('new', identity)
  await remove('new')
  await signUp('repeat', identity)
  for (const [id, age] of [['old',DAY],['oauth',0]]) {
    accounts[id] = { createdAt:new Date(T0-age), isAnonymous:false, emails:[{ address:id+'@example.org' }] }
    await funnel.agentDoor({ userId:id })
  }
  assert.deepEqual(calls.map(c => c[0]), ['new','oauth'])
  assert.deepEqual(calls[0], ['new',HASH(identity)[0],T0])
})
