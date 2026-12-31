// Owner-scoped Meteor methods, run as Meteor runs them (posture-1214 coverage P2-3: 22 method wrappers had no
// test naming them; the services under them were tested, the wrappers' own owner and argument checks were not).
// The same loader as meteor-admin-guards.test.mjs: every server file server/main.js imports, under
// scripts/meteor-stubs.mjs, with the working folder at web/app so the files that reach the exec runner ('run')
// load too (chatActions.run, canvasConversation.*). Each method is called as a signed-in stranger on another
// person's private slate, and signed out: it must refuse with its own code and write nothing; the owner gets
// past the check. Then behavior: presentation start, move and end on your own slate change the live session,
// and a stranger holding the presenter's own key is still refused; the workshop room, the icon credit record
// and the recent workshops are the owner's only.
// enterprise.status is not here: server/enterprise.js uses require() and does not load outside Meteor (its
// administrator check is a Permissions lookup in the method body).
import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const server = join(root, 'web/app/server')
// server/exec/meteor.js finds the runner's 'run' package from the working folder outside Meteor.
process.chdir(join(root, 'web/app'))

meteor.mock('server/cloud-lock-meteor', { cloudOn: () => true, paymentsOn: () => false, requireCloudLicense() {} })
const realFetch = globalThis.fetch
globalThis.fetch = async (url) => { throw new Error(`meteor-owner-guards: no network in this test (${String(url).slice(0, 80)})`) }
test.after(() => { globalThis.fetch = realFetch })

// The conversation's drafting is real, except where a test says what it drafted (`drafted`): an infographic takes a model.
let drafted = null
const exec = await import('../web/app/server/exec/conversation.mjs')
meteor.mock('server/exec/conversation', { ...exec, createCanvasConversation: (options) => {
  const real = exec.createCanvasConversation(options)
  return { ...real, preview: async (input) => (drafted ? { ...await real.preview(input), ...drafted } : real.preview(input)) }
} })

