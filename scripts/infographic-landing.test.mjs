// An infographic asked for in Ask Slatebox and when it is charged, as Meteor runs it (scripts/meteor-stubs.mjs): on an empty slate of
// theirs when it is on the slate, everywhere else when it is seen; once in its life, and never when it could not be known.
// Paid for: its plan names no bill any more. Given back: neither the plan nor its bill is there.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test, { beforeEach } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

process.env.SLATEBOX_INFOGRAPHICS = '1'
process.chdir(join(fileURLToPath(new URL('..', import.meta.url)), 'web/app'))
const realFetch = globalThis.fetch
globalThis.fetch = async (url) => { throw new Error(`no network in this test (${String(url).slice(0, 80)})`) }

const PROGRAM = `return await slatebox.infographics.create({ shareId: 'share1', brief: 'Remote work', text: 'In 2026, 52% of US workers were on a hybrid schedule and 27% were fully remote.' })`
const MADE = {
  record_facts: { facts: [
    { id: 'f1', text: 'Hybrid share', value: 52, unit: '%', display: '52%', source: 's2', quote: '52% of US workers were on a hybrid schedule' },
    { id: 'f2', text: 'Remote share', value: 27, unit: '%', display: '27%', source: 's2', quote: '27% were fully remote' },
  ] },
  plan_infographic: { title: 'Remote work in 2026', keyMessage: 'Most US workers now mix office and home.', sections: [
    { id: 'stats', kind: 'stat', heading: 'Where people work', data: { items: [{ label: 'Hybrid', value: { fact: 'f1' } }, { label: 'Fully remote', value: { fact: 'f2' } }] } },
    { id: 'foot', kind: 'footer', data: { sources: true } },
  ] },
}
let calls = 0, asked = 0
meteor.mock('server/cloud-lock-meteor', { cloudOn: () => false, paymentsOn: () => false, requireCloudLicense() {} })
meteor.mock('server/methods/ai/req', { default: async ({ feature, functions }) => {
  if (feature === 'canvas') return { toolCall: { name: 'exec', arguments: { intent: 'Make it', code: PROGRAM } } }
  const name = functions?.[0]?.name
  if (name === 'plan_infographic') { calls += 1 }
  return MADE[name] ? { toolCall: { name, arguments: MADE[name] } } : { abort: true, abortMessage: 'not in this test' }
} })
meteor.mock('server/methods/ai/ai-settings', {
  resolveRequestConnection: async () => ({ connection: { model: 'muse-ember-1.1' }, scope: 'server', provider: 'meta', own: false }),
  hosted: true, isServerAdmin: async () => false, setAISettingsAudit() {}, surfaceOffFor: async () => null, auxCredential: async () => null, aiSettings: { setRouteSource() {}, setKeySource() {} }, guardedFetch: async () => { throw new Error('no network') },
})
await import('../web/app/server/main.js').catch(() => {})
await import('../web/app/server/methods/canvas-conversation.js')
const { bills } = await import('../web/app/server/metering/meteor.js')
const { db, Meteor } = meteor
globalThis.Meteor = Meteor
test.after(async () => { (await import('../web/app/server/actions/mount.js')).exec.pool.close(); delete globalThis.Meteor; globalThis.fetch = realFetch })

let names = 0
const named = () => `inf${String(names += 1).padStart(14, '0')}`
const tab = (userId = 'ana') => {
  const leaves = [], connection = { id: `c${Math.random()}`, clientAddress: '127.0.0.1', httpHeaders: {}, onClose: (fn) => leaves.push(fn) }
  return { connection, close: () => leaves.splice(0).forEach((fn) => fn()), call: (name, ...args) => meteor.call(`canvasConversation.${name}`, { userId, connection }, 'share1', ...args) }
}
const slate = () => db.slates.findOne({ _id: 'd1' })
const note = { options: { id: 'theirs', text: 'A thought', xPos: 5000, yPos: 5000, width: 200, height: 80 }, relationships: { associations: [] } }
const put = (nodes) => db.slates.updateOne({ _id: 'd1' }, { $set: { nodes } })
/** What it holds: a bill that waits for its plan, as a metered request leaves it (metering/when-made.mjs). */
const bill = async (planId) => {
  await db.meterHolds.insertOne({ _id: 'billA', state: 'waiting', until: Date.now() + 30 * 60_000, seen: Date.now(), costMicros: 0, chargeMicros: 0, byKind: {}, refs: [], calls: [], past: true,
    terms: { route: 'allowance', keys: {}, at: Date.now(), feature: 'infographic', asker: 'ana' } })
  await db.infographicPlans.updateOne({ _id: planId }, { $set: { bill: 'billA' } })
}
const planOf = (at) => at.connection.slateboxCanvasPreview.planIds[0]
const ask = async (at, view = { lands: named() }) => {
  const shown = await at.call('preview', 'Make an infographic about how we work', [], null, view)
  assert.ok(!shown.reply, shown.reply)
  await bill(planOf(at))
  asked = calls
  return shown
}
const now = async (planId) => {
  const plan = await db.infographicPlans.findOne({ _id: planId }), held = await db.meterHolds.findOne({ _id: 'billA', state: 'waiting' })
  return plan && !plan.bill ? 'paid' : plan && held ? 'waits' : !plan && !held ? 'given back' : `plan ${JSON.stringify(plan?.bill)}, bill ${held?.state}`
}
const until = async (read) => { for (let i = 0; i < 600; i += 1) { if (await read()) return; await new Promise((r) => { setTimeout(r, 10) }) } throw new Error('it never came') }
const words = (value) => JSON.stringify(value)

