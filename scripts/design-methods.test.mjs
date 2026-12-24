// The three methods a page calls for a design made in steps, run as Meteor runs them (scripts/meteor-stubs.mjs): off, the
// request goes the way it always has; on, it starts a run, is followed, stopped, and kept by the same Keep as any preview.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test, { beforeEach } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { REQUESTS, standIn } from './design-steps-model.mjs'

process.chdir(join(fileURLToPath(new URL('..', import.meta.url)), 'web/app'))
const realFetch = globalThis.fetch
globalThis.fetch = async (url) => { throw new Error(`no network in this test (${String(url).slice(0, 80)})`) }
test.after(() => { globalThis.fetch = realFetch })

let model = standIn('bakery')
const asked = []
let off = null
let route = () => ({}) // what the person's own AI, or another model, changes about a part's route
const STEP = { 'design-idea': 'idea', 'design-draw': 'draw', 'design-look': 'look' }
meteor.mock('server/cloud-lock-meteor', { cloudOn: () => false, paymentsOn: () => false, requireCloudLicense() {} })
meteor.mock('server/methods/ai/req', { default: async (options) => { asked.push(options); return STEP[options.feature] ? model.ask(STEP[options.feature], options, options) : { abort: true, abortMessage: 'the old way' } } })
meteor.mock('server/methods/ai/ai-settings', {
  resolveRequestConnection: async ({ feature }) => (off === feature ? { disabled: true, message: 'off' } : { connection: { model: 'muse-ember-1.1' }, scope: 'server', provider: 'meta', own: false, ...route(feature) }),
  hosted: true, isServerAdmin: async () => false, setAISettingsAudit() {}, surfaceOffFor: async ({ feature }) => (off === feature ? { message: 'off' } : null), auxCredential: async () => null, aiSettings: { setRouteSource() {}, setKeySource() {} }, guardedFetch: () => realFetch,
})
await import('../web/app/server/methods/canvas-conversation.js')
await import('../web/app/server/design/lab.js')

const { db, Meteor } = meteor
// the code both sides share reads the switch from the page's own Meteor (design/flag.mjs designHere)
globalThis.Meteor = Meteor
test.after(() => { delete globalThis.Meteor })
// the settings as a server that starts with them has them: its switch is published too (server/startup.js)
function designs(settings) {
  Meteor.settings.design = settings
  Meteor.settings.public.design = { ...Meteor.settings.public.design, on: settings?.on === true }
}
// the slate the start conversation left: it settled on a post, and these are its words
const SETTLED = { drawBrief: REQUESTS.bakery, design: ['post'] }
const call = (name, ...args) => meteor.call(name, { userId: 'ana' }, ...args)
beforeEach(async () => {
  meteor.resetDb()
  asked.length = 0
  off = null
  route = () => ({})
  model = standIn('bakery')
  designs(undefined)
  meteor.methods.set('workshops.account', async () => ({ canGenerate: true }))
  await db.users.insertOne({ _id: 'ana', isAnonymous: false, profile: { firstName: 'Ana' }, emails: [{ address: 'ana@example.com', verified: true }] })
  await db.slates.insertOne({ _id: 'd1', shareId: 'share1', userId: 'ana', orgId: null, nodes: [], options: { name: 'Mine', startTalk: SETTLED }, revision: 0 })
})
const follow = async (id) => { let seen = 0, last, canvas; for (let i = 0; i < 400; i += 1) { last = await call('canvasConversation.designProgress', 'share1', id, seen); if (last.canvas) { seen = last.n; canvas = last.canvas } if (last.state !== 'running') return { ...last, canvas }; await new Promise((r) => { setTimeout(r, 25) }) } throw new Error('it never ended') }

test('off (as it is by default), a design is drafted the way it was', async () => {
  await assert.rejects(call('canvasConversation.preview', 'share1', REQUESTS.bakery))
  assert.ok(asked.length > 0 && asked.every((options) => options.feature === 'canvas'))
})

