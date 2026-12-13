// Adoption metrics (2026-12-11): what the launch-watch adoption block reads from the app.
// - activated: a slate of the account's own with 3 or more notes, changed after it was made, once per account;
// - a ref (made-with, hn, an agent's link) stays the account's source through sign-up, activation and sharing;
// - agent-made slates (growthAgentSlates): made, then first opened by their owner and by anyone else, once each,
//   with no account id kept;
// - the glue: the state read, the save core's agent hook and the canvas arrival pass what the cores need.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { ACTIVATED_NOTES, ACTIVATION_STEPS, SIDE_STEPS, STEPS } from '../web/app/imports/api/common/growth.mjs'
import { createGrowthFunnel } from '../web/app/server/growth/funnel-core.mjs'
import { AGENT_SLATE_TTL_DAYS, activatedFilter, isOutsideAgent, createAgentSlates, ensureAgentSlateIndexes } from '../web/app/server/growth/adoption-core.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const T0 = Date.parse('2026-12-11T12:00:00Z')
const DAY = 86_400_000

const get = (doc, path) => path.split('.').reduce((v, k) => (v == null ? undefined : v[k]), doc)
function put(doc, path, value) {
  const keys = path.split('.')
  let at = doc
  for (const k of keys.slice(0, -1)) at = at[k] ??= {}
  at[keys.at(-1)] = value
}
const matches = (doc, filter) => Object.entries(filter).every(([path, want]) => {
  const have = get(doc, path)
  if (want && typeof want === 'object' && '$exists' in want) return (have !== undefined) === want.$exists
  return have === want
})
function collection() {
  const rows = new Map()
  let next = 0
  const reads = { n: 0 }
  return {
    rows,
    reads,
    indexes: [],
    async insertOne(doc) { const _id = doc._id ?? `r${++next}`; rows.set(_id, { ...structuredClone(doc), _id }); return { insertedId: _id } },
    async findOne(filter) { reads.n += 1; return structuredClone([...rows.values()].find((d) => matches(d, filter)) ?? null) },
    async updateOne(filter, update, options = {}) {
      let doc = [...rows.values()].find((d) => matches(d, filter))
      let upsertedId = null
      if (!doc) {
        if (!options.upsert) return { matchedCount: 0, modifiedCount: 0 }
        if (filter._id !== undefined && rows.has(filter._id)) return { matchedCount: 1, modifiedCount: 0 }
        doc = { _id: filter._id ?? `r${++next}` }
        for (const [k, v] of Object.entries(update.$setOnInsert || {})) put(doc, k, structuredClone(v))
        rows.set(doc._id, doc)
        upsertedId = doc._id
      } else if (update.$setOnInsert && !update.$set) return { matchedCount: 1, modifiedCount: 0, upsertedCount: 0 }
      for (const [k, v] of Object.entries(update.$set || {})) put(doc, k, v)
      for (const [k, v] of Object.entries(update.$inc || {})) put(doc, k, (get(doc, k) || 0) + v)
      return { matchedCount: 1, modifiedCount: upsertedId ? 0 : 1, upsertedCount: upsertedId ? 1 : 0, upsertedId }
    },
    async createIndex(spec, options) { this.indexes.push({ spec, options }) },
  }
}

function funnelSetup({ states = {}, accounts = {} } = {}) {
  const stores = { events: collection(), days: collection(), people: collection() }
  const clock = { at: T0 }
  const io = {
    account: async (id) => accounts[id] ?? null,
    state: async (id) => states[id] ?? { slate: false, share: false, invite: false, activated: false, paid: {} },
  }
  // recheckMs 0: every report reads the account's state again (the real funnel waits 10 minutes)
  const funnel = createGrowthFunnel({ ...stores, io, on: () => true, now: () => clock.at, log: { warn() {} }, recheckMs: 0 })
  const count = (step, source) => [...stores.days.rows.values()].filter((r) => r.step === step && (source === undefined || r.source === source)).reduce((n, r) => n + r.n, 0)
  return { funnel, stores, clock, count, states, accounts }
}

test('activated is a side step: a slate with 3 or more notes, changed after it was made', () => {
  assert.deepEqual(ACTIVATION_STEPS, ['activated'])
  assert.equal(ACTIVATED_NOTES, 3)
  assert.ok(SIDE_STEPS.includes('activated') && !STEPS.includes('activated'), 'beside the funnel, never in its shares')
  // the one query: the account's own slate, its third note there, saved again since it was made
  assert.deepEqual(activatedFilter('u1'), { userId: 'u1', revision: { $gte: 2 }, 'nodes.2': { $exists: true } })
})

