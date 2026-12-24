// How long a drawing's answer may be, where it matters: in the request a model's endpoint receives. The real shapes.draw
// method, shape service and req.js, and an endpoint on this machine that writes down what it is sent. (The figures the cap
// is made from: scripts/describe-drawing.test.mjs.) Before, the cap was set and never sent on a chosen connection.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { register } from 'node:module'
import { after, before, test } from 'node:test'
import { DRAWINGS_PER_HOUR } from '../web/app/server/shapes/shape-core.mjs'
import * as metering from '../web/app/server/metering/context.mjs'
import { endpointRules } from '../web/app/server/methods/ai/endpoint-policy.mjs'

// Drawings are part of the design studio (design/parts.mjs): on here, as on a server that turned it on.
process.env.SLATEBOX_DESIGN = '1'

const FOX = await readFile(new URL('./fixtures/drawings/fox.svg', import.meta.url), 'utf8')
const appRoot = new URL('../web/app/', import.meta.url)
register(new URL('./ai-request-golden-hooks.mjs', import.meta.url), { data: { appRoot: appRoot.pathname, targets: ['server/methods/ai/req.js', 'server/shapes/meteor.js'] } })

const nothing = new Proxy(function () {}, { get: (_t, key) => (key === 'then' ? undefined : key === Symbol.toPrimitive ? () => '' : nothing), apply: () => nothing, construct: () => nothing })
class MeteorError extends Error { constructor(error, reason) { super(reason || error); Object.assign(this, { error, reason }) } }
const methods = {}
let person = 0
const Meteor = {
  methods: (defs) => Object.assign(methods, defs), startup: () => {}, isServer: true, Error: MeteorError, settings: { public: {} }, userId: () => `p${person}`,
  userAsync: async () => ({ _id: `p${person}`, orgId: null }), users: { findOneAsync: async () => ({ _id: `p${person}` }) },
}
// the places as MongoDB keeps them, one write at a time
const people = new Map()
const places = { findOne: async ({ _id }) => ({ taken: people.get(_id) ?? [] }), async updateOne({ _id }, { $push }) {
  if (!$push) return { matchedCount: 0 }
  const taken = people.get(_id) ?? []
  if (taken.length >= DRAWINGS_PER_HOUR) return { matchedCount: 0 }
  people.set(_id, [...taken, $push.taken])
  return { matchedCount: 1 }
} }
const kept = { insertOne: async () => {}, findOne: async () => null }
let route = null
const stubs = {
  'meteor/meteor': { Meteor },
  'meteor/random': { Random: { id: () => Math.random().toString(36).slice(2) } },
  'meteor/mongo': { Mongo: { Collection: class { constructor(name) { this.name = name } rawCollection() { return this.name === 'drawingPlaces' ? places : kept } } } },
  'meteor/check': { check: () => {}, Match: nothing },
  'server/metering/context.mjs': metering,
  'server/methods/ai/ai-settings': { resolveRequestConnection: async ({ feature }) => (typeof route === 'function' ? route(feature) : route) },
  'server/actions/mount': { deps: {} },
  'imports/api/common/models': { AIAudit: { insertAsync: async () => {}, updateAsync: async () => 1 }, Slates: nothing, SlateAccess: nothing },
}
globalThis.__aiGoldenStub = (key) => stubs[key] || stubs[`${key}.mjs`] || nothing
await import(new URL('server/shapes/meteor.js', appRoot).href)

const sent = []
const endpoint = createServer(async (request, response) => {
  let body = ''
  for await (const chunk of request) body += chunk
  sent.push(JSON.parse(body))
  response.setHeader('content-type', 'application/json')
  response.end(JSON.stringify({ id: 'x', object: 'chat.completion', created: 1, model: 'm', choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: FOX } }], usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 } }))
})
before(async () => { endpoint.listen(0, '127.0.0.1'); await once(endpoint, 'listening') })
after(() => endpoint.close())

const draw = async (model, connection = {}, input = { describe: 'a fox' }) => {
  person++
  route = { ref: 'server:deepinfra', feature: 'shape', scope: 'server', provider: 'deepinfra', label: model, rules: endpointRules({ hosted: true, level: 'file' }),
    connection: { type: 'openai-compatible', baseUrl: `http://127.0.0.1:${endpoint.address().port}/v1`, model, apiKey: 'none', ...connection } }
  sent.length = 0
  const drawn = await methods['shapes.draw'].call({ unblock() {} }, input)
  assert.equal(drawn.candidates.length, 1)
  assert.equal(sent.length, 1)
  return sent[0]
}

test('the endpoint is told how long a drawing may be, by what its model charges', async () => {
  assert.equal((await draw('gemini-3.8-flash')).max_tokens, 8000, '$7.50 a million: 8,000 is what the ceiling buys')
  assert.equal((await draw('google/gemini-3.5-flash')).max_tokens, 8000, '$9: never under what a drawing needs')
  // Muse Ember thinks at low where nothing says otherwise (ai/effort.mjs): the same cap, by the name such a model takes it
  const ember = await draw('muse-ember-1.0')
  assert.deepEqual([ember.reasoning_effort, ember.max_completion_tokens, ember.max_tokens], ['low', 16000, undefined])
  assert.equal((await draw('a model nobody priced')).max_tokens, 8000, 'charged at the dearest row, so capped by it')
  // a reasoning model's thinking is inside the same cap
  const thinking = await draw('muse-spark-1.3', { reasoningEffort: 'low' })
  assert.deepEqual([thinking.max_completion_tokens, thinking.max_tokens], [14117, undefined])
  assert.equal((await draw('muse-ember-1.0', { maxTokens: 4000 })).max_completion_tokens, 4000, 'a connection\'s own lower cap stands')
})

