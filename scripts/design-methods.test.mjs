// The three methods a page calls for a design made in steps, run as Meteor runs them (scripts/meteor-stubs.mjs): off, the
// request goes the way it always has; on, it starts a run, is followed, stopped, and kept by the same Keep as any preview.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test, { beforeEach } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { REQUESTS, standIn } from './design-steps-model.mjs'
import { askIdeas } from '../web/app/server/design/asks.mjs'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { offerDesignFonts } from '../web/app/imports/api/common/design/fonts/offer.mjs'
import { NOW, meterWorld } from './fixtures/meter-world.mjs'
import { DESIGN_LANDING } from '../web/app/imports/api/common/chat-words.mjs'
import { dayKey } from '../web/app/server/metering/policy.mjs'

process.chdir(join(fileURLToPath(new URL('..', import.meta.url)), 'web/app'))
const realFetch = globalThis.fetch
globalThis.fetch = async (url) => { throw new Error(`no network in this test (${String(url).slice(0, 80)})`) }
test.after(() => { globalThis.fetch = realFetch })

let model = standIn('bakery')
const asked = []
let off = null
let answered = null // what the conversation's own agent says, where a test gives it words
let route = () => ({}) // what the person's own AI, or another model, changes about a part's route
const STEP = { 'design-idea': 'idea', 'design-draw': 'draw', 'design-look': 'look' }
meteor.mock('server/cloud-lock-meteor', { cloudOn: () => false, paymentsOn: () => false, requireCloudLicense() {} })
meteor.mock('server/methods/ai/req', { default: async (options) => { asked.push(options); if (answered && !STEP[options.feature]) return typeof answered === 'function' ? answered(options) : answered; return STEP[options.feature] ? model.ask(STEP[options.feature], options, options) : { abort: true, abortMessage: 'the old way' } } })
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
// (these are the steps: a page made from a finished template is design-ready-runs.test.mjs)
function designs(settings) {
  Meteor.settings.design = settings && { templates: false, ...settings }
  Meteor.settings.public.design = { ...Meteor.settings.public.design, on: settings?.on === true }
}
// the slate the start conversation left: it settled on a post, and these are its words
const SETTLED = { drawBrief: REQUESTS.bakery, design: ['post'] }
const call = (name, ...args) => meteor.call(name, { userId: 'ana' }, ...args)
beforeEach(async () => {
  meteor.resetDb()
  asked.length = 0
  off = null
  answered = null
  route = () => ({})
  model = standIn('bakery')
  designs(undefined)
  meteor.methods.set('workshops.account', async () => ({ canGenerate: true }))
  await db.users.insertOne({ _id: 'ana', isAnonymous: false, profile: { firstName: 'Ana' }, emails: [{ address: 'ana@example.com', verified: true }] })
  await db.slates.insertOne({ _id: 'd1', shareId: 'share1', userId: 'ana', orgId: null, nodes: [], options: { name: 'Mine', startTalk: SETTLED }, revision: 0 })
})
// (measured: 4 to 6 s alone, 11.9 s on slow cores beside other suites, where 400 looks were too few)
const follow = async (id) => { let seen = 0, last, canvas, say; for (let i = 0; i < 1200; i += 1) { last = await call('canvasConversation.designProgress', 'share1', id, seen); if (last.canvas) { seen = last.n; canvas = last.canvas; say = last.say } if (last.state !== 'running') return { say, ...last, canvas }; await new Promise((r) => { setTimeout(r, 25) }) } throw new Error('it never ended') }

test('off (as it is by default), a design is drafted the way it was', async () => {
  await assert.rejects(call('canvasConversation.preview', 'share1', REQUESTS.bakery))
  assert.ok(asked.length > 0 && asked.every((options) => options.feature === 'canvas'))
})

test('a phone-wide screen is told to the agent, so that the drawing keeps to its width; a wide one is asked as before', async () => {
  const screen = async (view) => {
    asked.length = 0
    await assert.rejects(call('canvasConversation.preview', 'share1', REQUESTS.bakery, [], null, view))
    return JSON.parse(asked[0].prompts.at(-1).content).screen
  }
  assert.match(await screen({ narrow: true }), /never in one long row/)
  assert.equal(await screen(null), undefined)
})

