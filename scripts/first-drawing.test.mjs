// What Slatebox's own agent makes on an empty slate of the person who asked is on the slate at once (server/exec/landing.mjs), as Meteor
// runs it (scripts/meteor-stubs.mjs): canvasConversation.preview with view.lands, then .land; nativeCanvas the same for boards.
// Everywhere else, and once anybody has something there, it waits for Keep or Discard as ever.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test, { beforeEach } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { REQUESTS, standIn } from './design-steps-model.mjs'
import { drawBriefOf } from '../web/app/server/start/talk-build.mjs'
import { courseSlateId } from '../web/app/server/learn/course-mark.mjs'
import { offerDesignFonts } from '../web/app/imports/api/common/design/fonts/offer.mjs'
import { boardStep } from '../web/app/imports/api/common/landed.mjs'
import { createHeld } from '../web/app/server/exec/held.mjs'
import { landsByName } from '../web/app/server/exec/landing.mjs'
import { START_STEP_LABELS, SIDE_STEPS } from '../web/app/imports/api/common/growth.mjs'

process.chdir(join(fileURLToPath(new URL('..', import.meta.url)), 'web/app'))
const realFetch = globalThis.fetch
globalThis.fetch = async (url) => { throw new Error(`no network in this test (${String(url).slice(0, 80)})`) }
test.after(() => { globalThis.fetch = realFetch })

const STEP = { 'design-idea': 'idea', 'design-draw': 'draw', 'design-look': 'look' }
const model = standIn('bakery'), asked = [], steps = []
let agent = [] // the programs the conversation's agent writes, in turn
let before = null // runs as the agent answers: what happens on the slate meanwhile
meteor.mock('server/cloud-lock-meteor', { cloudOn: () => false, paymentsOn: () => false, requireCloudLicense() {} })
meteor.mock('server/methods/ai/req', { default: async (options) => {
  asked.push(options)
  if (STEP[options.feature]) return model.ask(STEP[options.feature], options, options)
  await before?.()
  const next = agent.shift()
  return next === undefined ? { abort: true, abortMessage: 'none' } : { toolCall: { name: 'exec', arguments: { intent: 'Draw it', ...(typeof next === 'string' ? { code: next } : next) } } }
} })
meteor.mock('server/methods/ai/ai-settings', {
  resolveRequestConnection: async () => ({ connection: { model: 'muse-ember-1.1' }, scope: 'server', provider: 'meta', own: false }),
  hosted: true, isServerAdmin: async () => false, setAISettingsAudit() {}, surfaceOffFor: async () => null, auxCredential: async () => null, aiSettings: { setRouteSource() {}, setKeySource() {} }, guardedFetch: async () => { throw new Error('no') },
})
const quiet = () => {}
meteor.mock('server/growth/meteor', { growthStep: (userId, step, kind) => steps.push([userId, step, kind]), growthSaved: (change) => { if (change?.actor?.kind !== 'agent') steps.push(['saved by hand']) }, growthAgentSlateMade: quiet, growthFormatMade: quiet, growthMade: quiet, courseReminderFinished: quiet, growthPrompt: quiet, growthPrompts: {}, foundUs: {}, growthHandOver: quiet, courseDraftReady: quiet, growthArrive: quiet, growthAgentDoor: quiet, promptThrottle: quiet, growthTopUp: quiet, growthPay: quiet, forgetGrowthOf: quiet, growth: {}, funnel: {} })
await import('../web/app/server/main.js').catch(() => {})
await import('../web/app/server/methods/canvas-conversation.js')
await import('../web/app/server/methods/native-conversation.js')

const { db, Meteor } = meteor
globalThis.Meteor = Meteor
// (the agent's programs run in a child of their own, which would keep this file from ending)
test.after(async () => { (await import('../web/app/server/actions/mount.js')).exec.pool.close(); delete globalThis.Meteor })

// (words of its own for each test: what waits for a page is known by them for two minutes)
let FLOW = '', round = 0
// (each request has a name of its own, its page's: the same one again is the same request, sent anew after a lost connection)
let names = 0
const named = () => `ask${String(names += 1).padStart(14, '0')}`
const tab = (userId = 'ana', id = `c${Math.random()}`) => {
  const leaves = []
  const connection = { id, clientAddress: '127.0.0.1', httpHeaders: {}, onClose: (fn) => leaves.push(fn) }
  return { connection, close: () => leaves.splice(0).forEach((fn) => fn()), call: (name, ...args) => meteor.call(name, { userId, connection }, ...args) }
}
const slate = () => db.slates.findOne({ _id: 'd1' })
const note = (id = 'theirs') => ({ options: { id, text: 'A thought', xPos: 5000, yPos: 5000, width: 200, height: 80 }, relationships: { associations: [] } })
const texts = async () => (await slate()).nodes.map(({ options }) => options.text)
const set = (values) => db.slates.updateOne({ _id: 'd1' }, { $set: values })
const until = async (read, ok = Boolean) => { for (let i = 0; i < 1200; i += 1) { const now = await read(); if (ok(now)) return now; await new Promise((r) => { setTimeout(r, 10) }) } throw new Error('it never came') }
/** A design's run once it has ended, in its own state. Its pictures are drawn one after another, each in a process of its own, so a machine at work on more takes its time: 60 s. */
const designEnd = async (at, id) => {
  const last = Date.now() + 60_000
  for (;;) {
    const now = await at.call('canvasConversation.designProgress', 'share1', id, 0)
    if (now.state !== 'running') return now
    if (Date.now() > last) throw new Error('the design is still being made after 60 s')
    await new Promise((r) => { setTimeout(r, 10) })
  }
}
const ask = (at, message = FLOW, view = { lands: named() }) => at.call('canvasConversation.preview', 'share1', message, [], null, view)
const askBoard = (at, message = 'Add a retro', view = { lands: named() }) => at.call('nativeCanvas.preview', 'share1', message, [], null, view)
const leave = (at) => at.call('canvasConversation.leave', 'share1')
const CALL = `const slate = await slatebox.slates.get({ shareId: 'share1' })
return await slatebox.slates.applyOperations({ shareId: 'share1', expectedRevision: slate.revision, plan: { message: 'Notes', operations: [{ kind: 'add_nodes', count: 1, shape: 'rectangle', x: 100, y: 100, text: 'Call the venue' }] } })`
// a moment in which anything that comes by itself would have come
const quietly = () => new Promise((r) => { setTimeout(r, 400) })
const made = () => steps.filter(([, step]) => step === 'made')

