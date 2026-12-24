// "Present this in 3D", in words: the one reader (lift-ask.mjs), the card in Ask Slatebox, and presentations.setLift, which the
// card and an outside agent run. docs/3d.md.
// Run: node --import ./scripts/one-engine.mjs --test scripts/presentation-lift-ask.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { liftAsk } from '../web/app/imports/api/common/lift-ask.mjs'
import { matchSharePresent } from '../web/app/imports/api/common/chat-intents/share-present.mjs'
import { openCard } from '../web/app/imports/api/common/chat-intents/share-present-cards.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { buildClientManifest, buildServedClient, describeClient } from '../web/app/server/actions/client-render.mjs'
import { buildOpenApi } from '../web/app/server/actions/openapi.mjs'
import { deckSummary } from '../web/app/server/actions/presentations.mjs'
import { createConversation } from './chat-transcripts/share-present-harness.mjs'
import { table } from './lib/scene-table.mjs'
import { saveScenes } from '../web/app/server/methods/presentationScenes.mjs'
import { FIXTURES } from './lift-fixtures.mjs'

const ON = { want: 'on' }
const SAID = [
  ['present this in 3D', ON], ['present in 3D', ON], ['Present it in 3d please', ON], ['present my deck in 3-D', ON], ['play the deck in 3D', ON],
  ['can you present this in 3D?', ON], ['make a 3D presentation', ON], ['make this presentation 3D', ON], ['make it 3D', ON], ['show it in 3D', ON],
  ['turn this into a 3D presentation', ON], ['put it in 3D mode', ON], ['i want a 3d deck', ON], ['present this in three dimensions', ON],
  ['make a presentation about our launch in 3D', ON], ['make a 3D presentation about our 3D printer', ON], ['Focus on the money. Present it in 3D.', ON],
  ['show step 3 in 3D', { want: 'on', step: 2 }], ['slide 2 in 3D', { want: 'on', step: 1 }],
  ['take the layers apart on step 4', { want: 'on', step: 3, move: 'layers' }], ['follow the links on step 3', { want: 'on', step: 2, move: 'follow' }],
  ['hold up the part on step 2', { want: 'on', step: 1, move: 'hold' }], ['stand the notes up on step 3', { want: 'on', step: 2, move: 'stand' }],
  ['make it flat again', { want: 'off' }], ['present it flat', { want: 'off' }], ['make step 3 flat', { want: 'off', step: 2 }], ['turn off 3D', { want: 'off' }], ['stop the 3D', { want: 'off' }],
  ['turn 3D off', { want: 'off' }], ['Turn the 3D off please', { want: 'off' }], ['switch 3D mode off', { want: 'off' }], ['3D off', { want: 'off' }], ['turn 3D off for step 2', { want: 'off', step: 1 }],
  ['calmer 3D', { want: 'calm' }], ['no motion in 3D', { want: 'calm' }],
  ['darker 3D lighting', { want: 'look', look: 'night' }], ['daylight', { want: 'look', look: 'day' }],
]
const TOPICS = [
  'a presentation about our 3D printer', 'our 3D printing roadmap', '3D models', '3D assets', '3D files', 'make a presentation about 3D models', 'make a presentation about 3D',
  'make a presentation on 3D printing for schools', 'draw a diagram of our 3D pipeline', 'export this as a 3D file', 'print this in 3D', 'a deck for our 3D design team',
  'show step 3', 'make a presentation', 'present this', 'next step', 'flat design principles', 'make a flat rate table', 'follow the links in the doc', 'light mode',
  'our 3D off-road game', 'make the background darker', 'present to everyone', 'show the layers of the cake', 'daylight saving time rules', 'make a presentation about flat earth', '', null,
]

test('a style and 3D asked for together: a presentation is made with both; one alone is read as before', () => {
  const asks = (words, here) => { const found = matchSharePresent(words, here); return found && [found.intent, found.params.style ?? null, liftAsk(found.params.brief)] }
  for (const words of ['make a neon presentation about tides in 3D', 'make a 3D presentation about tides in the neon style', 'make a neon presentation in 3D', 'make a 3D deck about tides, use the neon style'])
    assert.deepEqual(asks(words, { solids: true }), ['present.create', 'neon', ON], words)
  assert.equal(matchSharePresent('make a neon presentation about tides in 3D', { solids: true }).params.brief, 'tides. Present it in 3D.')
  assert.deepEqual(asks('make a neon presentation about our 3D printer', { solids: true }), ['present.create', 'neon', null])
  assert.deepEqual(matchSharePresent('make a neon presentation about tides in 3D', {}).params, { brief: 'tides in 3D', style: 'neon' }, '3D off: as it is live')
  assert.equal(matchSharePresent('make a 3D presentation about tides', { solids: true }).intent, 'present.lift')
})