beforeEach(async () => {
  meteor.resetDb()
  calls = 0
  meteor.methods.set('workshops.account', async () => ({ canGenerate: true }))
  await db.users.insertOne({ _id: 'ana', isAnonymous: false, profile: { firstName: 'Ana' }, emails: [{ address: 'ana@example.com', verified: true }] })
  await db.slates.insertOne({ _id: 'd1', shareId: 'share1', userId: 'ana', orgId: null, revision: 0, nodes: [], options: { name: 'Untitled slate', isPrivate: true } })
})

test('on an empty slate of theirs: charged when it is on the slate, once, and until then its page has the empty sheet alone', async () => {
  const at = tab(), shown = await ask(at), planId = planOf(at)
  assert.equal(shown.lands, true)
  assert.equal(shown.canvas.nodes.length, 1, 'where it will be')
  assert.ok(shown.canvas.nodes[0].options.width > 100)
  assert.equal(shown.picker.content.title, 'Remote work in 2026', 'for what is said of it')
  assert.doesNotMatch(words({ ...shown, seal: null }), /52%|Hybrid|Where people work/)
  assert.equal(await now(planId), 'waits')
  const { landed, waits } = await at.call('land', shown.id)
  assert.equal(waits, undefined)
  assert.ok(landed)
  assert.match(words(await slate()), /52%/)
  assert.equal(await now(planId), 'paid')
  await at.call('land', shown.id)
  assert.equal(calls, asked, 'its answer was lost: never planned a second time')
  // Undo, and the page asks for it with its preview's own name again: it stays paid, and nothing new is charged
  await put([])
  assert.equal(await at.call('discard', shown.id), false)
  assert.equal(await now(planId), 'paid')
})

test('stopped before it is there: nothing on the slate, nothing charged, and nobody has the infographic', async () => {
  const at = tab(), shown = await ask(at), planId = planOf(at)
  await at.call('leave')
  assert.doesNotMatch(words({ ...shown, seal: null }), /52%/)
  await assert.rejects(at.call('land', shown.id), { error: 'stale' })
  await assert.rejects(at.call('shown', shown.id), { error: 'stale' })
  assert.equal(await at.call('discard', shown.id), true)
  assert.equal(await now(planId), 'given back')
  assert.deepEqual((await slate()).nodes, [])
  // nor with what its page still has sealed
  for (const [name, error] of [['shown', 'stale'], ['keep', 'gone']]) {
    const again = tab()
    assert.equal(await again.call('bring', shown.seal), 'here')
    await assert.rejects(again.call(name, shown.id), { error })
  }
  assert.equal(calls, asked, 'nor is it made again for that')
  assert.deepEqual((await slate()).nodes, [])
})

test('a save that fails costs nothing until somebody sees it', async () => {
  const at = tab(), shown = await ask(at), planId = planOf(at)
  const slates = Object.getPrototypeOf(db.slates), was = db.slates.updateOne
  db.slates.updateOne = async () => { throw new Error('the database was away') }
  try { await assert.rejects(at.call('land', shown.id)) } finally { if (Object.hasOwn(slates, 'updateOne')) delete db.slates.updateOne; else db.slates.updateOne = was }
  assert.deepEqual((await slate()).nodes, [])
  assert.equal(await now(planId), 'waits')
  // whether it got there after all is asked of the slate, by the call tick: it did not, so nobody pays
  await db.meterHolds.updateOne({ _id: 'billA' }, { $set: { until: Date.now() - 1 } })
  await bills.sweep()
  assert.equal(await db.meterHolds.findOne({ _id: 'billA', state: 'waiting' }) ?? null, null)
  await assert.rejects(at.call('shown', shown.id), { error: 'stale' })
  await assert.rejects(at.call('keep', shown.id), (error) => ['gone', 'stale'].includes(error.error))
  assert.deepEqual([(await slate()).nodes, calls], [[], asked])
})