beforeEach(async () => {
  round += 1
  FLOW = `Ask -> Build -> Ship ${round}`
  meteor.resetDb()
  asked.length = 0
  steps.length = 0
  agent = []
  before = null
  Meteor.settings.design = undefined
  Meteor.settings.public.design = undefined
  meteor.methods.set('workshops.account', async () => ({ canGenerate: true }))
  await db.users.insertMany(['ana', 'ben'].map((id) => ({ _id: id, isAnonymous: false, profile: { firstName: id }, emails: [{ address: `${id}@example.com`, verified: true }] })))
  await db.slates.insertOne({ _id: 'd1', shareId: 'share1', userId: 'ana', orgId: null, revision: 0, nodes: [], options: { name: 'Untitled slate', isPrivate: true } })
})

test('a drawing on an empty slate of theirs is saved at once: one save, by the agent for them, and one more ask changes nothing', async () => {
  const at = tab()
  const shown = await ask(at)
  assert.equal(shown.lands, true)
  assert.deepEqual((await slate()).nodes, [], 'its page puts it there, a moment later')
  const { landed, waits } = await at.call('canvasConversation.land', 'share1', shown.id)
  assert.equal(waits, undefined)
  assert.equal(landed.revisions.length, 1)
  assert.deepEqual(await texts(), ['Ask', 'Build', `Ship ${round}`])
  const events = await db.slateEvents.find({ slateId: 'd1' }).toArray()
  assert.deepEqual(events.map(({ actor }) => [actor.kind, actor.userId]), [['agent', 'ana']])
  assert.deepEqual(steps, [['ana', 'made', 'drawing']], 'it is made, and nothing they changed themselves')
  assert.deepEqual(await at.call('canvasConversation.land', 'share1', shown.id), { landed }, 'its answer was lost: the same again')
  assert.equal((await db.slateEvents.find({ slateId: 'd1' }).toArray()).length, 1)
})

test('said to be there and the slate holds nothing: the same drawing is saved once more, asked of nobody; never over anything, never twice', async () => {
  const at = tab(), shown = await ask(at)
  const { landed } = await at.call('canvasConversation.land', 'share1', shown.id)
  const { revision } = await slate(), saves = () => db.slateEvents.find({ slateId: 'd1' }).toArray()
  // (it stands: nothing more is saved, however often it is asked)
  assert.deepEqual(await at.call('canvasConversation.land', 'share1', shown.id, null, true), { landed })
  assert.equal((await saves()).length, 1)
  await set({ nodes: [] })
  assert.deepEqual(await at.call('canvasConversation.land', 'share1', shown.id), { landed }, 'asked as ever: the answer as ever')
  assert.deepEqual(await texts(), [])
  const { landed: twice } = await at.call('canvasConversation.land', 'share1', shown.id, null, true)
  assert.ok(twice.revisions.length === 1 && twice.revisions[0] > revision, 'an edit of its own, which every open page is sent')
  assert.equal(twice.nativeConversationRevision, (await slate()).nativeConversationRevision)
  assert.deepEqual(await texts(), ['Ask', 'Build', `Ship ${round}`])
  assert.deepEqual([asked.length, (await saves()).length], [0, 2])
  // somebody wrote something, or it is not theirs: nothing is put there
  await set({ nodes: [note()] })
  assert.deepEqual(await at.call('canvasConversation.land', 'share1', shown.id, null, true), { landed: twice })
  await set({ nodes: [] })
  await assert.rejects(tab('ben').call('canvasConversation.land', 'share1', shown.id, null, true))
  assert.deepEqual(await texts(), [])
})

test('what the agent draws lands too, and is asked for and counted once', async () => {
  agent = [`const slate = await slatebox.slates.get({ shareId: 'share1' })
return await slatebox.slates.applyOperations({ shareId: 'share1', expectedRevision: slate.revision, plan: { message: 'Notes', operations: [{ kind: 'add_nodes', count: 1, shape: 'rectangle', x: 100, y: 100, text: 'Call the venue' }] } })`]
  const at = tab(), shown = await ask(at, 'Draw the steps for our summer picnic')
  assert.equal(shown.lands, true)
  assert.ok((await at.call('canvasConversation.land', 'share1', shown.id)).landed)
  assert.deepEqual([await texts(), asked.length], [['Call the venue'], 1])
})

test('a drawing of examples lands too: that they are examples is told, no question', async () => {
  const say = 'These are examples: put your own in their place.', code = `const slate = await slatebox.slates.get({ shareId: 'share1' })
return await slatebox.slates.applyOperations({ shareId: 'share1', expectedRevision: slate.revision, plan: { message: 'Notes', operations: [{ kind: 'add_nodes', count: 1, shape: 'rectangle', x: 100, y: 100, text: 'Example: Call the venue' }] } })`
  agent = [{ code, ownFacts: 'examples', ownFactsSay: say, exampleWord: 'Example' }]
  const at = tab(), shown = await ask(at, 'Draw an example of the steps for a summer picnic')
  assert.deepEqual([shown.lands, shown.warnings.map(({ rule, words }) => [rule, words])], [true, [['own_facts', say]]])
  assert.ok((await at.call('canvasConversation.land', 'share1', shown.id)).landed)
  assert.deepEqual(await texts(), ['Example: Call the venue'])
})

