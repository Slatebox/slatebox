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
import { AGENT_SLATE_TTL_DAYS, activatedFilter, activatedRead, activatingSave, createActivation, isOutsideAgent, createAgentSlates, ensureAgentSlateIndexes } from '../web/app/server/growth/adoption-core.mjs'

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
  assert.match(glue, /activatedRead\(\{ slates: raw\(Slates\), events: slateEvents\(\), userId \}\)/)
  assert.match(glue, /agentSlates\.opened\(\{ slateId, userId, member \}\)/)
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

// ---- honest activation (feat/activation-1213) ----
// PROD 2026-12-13: m5cB (23 notes) and 9JNt (9 notes) built and left without a later reload: never counted. wLBC moved
// a first-run board's cards (they live in creative.model.workshop, one note in `nodes`): never counted. abKr's only slate,
// the HN welcome board the server drew (81 notes), was counted after its second save, which only moved the view.
const notes = (n) => Array.from({ length: n }, (_, i) => ({ options: { id: `n${i}` } }))
const person = (userId = 'u1') => ({ kind: 'person', userId })

test('a person\'s own save that leaves 3 notes activates; a view-only save, an agent, or someone else\'s slate never does', () => {
  const mine = { _id: 's1', userId: 'u1', revision: 3, nodes: notes(2) }
  assert.equal(activatingSave({ kind: 'saved', slate: mine, set: { nodes: notes(3) }, actor: person(), source: 'autosave', notes: ['n2'] }), true, 'the third note')
  assert.equal(activatingSave({ kind: 'saved', slate: mine, set: { nodes: notes(2) }, actor: person(), source: 'autosave', notes: ['n1'] }), false, 'two notes are not yet')
  assert.equal(activatingSave({ kind: 'saved', slate: mine, set: { nodes: notes(3) }, actor: { kind: 'guest', userId: 'u1' }, source: 'operations', notes: ['n2'] }), true, 'a guest too')
  // the HN welcome board: 81 notes drawn by the server, then an autosave of the view only
  const welcome = { _id: 'first-x', userId: 'u1', revision: 1, nodes: notes(81) }
  assert.equal(activatingSave({ kind: 'saved', slate: welcome, set: { 'options.viewPort': {}, 'options.huddleEnabled': false }, actor: { kind: 'guest', userId: 'u1' }, source: 'autosave', notes: [] }), false)
  assert.equal(activatingSave({ kind: 'created', slate: welcome, set: {}, actor: { kind: 'guest', userId: 'u1' }, source: 'first-run', notes: [] }), false, 'a creation never')
  // an agent's save (MCP, Ask Slatebox) on the person's slate
  assert.equal(activatingSave({ kind: 'saved', slate: mine, set: { nodes: notes(40) }, actor: { kind: 'agent', userId: 'u1', tokenId: 'chat:app', firstParty: true }, source: 'conversation', notes: ['n9'] }), false)
  assert.equal(activatingSave({ kind: 'saved', slate: mine, set: { nodes: notes(40) }, actor: { kind: 'agent', userId: 'u1', tokenId: 'tok' }, source: 'operations', notes: ['n9'] }), false)
  // someone else's slate (a teammate editing it)
  assert.equal(activatingSave({ kind: 'saved', slate: mine, set: { nodes: notes(5) }, actor: person('u2'), source: 'autosave', notes: ['n4'] }), false)
  // a save that names no notes but the slate already has many (the notes it changed are what count)
  assert.equal(activatingSave({ kind: 'saved', slate: { ...mine, nodes: notes(9) }, set: { 'options.name': 'x' }, actor: person(), source: 'settings', notes: [] }), false)
})

test('moving a first-run board\'s card is activation, though the board keeps one note in nodes', () => {
  const board = { _id: 'first-b', userId: 'u1', revision: 1, nodes: notes(1), creative: { model: { kind: 'workshop', workshop: { cards: [] } } } }
  assert.equal(activatingSave({ kind: 'saved', slate: board, set: { 'creative.model.workshop': {} }, actor: person(), source: 'workshop', notes: ['card-1'] }), true)
  assert.equal(activatingSave({ kind: 'saved', slate: board, set: { 'creative.model.workshop': {} }, actor: { kind: 'agent', userId: 'u1' }, source: 'workshop', notes: ['card-1'] }), false, 'an agent drawing the board')
  assert.equal(activatingSave({ kind: 'saved', slate: board, set: { 'creative.undo': [] }, actor: person(), source: 'workshop', notes: [] }), false, 'no card or lane changed')
})