test('a change is capped the same, and the drawing it sends is as long as one may be', async () => {
  const body = await draw('google/gemini-3.5-flash', {}, { describe: 'make it purple', change: FOX })
  assert.equal(body.max_tokens, 8000)
  assert.match(JSON.stringify(body.messages), /make it purple/)
})

test('a custom outline is capped as a drawing is, by what its model charges, so a thinking model has room', async () => {
  person++
  for (const [connection, key, cap] of [[{}, 'max_completion_tokens', 16000], [{ model: 'google/gemini-3.5-flash' }, 'max_tokens', 8000], [{ model: 'muse-spark-1.3', reasoningEffort: 'low' }, 'max_completion_tokens', 14117], [{ maxTokens: 3000 }, 'max_completion_tokens', 3000]]) {
    route = { ...route, connection: { ...route.connection, reasoningEffort: undefined, maxTokens: undefined, model: 'muse-ember-1.0', ...connection } }
    sent.length = 0
    // the stand-in answers with a drawing, never an outline: what was asked for is what is read here
    await assert.rejects(methods['shapes.generate'].call({ unblock() {} }, { describe: 'a cloud', count: 1 }))
    assert.ok(sent.length > 0)
    for (const body of sent) assert.equal(body[key], cap)
  }
})

test('the method keeps the limit on a server with no meter', async () => {
  await draw('muse-ember-1.0')
  sent.length = 0
  const all = await Promise.allSettled(Array.from({ length: 60 }, (_, i) => methods['shapes.draw'].call({ unblock() {} }, { describe: `fox ${i}` })))
  assert.equal(sent.length, DRAWINGS_PER_HOUR - 1, 'one was drawn already')
  assert.ok(all.filter((r) => r.status === 'rejected').every((r) => r.reason.error === 'rate_limited'))
})

// Who pays, with the real metering/context.mjs and req.js: a chat turn, and the picture it chose.
test('a picture chosen in a chat turn is paid for by whoever pays for drawings, as "draw a fox" is, and each part once', async (t) => {
  const { default: req } = await import(new URL('server/methods/ai/req.js', appRoot).href)
  const { CANVAS_ASK_METER } = await import('../web/app/server/metering/canvas-ask.mjs')
  const url = `http://127.0.0.1:${endpoint.address().port}/v1`
  let own
  let begun
  let charged
  const covers = (feature) => (feature === 'shape' ? own.drawings : own.chat)
  t.after(() => { metering.installMeter(null); route = null })
  metering.installMeter({
    enabled: () => true,
    begin: async ({ feature, userId, ceilingMicros = 60000 }) => {
      const action = { userId, feature, route: covers(feature) ? 'byok' : 'allowance', credentials: covers(feature) ? { provider: 'connection', ref: 'mine' } : null, spentMicros: 0, ceilingMicros, hold: { agent: !covers(feature) } }
      begun.push(`${feature} ${action.route}`)
      return action
    },
    record: async (action) => { charged.push(action.route); return { costMicros: 5000 } },
    finish: async (action) => { action.finished = true },
  })
  route = (feature) => ({ ref: covers(feature) ? 'mine' : 'server', feature, own: covers(feature), scope: covers(feature) ? 'user' : 'server', provider: 'deepinfra', label: 'm', rules: endpointRules({ hosted: true, level: 'file' }),
    connection: { type: 'openai-compatible', baseUrl: url, model: 'muse-ember-1.0', apiKey: 'none' } })
  const drawIt = () => methods['shapes.draw'].call({ unblock() {} }, { describe: 'a quokka' })
  const inChat = (times = 1) => metering.runAIAction({ ...CANVAS_ASK_METER, userId: `p${person}` }, async () => {
    const turn = await req({ feature: 'canvas', system: 's', prompts: [{ role: 'user', content: 'draw a quokka' }], allowPlainText: true })
    assert.ok(!turn.abort, turn.abortMessage)
    let drawn
    for (let i = 0; i < times; i++) drawn = await drawIt()
    return drawn
  })
  for (const [name, chat, drawings, foxPays, requests, payers] of [
    ['own key for the chat only', true, false, 'shape allowance', ['workshop byok', 'shape allowance'], ['byok', 'allowance']],
    ['own key for drawings only', false, true, 'shape byok', ['workshop allowance', 'shape byok'], ['allowance', 'byok']],
    ['own key for both', true, true, 'shape byok', ['workshop byok'], ['byok', 'byok']],
    ['no own key', false, false, 'shape allowance', ['workshop allowance'], ['allowance', 'allowance']],
  ]) {
    own = { chat, drawings }
    person++; begun = []; charged = []
    assert.equal((await drawIt()).candidates.length, 1, name)
    assert.deepEqual(begun, [foxPays], `${name}: "draw a fox"`)
    person++; begun = []; charged = []; sent.length = 0
    assert.equal((await inChat()).candidates.length, 1, name)
    assert.deepEqual([begun, charged, sent.length], [requests, payers, 2], `${name}: "draw a quokka"`)
    person++; sent.length = 0
    await assert.rejects(inChat(2), { error: 'one_drawing' }, name)
    assert.equal(sent.length, 2, `${name}: a second drawing in one request is never sent`)
  }
})