test('a page that does not ask for it gets what it always got', async () => {
  const at = tab(), shown = await ask(at, FLOW, null)
  assert.equal(shown.lands, undefined)
  assert.ok((await at.call('canvasConversation.keep', 'share1', shown.id)).revisions)
  assert.deepEqual(made(), [])
})

// Each of these: a preview that waits, as today, though the page asked for it to land; and .land by hand does not get round it.
const WAITS = {
  'a note is there already': () => set({ nodes: [note()] }),
  'a comment alone is something too': () => set({ nodes: [{ ...note(), options: { ...note().options, isComment: true } }] }),
  "somebody else's slate": async () => { await set({ userId: 'ben', 'options.isPrivate': false, 'options.isPublic': true, collaborators: ['ana'] }); await db.slateAccess.insertOne({ _id: 'x', slateId: 'd1', type: 'private', userId: 'ana', owningUserId: 'ben', slateAccessPermissionId: 'EDIT', accessKey: 'k-ana' }) },
  "a class's slate": () => db.users.updateOne({ _id: 'ana' }, { $set: { classroom: { student: true } } }),
  'a copy handed out in a class': () => set({ classCopy: true }),
  'an agent’s suggestions wait there': () => db.agentSuggestions.insertOne({ _id: 'a1', slateId: 'd1', items: [{ id: 'i1', state: 'pending' }] }),
  'a slate being reviewed for the library': () => set({ library: { mode: 'review' } }),
  'a board stands there': () => set({ creative: { revision: 0, model: { version: 1, kind: 'workshop', workshop: { title: 'Retro', lanes: [{ id: 'l', label: 'Went well' }], cards: [] } } }, nativeCanvasDrawing: true }),
}
for (const [why, how] of Object.entries(WAITS)) {
  test(`it waits as today: ${why}`, async () => {
    await how()
    const at = tab(), was = await slate()
    const shown = await ask(at).catch((error) => error)
    assert.notEqual(shown.lands, true)
    if (shown instanceof Error) { assert.match(String(shown.error), /unavailable|invalid-turn|draft-unavailable/); return }
    const answer = await at.call('canvasConversation.land', 'share1', shown.id)
    assert.equal(answer.landed, undefined)
    assert.ok(answer.waits.canvas)
    assert.deepEqual((await slate()).nodes, was.nodes)
    assert.deepEqual(made(), [])
  })
}

test('a published course and a slate they may only read take nothing', async () => {
  await db.slates.deleteOne({ _id: 'd1' })
  const learn = { compiled: true, itemId: 'it', version: 1, key: 'k' }
  await db.slates.insertOne({ _id: courseSlateId('it', 1, 'k'), shareId: 'share1', userId: 'ana', revision: 0, nodes: [], options: { name: 'Course', learn, isPrivate: true } })
  assert.notEqual((await ask(tab()).catch(() => ({}))).lands, true)
  await db.slates.deleteOne({ shareId: 'share1' })
  await db.slates.insertOne({ _id: 'd1', shareId: 'share1', userId: 'ben', revision: 0, nodes: [], options: { name: 'Ben’s', isPrivate: false, isPublic: true } })
  await assert.rejects(ask(tab()), { error: 'unavailable' })
})

test('only what the start page put there for this very request counts as empty', async () => {
  const board = { revision: 0, model: { version: 1, kind: 'workshop', workshop: { version: 1, title: 'Plan', lanes: [{ id: 'l', label: 'Now' }, { id: 'm', label: 'Next' }], cards: [] } } }
  // (a plan's brief as its own writer hands it over: the agent's to draw, arrows and all)
  const brief = drawBriefOf({ boards: [{ kind: 'slate', brief: `Ask → Build → Ship ${round}` }] })
  agent = [1, 2].map(() => CALL.replace('x: 100, y: 100', 'x: 5000, y: 5000')) // (beside the board)
  const begun = { nativeCanvasDrawing: true, creative: board, 'options.workshopOrigin': { x: 0, y: 0 }, 'options.startTalk': { state: 'built', drawBrief: brief, added: ['main'] } }
  await set(begun)
  const at = tab()
  assert.equal((await ask(at, brief)).lands, true)
  assert.equal(asked.length, 1, 'drawn by the agent, never read as typed steps')
  assert.notEqual((await ask(at, 'Eat -> Sleep')).lands, true, 'another request')
  await set({ 'creative.revision': 1 })
  assert.notEqual((await ask(at, brief)).lands, true, 'they changed the board')
})

test('a note added while it is made: it waits, clear of the note, and Keep and Discard are as today', async () => {
  const at = tab(), shown = await ask(at)
  await set({ nodes: [note()], revision: 1 })
  const { landed, waits } = await at.call('canvasConversation.land', 'share1', shown.id)
  assert.equal(landed, undefined)
  assert.deepEqual([waits.id, waits.lands, waits.canvas.nodes.length], [shown.id, undefined, 3])
  assert.ok(waits.seal)
  assert.deepEqual(await texts(), ['A thought'])
  assert.ok((await at.call('canvasConversation.keep', 'share1', shown.id)).revisions)
  assert.deepEqual((await texts()).sort(), ['A thought', 'Ask', 'Build', `Ship ${round}`])
  assert.deepEqual(made(), [], 'they kept it')
})

