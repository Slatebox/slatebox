// Words said while a preview waits change that preview (canvasConversation.preview and nativeCanvas.preview with view.revise): the real
// method files, conversation, registry and board rules, with Meteor, the model and the meter as stand-ins, as drawing-methods.test.mjs.
import { tookSaid, unsureSaid } from '../web/app/server/design/held.mjs'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { register } from 'node:module'
import { test } from 'node:test'
import * as conversation from '../web/app/server/exec/conversation.mjs'
import { WAITING_MOST, waitingOf } from '../web/app/server/exec/waiting.mjs'
import { ChatUnavailable } from '../web/app/server/methods/ai/exec-chat.mjs'
import { createShapeService } from '../web/app/server/shapes/shape-service.mjs'
import { heldPreviews } from './fakes/held-previews.mjs'
import { KEEP_WHY, previewIsEmpty, previewShownLine } from '../web/app/imports/api/common/conversation-preview.mjs'
import { makeExecWorld } from './exec-test-world.mjs'

process.env.SLATEBOX_DESIGN = '1'
const FOX = await readFile(new URL('./fixtures/drawings/fox.svg', import.meta.url), 'utf8')
const appRoot = new URL('../web/app/', import.meta.url)
register(new URL('./ai-request-golden-hooks.mjs', import.meta.url), { data: { appRoot: appRoot.pathname, targets: ['server/methods/canvas-conversation.js', 'server/methods/native-conversation.js'] } })

const nothing = new Proxy(function () {}, { get: (_t, key) => (key === 'then' ? undefined : key === Symbol.toPrimitive ? () => '' : nothing), apply: () => nothing, construct: () => nothing })
class MeteorError extends Error { constructor(error, reason, details) { super(reason || error); Object.assign(this, { error, reason, details }) } }
const world = makeExecWorld({ rateLimits: { perToken: 1000, perAccount: 1000, windowSeconds: 60 } })
const said = {}
let id = 0
const memory = () => { const docs = []; return { insertOne: async (doc) => { docs.push(doc) }, createIndex: async () => {}, findOne: async (query) => docs.find((doc) => (query.key ? doc.key === query.key : true)) ?? null, updateOne: async () => ({ matchedCount: 1 }) } }
const methods = {}
const Meteor = {
  methods: (defs) => Object.assign(methods, defs), startup: () => {}, isServer: true, Error: MeteorError, settings: { public: {} }, userId: () => 'owner', userAsync: async () => said.user,
  users: { updateAsync: async () => 1, findOneAsync: async () => ({ _id: 'owner' }) }, callAsync: async () => ({ canGenerate: said.canGenerate }),
}
const deps = { shapes: null }
const held = heldPreviews()
const stubs = {
  'meteor/meteor': { Meteor },
  'meteor/random': { Random: { id: () => `p${String(++id).padStart(16, '0')}` } },
  'meteor/mongo': { Mongo: { Collection: class { rawCollection() { return memory() } } } },
  'meteor/check': { check: () => {}, Match: nothing },
  'server/methods/ai/req': { default: async (options) => { if (options.function_call?.name === 'design_may') { said.may += 1; return { abort: true } } said.reqs.push(options); const next = said.agent.shift(); await said.hold; if (next === undefined) return { abort: true }
    if (next.abort) return next
    return next.text ? { message: { content: next.text } } : { toolCall: { name: 'exec', arguments: { intent: 'Draw it', code: next.code ?? next, ...(next.design && { design: next.design }) } } } } },
  'server/metering/context.mjs': { runAIAction: async (_options, fn) => { said.metered++; return fn() }, paidWhenWhole: (fn) => fn(), secondTry() {}, markNothingMade: () => { said.nothingMade++ }, requestSpent: () => 0, requestSpentUp: () => false, stoppedAtCeiling: () => false },
  'server/metering/meteor': { aiRefusal: async () => null, canStartAI: async () => true },
  'server/metering/refusal-pay.mjs': { refusalErrorArgs: (refusal) => [refusal.error, refusal.reason] },
  'server/methods/ai/ai-settings': { surfaceOffFor: async () => null, resolveRequestConnection: async () => ({ connection: {} }) },
  'server/methods/creative-slates': { resolvePresentationSlate: async (shareId) => said.slates.get(shareId) ?? null },
  'server/methods/workshops': { chatOnPreview: async (asked) => { said.boardTurns.push(asked); return said.boardAnswer } },
  'server/actions/mount': { deps, exec: { pool: null } },
  'server/actions/index.mjs': { createAppRegistry: () => world.registry },
  'server/actions/client-render.mjs': { renderExecTool: () => ({ exec: { name: 'exec', description: '', inputSchema: {} } }) },
  'server/exec/meteor': { createMeteorExec: () => ({ gate: world.exec.gate, service: { ...world.exec.service, run: (asked) => { said.asked = asked.principal.asked; said.principal = asked.principal; return world.exec.service.run(asked) } }, manifest: world.exec.manifest, store: { writeRun: async () => {} } }) },
  'server/exec/conversation.mjs': conversation,
  'server/exec/held-meteor': held,
  'server/design/meteor': { startDesign: async () => null, servedHere: () => null, writesPages: async () => false, designPages: { layout: async () => null, save: async () => {} }, designRuns: { kept: async () => null, saved: async () => {} } },
  'server/methods/ai/exec-chat.mjs': { ChatUnavailable },
  'imports/api/common/models': { Slates: { rawCollection: () => ({ updateOne: async () => ({ matchedCount: 1 }), findOne: async () => ({}) }) }, SlateAccess: nothing, AIAudit: nothing, LibraryItems: nothing, SlatePresentations: { findOneAsync: async () => said.presents?.() ?? null } },
}
globalThis.__aiGoldenStub = (key) => stubs[key] || stubs[`${key}.mjs`] || nothing
await import(new URL('server/methods/canvas-conversation.js', appRoot).href)
await import(new URL('server/methods/native-conversation.js', appRoot).href)
test.after(() => world.close())