const mainSource = readFileSync(join(server, 'main.js'), 'utf8')
const specifiers = [...mainSource.matchAll(/^import\s+(?:[^'"]+\s+from\s+)?['"](\.{1,2}\/[^'"]+)['"]/gm)].map((m) => m[1])
const fileOf = (specifier) => {
  const base = join(server, specifier)
  for (const ext of ['', '.js', '.mjs', '/index.js', '/index.mjs']) if (existsSync(base + ext) && statSync(base + ext).isFile()) return base + ext
  return null
}
for (const specifier of specifiers) {
  const file = fileOf(specifier)
  if (file) await import(pathToFileURL(file).href).catch(() => {})
}

const { db } = meteor
const OWNER = 'member'
const STRANGER = 'stranger'
const call = (name, userId, ...args) => meteor.call(name, userId ? { userId } : {}, ...args)

const NODES = [{ options: { id: 'a', text: 'First' } }, { options: { id: 'b', text: 'Second' } }]
const DECK = { name: 'Plan', viewpoints: [{ nodeIds: ['a'], narrative: 'First' }, { nodeIds: ['b'], narrative: 'Second' }] }
const WORKSHOP = { version: 1, title: 'Kickoff', lanes: [{ id: 'todo', label: 'To do' }, { id: 'done', label: 'Done' }], cards: [{ id: 'c1', label: 'One', laneId: 'todo' }] }
const RELEASE = { version: 1, kind: 'release-plan', title: 'Release', lanes: [{ id: 'now', label: 'Now', capacity: 5 }, { id: 'next', label: 'Next', capacity: 5 }], cards: [{ id: 'f1', label: 'Feature', laneId: 'now', points: 2 }] }
const KEY = 'A'.repeat(17)

beforeEach(async () => {
  meteor.resetDb()
  await db.users.insertMany([
    { _id: OWNER, isAnonymous: false, profile: { firstName: 'Mo' }, emails: [{ address: 'mo@example.com', verified: true }] },
    { _id: STRANGER, isAnonymous: false, profile: { firstName: 'Sam' }, emails: [{ address: 'sam@example.com', verified: true }] },
  ])
  await db.slates.insertMany([
    // a drawing, a board (a workshop drawn by its own renderer) and a workshop room's slate, all private to the owner
    { _id: 'draw1', shareId: 'drawShare1', userId: OWNER, orgId: null, nodes: NODES, options: { name: 'Drawing', isPrivate: true } },
    { _id: 'board1', shareId: 'boardShare1', userId: OWNER, orgId: null, nodes: [], creative: { revision: 0, model: { kind: 'workshop', version: 1, workshop: WORKSHOP } }, options: { name: 'Board', isPrivate: true } },
    { _id: 'room1', shareId: 'abcdef0123', userId: OWNER, orgId: null, workshop: WORKSHOP, options: { name: 'Room', isPrivate: true } },
    { _id: 'plan1', shareId: 'abcdef4567', userId: OWNER, orgId: null, workshop: RELEASE, options: { name: 'Plan', isPrivate: true } },
  ])
})

// name → [arguments, the stranger's refusal, the signed-out caller's refusal]. Each input passes the method's own
// argument checks, so the refusal is the owner check's and no other.
const OWNER_SCOPED = {
  'creativeSlates.startPresentation': [['drawShare1', DECK], 'unavailable', 'unavailable'],
  'creativeSlates.movePresentation': [['drawShare1', 'session', 'a'.repeat(64), 0, 0], 'unavailable', 'unavailable'],
  'creativeSlates.endPresentation': [['drawShare1', 'session', 'a'.repeat(64), 0], 'unavailable', 'unavailable'],
  'creativeSlates.reshape': [['boardShare1', 0, { spec: { kind: 'lanes' }, commands: ['add a lane'] }, null], 'unavailable', 'unavailable'],
  'creativeSlates.play': [['boardShare1', [{ rename: { title: 'Renamed' } }], null], 'unavailable', 'unavailable'],
  'nativeCanvas.preview': [['drawShare1', 'draw a box', [], null], 'unavailable', 'unavailable'],
  'nativeCanvas.keep': [['drawShare1', KEY], 'unavailable', 'unavailable'],
  'canvasConversation.preview': [['drawShare1', 'draw a box', [], null, null], 'unavailable', 'unavailable'],
  'canvasConversation.keep': [['drawShare1', KEY], 'unavailable', 'unavailable'],
  'voice.open': [[{ surface: 'voice.chat', shareId: 'drawShare1' }], 'slate-denied', 'sign-in'],
  'workshops.openRoom': [['abcdef0123'], 'unavailable', 'unavailable'],
  'workshops.undoReleaseMove': [['abcdef4567', 1], 'unavailable', 'unavailable'],
  'iconCredits.get': [[{ shareId: 'drawShare1' }], 'unavailable', 'unavailable'],
  'iconCredits.set': [[{ shareId: 'drawShare1', record: { created: true, deleted: false, sets: ['aws-icons'] } }], 'unavailable', 'unavailable'],
}

for (const [name, [args, stranger, signedOut]] of Object.entries(OWNER_SCOPED)) {
  test(`${name}: a stranger and a signed-out caller are refused on someone else's slate and nothing is written; the owner gets past`, { timeout: 20_000 }, async () => {
    if (name === 'workshops.undoReleaseMove') await call('workshops.openRoom', OWNER, 'abcdef4567')
    for (const [who, code] of [[STRANGER, stranger], [null, signedOut]]) {
      const before = meteor.snapshot()
      await assert.rejects(call(name, who, ...args), (error) => error?.error === code || assert.fail(`${name} as ${who ?? 'signed out'}: ${error?.error} ${error?.message}`))
      assert.equal(meteor.snapshot(), before, `${name} as ${who ?? 'a signed-out caller'} wrote to the database`)
    }
    let ownerError = null
    try { await call(name, OWNER, ...args) } catch (error) { ownerError = error }
    assert.notEqual(ownerError?.error, stranger, `${name} refused the owner the same way: ${ownerError?.message}`)
    if (name.startsWith('creativeSlates.') || name.startsWith('iconCredits.')) assert.notEqual(ownerError?.error, 'unavailable', `${name}: ${ownerError?.message}`)
  })
}

test('the methods this sweep names are all captured here (a renamed method fails this list)', () => {
  for (const name of [...Object.keys(OWNER_SCOPED), 'workshops.recent', 'classes.lookupCode', 'classes.signInOptions', 'projects.openLink', 'projects.openLinks', 'chatActions.run', 'slates.canKeepNativeEdit', 'voice.status'])
    assert.ok(meteor.methods.has(name), name)
})

// ---------------------------------------------------------------- an infographic previewed and not kept
test('canvasConversation.discard gives back what the caller\'s own preview holds, once, and only on the connection that has it', async () => {
  const preview = { id: KEY, uid: OWNER, planIds: ['planA'] }
  const ready = async () => {
    await db.infographicPlans.deleteMany({})
    await db.meterHolds.deleteMany({})
    await db.infographicPlans.insertOne({ _id: 'planA', userId: OWNER, bill: 'billA', plan: {} })
    await db.meterHolds.insertOne({ _id: 'billA', state: 'waiting', until: Date.now() + 60_000, seen: Date.now(), costMicros: 0, chargeMicros: 0, byKind: {}, refs: [], calls: [],
      terms: { route: 'allowance', keys: {}, at: Date.now(), feature: 'infographic', asker: OWNER } })
    return { id: 'c1', clientAddress: '127.0.0.1', httpHeaders: {}, slateboxCanvasPreview: { ...preview } }
  }
  const discard = (connection, userId, id = KEY) => meteor.call('canvasConversation.discard', { userId, connection }, 'drawShare1', id)
  for (const [connection, userId, id] of [[await ready(), STRANGER], [await ready(), null], [await ready(), OWNER, 'B'.repeat(17)], [{ ...await ready(), slateboxCanvasPreview: undefined }, OWNER]]) {
    assert.equal(await discard(connection, userId, id), false)
    assert.equal((await db.meterHolds.findOne({ _id: 'billA' }))?.state, 'waiting')
  }
  // kept already: it is on the slate
  const kept = await ready()
  kept.slateboxCanvasPreview.kept = true
  assert.equal(await discard(kept, OWNER), false)
  // being kept at this moment: it is on its way to the slate
  const keeping = await ready()
  keeping.slateboxCanvasPreview.keeping = true
  assert.equal(await discard(keeping, OWNER), false)
  assert.equal((await db.meterHolds.findOne({ _id: 'billA' }))?.state, 'waiting')
  const mine = await ready()
  assert.equal(await discard(mine, OWNER), true)
  assert.equal(await db.meterHolds.findOne({ _id: 'billA' }) ?? null, null)
  assert.equal(await db.infographicPlans.findOne({ _id: 'planA' }) ?? null, null)
  assert.equal(await discard(mine, OWNER), false, 'and once')
  // no Keep of it after that
  await assert.rejects(meteor.call('canvasConversation.keep', { userId: OWNER, connection: mine }, 'drawShare1', KEY))
})

test('a request canceled while it was prepared gives back what it held, whatever it was for, also when the next one was asked before its Discard arrived', async () => {
  // the page discards every preview that comes after its Cancel, not only a new infographic's (the one with looks)
  const page = readFileSync(new URL('../web/app/imports/ui/components/NativeCanvasConversation.jsx', import.meta.url), 'utf8')
  const answered = page.slice(page.indexOf('const ready=await answer'), page.indexOf('setDraft({...res,message,via'))
  // (a run of the design studio holds no plan: its own Cancel ends it, server/design)
  const studio = [...answered.matchAll(/^ {6}if\((?:design\.on &&|res\.run\))[^]*?^ {6}\}\n/gm)].map(([block]) => block)
  assert.equal(studio.length, 2)
  const canceled = studio.reduce((rest, block) => rest.replace(block, ''), answered).split(/if\(turn!==asked\.current(?: \|\| \(left\.current && ready\?\.tellShown\))?\)/).slice(1).map((then) => then.slice(0, then.indexOf('return')))
  // (two of them where an answer in words still looks something up: a board from their tool, a Connect button)
  assert.equal(canceled.length, 5)
  for (const then of canceled) assert.match(then, /^ *\{\s*(\/\/[^\n]*\s*)?dropPreview\(via,(?:res|ready\?)\.id\)/)
  // a connection's requests are answered in turn, so the next preview is there before the canceled one's Discard is
  const waiting = async (planIds, kept) => {
    await db.infographicPlans.deleteMany({})
    await db.meterHolds.deleteMany({})
    await db.infographicPlans.insertOne({ _id: 'planA', userId: OWNER, bill: 'billA', plan: {} })
    await db.meterHolds.insertOne({ _id: 'billA', state: 'waiting', until: Date.now() + 60_000, seen: Date.now(), costMicros: 0, chargeMicros: 0, byKind: {}, refs: [], calls: [],
      terms: { route: 'allowance', keys: {}, at: Date.now(), feature: 'infographic', asker: OWNER } })
    return { id: 'c1', clientAddress: '127.0.0.1', httpHeaders: {}, slateboxCanvasPreview: { id: KEY, uid: OWNER, planIds, ...(kept && { kept }) } }
  }
  for (const [kept, state] of [[false, undefined], [true, 'waiting']]) {
    const connection = await waiting(['planA'], kept)
    const next = await meteor.call('canvasConversation.preview', { userId: OWNER, connection }, 'drawShare1', 'Second → Review', [], null, null)
    assert.equal(connection.slateboxCanvasPreview.id, next.id)
    assert.equal((await db.meterHolds.findOne({ _id: 'billA' }))?.state, state, kept ? 'one that was kept is left as it is' : 'given back')
    assert.equal(await meteor.call('canvasConversation.discard', { userId: OWNER, connection }, 'drawShare1', KEY), false)
  }
})

test('a preview is charged as it is sent, never before: until then nothing of it is sent, and a canceled one, or one whose tab was closed, is charged to nobody', async (t) => {
  t.after(() => { drafted = null })
  const COST = 71_073, CHARGE = 85_288, day = new Date().toISOString().slice(0, 10), mine = `user:${OWNER}:unmade:${day}`
  const row = (_id, held, fields) => ({ _id, ...fields, bills: [{ id: 'billA', held, on: held ? [fields.agentHeldMicros ? 'agentHeldMicros' : 'heldMicros'] : [] }] })
  /** The next preview is an infographic whose bill waits, past the free ones (when-made.mjs), on a balance or a free day. */
  const ready = async (route) => {
    for (const name of ['infographicPlans', 'meterHolds', 'meterTotals', 'wallets', 'walletLedger']) await db[name].deleteMany({})
    await db.infographicPlans.insertOne({ _id: 'planA', userId: OWNER, bill: 'billA', plan: {} })
    const keys = { global: `global:${day.slice(0, 7)}`, globalDay: `global:${day}`, ...(route === 'balance' ? { wallet: `user:${OWNER}` } : { day: `user:${OWNER}:${day}` }) }
    await db.meterHolds.insertOne({ _id: 'billA', state: 'waiting', past: true, until: Date.now() + 1_800_000, seen: Date.now(), costMicros: COST, chargeMicros: CHARGE, byKind: { ai: COST }, refs: ['r1'], calls: [],
      terms: { route, keys, at: Date.now(), feature: 'infographic', asker: OWNER, ask: 'billA', limit: { failuresInARow: 6, pauseMinutes: 10 }, unmade: { person: mine }, ...(route === 'allowance' && { tier: 'member', field: 'agentUses', counted: true }) } })
    if (route === 'balance') await db.wallets.insertOne(row(`user:${OWNER}`, CHARGE, { balanceMicros: 10_000_000, refundableMicros: 10_000_000, heldMicros: CHARGE }))
    else await db.meterTotals.insertOne(row(keys.day, COST, { agentHeldMicros: COST, agentUses: 1 }))
    await db.meterTotals.insertMany([row(keys.global, 0, {}), row(keys.globalDay, 0, {}), row(mine, 0, { unmadeRunning: 1, discarded: 5 })])
    drafted = { planIds: ['planA'], labels: ['A page of its own'] }
    return { id: 'c1', clientAddress: '127.0.0.1', httpHeaders: {} }
  }
  const charged = async (route) => (route === 'balance' ? 10_000_000 - (await db.wallets.findOne({ _id: `user:${OWNER}` })).balanceMicros
    : (await db.meterTotals.findOne({ _id: `user:${OWNER}:${day}` })).agentMicros || 0)
  // on a free day what it cost stays under the day's cap, as for any free request that made nothing; the request comes back
  const uses = async (route) => (route === 'balance' ? 0 : (await db.meterTotals.findOne({ _id: `user:${OWNER}:${day}` })).agentUses)
  for (const [route, owed, stays] of [['balance', CHARGE, 0], ['allowance', COST, COST]]) {
    const ask = (connection) => meteor.call('canvasConversation.preview', { userId: OWNER, connection }, 'drawShare1', 'Second → Review', [], null, null)
    const say = (method, connection, id, userId = OWNER) => meteor.call(`canvasConversation.${method}`, { userId, connection }, 'drawShare1', id)
    const state = async () => (await db.meterHolds.findOne({ _id: 'billA' }))?.state ?? null
    const gone = async (connection, id, userId) => (await say('shown', connection, id, userId).then(() => null, (error) => error.error))
    // ready: nothing is charged, and nothing of it is in the answer, so nobody has one they could keep without a charge
    const canceled = await ready(route)
    const sent = await ask(canceled)
    assert.deepEqual([sent, await charged(route), await state()], [{ id: sent.id, mode: 'draw', format: 'drawing', provider: 'ai', tellShown: true }, 0, 'waiting'], `${route}: ready`)
    // canceled: all of it is free again at once, and it is not one of the day's previews either
    assert.equal(await say('discard', canceled, sent.id), true, route)
    const count = await db.meterTotals.findOne({ _id: mine })
    assert.deepEqual([await charged(route), await uses(route), await state(), count.discarded, count.unmadeRunning], [stays, 0, null, 5, 0], `${route}: canceled`)
    // asked for after that: it is not sent any more
    assert.deepEqual([await gone(canceled, sent.id), await charged(route)], ['stale', stays], `${route}: after Cancel`)
    // nor when nobody asked for it in time, or when what it holds went back meanwhile
    const late = await ready(route)
    const old = await ask(late)
    late.slateboxCanvasPreview.until = Date.now() - 1
    assert.deepEqual([await gone(late, old.id), await charged(route), await state()], ['stale', stays, null], `${route}: too late`)
    const back = await ready(route)
    const lapsed = await ask(back)
    await db.meterHolds.deleteMany({})
    assert.deepEqual([await gone(back, lapsed.id), await charged(route)], ['stale', 0], `${route}: given back`)
    // sent: charged once, in words, however often it is asked for, and Discard gives nothing back
    const seen = await ready(route)
    const { id } = await ask(seen)
    for (const [connection, who, which] of [[seen, STRANGER, id], [seen, null, id], [seen, OWNER, KEY], [{ ...seen, slateboxCanvasPreview: undefined }, OWNER, id]]) assert.ok(['stale', 'unavailable'].includes(await gone(connection, which, who)) && await charged(route) === 0)
    const [shown, twice] = await Promise.all([say('shown', seen, id), say('shown', seen, id)])
    assert.deepEqual([shown.id, shown.labels, shown.tellShown, shown.planIds, twice], [id, ['A page of its own'], undefined, undefined, shown])
    const words = shown.charged
    assert.match(words, route === 'balance' ? /^This preview was charged, whether you keep it or not\.$/ : /^This preview counts toward today's free agent use, whether you keep it or not\.$/)
    assert.deepEqual([await charged(route), (await say('shown', seen, id)).charged, await charged(route)], [owed, words, owed], `${route}: shown`)
    await say('discard', seen, id)
    assert.equal(await charged(route), owed, `${route}: shown, then discarded`)
  }
  // one message that planned two, and another tab that canceled one of the same: nothing is sent, and nothing is charged
  for (const route of ['balance', 'allowance']) {
    const two = await ready(route)
    await db.infographicPlans.insertOne({ _id: 'planB', userId: OWNER, bill: 'billB', plan: {} }) // its bill was settled meanwhile
    drafted = { planIds: ['planA', 'planB'], labels: ['Two pages'] }
    const { id } = await meteor.call('canvasConversation.preview', { userId: OWNER, connection: two }, 'drawShare1', 'Second → Review', [], null, null)
    await assert.rejects(meteor.call('canvasConversation.shown', { userId: OWNER, connection: two }, 'drawShare1', id), (error) => error.error === 'stale' && /Nothing was charged for it/.test(error.reason))
    assert.deepEqual([await charged(route), await uses(route), (await db.meterHolds.findOne({ _id: 'billA' })) ?? null], [route === 'balance' ? 0 : COST, 0, null], `${route}: the other one went back at once`)
  }
  // an ordinary drawing has nothing to tell
  drafted = null
  assert.equal((await meteor.call('canvasConversation.preview', { userId: OWNER, connection: { id: 'c1', clientAddress: '127.0.0.1', httpHeaders: {} } }, 'drawShare1', 'Second → Review', [], null, null)).tellShown, undefined)
})

// ---------------------------------------------------------------- presentations: start, move, end
test('presentations: the owner starts, moves and ends a live session on their own slate; the slate holds each step', async () => {
  const started = await call('creativeSlates.startPresentation', OWNER, 'drawShare1', DECK)
  assert.match(started.controlKey, /^[a-f0-9]{64}$/)
  assert.deepEqual([started.step, started.revision], [-1, 0])
  let live = (await db.slates.findOne({ _id: 'draw1' })).livePresentation
  assert.equal(live.sessionId, started.sessionId)
  assert.deepEqual(live.deck.viewpoints.map((v) => v.nodeIds), [['a'], ['b']])
  await assert.rejects(call('creativeSlates.startPresentation', OWNER, 'drawShare1', DECK), { error: 'presenting' })

  const moved = await call('creativeSlates.movePresentation', OWNER, 'drawShare1', started.sessionId, started.controlKey, 0, 1)
  assert.deepEqual([moved.step, moved.revision], [1, 1])
  live = (await db.slates.findOne({ _id: 'draw1' })).livePresentation
  assert.deepEqual([live.step, live.revision], [1, 1])
  // an old revision is stale; a step past the deck is refused; neither changes the slate
  await assert.rejects(call('creativeSlates.movePresentation', OWNER, 'drawShare1', started.sessionId, started.controlKey, 0, 0), { error: 'stale' })
  await assert.rejects(call('creativeSlates.movePresentation', OWNER, 'drawShare1', started.sessionId, started.controlKey, 1, 7), { error: 'invalid-step' })
  assert.deepEqual((await db.slates.findOne({ _id: 'draw1' })).livePresentation.step, 1)

  assert.equal(await call('creativeSlates.endPresentation', OWNER, 'drawShare1', started.sessionId, started.controlKey, 1), true)
  assert.equal((await db.slates.findOne({ _id: 'draw1' })).livePresentation, undefined)
})

test('presentations: a stranger holding the presenter\'s own session and key still cannot move or end it; an empty deck never starts', async () => {
  const started = await call('creativeSlates.startPresentation', OWNER, 'drawShare1', DECK)
  const before = meteor.snapshot()
  await assert.rejects(call('creativeSlates.movePresentation', STRANGER, 'drawShare1', started.sessionId, started.controlKey, 0, 1), { error: 'unavailable' })
  await assert.rejects(call('creativeSlates.endPresentation', STRANGER, 'drawShare1', started.sessionId, started.controlKey, 0), { error: 'unavailable' })
  await assert.rejects(call('creativeSlates.startPresentation', STRANGER, 'drawShare1', DECK), { error: 'unavailable' })
  assert.equal(meteor.snapshot(), before)
  // the owner's key is the owner's: the session is still theirs to end
  assert.equal(await call('creativeSlates.endPresentation', OWNER, 'drawShare1', started.sessionId, started.controlKey, 0), true)
  await assert.rejects(call('creativeSlates.startPresentation', OWNER, 'drawShare1', { viewpoints: [] }), { error: 'invalid-presentation' })
  await assert.rejects(call('creativeSlates.startPresentation', OWNER, 'bad/share', DECK), { error: 'unavailable' })
})

test('presentations: another editor leads nothing they did not start: the session follows the presenter\'s own key, bound to the presenter', async () => {
  await db.users.insertOne({ _id: 'coeditor', isAnonymous: false, profile: { firstName: 'Cy' }, emails: [{ address: 'cy@example.com', verified: true }] })
  await db.slateAccess.insertOne({ _id: 'grant-coeditor', slateId: 'draw1', type: 'private', userId: 'coeditor', slateAccessPermissionId: 'EDIT' })
  assert.equal((await call('slates.open', 'coeditor', { shareId: 'drawShare1' }))?.accessLevel, 'EDIT')
  const started = await call('creativeSlates.startPresentation', OWNER, 'drawShare1', DECK)
  // the session id every follower sees, with a key of their own; then the presenter's own key: both stale for them
  for (const key of ['b'.repeat(64), started.controlKey]) {
    await assert.rejects(call('creativeSlates.movePresentation', 'coeditor', 'drawShare1', started.sessionId, key, 0, 1), { error: 'stale' })
    await assert.rejects(call('creativeSlates.endPresentation', 'coeditor', 'drawShare1', started.sessionId, key, 0), { error: 'stale' })
  }
  await assert.rejects(call('creativeSlates.startPresentation', 'coeditor', 'drawShare1', DECK), { error: 'presenting' })
  const live = (await db.slates.findOne({ _id: 'draw1' })).livePresentation
  assert.deepEqual([live.step, live.revision, live.sessionId], [-1, 0, started.sessionId])
})

test('presentations: a session past its lease cannot be moved; a new one can start', async () => {
  const started = await call('creativeSlates.startPresentation', OWNER, 'drawShare1', DECK)
  await db.slates.updateOne({ _id: 'draw1' }, { $set: { 'livePresentation.expiresAt': Date.now() - 1 } })
  await assert.rejects(call('creativeSlates.movePresentation', OWNER, 'drawShare1', started.sessionId, started.controlKey, 0, 1), { error: 'stale' })
  const again = await call('creativeSlates.startPresentation', OWNER, 'drawShare1', DECK)
  assert.notEqual(again.sessionId, started.sessionId)
})

test('a person the owner shared the slate with to read (not edit) cannot lead its presentation or touch its icon credits', async () => {
  await db.users.insertOne({ _id: 'reader', isAnonymous: false, profile: { firstName: 'Rae' }, emails: [{ address: 'rae@example.com', verified: true }] })
  await db.slateAccess.insertOne({ _id: 'grant-reader', slateId: 'draw1', type: 'private', userId: 'reader', slateAccessPermissionId: 'READ' })
  const opened = await call('slates.open', 'reader', { shareId: 'drawShare1' })
  assert.equal(opened?.accessLevel, 'READ', 'the reader opens the slate to read it')
  const before = meteor.snapshot()
  await assert.rejects(call('creativeSlates.startPresentation', 'reader', 'drawShare1', DECK), { error: 'unavailable' })
  await assert.rejects(call('iconCredits.get', 'reader', { shareId: 'drawShare1' }), { error: 'unavailable' })
  await assert.rejects(call('iconCredits.set', 'reader', { shareId: 'drawShare1', record: { created: true, deleted: false, sets: ['aws-icons'] } }), { error: 'unavailable' })
  assert.equal(meteor.snapshot(), before)
  const started = await call('creativeSlates.startPresentation', OWNER, 'drawShare1', DECK)
  await assert.rejects(call('creativeSlates.movePresentation', 'reader', 'drawShare1', started.sessionId, started.controlKey, 0, 1), { error: 'unavailable' })
  await assert.rejects(call('creativeSlates.endPresentation', 'reader', 'drawShare1', started.sessionId, started.controlKey, 0), { error: 'unavailable' })
  assert.equal((await db.slates.findOne({ _id: 'draw1' })).livePresentation.step, -1)
})

// ---------------------------------------------------------------- workshops, icon credits
test('workshops.openRoom opens the owner\'s room once; workshops.recent lists only the caller\'s own workshops', async () => {
  assert.equal(await call('workshops.openRoom', OWNER, 'abcdef0123'), 'abcdef0123')
  const room = await db.workshopRooms.findOne({ _id: 'abcdef0123' })
  assert.deepEqual([room.ownerId, room.slateId, room.revision], [OWNER, 'room1', 0])
  assert.equal(await call('workshops.openRoom', OWNER, 'abcdef0123'), 'abcdef0123')
  assert.equal(await db.workshopRooms.countDocuments({}), 1)
  const mine = await call('workshops.recent', OWNER, 'lanes')
  assert.deepEqual(mine.map((row) => [row.shareId, row.live]), [['abcdef0123', true]])
  assert.deepEqual(await call('workshops.recent', STRANGER, 'lanes'), [])
  assert.deepEqual(await call('workshops.recent', null, 'lanes'), [])
})

test('iconCredits.set keeps the owner\'s legend record and iconCredits.get reads it back; a stranger reads and writes nothing', async () => {
  const record = { created: true, deleted: false, sets: ['aws-icons'] }
  assert.equal(await call('iconCredits.set', OWNER, { shareId: 'drawShare1', record }), true)
  const kept = await call('iconCredits.get', OWNER, { shareId: 'drawShare1' })
  assert.deepEqual([kept.created, kept.deleted, kept.sets], [true, false, ['aws-icons']])
  await assert.rejects(call('iconCredits.get', STRANGER, { shareId: 'drawShare1' }), { error: 'unavailable' })
  await assert.rejects(call('iconCredits.set', STRANGER, { shareId: 'drawShare1', record: { created: false, deleted: true, sets: [] } }), { error: 'unavailable' })
  assert.deepEqual((await call('iconCredits.get', OWNER, { shareId: 'drawShare1' })).deleted, false)
  // check() refuses a record of the wrong shape before any slate is read
  await assert.rejects(call('iconCredits.set', OWNER, { shareId: 'drawShare1', record: { created: 'yes' } }))
})

// ---------------------------------------------------------------- methods anyone may call: what they answer to whom
test('voice.status: signed out is told to sign in; a member is told what is missing; nothing is written', async () => {
  const before = meteor.snapshot()
  assert.deepEqual(await call('voice.status', null, { surface: 'voice.chat' }), { available: false, code: 'sign-in' })
  const member = await call('voice.status', STRANGER, { surface: 'voice.chat' })
  assert.equal(member.available, false)
  assert.equal(typeof member.code, 'string')
  assert.equal(meteor.snapshot(), before)
})

// What a run writes besides the rate window a click is counted in.
const withoutRateWindows = () => { const rows = JSON.parse(meteor.snapshot()); delete rows.apiRateWindows; return JSON.stringify(rows) }
test('chatActions.run: a card button runs only the card actions; a card action on someone else\'s slate is refused as that action refuses', async () => {
  const before = withoutRateWindows()
  for (const who of [STRANGER, OWNER, null]) await assert.rejects(call('chatActions.run', who, 'slates.delete', { shareId: 'drawShare1' }, {}), { error: 'forbidden' })
  await assert.rejects(call('chatActions.run', null, 'presentations.live.start', { shareId: 'drawShare1' }, {}), { error: 'unauthorized' })
  await assert.rejects(call('chatActions.run', STRANGER, 'presentations.live.start', { shareId: 'drawShare1' }, {}), { error: 'not_found', reason: 'Slate not found or unavailable.' })
  assert.equal(withoutRateWindows(), before)
  // the owner gets past the slate check (the action then answers for itself: here, no presentation to present)
  let ownerError = null
  try { await call('chatActions.run', OWNER, 'presentations.live.start', { shareId: 'drawShare1' }, {}) } catch (error) { ownerError = error }
  assert.notEqual(ownerError?.reason, 'Slate not found or unavailable.', ownerError?.message)
})

test('classes.lookupCode, classes.signInOptions, projects.openLink, projects.openLinks and slates.canKeepNativeEdit: nothing to anyone who holds nothing', async () => {
  const before = meteor.snapshot()
  for (const code of ['NOPE12', 'x'.repeat(21), 42]) await assert.rejects(call('classes.lookupCode', null, code), (error) => ['not_found', 'not-found'].includes(error.error) || assert.fail(`${code}: ${error.error}`))
  assert.deepEqual(await call('classes.signInOptions', null), { providers: [] })
  for (const key of ['no-such-link', 42, null]) assert.equal(await call('projects.openLink', null, key) ?? null, null)
  for (const who of [null, STRANGER]) assert.deepEqual(await call('projects.openLinks', who), [])
  assert.equal(await call('slates.canKeepNativeEdit', STRANGER, 'key', 'proof'), false)
  assert.equal(await call('slates.canKeepNativeEdit', null, 'key', 'proof'), false)
  assert.equal(meteor.snapshot(), before)
})