test('a note added while the agent still answers: what was made and paid for is shown, not lost', async () => {
  agent = [`const slate = await slatebox.slates.get({ shareId: 'share1' })
return await slatebox.slates.applyOperations({ shareId: 'share1', expectedRevision: slate.revision, plan: { message: 'Notes', operations: [{ kind: 'add_nodes', count: 1, shape: 'rectangle', x: 5000, y: 5000, text: 'Call the venue' }] } })`]
  before = async () => { before = null; await set({ nodes: [note()], revision: 1 }) }
  const at = tab(), shown = await ask(at, 'Draw the steps for our summer picnic')
  const { waits } = await at.call('canvasConversation.land', 'share1', shown.id)
  assert.equal(waits.canvas.nodes.length, 1)
  const [{ options: o }] = waits.canvas.nodes
  assert.ok(o.xPos >= 5200 || o.yPos >= 5080 || o.xPos + o.width <= 5000 || o.yPos + o.height <= 5000, 'never on their note')
  assert.deepEqual(await texts(), ['A thought'])
})

test('a note that arrives between the last look and the save itself: the save asks once more, and nothing is covered', async () => {
  const at = tab(), shown = await ask(at)
  const raw = db.agentSuggestions, look = raw.findOne
  raw.findOne = async (...args) => { const answer = await look.apply(raw, args); await set({ nodes: [note()], revision: 1 }); return answer }
  try {
    const { landed, waits } = await at.call('canvasConversation.land', 'share1', shown.id)
    assert.equal(landed, undefined)
    assert.equal(waits.canvas.nodes.length, 3)
  } finally { raw.findOne = look }
  assert.deepEqual(await texts(), ['A thought'])
})

test('the tab was closed: it is on the slate when they come back, once', async () => {
  const at = tab(), shown = await ask(at)
  at.close()
  await until(slate, ({ nodes }) => nodes.length === 3)
  await until(async () => made().length)
  // (a new page of theirs, that asks after it)
  const { landed } = await tab().call('canvasConversation.land', 'share1', shown.id)
  assert.equal(landed.revisions.length, 1)
  assert.equal((await slate()).nodes.length, 3)
  // and closed while the page has it already: nothing twice
  at.close()
  assert.equal((await db.slateEvents.find({ slateId: 'd1' }).toArray()).length, 1)
})

test('closed while the agent still answers: made all the same, and there', async () => {
  agent = [`const slate = await slatebox.slates.get({ shareId: 'share1' })
return await slatebox.slates.applyOperations({ shareId: 'share1', expectedRevision: slate.revision, plan: { message: 'Notes', operations: [{ kind: 'add_nodes', count: 1, shape: 'rectangle', x: 100, y: 100, text: 'Call the venue' }] } })`]
  const at = tab()
  let gone = false
  // Meteor: a callback given to a connection that is gone already runs at once
  at.connection.onClose = (fn) => { if (gone) setTimeout(fn, 0) }
  before = () => { gone = true }
  await ask(at, 'Draw the steps for our summer picnic')
  await until(slate, ({ nodes }) => nodes.length === 1)
})

test('a page whose connection was lost sends the same request again: it is given what was made, and nobody asks the agent twice', async () => {
  agent = [CALL, CALL]
  const words = 'Draw the steps for our summer picnic', view = { lands: named() }, one = tab(), two = tab()
  const [first, second] = await Promise.all([ask(one, words, view), new Promise((r) => { setTimeout(r, 0) }).then(() => ask(two, words, view))])
  assert.equal(first.id, second.id)
  assert.equal(asked.length, 1)
  one.close()
  const { landed } = await two.call('canvasConversation.land', 'share1', second.id)
  assert.equal(landed.revisions.length, 1)
  assert.deepEqual([await texts(), made().length], [['Call the venue'], 1])
  // taken off again and asked for once more in the same words: a request of its own
  await set({ nodes: [] })
  assert.notEqual((await ask(tab(), words)).id, first.id)
})

test('a connection that comes back after the drawing landed: the same drawing, and the agent is not asked again', async () => {
  agent = [CALL, CALL]
  const words = 'Draw the steps for our summer picnic', view = { lands: named() }, gone = tab()
  const first = await ask(gone, words, view)
  gone.close()
  await until(async () => made().length)
  const back = tab(), again = await ask(back, words, view)
  assert.deepEqual([again.id, again.lands, again.canvas.nodes.length], [first.id, true, 1])
  assert.equal((await back.call('canvasConversation.land', 'share1', again.id)).landed.revisions.length, 1)
  assert.deepEqual([asked.length, await texts(), made().length], [1, ['Call the venue'], 1])
})

test('the same on a server that never made it (another one did, or it was a while ago): the slate itself says so', async () => {
  const { landedBefore } = await import('../web/app/server/exec/landing.mjs')
  const view = { lands: named() }, at = tab(), shown = await ask(at, FLOW, view)
  await at.call('canvasConversation.land', 'share1', shown.id)
  const stored = await slate()
  assert.equal(stored.lastNativeCanvasProposal.ask, view.lands)
  const told = landedBefore(stored, 'ana', view.lands)
  assert.deepEqual([told.id, told.lands, told.mode], [shown.id, true, 'draw'])
  assert.equal(landedBefore(stored, 'ben', view.lands), null)
  assert.equal(landedBefore(stored, 'ana', named()), null)
  assert.equal(landedBefore({ lastNativeCanvasProposal: { id: 'x', uid: 'ana' } }, 'ana', undefined), null)
  // (as it stands in a slate this server knows nothing of)
  const other = named()
  await set({ 'lastNativeCanvasProposal.ask': other })
  const answer = await ask(tab(), FLOW, { lands: other })
  assert.deepEqual([answer.id, answer.lands], [shown.id, true])
  assert.equal((await slate()).nodes.length, 3)
})