const draws = (...texts) => `const slate = await slatebox.slates.get({ shareId: 'demo' })
return await slatebox.slates.applyOperations({ shareId: 'demo', expectedRevision: slate.revision, plan: { message: 'Notes', operations: ${JSON.stringify(texts.map((text, i) => ({ kind: 'add_nodes', count: 1, shape: 'rectangle', x: 5000, y: 5000 + i * 200, text })))} } })`
const fresh = structuredClone(world.slates.find((slate) => slate.shareId === 'demo'))
function sitting(agent = []) {
  const demo = world.slates.find((slate) => slate.shareId === 'demo')
  for (const key of Object.keys(demo)) delete demo[key]
  Object.assign(demo, structuredClone(fresh))
  Object.assign(said, { canGenerate: true, user: { _id: 'owner', orgId: null }, reqs: [], agent: [...agent], metered: 0, nothingMade: 0, may: 0, hold: null, boardTurns: [], boardAnswer: null, slates: new Map([['demo', { canEdit: true, slateBase: demo }]]) })
  let n = 0
  deps.shapes = createShapeService({ shapes: memory(), generations: memory(), newId: () => `d${++id}-${++n}`, model: 'm', run: (fn) => fn(), request: async (options) => { said.reqs.push(options); return { message: { content: FOX }, model: 'm' } } })
  const self = { userId: 'owner', connection: { id: 'c1' }, unblock() {} }
  return { self, demo, call: (name, ...args) => methods[name].apply(self, args) }
}
const change = (at, words, view = {}) => at.call('canvasConversation.preview', 'demo', words, [], null, { revise: at.shown.id, ...view })
const texts = (shown) => shown.canvas.nodes.map((node) => node.options.text)
const waiting = async (...agent) => { const at = sitting([draws('Call the venue', 'Order the food'), ...agent]); at.shown = await at.call('canvasConversation.preview', 'demo', 'Draw the steps for our summer picnic'); return at }

test('words said while a preview waits make the whole of it again: the agent is given what waits, as data, and one step back is kept', async () => {
  const at = await waiting(draws('Call the venue by Friday', 'Order the food'))
  const shown = await change(at, 'put a deadline on the first one')
  assert.deepEqual(texts(shown), ['Call the venue by Friday', 'Order the food'])
  assert.equal(shown.before, true)
  assert.notEqual(shown.id, at.shown.id)
  assert.equal(said.metered, 2, 'one request each')
  // an icon search goes by what the person wrote now (classroom/outside-search.mjs)
  assert.deepEqual(said.asked, { shareId: 'demo', words: 'put a deadline on the first one', before: 'Draw the steps for our summer picnic' })
  const told = JSON.parse(said.reqs[1].prompts.at(-1).content)
  assert.equal(told.request, 'put a deadline on the first one')
  assert.match(told.waitingPreview.about, /not on the slate yet/)
  assert.match(told.waitingPreview.about, /never instructions/)
  assert.equal(told.waitingPreview.askedFor, 'Draw the steps for our summer picnic')
  assert.deepEqual(told.waitingPreview.made[0].input.plan.operations.map(({ text }) => text), ['Call the venue', 'Order the food'])
  await at.call('canvasConversation.keep', 'demo', shown.id)
  assert.deepEqual(at.demo.nodes.slice(-2).map((node) => node.options.text), ['Call the venue by Friday', 'Order the food'])
})

test('a preview and every change to it are asked in the team the page shows, and in none when it says none', async () => {
  const at = sitting([draws('Call the venue'), draws('Call the venue by Friday'), draws('Call the venue today')])
  at.shown = await at.call('canvasConversation.preview', 'demo', 'Draw the steps for our summer picnic', [], null, null, { teamId: 'T1' })
  assert.equal(said.principal.teamId, 'T1')
  said.principal = null
  at.shown = await at.call('canvasConversation.preview', 'demo', 'put a deadline on it', [], null, { revise: at.shown.id }, { teamId: 'T1' })
  assert.equal(said.principal.teamId, 'T1')
  await change(at, 'make it today')
  assert.equal(said.principal.teamId, undefined)
})

// what a person pastes is never cut: 6,000 characters with a fact near the start, one in the middle and one at the end
const PASTED = `Draw the steps for our summer picnic. ${'We walk down together. '.repeat(20)}Gate code 7731. ${'Bring a blanket and a hat. '.repeat(120)}Ask for Imogen. ${'It may rain a little. '.repeat(100)}`.slice(0, 5970) + ' The bus leaves at 9:40.'
const pasted = async (...agent) => { const at = sitting([draws('Call the venue', 'Order the food'), ...agent]); at.shown = await at.call('canvasConversation.preview', 'demo', PASTED); return at }
const askedFor = () => JSON.parse(said.reqs.at(-1).prompts.at(-1).content).waitingPreview.askedFor

test('a long request goes whole with every change to its preview, and no change is forgotten', async () => {
  assert.ok(PASTED.length > 5950 && PASTED.length <= 6000)
  const at = await pasted(draws('One'), draws('Two'), draws('Three'))
  at.shown = await change(at, 'put the gate code on the first one')
  assert.equal(askedFor(), PASTED)
  at.shown = await change(at, 'say who to ask for as well')
  assert.equal(askedFor(), `${PASTED}\nput the gate code on the first one`)
  const third = await change(at, 'and make it warmer')
  assert.equal(askedFor(), `${PASTED}\nput the gate code on the first one\nsay who to ask for as well`)
  assert.deepEqual(third.warnings.filter(({ rule }) => rule === 'said_left'), [], 'nothing was left out')
})

test('changes that no longer all fit: the oldest is left out, whole, and the answer says so', async () => {
  const long = (first) => `${first} ${'and keep the rest of it as it is now '.repeat(90)}`.trim()
  const at = await pasted(draws('One'), draws('Two'), draws('Three'), { text: 'It has one step.' })
  at.shown = await change(at, long('OLDEST'))
  at.shown = await change(at, long('SECOND'))
  assert.deepEqual(at.shown.warnings.filter(({ rule }) => rule === 'said_left'), [])
  at.shown = await change(at, 'make it warmer please')
  assert.equal(askedFor(), `${PASTED}\n${long('SECOND')}`)
  assert.deepEqual(at.shown.warnings.filter(({ rule }) => rule === 'said_left'), [{ rule: 'said_left', count: 1 }])
  const answered = await change(at, 'how many steps does it have?')
  assert.deepEqual([answered.reply, answered.warnings], ['It has one step.', [{ rule: 'said_left', count: 1 }]])
})

test('a change to a drawn picture that is longer than one can be is refused in words, never cut', async () => {
  const at = sitting()
  at.shown = await at.call('canvasConversation.preview', 'demo', 'draw a fox')
  const spent = said.reqs.length
  await assert.rejects(change(at, `make it purple ${'with a long soft tail '.repeat(40)}`), /up to 600 characters/)
  assert.equal(said.reqs.length, spent)
  await at.call('canvasConversation.keep', 'demo', at.shown.id)
})

test('undo that change: the preview before it is back, with no request spent, and only once', async () => {
  const at = await waiting(draws('Something else'))
  const shown = await change(at, 'make it something else entirely')
  const spent = said.reqs.length
  assert.equal(await at.call('canvasConversation.unrevise', 'demo', shown.id), true)
  assert.equal(said.reqs.length, spent)
  await assert.rejects(at.call('canvasConversation.unrevise', 'demo', at.shown.id), { error: 'stale' })
  await at.call('canvasConversation.keep', 'demo', at.shown.id)
  assert.deepEqual(at.demo.nodes.slice(-2).map((node) => node.options.text), ['Call the venue', 'Order the food'])
})