test('activated counts once per account, at the report after it happens, under the source the account came from', async () => {
  const { funnel, count, states, accounts } = funnelSetup()
  accounts.u1 = { createdAt: new Date(T0 - 60_000), isAnonymous: false }
  states.u1 = { slate: true, share: false, invite: false, activated: false, paid: {} }
  // a person who arrived from the Made with Slatebox mark (slatebox.com passes ref=made-with on to the app)
  const first = await funnel.visit({ userId: 'u1', input: { source: 'made-with', first: true, tagged: true, tagSource: 'made-with' } })
  assert.ok(first.counted.includes('slate') && first.counted.includes('signup'))
  assert.ok(!first.counted.includes('activated'), 'a slate is not yet activation')
  states.u1 = { ...states.u1, activated: true, share: true }
  const second = await funnel.visit({ userId: 'u1', input: { source: 'direct' } })
  assert.ok(second.counted.includes('activated'))
  const third = await funnel.visit({ userId: 'u1', input: { source: 'direct' } })
  assert.ok(!third.counted.includes('activated'), 'once per account')
  // the ref goes all the way through: landing, sign-up, activation and share all under made-with
  for (const step of ['landing', 'signup', 'slate', 'activated', 'share']) assert.equal(count(step, 'made-with'), 1, step)
  assert.equal(count('activated'), 1)
})

test('an account from before the funnel never counts as newly activated', async () => {
  const { funnel, count, states, accounts } = funnelSetup()
  accounts.old = { createdAt: new Date(T0 - 400 * DAY), isAnonymous: false }
  states.old = { slate: true, share: true, invite: false, activated: true, paid: {} }
  await funnel.visit({ userId: 'old', input: { source: 'direct', first: true } })
  assert.equal(count('activated'), 0)
})

function agentSetup({ on = true, owners = { s1: 'owner1', s2: 'owner2' } } = {}) {
  const rows = collection()
  const clock = { at: T0 }
  const ownerReads = { n: 0 }
  const slates = createAgentSlates({ rows, on: () => on, now: () => clock.at, log: { warn() {} }, ownerOf: async (id) => { ownerReads.n += 1; return owners[id] ?? null } })
  return { rows, clock, slates, ownerReads }
}

test('an agent-made slate: made once, then first opened by its owner and by someone else, once each', async () => {
  const { rows, clock, slates } = agentSetup()
  assert.equal(await slates.made({ slateId: 's1', via: 'mcp' }), true)
  assert.equal(await slates.made({ slateId: 's1', via: 'mcp' }), false, 'a retried create is the same slate')
  assert.deepEqual(rows.rows.get('s1'), { _id: 's1', made: new Date(T0), via: 'mcp', at: new Date(T0) })
  clock.at = T0 + 60_000
  assert.equal(await slates.opened({ slateId: 's1', userId: 'owner1', member: true }), 'owner')
  assert.equal(await slates.opened({ slateId: 's1', userId: 'owner1', member: true }), null, 'the owner again: already counted')
  clock.at = T0 + 120_000
  assert.equal(await slates.opened({ slateId: 's1', userId: null, member: false }), 'other', 'a guest with the link')
  assert.equal(await slates.opened({ slateId: 's1', userId: 'teammate', member: true }), null, 'someone else again: already counted')
  const row = rows.rows.get('s1')
  assert.deepEqual(row.ownerAt, new Date(T0 + 60_000))
  assert.deepEqual(row.otherAt, new Date(T0 + 120_000))
  // no account id, name or content is kept: the slate's id, when, which door
  assert.deepEqual(Object.keys(row).sort(), ['_id', 'at', 'made', 'otherAt', 'ownerAt', 'via'])
  assert.ok(!JSON.stringify(row).includes('owner1'))
})

test('a slate a person made is never counted, and costs one read per server process', async () => {
  const { rows, slates, ownerReads } = agentSetup()
  assert.equal(await slates.opened({ slateId: 's2', userId: 'owner2' }), null)
  assert.equal(await slates.opened({ slateId: 's2', userId: 'owner2' }), null)
  assert.equal(rows.reads.n, 1, 'remembered after the first read')
  assert.equal(ownerReads.n, 0)
  assert.equal(rows.rows.size, 0)
})

