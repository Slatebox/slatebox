// Whether typed words on /new open a talk with the agent (server/start/text-talk.mjs): on by itself on every server
// whose own agent can hold it, for people the server lets use the agent; the operator's word goes first, off or on.
// The model side is AI control as the app wires it (ai-control-kit.mjs), with made-up keys and no network.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { aiControlWorld } from './ai-control-kit.mjs'
import { createTextTalk, textTalkSaid } from '../web/app/server/start/text-talk.mjs'

const app = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const KEY = 'sk-test-meta-0000000000000000000001'
const GUEST = { _id: 'g', isAnonymous: true }

/** A server: its AI control, and the switch over it. key: a model answers from the start. */
async function server({ env = {}, start, key = true, meter = false, tools = true } = {}) {
  const w = await aiControlWorld()
  await w.catalog.addProvider({ actor: w.actor, input: { preset: 'meta' }, models: ['muse-ember-1.0'] })
  if (!tools) await w.catalog.saveModels({ actor: w.actor, models: [{ provider: 'meta', model: 'muse-ember-1.0', capabilities: { tools: false } }] })
  const addKey = () => w.keyStore.add({ actor: w.actor, provider: 'meta', apiKey: KEY })
  if (key) await addKey()
  const settings = { public: { env: 'selfhost', start: { other: 1 } }, ...(start && { start }) }
  const asked = []
  const talk = createTextTalk({
    env, settings,
    route: () => { asked.push(1); return w.aiSettings.resolveFor({ feature: 'start.interview', userId: null, request: { tools: true } }) },
    guestsMay: () => meter,
    generation: () => w.snapshot().generation,
  })
  await talk.refresh()
  return { w, talk, settings, asked, addKey, page: () => settings.public.start.textTalk }
}
const both = async (s) => [await s.talk.on(), s.page()]

test('nothing said, a model answers: the talk is on, for the server and for the page', async () => {
  const s = await server()
  assert.deepEqual(await both(s), [true, true])
  assert.equal(s.settings.public.start.other, 1, 'the page keeps its other start settings')
})

test('nothing said, no key or a model with no tools: off, with no error', async () => {
  assert.deepEqual(await both(await server({ key: false })), [false, false])
  assert.deepEqual(await both(await server({ tools: false })), [false, false])
  const broken = createTextTalk({ env: {}, settings: {}, route: async () => { throw new Error('database away') }, guestsMay: () => true, generation: () => 0 })
  assert.equal(await broken.on(), false)
})

test('said on: on, and no model is looked up (Slatebox Cloud says it)', async () => {
  for (const said of [{ env: { SLATEBOX_START_TEXT_TALK: '1' } }, { env: { SLATEBOX_START_TEXT_TALK: 'ON' } }, { start: { textTalk: true } }]) {
    const s = await server({ ...said, key: false })
    assert.deepEqual(await both(s), [true, true])
    assert.equal(s.asked.length, 0)
  }
})

test('said off in the environment: off, over a model and over the settings file', async () => {
  for (const word of ['0', 'false', 'OFF']) {
    assert.deepEqual(await both(await server({ env: { SLATEBOX_START_TEXT_TALK: word }, start: { textTalk: true } })), [false, false], word)
  }
})

test('said off in the settings file: off, though a model answers', async () => {
  for (const textTalk of [false, 'false', 'off', 0]) assert.deepEqual(await both(await server({ start: { textTalk } })), [false, false], String(textTalk))
  assert.equal(textTalkSaid({}, { start: {} }), null)
  assert.equal(textTalkSaid({ SLATEBOX_START_TEXT_TALK: '' }, {}), null)
})

test('a key added in Admin, a part turned off there: the next page knows, with no restart', async () => {
  const s = await server({ key: false })
  await s.addKey()
  assert.equal(await s.talk.on(), true, 'the server at once')
  await s.talk.refresh()
  assert.equal(s.page(), true)
  const before = s.asked.length
  await s.talk.refresh()
  assert.equal(s.asked.length, before, 'nothing changed: nothing is looked up')
  await s.w.bindings.set({ actor: s.w.actor, changes: [{ surface: 'start.interview', use: 'off' }] })
  await s.talk.refresh()
  assert.deepEqual(await both(s), [false, false])
})

test('a guest talks only where the server lets guests use the agent', async () => {
  const closed = await server()
  assert.equal(await closed.talk.forUser(GUEST), false)
  assert.equal(await closed.talk.forUser({ _id: 'ana' }), true)
  assert.equal(await (await server({ meter: true })).talk.forUser(GUEST), true)
  assert.equal(await (await server({ meter: true, key: false })).talk.forUser(GUEST), false)
})

test('the server asks the switch before a talk slate is made and before a turn runs', () => {
  const open = app('server/methods/first-slate.js')
  const method = open.slice(open.indexOf('CONSTANTS.methods.firstSlate.open]'), open.indexOf('CONSTANTS.methods.firstSlate.shareSeen]'))
  assert.match(method, /if \(!\(await textTalk\.forUser\(user\)\)\) throw new Meteor\.Error\('turned-off'/)
  assert.match(app('server/start/meteor.js'), /input\?\.shareId !== null && !\(await textTalk\.on\(\)\)\) throw new Meteor\.Error\('turned-off'/)
  assert.match(app('server/start/text-talk-meteor.js'), /feature: 'start\.interview', userId: null, request: \{ tools: true \}/)
})