// What somebody stopped, threw away or left behind for another request is never put there by a tab that closes.
for (const [what, send, board] of [['a drawing', ask, false], ['a board', askBoard, true]]) {
  const stands = async () => { const { nodes, creative } = await slate(); return board ? Boolean(creative) : nodes.length > 0 }
  const land = (at, id) => at.call(board ? 'nativeCanvas.land' : 'canvasConversation.land', 'share1', id)
  test(`${what} somebody stopped or threw away does not come when the tab closes`, async () => {
    const at = tab()
    await send(at)
    assert.equal(await leave(at), true)
    at.close()
    await quietly()
    assert.equal(await stands(), false)
    assert.deepEqual(made(), [])
  })

  test(`${what} stopped, another asked for, landed and undone: closing the tab brings neither`, async () => {
    const at = tab(), first = await send(at)
    await leave(at)
    const second = await send(at, board ? 'Add a launch plan' : 'Eat -> Sleep')
    assert.equal(second.lands, true)
    assert.ok((await land(at, second.id)).landed)
    if (board) await at.call('nativeCanvas.takeBack', 'share1', second.id)
    else await set({ nodes: [] })
    at.close()
    await quietly()
    assert.equal(await stands(), false, `not ${first.id} either`)
  })

  test(`${what} nobody stopped, but asked for in other words since: only the newest comes when the tab closes`, async () => {
    const at = tab()
    await send(at)
    const last = await send(at, board ? 'Add a launch plan' : 'Eat -> Sleep')
    at.close()
    await until(stands)
    await quietly()
    const now = await slate()
    assert.equal(now.lastNativeCanvasProposal.id, last.id)
    if (!board) assert.deepEqual(await texts(), ['Eat', 'Sleep'])
    assert.equal(made().length, 1)
  })

  test(`${what} stopped in the moment it is being saved: the save looks once more, and it waits`, async () => {
    const at = tab(), shown = await send(at)
    const raw = db.agentSuggestions, look = raw.findOne
    raw.findOne = async (...args) => { const answer = await look.apply(raw, args); await leave(at); return answer }
    try {
      const { landed, waits } = await land(at, shown.id)
      assert.equal(landed, undefined)
      assert.equal(waits.id, shown.id)
      assert.equal(waits.lands, undefined)
    } finally { raw.findOne = look }
    assert.equal(await stands(), false)
    at.close()
    await quietly()
    assert.equal(await stands(), false)
    assert.ok(await at.call(board ? 'nativeCanvas.keep' : 'canvasConversation.keep', 'share1', shown.id), 'theirs to keep all the same')
    assert.equal(await stands(), true)
  })
}

test('stopped while the agent still answers: what comes is not marked to land, and a request sent again does not ask the agent anew', async () => {
  agent = [CALL, CALL]
  const at = tab(), view = { lands: named() }, words = 'Draw the steps for our summer picnic'
  before = () => leave(at)
  const shown = await ask(at, words, view)
  assert.equal(shown.lands, undefined)
  at.close()
  await quietly()
  assert.deepEqual([(await slate()).nodes, made(), asked.length], [[], [], 1])
})

test('stopped, and its request sent again by a page that came back: it does not come by itself either', async () => {
  const one = tab(), view = { lands: named() }, first = await ask(one, FLOW, view)
  await leave(one)
  const two = tab(), again = await ask(two, FLOW, view)
  assert.deepEqual([again.id, again.lands], [first.id, undefined])
  one.close(); two.close()
  await quietly()
  assert.deepEqual((await slate()).nodes, [])
})

test('Stop is heard while the agent answers, and only by what is theirs on this slate', async () => {
  const at = tab()
  let unblocked = 0
  const stubs = meteor.methods.get('canvasConversation.preview'), context = { userId: 'ana', connection: at.connection, unblock: () => { unblocked += 1 } }
  const waits = stubs.call(context, 'share1', FLOW, [], null, { lands: named() })
  assert.ok(unblocked >= 1, 'before anything is awaited: a tab that closes drops the calls that still stand in line')
  const shown = await waits
  await tab('ben').call('canvasConversation.leave', 'share1')
  await at.call('canvasConversation.leave', 'another')
  await assert.rejects(tab(null).call('canvasConversation.leave', 'share1'), { error: 'unavailable' })
  at.close()
  await until(slate, ({ nodes }) => nodes.length === 3)
  assert.equal((await slate()).lastNativeCanvasProposal.id, shown.id)
})

test('what lands by itself leaves the way free from the first moment, a drawing and a board, also where a Stop is looked for first', async () => {
  const freed = (method, view) => {
    const at = tab()
    let unblocked = 0
    const got = meteor.methods.get(method).call({ userId: 'ana', connection: at.connection, unblock: () => { unblocked += 1 } }, 'share1', FLOW, [], null, view)
    return { at, now: unblocked, got: Promise.resolve(got).catch(() => {}) }
  }
  for (const method of ['canvasConversation.preview', 'nativeCanvas.preview']) {
    for (const [view, now] of [[{ lands: named() }, 1], [{ ask: named() }, 0], [null, 0]]) {
      const one = freed(method, view)
      assert.equal(one.now, now, `${method} ${JSON.stringify(view)}`)
      await one.got // eslint-disable-line no-await-in-loop -- one after the other, as a page asks
      one.at.close()
    }
  }
  // (as with the meter on: whether it was stopped is looked at before the work begins)
  const order = [], holder = createHeld({ secret: () => 's', stoppable: async (_ask, fn) => { order.push('looks'); await null; return fn() } })
  await holder.sealing('k', async () => { order.push('works'); return {} }, { atOnce: landsByName }).call({ userId: 'ana', connection: {}, unblock: () => order.push('free') }, 'share1', FLOW, [], null, { lands: named() })
  assert.deepEqual(order, ['free', 'looks', 'works'])
})

