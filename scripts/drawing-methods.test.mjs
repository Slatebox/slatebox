// The chat's drawing methods and shapes.draw / shapes.generate as the page calls them: the real method files, with Meteor,
// the model and the meter as stand-ins (the hooks scripts/ai-request-golden.mjs uses). The conversation, the registry, the
// shape service and the words that choose the path are the real ones, so a check left out of a method fails here.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { register } from 'node:module'
import { test } from 'node:test'
import { sanitizeArtwork } from 'slateboxjs/operations'
import * as conversation from '../web/app/server/exec/conversation.mjs'
import { ChatUnavailable, PICTURE_CHOICE } from '../web/app/server/methods/ai/exec-chat.mjs'
import { DRAWINGS_PER_HOUR } from '../web/app/server/shapes/shape-core.mjs'
import { createShapeService } from '../web/app/server/shapes/shape-service.mjs'
import { MAX_DRAWING_CHARS } from '../web/app/imports/api/common/drawings.mjs'
import { keptReply } from '../web/app/imports/api/common/chat-words.mjs'
import { previewArtwork, previewHeading, previewShownLine } from '../web/app/imports/api/common/conversation-preview.mjs'
import { previewAnswer } from '../web/app/imports/api/common/voice-answers.mjs'
import { DRAWINGS_OFF } from '../web/app/imports/api/common/design/parts.mjs'
import { CLASS_SLATE_MAKING_WORDS, refusalCode } from '../web/app/server/classroom/outside-search.mjs'
import * as refusalPay from '../web/app/server/metering/refusal-pay.mjs'
import { heldPreviews } from './fakes/held-previews.mjs'
import { makeExecWorld } from './exec-test-world.mjs'

// Drawings are part of the design studio (design/parts.mjs): on here, as on a server that turned it on.
process.env.SLATEBOX_DESIGN = '1'

const FOX = await readFile(new URL('./fixtures/drawings/fox.svg', import.meta.url), 'utf8')
const appRoot = new URL('../web/app/', import.meta.url)
const { pathname: appPath } = appRoot
register(new URL('./ai-request-golden-hooks.mjs', import.meta.url), { data: { appRoot: appPath, targets: ['server/methods/canvas-conversation.js', 'server/methods/no-agent.js', 'server/shapes/meteor.js'] } })

// What answers anything asked of it with itself: a module the code under test loads and never needs here.
const nothing = new Proxy(function () {}, { get: (_t, key) => (key === 'then' ? undefined : key === Symbol.toPrimitive ? () => '' : nothing), apply: () => nothing, construct: () => nothing })
class MeteorError extends Error { constructor(error, reason, details) { super(reason || error); Object.assign(this, { error, reason, details }) } }

const world = makeExecWorld({ rateLimits: { perToken: 1000, perAccount: 1000, windowSeconds: 60 } })
const said = { canGenerate: true, meter: null, user: null, asked: [], request: null, slates: null, userReads: 0, agent: [], metered: 0, inside: [], nothingMade: 0, requests: [], mayAsk: [], off: null, mayDraw: true, model: { connection: {} } }
const memory = () => { const docs = []; return { docs, insertOne: async (doc) => { docs.push(doc) }, createIndex: async () => {},
  findOne: async (query) => docs.find((doc) => (query.key ? doc.key === query.key : doc.candidates?.some((c) => c.candidateId === query['candidates.candidateId']))) ?? null } }
