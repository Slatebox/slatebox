// "Present this in 3D", in words: the one reader (lift-ask.mjs), the card in Ask Slatebox, and presentations.setLift, which the
// card and an outside agent run. docs/3d.md.
// Run: node --import ./scripts/one-engine.mjs --test scripts/presentation-lift-ask.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { liftAsk, liftUnsure } from '../web/app/imports/api/common/lift-ask.mjs'
import { placed, sayWhich } from '../web/app/imports/api/common/step-words.mjs'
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
  ['show step 3 in 3D', { want: 'on', step: 3 }], ['slide 2 in 3D', { want: 'on', step: 2 }],
  ['take the layers apart on step 4', { want: 'on', step: 4, move: 'layers' }], ['follow the links on step 3', { want: 'on', step: 3, move: 'follow' }],
  ['hold up the part on step 2', { want: 'on', step: 2, move: 'hold' }], ['stand the notes up on step 3', { want: 'on', step: 3, move: 'stand' }],
  ['make it flat again', { want: 'off' }], ['present it flat', { want: 'off' }], ['make step 3 flat', { want: 'off', step: 3 }], ['show the opening in 3D', { want: 'on', step: 0 }], ['make step 0 flat', { want: 'off', step: 0 }], ['turn off 3D', { want: 'off' }], ['stop the 3D', { want: 'off' }],
  ['turn 3D off', { want: 'off' }], ['Turn the 3D off please', { want: 'off' }], ['switch 3D mode off', { want: 'off' }], ['3D off', { want: 'off' }], ['turn 3D off for step 2', { want: 'off', step: 2 }],
  ...['make this step flat', 'make this one flat', 'make that step flat', 'turn this step to 2D', 'keep this slide flat please', 'show the current step in 2D', 'turn off 3D on this step', 'turn 3D off for this step', 'back to 2D here',
    'just this step flat, put it in 2D', 'make everything on this step flat', 'flatten this step', 'this step flat', 'make this flat', 'make this step flat so people can read it', 'no 3D here', 'not 3D here', 'no 3D on this step', 'make this step not 3D', 'take 3D away here', 'take off 3D on this step', 'I don\u2019t want 3D on this step', 'keep this step out of 3D',
    'on this step, turn 3D off', 'for this step, make it flat', 'this one, not in 3D', 'show this step but not in 3D', 'look at this step, it should be flat'].map((words) => [words, { want: 'off', here: true }]),
  ...['make the talk flat', 'no 3D', 'not in 3D please', 'get rid of 3D', 'make it flat, not 3D', 'make this talk flat', 'make this presentation flat', 'present this flat', 'make this slide show flat', 'make every step flat', 'make all the slides flat', 'make the whole thing flat', 'flatten it', 'back to flat', 'flat', 'no more 3D',
    'turn 3D completely off', 'turn 3D effects off', 'can you make it flat again?', 'present it flat to everyone here', 'make it flat for the investors'].map((words) => [words, { want: 'off' }]),
  ...['make the third step flat', 'make step three flat', 'make step 3 flat, not this one', 'the 3rd slide flat', 'no 3D on step 3', 'leave 3D out on step 3', 'step 3 not 3D', 'on step 3, turn 3D off', 'go to step 3 and make it flat', 'show step 3 but not in 3D', 'step 3: make it flat', 'Step 3. Make it flat',
    'make it flat, I mean step 3', 'stop showing step 3 in 3D', 'stop putting step 3 in 3D', 'remove step 3 from 3D', 'take step 3 out of 3D', 'remove 3D from step 3', 'turn off 3D from step 3', 'take 3D away from step 3'].map((words) => [words, { want: 'off', step: 3 }]),
  ...['turn 3D off on the opening', 'on the opening, no 3D', 'make the opening flat', 'make slide 0 flat'].map((words) => [words, { want: 'off', step: 0 }]),
  ['make this step flat, and shorten the title', { want: 'off', here: true, left: ['shorten the title'] }], ['make step 3 flat and step 4 3D', { want: 'off', step: 3, left: ['step 4 3D'] }],
  ...['on the next step, turn off 3D', 'show the last step, but flat', 'go back and make it flat', 'this looks bad in 3D, make it flat', 'make the intro flat', 'make it flat after this step', 'turn off 3D from step 3 on', 'make it flat from step 3', 'make the last step flat', 'make steps 3 and 4 flat', 'make step 3 and this one flat', 'make the first two steps flat', 'make slides 2 to 5 flat', 'make all but this step flat', 'make every step except step 3 flat', 'this step should stay in 3D, turn off 3D elsewhere',
    'turn off 3D but keep it on this step', 'make the talk flat from this step on', 'make all the other steps flat, not this one', 'make the rest flat and leave this step', 'make the budget step flat', 'make the title slide flat'].map((words) => [words, { want: 'off', which: true }]),
  ...['make this step 3D', 'put this step in 3D', 'put that one in 3D', 'show this slide in 3D', 'on this step, turn 3D on', 'this step in 3D, not flat', 'turn this step from 2D to 3D'].map((words) => [words, { want: 'on', here: true }]),
  ['make step 3 3D', { want: 'on', step: 3 }], ['put the third step in 3D', { want: 'on', step: 3 }], ['put the last step in 3D', { want: 'on', which: true }], ['show steps 3 to 5 in 3D', { want: 'on', which: true }],
  ...['stop presenting in 3D', 'stop presenting this in 3D', 'please stop presenting in 3D', 'stop presenting it in 3D for everyone', 'stop the presentation in 3D', 'stop the talk in 3D now', 'stop presenting the live presentation in 3D', 'stop playing the deck in 3D', 'stop showing 3D', 'stop using 3D', 'stop showing this in 3D', 'stop having everything in 3D',
    'make it flat instead of 3D', 'the talk should be flat rather than in 3D'].map((words) => [words, { want: 'off' }]),
  ['this step should not be in 3D', { want: 'off', here: true }], ['stop presenting step 3 in 3D', { want: 'off', step: 3 }], ['stop step 3 in 3D', { want: 'off', step: 3 }], ['stop presenting this step in 3D', { want: 'off', here: true }],
  // what somebody does not want is no ask of its own
  ['step 3 should be flat rather than in 3D', { want: 'off', step: 3 }], ['show this step flat instead of in 3D', { want: 'off', here: true }], ['instead of 3D, make this step flat', { want: 'off', here: true }],
  ...['make this step 3D instead of flat', 'put this step in 3D rather than 2D', 'I would rather have this step in 3D than flat'].map((words) => [words, { want: 'on', here: true }]),
  ['make step 3 3D rather than flat', { want: 'on', step: 3 }], ['instead of flat, put step 3 in 3D', { want: 'on', step: 3 }], ['make it 3D instead of flat', ON], ['make the presentation 3D rather than flat', ON],
  ['turn 3D motion off', { want: 'calm' }], ['stop the 3D movement', { want: 'calm' }],
  ['calmer 3D', { want: 'calm' }], ['no motion in 3D', { want: 'calm' }],
  ['darker 3D lighting', { want: 'look', look: 'night' }], ['daylight', { want: 'look', look: 'day' }],
]
const TOPICS = [
  'a presentation about our 3D printer', 'our 3D printing roadmap', '3D models', '3D assets', '3D files', 'make a presentation about 3D models', 'make a presentation about 3D',
  'make a presentation on 3D printing for schools', 'draw a diagram of our 3D pipeline', 'export this as a 3D file', 'print this in 3D', 'a deck for our 3D design team',
  'show step 3', 'make a presentation', 'present this', 'next step', 'flat design principles', 'make a flat rate table', 'follow the links in the doc', 'light mode',
  'make it 3D but not the opening', 'leave 3D on this step', 'make step 3 not flat', 'should this step be in 3D', 'nothing in 3D on step 3', 'less 3D here', 'calmer 3D on step 3', 'step 3 is too slow in 3D', 'no 3D motion on this step', 'disable step 3 in 3D', 'remove this step in 3D', 'undo step 3 in 3D', 'step 3 in 3D is too much', 'step 3 looks bad in 3D', 'look at this note and make it flat', 'show that revenue is flat',
  'end the presentation in 3D', 'stop presenting flat', 'stop presenting in 2D', 'I want to stop presenting this flat', 'stop showing step 3 in 2D', 'stop presenting our 3D printer', 'show step 3 in 3D without motion', 'put a flat map there instead of the 3D one', 'show the flat plan rather than the 3D model',
  'make this note flat', 'make the notes on this step flat', 'turn off 3D on this picture', 'make the button flat', 'make the roadmap flat', 'flatten the hierarchy', "don't make this step flat", 'don\u2019t turn 3D off', 'do not make it flat', 'how do I turn 3D off?', 'why is this step flat?', 'show 3D off to the team',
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
  assert.deepEqual(SAID.map(([text]) => [text, liftAsk(text)]), SAID)
  assert.equal(liftAsk('make step 3 flat, not this one').step, 3)
  assert.deepEqual(liftAsk('make this step flat and the light warmer'), { want: 'off', here: true, left: ['the light warmer'] })
})
test('a topic with 3D in it asks for nothing', () => {
  assert.deepEqual(TOPICS.flatMap((text) => (liftAsk(text) === null ? [] : [[text, liftAsk(text)]])), [])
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

test('while everyone follows a talk, words about 3D neither end it nor move it; the words that do still do', async () => {
  const live = { sessionId: 'live1', controlKey: 'a'.repeat(64), revision: 1, step: 0, steps: 5, opening: 0, expiresAt: 9e12 }
  const does = async (words) => {
    const chat = createConversation({ here: HERE, answers: { 'presentations.live.start': live, 'presentations.live.move': ({ step, revision }) => ({ ...live, step, revision: revision + 1 }), 'presentations.live.end': { ended: true }, 'presentations.setLift': { words: 'Done.' } } })
    await chat.say('present to everyone here')
    const before = chat.actions().length
    await chat.say(words)
    return [chat.actions().slice(before), Boolean(chat.session.live)]
  }
  for (const words of ['stop presenting in 3D', 'stop presenting this in 3D', 'stop the presentation in 3D', 'stop showing 3D', 'stop using 3D']) assert.deepEqual(await does(words), [['presentations.setLift'], true], words)
  // for the agent: which way is not said, or it is more than 3D on or off
  for (const words of ['end the presentation in 3D', 'exit the slide show in 3D', 'stop presenting flat', 'stop presenting in 2D', 'show step 3 in 3D without motion', 'go to step 3 in calmer 3D'])
    assert.deepEqual(await does(words), [[], true], words)
  // a light for one step is a scene of that step
  assert.deepEqual([await does('show step 3 in darker 3D lighting'), liftAsk('show step 3 in darker 3D lighting')], [[['presentations.setLift'], true], { want: 'scene', step: 3, set: { look: 'night' } }])
  for (const words of ['stop presenting', 'end the presentation', 'stop presenting our 3D printer', 'stop presenting the flat rate deck']) assert.deepEqual(await does(words), [['presentations.live.end'], false], words)
  for (const words of ['show step 3', 'go to step 3', 'show step 3, our 3D printer', 'go to step 3 with the flat fee']) assert.deepEqual(await does(words), [['presentations.live.move'], true], words)
})

const DONE = { presentationId: 'p1', in3d: [2, 3, 4], changed: true, words: '3D on steps 3 to 5. It opens in 2D and comes back to 2D.', link: 'https://app.example/canvas/share1?present=1' }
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
test('the card: "make this step flat" is the step everyone is on, and where none is on the screen it asks which, and the talk stays as it is', async () => {
  const FLAT = { ...DONE, words: 'Step 2 plays in 2D.' }
  const chat = createConversation({ here: HERE, answers: { 'presentations.setLift': FLAT } })
  for (const live of [null, { step: -1, steps: 5 }]) {
    chat.session.live = live
    for (const words of ['make this step flat', 'make this one flat', 'turn this step to 2D']) {
      const card = await chat.say(words)
      assert.deepEqual([card.title, card.words, card.done], ['Present in 2D', 'Say which step by its number, as in "show step 3 in 2D", or say "present this in 2D". Nothing was changed.', true], words)
    }
  }
  chat.session.live = { step: -1, steps: 5, opening: 0 }
  await chat.say('make this step flat')
  assert.deepEqual(chat.calls.splice(0).map(({ input }) => input), [{ shareId: 'share1', want: 'off', step: 0 }], 'the opening')
  chat.session.live = { step: 2, steps: 5 }
  await chat.say('softer shadows on this step'); await chat.say('put this step in 3D and light it from the left')
  assert.deepEqual(chat.calls.splice(0).map(({ input }) => input), [{ shareId: 'share1', want: 'scene', set: { light: { strength: 0.5 } }, step: 2 }, { shareId: 'share1', want: 'scene', set: { light: { from: 180 } }, step: 2 }], 'a scene too is of the step pointed at')
  assert.equal((await chat.say('make this step flat, and shorten the title')).words, 'Step 2 plays in 2D. Not done: "shorten the title".')
  chat.calls.length = 0
  assert.match((await chat.say('make the last step flat')).words, /^Say which step by its number/)
  assert.match((await chat.say('put the last step in 3D')).words, /^Say which step by its number, as in "show step 3 in 3D"\. Nothing was changed\.$/)
  assert.deepEqual(chat.calls, [])
  assert.equal((await chat.say('make this step flat')).words, FLAT.words)
  assert.equal((await chat.say('make the talk flat')).words, FLAT.words)
  assert.deepEqual(chat.calls.map(({ input }) => input), [{ shareId: 'share1', want: 'off', step: 2 }, { shareId: 'share1', want: 'off' }])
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
  const { back, ...done } = await here.lift({ want: 'on' })
  assert.deepEqual(back.map(({ step }) => step), [1, 2], 'what takes it back')
  assert.deepEqual(done, { presentationId: 'p1', version: 3, in3d: [1, 2], changed: true, words: '3D on steps 1 and 2. It opens in 2D and comes back to 2D.', link: 'https://app.example/canvas/s1?present=1' })
  assert.deepEqual(here.saved[0][1].scenes.map(({ step }) => step), [1, 2], 'only those steps are written')
  assert.deepEqual(here.row.viewpoints.map((step) => step.lift?.move), [undefined, 'follow', 'follow', undefined])
  assert.deepEqual(here.row.deck.steps.map((step) => step.lift?.move), [undefined, 'follow', 'follow', undefined])
  assert.equal((await here.lift({ want: 'on' })).changed, false, 'asked again, nothing is written')
  assert.equal(here.saved.length, 1)
  assert.deepEqual((await here.lift({ want: 'look', look: 'night' })).in3d, [1, 2])
  assert.ok(here.row.viewpoints[1].lift.look === 'night')
  assert.deepEqual(await here.lift({ want: 'off' }).then(({ in3d, words }) => [in3d, words]), [[], 'It plays in 2D.'])
  // a deck's summary (what agents read) is what it was
  assert.doesNotMatch(JSON.stringify(deckSummary(here.row, here.resource)), /"lift"/)
})
test('presentations.setLift writes nothing into a deck planned again in the meantime', async () => {
  const here = world()
  const before = structuredClone(here.row)
  await assert.rejects(() => here.changed({ want: 'on' }), (error) => error.status === 409 && /changed somewhere else/.test(error.message))
  assert.deepEqual(here.row, before)
})

test('presentations.setLift sets, copies, adds and forgets a scene, and what another window changed meanwhile stays', async () => {
  const here = world()
  await here.lift({ want: 'on' })
  assert.equal((await here.lift({ want: 'scene', step: 1, set: { turn: 180, tilt: 46, light: { from: 180 }, space: { name: 'stars' } } })).words, 'Step 1: from behind, light from the left, stars behind.')
  const want = { move: 'follow', turn: 180, tilt: 46, light: { from: 180 }, space: { name: 'stars' }, set: true }
  for (const steps of [here.row.viewpoints, here.row.deck.steps]) assert.deepEqual(steps[1].lift, want)
  assert.deepEqual(here.saved.at(-1)[1].scenes.map(({ step }) => step), [1], 'only that step is written')
  assert.equal((await here.lift({ want: 'scene', step: 1, by: { turn: -20 } })).words, 'Step 1: turned 160° to the right.')
  assert.equal((await here.lift({ want: 'copy', step: 1, to: [2], only: 'space' })).words, 'Step 2 has the background of step 1.')
  assert.deepEqual(here.row.viewpoints[2].lift.space, { name: 'stars' })
  const added = await here.lift({ want: 'add', step: 1 })
  assert.match(added.words, /^Step 2 shows the same notes as step 1/)
  assert.equal(here.row.viewpoints.length, 5)
  assert.equal((await here.lift({ want: 'undo', back: added.back })).words, 'It is as it was before.')
  assert.equal(here.row.viewpoints.length, 4)
  const before = structuredClone(here.row.viewpoints)
  const near = await here.lift({ want: 'scene', step: 1, by: { near: 1.25 } })
  await here.lift({ want: 'undo', back: near.back })
  assert.deepEqual(here.row.viewpoints, before)
  await here.lift({ want: 'scene', step: 1, set: { near: 2 } })
  assert.equal((await here.lift({ want: 'undo', back: near.back })).words, 'This scene was changed somewhere else since.')
  assert.equal(here.row.viewpoints[1].lift.near, 2)
  assert.deepEqual((await here.lift({ want: 'auto', step: 1 })).words, 'Step 1 is automatic again.')
  assert.deepEqual(here.row.viewpoints[1].lift, { move: 'follow' })
  await assert.rejects(() => here.changed({ want: 'scene', step: 1, set: { turn: 5 } }), (error) => error.status === 409 && /changed somewhere else/.test(error.message))
})
test('back to automatic on every step, where nothing here has to be in 3D: each step is as "This step" makes it, and the words say so', async () => {
  const here = world('longWords')
  await here.lift({ want: 'scene', step: 1, set: { turn: 40, tilt: 30 } })
  await here.lift({ want: 'scene', step: 2, set: { light: { from: 90 } } })
  assert.ok(here.row.viewpoints[1].lift.set && here.row.viewpoints[2].lift.set)
  const { in3d, changed, words, back } = await here.lift({ want: 'auto' })
  assert.deepEqual([changed, words], [true, 'All scenes are automatic again.'])
  for (const steps of [here.row.viewpoints, here.row.deck.steps]) assert.deepEqual(steps.map(({ lift }) => Boolean(lift?.set || lift?.turn || lift?.light)), steps.map(() => false))
  assert.deepEqual(in3d, [1, 2], 'they stay in 3D, as with "This step"')
  assert.deepEqual(await here.lift({ want: 'auto' }).then(({ changed: again, words: said }) => [again, said]), [false, 'All scenes are automatic already.'])
  const all = structuredClone(here.row.viewpoints[1].lift)
  await here.lift({ want: 'undo', back })
  assert.equal(here.row.viewpoints[1].lift.turn, 40)
  // one alone gives the same: in 3D because somebody wants it there, which planning the talk again leaves so
  await here.lift({ want: 'auto', step: 1 }); assert.deepEqual([here.row.viewpoints[1].lift, all], [{ chosen: '3d' }, { chosen: '3d' }])
})
test('presentations.setLift says why a slate stays flat, and writes nothing', async () => {
  const here = world('longWords')
  const done = await here.lift({ want: 'on' })
  assert.deepEqual([done.in3d, done.changed, done.words], [[], false, 'This slate is mostly words, and words read best in 2D.'])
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

// A no, a stop or a "get rid of" beside 3D never puts anything in 3D: a clear one turns it off, any other changes nothing.
const TURNS_OFF = ['not in 3D', 'not in 3D please', 'no 3D', 'no more 3D', '3D off', '3D off please', 'turn the 3D off', 'without 3D', 'present without 3D', 'back to flat', 'back to 2D', 'get rid of 3D', 'stop presenting 3D',
  'Stop presenting this 3D', 'stop the 3D presentation', 'end 3D', 'exit the 3D', 'ditch the 3D', 'hide the 3D', 'give up on 3D', 'enough of the 3D', "don't present in 3D", 'please do not show it in 3D', "this shouldn't be in 3D", "I don't want this talk in 3D"]
const ASKS_BACK = ['Get rid of the talk in 3D', 'get rid of my slides in 3D', 'get rid of the presentation in 3D', 'get rid of the whole talk in 3D', 'Step 3 in 3D? no', 'this step in 3D? no thanks', 'present in 3D? no', 'show it in 3D? nah',
  'nobody wants the talk in 3D', 'everything but 3D']
const LEFT_TO_THE_AGENT = ['why is it in 3D?', 'why is this presentation in 3D?', 'why is step 3 in 3D', 'I hate this talk in 3D', 'the talk looks bad in 3D', 'ditch the talk in 3D', 'scrap the presentation in 3D', "I can't read it in 3D", 'the talk in 3D makes me dizzy', 'never in 3D']
test('a no beside 3D never turns 3D on: it turns it off where that is clear, and asks back where it is not', () => {
  for (const words of TURNS_OFF) assert.deepEqual(liftAsk(words), { want: 'off' }, words)
  for (const words of ASKS_BACK) {
    const ask = liftAsk(words)
    assert.equal(ask.unsure, true, words)
    assert.equal(placed(ask, 2), null, `${words}: nothing is changed`)
    assert.match(sayWhich(ask), /^Should this be in 3D or not\?.*Nothing was changed\.$/)
  }
  for (const words of LEFT_TO_THE_AGENT) assert.equal(liftAsk(words), null, words)
  assert.deepEqual(liftAsk("don't show step 3 in 3D"), { want: 'off', step: 3 })
})
test('to the presentation on the screen, "don\'t put this in 3D" is about the step there, as "put this in 3D" is; in the chat both are the whole presentation', () => {
  for (const words of ["don't put this in 3D", "please don't make this 3D now", 'do not turn this one into 3D', "this shouldn't be in 3D", "this one shouldn't be in 3D", 'not this in 3D']) assert.deepEqual(liftAsk(words, { presenting: true }), { want: 'off', here: true }, words)
  for (const words of ["don't put this in 3D", "this shouldn't be in 3D"]) assert.deepEqual(liftAsk(words), { want: 'off' }, words)
  assert.deepEqual(liftAsk("don't show it in 3D", { presenting: true }), { want: 'off' })
  // and what somebody in the box does not want never turns 3D on
  for (const words of [...TURNS_OFF, ...ASKS_BACK, ...LEFT_TO_THE_AGENT]) { const ask = liftAsk(words, { presenting: true }); assert.ok(!ask || ask.want !== 'on' || ask.unsure, `${words}: ${JSON.stringify(ask)}`) }
})
test('in the refine box a short no or a question about 3D is asked back about, and makes no new plan', () => {
  for (const words of LEFT_TO_THE_AGENT) assert.equal(liftUnsure(words)?.unsure, true, words)
  for (const words of ['shorten it', "don't talk about 3D", 'remove the step about 3D printing', 'our 3D printer is not on step 2', 'make it calmer', 'no pictures please']) assert.equal(liftUnsure(words), null, words)
})
test('a wish for 3D with a no to something else is still a wish for 3D', () => {
  for (const words of ['no, show it in 3D', 'stop, show it in 3D', 'can you show it in 3D?', 'show this in 3D', 'present this in 3D', 'show the talk about our exit plan in 3D']) assert.equal(liftAsk(words)?.want, 'on', words)
  for (const words of ['no, show it in 3D', 'show the talk about our exit plan in 3D']) assert.equal(liftAsk(words).unsure, undefined, words)
  assert.deepEqual(liftAsk('present in 3D, no motion'), { want: 'calm' })
})
// Every wish with every no: a no to something else leaves the wish as it is, a no to 3D itself never lets it turn 3D on.
const WISHES = ['3D', 'make it 3D', 'show it in 3D', 'put this in 3D', 'put step 3 in 3D', 'present this in 3D please', 'all steps in 3D', 'in 3D please', 'mach es 3D', 'zeig es in 3D', 'bitte in 3D zeigen', 'Schritt 3 in 3D zeigen']
const TO_OTHERS = [
  ...["don't change my words", 'dont change my words', "don't touch the colors", "please don't change the text", 'do not move my notes', "don't lose my captions", "don't change anything else", "I don't want the colors to change", 'the words should not change', "my notes shouldn't move", 'never change the captions', 'no new colors', 'no music',
    "don't change the words, the colors or the layout"].flatMap((no) => [`, ${no}`, ` but ${no}`, `, but ${no}`, `. ${no}`, ` and ${no}`]),
  ' without changing the words', ' without touching my notes', ', without moving anything', ' but not too fast', ', not too dark', ', not so wild', " but don't make it too steep",
  ' aber ändere meine Worte nicht', ', ändere den Text nicht', ', fass die Farben nicht an', ' ohne den Text zu ändern', ', ohne die Farben zu ändern', ', aber verschieb meine Notizen nicht', ', aber nicht zu schnell', ' aber nicht so dunkel', ', aber keine neuen Farben', ' und ändere sonst nichts am Text',
]
const TO_3D = [
  ...['no', 'no thanks', 'nope', 'not now', 'not here', 'not yet', 'not on step 2', 'not the opening', "don't", "don't do it", "don't touch the opening", "I don't like it", "I can't read it", 'nobody can read it', 'never mind', 'no way', 'not good', 'not needed', 'not the notes', 'nein', 'nein danke', 'nicht jetzt', 'nicht hier', 'lieber nicht', 'nicht die Eröffnung', 'ändere das nicht',
    // an everyday no; 3D by another word; a step by another name, so that not all of it is meant; and whatever is not known (talk-reader, 2026-12-28)
    'not so much', 'not so fast', 'not so cool', 'not very cool', 'nicht so viel', "I don't want the extra dimension added", "please don't add that effect", "don't add depth", 'no effects', 'no change', "don't change how it looks now", "don't change the flat look", "don't change the view", "don't change the perspective",
    'die Ansicht nicht ändern', 'ohne die Tiefe hinzuzufügen', 'keine neuen Effekte', "don't touch the intro", "don't change the introduction", "don't change the title slide", "don't touch the budget slide", "don't change the pricing step", "don't change the conclusion", "don't change slides two and five", "don't change the last two slides",
    "don't change the middle part", "don't touch the title", 'without changing the closing slide', "don't change the words or the opening", "don't change the text on step 2", 'die Einleitung nicht ändern', 'die Kostenfolie nicht anfassen', 'den Titel nicht anfassen', 'das Fazit nicht verändern', "I don't want to lose my audience", 'never add gimmicks', 'keine weiteren Experimente'].flatMap((no) => [`? ${no}`, `, ${no}`, ` but ${no}`, `. ${no}`]),
]
test('a no to the words, the colors or the pace leaves a wish for 3D what it is, in English and in German; a no to 3D itself never turns it on', () => {
  let counted = 0
  for (const presenting of [true, false]) for (const wish of WISHES) {
    const alone = liftAsk(wish, { presenting })
    if (presenting) assert.equal(alone?.want, 'on', wish)
    for (const no of TO_OTHERS) {
      const words = wish + no, { left: _left, ...ask } = liftAsk(words, { presenting }) ?? { none: true }
      assert.deepEqual(ask, alone ?? { none: true }, words); counted += 1
      if (presenting) assert.equal(ask.unsure, undefined, words)
    }
    for (const no of TO_3D) {
      const words = wish + no, ask = liftAsk(words, { presenting }) ?? (presenting ? liftUnsure(words) : null)
      assert.ok(!ask || ask.want !== 'on' || ask.unsure, `${words}: ${JSON.stringify(ask)}`); counted += 1
      if (presenting) assert.ok(ask, `${words}: asked back, never a new plan`)
    }
  }
  // 3D changes nothing on the slate, so a no to any change leaves the wish too
  for (const words of ["show it in 3D, don't change anything", 'show it in 3D, no changes', 'show it in 3D, no changes please', 'zeig es in 3D, bitte nichts ändern']) assert.deepEqual(liftAsk(words), { want: 'on' }, words)
  assert.equal(counted, 2 * WISHES.length * (TO_OTHERS.length + TO_3D.length))
  // a no at the front that reaches over an "or" or a list to 3D is a no to 3D too (talk-reader, 2026-12-28)
  for (const words of ['No music or 3D', "Don't add pictures, music or 3D", "Don't add music, 3D", 'No new pictures or 3D', "Don't change the colors or put it in 3D", 'Never change my words or put this in 3D', "Please don't change the style or make it 3D", "Don't add music and 3D", 'Keine neue Musik oder 3D', 'Bitte den Text nicht ändern oder in 3D zeigen'])
    for (const presenting of [true, false]) { const ask = liftAsk(words, { presenting }); assert.ok(!ask || ask.want !== 'on' || ask.unsure, `${words}: ${JSON.stringify(ask)}`) }
  for (const words of ["Don't change my words, but show it in 3D", "Don't change my words, just put it in 3D"]) assert.deepEqual(liftAsk(words), { want: 'on' }, words)
  // (3D itself in question, whatever the no is about)
  for (const words of ["3D? don't change my words", 'show it in 3D? not too fast']) assert.equal((liftAsk(words, { presenting: true }) ?? liftUnsure(words)).unsure, true, words)
  // the no first, a no to both, and what this does not do is said
  for (const words of ["don't change my words, just make it 3D", 'without changing the text, show it in 3D']) assert.deepEqual(liftAsk(words), { want: 'on' }, words)
  for (const words of ["don't put it in 3D and don't change my words", "turn 3D off but don't change my words", 'nicht in 3D', 'kein 3D bitte', 'ohne 3D', 'zeig es nicht in 3D', 'schalte 3D aus', 'mach 3D aus']) assert.deepEqual(liftAsk(words), { want: 'off' }, words)
  assert.deepEqual(liftAsk('make it 3D but not too fast'), { want: 'on', left: ['not too fast'] })
  // and 3D that a presentation is about stays its topic
  for (const words of ["make a presentation about 3D printing but don't use long words", "our 3D printer, don't change the colors", 'eine Präsentation über 3D-Drucker, aber ändere die Farben nicht', 'wir haben keinen 3D-Drucker'])
    for (const presenting of [true, false]) assert.equal(liftAsk(words, { presenting }), null, words)
})
test('asked back in the chat: one short question, and nothing is run', () => {
  for (const words of ASKS_BACK) {
    const match = matchSharePresent(words, { solids: true, live: true })
    assert.equal(match?.intent, 'present.lift', words)
    const card = openCard(match, { shareId: 'abc', session: { live: { step: 2 } } })
    assert.deepEqual([card.autoRun, card.done, card.title], [undefined, true, '3D or not?'], words)
    assert.match(card.words, /^Should this be in 3D or not\?/, words)
  }
})