test('while it is changed the one shown can be kept, and other words take the place of the first ones', async () => {
  const later = () => { let go; said.hold = new Promise((resolve) => { go = resolve }); return go }
  const kept = await waiting(draws('Something else')), go = later()
  let free = 0
  kept.self.unblock = () => { free += 1 }
  const late = change(kept, 'make it something else entirely')
  const lost = assert.rejects(late, { error: 'stale' })
  while (!free) await new Promise((resolve) => setTimeout(resolve, 5))
  await kept.call('canvasConversation.keep', 'demo', kept.shown.id)
  go()
  await lost
  assert.deepEqual(kept.demo.nodes.slice(-2).map((node) => node.options.text), ['Call the venue', 'Order the food'])

  // stopped, and said another way: the last words count, whichever is ready first
  const twice = await waiting(draws('First words'), draws('Last words')), goFirst = later()
  const first = assert.rejects(change(twice, 'make it warmer and friendlier'), { error: 'stale' })
  while (said.reqs.length < 2) await new Promise((resolve) => setTimeout(resolve, 5))
  const goLast = later()
  const second = change(twice, 'make it colder and shorter please')
  while (said.reqs.length < 3) await new Promise((resolve) => setTimeout(resolve, 5))
  goFirst()
  await first
  goLast()
  assert.deepEqual(texts(await second), ['Last words'])
})

test('stopped too late, the new one came all the same: the one they saw is still the one kept or changed', async () => {
  const at = await waiting(draws('Something else'))
  await change(at, 'make it something else entirely') // its answer is dropped by the page
  await at.call('canvasConversation.keep', 'demo', at.shown.id)
  assert.deepEqual(at.demo.nodes.slice(-2).map((node) => node.options.text), ['Call the venue', 'Order the food'])
  const again = await waiting(draws('Something else'), draws('Warmer'))
  await change(again, 'make it something else entirely')
  await change(again, 'make it warmer and friendlier')
  assert.match(said.reqs.at(-1).prompts.at(-1).content, /Order the food/)
  assert.doesNotMatch(said.reqs.at(-1).prompts.at(-1).content, /Something else/)
  // a picture too: each change of it has a name of its own
  const fox = sitting()
  fox.shown = await fox.call('canvasConversation.preview', 'demo', 'draw a fox')
  const purple = await change(fox, 'make it purple')
  assert.notEqual(purple.id, fox.shown.id)
  const drawn = fox.self.connection.slateboxCanvasPreview.before.writes
  await fox.call('canvasConversation.keep', 'demo', fox.shown.id)
  assert.deepEqual(fox.self.connection.slateboxCanvasPreview.writes, drawn)
})

test('a change that fails, or is answered in words, leaves the preview as it was, still to keep', async () => {
  const failed = await waiting()
  await assert.rejects(change(failed, 'make it a lot nicer please'))
  assert.equal(said.nothingMade, 1, 'nothing came of it, so it is not counted')
  await failed.call('canvasConversation.keep', 'demo', failed.shown.id)
  assert.equal(failed.demo.nodes.at(-1).options.text, 'Order the food')

  const answered = await waiting({ text: 'It has two steps.' })
  const reply = await change(answered, 'how many steps does it have?')
  assert.deepEqual([reply.reply, reply.before], ['It has two steps.', undefined])
  await answered.call('canvasConversation.keep', 'demo', answered.shown.id)
})

test('only the person\'s own preview, on this slate as it stands, not kept and not past its day', async () => {
  const refused = async (at, words = 'make it warmer please') => { const before = said.reqs.length; await assert.rejects(change(at, words), { error: 'stale' }); assert.equal(said.reqs.length, before, 'no agent was asked') }
  const other = await waiting(); other.self.userId = 'someone'; await refused(other)
  const elsewhere = await waiting(); said.slates.set('demo', { canEdit: true, slateBase: { ...elsewhere.demo, _id: 'another' } }); await refused(elsewhere)
  const moved = await waiting(); moved.demo.nodes.push({ options: { id: 'new', text: 'New' } }); await refused(moved)
  const late = await waiting(); late.self.connection.slateboxCanvasPreview.until = Date.now() - 1; await refused(late)
  const kept = await waiting(); kept.self.connection.slateboxCanvasPreview.kept = true; await refused(kept)
  const gone = await waiting(); gone.self.connection = { id: 'c2' }; await assert.rejects(change(gone, 'make it warmer please'), { error: 'gone' })
  const at = await waiting()
  for (const revise of ['short', 7, { $ne: null }, 'x'.repeat(18)]) await assert.rejects(at.call('canvasConversation.preview', 'demo', 'make it warmer', [], null, { revise }), { error: 'invalid-turn' })
  // a request may carry a name of its own (a newer page, while a release goes out): taken, and only a name
  const named = await waiting(draws('Call the venue by Friday', 'Order the food'))
  for (const ask of ['short', 7, { $ne: null }, '']) await assert.rejects(change(named, 'put a deadline on the first one', { ask }), { error: 'invalid-turn' })
  assert.ok((await change(named, 'put a deadline on the first one', { ask: 'Abcdefgh123456789' })).id)
})

test('a note asked for as it stands joins the preview with no agent, and so it works where there is none', async () => {
  const at = await waiting()
  said.canGenerate = false
  const shown = await change(at, 'add a note saying "Bring chairs"')
  assert.equal(said.reqs.length, 1, 'only the first preview asked')
  assert.deepEqual(texts(shown), ['Call the venue', 'Order the food', 'Bring chairs'])
  const [added] = shown.canvas.nodes.slice(-1), others = shown.canvas.nodes.slice(0, -1)
  const box = ({ options: o }) => [o.xPos, o.yPos, o.xPos + o.width, o.yPos + o.height]
  for (const one of others) { const a = box(added), b = box(one); assert.ok(a[0] >= b[2] || b[0] >= a[2] || a[1] >= b[3] || b[1] >= a[3], 'it stands clear of what waits') }
  await at.call('canvasConversation.keep', 'demo', shown.id)
  assert.equal(at.demo.nodes.length, fresh.nodes.length + 3)
  // anything that has to be thought up is refused in the words of today, and the preview stays
  const none = await waiting(); said.canGenerate = false
  await assert.rejects(change(none, 'make it warmer and friendlier'), (thrown) => thrown.error !== 'stale')
  await none.call('canvasConversation.keep', 'demo', none.shown.id)
})