let id = 0
const newService = () => createShapeService({
  shapes: memory(), generations: memory(), newId: () => `drawn${++id}`, model: 'm', 
  // counted as shapes/meteor.js has it: for the person, and inside the request of theirs that runs, where one does
  run: (fn, who) => { said.requests.push({ feature: 'shape', userId: who.userId, within: said.metered > 0 }); return fn() },
  request: async (options) => { said.asked.push(options); said.inside.push(said.metered); return said.request ? said.request(options) : { message: { content: FOX }, model: 'm' } },
})
const deps = { shapes: newService() }
const methods = {}
const Meteor = {
  methods: (defs) => Object.assign(methods, defs), startup: () => {}, isServer: true, Error: MeteorError, settings: { public: {} }, userId: () => 'owner',
  userAsync: async () => { said.userReads++; return said.user }, users: { updateAsync: async () => 1, findOneAsync: async () => ({ _id: 'owner' }) },
  callAsync: async () => ({ canGenerate: said.canGenerate }),
}
const stores = new Map()
const collection = (name) => { if (!stores.has(name)) stores.set(name, { ...memory(), updateOne: async () => ({ matchedCount: 1 }) }); return stores.get(name) }
const reqs = []
const stubs = {
  'meteor/meteor': { Meteor },
  'meteor/random': { Random: { id: () => `p${String(++id).padStart(16, '0')}` } },
  'meteor/mongo': { Mongo: { Collection: class { constructor(name) { this.name = name } rawCollection() { return collection(this.name) } } } },
  'meteor/check': { check: () => {}, Match: nothing },
  'server/methods/ai/req': { default: async (options) => { reqs.push(options); if (options.feature === 'canvas') return { toolCall: { name: 'exec', arguments: { intent: 'Draw it', code: said.agent.shift() } } }; return { message: { content: FOX }, model: 'm' } } },
  'server/metering/context.mjs': { runAIAction: async (opts, fn) => { said.requests.push({ ...opts, within: said.metered > 0 }); said.metered++; try { return await fn() } finally { said.metered-- } }, paidWhenWhole: (fn) => fn(), secondTry() {}, markNothingMade: () => { said.nothingMade++ }, requestSpent: () => 0, requestSpentUp: () => false, stoppedAtCeiling: () => false },
  'server/metering/meteor': { aiRefusal: async (user, feature) => { said.mayAsk.push([user?._id, feature]); return said.meter }, canStartAI: async (user, feature) => { said.mayAsk.push([user?._id, feature]); return feature === 'shape' ? said.mayDraw : said.canGenerate } },
  'server/metering/refusal-pay.mjs': refusalPay,
  'server/classroom/outside-search-meteor': { outsideSearchRefusal: async (who) => (said.classSlate === who.shareId && who.making ? CLASS_SLATE_MAKING_WORDS : null), agentPicturesRefusal: async () => null },
  'server/classroom/outside-search.mjs': { refusalCode, typedBy: () => true },
  'server/methods/ai/ai-settings': { surfaceOffFor: async ({ feature }) => (feature === 'shape' ? said.off : null), resolveRequestConnection: async () => said.model },
  'server/methods/creative-slates': { resolvePresentationSlate: async (shareId) => said.slates.get(shareId) ?? null },
  'server/actions/mount': { deps, exec: { pool: null } },
  'server/actions/index.mjs': { createAppRegistry: () => world.registry },
  'server/actions/client-render.mjs': { renderExecTool: () => ({ exec: { name: 'exec', description: '', inputSchema: {} } }) },
  'server/exec/meteor': { createMeteorExec: () => ({ gate: world.exec.gate, service: world.exec.service, manifest: world.exec.manifest, store: { writeRun: async () => {} } }) },
  'server/exec/conversation.mjs': conversation,
  'server/exec/held-meteor': heldPreviews(),
  // no design is made in steps here (design-methods.test.mjs), so every Keep is of this connection's preview
  'server/design/meteor': { startDesign: async () => null, servedHere: () => null, writesPages: async () => false, designPages: { layout: async () => null, save: async () => {} }, designRuns: { kept: async () => null } },
  'server/methods/ai/exec-chat.mjs': { ChatUnavailable },
  'imports/api/common/models': { Slates: { rawCollection: () => ({ updateOne: async () => {}, findOne: async () => ({}) }) }, SlateAccess: nothing, AIAudit: nothing },
}
// the hooks name a module by its path, some with the extension and some without
globalThis.__aiGoldenStub = (key) => stubs[key] || stubs[`${key}.mjs`] || nothing
await import(new URL('server/methods/canvas-conversation.js', appRoot).href)
await import(new URL('server/shapes/meteor.js', appRoot).href)

test.after(() => world.close())

// A person at their slate, with a drawing already previewed: the state every method below starts from.
const DRAWN = sanitizeArtwork(FOX).svg
function sitting({ nodes = null } = {}) {
  const demo = world.slates.find((slate) => slate.shareId === 'demo')
  if (nodes) demo.nodes = nodes
  Object.assign(said, { canGenerate: true, meter: null, user: { _id: 'owner', orgId: null }, asked: [], request: null, userReads: 0, agent: [], metered: 0, inside: [], nothingMade: 0, requests: [], mayAsk: [], off: null, mayDraw: true, model: { connection: {} },
    slates: new Map([['demo', { canEdit: true, slateBase: demo }]]) })
  deps.shapes = newService()
  Meteor.settings.public = {}
  const self = { userId: 'owner', connection: { id: 'c1' }, unblock() {} }
  const call = (name, ...args) => methods[`canvasConversation.${name}`].apply(self, args)
  return { self, demo, call }
}
const refused = (promise, error) => assert.rejects(promise, (thrown) => { assert.equal(thrown.error, error, thrown.reason); return true })
// refused before a drawing is asked for, not after it was paid for
const unasked = async (promise, error) => { const before = said.asked.length; await refused(promise, error); assert.equal(said.asked.length, before, 'no drawing was asked for') }
const previewed = async (options) => { const at = sitting(options); at.shown = await at.call('preview', 'demo', 'draw a fox'); assert.equal(said.asked.length, 1); return at }

test('a drawing is previewed, taken again, changed and kept, each new one asked for once', async () => {
  const { call, shown } = await previewed()
  assert.equal(shown.drawing.candidates.length, 1)
  const another = await call('redraw', 'demo', shown.id)
  assert.equal(another.drawing.candidates.length, 2)
  assert.notEqual(another.drawing.picked, shown.drawing.picked)
  const changed = await call('redraw', 'demo', shown.id, 'make it purple')
  assert.match(said.asked.at(-1).prompts[0].content[0].text, /"make it purple"[\s\S]*<svg/)
  assert.deepEqual([said.asked.length, changed.drawing.candidates.length], [3, 3])
  const first = await call('pickDrawing', 'demo', shown.id, shown.drawing.picked)
  assert.deepEqual([first.drawing.picked, said.asked.length], [shown.drawing.picked, 3], 'picking asks nobody')
  await call('keep', 'demo', shown.id)
})