test('somebody else cannot land it, nor what is not theirs to land', async () => {
  const at = tab(), shown = await ask(at)
  await assert.rejects(tab('ben').call('canvasConversation.land', 'share1', shown.id), { error: 'unavailable' })
  await assert.rejects(at.call('canvasConversation.land', 'share1', 'x'.repeat(17)), { error: 'gone' })
  for (const lands of ['yes', true, 1]) await assert.rejects(ask(at, FLOW, { lands }), { error: 'invalid-turn' })
  assert.deepEqual((await slate()).nodes, [])
})

test('a design made in steps lands when its page has it, and waits when something is there', async () => {
  // (the steps: a finished page is the next test's)
  Meteor.settings.design = { on: true, templates: false, steps: { on: 'everyone' } }
  Meteor.settings.public.design = { on: true }
  await set({ 'options.startTalk': { drawBrief: REQUESTS.bakery, design: ['post'] } })
  const at = tab(), run = await ask(at, REQUESTS.bakery)
  assert.equal(run.run, true)
  const end = await designEnd(at, run.id)
  const { landed } = await at.call('canvasConversation.land', 'share1', run.id, end.n)
  assert.equal(landed.revisions.length, 1)
  assert.equal(landed.pageName, 'Free croissants')
  assert.equal((await slate()).options.name, landed.pageName)
  assert.deepEqual((await slate()).nodes.filter(({ options }) => options.page).length, 1)
  assert.deepEqual(made(), [['ana', 'made', 'design']])
  await set({ nodes: [] })
  const next = await ask(at, REQUESTS.bakery), last = await designEnd(at, next.id)
  await set({ nodes: [note()] })
  assert.deepEqual(await at.call('canvasConversation.land', 'share1', next.id, last.n), { waits: {} })
  assert.deepEqual(await texts(), ['A thought'])
})

test('a title typed while a design was being made survives the save and a second delivery', async () => {
  Meteor.settings.design = { on: true, templates: false, steps: { on: 'everyone' } }
  Meteor.settings.public.design = { on: true }
  await set({ 'options.startTalk': { drawBrief: REQUESTS.bakery, design: ['post'] } })
  const at = tab(), run = await ask(at, REQUESTS.bakery)
  const end = await designEnd(at, run.id)
  await set({ 'options.name': 'Approved for Saturday' })
  const save = () => at.call('canvasConversation.land', 'share1', run.id, end.n)
  const { landed } = await save()
  assert.equal(landed.revisions.length, 1)
  assert.equal(landed.pageName, undefined)
  assert.deepEqual((await save()).landed, landed)
  const board = await slate()
  assert.equal(board.options.name, 'Approved for Saturday')
  assert.equal(board.nodes.filter(({ options }) => options.page).length, 1)
})

test('a board lands, names the slate, and Undo gives the empty slate back in one step', async () => {
  const at = tab(), shown = await askBoard(at)
  assert.equal(shown.lands, true)
  const { landed } = await at.call('nativeCanvas.land', 'share1', shown.id)
  assert.deepEqual([landed.kept, landed.boardId], [true, 'main'])
  const now = await slate()
  assert.equal(now.creative.model.kind, 'workshop')
  assert.notEqual(now.options.name, 'Untitled slate')
  const [event] = await db.slateEvents.find({ slateId: 'd1' }).toArray()
  assert.deepEqual([event.actor.kind, event.actor.userId], ['agent', 'ana'])
  assert.deepEqual(steps, [['ana', 'made', 'board']])
  const back = await at.call('nativeCanvas.takeBack', 'share1', shown.id)
  assert.deepEqual([back.boardId, back.name], ['main', 'Untitled slate'])
  const after = await slate()
  assert.deepEqual([after.creative, after.options.name, after.nodes], [null, 'Untitled slate', []])
  assert.equal((await askBoard(at)).lands, true, 'empty again: the next one lands too')
})

test('a finished page lands with what it was made of, so that it can be laid out again', async () => {
  offerDesignFonts()
  Meteor.settings.design = { on: true, templates: true }
  Meteor.settings.public.design = { on: true }
  const at = tab(), run = await ask(at, 'make a business card from this resume:\nMaya Delgado\n555-0117 | maya@example.com\n\nEXPERIENCE\nStore Manager, Green Leaf Market, 2021 to present')
  assert.equal(run.run, true)
  const end = await until(() => at.call('canvasConversation.designProgress', 'share1', run.id, 0), ({ state }) => state !== 'running')
  assert.equal(end.state, 'made', JSON.stringify(end).slice(0, 300))
  // (and a title typed meanwhile stays, also when it is delivered twice)
  await set({ 'options.name': 'Approved for Saturday' })
  const { landed } = await at.call('canvasConversation.land', 'share1', run.id, end.n)
  assert.equal(landed.pageName, undefined)
  assert.deepEqual((await at.call('canvasConversation.land', 'share1', run.id, end.n)).landed, landed)
  assert.equal((await slate()).options.name, 'Approved for Saturday')
  const page = (await slate()).nodes.find(({ options }) => options.page)
  assert.match(JSON.stringify((await slate()).nodes), /Maya Delgado/)
  const record = await db.designPages.findOne({ boardId: 'd1', pageId: page.options.id })
  assert.ok(record, 'its record is there')
})

test('a board about a tool of theirs is filled as it is kept, which no Undo of a landing could take off: it waits for Keep', async () => {
  await set({ library: { mode: 'build' } })
  const at = tab(), shown = await askBoard(at, 'Make a board of my open PRs')
  assert.equal(shown.warnings?.[0]?.rule, 'own_facts')
  assert.equal(shown.lands, undefined)
  assert.equal((await slate()).creative ?? null, null)
  const kept = await at.call('nativeCanvas.keep', 'share1', shown.id)
  assert.deepEqual([kept.kept, Boolean(kept.said), (await slate()).options.boardSource.main.from], [true, true, 'tool'])
})