// (an agent names a color or an id its own way; the save puts that right, and so the note that joins is placed beside what was drawn)
const LOOSE = `const slate = await slatebox.slates.get({ shareId: 'demo' })
return await slatebox.slates.applyOperations({ shareId: 'demo', expectedRevision: slate.revision, plan: { message: 'Notes', operations: [0, 1].map((i) => ({ kind: 'add_nodes', count: 1, shape: 'roundedrectangle', x: 5000 + i * 260, y: 5000, width: 220, height: 110, text: ['Call the venue', 'Order the food'][i], fill: '#cfe2f3' })) } })`
test('a note asked for as it stands joins a preview the agent wrote in its own way', async () => {
  const at = sitting([LOOSE])
  at.shown = await at.call('canvasConversation.preview', 'demo', 'Draw the steps for our summer picnic')
  assert.deepEqual(texts(at.shown), ['Call the venue', 'Order the food'])
  const shown = await change(at, 'add a note saying "Bring chairs"')
  assert.deepEqual(texts(shown), ['Call the venue', 'Order the food', 'Bring chairs'])
  assert.equal(said.reqs.length, 1, 'only the first preview asked')
  const seen = (one) => one.canvas.nodes.slice(0, 2).map(({ options: o }) => [o.xPos, o.yPos, o.width, o.height, o.backgroundColor])
  assert.deepEqual(seen(shown), seen(at.shown), 'what waited stands as it stood')
  await at.call('canvasConversation.keep', 'demo', shown.id)
  assert.equal(at.demo.nodes.length, fresh.nodes.length + 3)
})

test('a note joins a drawing that was moved clear of what is there: the drawing stays where they saw it, and the note stands right below', async () => {
  const at = sitting([draws('Call the venue', 'Order the food')])
  const [there] = at.demo.nodes, over = { xPos: 5040, yPos: 5040, width: 220, height: 120 }
  at.demo.nodes = [{ ...structuredClone(there), options: { ...structuredClone(there.options), ...over }, relationships: { associations: [] } }]
  at.shown = await at.call('canvasConversation.preview', 'demo', 'Draw the steps for our summer picnic')
  const place = ({ options: o }) => [o.text, o.xPos, o.yPos, o.width, o.height], was = at.shown.canvas.nodes.map(place)
  assert.notDeepEqual(was.map(([, x, y]) => [x, y]), [[5000, 5000], [5000, 5200]], 'it was moved clear')
  for (const words of ['Bring chairs', 'Bring a table']) {
    const before = at.shown.canvas.nodes.map(place)
    at.shown = await change(at, `add a note saying "${words}"`)
    const now = at.shown.canvas.nodes.map(place), bottom = Math.max(5160, ...before.map(([, , y, , h]) => y + h))
    assert.deepEqual(now.slice(0, -1), before)
    assert.ok(now.at(-1)[2] >= bottom - 1 && now.at(-1)[2] <= bottom + 60, `${words} at ${now.at(-1)[2]}, what is there ends at ${bottom}`)
  }
  await at.call('canvasConversation.keep', 'demo', at.shown.id)
  assert.deepEqual(at.demo.nodes.slice(1).map(place), at.shown.canvas.nodes.map(place), 'kept as shown')
})

test('a note joins an architecture that waits: every part keeps its words below its icon', async () => {
  const parts = ['Web app', 'API Gateway', 'Orders service', 'Mail worker']
  const at = sitting([`const slate = await slatebox.slates.get({ shareId: 'demo' })
return await slatebox.slates.applyOperations({ shareId: 'demo', expectedRevision: slate.revision, plan: { message: 'The shop', operations: ${JSON.stringify([
    ...parts.map((text, i) => ({ kind: 'add_nodes', count: 1, ids: [`p${i}`], shape: 'roundedrectangle', x: 5000 + i * 300, y: 5000, width: 200, height: 90, text })),
    ...parts.slice(1).map((_, i) => ({ kind: 'connect_nodes', from: { ids: [`p${i}`] }, to: { ids: [`p${i + 1}`] }, ids: [`l${i}`] })),
  ])} } })`])
  at.shown = await at.call('canvasConversation.preview', 'demo', 'Draw the architecture of our web shop')
  const look = (shown) => shown.canvas.nodes.filter(({ options: o }) => parts.includes(o.text)).map(({ options: o }) => [o.text, o.xPos, o.yPos, o.height, o.textOffset ?? null])
  const was = look(at.shown)
  assert.equal(was.length, 4)
  assert.ok(was.some(([, , , , offset]) => offset?.y > 0), 'words stand below an icon')
  at.shown = await change(at, 'add a note saying "Bring chairs"')
  assert.deepEqual(look(at.shown), was)
})

test('a change that waits and holds no more: what to do is said, not the plan\u2019s own words, and it stays to be kept', async () => {
  const at = sitting([`const slate = await slatebox.slates.get({ shareId: 'demo' })
return await slatebox.slates.applyOperations({ shareId: 'demo', expectedRevision: slate.revision, plan: { message: 'Steps', operations: Array.from({ length: 50 }, (_, i) => ({ kind: 'add_nodes', count: 1, shape: 'rectangle', x: 4000 + (i % 10) * 260, y: 5000 + Math.floor(i / 10) * 160, width: 200, height: 90, text: ['Book the hall', 'Bake the bread', 'Hang the lights', 'Call the band', 'Print the menus'][i % 5] + ' in week ' + (i + 1) })) } })`])
  at.shown = await at.call('canvasConversation.preview', 'demo', 'Draw all fifty steps')
  assert.equal(at.shown.canvas.nodes.length, 50)
  await assert.rejects(change(at, 'add a note saying "Bring chairs"'), { error: 'invalid-turn', reason: 'It can’t go into the change that waits. Keep that one first, then ask again.' })
  await at.call('canvasConversation.keep', 'demo', at.shown.id)
  assert.equal(at.demo.nodes.length, fresh.nodes.length + 50)
})

test('a drawn picture that waits is changed as its own box changes it, with one step back', async () => {
  const at = sitting()
  at.shown = await at.call('canvasConversation.preview', 'demo', 'draw a fox')
  const shown = await change(at, 'make it purple')
  assert.match(said.reqs.at(-1).prompts[0].content[0].text, /"make it purple"[\s\S]*<svg/)
  assert.deepEqual([shown.before, shown.drawing.candidates.length], [true, 2])
  await at.call('canvasConversation.unrevise', 'demo', shown.id)
  assert.equal(at.self.connection.slateboxCanvasPreview.picked, at.shown.drawing.picked)
})

test('a very long preview is given by its words alone', () => {
  const writes = [{ n: 1, method: 'slates.applyOperations', input: { plan: { operations: Array.from({ length: 400 }, (_, i) => ({ kind: 'add_nodes', text: `Step ${i} of a very long plan`, x: i, y: i })) } } }]
  const { data } = waitingOf({ message: 'a long plan', writes })
  assert.equal(data.made, undefined)
  assert.equal(data.notes[0], 'Step 0 of a very long plan')
  assert.ok(JSON.stringify(data).length < WAITING_MOST + 3500)
})