test('somebody has something there by now: it waits, is sent when it is looked at, and is charged then, once', async () => {
  const at = tab(), shown = await ask(at), planId = planOf(at)
  await put([note])
  const { landed, waits } = await at.call('land', shown.id)
  assert.equal(landed, undefined)
  assert.deepEqual([waits.tellShown, waits.canvas], [true, undefined])
  assert.equal(await now(planId), 'waits')
  const seen = await at.call('shown', shown.id)
  assert.match(words(seen.canvas), /52%/)
  assert.ok(seen.charged, 'it says so')
  assert.equal(await now(planId), 'paid')
  // seen already: neither landing it again nor asking once more charges, or sends it as new
  assert.equal((await at.call('land', shown.id)).waits?.tellShown, true)
  assert.equal((await at.call('shown', shown.id)).charged, seen.charged)
  assert.equal(await at.call('discard', shown.id), false, 'what was seen is paid for')
  assert.ok(await at.call('keep', shown.id))
  const { nodes } = await slate()
  assert.ok(nodes.some(({ options }) => options.id === 'theirs') && nodes.length > 2)
  assert.equal(calls, asked)
})

test('its page went away before it was there: it is on the slate all the same, and charged; one that would have waited costs nothing', async () => {
  const at = tab(), shown = await ask(at), planId = planOf(at)
  at.close()
  await until(async () => (await slate()).nodes.length > 0)
  await until(async () => await now(planId) === 'paid')
  assert.ok((await tab().call('land', shown.id)).landed)
})

test('a page loaded again, and a second tab, have the same preview: charged once, when it was first seen', async () => {
  await put([note])
  const at = tab(), ready = await ask(at, null), planId = planOf(at)
  assert.deepEqual([ready.tellShown, ready.canvas, ready.seal], [true, undefined, undefined])
  const seen = await at.call('shown', ready.id)
  assert.equal(await now(planId), 'paid')
  // whatever is charged after this names a bill again
  await db.infographicPlans.updateOne({ _id: planId }, { $set: { bill: 'billB' } })
  await db.meterHolds.insertOne({ _id: 'billB', state: 'waiting', until: Date.now() + 60_000, seen: Date.now(), costMicros: 0, chargeMicros: 0, byKind: {}, refs: [], calls: [], past: true, terms: { route: 'allowance', keys: {}, at: Date.now(), feature: 'infographic', asker: 'ana' } })
  for (const page of [tab(), tab()]) {
    assert.equal(await page.call('bring', seen.seal), 'here')
    const again = await page.call('shown', ready.id)
    assert.deepEqual([again.canvas, again.charged], [seen.canvas, seen.charged])
  }
  assert.equal((await db.infographicPlans.findOne({ _id: planId })).bill, 'billB', 'not a second time')
  await db.infographicPlans.updateOne({ _id: planId }, { $unset: { bill: '' } })
  // Keep hours later, on the page loaded again: the one they paid for, not a new one
  await db.infographicPlans.updateOne({ _id: planId }, { $set: { createdAt: new Date(Date.now() - 20 * 60 * 60_000) } })
  assert.ok((await db.infographicPlans.findOne({ _id: planId })).expiresAt > new Date(Date.now() + 24 * 60 * 60_000))
  const later = tab()
  await later.call('bring', seen.seal)
  assert.ok(await later.call('keep', ready.id))
  assert.equal(calls, asked)
})

test('nobody else has it: not a stranger by its name, nor somebody who was handed what the page had', async () => {
  await put([note])
  const at = tab(), ready = await ask(at, null), planId = planOf(at)
  await db.slates.updateOne({ _id: 'd1' }, { $set: { 'options.isPrivate': false } })
  const ben = tab('ben')
  await db.users.insertOne({ _id: 'ben', isAnonymous: false, profile: { firstName: 'Ben' }, emails: [{ address: 'ben@example.com', verified: true }] })
  await assert.rejects(ben.call('shown', ready.id))
  assert.equal(await now(planId), 'waits')
  const seen = await at.call('shown', ready.id)
  assert.ok(!await ben.call('bring', seen.seal).catch(() => false))
})