test('a board of examples that is taken back leaves no word that its cards are examples', async () => {
  const at = tab(), shown = await askBoard(at)
  await at.call('nativeCanvas.land', 'share1', shown.id)
  await set({ 'options.boardSource': { main: { from: 'examples', cards: [] } } })
  await at.call('nativeCanvas.takeBack', 'share1', shown.id)
  assert.deepEqual((await slate()).options.boardSource, { main: null })
})

test('a board somebody changed is not taken back, nor one they kept themselves', async () => {
  const at = tab(), shown = await askBoard(at)
  await at.call('nativeCanvas.land', 'share1', shown.id)
  await set({ 'creative.revision': 1 })
  await assert.rejects(at.call('nativeCanvas.takeBack', 'share1', shown.id), { error: 'changed-since' })
  assert.ok((await slate()).creative)
  await db.slates.updateOne({ _id: 'd1' }, { $set: { creative: null, lastNativeCanvasProposal: null, nativeCanvasDrawing: false } })
  const kept = await askBoard(at, 'Add a retro', null)
  await at.call('nativeCanvas.keep', 'share1', kept.id)
  await assert.rejects(at.call('nativeCanvas.takeBack', 'share1', kept.id), { error: 'stale' })
})

test('a board landed, a drawing was kept after it, and both are undone: the board goes too, and the slate has its name back', async () => {
  const at = tab(), shown = await askBoard(at)
  await at.call('nativeCanvas.land', 'share1', shown.id)
  const named = (await slate()).options.name
  for (const words of ['Eat -> Sleep', 'Wash -> Dry']) {
    const drawing = await ask(at, words, null)
    assert.notEqual(drawing.lands, true, 'beside a board it waits')
    assert.ok(await at.call('canvasConversation.keep', 'share1', drawing.id))
  }
  const both = await slate()
  assert.deepEqual([both.options.name, both.creative.model.kind, both.nodes.length], [named, 'workshop', 4])
  await set({ nodes: [] }) // (the page's own Undo of the drawings, saved)
  const back = await at.call('nativeCanvas.takeBack', 'share1', shown.id)
  assert.deepEqual([back.boardId, back.name], ['main', 'Untitled slate'])
  const after = await slate()
  assert.deepEqual([after.creative, after.options.name], [null, 'Untitled slate'])
  assert.equal(after.lastNativeCanvasProposal.board, undefined, 'what was kept last is still known, the board is not')
  await assert.rejects(at.call('nativeCanvas.takeBack', 'share1', shown.id), ({ error, reason }) => error === 'gone' && reason === 'This board is off the slate already.')
})

test('another board beside the landed one: Undo leaves both, and names no menu that is not there', async () => {
  const at = tab(), shown = await askBoard(at)
  await at.call('nativeCanvas.land', 'share1', shown.id)
  const second = await askBoard(at, 'Add a launch plan', null)
  assert.equal((await at.call('nativeCanvas.keep', 'share1', second.id)).boardId, 'b2')
  const refused = ({ error, reason }) => error === 'stale' && reason === 'Undo cannot take this board off any more.'
  await assert.rejects(at.call('nativeCanvas.takeBack', 'share1', shown.id), refused)
  // the same when the second came another way (an agent's), which leaves the mark as it was
  await set({ 'lastNativeCanvasProposal': { id: shown.id, uid: 'ana', boardId: 'main', landed: {} } })
  await assert.rejects(at.call('nativeCanvas.takeBack', 'share1', shown.id), refused)
  const now = await slate()
  assert.deepEqual([now.creative?.model.kind, now.boards?.b2?.model.kind], ['workshop', 'workshop'])
})

test('Undo of a landed board says what is true: changed since, or off the slate already', async () => {
  const at = tab(), shown = await askBoard(at)
  await at.call('nativeCanvas.land', 'share1', shown.id)
  const drawing = await ask(at, 'Eat -> Sleep', null)
  await at.call('canvasConversation.keep', 'share1', drawing.id)
  await set({ 'creative.revision': 1 })
  await assert.rejects(at.call('nativeCanvas.takeBack', 'share1', shown.id), ({ error, reason }) => error === 'changed-since' && reason === 'Somebody changed this board, so it stays.')
  await set({ creative: null })
  await assert.rejects(at.call('nativeCanvas.takeBack', 'share1', shown.id), ({ error, reason }) => error === 'gone' && /off the slate already/.test(reason))
  assert.equal((await slate()).nodes.length, 2, 'the drawing stands')
})

test('a note added meanwhile: the board waits, clear of the note; its tab closed: it is there', async () => {
  const at = tab(), shown = await askBoard(at)
  await set({ nodes: [note()], revision: 1 })
  const { waits } = await at.call('nativeCanvas.land', 'share1', shown.id)
  assert.equal(waits.id, shown.id)
  assert.equal(waits.lands, undefined)
  assert.ok(waits.canvas)
  assert.ok(!(await slate()).creative)
  assert.equal((await at.call('nativeCanvas.keep', 'share1', shown.id)).kept, true)
  await db.slates.updateOne({ _id: 'd1' }, { $set: { nodes: [], creative: null, lastNativeCanvasProposal: null, nativeCanvasDrawing: false } })
  const away = tab()
  await askBoard(away)
  away.close()
  await until(slate, ({ creative }) => creative?.model?.kind === 'workshop')
})

test('made has a name of its own in the funnel, beside the first change', () => {
  assert.ok(SIDE_STEPS.includes('made'))
  assert.match(START_STEP_LABELS.made, /empty slate/)
})