test('a business card out of a whole resume: the agent never reads the resume, asked for in the chat or settled at the start', async () => {
  const text = 'business card from this:\nMaya Delgado\n12 Alder St, Portland, OR 97201\n555-0117 | maya@example.com\n\nEXPERIENCE\nStore Manager, Green Leaf Market, 2021 to present\nShift Lead, Corner Books, 2017 to 2021\n\nEDUCATION\nPortland State University, 2017'
  for (const startTalk of [null, { drawBrief: text, design: ['business card'] }]) {
    designs({ on: true })
    asked.length = 0
    await db.slates.updateOne({ _id: 'd1' }, { $set: { options: { name: 'Mine', ...(startTalk && { startTalk }) } } })
    await assert.rejects(call('canvasConversation.preview', 'share1', text))
    const read = JSON.stringify(asked)
    assert.ok(asked.length && read.includes('Maya Delgado') && read.includes('Store Manager') && read.includes('555-0117'), startTalk ? 'settled' : 'typed')
    assert.doesNotMatch(read, /Portland State|Corner Books|12 Alder/, startTalk ? 'settled' : 'typed')
  }
})

test('a business card out of a whole resume, on a finished template: a card in any words, with nobody asked; a resume asked for beside it keeps every job', async () => {
  // (a server with the studio on has its fonts from its start: design/fonts/offer-here.mjs)
  offerDesignFonts()
  const resume = 'Maya Delgado\n12 Alder St, Portland, OR 97201\n555-0117 | maya@example.com\n\nEXPERIENCE\nStore Manager, Green Leaf Market, 2021 to present\nShift Lead, Corner Books, 2017 to 2021\n\nEDUCATION\nPortland State University, 2017'
  for (const [front, label, on, off] of [
    ['here is my resume, make a business card', 'business card', /Store Manager/, /Green Leaf|Corner Books|Portland State|Alder|here is|business card/i],
    ['make a business card from this resume:', 'business card', /Store Manager/, /Green Leaf|Corner Books|Portland State|Alder|this resume|business card/i],
    ['make me a resume and a business card:', 'resume', /Green Leaf Market[^]*Corner Books[^]*Portland State University/, /business card|Job title|Employer, town/i],
  ]) {
    designs({ on: true, templates: true })
    asked.length = 0
    await db.slates.updateOne({ _id: 'd1' }, { $set: { options: { name: 'Mine' } } })
    const { id, title } = await call('canvasConversation.preview', 'share1', `${front}\n${resume}`), last = await follow(id), words = JSON.stringify(last.canvas).match(/"text":"(?:[^"\\]|\\.)*"/g).map((one) => one.slice(8, -1)).join('\n')
    assert.equal(title, label, `${front}: ${title}`)
    assert.equal(asked.length, 0, `${front}: asked ${asked.map(({ feature }) => feature)}`)
    assert.match(words, /Maya Delgado/, `${front}: ${words}`)
    assert.match(words, on, `${front}: ${words} | ${last.say}`)
    assert.doesNotMatch(words, off, `${front}: ${words} | ${last.say}`)
    assert.match(last.say ?? JSON.stringify(last).slice(0, 300), label === 'resume' ? /^This is the resume\./ : /left off, like the home address, experience and education\./, `${front}: ${last.say}`)
  }
})