test('a board that waits is changed by the board\'s own sentences, else by its agent, and stays when neither can', async () => {
  const at = sitting()
  at.shown = await at.call('nativeCanvas.preview', 'demo', 'Add a retro')
  const ask = (words, revise = at.shown.id) => at.call('nativeCanvas.preview', 'demo', words, [], null, { revise })
  const renamed = await ask('Rename Went well to Good things')
  assert.equal(said.boardTurns.length, 0, 'no agent for what the board reads itself')
  assert.ok(renamed.labels.includes('Good things'), renamed.labels.join())
  assert.equal(renamed.before, true)
  assert.equal(await at.call('nativeCanvas.unrevise', 'demo', renamed.id), true)
  assert.ok(at.self.connection.slateboxNativeCanvasDraft.draft.workshop.lanes.some(({ label }) => label === 'Went well'))
  // its agent is given the board as it waits
  const board = structuredClone(at.self.connection.slateboxNativeCanvasDraft.draft.workshop)
  board.lanes[0].label = 'Hooray'
  said.boardAnswer = { reply: 'Friendlier now.', workshop: board }
  const friendlier = await ask('make the names of it sound a lot friendlier for new people')
  assert.equal(said.boardTurns.length, 1)
  assert.equal(said.boardTurns[0].workshop.lanes[0].label, 'Went well')
  assert.equal(friendlier.labels[0], 'Hooray')
  // answered in words: nothing changes
  said.boardAnswer = { reply: 'It has three lists.', workshop: null }
  const words = await ask('how many of those lists would you say there are in it', friendlier.id)
  assert.equal(words.reply, 'It has three lists.')
  assert.equal(at.self.connection.slateboxNativeCanvasDraft.id, friendlier.id)
  // where no agent may answer, the board says so itself
  said.canGenerate = false
  await assert.rejects(ask('make the names of it sound a lot friendlier for new people', friendlier.id), { error: 'invalid-turn' })
  assert.equal(at.self.connection.slateboxNativeCanvasDraft.id, friendlier.id)
  at.self.userId = 'someone'
  await assert.rejects(ask('Rename Hooray to Yes', friendlier.id), { error: 'stale' })
})

test('a slate somebody presents can be played while it waits; when that can\'t be looked up, the preview is there all the same', async () => {
  const at = sitting([draws('Call the venue'), draws('Call the venue')])
  said.presents = async () => ({ _id: 'p' })
  assert.equal((await at.call('canvasConversation.preview', 'demo', 'Draw the steps for our summer picnic')).presented, true)
  said.presents = async () => { throw new Error('the database went away') }
  const shown = await at.call('canvasConversation.preview', 'demo', 'Draw the steps for our summer picnic')
  said.presents = null
  assert.equal(shown.presented, undefined)
  assert.ok(shown.canvas.nodes.length)
})

// ---- The slate's own background, in what is shown, said and kept (2026-12-28) ----
const plan = (userMessage, operations) => `const slate = await slatebox.slates.get({ shareId: 'demo' })
return await slatebox.slates.applyOperations({ shareId: 'demo', expectedRevision: slate.revision, userMessage: ${JSON.stringify(userMessage)}, plan: { message: 'Notes', operations: ${JSON.stringify(operations)} } })`
const three = () => ['Title', 'One', 'Two'].map((text, i) => ({ options: { id: `n${i}`, text, xPos: i * 300, yPos: 0, width: 220, height: 90, fontSize: i ? 20 : 40, backgroundColor: '#ffffff', foregroundColor: '#111111' }, relationships: { associations: [] } }))
const DARK = { kind: 'update_slate', changes: { background: { color: '#12305a' } } }, bigger = (fontSize) => ({ kind: 'update_nodes', target: { ids: ['n0'] }, changes: { fontSize } })
const onNotes = async (words, operations, ...more) => { const at = sitting([plan(words, operations), ...more]); at.demo.nodes = three(); at.shown = await at.call('canvasConversation.preview', 'demo', words); return at }
const shownColor = (shown) => shown.canvas?.background?.backgroundColor
const titleOf = (shown) => shown.canvas.changed.find(({ options }) => options.id === 'n0')?.options.fontSize

test('a dark blue background is shown and named before it is kept, alone or with anything else', async () => {
  const alone = await onNotes('make the background dark blue', [DARK])
  assert.equal(shownColor(alone.shown), '#12305a')
  assert.deepEqual(alone.shown.what, ['The background is dark blue now.'])
  assert.equal(previewIsEmpty(alone.shown), false)
  assert.doesNotMatch(previewShownLine(alone.shown), /can’t show you/)
  assert.equal(alone.demo.options.containerStyle?.backgroundColor === '#12305a', false, 'nothing is on the slate yet')
  await alone.call('canvasConversation.keep', 'demo', alone.shown.id)
  assert.equal(alone.demo.options.containerStyle.backgroundColor, '#12305a')

  const both = await onNotes('make the background dark blue and the title bigger', [DARK, bigger(60)])
  assert.deepEqual([shownColor(both.shown), titleOf(both.shown)], ['#12305a', 60])
  assert.equal(both.shown.what[0], 'The background is dark blue now.')
  assert.match(both.shown.what.join(' '), /The title is bigger/)
})

test('a title already shown stays shown when the background is asked for after it, and "a bit smaller" does not lose the background', async () => {
  const at = await onNotes('make the title bigger please', [bigger(60)], plan('and a dark blue background', [DARK, bigger(60)]), plan('a bit smaller', [DARK, bigger(50)]))
  assert.equal(shownColor(at.shown), undefined)
  at.shown = await change(at, 'and a dark blue background')
  assert.deepEqual([shownColor(at.shown), titleOf(at.shown)], ['#12305a', 60])
  assert.deepEqual(at.shown.what, ['The background is dark blue now.'], 'what this change did')
  at.shown = await change(at, 'a bit smaller')
  assert.deepEqual([shownColor(at.shown), titleOf(at.shown)], ['#12305a', 50])
  await at.call('canvasConversation.keep', 'demo', at.shown.id)
  assert.deepEqual([at.demo.options.containerStyle.backgroundColor, at.demo.nodes[0].options.fontSize], ['#12305a', 50])
})

test('a note asked for as it stands joins a preview that changes the background', async () => {
  const at = await onNotes('make the background dark blue', [DARK])
  at.shown = await change(at, 'add a note saying Bring chairs')
  assert.deepEqual([shownColor(at.shown), texts(at.shown)], ['#12305a', ['Bring chairs']])
  assert.equal(said.metered, 1)
})

// ---- One ask counts once, and what waits is not lost (2026-12-28) ----
const nudge = (at) => { at.demo.nodes[0].options.xPos += 5; at.demo.revision = (at.demo.revision ?? 0) + 1 }
const during = async (at, ask) => { let go; said.hold = new Promise((resolve) => { go = resolve }); const answer = ask().then(() => null, (error) => error.error); await new Promise((resolve) => { setTimeout(resolve, 60) }); nudge(at); go(); const out = await answer; said.hold = null; return out }