test('the save path counts a person\'s third-note save at once, with no later visit, once per account', async () => {
  const { funnel, count, accounts, clock } = funnelSetup()
  accounts.u1 = { createdAt: new Date(T0 - 60_000), isAnonymous: false }
  // the sign-up's page load made the funnel row; nothing in the account's state yet
  await funnel.visit({ userId: 'u1', input: { source: 'direct', first: true } })
  assert.equal(count('activated'), 0)
  const recorded = []
  const activation = createActivation({ on: () => true, now: () => clock.at, log: { warn() {} }, record: async (userId) => { recorded.push(userId); return funnel.step({ userId, step: 'activated' }) } })
  const mine = { _id: 's1', userId: 'u1', revision: 4, nodes: notes(2) }
  const third = { kind: 'saved', slate: mine, set: { nodes: notes(3) }, actor: person(), source: 'autosave', notes: ['n2'] }
  assert.equal(activation.saved(third), true)
  await new Promise((resolve) => setTimeout(resolve, 10))
  assert.equal(count('activated'), 1, 'counted from the save, before any later page load')
  // the next autosaves cost nothing for a while, and never count again
  assert.equal(activation.saved({ ...third, set: { nodes: notes(4) }, notes: ['n3'] }), false)
  clock.at += 11 * 60_000
  assert.equal(activation.saved({ ...third, set: { nodes: notes(5) }, notes: ['n4'] }), true, 'asked again after a while')
  await new Promise((resolve) => setTimeout(resolve, 10))
  assert.equal(count('activated'), 1, 'once per account')
  assert.deepEqual(recorded, ['u1', 'u1'])
  // the welcome board's view-only autosave asks nothing
  const off = createActivation({ on: () => true, record: async () => { throw new Error('never') } })
  assert.equal(off.saved({ kind: 'saved', slate: { userId: 'u9', nodes: notes(81) }, set: { 'options.viewPort': {} }, actor: person('u9'), source: 'autosave', notes: [] }), false)
  // off Slatebox Cloud nothing is asked
  assert.equal(createActivation({ on: () => false, record: async () => { throw new Error('never') } }).saved(third), false)
})

function slateStore(docs) {
  const all = docs.map((d) => structuredClone(d))
  const has = (doc, filter) => Object.entries(filter).every(([path, want]) => {
    const value = get(doc, path)
    if (want && typeof want === 'object' && !Array.isArray(want)) {
      if ('$exists' in want) return (value !== undefined) === want.$exists
      if ('$gte' in want) return value >= want.$gte
      if ('$in' in want) return want.$in.includes(value)
    }
    return value === want
  })
  return {
    find: (filter) => ({ limit: (n) => ({ toArray: async () => all.filter((d) => has(d, filter)).slice(0, n) }) }),
    findOne: async (filter) => all.find((d) => has(d, filter)) ?? null,
  }
}

test('the catch-up read: a welcome board saved twice by itself is not activation; a board card move or a person\'s note edit is', async () => {
  const welcome = { _id: 'w', userId: 'u1', revision: 2, nodes: notes(81) }
  const welcomeEvents = [
    { slateId: 'w', revision: 1, source: 'first-run', actor: { kind: 'guest', userId: 'u1' }, notes: notes(81).map((n) => n.options.id) },
    { slateId: 'w', revision: 2, source: 'autosave', actor: { kind: 'guest', userId: 'u1' }, notes: [], fields: ['options.viewPort'] },
  ]
  // the old rule counted it: its own slate, 3+ notes, revision 2
  assert.equal(activatedFilter('u1').revision.$gte <= welcome.revision && welcome.nodes.length >= 3, true)
  assert.equal(await activatedRead({ slates: slateStore([welcome]), events: slateStore(welcomeEvents), userId: 'u1' }), false)
  // an agent's edits on the person's slate are not theirs
  const agentEdit = { slateId: 'w', revision: 3, source: 'operations', actor: { kind: 'agent', userId: 'u1', tokenId: 'tok' }, notes: ['n1'] }
  assert.equal(await activatedRead({ slates: slateStore([{ ...welcome, revision: 3 }]), events: slateStore([...welcomeEvents, agentEdit]), userId: 'u1' }), false)
  // the person moves a note on it: activated
  const moved = { slateId: 'w', revision: 3, source: 'autosave', actor: { kind: 'guest', userId: 'u1' }, notes: ['n4'] }
  assert.equal(await activatedRead({ slates: slateStore([{ ...welcome, revision: 3 }]), events: slateStore([...welcomeEvents, moved]), userId: 'u1' }), true)
  // a first-run board (one note in nodes, its cards in creative.model.workshop) whose cards the person moved
  const board = { _id: 'b', userId: 'u1', revision: 3, nodes: notes(1), creative: { model: { kind: 'workshop', workshop: { cards: [] } } } }
  const boardEvents = [
    { slateId: 'b', revision: 1, source: 'first-run', actor: { kind: 'guest', userId: 'u1' }, notes: ['n0'] },
    { slateId: 'b', revision: 2, source: 'workshop', actor: { kind: 'person', userId: 'u1' }, notes: ['card-3'] },
  ]
  assert.equal(await activatedRead({ slates: slateStore([board]), events: slateStore(boardEvents), userId: 'u1' }), true)
  assert.equal(await activatedRead({ slates: slateStore([{ ...board, revision: 1 }]), events: slateStore(boardEvents.slice(0, 1)), userId: 'u1' }), false, 'untouched')
  assert.equal(await activatedRead({ slates: slateStore([]), events: slateStore([]), userId: '' }), false)
})

test('the glue: every save that changed something is offered to the activation counter, outside a transaction', () => {
  const save = read('web/app/server/slate-save.js')
  assert.match(save, /if \(change\.kind === 'saved' && !change\.session\) growthSaved\(change\)/)
  const glue = read('web/app/server/growth/meteor.js')
  assert.match(glue, /const activation = createActivation\(\{ on, record: \(userId\) => growth\.step\(\{ userId, step: 'activated' \}\) \}\)/)
  assert.match(glue, /export function growthSaved\(change\) \{\n\s+activation\.saved\(change\)/)
})