// The page's own step of its undo history (api/common/landed.mjs), on the real methods.
const stepOf = (at, one, there = []) => boardStep(one, { call: (method, ...args) => at().call(method, 'share1', ...args), off: () => there.push('off'), on: (landed) => there.push(landed.boardId) })

test('a board that landed: Undo, Redo, Undo and Redo again, and as often from a connection that came back', async () => {
  let at = tab()
  const shown = await askBoard(at), { landed } = await at.call('nativeCanvas.land', 'share1', shown.id)
  const first = (await slate()).creative.model, there = []
  const { undo, redo } = stepOf(() => at, { id: shown.id, seal: landed.seal }, there)
  for (let i = 0; i < 2; i += 1) {
    assert.deepEqual(await undo(), { ok: true })
    assert.equal((await slate()).creative, null)
    assert.deepEqual(await redo(), { ok: true })
    assert.deepEqual((await slate()).creative.model, first, 'the very same board')
  }
  // its connection is lost with the board off, and another one goes on
  assert.deepEqual(await undo(), { ok: true })
  at.close()
  at = tab()
  assert.deepEqual(await redo(), { ok: true })
  assert.deepEqual((await slate()).creative.model, first)
  assert.deepEqual(await undo(), { ok: true })
  assert.deepEqual(there, ['off', 'main', 'off', 'main', 'off', 'main', 'off'])
  assert.deepEqual(made(), [['ana', 'made', 'board']], 'made once')
  at.close()
  await quietly()
  assert.equal((await slate()).creative, null, 'taken off is taken off')
})

test('a board whose landing was answered to a connection that is gone can be put back too', async () => {
  const gone = tab(), view = { lands: named() }, shown = await askBoard(gone, 'Add a retro', view)
  gone.close()
  await until(slate, ({ creative }) => creative?.model?.kind === 'workshop')
  const back = tab(), again = await askBoard(back, 'Add a retro', view)
  assert.deepEqual([again.id, again.lands], [shown.id, true])
  const { landed } = await back.call('nativeCanvas.land', 'share1', again.id)
  assert.equal(landed.kept, true)
  const { undo, redo } = stepOf(() => back, { id: shown.id, seal: landed.seal })
  assert.deepEqual([await undo(), await redo()], [{ ok: true }, { ok: true }])
  assert.equal((await slate()).creative.model.kind, 'workshop')
})

test('Make it again that comes to nothing: the board before is there again', async () => {
  const at = tab(), shown = await askBoard(at), { landed } = await at.call('nativeCanvas.land', 'share1', shown.id)
  const { undo, redo } = stepOf(() => at, { id: shown.id, seal: landed.seal })
  await undo()
  meteor.methods.set('workshops.draft', async () => { throw new Meteor.Error('unavailable', 'No.') })
  await assert.rejects(askBoard(at, 'A board to follow our hiring, from the first call to the offer'))
  await leave(at)
  assert.deepEqual(await redo(), { ok: true })
  assert.equal((await slate()).creative.model.kind, 'workshop')
})

test('a board is put back only where nothing stands by now, and only by its person', async () => {
  const at = tab(), shown = await askBoard(at), { landed } = await at.call('nativeCanvas.land', 'share1', shown.id)
  const { undo, redo } = stepOf(() => at, { id: shown.id, seal: landed.seal })
  await undo()
  await set({ userId: 'ben', 'options.isPrivate': false, 'options.isPublic': true })
  await assert.rejects(tab('ben').call('nativeCanvas.land', 'share1', shown.id, landed.seal), { error: 'gone' }, 'sealed for its person alone')
  await set({ userId: 'ana', nodes: [note()], revision: 9 })
  const answer = await redo()
  assert.equal(answer.ok, false)
  assert.match(answer.message, /Something else is on this slate now/)
  assert.ok(!(await slate()).creative)
})

test('a board beside those of the start page waits for Keep: it has no Undo of its own there', async () => {
  const board = { revision: 0, model: { version: 1, kind: 'workshop', workshop: { title: 'Plan', lanes: [{ id: 'l', label: 'Now' }], cards: [] } } }
  await set({ nativeCanvasDrawing: true, creative: board, 'options.workshopOrigin': { x: 0, y: 0 }, 'options.startTalk': { state: 'built', drawBrief: 'Add a retro', added: ['main'] } })
  assert.notEqual((await askBoard(tab())).lands, true)
})

test('several to choose from, a drawing on another slate, a question beside it, or nothing at all never land by themselves', async () => {
  const { landsAlone, emptyForThem } = await import('../web/app/server/exec/landing.mjs')
  const write = (shareId = 'share1', method = 'slates.applyOperations') => [{ method, input: { shareId } }]
  const drawing = (more = {}) => ({ canvas: { nodes: [note()] }, labels: ['A thought'], warnings: [], ...more })
  assert.equal(landsAlone(drawing(), write(), 'share1'), true)
  assert.equal(landsAlone(drawing({ drawing: { candidates: [1] } }), write(), 'share1'), true)
  assert.equal(landsAlone(drawing({ drawing: { candidates: [1, 2] } }), write(), 'share1'), false, 'the choosing stays')
  assert.equal(landsAlone(drawing(), write('another'), 'share1'), false)
  assert.equal(landsAlone(drawing(), [...write(), ...write('another')], 'share1'), false)
  assert.equal(landsAlone(drawing(), write('share1', 'slates.invite'), 'share1'), false)
  assert.equal(landsAlone(drawing({ warnings: [{ rule: 'covers_note' }] }), write(), 'share1'), false)
  assert.equal(landsAlone(drawing(), [], 'share1'), false)
  const empty = { userId: 'ben', nodes: [] }
  assert.deepEqual([emptyForThem(empty, 'ben'), emptyForThem(empty, 'ana'), emptyForThem(empty, null), emptyForThem({ nodes: [] }, undefined)], [true, false, false, false])
})