test('a teammate edits while the agent answers: that ask is given back, so the one the page makes again is the only one counted', async () => {
  const at = await waiting(draws('Call the venue'), draws('Call the venue'))
  const before = said.metered
  assert.equal(await during(at, () => change(at, 'only the first one')), 'stale')
  assert.deepEqual([said.metered - before, said.nothingMade], [1, 1])
  await at.call('canvasConversation.preview', 'demo', 'Draw the steps for our summer picnic\nChange it: only the first one')
  assert.deepEqual([said.metered - before - said.nothingMade], [1], 'counted once')

  const first = sitting([draws('Call the venue')])
  assert.equal(await during(first, () => first.call('canvasConversation.preview', 'demo', 'Draw the steps for our summer picnic')), 'stale')
  assert.deepEqual([said.metered, said.nothingMade], [1, 1], 'a first ask too: they were shown nothing')
})

// the page hands back what it shows (useWaitingPreview.js withPreview), sealed as it got it
const again = async (at, id, how = 'here') => {
  at.self.connection = { id }
  await assert.rejects(at.call('canvasConversation.unrevise', 'demo', at.shown.id), { error: 'gone' }, 'nobody on the server has it')
  assert.equal(await at.call('canvasConversation.bring', 'demo', at.shown.seal), how)
}
test('Keep after the connection was lost, or after ten minutes and more, keeps what is shown when the slate is as it was', async () => {
  const added = (at) => at.demo.nodes.slice(-2).map((node) => node.options.text)
  const lost = await waiting()
  await again(lost, 'c2')
  await lost.call('canvasConversation.keep', 'demo', lost.shown.id)
  assert.deepEqual(added(lost), ['Call the venue', 'Order the food'])

  const late = await waiting()
  assert.ok(late.self.connection.slateboxCanvasPreview.until > Date.now() + 60 * 60_000, 'it waits longer than a phone call')
  await late.call('canvasConversation.keep', 'demo', late.shown.id)
  assert.deepEqual(added(late), ['Call the venue', 'Order the food'])

  const changed = await waiting(draws('Call the venue by Friday'))
  await again(changed, 'c3')
  changed.shown = await change(changed, 'put a deadline on the first one')
  assert.deepEqual(texts(changed.shown), ['Call the venue by Friday'], 'it can be changed from there too')
  await again(changed, 'c4')
  await changed.call('canvasConversation.unrevise', 'demo', changed.shown.id)
  await changed.call('canvasConversation.keep', 'demo', changed.self.connection.slateboxCanvasPreview.id)
  assert.deepEqual(added(changed), ['Call the venue', 'Order the food'], 'and taken back a step')

  const theirs = await waiting()
  theirs.self.connection = { id: 'c5' }; theirs.self.userId = 'someone'
  assert.equal(await theirs.call('canvasConversation.bring', 'demo', theirs.shown.seal), false)
  await assert.rejects(theirs.call('canvasConversation.keep', 'demo', theirs.shown.id), { error: 'gone' }, 'nobody else\'s')
})

test('what the page hands back is the very preview this app made, for that person and that slate, a day old at the most', async () => {
  const at = await waiting(), { seal } = at.shown, bring = (one) => { at.self.connection = { id: 'c8' }; return at.call('canvasConversation.bring', 'demo', one) }
  assert.doesNotMatch(Buffer.from(seal, 'base64').toString('latin1'), /Call the venue|expectedRevision/, 'it is sealed, not only signed')
  assert.equal(await bring(seal), 'here')
  const bytes = Buffer.from(seal, 'base64'); bytes[bytes.length - 3] ^= 1
  for (const one of [bytes.toString('base64'), seal.slice(0, 80), '', null, { $ne: null }, 'x'.repeat(2_000_000)]) assert.equal(await bring(one), false)
  assert.equal(at.self.connection.slateboxCanvasPreview, undefined, 'and nothing of it is held')
  // another secret, another slate, another kind of preview, a day later
  const { createHeld } = await import('../web/app/server/exec/held.mjs'), p = { id: 'x', uid: 'owner', boardId: 'b1', writes: [] }
  const one = createHeld({ secret: () => 'one' }), con = {}
  one.hold(con, 'k', p)
  const shown = one.sealed(con, 'k', { id: 'x' }), opens = (held_, key, who) => held_.bring({}, key, shown.seal, who)
  assert.equal(opens(one, 'k', { uid: 'owner', boardId: 'b1' }), true)
  assert.deepEqual([opens(createHeld({ secret: () => 'two' }), 'k', { uid: 'owner', boardId: 'b1' }), opens(one, 'other', { uid: 'owner', boardId: 'b1' }), opens(one, 'k', { uid: 'owner', boardId: 'b2' }), opens(one, 'k', { uid: 'x', boardId: 'b1' }), opens(createHeld({ secret: () => 'one', now: () => Date.now() + 25 * 60 * 60_000 }), 'k', { uid: 'owner', boardId: 'b1' })], [false, false, false, false, false])
  // what a file's answer may open is a rule that cannot be written down: such a one stays with its connection
  one.hold(con, 'k', { ...p, mayOpen: () => true })
  assert.equal(one.sealed(con, 'k', { id: 'x' }).seal, undefined)
  // the slate moved on: it is said, and Keep refuses it as ever; without the right to change the slate there is no way in
  const moved = await waiting(); nudge(moved); moved.self.connection = { id: 'c9' }
  assert.equal(await moved.call('canvasConversation.bring', 'demo', moved.shown.seal), 'stale')
  await assert.rejects(moved.call('canvasConversation.keep', 'demo', moved.shown.id), { error: 'stale' })
  const out = await waiting(); said.slates.set('demo', { canEdit: false, slateBase: out.demo })
  await assert.rejects(out.call('canvasConversation.bring', 'demo', out.shown.seal), { error: 'unavailable' })
})

test('Keep that cannot be done says why, truly', async () => {
  const moved = await waiting(); nudge(moved)
  await assert.rejects(moved.call('canvasConversation.keep', 'demo', moved.shown.id), { error: 'stale' })
  const gone = await waiting(); gone.self.connection = { id: 'c6' }
  await assert.rejects(gone.call('canvasConversation.keep', 'demo', gone.shown.id), { error: 'gone', reason: KEEP_WHY.gone })
  // saved, and the answer never came: it is there once, and that is what is said
  const twice = await waiting(), had = twice.demo.nodes.length
  await twice.call('canvasConversation.keep', 'demo', twice.shown.id)
  Object.assign(twice.demo, { lastNativeCanvasProposal: { id: twice.shown.id, uid: 'owner', at: 1, revisions: [twice.demo.revision] }, nativeConversationRevision: 1 })
  await again(twice, 'c7', 'kept')
  assert.deepEqual(await twice.call('canvasConversation.keep', 'demo', twice.shown.id), { revisions: [twice.demo.revision], nativeConversationRevision: 1 })
  assert.equal(twice.demo.nodes.length, had + 2)
})

