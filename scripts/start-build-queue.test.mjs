// A page's calls while its start conversation is thought about or built, or a picture is made for a note: Meteor answers one page's calls one
// after another, so a call that keeps its place would hold back every save and the chat. The app's own methods (server/start/meteor.js,
// server/methods/stabilityai.js) behind a page's queue, with the app's own locks and meter.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/start-build-queue.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import { meteor } from './meteor-stubs.mjs'

// Slatebox Cloud with its meter, so a guest's allowance is counted as it is there
meteor.mock('server/cloud-lock-meteor', { cloudOn: () => true, paymentsOn: () => false, requireCloudLicense() {} })
meteor.Meteor.settings.metering = { enabled: true }
meteor.Meteor.settings.start = { textTalk: true }
// the agent: each question waits until the test answers it
const asked = [], drawing = [] // (and each picture)
meteor.mock('server/methods/ai/req', { default: (options) => new Promise((done) => { asked.push({ options, answer: (question) => done({ message: { content: question } }), none: () => done({ abort: true, failure: 'infra', abortMessage: 'none' }), plan: (args) => done({ message: { content: '' }, toolCall: { name: 'propose_plan', arguments: args } }) }) }) })
meteor.mock('server/methods/ai/ai-settings', { resolveRequestConnection: async () => ({ connection: { type: 'openai', baseUrl: 'https://agent.example/v1', model: 'stand-in', name: 'Stand-in' }, scope: 'server', provider: 'meta', own: false }), hosted: false, isServerAdmin: async () => false, setAISettingsAudit() {}, surfaceOffFor: async () => null, auxCredential: async () => null, aiSettings: { setRouteSource() {}, setKeySource() {}, resolveFor: async () => null }, guardedFetch: () => () => new Promise((done, failed) => { drawing.push(failed) }) })
await import('../web/app/server/methods/stabilityai.js')
const { createAppStartTiles } = await import('../web/app/server/start/meteor.js')
let boardsBegun = 0 // boards of the server's own, put on a slate when the agent gave no answer
createAppStartTiles({ library: {}, resolveSlateForUser: async () => { boardsBegun += 1; return null } })
const { DDP } = await import('meteor/ddp-client')
const { db, methods } = meteor
const ASK = 'aB3dE6gH9jK2mN5pQ', OTHER = 'zzzzzzzzzzzzzzzzz', FAR = 300000
const plan = { title: 'Launch', boards: [{ kind: 'slate', name: 'Map', brief: 'the launch' }, { kind: 'component', name: 'Steps', brief: 'the steps' }] }
methods.set('test.save', async () => 'saved')

let pages = 0
/** One page's connection, as Meteor's Session.processMessage has it: the next call begins when the last one has ended, or has said unblock. */
function page(userId = 'ana') {
  const line = [], connection = { id: `c${pages += 1}`, clientAddress: '203.0.113.7' }
  let atWork = false
  const next = () => {
    const one = line.shift()
    if (!one) { atWork = false; return }
    let blocked = true
    const unblock = () => { if (blocked) { blocked = false; setImmediate(next) } }
    const self = { userId, connection, unblock }
    DDP._CurrentMethodInvocation.withValue(self, async () => methods.get(one.name).apply(self, one.args)).then(one.done, one.failed).finally(unblock)
  }
  return (name, ...args) => new Promise((done, failed) => { line.push({ name, args, done, failed }); if (!atWork) { atWork = true; next() } })
}
const soon = (ms) => new Promise((ok) => { setTimeout(() => ok('nothing yet'), ms) })

test('a save sent while the slate is built is answered at once, and the same page cannot begin a second build', async (t) => {
  // a build of this press is at work on another server
  await db.users.insertOne({ _id: 'ana', profile: {}, startTileAvailableAt: Date.now() + FAR })
  await db.slates.insertOne({ _id: 's1', shareId: 'share1', userId: 'ana', revision: 0, nodes: [], options: { id: 's1', name: 'Launch', startTalk: { v: 1, brief: 'the launch', state: 'talk', plan, building: ASK } } })
  const ended = () => db.slates.updateOne({ _id: 's1' }, { $set: { 'options.startTalk.state': 'built', 'options.startTalk.builtFor': ASK, 'options.startTalk.drawBrief': 'Draw the launch', 'options.startTalk.added': ['item1'] } })
  t.after(ended) // (a run that fails before that ends too)
  const call = page(), built = call('start.talk.build', { shareId: 'share1', ask: ASK })
  assert.equal(await Promise.race([call('test.save'), soon(700)]), 'saved')
  // another press of the same page, or of another tab: refused in words, and nothing of its own begins
  await assert.rejects(call('start.talk.build', { shareId: 'share1', ask: OTHER }), { error: 'busy' })
  assert.equal((await db.slates.findOne({ _id: 's1' })).options.startTalk.building, ASK)
  await ended()
  assert.deepEqual(await built, { boards: 1, drawBrief: 'Draw the launch' })
  assert.deepEqual(await call('start.talk.build', { shareId: 'share1', ask: OTHER }), { boards: 0, drawBrief: null, built: true })
})