test('what the words ask for', () => {
  for (const [text, ask] of SAID) assert.deepEqual(liftAsk(text), ask, text)
})
test('a topic with 3D in it asks for nothing', () => {
  for (const text of TOPICS) assert.equal(liftAsk(text), null, String(text))
  assert.ok(SAID.length + TOPICS.length >= 40)
})

const HERE = { rooms: true, live: true, places: true, solids: true }
test('in Ask Slatebox: the 3D row is read before the present rows, and is not there where 3D is off', () => {
  for (const [text, ask] of SAID.filter(([words]) => !/^slide 2/.test(words))) {
    const match = matchSharePresent(text, HERE)
    assert.equal(match?.intent, 'present.lift', text)
    assert.deepEqual(match.params.ask, ask, text)
    assert.notEqual(matchSharePresent(text, { ...HERE, solids: false })?.intent, 'present.lift', text)
  }
  for (const text of TOPICS) assert.notEqual(matchSharePresent(text ?? '', HERE)?.intent, 'present.lift', String(text))
  for (const [text, intent] of [['next step', 'present.next'], ['make a presentation', 'present.create'], ['present to everyone', 'present.everyone']])
    assert.equal(matchSharePresent(text, HERE)?.intent, matchSharePresent(text, { ...HERE, solids: false })?.intent, `${text} (${intent}) is read as before`)
})

const DONE = { presentationId: 'p1', in3d: [2, 3, 4], changed: true, words: '3D on steps 3 to 5. It opens flat and comes back flat.', link: 'https://app.example/canvas/share1?present=1' }
test('the card: what was done in one sentence, and Present here', async () => {
  const chat = createConversation({ here: HERE, answers: { 'presentations.setLift': DONE } })
  const card = await chat.say('present this in 3D')
  assert.deepEqual(chat.calls, [{ actionId: 'presentations.setLift', input: { shareId: 'share1', want: 'on' } }])
  assert.deepEqual([card.title, card.words, card.buttons.map((b) => b.label)], ['Present in 3D', DONE.words, ['Done', 'Present here']])
  await chat.press('here')
  assert.deepEqual(chat.steps(), ['presentHere'])
})
test('the card: a slate with no presentation gets one first; asked flat, it does not', async () => {
  let made = false
  const none = Object.assign(new Error('This slate has no presentation yet.'), { error: 'not_found' })
  const answers = { 'presentations.setLift': () => { if (!made) throw none; return DONE }, 'presentations.create': () => { made = true; return { presentationId: 'p1', steps: [] } } }
  const chat = createConversation({ here: HERE, answers })
  const card = await chat.say('make a 3D presentation')
  assert.deepEqual(chat.actions(), ['presentations.setLift', 'presentations.create', 'presentations.setLift'])
  assert.deepEqual(chat.calls[1].input, { shareId: 'share1', brief: 'make a 3D presentation' })
  assert.equal(card.words, DONE.words)
  made = false
  const flat = createConversation({ here: HERE, answers })
  assert.ok((await flat.say('present it flat')).error)
  assert.deepEqual(flat.actions(), ['presentations.setLift'])
})
test('the card: words a person did not type change nothing until a click', () => {
  const card = openCard(matchSharePresent('present this in 3D', HERE), { shareId: 's', session: {}, typed: false })
  assert.equal(card.autoRun, null)
  assert.equal(card.buttons[0].run.actionId, 'presentations.setLift')
})

// ---- the action --------------------------------------------------------------------------------------------------------