test('on an empty slate only words that plainly ask for a design make one with nobody asked; what only sounds like one goes to the agent', async () => {
  offerDesignFonts()
  for (const [words, plainly] of [['Speisekarte für unser Restaurant', true], ['Menu pour notre crêperie', true], ['Os convites que voltaram', false], ['Open rates of our newsletters', false]]) {
    designs({ on: true, templates: true })
    asked.length = 0
    // (three drafts a minute are theirs)
    await db.users.updateOne({ _id: 'ana' }, { $unset: { workshopDraftAvailableAt: '', workshopDraftBurst: '' } })
    const res = await call('canvasConversation.preview', 'share1', words).catch(() => null), chat = asked.filter(({ feature }) => feature === 'canvas').length
    if (res?.run) await follow(res.id)
    assert.deepEqual([Boolean(res?.run), chat > 0], [plainly, !plainly], words)
  }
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

// The meter as it is, over a store in memory, for the one person it knows (u1), whose calls are charged as req.js charges them.
async function paying(t, which = 'bakery') {
  const { chargeProviderCall, installMeter } = await import('../web/app/server/metering/context.mjs')
  const w = await meterWorld({ person: { included: false }, address: '203.0.113.9' })
  t.after(() => installMeter(null))
  let calls = 0
  const plain = standIn(which)
  model = { ...plain, ask: async (...args) => {
    const answer = await plain.ask(...args)
    if (answer?.usage) await chargeProviderCall({ ref: `paid${calls += 1}`, provider: 'x', model: 'muse-ember-1.1', usage: answer.usage, costMicros: Math.ceil(answer.usage.inputTokens * 0.07 + answer.usage.outputTokens * 0.35) })
    return answer
  } }
  await db.users.insertOne({ _id: 'u1', isAnonymous: false, emails: [{ address: 'u1@example.com', verified: true }] })
  await db.slates.updateOne({ _id: 'd1' }, { $set: { userId: 'u1' } })
  const events = () => [...w.events.values()].reduce((all, { route: way }) => ({ ...all, [way]: (all[way] ?? 0) + 1 }), {})
  const as = (name, ...args) => meteor.call(name, { userId: 'u1' }, ...args)
  const again = () => db.users.updateOne({ _id: 'u1' }, { $unset: { workshopDraftAvailableAt: '', workshopDraftBurst: '' } })
  return { as, again, events, day: () => w.stores.counters.get(`user:u1:${dayKey(NOW)}`) ?? {} }
}
const until = async (read, ok) => { for (let i = 0; i < 1200; i += 1) { const now = await read(); if (ok(now)) return now; await new Promise((r) => { setTimeout(r, 10) }) } throw new Error('it never came') }
const designsOn = async () => (await db.slates.findOne({ _id: 'd1' })).nodes.filter((node) => node.options.page).length

test('a design kept is a design paid for, also when the client never asked to see it', async (t) => {
  designs({ on: true, steps: { on: 'everyone' } })
  const { as, again, events, day } = await paying(t)
  for (let i = 1; i <= 2; i += 1) {
    await again()
    const { id } = await as('canvasConversation.preview', 'share1', REQUESTS.bakery)
    // `seen` higher than any version: told how far it is, and given no design
    const now = await until(() => as('canvasConversation.designProgress', 'share1', id, 99), ({ n }) => n > 0)
    assert.equal(now.canvas, undefined)
    assert.equal((await as('canvasConversation.keep', 'share1', id, 1)).revisions.length, 1)
    await until(() => db.designRuns.findOne({ _id: id }), ({ endedAt }) => endedAt)
    // The run is written down as ended before its meter closes: what it did not spend goes back a moment later.
    await until(async () => day(), (now) => now.allowance_agent === i && !now.agentHeldMicros)
    assert.equal(await designsOn(), i)
  }
  // what was held and not spent is given back as the last thing of all, a moment after the run says it ended
  await until(async () => day().agentHeldMicros || 0, (held) => held === 0)
  assert.deepEqual([Object.keys(events()), day().agentHeldMicros || 0], [['allowance'], 0])
  assert.ok(day().agentMicros > 0)
})

test('a run nobody paid for leaves nothing to read or keep', async (t) => {
  designs({ on: true, steps: { on: 'everyone' } })
  const { as, events, day } = await paying(t)
  const { id } = await as('canvasConversation.preview', 'share1', REQUESTS.bakery)
  await until(() => as('canvasConversation.designProgress', 'share1', id, 99), ({ n }) => n > 0)
  await as('canvasConversation.designStop', id)
  await until(() => db.designRuns.findOne({ _id: id }), ({ endedAt }) => endedAt)
  const end = await as('canvasConversation.designProgress', 'share1', id, 0)
  assert.deepEqual([end.state, end.reason, end.n, end.canvas, end.takes], ['none', 'stopped', 0, undefined, undefined])
  await assert.rejects(as('canvasConversation.keep', 'share1', id, 1), { error: 'gone' })
  // the request is given back as the last thing of all, a moment after the run says it ended
  await until(async () => day().allowance_agent || 0, (count) => count === 0)
  assert.deepEqual([await designsOn(), Object.keys(events())], [0, ['absorbed']])
})

// three side by side, all of them there, through the methods a page calls
async function threeToChoose() {
  designs({ on: true, steps: { on: 'everyone' } })
  const { id } = await call('canvasConversation.preview', 'share1', REQUESTS.bakery, [], null, { choose: true })
  await until(() => call('canvasConversation.designProgress', 'share1', id, 0), ({ state }) => state === 'choose')
  return { id, keep: (n, connection = 'one') => meteor.call('canvasConversation.keep', { userId: 'ana', connectionId: connection }, 'share1', id, n) }
}
const pagesNow = async () => (await db.slates.findOne({ _id: 'd1' })).nodes.filter((node) => node.options.page).map((node) => node.options.id)

test('Keep the first, then the second, then the first again: two designs, each once', async () => {
  const { keep } = await threeToChoose()
  const one = await keep(1), two = await keep(2)
  const both = await pagesNow()
  assert.equal(new Set(both).size, 2)
  assert.deepEqual((await keep(1)).revisions, one.revisions, 'the same save as before')
  assert.deepEqual((await keep(2)).revisions, two.revisions)
  assert.deepEqual(await pagesNow(), both)
  // the first taken off again: Keep brings it back, once
  const { nodes } = await db.slates.findOne({ _id: 'd1' })
  await db.slates.updateOne({ _id: 'd1' }, { $set: { nodes: nodes.filter(({ options }) => options.id !== both[0] && options.design?.page !== both[0]) } })
  assert.deepEqual(await pagesNow(), [both[1]])
  await keep(1)
  assert.equal((await pagesNow()).length, 2)
  await keep(1)
  assert.equal((await pagesNow()).length, 2)
})

test('Keep pressed again after its answer was lost: the design is there once, on another connection too', async () => {
  const { id, keep } = await threeToChoose()
  await keep(1)
  // the server stopped between the save and its note of it
  await db.designRuns.updateOne({ _id: id }, { $unset: { 'kept.1.saved': '' } })
  assert.ok(await keep(1, 'another'), 'on the slate: kept, as they asked')
  assert.equal((await pagesNow()).length, 1)
  assert.ok(await keep(1, 'a third'))
  assert.equal((await pagesNow()).length, 1)
  // two presses at once: one design, and a second answer that is right or says it is on its way
  const both = await Promise.allSettled([keep(2), keep(2)])
  assert.ok(both.some(({ status }) => status === 'fulfilled'))
  for (const { status, reason } of both) if (status === 'rejected') assert.deepEqual([reason.error, reason.reason], ['busy', DESIGN_LANDING])
  await keep(2)
  assert.equal((await pagesNow()).length, 2)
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

test('a picture the agent would look for in words of its own: not on a slate whose origin nobody can tell; in the person\'s words it is', async () => {
  designs({ on: true })
  const page = [{ options: { id: 'p', xPos: 0, yPos: 0, width: 816, height: 1056, page: { v: 1, unit: 'in', w: 8.5, h: 11 } } }, { options: { id: 'a', pageId: 'p', text: 'River day', xPos: 50, yPos: 50, width: 300, height: 60 } }]
  await db.slates.updateOne({ _id: 'd1' }, { $set: { nodes: page }, $unset: { 'options.startTalk': '' } })
  const ask = (message, id, input, target = []) => { answered = { toolCall: { name: 'exec', arguments: { intent: 'A picture', code: 'return null', designAction: { id, input, target } } } }; return call('canvasConversation.preview', 'share1', message, [], null, { pageId: 'p' }) }
  const own = ['make the page warmer with something fitting', 'findPicture', { query: 'river at dawn' }]
  assert.equal((await ask(...own)).action?.id, 'findPicture', 'a slate of their own')
  await db.users.updateOne({ _id: 'ana' }, { $unset: { pageChangeBurst: '' } })
  await db.slates.updateOne({ _id: 'd1' }, { $set: { classCopy: 'unsure' } })
  const no = await ask(...own); assert.equal(no.action, undefined); assert.equal(no.reply, "I didn't look for pictures here. You can search for one yourself.")
  assert.equal((await ask('make it warmer with a River at Dawn behind it', 'findPicture', { query: 'river at dawn' })).action?.id, 'findPicture')
})

test('changes to a page the agent makes have a count of their own: six a minute, beside the three drafts', async (t) => {
  designs({ on: true, steps: { on: 'everyone' } })
  let now = 1_800_000_000_000
  t.mock.method(Date, 'now', () => now)
  const page = [{ options: { id: 'p', xPos: 0, yPos: 0, width: 816, height: 1056, page: { v: 1, unit: 'in', w: 8.5, h: 11 } } }, { options: { id: 'a', pageId: 'p', text: 'River day', xPos: 50, yPos: 50, width: 300, height: 60 } }]
  await db.slates.updateOne({ _id: 'd1' }, { $set: { nodes: page }, $unset: { 'options.startTalk': '' } })
  // the stand-in has no answer, so each one that is let through ends as one the agent could not make; one that is not says busy
  const ask = (message, view = null) => call('canvasConversation.preview', 'share1', message, [], null, view).then(() => 'made', (error) => (error.error === 'busy' ? error.details.retryAfterMs : 'asked'))
  const beside = { pageId: 'p' }, draft = 'draw a flowchart of how somebody signs up'
  const said = []
  for (const message of ['make it pop a bit', 'we moved it to the town hall', 'make the title feel warmer']) said.push(await ask(message, beside))
  for (let i = 0; i < 3; i += 1) said.push(await ask(draft))
  assert.deepEqual(said, Array(6).fill('asked'), 'three of each')
  assert.equal(await ask(draft), 60_000, 'a fourth draft waits, as it always has')
  now += 10_000
  assert.deepEqual([await ask('make it pop a bit', beside), await ask('make it calmer', beside), await ask('make the words friendlier', beside)], Array(3).fill('asked'), 'the drafts did not use the changes up')
  const sent = asked.length
  assert.equal(await ask('make it bolder', beside), 50_000)
  assert.equal(asked.length, sent, 'nothing is sent for one that waits')
  now += 50_000
  assert.equal(await ask('make it bolder', beside), 'asked')
  // a draft is a draft: beside a page, and where the page named is not on this slate
  await db.users.updateOne({ _id: 'ana' }, { $set: { workshopDraftAvailableAt: now + 60_000, workshopDraftBurst: { since: now, count: 3 } } })
  assert.equal(await ask(draft, beside), 60_000)
  assert.equal(await ask('make it bolder', { pageId: 'a' }), 60_000)
  // with the studio off there are no pages of a design to change
  designs({ on: false })
  assert.equal(await ask('make the plan for our launch bolder and better', beside), 60_000)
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

test('designs.ask sends one call of a step as a run would, for a made-up person with the key, and nobody else', async () => {
  const env = Meteor.settings.public?.env, key = 'only the workbench has it', open = { lab: true, labKey: createHash('sha256').update(key).digest('hex') }
  const request = JSON.parse(JSON.stringify(askIdeas({ design: designContext(['post'], REQUESTS.bakery, { nodes: [] }, new Date(), []), count: 3, ownLine: true, recent: [], maxTokens: 7000 })))
  const ask = (input = {}, userId = 'made-up') => meteor.call('designs.ask', { userId }, { step: 'idea', request, key, ...input })
  await db.users.insertOne({ _id: 'made-up', emails: [{ address: 'asks-1a2b@probe.invalid', verified: false }] })
  await db.users.insertOne({ _id: 'guest', isAnonymous: true, emails: [{ address: 'guest-1@anonymous.slatebox.invalid', verified: false }] })
  try {
    Meteor.settings.public = { ...Meteor.settings.public, env: 'test' }
    designs(open)
    const answer = await ask()
    assert.ok(answer.toolCall ?? answer.message)
    const { prompts, ...sent } = asked[0]
    assert.deepEqual([asked.length, sent.feature, sent.userId, sent.maxTokens, sent.infraRetries, sent.shapeRetries, sent.timeoutMs, prompts], [1, 'design-idea', 'made-up', 7000, 0, 0, 75_000, request.prompts])
    for (const [input, userId] of [[{}, 'ana'], [{}, 'guest'], [{}, null], [{ key: 'another' }], [{ key: undefined }], [{ key: open.labKey }], [{ step: 'canvas', key: '' }]]) await assert.rejects(ask(input, userId), { error: 'unavailable' }, JSON.stringify([input.key, userId]))
    for (const input of [{ step: 'canvas' }, { request: { ...request, feature: 'canvas' } }, { request: { ...request, maxTokens: 1e9 } }]) await assert.rejects(ask(input), { error: 'invalid-input' })
    for (const closed of [{ ...open, lab: false }, { lab: true }]) { designs(closed); await assert.rejects(ask(), { error: 'unavailable' }) }
    designs(open)
    for (const other of ['prod', 'selfhost', undefined]) { Meteor.settings.public = { ...Meteor.settings.public, env: other }; await assert.rejects(ask(), { error: 'unavailable' }) }
    Meteor.settings.public = { ...Meteor.settings.public, env: 'test' }
    await db.aiAudit.insertOne({ userId: 'made-up', engine: 'muse-ember-1.1', connection: 'server:meta', provider: 'meta', feature: 'design-draw', usage: { inputTokens: 0, outputTokens: 4_300_000 } })
    await assert.rejects(ask(), { error: 'used-up' })
    assert.equal(asked.length, 1, 'nothing refused was sent')
  } finally { Meteor.settings.public = { ...Meteor.settings.public, env } }
})

test('what the workbench asks is the site\'s own cost: it takes none of the person\'s free requests', async (t) => {
  const { askStep } = await import('../web/app/server/design/meteor.js')
  const { events, day } = await paying(t)
  const request = askIdeas({ design: designContext(['post'], REQUESTS.bakery, { nodes: [] }, new Date(), []), count: 3, ownLine: true, recent: [], maxTokens: 7000 })
  const answers = await Promise.all([1, 2, 3].map(() => askStep('idea', request, 'u1')))
  assert.ok(answers.every((answer) => answer.usage))
  assert.deepEqual(events(), { absorbed: 3 })
  assert.deepEqual([day().allowance_agent || 0, day().agentMicros || 0, day().agentHeldMicros || 0], [0, 0, 0])
  model = { ...model, ask: async () => { throw new Error('the model is away') } }
  await assert.rejects(askStep('idea', request, 'u1'), /the model is away/)
  assert.deepEqual([day().allowance_agent || 0, day().agentHeldMicros || 0], [0, 0])
})

test('a design asked for by its name alone, by somebody with no agent: told so, so the page offers the finished ones, and no note is made of it', async () => {
  meteor.methods.set('workshops.account', async () => ({ canGenerate: false }))
  await db.slates.updateOne({ _id: 'd1' }, { $set: { 'options.startTalk': null } })
  designs({ on: true })
  for (const message of ['a wedding invitation', 'an invitation']) await assert.rejects(call('canvasConversation.preview', 'share1', message), (error) => /^(drafting-off|ai-unavailable)$/.test(error.error) || assert.fail(`${message}: ${error.stack}`))
  assert.equal(asked.length, 0)
})

test('something about a topic, asked of somebody with no agent on an empty slate: told so, and never a note of those words with "Drew ..." beside it', async () => {
  meteor.methods.set('workshops.account', async () => ({ canGenerate: false }))
  const wishes = ['global warming infographic', 'volcano presentation', 'Präsentation über Vulkane', 'Klimawandel Infografik', 'bees slideshow', 'infographic about coffee'], ask = (message) => call('canvasConversation.preview', 'share1', message)
  for (const on of [true, false]) {
    designs({ on })
    await db.slates.updateOne({ _id: 'd1' }, { $set: { nodes: [], 'options.startTalk': null } })
    for (const message of wishes) await assert.rejects(ask(message), (error) => /^(drafting-off|ai-unavailable)$/.test(error.error) || assert.fail(`${message}: ${error.stack}`), `${message}, designs ${on}`)
    // a label is still a note, and so are typed steps and lines
    for (const message of ['weekly plan', 'finish the presentation', 'Review presentation', 'main course', 'slides to Ben', 'Review notes', 'Customer onboarding', 'Write → present → rest', 'Slides\nHandout']) assert.ok((await ask(message)).labels.length, message)
  }
  assert.equal(asked.length, 0)
})

// (whose own AI it is, and which parts of the work it takes)
const ownFor = (...features) => (feature) => (features.includes(feature) ? { own: true, scope: 'me' } : {})
test('finished pages: a person whose own AI draws is never given a page by rule, their AI is asked; with nobody at all the page is by rule', async () => {
  offerDesignFonts()
  for (const words of ['Flyer for the bake sale, Friday March 5, 2 pm, Hill School gym', 'Poster for the spring concert, April 9, 7 pm, First Church', 'Garage sale sign: Saturday 8 to 2, 40 Oak Ave', 'Menu for Chez Lou: onion soup $7, steak frites $19, tarte tatin $8']) {
    designs({ on: true, templates: true })
    route = ownFor('canvas')
    asked.length = 0
    await db.users.updateOne({ _id: 'ana' }, { $unset: { workshopDraftAvailableAt: '', workshopDraftBurst: '' } })
    // (their AI has no answer here: what counts is who was asked, and that it is their error and not a page of ours)
    await assert.rejects(call('canvasConversation.preview', 'share1', words))
    assert.ok(asked.length > 0 && asked.every(({ feature }) => feature === 'canvas'), `${words}: ${asked.map(({ feature }) => feature)}`)
  }
  // (a server whose agent is off for this step, and nobody's own AI: ours by rule, and nobody is asked)
  const words = 'Flyer for the bake sale, Friday March 5, 2 pm, Hill School gym'
  route = () => ({})
  off = 'design-idea'
  asked.length = 0
  await db.users.updateOne({ _id: 'ana' }, { $unset: { workshopDraftAvailableAt: '', workshopDraftBurst: '' } })
  await db.slates.updateOne({ _id: 'd1' }, { $set: { options: { name: 'Mine' } } })
  const { id, run } = await call('canvasConversation.preview', 'share1', words)
  assert.equal(run, true)
  assert.equal((await follow(id)).state, 'made')
  assert.equal(asked.length, 0)
})
test('finished pages: an agent that names a paper is handed to them only where somebody writes them', async () => {
  offerDesignFonts()
  for (const [who, set] of [['their own AI, and none for this step', () => { route = ownFor('canvas') }], ['this step turned off', () => { off = 'design-idea' }]]) {
    designs({ on: true, templates: true })
    route = () => ({})
    off = null
    set()
    await db.slates.updateOne({ _id: 'd1' }, { $set: { options: { name: 'Mine' } } })
    await db.users.updateOne({ _id: 'ana' }, { $unset: { workshopDraftAvailableAt: '', workshopDraftBurst: '' } })
    asked.length = 0
    answered = { toolCall: { name: 'exec', arguments: { intent: 'Draw', design: ['menu'], code: '' } } }
    // (it is told to draw it itself, and is asked again; here it never does)
    const error = await call('canvasConversation.preview', 'share1', 'something for our taco truck that lists what we sell').then((made) => assert.fail(`${who}: ${JSON.stringify(made).slice(0, 200)}`), (failed) => failed)
    assert.ok(asked.length > 1 && asked.every(({ feature }) => feature === 'canvas'), `${who}: ${asked.map(({ feature }) => feature)}`)
  }
})
test('finished pages: a change whose words hold a number of pages is made as any other, and a page asked to be more says that it is one', async () => {
  offerDesignFonts()
  designs({ on: true, templates: true })
  off = 'design-idea'
  const free = () => db.users.updateOne({ _id: 'ana' }, { $unset: { workshopDraftAvailableAt: '', workshopDraftBurst: '', pageChangeAvailableAt: '', pageChangeBurst: '' } })
  await db.slates.updateOne({ _id: 'd1' }, { $set: { options: { name: 'Mine' } } })
  const first = await call('canvasConversation.preview', 'share1', 'Flyer for the bake sale, Friday March 5, 2 pm, Hill School gym'), made = await follow(first.id)
  assert.equal(made.state, 'made')
  await call('canvasConversation.keep', 'share1', first.id, made.n)
  const pageId = (await db.slates.findOne({ _id: 'd1' })).nodes.find(({ options }) => options.page).options.id
  const change = async (message, text, part = 'what.0.text') => {
    await free()
    answered = { toolCall: { name: 'exec', arguments: { intent: 'Change', designAction: { id: 'layout', input: { parts: [{ part, text }] } }, code: 'return null' } } }
    const { id, run } = await call('canvasConversation.preview', 'share1', message, [], null, { pageId })
    assert.equal(run, true, message)
    const end = await follow(id)
    return { ...end, words: (end.canvas?.nodes ?? []).map(({ options }) => options.text).join(' ').replace(/\s+/g, ' ') }
  }
  for (const [message, text] of [
    ['add: free 8-page booklet for every visitor', 'Free 8-page booklet for every visitor'], ['add a line: our 12-page menu is at the door', 'Our 12-page menu is at the door'], ['write that they bring the 2-page form', 'Bring the 2-page form'],
    ['schreib dazu: gratis 8-seitiges Heft', 'Gratis 8-seitiges Heft'], ['schreib: gratis Heft mit 8 Seiten', 'Gratis Heft mit 8 Seiten'], ['añade: folleto gratis de 8 páginas', 'Folleto gratis de 8 páginas'], ['ajoute: brochure gratuite de 8 pages', 'Brochure gratuite de 8 pages'], ['add: double-sided posters from $5', 'Double-sided posters from $5'],
  ]) {
    const end = await change(message, text)
    assert.equal(end.state, 'made', message)
    assert.match(end.words, new RegExp(text.replace('$', '\\$').split(' ').join('[^]*'), 'i'))
    assert.doesNotMatch(end.say ?? '', /one page|eine Seite|una sola página|une seule page/i, message)
  }
  // (said to the page itself: it stays one, and they are told)
  const more = await change('make it 2 pages and add free coffee', 'Free coffee')
  assert.equal(more.state, 'made'); assert.match(more.words, /Free coffee/); assert.match(more.say, /This is one page/)
  const only = await change('make it two pages', '2 pm', 'time')
  assert.deepEqual([only.state, only.canvas], ['question', undefined], JSON.stringify(only).slice(0, 300)); assert.match(only.question, /This is one page/)
  assert.doesNotMatch((await change('add free tea', 'Free tea')).say ?? '', /one page/, 'said once, not with every change after it')
})

test('with no agent, nothing the page writes into a request lands on the slate: every way to make something, in each language it is asked in, whatever the topic holds', async () => {
  const { MAKE } = await import('../web/app/imports/api/common/make/list.mjs')
  const { bareMessage, makeMessage } = await import('../web/app/imports/api/common/make/message.mjs')
  const { goalMessage, makeRequest } = await import('../web/app/imports/api/common/start-goals.mjs')
  const { drawBriefOf } = await import('../web/app/server/start/talk-build.mjs')
  meteor.methods.set('workshops.account', async () => ({ canGenerate: false }))
  const TOPICS = ['bees', 'how bees make honey, then sell it', 'mix, followed by bake', 'order → pay → ship', 'order -> pay -> ship', 'Order\nPay\nShip', 'Bienen', 'wie Bienen Honig machen, dann schlafen', 'Bestellung → Zahlung → Versand', '- bees\n- honey', 'bees: they wake, then fly', 'order followed by pay', 'Bestellung\nZahlung\nVersand']
  const TYPED = ['presentation about', 'make a presentation about', 'infographic about', 'make an infographic about', 'birthday invitation for', 'flyer for', 'course about', 'mind map about', 'Präsentation über', 'mach eine Präsentation über', 'Infografik über', 'Einladung zum Geburtstag von', 'Flyer für', 'Kurs über', 'Mindmap über']
  // [what somebody typed, what the page sends for it]
  const ways = [
    ...MAKE.flatMap((row) => [[row.label, bareMessage(row)], ...TOPICS.flatMap((topic) => [null, 'de', 'es', 'pt', 'fr', 'it'].map((lang) => [topic, makeMessage(row, topic, { lang })]))]),
    ...TOPICS.flatMap((topic) => ['presentation', 'infographic', 'course'].map((id) => [topic, goalMessage(id, topic)])),
    ...TYPED.flatMap((words) => TOPICS.map((topic) => [`${words} ${topic}`, `${words} ${topic}`])),
  ]
  const flat = (text) => String(text ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  const onSlate = (made) => [made.title, ...(made.labels ?? []), ...(made.canvas?.nodes ?? []).map((node) => (node.options ?? node).text)].filter(Boolean).flatMap((text) => String(text).split('\n')).map(flat).filter(Boolean)
  // ... and the drawing the start conversation planned, in the agent's words
  const PLANNED = ['a slate about onboarding: a title note, then four sections, each with key points', 'Ask → Build → Ship', 'columns of notes, one for each stage: intake, then review', 'three notes: intake, review, done', 'a list:\n- intake\n- review'].map((brief) => drawBriefOf({ boards: [{ kind: 'slate', brief }] }))
  const there = { id: 'n1', text: 'Payroll', xPos: 5000, yPos: 5000, width: 160, height: 80 }
  for (const [on, nodes] of [[true, []], [false, []], [true, [there]], [false, [there]]]) {
    designs({ on })
    const ours = new Map(); let told = 0, made = 0
    const ask = async (typed, sent, drawBrief = null) => {
      // (each is asked as if it were the first: nobody is told to wait, and every one is read)
      await db['apiRateWindows'].deleteMany({})
      await db.users.updateOne({ _id: 'ana' }, { $unset: { workshopDraftAvailableAt: '', workshopDraftBurst: '' } })
      await db.slates.updateOne({ _id: 'd1' }, { $set: { nodes, 'options.startTalk': drawBrief && { state: 'built', drawBrief } } })
      const out = await call('canvasConversation.preview', 'share1', sent).catch((error) => (/^(drafting-off|ai-unavailable|invalid-turn)$/.test(error.error) ? null : assert.fail(`${sent}: ${error.stack}`)))
      if (!out) { told += 1; return }
      made += 1
      const not = onSlate(out).filter((text) => text !== 'payroll' && !flat(typed).includes(text))
      if (not.length) ours.set(sent, not)
    }
    for (const [typed, sent] of ways) await ask(typed, makeRequest(sent, { empty: !nodes.length })?.draw ?? sent)
    for (const brief of PLANNED) await ask('', brief, brief)
    assert.deepEqual([...ours], [], `designs ${on}, ${nodes.length} on the slate`)
    // (and it looked: some are told so, and steps and lines somebody typed for a flow are drawn)
    assert.ok(told > 200 && made > 10, `${told} told, ${made} made`)
  }
  assert.equal(asked.length, 0)
})