test('the steps are below the design studio\'s own switch: with that off, their own turned on starts nothing', async () => {
  designs({ on: false, steps: { on: 'everyone' } })
  await assert.rejects(call('canvasConversation.preview', 'share1', REQUESTS.bakery))
  assert.ok(asked.every((options) => options.feature === 'canvas'))
})

test('on: the answer comes at once with a run, the page follows it, and Keep puts it on the slate as one save', async () => {
  designs({ on: true, steps: { on: 'everyone' } })
  const res = await call('canvasConversation.preview', 'share1', REQUESTS.bakery)
  assert.deepEqual([res.run, res.format, res.title, res.canvas], [true, 'design', 'post', undefined])
  const end = await follow(res.id)
  assert.equal(end.state, 'made')
  assert.deepEqual([...new Set(asked.map((options) => options.feature))].sort(), Object.keys(STEP).sort())
  assert.ok(asked.every((options) => options.userId === 'ana' && options.infraRetries === 0 && options.signal))
  await assert.rejects(call('canvasConversation.keep', 'share1', res.id), undefined, 'the page says which version is on its screen')
  const kept = await call('canvasConversation.keep', 'share1', res.id, end.n)
  assert.equal(kept.revisions.length, 1)
  const slate = await db.slates.findOne({ _id: 'd1' })
  assert.deepEqual(slate.nodes.map((node) => node.options.id), end.canvas.nodes.map((node) => node.options.id))
  assert.ok(slate.nodes.some((node) => node.options.artwork))
  assert.equal(slate.nodes.find((node) => node.options.id === 'design-page').options.sbRole, 'background')
  const again = await call('canvasConversation.keep', 'share1', res.id, end.n)
  assert.deepEqual(again.revisions, kept.revisions, 'pressed twice, saved once')
  assert.equal((await db.slates.findOne({ _id: 'd1' })).nodes.length, slate.nodes.length)
})

test('on: a typed message starts the steps only when it is plainly a design; what any other asks for is the agent\'s to say', async () => {
  designs({ on: true, steps: { on: 'everyone' } })
  await db.slates.updateOne({ _id: 'd1' }, { $unset: { 'options.startTalk': '' } })
  await assert.rejects(call('canvasConversation.preview', 'share1', 'Our bakery opens on Saturday May 3 at 9am, 12 Oak Street: draw something to put on Instagram'))
  assert.ok(asked.length > 0 && asked.every((options) => options.feature === 'canvas'))
  // plain and short (request.mjs plainDesign), or opening by asking for one, however much follows (say.mjs startAsk)
  for (const message of ['make me an instagram post for our bakery', REQUESTS.bakery]) {
    await db.users.updateOne({ _id: 'ana' }, { $unset: { workshopDraftAvailableAt: '', workshopDraftBurst: '' } })
    const res = await call('canvasConversation.preview', 'share1', message)
    assert.deepEqual([res.run, res.title], [true, 'post'], message)
    await call('canvasConversation.designStop', res.id)
    await follow(res.id)
  }
})

test('staff only: others get the old way; a step an administrator turned off is the old way too', async () => {
  designs({ on: true, steps: { on: 'staff', staff: ['@slatebox.com'] } })
  await assert.rejects(call('canvasConversation.preview', 'share1', REQUESTS.bakery))
  assert.ok(asked.every((options) => options.feature === 'canvas'))
  designs({ on: true, steps: { on: 'everyone' } })
  for (const step of ['design-idea', 'design-draw']) { off = step; asked.length = 0; await assert.rejects(call('canvasConversation.preview', 'share1', REQUESTS.bakery)); assert.ok(asked.every((options) => options.feature === 'canvas')) }
  off = 'design-look'
  await db.users.updateOne({ _id: 'ana' }, { $unset: { workshopDraftAvailableAt: '', workshopDraftBurst: '' } })
  asked.length = 0
  await follow((await call('canvasConversation.preview', 'share1', REQUESTS.bakery)).id)
  assert.ok(!asked.some((options) => options.feature === 'design-look'), 'without the looks, code chooses')
})