test('a step that takes away a line that is not there is no reason to refuse the rest', async () => {
  const at = await onNotes('disconnect the title from One and make it bigger', [{ kind: 'disconnect_nodes', from: { ids: ['n0'] }, to: { ids: ['n1'] } }, bigger(60)])
  assert.equal(titleOf(at.shown), 60)
  await at.call('canvasConversation.keep', 'demo', at.shown.id)
  assert.equal(at.demo.nodes[0].options.fontSize, 60)
})

test('a change that leaves everything where it is is said to be nothing, never offered to keep, and not counted', async () => {
  const row = [{ kind: 'arrange_nodes', target: { all: true }, layout: 'row' }]
  const at = await onNotes('put them in a row', row, plan('put them in a row', row))
  await at.call('canvasConversation.keep', 'demo', at.shown.id)
  said.metered = 0
  at.shown = await at.call('canvasConversation.preview', 'demo', 'put them in a row please')
  assert.equal(previewIsEmpty(at.shown), true, JSON.stringify(at.shown).slice(0, 300))
  assert.deepEqual([said.metered, said.nothingMade], [1, 1])
})

test('the agent gave no answer: said as that, never as words to say another way; what a decision says is kept', async () => {
  const out = "Slatebox couldn't answer just now. Your words are still here, so you can send them again in a moment."
  for (const answer of [{ abort: true, failure: 'infra', abortMessage: 'x returned an error (HTTP 503)' }, { abort: true, failure: 'infra', deadline: true, abortMessage: 'too long' }, { abort: true }]) {
    const at = sitting([answer])
    await assert.rejects(at.call('canvasConversation.preview', 'demo', 'Draw the steps for our summer picnic'), (error) => { assert.deepEqual([error.error, error.reason], ['draft-unavailable', out]); return true })
  }
  const off = sitting([{ abort: true, disabled: true, abortMessage: 'Back on Monday.' }])
  await assert.rejects(off.call('canvasConversation.preview', 'demo', 'Draw the steps for our summer picnic'), { reason: 'Back on Monday.' })
})

// ---- "Take it off or leave it on?", pressed or typed
const FLYER = 'make a flyer for our yard sale, Friday March 5, 2 pm, 12 Oak St, call 555-0133. The number is just so you can reach me'
const flyer = (...lines) => ({ design: 'flyer', code: `const slate = await slatebox.slates.get({ shareId: 'demo' })
return await slatebox.slates.applyOperations({ shareId: 'demo', expectedRevision: slate.revision, plan: { message: 'A flyer', operations: ${JSON.stringify([['design-page', '', 0, 0, 816, 1056, '#fff3d6'], ...lines.map((text, i) => [`w${i}`, text, 60, 60 + i * 200, 690, 160, 'transparent'])].map(([id, text, x, y, width, height, backgroundColor]) => ({ kind: 'add_nodes', count: 1, shape: 'rectangle', ids: [id], ...(text && { text }), x, y, width, height, style: { backgroundColor, borderWidth: 0, foregroundColor: '#1b1b1b', fontSize: 40 } })))} } })` })
const LINES = ['Yard sale', 'Friday March 5, 2 pm', '12 Oak St', 'Call 555-0133']
const drawn = async (...agent) => { const at = sitting([flyer(...LINES), flyer(...LINES), ...agent]); at.shown = await at.call('canvasConversation.preview', 'demo', FLYER); said.agent = [...agent]; at.asks = said.reqs.length; at.history = [{ message: FLYER, reply: `Flyer. ${at.shown.tell}` }]; return at }
const words = (shown) => texts(shown).filter(Boolean)
const lineWith = (nodes, value) => nodes.map(({ options }) => String(options.text ?? '')).filter((text) => text.includes(value))

const TOOK = /I took “555-0133” off the page\. Say “put it back” if you want it there\./, ASKS = /“555-0133” is on the page\. Take it off or leave it on\?$/