const PERSON = { kind: 'user', userId: 'u1', isAnonymous: false }
function world(name = 'system') {
  const { slate, deck } = FIXTURES[name]()
  const flat = deck.steps.map(({ lift: _lift, ...step }) => step)
  const row = { _id: 'p1', userId: 'u1', version: 3, viewpoints: flat.map(({ nodeIds, narrative, duration, layout }) => ({ nodeIds, narrative, duration, layout })), deck: { ...deck, steps: flat }, direction: null }
  const saved = []
  const kept = table(row)
  const resource = { ...slate, _id: 's1', shareId: 's1', userId: 'u1' }
  const deps = {
    appOrigin: () => 'https://app.example',
    latestPresentation: async () => row,
    saveScenes: (id, change) => { saved.push([id, change]); return saveScenes({ find: kept.find, update: kept.update.bind(kept) }, change) },
  }
  const registry = createAppRegistry({ solids: true })
  const lift = registry.get('presentations.setLift')
  /** The same call, where the deck is planned again before it is written. */
  const changed = (input) => lift.handler(PERSON, { shareId: 's1', ...input }, { deps: { ...deps, saveScenes: (id, change) => saveScenes({ find: async () => ({ ...structuredClone(row), viewpoints: row.viewpoints.slice(2), deck: null }), update: kept.update.bind(kept) }, change) }, resource })
  return { row, saved, resource, changed, lift: (input) => lift.handler(PERSON, { shareId: 's1', ...input }, { deps, resource }) }
}

test('presentations.setLift saves the steps, on every form the deck is kept in, and says what it did', async () => {
  const here = world()
  const done = await here.lift({ want: 'on' })
  assert.deepEqual(done, { presentationId: 'p1', version: 3, in3d: [1, 2], changed: true, words: '3D on steps 2 and 3. It opens flat and comes back flat.', link: 'https://app.example/canvas/s1?present=1' })
  assert.deepEqual(here.saved[0][1].scenes.map(({ step }) => step), [1, 2], 'only those steps are written')
  assert.deepEqual(here.row.viewpoints.map((step) => step.lift?.move), [undefined, 'follow', 'follow', undefined])
  assert.deepEqual(here.row.deck.steps.map((step) => step.lift?.move), [undefined, 'follow', 'follow', undefined])
  assert.equal((await here.lift({ want: 'on' })).changed, false, 'asked again, nothing is written')
  assert.equal(here.saved.length, 1)
  assert.deepEqual((await here.lift({ want: 'look', look: 'night' })).in3d, [1, 2])
  assert.ok(here.row.viewpoints[1].lift.look === 'night')
  assert.deepEqual(await here.lift({ want: 'off' }).then(({ in3d, words }) => [in3d, words]), [[], 'It plays flat.'])
  // a deck's summary (what agents read) is what it was
  assert.doesNotMatch(JSON.stringify(deckSummary(here.row, here.resource)), /"lift"/)
})
test('presentations.setLift writes nothing into a deck planned again in the meantime', async () => {
  const here = world()
  const before = structuredClone(here.row)
  await assert.rejects(() => here.changed({ want: 'on' }), (error) => error.status === 409 && /changed somewhere else/.test(error.message))
  assert.deepEqual(here.row, before)
})
test('presentations.setLift says why a slate stays flat, and writes nothing', async () => {
  const here = world('longWords')
  const done = await here.lift({ want: 'on' })
  assert.deepEqual([done.in3d, done.changed, done.words], [[], false, 'This slate is mostly words, and words read best flat.'])
  assert.deepEqual(here.saved, [])
})
test('it is there only where 3D is on: exec, describe and the API find it by everyday words', () => {
  const [on, off] = [true, false].map((solids) => createAppRegistry({ solids }))
  const names = (registry) => buildClientManifest(registry).methods.filter((method) => method.id === 'presentations.setLift')
  assert.equal(names(off).length, 0)
  assert.equal(names(on).length, 1)
  const { name } = names(on)[0]
  for (const q of ['present in 3D', '3D presentation', 'show a step in 3D', 'present flat instead of 3D', 'lift the boxes off the slide'])
    assert.ok(describeClient(buildClientManifest(on), { q }).methods.some((method) => method.name === name), `describe finds ${name} for "${q}"`)
  assert.ok(buildServedClient(on).methods.some((method) => method.name === name), 'the published client and CLI read it from this server')
  assert.match(JSON.stringify(buildOpenApi(on)), /presentation\/lift/)
  assert.doesNotMatch(JSON.stringify(buildOpenApi(off)), /presentation\/lift/)
})