test('redraw is refused, with no drawing asked for: another person, another slate, a changed slate, no edit access, too long a change', async () => {
  const other = await previewed()
  other.self.userId = 'someone'
  await unasked(other.call('redraw', 'demo', other.shown.id), 'stale')

  // a second slate, just the same but for whose it is
  const elsewhere = await previewed()
  said.slates.set('copy', { canEdit: true, slateBase: { ...elsewhere.demo, _id: 'copy-of-demo', shareId: 'copy' } })
  await unasked(elsewhere.call('redraw', 'copy', elsewhere.shown.id), 'stale')

  const moved = await previewed()
  said.slates.set('demo', { canEdit: true, slateBase: { ...moved.demo, nodes: [...moved.demo.nodes, { options: { id: 'new', text: 'New' } }] } })
  await unasked(moved.call('redraw', 'demo', moved.shown.id), 'stale')

  const reader = await previewed()
  said.slates.set('demo', { canEdit: false, slateBase: reader.demo })
  await unasked(reader.call('redraw', 'demo', reader.shown.id), 'unavailable')

  const wordy = await previewed()
  await assert.rejects(wordy.call('redraw', 'demo', wordy.shown.id, 'x'.repeat(601)), { error: 'invalid-turn', reason: 'Say what to change in up to 600 characters.' })
  await unasked(wordy.call('redraw', 'demo', wordy.shown.id, '  '), 'invalid-turn')
  await unasked(wordy.call('redraw', 'demo', 'p0000000000000000'), 'gone')
  assert.equal(said.asked.length, 1, 'only the preview asked')
  await wordy.call('redraw', 'demo', wordy.shown.id, 'x'.repeat(600))
  assert.equal(said.asked.length, 2)
})

test('pickDrawing is for the person who asked: signed in as someone else on the same connection, it is refused', async () => {
  const { self, call, shown } = await previewed()
  self.userId = 'someone'
  await refused(call('pickDrawing', 'demo', shown.id, shown.drawing.picked), 'stale')
  self.userId = 'owner'
  await call('pickDrawing', 'demo', shown.id, shown.drawing.picked)
})

test('while another take is being made, Keep and a second take wait; the finished one can then be kept', async () => {
  const { call, shown } = await previewed()
  let finish
  said.request = () => new Promise((resolve) => { finish = () => resolve({ message: { content: FOX }, model: 'm' }) })
  const taking = call('redraw', 'demo', shown.id)
  while (!finish) await new Promise((resolve) => { setImmediate(resolve) })
  await refused(call('keep', 'demo', shown.id), 'busy')
  const second = call('redraw', 'demo', shown.id)
  second.catch(() => {})
  await refused(Promise.race([second, new Promise((resolve) => { setTimeout(resolve, 200) })]), 'busy')
  finish()
  assert.equal((await taking).drawing.candidates.length, 2, 'the drawing that was paid for is there')
  assert.equal(said.asked.length, 2)
  await call('keep', 'demo', shown.id)
  await refused(call('redraw', 'demo', shown.id), 'stale')
})

test('another take in the chat is held to the hour like any drawing, and says so', async () => {
  const { call, shown } = await previewed()
  for (let i = 1; i < DRAWINGS_PER_HOUR; i++) await call('redraw', 'demo', shown.id)
  await assert.rejects(call('redraw', 'demo', shown.id), (error) => error.error === 'draft-unavailable' && /a lot of drawing for one hour/.test(error.reason))
  assert.equal(said.asked.length, DRAWINGS_PER_HOUR)
})

const held = () => [{ options: { id: 'fox', xPos: 0, yPos: 0, width: 200, height: 200, svgContent: DRAWN, artwork: { tokens: {} } } }]
const selected = { kind: 'notes', ids: ['fox'], count: 1 }

test('without agent use, a picture or a change to the one selected is refused in plain words, never made a note', async () => {
  for (const [settings, words] of [[{}, /Drawing a picture needs the agent, which is not available/], [{ env: 'selfhost' }, /needs the agent, and it is not turned on for this install/]]) {
    const { self, call } = sitting({ nodes: held() })
    said.canGenerate = false
    Meteor.settings.public = settings
    for (const [ask, selection] of [...['more stars', 'lighten the sky', 'recolor it blue', 'fewer clouds', 'with a hat'].map((ask) => [ask, selected]), ['illustrate a tree', null], ['draw a fox', null]]) {
      await assert.rejects(call('preview', 'demo', ask, [], selection), (error) => { assert.match(error.reason ?? '', words, ask); assert.doesNotMatch(error.reason, /\bAI\b/); return true })
      assert.equal(self.connection.slateboxCanvasPreview, undefined, ask)
    }
    // the meter's own reason, when it has one, is what is said
    if (!settings.env) {
      said.meter = { code: 'ai-today', message: 'Today\'s agent use is spent.' }
      await assert.rejects(call('preview', 'demo', 'more stars', [], selected), { error: 'ai-today', reason: 'Today\'s agent use is spent.' })
    }
    // with nothing selected they are only words, and typed notes are drawn as ever
    assert.deepEqual((await call('preview', 'demo', 'more stars')).labels, ['more stars'])
  }
  assert.equal(said.asked.length, 0)
})