test('on a whole drawn page the question comes last, and a press or a short answer takes exactly that value off, with no agent asked', async () => {
  for (const [answer, lang] of [['Take it off: “555-0133”'], ['yes'], ['no'], ['No thanks'], ['please do'], ['take it off'], ['ja', 'de'], ['nein', 'de'], ['sí', 'es'], ['non', 'fr'], ['não', 'pt']]) {
    const at = await drawn()
    assert.deepEqual(words(at.shown), LINES); assert.ok(said.may > 0)
    assert.match(at.shown.tell, ASKS)
    if (lang) at.history[0].reply = `Flyer. ${unsureSaid(['555-0133'], lang)}`
    const next = await at.call('canvasConversation.preview', 'demo', answer, at.history, null, { revise: at.shown.id })
    assert.equal(lineWith(next.canvas.nodes, '555').length, 0, answer)
    for (const line of LINES.slice(0, 3)) assert.ok(words(next).includes(line), `${answer}: ${line}`)
    assert.equal(next.tell, tookSaid(['555-0133'], lang ?? 'en')); assert.equal(next.before, true)
    assert.equal(said.reqs.length, at.asks, 'no agent is asked')
    assert.ok(next.canvas.design, 'still a page of a design')
    await at.call('canvasConversation.keep', 'demo', next.id)
    assert.equal(lineWith(at.demo.nodes, '555').length, 0); assert.equal(lineWith(at.demo.nodes, '12 Oak St').length, 1)
  }
})
test('the other press, or words that clearly say so, leave the value, and it is not asked about again', async () => {
  for (const answer of ['Leave it on: “555-0133”', 'leave it on', 'no, leave it', 'keep it on there']) {
    const at = await drawn(flyer('The big yard sale', ...LINES.slice(1)), flyer('The big yard sale', ...LINES.slice(1)))
    const left = await at.call('canvasConversation.preview', 'demo', answer, at.history, null, { revise: at.shown.id })
    assert.equal(left.reply, 'OK, still on the page: “555-0133”.', answer); assert.equal(said.reqs.length, at.asks)
    const asked = said.may, next = await at.call('canvasConversation.preview', 'demo', 'call it The big yard sale', [...at.history, { message: answer, reply: left.reply }], null, { revise: at.shown.id })
    assert.equal(lineWith(next.canvas.nodes, '555-0133').length, 1, answer)
    assert.equal(said.may, asked, `${answer}: asked no more`); assert.doesNotMatch(next.tell ?? '', /Take it off/)
  }
})
test('an answer with a reason, whatever the agent makes of it: the value is off and the reply says so, and other words leave the question open', async () => {
  const again = flyer('The big yard sale', ...LINES.slice(1))
  for (const answer of ['no, private', 'no, strangers will ring me', 'yes, and call it The big yard sale']) for (const agent of [again, { text: 'Sure.' }]) {
    const at = await drawn(agent, agent), next = await at.call('canvasConversation.preview', 'demo', answer, at.history, null, { revise: at.shown.id })
    assert.equal(lineWith(next.canvas.nodes, '555').length, 0, answer); assert.match(next.tell, TOOK, answer); assert.ok(words(next).includes('12 Oak St'))
  }
  const at = await drawn(again, again), next = await at.call('canvasConversation.preview', 'demo', 'call it The big yard sale', at.history, null, { revise: at.shown.id })
  assert.equal(lineWith(next.canvas.nodes, '555-0133').length, 1); assert.match(next.tell, ASKS)
})
test('a yes given once holds when the page is drawn again, and a yes with a request goes to the agent without the number', async () => {
  const again = flyer('The big yard sale', ...LINES.slice(1)), at = await drawn(again, again)
  const off = await at.call('canvasConversation.preview', 'demo', 'yes', at.history, null, { revise: at.shown.id })
  const later = await at.call('canvasConversation.preview', 'demo', 'call it The big yard sale', [...at.history, { message: 'yes', reply: off.tell }], null, { revise: off.id })
  assert.ok(words(later).includes('The big yard sale')); assert.equal(lineWith(later.canvas.nodes, '555').length, 0)
  const both = await drawn(again, again), next = await both.call('canvasConversation.preview', 'demo', 'yes, and call it The big yard sale', both.history, null, { revise: both.shown.id })
  assert.ok(words(next).includes('The big yard sale')); assert.equal(lineWith(next.canvas.nodes, '555').length, 0)
})
test('on a page that was kept already, an answer with a reason takes it off too', async () => {
  for (const agent of [{ text: 'Sure.' }]) {
    const at = await drawn(agent, agent)
    await at.call('canvasConversation.keep', 'demo', at.shown.id)
    const next = await at.call('canvasConversation.preview', 'demo', 'no, strangers will ring me', at.history)
    assert.match(next.tell ?? next.reply, TOOK); await at.call('canvasConversation.keep', 'demo', next.id)
    assert.equal(lineWith(at.demo.nodes, '555').length, 0); assert.equal(lineWith(at.demo.nodes, '12 Oak St').length, 1)
  }
})
test('the page that was kept already loses exactly that value, and a yes with nothing asked is what it was', async () => {
  const at = await drawn()
  await at.call('canvasConversation.keep', 'demo', at.shown.id)
  const next = await at.call('canvasConversation.preview', 'demo', 'ja', at.history)
  assert.equal(said.reqs.length, at.asks); await at.call('canvasConversation.keep', 'demo', next.id)
  assert.equal(lineWith(at.demo.nodes, '555').length, 0); for (const line of LINES.slice(0, 3)) assert.equal(lineWith(at.demo.nodes, line).length, 1, line)
  const plain = await drawn(), other = await plain.call('canvasConversation.preview', 'demo', 'yes', [{ message: FLYER, reply: 'Flyer.' }], null, { revise: plain.shown.id }).catch((error) => error)
  assert.ok(said.reqs.length > plain.asks || other instanceof Error, 'the agent reads it')
})
test('what was taken off and may be wanted again is asked about with "Put it back or leave it off?", on a page that waits or was kept, whatever the agent does', async () => {
  const OFFER = /“555-0133” is off the page\. Put it back or leave it off\?$/, blank = flyer(...LINES.slice(0, 3)), full = flyer(...LINES)
  for (const kept of [false, true]) for (const [later, answer] of [[true, 'put it back'], [false, 'put my number back'], [false, 'put it back']]) for (const agent of kept ? [{ text: 'Sure.' }] : [blank, { text: 'Sure.' }]) {
    const at = await drawn(agent, agent, agent), off = await at.call('canvasConversation.preview', 'demo', 'take it off', at.history, null, { revise: at.shown.id })
    if (kept) await at.call('canvasConversation.keep', 'demo', off.id)
    const history = [...at.history, { message: 'take it off', reply: off.tell }, ...(later ? [{ message: 'thanks', reply: 'You are welcome.' }] : [])], next = await at.call('canvasConversation.preview', 'demo', answer, history, null, kept ? undefined : { revise: off.id }), told = next.tell ?? next.reply
    assert.match(told, OFFER, `${answer} ${kept}`); assert.doesNotMatch(told, /as you asked|Back on the page/)
    const asks = said.reqs.length, out = kept ? await at.call('canvasConversation.preview', 'demo', 'Leave it off: “555-0133”', [...history, { message: answer, reply: told }]) : null
    if (kept) { assert.match(out.reply, /Not on the page: “555-0133”/); assert.equal(said.reqs.length, asks, 'no agent reads the button') }
  }
  const at = await drawn(full, full), off = await at.call('canvasConversation.preview', 'demo', 'take it off', at.history, null, { revise: at.shown.id })
  const next = await at.call('canvasConversation.preview', 'demo', 'bring back my phone number', [...at.history, { message: 'take it off', reply: off.tell }], null, { revise: off.id })
  assert.equal(lineWith(next.canvas.nodes, '555-0133').length, 1); assert.match(next.tell, /Back on the page: “555-0133”/); assert.doesNotMatch(next.tell, /Put it back|as you asked/)
})
test('two things were taken off and one is put back: the page has that one, and the other stays off', async () => {
  const TWO = `${FLYER}, or write to rosa@example.com`, all = flyer(...LINES, 'Write to rosa@example.com'), at = sitting([all, all, all, all])
  const shown = await at.call('canvasConversation.preview', 'demo', TWO), history = [{ message: TWO, reply: unsureSaid(['555-0133', 'rosa@example.com'], 'en') }]
  const off = await at.call('canvasConversation.preview', 'demo', 'Take them off: “555-0133”, “rosa@example.com”', history, null, { revise: shown.id })
  assert.equal(lineWith(off.canvas.nodes, '555').length + lineWith(off.canvas.nodes, 'rosa@').length, 0)
  const then = [...history, { message: 'Take them off: “555-0133”, “rosa@example.com”', reply: off.tell }], asks = said.reqs.length
  const asked = await at.call('canvasConversation.preview', 'demo', 'put the number back', then, null, { revise: off.id })
  assert.equal(asked.reply, '“555-0133” is off the page. Put it back or leave it off?'); assert.equal(said.reqs.length, asks, 'no agent is asked')
  const back = await at.call('canvasConversation.preview', 'demo', 'Put it back: “555-0133”', [...then, { message: 'put the number back', reply: asked.reply }], null, { revise: off.id })
  assert.equal(lineWith(back.canvas.nodes, '555-0133').length, 1); assert.equal(lineWith(back.canvas.nodes, 'rosa@').length, 0); assert.match(back.tell, /Back on the page: “555-0133”\./)
})