test('the door is a known one (mcp, api, exec), else api; off Cloud nothing is written; bad input is ignored', async () => {
  const { rows, slates } = agentSetup()
  await slates.made({ slateId: 'a', via: 'exec' })
  await slates.made({ slateId: 'b', via: 'app' })
  await slates.made({ slateId: 'c' })
  assert.deepEqual(['a', 'b', 'c'].map((id) => rows.rows.get(id).via), ['exec', 'api', 'api'])
  assert.equal(await slates.made({ slateId: '' }), false)
  assert.equal(await slates.opened({}), null)
  const off = agentSetup({ on: false })
  assert.equal(await off.slates.made({ slateId: 's1', via: 'mcp' }), false)
  assert.equal(await off.slates.opened({ slateId: 's1', userId: 'owner1' }), null)
  assert.equal(off.rows.rows.size, 0)
})

test('a broken store never fails the request it rides on', async () => {
  const broken = { findOne: async () => { throw new Error('down') }, updateOne: async () => { throw new Error('down') } }
  const slates = createAgentSlates({ rows: broken, on: () => true, ownerOf: async () => 'x', log: { warn() {} } })
  assert.equal(await slates.made({ slateId: 's1', via: 'mcp' }), false)
  assert.equal(await slates.opened({ slateId: 's1', userId: 'x' }), null)
})

test('rows go after a while, and the made date is indexed for the watch', async () => {
  const rows = collection()
  await ensureAgentSlateIndexes(rows)
  assert.deepEqual(rows.indexes, [{ spec: { at: 1 }, options: { expireAfterSeconds: AGENT_SLATE_TTL_DAYS * 86400 } }, { spec: { made: 1 }, options: undefined }])
})

test('the glue: the state read asks for activated, the save core notes agent slates, the canvas arrival names the person', () => {
  const glue = read('web/app/server/growth/meteor.js')
  assert.match(glue, /activated,\n\s+share:/)
  assert.match(glue, /exists\(Slates, activatedFilter\(userId\)\)/)
  assert.match(glue, /agentSlates\.opened\(\{ slateId, userId \}\)/)
  assert.match(glue, /ensureAgentSlateIndexes\(agentSlateRows\)/)
  const save = read('web/app/server/slate-save.js')
  assert.match(save, /isOutsideAgent\(actor\)[^\n]*\n[^\n]*auditContext\(\)\n[^\n]*growthAgentSlateMade\(\{ slateId: String\(result\.slate\._id\), via: viaOf\(context\?\.principal, context\), ownerId: actor\?\.userId \|\| null \}\)/)
  const arrive = read('web/app/server/methods/collaborators.js')
  assert.match(arrive, /growthArrive\(\{ slateId: String\(access\.slateId\), personKey, member: Boolean\(user && !user\.isAnonymous\), userId: user\?\._id \|\| null \}\)/)
})

test('only an outside agent\'s slate counts: not a person, not an Ask Slatebox click, not the Slatebox agent', () => {
  assert.equal(isOutsideAgent({ kind: 'agent', userId: 'u1', tokenId: 'tok1', tokenName: 'Claude' }), true, 'an MCP or API token')
  assert.equal(isOutsideAgent({ kind: 'agent', userId: 'u1', tokenId: null, runId: 'r1' }), true, 'a script run')
  assert.equal(isOutsideAgent({ kind: 'person', userId: 'u1' }), false)
  assert.equal(isOutsideAgent({ kind: 'guest', userId: 'u1' }), false)
  assert.equal(isOutsideAgent(null), false)
  assert.equal(isOutsideAgent({ kind: 'agent', userId: 'u1', tokenId: 'chat:app', firstParty: true }), false, 'Ask Slatebox, a click')
  assert.equal(isOutsideAgent({ kind: 'agent', userId: 'u1', tokenId: 'chat:conn1' }), false, 'Ask Slatebox without the flag')
  assert.equal(isOutsideAgent({ kind: 'agent', userId: 'u1', tokenId: 'agent:slatebox:t1', builtin: 'slatebox' }), false, 'the Slatebox agent')
  assert.equal(isOutsideAgent({ kind: 'agent', userId: 'u1', tokenId: 'agent:slatebox:infographic:u1' }), false)
})