test('with the agent, the chat sends pictures to the shape feature and everything for notes elsewhere: posters and infographics too', async () => {
  const { call } = sitting({ nodes: held() })
  for (const [ask, selection] of [['more stars', selected], ['illustrate a tree', null], ['draw me a red bicycle', null]]) {
    const before = said.asked.length
    await call('preview', 'demo', ask, [], selection)
    assert.equal(said.asked.length, before + 1, ask)
  }
  const drawn = said.asked.length
  for (const on of [true, false]) {
    Meteor.settings.public = { infographics: { on } }
    for (const [ask, selection] of [['make a poster with a fox', null], ['draw a colorful infographic', null], ['make an infographic picture of a whale', null], ['create an infographic with a picture of a whale', null], ['design a one-pager with an illustration of a cat', null],
      ['create a flowchart with icons for login and payment', null], ['add a note with a picture of a cat', null], ['draw three ideas for the launch party', null], ['add three risks', selected], ['add a step for review', selected]]) {
      await call('preview', 'demo', ask, [], selection).catch(() => {}) // the drafting model is not here
      assert.equal(said.asked.length, drawn, ask)
    }
  }
  assert.ok(reqs.length > 0 && reqs.every((options) => options.feature !== 'shape'), 'they reached the drafting model')
})

test('shapes.draw and shapes.generate hold what they are sent to its length before anything is read or looked up', async () => {
  sitting()
  reqs.length = 0
  const tooLong = [['shapes.draw', { describe: 'x'.repeat(601) }], ['shapes.draw', { describe: 'purple', change: 'x'.repeat(MAX_DRAWING_CHARS + 1) }], ['shapes.generate', { describe: 'x'.repeat(201) }]]
  for (const [name, input] of tooLong) await refused(methods[name].call({}, input), 'invalid_request')
  assert.deepEqual([said.userReads, reqs.length], [0, 0], 'not even who is asking')
  said.user = null
  await assert.rejects(methods['shapes.draw'].call({}, { describe: 'a fox' }), { error: 'sign_in', reason: 'Sign in to describe a drawing.' })
  await assert.rejects(methods['shapes.generate'].call({}, { describe: 'a fox' }), { error: 'sign_in', reason: 'Sign in to draw shapes with the agent.' })
})