test('someone whose own AI answers drawing requests is never moved to this server\'s by the switch', async () => {
  designs({ on: true, steps: { on: 'everyone' } })
  const own = (...features) => (feature) => (features.includes(feature) ? { own: true, scope: 'me' } : {})
  // it answers the conversation and not drafts: the older way, which it serves
  route = own('canvas')
  await assert.rejects(call('canvasConversation.preview', 'share1', REQUESTS.bakery))
  assert.ok(asked.length && asked.every((options) => options.feature === 'canvas'))
  await db.users.updateOne({ _id: 'ana' }, { $unset: { workshopDraftAvailableAt: '', workshopDraftBurst: '' } })
  // it answers drafts and does not read pictures: the steps, and no look by this server's
  asked.length = 0
  route = own('canvas', 'design-idea', 'design-draw')
  await follow((await call('canvasConversation.preview', 'share1', REQUESTS.bakery)).id)
  assert.deepEqual([...new Set(asked.map((options) => options.feature))].sort(), ['design-draw', 'design-idea'])
})

test('models dearer than the ceiling: the older way for everyone, a line in the log, and the lab says why', async () => {
  const { installMeter } = await import('../web/app/server/metering/context.mjs')
  installMeter({ enabled: () => true, begin: async () => ({ route: 'free', ceilingMicros: 1e6, spentMicros: 0 }), record: async () => ({}), finish: async () => {}, absorbedCapReached: async () => false })
  const { warn } = console
  const said = []
  const { public: shown } = Meteor.settings
  try {
    console.warn = (...line) => said.push(line.join(' '))
    designs({ on: true, steps: { on: 'everyone' }, lab: true })
    route = () => ({ connection: { model: 'a model nobody priced' } })
    await assert.rejects(call('canvasConversation.preview', 'share1', REQUESTS.bakery))
    assert.ok(asked.length && asked.every((options) => options.feature === 'canvas'))
    assert.ok(said.some((line) => /\[design\] made the older way: .*enter each model's price in AI control/.test(line)), said.join('\n'))
    await db.permissions.insertOne({ _id: 'p-ana2', userId: 'ana', claimId: 'uberMensch' })
    Meteor.settings.public = { ...shown, env: 'test' }
    const check = await call('designs.lab', { check: true })
    assert.deepEqual([check.ready, /the ceiling is/.test(check.problem)], [false, true])
    route = () => ({})
    assert.deepEqual(await call('designs.lab', { check: true }), { ready: true, ceilingMicros: 40_000, examples: 0 }, 'Ember 1.1 has a price of its own')
  } finally { console.warn = warn; Meteor.settings.public = shown; installMeter(null) }
})

test('the lab answers administrators of a test site that opened it, two at once, and nobody else', async () => {
  const lab = (input) => call('designs.lab', input)
  const settings = Meteor.settings
  const env = settings.public?.env
  try {
    await db.permissions.insertOne({ _id: 'p-ana', userId: 'ana', claimId: 'uberMensch' })
    for (const [where, design] of [['prod', { lab: true }], [undefined, { lab: true }], ['test', {}], ['test', { lab: 'yes' }]]) {
      settings.public = { ...settings.public, env: where }
      settings.design = design
      await assert.rejects(lab({ check: true }), { error: 'unavailable' })
    }
    settings.public = { ...settings.public, env: 'test' }
    settings.design = { lab: true }
    await assert.rejects(meteor.call('designs.lab', { userId: 'bo' }, { check: true }), { error: 'denied' })
    await assert.rejects(meteor.call('designs.lab', { userId: null }, { check: true }), { error: 'denied' })
    assert.deepEqual(await lab({ check: true }), { ready: true, ceilingMicros: 40_000, examples: 0 })
    await db.slates.insertOne({ _id: 'd2', shareId: 'share2', userId: 'ana', orgId: null, nodes: [], options: { name: 'Two' }, revision: 0 })
    const [one, two] = await Promise.all(['share1', 'share2'].map((shareId) => lab({ shareId, ask: REQUESTS.bakery, examples: false })))
    for (const made of [one, two]) { assert.equal(made.state, 'made'); assert.notEqual(made.reason, 'stopped'); assert.ok(made.tokens > 0 && made.calls > 3 && Number.isFinite(made.wholeSeconds)) }
    for (const _id of ['d1', 'd2']) assert.ok((await db.slates.findOne({ _id })).nodes.length > 4)
  } finally { settings.public = { ...settings.public, env } }
})

test('nobody else can read, stop or keep a run, and odd arguments are refused', async () => {
  designs({ on: true, steps: { on: 'everyone' } })
  await db.users.insertOne({ _id: 'bo', isAnonymous: false, emails: [] })
  const { id } = await call('canvasConversation.preview', 'share1', REQUESTS.bakery)
  for (const userId of ['bo', null]) {
    await assert.rejects(meteor.call('canvasConversation.designProgress', { userId }, 'share1', id, 0))
    assert.ok(!(await meteor.call('canvasConversation.designStop', { userId }, id).catch(() => false)))
    await assert.rejects(meteor.call('canvasConversation.keep', { userId }, 'share1', id, 1))
  }
  for (const args of [['share1', { $ne: 1 }, 0], ['share1', id, '0'], ['share1', id, -1], [{ $ne: 1 }, id, 0]]) await assert.rejects(call('canvasConversation.designProgress', ...args))
  assert.equal(await call('canvasConversation.designStop', id), true)
  await follow(id)
})

test('deleting an account removes the designs it had made', async () => {
  const { removalHooks } = await import('../web/app/server/removal-hooks.mjs')
  await db.designRuns.insertOne({ _id: 'theirs', userId: 'ana', message: 'a post' })
  await db.designRuns.insertOne({ _id: 'another', userId: 'ben', message: 'a flyer' })
  await removalHooks.accountRemoved('ana')
  assert.deepEqual((await db.designRuns.find({}).toArray()).map(({ _id }) => _id), ['another'])
})

test('designs.spent tells a made-up person what their own calls cost, on a site made for trying things and nowhere else', async () => {
  const env = Meteor.settings.public?.env
  const ask = (userId = 'made-up') => meteor.call('designs.spent', { userId })
  await db.users.insertOne({ _id: 'made-up', emails: [{ address: 'asks-1a2b@probe.invalid', verified: false }] })
  const row = { engine: 'muse-ember-1.1', connection: 'server:meta', provider: 'meta', feature: 'design-draw' }
  await db.aiAudit.insertMany([
    { ...row, userId: 'made-up', usage: { inputTokens: 10_000, outputTokens: 4_000 } },
    { ...row, userId: 'made-up', feature: 'canvas', usage: { inputTokens: 1_000_000, outputTokens: 0 } },
    { ...row, userId: 'made-up', status: 'aborted' },
    { ...row, userId: 'ana', usage: { inputTokens: 9_000_000, outputTokens: 9_000_000 } },
  ])
  try {
    Meteor.settings.public = { ...Meteor.settings.public, env: 'test' }
    designs({ lab: true })
    assert.deepEqual(await ask(), { micros: 72_100, calls: 3, unread: 1, byFeature: { 'design-draw': 2_100, canvas: 70_000 } })
    await assert.rejects(ask('ana'), { error: 'unavailable' }, 'a real address')
    await assert.rejects(ask(null), { error: 'unavailable' })
    designs({ lab: false })
    await assert.rejects(ask(), { error: 'unavailable' })
    designs({ lab: true })
    for (const other of ['prod', 'selfhost', undefined]) { Meteor.settings.public = { ...Meteor.settings.public, env: other }; await assert.rejects(ask(), { error: 'unavailable' }) }
  } finally { Meteor.settings.public = { ...Meteor.settings.public, env } }
})

test('a design asked for by its name alone, by somebody with no agent: told so, so the page offers the finished ones, and no note is made of it', async () => {
  meteor.methods.set('workshops.account', async () => ({ canGenerate: false }))
  await db.slates.updateOne({ _id: 'd1' }, { $set: { 'options.startTalk': null } })
  designs({ on: true })
  for (const message of ['a wedding invitation', 'an invitation']) await assert.rejects(call('canvasConversation.preview', 'share1', message), (error) => /^(drafting-off|ai-unavailable)$/.test(error.error) || assert.fail(`${message}: ${error.stack}`))
  assert.equal(asked.length, 0)
})