const talkSlate = async (userId, n, startTalk = {}) => {
  await db.users.insertOne({ _id: userId, profile: {}, ...(userId === 'guest' ? { isAnonymous: true } : { emails: [{ address: `${userId}@x.example`, verified: true }] }) })
  await db.slates.insertOne({ _id: `t${n}`, shareId: `talk${n}`, userId, revision: 0, nodes: [], options: { id: `t${n}`, name: 'Launch', startTalk: { v: 1, brief: 'the launch', state: 'talk', ...startTalk } } })
}
const talkNow = async (n) => (await db.slates.findOne({ _id: `t${n}` })).options.startTalk
const until = async (read) => { for (let i = 0; i < 300; i += 1) { if (await read()) return; await soon(10) } throw new Error('it never came') }
const say = (call, n, message, history = []) => call('start.interview.turn', { shareId: `talk${n}`, message, history })
const FIRST = [{ role: 'user', content: 'We plan a launch' }, { role: 'assistant', content: 'Who is it for?' }]

test('a save sent while a question is thought about arrives before the answer', async () => {
  asked.length = 0
  await talkSlate('bea', 1)
  const call = page('bea'), said = say(call, 1, 'We plan a launch')
  await until(() => asked.length === 1)
  assert.equal(await Promise.race([call('test.save'), soon(700)]), 'saved')
  asked[0].answer('Who is it for?')
  assert.equal((await said).reply, 'Who is it for?')
})

test('after Stop the next message waits for the one before it, and is answered', async () => {
  asked.length = 0
  await talkSlate('cal', 2)
  const call = page('cal'), first = say(call, 2, 'We plan a launch'), second = say(call, 2, 'It is for schools', FIRST)
  await until(() => asked.length === 1)
  await soon(100)
  assert.equal(asked.length, 1)
  // the same talk in another tab is refused in words, as before
  await assert.rejects(say(page('cal'), 2, 'We plan a launch'), { error: 'busy' })
  asked[0].answer('Who is it for?')
  await first
  await until(() => asked.length === 2)
  asked[1].answer('When does it begin?')
  assert.equal((await second).reply, 'When does it begin?')
})

test("a guest's day counts each question once, and not the one that was refused", async () => {
  asked.length = 0
  await talkSlate('guest', 3)
  const used = async () => (await db.meterTotals.find({}).toArray()).find(({ _id }) => _id.startsWith('user:guest:') && _id.length > 20)
  const call = page('guest'), one = say(call, 3, 'We plan a launch')
  await until(() => asked.length === 1)
  await assert.rejects(say(page('guest'), 3, 'We plan a launch'), { error: 'busy' })
  asked[0].answer('Who is it for?')
  await one
  assert.equal((await used()).allowance_start_interview, 1)
  const next = say(call, 3, 'It is for schools', FIRST)
  await until(() => asked.length === 2)
  asked[1].answer('When does it begin?')
  await next
  assert.equal((await used()).allowance_start_interview, 2)
})

const FAIR = { title: 'School fair', summary: 'A fair', blurb: 'A fair for the school', icon: 'plan', boards: [{ kind: 'slate', name: 'Fair', brief: 'Draw the school fair', why: 'It shows the fair' }] }
test('a question answered once Build it is pressed changes nothing of the plan that is built', async () => {
  // Stop, then Build it: the answer nobody waits for any more is still on its way, a plan or none at all (then what comes is one from their own words, and no board of its own either)
  for (const [n, who, answer, says] of [[4, 'dan', (one) => one.plan(FAIR), 'plan'], [5, 'eve', (one) => one.none(), 'plan from their words']]) {
    asked.length = 0
    const drawn = { title: 'Launch', boards: [{ kind: 'slate', name: 'Map', brief: 'the launch' }] }
    await talkSlate(who, n, { plan: drawn })
    const call = page(who), late = say(call, n, 'Track our hiring pipeline')
    await until(() => asked.length === 1)
    assert.equal((await call('start.talk.build', { shareId: `talk${n}`, ask: ASK })).drawBrief, 'Draw the launch')
    answer(asked[0])
    assert.equal(await late.then((out) => out.plan && (out.plan.fromWords ? 'plan from their words' : 'plan'), (error) => error.error), says)
    const kept = await talkNow(n)
    assert.deepEqual([kept.state, kept.plan, boardsBegun], ['built', drawn, 0])
  }
})

test('a plan made after a build whose server went away is kept', async () => {
  asked.length = 0
  await talkSlate('fay', 6, { plan, building: OTHER })
  const said = say(page('fay'), 6, 'It is for schools', FIRST)
  await until(() => asked.length === 1)
  asked[0].plan(FAIR)
  await said
  assert.equal((await talkNow(6)).plan.title, 'School fair')
})

test('a save sent while a picture is made for a note arrives before the picture', async (t) => {
  t.after(() => drawing[0]?.(new Error('the test is over')))
  await db.users.insertOne({ _id: 'gil', profile: {}, emails: [{ address: 'gil@x.example', verified: true }] })
  await db.wallets.insertOne({ _id: 'user:gil', balanceMicros: 5_000_000, refundableMicros: 5_000_000, frozen: false, updated: 1 })
  const call = page('gil'), made = call('stabilityai.generate', { prompts: ['a lighthouse'] }).catch((error) => error)
  await until(() => drawing.length === 1)
  assert.equal(await Promise.race([call('test.save'), soon(700)]), 'saved')
  drawing[0](new Error('the test is over'))
  await made
})