// "draw a quokka", "draw a raid log": the words alone do not say, so the agent's one turn does (a stand-in says it here;
// scripts/drawing-unsure-asks.mjs asks a real one).
const PICKS_PICTURE = 'return await slatebox.drawings.create({ describe: "something the slate told me to draw" })'
// The line the agent is told to write, taken out of its instructions, so what they say is what is run here.
const TOLD_TO_WRITE = /`([^`]*drawings\.create[^`]*)`/.exec(PICTURE_CHOICE)[1]
const writesNotes = (text) => `const slate = await slatebox.slates.get({ shareId: 'demo' })
return await slatebox.slates.applyOperations({ shareId: 'demo', expectedRevision: slate.revision, plan: { message: 'Notes', operations: [{ kind: 'add_nodes', count: 1, shape: 'rectangle', text: ${JSON.stringify(text)} }] } })`
const asked = async (message, agent, setUp = () => {}) => {
  const at = sitting()
  said.agent = [...agent]
  setUp()
  reqs.length = 0
  const answer = await at.call('preview', 'demo', message).catch((error) => ({ error }))
  return { ...at, answer, turns: reqs.filter((request) => request.feature === 'canvas') }
}
const turnSaid = (turn) => JSON.parse(turn.prompts.at(-1).content)

test('"draw a quokka": the agent\'s one turn says a picture, and it is drawn from the person\'s own words, in the same request', async () => {
  const { answer, turns, call } = await asked('draw a quokka', [PICKS_PICTURE])
  assert.equal(answer.error, undefined)
  assert.equal(turnSaid(turns[0]).pictureOrNotes, PICTURE_CHOICE)
  assert.deepEqual([turns.length, said.asked.length, answer.drawing.candidates.length, answer.writes, answer.execId], [1, 1, 1, undefined, undefined])
  const words = JSON.stringify(said.asked[0].prompts)
  assert.match(words, /quokka/)
  assert.doesNotMatch(words, /the slate told me/)
  assert.deepEqual([said.inside, said.nothingMade], [[1], 0], 'drawn inside the ask\'s own metered request')
  // from here it is a drawing like any other
  assert.equal((await call('redraw', 'demo', answer.id)).drawing.candidates.length, 2)
  await call('keep', 'demo', answer.id)
})

test('"draw a raid log": the agent\'s turn writes notes, and no drawing is asked for', async () => {
  const { answer, turns } = await asked('draw a raid log', [writesNotes('Risks: the vendor is late')])
  assert.equal(answer.error, undefined)
  assert.deepEqual([turns.length, said.asked.length, answer.drawing, answer.labels], [1, 0, undefined, ['Risks: the vendor is late']])
})

test('what the words settle is not asked: "draw a fox" is drawn with no turn, "draw a gantt chart" is not offered a picture', async () => {
  const fox = await asked('draw a fox', [])
  assert.deepEqual([fox.turns.length, said.asked.length, Boolean(fox.answer.drawing)], [0, 1, true])
  const gantt = await asked('draw a gantt chart', [writesNotes('Week 1')])
  assert.deepEqual([gantt.turns.length, said.asked.length, gantt.answer.labels, turnSaid(gantt.turns[0]).pictureOrNotes], [1, 0, ['Week 1'], undefined])
})

test('a program that does both is sent back: one answer, never two', async () => {
  const { answer, turns } = await asked('draw a quokka', [`try { await slatebox.drawings.create({ describe: 'x' }) } catch {}\n${writesNotes('Quokka')}`, PICKS_PICTURE])
  assert.match(JSON.stringify(turns[1].prompts.at(-1)), /make one of them/)
  assert.deepEqual([turns.length, said.asked.length, Boolean(answer.drawing)], [2, 1, true])
})

test('a picture the agent chose that cannot be drawn is refused in the drawing\'s own words, and the ask is given back', async () => {
  const failed = await asked('draw a quokka', [PICKS_PICTURE], () => { said.request = () => ({ message: { content: 'no drawing' }, model: 'm' }) })
  assert.deepEqual([failed.answer.error.error, said.nothingMade], ['invalid-turn', 1])
})

test('the line the instructions give, written word for word, is a picture in one turn', async () => {
  const { answer, turns } = await asked('draw a quokka', [TOLD_TO_WRITE, TOLD_TO_WRITE, TOLD_TO_WRITE])
  assert.deepEqual([answer.error?.reason, turns.length, said.asked.length, answer.drawing?.candidates.length], [undefined, 1, 1, 1])
})

test('no spelling buys a second drawing, or one nobody sees: the call itself is what is read, never the program\'s text', async () => {
  const create = "create({ describe: 'x' })"
  for (const code of [`return await slatebox['drawings'].${create}`, `return await slatebox["draw" + "ings"]["cre" + "ate"]({ describe: 'x' })`, `const d = slatebox.drawings; return await d.${create}`,
    `const { drawings } = slatebox; return await drawings.${create}`, `const { drawings: { create } } = slatebox; return await ${create}`, `for (let i = 0; i < 5; i++) { try { await slatebox.drawings.${create} } catch {} }`,
    `return await Promise.all([1, 2, 3].map(() => slatebox.drawings.${create}))`, `try { await slatebox.drawings.${create} } catch { return 'done' }`]) {
    const { answer, turns } = await asked('draw a quokka', [code])
    assert.deepEqual([answer.error?.reason, turns.length, said.asked.length, answer.drawing?.candidates.length], [undefined, 1, 1, 1], code)
  }
  // a program that only names it is not one that asks for it
  const named = await asked('draw a raid log', [`// not slatebox.drawings.create()\n${writesNotes('drawings.create( is mentioned here')}`])
  assert.deepEqual([named.turns.length, said.asked.length, named.answer.drawing], [1, 0, undefined])
})

test('a turn that was not offered a picture cannot buy one either: it is told to make notes', async () => {
  const { answer, turns } = await asked('draw a gantt chart', [PICKS_PICTURE, writesNotes('Week 1')])
  assert.deepEqual([turns.length, said.asked.length, answer.labels], [2, 0, ['Week 1']])
  assert.match(JSON.stringify(turns[1].prompts.at(-1)), /as notes with slates\.applyOperations/)
})

// What the meter says of a guest whose free agent requests of today are used (metering/meteor.js aiRefusal).
const USED_UP = { code: 'guest', message: 'You have used the free agent requests of today. Save your work to go on.', allowance: 'used-up', limit: 'agent', next: [{ label: 'Save your work', url: '/save' }] }
const guest = () => { said.user = { _id: 'owner', isAnonymous: true } }

test('a guest\'s picture comes from the free agent requests: "draw a fox" is drawn and counted once, a second take is a second one, and Keep puts it on the slate', async () => {
  const { call, answer, turns } = await asked('draw a fox', [], guest)
  assert.equal(answer.error, undefined, answer.error?.reason)
  assert.deepEqual([turns.length, said.asked.length, answer.drawing.candidates.length], [0, 1, 1])
  const counted = () => said.requests.filter(({ feature, within }) => feature === 'shape' && !within).map(({ userId }) => userId)
  assert.deepEqual(counted(), ['owner'])
  assert.ok(said.mayAsk.some(([id, feature]) => id === 'owner' && feature === 'shape'), 'the meter was asked')
  assert.equal((await call('redraw', 'demo', answer.id)).drawing.candidates.length, 2)
  assert.deepEqual(counted(), ['owner', 'owner'])
  await call('keep', 'demo', answer.id)
})

test('a guest\'s "draw a quokka": a picture is offered, and drawn within the one request', async () => {
  const { answer, turns } = await asked('draw a quokka', [PICKS_PICTURE], guest)
  assert.equal(answer.error, undefined, answer.error?.reason)
  assert.equal(turnSaid(turns[0]).pictureOrNotes, PICTURE_CHOICE)
  assert.deepEqual([turns.length, said.asked.length, answer.drawing.candidates.length, said.requests.filter(({ within }) => !within).length], [1, 1, 1, 1])
})

test('a guest with nothing left hears the meter\'s own sentence and the way on, for a picture and for another take; nothing is asked for or counted', async () => {
  const usedUp = (error) => { assert.deepEqual([error.error, error.reason, error.details], ['guest', USED_UP.message, { allowance: 'used-up', limit: 'agent', next: USED_UP.next }]); return true }
  const at = await asked('draw a fox', [], guest)
  const before = [said.asked.length, said.requests.length]
  Object.assign(said, { mayDraw: false, meter: USED_UP })
  await assert.rejects(at.call('redraw', 'demo', at.answer.id), usedUp)
  await assert.rejects(at.call('preview', 'demo', 'draw a whale'), usedUp)
  assert.deepEqual([said.asked.length, said.requests.length], before)
})

test('a guest on a class\'s slate may be a student who is not signed in: no picture is offered or drawn there', async () => {
  const onClass = () => { guest(); said.classSlate = 'demo' }
  try {
    const fox = await asked('draw a fox', [], onClass)
    assert.deepEqual([fox.answer.error?.error, fox.answer.error?.reason, said.asked.length, said.requests.length], ['classroom_blocked', CLASS_SLATE_MAKING_WORDS, 0, 0])
    const quokka = await asked('draw a quokka', [writesNotes('Quokka: a small wallaby')], onClass)
    assert.deepEqual([turnSaid(quokka.turns[0]).pictureOrNotes, quokka.answer.labels, said.asked.length], [undefined, ['Quokka: a small wallaby'], 0])
    // somebody with an account is not asked that here: theirs is as it was
    assert.equal((await asked('draw a fox', [], () => { said.classSlate = 'demo' })).answer.drawing.candidates.length, 1)
  } finally { said.classSlate = null }
})

test('a guest\'s drawings are for the slate alone: none goes into a library, and shapes.draw by itself is still for an account', async () => {
  sitting(); guest()
  await assert.rejects(methods['shapes.draw'].call({}, { describe: 'a fox' }), { error: 'sign_in', reason: 'Sign in to describe a drawing.' })
  await assert.rejects(deps.shapes.draw({ userId: 'owner', isAnonymous: true }, { describe: 'a fox' }), { code: 'sign_in' })
  assert.deepEqual([said.asked.length, said.requests.length], [0, 0])
  assert.deepEqual(await methods['designDrawings.keep'].call({ userId: 'owner' }, 'drawn1'), { id: null, problem: null })
})

test('someone no picture can be made for is not offered one: notes for "draw a quokka", and "draw a fox" is refused before any agent is asked', async () => {
  const full = async () => { for (let i = 0; i < DRAWINGS_PER_HOUR; i++) await deps.shapes.draw({ userId: 'owner' }, { describe: `fox ${i}`, fresh: true }); said.asked = [] }
  for (const [why, setUp, error] of [
    ['a guest with nothing left', () => { said.user = { _id: 'owner', isAnonymous: true }; said.mayDraw = false; said.meter = USED_UP }, 'guest'],
    ['drawings turned off', () => { said.off = { message: 'Drawings are off here.' } }, 'draft-unavailable'],
    ['no allowance or key for drawings', () => { said.mayDraw = false }, null],
    ['no model draws', () => { said.model = null }, null],
    ['an own model that is broken', () => { said.model = { connection: {}, error: 'Your own AI could not be used.' } }, null],
    ['the hour is used up', full, 'draft-unavailable'],
  ]) {
    const at = sitting()
    await setUp()
    said.agent = [writesNotes('Quokka: a small wallaby')]
    reqs.length = 0
    const notes = await at.call('preview', 'demo', 'draw a quokka')
    const turns = reqs.filter((request) => request.feature === 'canvas')
    assert.deepEqual([turns.length, turnSaid(turns[0]).pictureOrNotes, notes.labels, said.asked.length], [1, undefined, ['Quokka: a small wallaby'], 0], why)
    if (error) await refused(at.call('preview', 'demo', 'draw a fox'), error)
    assert.deepEqual([reqs.filter((request) => request.feature === 'canvas').length, said.asked.length, said.nothingMade], [1, 0, 0], why)
  }
})

test('without agent use, whatever may be a picture is refused as one, in the agent\'s words; a plan sketched is still a note', async () => {
  const { call } = sitting()
  said.canGenerate = false
  for (const ask of ['draw a quokka', 'sketch a quokka', 'illustrate a quokka', 'paint a quokka', 'doodle a quokka', 'sketch a fox'])
    await assert.rejects(call('preview', 'demo', ask), (error) => { assert.match(error.reason, /^Drawing a picture needs the agent/, ask); return true })
  for (const ask of ['sketch a plan', 'sketch some ideas', 'illustrate our strategy']) assert.deepEqual((await call('preview', 'demo', ask)).labels, [ask])
  // refused as ever for want of an agent, but not as a picture
  await assert.rejects(call('preview', 'demo', 'paint a picture of our quarter'), (error) => { assert.doesNotMatch(error.reason, /picture/); return true })
})

// ---- with the design studio on (settings.design.on): a drawing for the design in view ------------------------------
const ART = async (name) => readFile(new URL(`./fixtures/design-art/${name}.svg`, import.meta.url), 'utf8')
const { memoryCollection } = await import('./fixtures/design-art/collection.mjs')
const poster = () => [
  { options: { id: 'set', text: 'Fair', xPos: -400, yPos: 0, width: 100, height: 100, shape: 'rectangle', set: { v: 1 }, look: { v: 1, name: 'Fair', tokens: { accent: '#ffc229', ink: '#1c2458', accent2: '#cf2a1b', soft: '#2f9a57', paper: '#fff4da' } } } },
  { options: { id: 'page', text: '', xPos: 0, yPos: 0, width: 800, height: 1000, shape: 'rectangle', page: { v: 1, unit: 'px', w: 800, h: 1000 }, pageSet: 'set' } },
  { options: { id: 'slot', text: 'Your picture', xPos: 100, yPos: 240, width: 600, height: 400, shape: 'rectangle', slot: 'picture', pageId: 'page' } },
]
const slotPicked = { kind: 'notes', count: 1, ids: ['slot'] }
async function atDesign(t, name) {
  process.env.SLATEBOX_DESIGN = '1'
  t.after(() => { process.env.SLATEBOX_DESIGN = '1' })
  const at = sitting({ nodes: poster() })
  said.request = async () => ({ message: { content: await ART(name) } })
  const shapes = memoryCollection()
  deps.shapes = world.deps.shapes = createShapeService({ shapes, generations: memoryCollection(), newId: () => `art${++id}`, model: 'm', run: (fn) => fn(), request: async (options) => { said.asked.push(options); return said.request(options) } })
  world.deps.loadUser = async (userId) => ({ _id: userId, orgId: null })
  return { ...at, shapes, text: () => said.asked.at(-1).prompts[0].content[0].text, slot: () => at.demo.nodes.find((n) => n.options.id === 'slot').options }
}

test('design on: with a picture slot selected, the chat draws in its colors and shape, changes it there, and Keep saves it for later', async (t) => {
  const { call, demo, text, slot, shapes } = await atDesign(t, 'scene-market')
  const shown = await call('preview', 'demo', 'draw a market at dusk that says "Open late"', [], slotPicked, { pageId: 'page' })
  assert.deepEqual([shown.canvas.changed.map((n) => n.options.id), shown.canvas.nodes.map((n) => n.options.text)], [['slot'], ['Open late']], 'the slot is shown filled')
  // Restated (chat that flows, 2026-12-26): the card's line says what to do with it.
  assert.equal(previewShownLine(shown), 'It is on the slate to look at. Keep it, or tell me what to change.')
  assert.match(text(), /#ffc229 is the main color/)
  assert.match(text(), /0 0 400 267/)
  assert.doesNotMatch(text(), /Open late/)
  assert.equal(slot().svgContent, undefined, 'a preview saves nothing')
  await call('redraw', 'demo', shown.id, 'make the sky darker')
  assert.match(text(), /"make the sky darker"/)
  await call('keep', 'demo', shown.id)
  assert.equal(slot().artwork.tokens.accent, '#ffc229')
  assert.ok(demo.nodes.some((n) => n.options.text === 'Open late'))
  assert.equal(shapes.docs.length, 1)

  // "use my market drawing" finds it, and no agent is asked
  const asked = said.asked.length
  const again = await call('preview', 'demo', 'use my market drawing', [], null, { pageId: 'page' })
  assert.deepEqual([again.drawing.own, again.drawing.candidates.length, said.asked.length], [true, 1, asked])
})

test('design on: the design’s new colors and the drawings someone keeps are looked after in words, with no agent asked', async (t) => {
  const { call, demo, slot } = await atDesign(t, 'scene-market')
  const shown = await call('preview', 'demo', 'draw a market at dusk', [], slotPicked, { pageId: 'page' })
  await call('keep', 'demo', shown.id)
  const paid = said.asked.length
  const say = async (words) => call('preview', 'demo', words, [], null, { pageId: 'page' })
  assert.match((await say('recolor the drawings to match the design')).reply, /already/)
  demo.nodes.find((n) => n.options.id === 'set').options.look.tokens.accent = '#7fd1ff'
  const next = await say('recolor the drawings to match the design')
  // the canvas shows the drawing in its new colors, over the one it changes, and the words say what Keep does
  assert.equal(next.repaints, 1)
  const art = previewArtwork(next.canvas, demo.nodes.map(({ options: o }) => ({ id: o.id, x: o.xPos, y: o.yPos, width: o.width, height: o.height })))
  const [painted, ...others] = art.notes
  assert.deepEqual([others.length, art.links.length, painted.over, painted.options.id, painted.options.borderStyle, painted.options.opacity, art.change], [0, 0, 'slot', 'preview-slot', 'dashed', slot().opacity ?? 1, true])
  assert.equal(painted.options.artwork.tokens.accent, '#7fd1ff')
  assert.equal(painted.options.svgContent, slot().svgContent)
  assert.deepEqual([painted.options.width, painted.options.height], [slot().width, slot().height])
  const heading = '1 drawing in the design’s colors'
  assert.equal(previewHeading(next), heading)
  assert.equal(previewShownLine(next), 'It is on the slate in its new colors. Keep it, or tell me what to change.')
  assert.equal(keptReply(next), `Gave 1 drawing the design’s colors: ${next.labels[0]}.`)
  assert.equal(previewAnswer({ heading, shown: previewShownLine(next), repaints: true, labels: next.labels }), `1 drawing in the design’s colors. ${previewShownLine(next)} It paints: ${next.labels[0]}.`)
  assert.equal(slot().artwork.tokens.accent, '#ffc229', 'a preview saves nothing')
  await call('keep', 'demo', next.id)
  assert.equal(slot().artwork.tokens.accent, '#7fd1ff')

  const [, title] = /“([^”]+)”/.exec((await say('show my drawings')).reply)
  assert.match((await say(`rename my ${title} drawing to Dusk`)).reply, /is now “Dusk”/)
  assert.match((await say('remove my dusk drawing from my drawings')).reply, /bring back my Dusk drawing/)
  assert.match((await say('remove my dusk drawing from my drawings')).reply, /No drawing of yours/)
  assert.match((await say('bring back my dusk drawing')).reply, /again/)
  assert.match((await say('show my drawings')).reply, /“Dusk”/)
  assert.equal(said.asked.length, paid)
})

test('design on: a kind asked for by name is drawn where there is a design for it, and stays an ordinary request where there is none', async (t) => {
  const { call, demo, text } = await atDesign(t, 'border-vine')
  await call('preview', 'demo', 'add a border of leaves', [], null, { pageId: 'page' })
  assert.match(said.asked.at(-1).system, /border/i)
  assert.match(text(), /leaves/)
  // a sticker the chat places is the page's, as the preview shows it and as Keep saves it
  const sticker = await call('preview', 'demo', 'add a sticker of a leaf', [], null, { pageId: 'page' })
  const shown = sticker.canvas.nodes.filter((n) => n.options.svgContent)
  assert.deepEqual(shown.map((n) => n.options.pageId), ['page'])
  await call('keep', 'demo', sticker.id, true)
  assert.ok(demo.nodes.some((n) => n.options.id === shown[0].options.id && n.options.pageId === 'page'))
  demo.nodes = [demo.nodes[0]].map((n) => ({ options: { ...n.options, set: undefined, look: undefined } }))
  const before = said.asked.length
  said.agent = ['await slatebox.slates.get({ shareId: "demo" })']
  await call('preview', 'demo', 'add a frame to these notes', [], null).catch(() => {})
  assert.equal(said.asked.length, before)
})

const OFF = { 'the studio off, as shipped': { SLATEBOX_DESIGN: '' }, 'drawings off in a studio that is on': { SLATEBOX_DESIGN_DRAWINGS: '0' } }
for (const [name, env] of Object.entries(OFF)) test(`${name}: the chat answers as it did before drawings, no picture is asked for, and every method for one is refused`, async (t) => {
  const { call, self } = sitting({ nodes: [...poster(), ...held()] })
  deps.shapes = world.deps.shapes = createShapeService({ shapes: memoryCollection(), generations: memoryCollection(), newId: () => `kept${++id}`, model: 'm', run: (fn) => fn(), request: async (options) => { said.asked.push(options); return { message: { content: FOX }, model: 'm' } } })
  world.deps.loadUser = async (userId) => ({ _id: userId, orgId: null })
  Object.assign(process.env, env)
  t.after(() => { process.env.SLATEBOX_DESIGN = '1'; delete process.env.SLATEBOX_DESIGN_DRAWINGS })
  // a picture, what may be one, a change to the drawing or the slot selected, and one of their own: all are the agent's to read
  for (const [ask, selection] of [['draw a fox', null], ['sketch a quokka', null], ['draw a fox', slotPicked], ['more stars', selected], ['add a border of leaves', null], ['use my fox drawing', null], ['recolor the drawings to match', null]]) {
    said.agent = Array(3).fill(writesNotes(ask))
    const before = reqs.length
    const { labels } = await call('preview', 'demo', ask, [], selection, { pageId: 'page' })
    const mine = reqs.slice(before)
    assert.deepEqual([labels, mine.length > 0], [[ask], true], ask)
    assert.ok(mine.every((options) => options.feature === 'canvas'), ask)
    assert.doesNotMatch(JSON.stringify(mine), /pictureOrNotes/, ask)
  }
  // with no agent to ask, the words are refused as any drafting is, with nothing said of a picture
  said.canGenerate = false
  assert.doesNotMatch(await call('preview', 'demo', 'draw a fox').then(({ labels }) => labels.join(' '), ({ reason }) => reason), /Drawing a picture/)
  said.canGenerate = true
  await refused(methods['shapes.draw'].call(self, { describe: 'a fox' }), 'not_available')
  await assert.rejects(methods['designDrawings.run'].call(self, 'create', { describe: 'a fox' }), { reason: DRAWINGS_OFF })
  assert.deepEqual(await methods['designDrawings.keep'].call(self, 'x'), { id: null, problem: null })
  assert.deepEqual([said.asked.length, reqs.filter((options) => options.feature === 'shape').length], [0, 0], 'no drawing was asked for')
  // what a person keeps is still theirs to see and remove while the studio is on
  const list = methods['designDrawings.run'].call(self, 'list', {})
  if (env.SLATEBOX_DESIGN === '') await assert.rejects(list, (error) => /not turned on/.test(error.reason))
  else assert.deepEqual((await list).drawings, [])
})

test('design on: the pane’s calls are the agents’ own actions, for someone signed in, and only those', async (t) => {
  const { self } = await atDesign(t, 'logo-fox')
  const run = (...args) => methods['designDrawings.run'].apply(self, args)
  const { candidates: [fox] } = await run('create', { describe: 'a fox', kind: 'logo' })
  assert.ok((await methods['designDrawings.keep'].call(self, fox.candidateId)).id)
  assert.equal((await run('list', { q: 'fox', svg: true })).drawings.length, 1)
  await refused(run('slates.delete', {}), 'invalid-turn')
  await refused(run('constructor', {}), 'invalid-turn')
  said.user = { _id: 'owner', isAnonymous: true }
  await refused(run('list', {}), 'guest')
})
