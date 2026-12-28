// How a step is seen in 3D, asked for in plain words (scene-ask.mjs through lift-ask.mjs), and what it makes of a deck
// (liftApply.mjs): the words of the editor's controls, what is no ask at all, and one sentence back for each.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { liftAsk } from '../web/app/imports/api/common/lift-ask.mjs'
import { placed, sayWhich } from '../web/app/imports/api/common/step-words.mjs'
import { sceneWrites, undoOf, withLifts, withScenes } from '../web/app/imports/api/common/presentation-lift.mjs'
import { applyLift, applyLiftHere } from '../web/app/imports/ui/components/presentations/liftApply.mjs'
import { matchSharePresent, stepNotes } from '../web/app/imports/api/common/chat-intents/share-present.mjs'
import { openCard, settle } from '../web/app/imports/api/common/chat-intents/share-present-cards.mjs'
import { unsafeKeyPath } from '../web/app/server/common/document-keys.mjs'
import { FIXTURES } from './lift-fixtures.mjs'

const flat = (one) => ({ ...one, deck: { ...one.deck, steps: one.deck.steps.map(({ lift: _lift, ...step }) => step) } })

const scene = (step, more) => ({ want: 'scene', ...(step !== null && { step }), ...more })
const ANYWHERE = [
  ['show step 4 in 3D', { want: 'on', step: 4 }], ['step 2 flat', { want: 'off', step: 2 }],
  ['show step 3 from the left', scene(3, { set: { turn: -32, tilt: 42 } })], ['show step 3 from the right', scene(3, { set: { turn: 32, tilt: 42 } })],
  ['step 3 from the front', scene(3, { set: { turn: 0, tilt: 38 } })], ['step 3 straight on', scene(3, { set: { turn: 0, tilt: 38 } })],
  ['show step 3 from behind', scene(3, { set: { turn: 180, tilt: 46 } })], ['low angle on step 5', scene(5, { set: { turn: -16, tilt: 68, lens: 0.8 } })],
  ['lean step 3 back more', scene(3, { by: { tilt: 15 } })], ['look down on step 3', scene(3, { set: { tilt: 20 } })],
  ['closer on step 3', scene(3, { by: { near: 1.25 } })], ['further away on step 3', scene(3, { by: { near: 0.8 } })],
  ['turn the scene of step 3 40 degrees to the left', scene(3, { set: { turn: -40 } })],
  ['daylight on step 3', scene(3, { set: { look: 'day' } })], ['darker light on step 3', scene(3, { set: { look: 'night' } })],
  ['light step 3 from the left', scene(3, { set: { light: { from: 180 } } })], ['light from the upper right on step 3', scene(3, { set: { light: { from: 45 } } })],
  ['long shadows', scene(null, { set: { light: { high: 25 } } })], ['light from above', scene(null, { set: { light: { high: 86 } } })],
  ['softer shadows', scene(null, { set: { light: { strength: 0.5 } } })], ['stronger light on step 3', scene(3, { set: { light: { strength: 1.6 } } })],
  ['warmer light', scene(null, { set: { light: { warmth: 0.5 } } })], ['cooler light on step 2', scene(2, { set: { light: { warmth: -0.5 } } })],
  ['put stars behind step 4', scene(4, { set: { space: { name: 'stars' } } })], ['drafting paper behind all 3D steps', scene(null, { all: true, set: { space: { name: 'drafting' } } })],
  ['dark blue background behind step 3 in 3D', scene(3, { set: { space: { color: '#0f2a5f' } } })],
  ['the slate\'s own background again on step 3', scene(3, { unset: ['space'] })],
  ['glide slowly to step 4', scene(4, { set: { glide: { ms: 2600 } } })], ['take 4 seconds to get to step 4', scene(4, { set: { glide: { ms: 4000 } } })],
  ['cut to step 5', scene(5, { set: { glide: { cut: true } } })], ['swoop into step 6', scene(6, { set: { glide: { feel: 'swoop' } } })],
  ['glide to step 5 again', scene(5, { unset: ['glide'] })],
  ['use step 3\'s scene on steps 5 and 6', { want: 'copy', step: 3, to: [5, 6] }], ['use the angle of step 3 on step 5', { want: 'copy', step: 3, to: [5], only: 'angle' }],
  ['same light on every step', { want: 'copy', only: 'light' }], ['add another scene after step 3', { want: 'add', step: 3 }],
  ['step 3 back to automatic', { want: 'auto', step: 3 }], ['all scenes automatic', { want: 'auto', all: true }],
]
/** Said to the presentation on screen: its step, with nothing more said. */
const PRESENTING = [
  ['closer', scene(null, { by: { near: 1.25 } })], ['turn a bit more to the left', scene(null, { by: { turn: -15 } })], ['turn it 40 degrees to the right', scene(null, { set: { turn: 40 } })],
  ['warmer', scene(null, { set: { light: { warmth: 0.5 } } })], ['stars behind it', scene(null, { set: { space: { name: 'stars' } } })], ['dark blue background', scene(null, { set: { space: { color: '#0f2a5f' } } })], ['dark blue background colour', scene(null, { set: { space: { color: '#0f2a5f' } } })],
  ['background from navy to purple', scene(null, { set: { space: { gradient: { type: 'linear', colors: ['#0b1f4d', '#7e22ce'], angle: 180 } } } })],
  ['move the picture a little to the right', scene(null, { by: { x: 0.1 } })], ['from behind', scene(null, { set: { turn: 180, tilt: 46 } })],
]
/** Which way, and the light by itself: "make it darker" is about the picture, "make it brighter and shorter" is about the words. */
const WAYS = [
  ['tilt it up', scene(null, { by: { tilt: 15 } })], ['tilt it down', scene(null, { by: { tilt: -15 } })], ['tilt the camera up', scene(null, { by: { tilt: 15 } })], ['tilt the camera down', scene(null, { by: { tilt: -15 } })],
  ...['make it darker', 'make this darker', 'make it a bit darker', 'make this step darker'].map((words) => [words, scene(null, { set: { look: 'night' } })]),
  ...['make it brighter', 'make this brighter', 'make it much brighter now'].map((words) => [words, scene(null, { set: { look: 'day' } })]),
]
test('tilt has two ways, and make it darker or brighter changes the light at once', () => {
  for (const [words, ask] of WAYS) for (const said of [words, `Please ${words}.`]) { const { here: _here, ...read } = liftAsk(said, { presenting: true }) ?? {}; assert.deepEqual(read, ask, said) }
  for (const words of ['make it simpler and brighter', 'make it darker and more serious', 'make the ending brighter', 'make the title darker', 'make our future brighter', 'make it brighter than the last one']) assert.equal(liftAsk(words, { presenting: true })?.want, undefined, words)
  // on the canvas they are about a note, or about nothing on the screen
  for (const words of ['make it darker', 'make it brighter']) assert.equal(liftAsk(words), null, words)
})
/** What the same box takes about the talk itself: every one of these was once taken for its camera or its light. */
const TALK = ['cut to 3 slides', 'cut to 5 slides', 'cut to 3 steps', 'cut it to five steps', 'cut to the chase', 'make it cooler', 'make it warmer', 'make it cool', 'make this warmer and friendlier', 'a warmer tone', 'warm welcome first', 'cold open',
  'give each step a cooler title', 'make the last step warmer', 'make all slides warmer', 'lean more on the numbers', 'lean into the story', 'lean into it', 'start from the front', 'start from the back', 'start from the left', 'turn the story around', 'add a second view of the data',
  'add a new angle for investors', 'add an angle about cost', 'move the summary up', 'move this step up', 'move it up', 'slide down the list', 'move the last step to the front', 'zoom in on the numbers', 'put the stars of the show first', 'make the light notes darker',
  'take 10 seconds to get to the point', 'make it deeper', 'make it sharper', 'make it shorter', 'make it softer', 'softer words', 'stronger opening', 'a stronger ending in the light of the results', 'closer to our brand', 'get closer to the customer', 'bring it closer to home',
  'show the space between teams', 'more space between notes', 'shift the focus to the left column', 'read it from left to right', 'make the look warmer', 'a dark theme', 'a day in the life', 'spin it as a success story', 'rotate the speakers',
  'swing back to the intro at the end', 'go slower', 'use the same background on every note', 'softer light bulbs', 'long shadows on the wall in the drawing', 'lean process on step 3', 'glide path to step 4', 'show step 3 from the back of the room', 'give this step a cool name']
/** The same words on the canvas once this chat has been about the talk, and no note is called "Step 3". */
const OURS = [
  ['turn step 3 to the left', scene(3, { by: { turn: -15 } })], ['turn step 3 40 degrees to the left', scene(3, { set: { turn: -40 } })], ['make step 3 warmer', scene(3, { set: { light: { warmth: 0.5 } } })], ['move step 3 closer', scene(3, { by: { near: 1.25 } })],
  ['tilt step 3', scene(3, { by: { tilt: 15 } })], ['dark blue background on step 3', scene(3, { set: { space: { color: '#0f2a5f' } } })], ['move step 3 a little to the right', scene(3, { by: { x: 0.1 } })],
]
/** On the canvas these are about notes, a topic, or something else. */
const NOT = [
  'our 3D printer', 'make a presentation about light from the left', 'turn step 3 into a heading', 'turn step 3 to the left', 'move step 3 to the right', 'move step 3 closer to step 4',
  'dark blue background', 'dark blue background on step 3', 'make step 3 warmer', 'stars', 'draw a sun behind the house', 'make the text lighter', 'add a step after step 3', 'add a scene',
  'a mind map about shadows', 'use step 3 as the title', 'delete step 3', 'a chart of light and shadow', 'explain step 3', 'cut the text to one line', 'take 4 seconds', 'closer', 'swoop',
]

/** What people say about the light and the angle of the step on screen, in the order they say it. */
const light = (fields) => ({ set: { light: fields } })
const PLAIN = [
  ['make the light softer', scene(null, light({ strength: 0.5 }))], ['make the shadows a bit softer', scene(null, light({ strength: 0.5 }))], ['soften the shadows', scene(null, light({ strength: 0.5 }))],
  ['make the light stronger on step 3', scene(3, light({ strength: 1.6 }))], ['darker shadows', scene(null, light({ strength: 1.6 }))], ['make the shadows darker', scene(null, light({ strength: 1.6 }))],
  ['make the shadows longer', scene(null, light({ high: 25 }))], ['make the shadows a lot longer', scene(null, light({ high: 25 }))], ['shorter shadows', scene(null, light({ high: 75 }))], ['make the shadows shorter', scene(null, light({ high: 75 }))],
  ['make the shadows longer and softer', scene(null, light({ high: 25, strength: 0.5 }))], ['longer and softer shadows', scene(null, light({ high: 25, strength: 0.5 }))], ['softer, longer shadows', scene(null, light({ high: 25, strength: 0.5 }))],
  ['lower the sun', scene(null, light({ high: 25 }))], ['move the light higher', scene(null, light({ high: 75 }))],
  ['move the sun to the left', scene(null, light({ from: 180 }))], ['move the light a bit more to the right', scene(null, light({ from: 0 }))], ['put the sun on the left of step 2', scene(2, light({ from: 180 }))], ['put the light behind it', scene(null, light({ from: 90 }))],
  ['turn off the shadows', scene(null, light({ strength: 0 }))], ['turn the shadows off', scene(null, light({ strength: 0 }))], ['remove the shadows on step 3', scene(3, light({ strength: 0 }))], ['turn off the shadows in 3D', scene(null, light({ strength: 0 }))],
  ['turn the shadows back on', scene(null, { unset: ['light.strength'] })],
  ['golden light', scene(null, light({ warmth: 0.8 }))], ['make the light golden', scene(null, light({ warmth: 0.8 }))], ['golden hour', scene(null, light({ high: 25, warmth: 0.8 }))],
  ['make it night', scene(null, { set: { look: 'night' } })], ['make step 3 night', scene(3, { set: { look: 'night' } })], ['turn it into evening', scene(null, { set: { look: 'dusk' } })], ['make it daytime', scene(null, { set: { look: 'day' } })], ['turn off the lights', scene(null, { set: { look: 'night' } })],
  ['make the light brighter', scene(null, { set: { look: 'day' } })], ['make the light warmer', scene(null, light({ warmth: 0.5 }))],
  ['from above', scene(null, { set: { tilt: 20 } })], ['show it from the side', scene(null, { set: { turn: -60, tilt: 60 } })], ['lower the camera', scene(null, { set: { turn: -16, tilt: 68, lens: 0.8 } })],
]
/** Two wishes, and more, in one sentence. */
const TWO = [
  ['show step 2 from behind and light it from the left', scene(2, { set: { turn: 180, tilt: 46, light: { from: 180 } } })],
  ['light it from the left and show step 2 from behind', scene(2, { set: { light: { from: 180 }, turn: 180, tilt: 46 } })],
  ['show it from the left with light from the right', scene(null, { set: { turn: -32, tilt: 42, light: { from: 0 } } })],
  ['make it night and put stars behind it', scene(null, { set: { look: 'night', space: { name: 'stars' } } })],
  ['turn it a bit to the left, make the shadows longer and make the light golden', scene(null, { by: { turn: -7.5 }, set: { light: { high: 25, warmth: 0.8 } } })],
  ['Move the sun to the left. Make the light softer.', scene(null, light({ from: 180, strength: 0.5 }))],
  ['show step 2 in 3D and light it from the left', scene(2, light({ from: 180 }))],
  ['present it in 3D and make the shadows softer', scene(null, { ...light({ strength: 0.5 }), all: true })],
  // a look and a side, and the pace of a turn: once the look and the pace went without a word
  ['sunset light from the right', scene(null, { set: { look: 'dusk', light: { from: 0 } } })], ['light it from the left like a spotlight', scene(null, { set: { look: 'night', light: { from: 180 } } })],
  ['sunlight from the right', scene(null, light({ from: 0 }))], ['daylight from above on step 3', scene(3, { set: { look: 'day', light: { high: 86 } } })], ['warm evening light from the left', scene(null, { set: { look: 'dusk', light: { from: 180, warmth: 0.5 } } })],
  ['spin it around slowly', scene(null, { set: { turn: 180, glide: { ms: 2600 } } })], ['turn it slowly to the left', scene(null, { by: { turn: -15 }, set: { glide: { ms: 2600 } } })],
  ['quickly move closer', scene(null, { by: { near: 1.25 }, set: { glide: { ms: 800 } } })], ['show step 2 from behind in 4 seconds', scene(2, { set: { turn: 180, tilt: 46, glide: { ms: 4000 } } })],
  ['make a background of blue, purple and pink', scene(null, { set: { space: { gradient: { type: 'linear', colors: ['#2563eb', '#7e22ce', '#db2777'], angle: 180 } } } })],
]
/** Some of it cannot be done, and is named. */
const HALF = [
  ['show step 2 from behind and make the shadows green', scene(2, { set: { turn: 180, tilt: 46 }, left: ['make the shadows green'] })],
  ['show step 2 from behind and light step 3 from the left', scene(2, { set: { turn: 180, tilt: 46 }, left: ['light step 3 from the left'] })],
  ['light it from the left and light it from the right', scene(null, { ...light({ from: 180 }), left: ['light it from the right'] })],
  ['make the light softer and make the light stronger', scene(null, { ...light({ strength: 0.5 }), left: ['make the light stronger'] })],
  ['make step 2 flat and light step 3 from the left', { want: 'off', step: 2, left: ['light step 3 from the left'] }],
]
/** Of the talk, in the words of a scene. */
const STILL_TALK = ['make the talk longer and stronger', 'make the light notes softer', 'make the night shift longer', 'make it longer', 'make it night owls first', 'turn off the comments', 'a golden rule for step 3', 'golden', 'make the deck golden', 'make it shorter and warmer', 'make it brighter and softer',
  'bring back the story', 'the sun in the drawing to the left', 'take step 3 off', 'raise the numbers', 'move the sun note to the left', 'the light side of the story', 'end on a high', 'make the shadow cabinet longer', 'at the end of the day']

test('every control of the editor in words', () => {
  for (const [words, ask] of ANYWHERE) assert.deepEqual(liftAsk(words), ask, words)
  for (const [words, ask] of [...PRESENTING, ...ANYWHERE]) assert.deepEqual(liftAsk(words, { presenting: true }), ask, `${words} (presenting)`)
  assert.ok(ANYWHERE.length + PRESENTING.length + NOT.length >= 40)
})

test('and what is no ask for a scene goes on to the drawing', () => {
  for (const words of [...NOT, ...TALK]) assert.equal(liftAsk(words), null, words)
})

test('the presenter\'s box leaves alone what the talk says', () => {
  for (const words of [...TALK, ...STILL_TALK]) for (const said of [words, `${words}.`, `Please ${words}`]) assert.equal(liftAsk(said, { presenting: true }), null, said)
})

test('"step 3" on the canvas is the talk\'s once the chat is about it and no note is called that', () => {
  const stepIsNote = stepNotes({ talk: true }, ['Step 1: Plan', 'Order'])
  for (const [words, ask] of OURS) {
    assert.equal(liftAsk(words), null, words)
    assert.deepEqual(liftAsk(words, { stepIsNote }), ask, words)
    assert.equal(liftAsk(words, { stepIsNote: stepNotes({ talk: true }, ['Step 3']) }), null, `${words}, with a note called that`)
    assert.deepEqual(matchSharePresent(words, { solids: true, stepIsNote })?.params.ask, ask)
  }
  assert.equal(stepNotes({}, []), null); assert.equal(stepNotes({ talk: true }, null), null)
  for (const words of ['turn step 3 into a heading', 'move step 3 closer to step 4', 'use step 3 as the title', 'delete step 3', ...TALK]) assert.equal(liftAsk(words, { stepIsNote }), null, words)
  const session = {}
  const card = settle({ data: { shareId: 's' } }, 'presentations.setLift', { words: 'Step 2: warmer light.', in3d: [1], back: [undoOf({}, { step: 1, notes: 'a', set: { light: { warmth: 0.5 } } })] }, session)
  assert.equal(session.talk, true)
  // its Undo is a request the server takes, for light too
  assert.equal(unsafeKeyPath(card.buttons.find(({ id }) => id === 'undo').run), null)
})

test('plain wishes about light and angle, and two in one sentence, need no agent', () => {
  const read = (words) => liftAsk(words, { presenting: true })
  for (const [words, ask] of [...PLAIN, ...TWO]) for (const said of [words, `Please ${words[0].toLowerCase()}${words.slice(1)}`]) assert.deepEqual(read(said), ask, said)
  for (const [words, ask] of HALF) assert.deepEqual(read(words), ask, words)
  // on the slate itself a sun, a light or a night may be a note's
  for (const words of ['move the sun to the left', 'make it night', 'golden light on the house', 'turn off the shadows of the notes', 'lower the sun']) assert.equal(liftAsk(words), null, words)
})

test('a sentence that is about the talk too goes to the agent, with the scene for afterwards', () => {
  assert.deepEqual(liftAsk('show step 2 from behind and make the talk shorter', { presenting: true }), scene(2, { set: { turn: 180, tilt: 46 }, more: true }))
  assert.equal(liftAsk('make it warmer and closer', { presenting: true }), null)
  assert.equal(liftAsk('show step 2 from behind and add a slide about light', { presenting: true }), null)
  assert.notEqual(matchSharePresent('show step 2 from behind and make the talk shorter', { solids: true })?.intent, 'present.lift')
  const source = readFileSync(new URL('../web/app/imports/ui/components/PresentSlate.jsx', import.meta.url), 'utf8')
  assert.match(source, /if \(asked && !more && \(asked\.left \|\| \['scene', 'copy', 'add', 'auto', 'undo'\]\.includes\(asked\.want\)/)
})

const start = flat(FIXTURES.system())
const row = { viewpoints: start.deck.steps }
/** The deck after what was asked, by the changes the server writes, held against the page's own. */
const next = (at, done) => {
  const steps = withScenes({ viewpoints: at.deck.steps }, done.scenes).viewpoints
  assert.equal(sceneWrites({ viewpoints: at.deck.steps }, done.scenes).problem, null)
  assert.deepEqual(steps, withLifts({ viewpoints: at.deck.steps }, done.lifts).viewpoints, 'the changes and the whole lifts say the same')
  return { ...at, deck: { ...at.deck, steps } }
}

test('an ask changes its fields on its step and says so', () => {
  const on = next(start, applyLift({ ask: { want: 'on' }, ...start }))
  const at = on.deck.steps.findIndex((s) => s.lift)
  const say = (words, from = on) => { const done = applyLift({ ask: { ...liftAsk(words, { presenting: true }), step: at }, ...from }); assert.equal(done.refused, false, done.say); return done }
  let done = say('from the left')
  assert.equal(done.say, `Step ${at}: from the left.`)
  let now = next(on, done)
  assert.deepEqual(now.deck.steps[at].lift, { ...on.deck.steps[at].lift, turn: -32, tilt: 42, set: true })
  assert.deepEqual(done.scenes.map((s) => s.step), [at])
  done = say('turn a bit more to the left', now); now = next(now, done)
  assert.equal(now.deck.steps[at].lift.turn, -47)
  done = say('closer', now); now = next(now, done)
  assert.equal(now.deck.steps[at].lift.near, 1.25)
  assert.equal(done.say, `Step ${at}: closer.`)
  now = next(now, say('light from the right', now)); now = next(now, say('warmer', now))
  assert.deepEqual(now.deck.steps[at].lift.light, { from: 0, warmth: 0.5 }, 'one part of the light after another')
  now = next(now, say('daylight', now))
  assert.equal(now.deck.steps[at].lift.light, undefined, 'another look brings its own light')
  assert.equal(say('stars behind it', now).say, `Step ${at}: stars behind.`)
  now = next(now, say('stars behind it', now))
  now = next(now, say('the slate\'s own background again', now))
  assert.equal(now.deck.steps[at].lift.space, undefined)
  // flat, and back as it was
  const down = next(now, applyLift({ ask: { want: 'off', step: at }, ...now }))
  assert.deepEqual(next(down, applyLift({ ask: { want: 'on', step: at }, ...down })).deck.steps[at].lift, { ...now.deck.steps[at].lift, chosen: '3d' })
  // automatic again: as the 3D button would have it
  assert.deepEqual(next(now, applyLift({ ask: { want: 'auto', step: at }, ...now })).deck.steps[at].lift, on.deck.steps[at].lift)
})

test('light and space with no step go to every step in 3D, and choose them first where there are none', () => {
  const done = applyLift({ ask: liftAsk('softer shadows'), ...start })
  const plan = applyLift({ ask: { want: 'on' }, ...start })
  assert.deepEqual(done.steps, plan.steps)
  const now = next(start, done)
  for (const step of done.steps) assert.equal(now.deck.steps[step].lift.light.strength, 0.5)
  assert.match(done.say, /^Steps? .*: softer light\.$/)
  assert.match(applyLift({ ask: liftAsk('no shadows'), ...start }).say, /: no shadows\.$/)
})

test('a scene on other steps: its angle, light and space, not its closeness, move or glide', () => {
  const steps = start.deck.steps.map((s, k) => (k === 1 ? { ...s, lift: { move: 'follow', turn: -32, tilt: 42, near: 2, x: 0.3, light: { warmth: 0.4 }, space: { name: 'stars' }, glide: { cut: true }, set: true } } : k === 2 ? { ...s, lift: { move: 'hold', near: 1.5, light: { from: 90 }, off: true } } : s))
  const at = { ...start, deck: { ...start.deck, steps } }
  const done = applyLift({ ask: { want: 'copy', step: 1, to: [2, 3] }, ...at })
  const now = next(at, done)
  assert.deepEqual(now.deck.steps[2].lift, { move: 'hold', turn: -32, tilt: 42, lens: 0.62, near: 1.5, light: { warmth: 0.4 }, space: { name: 'stars' }, set: true, auto: { move: 'hold', near: 1.5, light: { from: 90 } } })
  assert.equal(done.say, 'Steps 2 and 3 have the scene of step 1.')
  assert.deepEqual(applyLift({ ask: { want: 'copy', step: 1, to: [2], only: 'light' }, ...at }).scenes[0].set, { light: { warmth: 0.4 } })
  assert.match(applyLift({ ask: { want: 'copy', step: 0, to: [2] }, ...at }).say, /plays in 2D/)
})

test('what cannot be done gets one sentence', () => {
  const board = [{ x: -9999, y: -9999, width: 20000, height: 20000 }]
  for (const ask of [{ want: 'scene', step: 1, set: { turn: 5 } }, { want: 'add', step: 1 }]) assert.equal(applyLift({ ask, ...start, boards: board }).say, 'Step 1 plays on a board, which stays in 2D.')
  assert.match(applyLift({ ask: { want: 'scene', step: 80, set: { turn: 5 } }, ...start }).say, /^The last step is step \d+\.$/)
  assert.match(applyLift({ ask: { want: 'scene', set: { turn: 5 } }, ...start }).say, /Say which step/)
  assert.match(applyLift({ ask: { want: 'copy' }, ...start }).say, /Say which step/)
  assert.equal(applyLift({ ask: { want: 'add', step: 1 }, ...start }).add.step, 1)
  // to the presentation on screen, the step it is on
  assert.equal(applyLiftHere({ ask: liftAsk('from behind', { presenting: true }), here: 1, ...start }).scenes[0].step, 1)
  assert.ok(applyLiftHere({ ask: { want: 'auto', all: true }, here: 1, ...start }).say.startsWith('All scenes'))
  assert.equal(row.viewpoints.length, start.deck.steps.length)
})

test('the answer names everything that was done, and what was not', () => {
  const say = (words, here = 1) => applyLiftHere({ ask: liftAsk(words, { presenting: true }), here, ...start }).say
  assert.equal(say('show step 1 from behind and light it from the left'), 'Step 1 is in 3D now: from behind, light from the left.')
  assert.equal(say('show step 1 from behind and make the shadows green'), 'Step 1 is in 3D now: from behind. Not done: "make the shadows green".')
  assert.equal(say('make it night, move the sun to the right and make the shadows longer'), 'Step 1 is in 3D now: night light, light from the right, long shadows.')
  assert.equal(say('golden light and shorter shadows'), 'Step 1 is in 3D now: short shadows, golden light.')
  assert.equal(say('turn off the shadows'), 'Step 1 is in 3D now: no shadows.')
  assert.equal(say('sunset light from the right'), 'Step 1 is in 3D now: dusk light, light from the right.')
  assert.equal(say('spin it around slowly'), 'Step 1 is in 3D now: from behind, glides in for 2.6 seconds.')
  assert.equal(say('turn the shadows back on'), 'Step 1 is in 3D now: shadows again.')
  assert.equal(say('step 80 from behind and make the shadows green').includes('Not done'), false, 'nothing was done at all')
  for (const [words] of [...PLAIN, ...TWO]) assert.doesNotMatch(say(words), /: changed|undefined/, words)
  // in Ask Slatebox too: the request holds only what the server takes, and the card says the rest
  const session = {}, match = matchSharePresent('show step 1 from behind and make the shadows green', { solids: true })
  const card = openCard(match, { shareId: 's', session })
  assert.deepEqual(card.autoRun.input, { shareId: 's', want: 'scene', step: 1, set: { turn: 180, tilt: 46 } })
  assert.equal(settle(card, 'presentations.setLift', { words: 'Step 1: from behind.', in3d: [1], changed: true }, session).words, 'Step 1: from behind. Not done: "make the shadows green".')
})

test('ordinary words about the step on the screen: "here", "this one", "the step before", "undo"', () => {
  const copy = (more) => ({ want: 'copy', ...more }), before = { here: true, like: -1 }
  for (const [words, want] of [
    ['turn it more to the left here', scene(null, { by: { turn: -15 } })], ['a bit more to the left', scene(null, { by: { turn: -7.5 } })], ['rotate it 20 degrees to the right here', scene(null, { set: { turn: 20 } })],
    ['evening light on this one', scene(null, { set: { look: 'dusk' } })], ['evening light here', scene(null, { set: { look: 'dusk' } })], ['make this one evening', scene(null, { set: { look: 'dusk' } })],
    ['make it warmer here', scene(null, { set: { light: { warmth: 0.5 } } })], ['closer here', scene(null, { by: { near: 1.25 } })], ['dark blue background here', scene(null, { set: { space: { color: '#0f2a5f' } } })], ['no shadows here', scene(null, { set: { light: { strength: 0 } } })],
    ['take 3 seconds to get here', scene(null, { set: { glide: { ms: 3000 } } })], ['slower move to this step', scene(null, { set: { glide: { ms: 2600 } } })], ['add another scene here', { want: 'add' }],
    ...['same angle as the step before', 'same camera angle as the previous step', 'use the angle of the step before', 'the same angle as the step before this one', 'use the previous step\'s angle here', 'give this step the same angle as the one before'].map((words) => [words, copy({ ...before, only: 'angle' })]),
    ['same light as the previous one', copy({ ...before, only: 'light' })], ['same scene as before', copy(before)], ['same angle and light as the step before', copy(before)], ['same background as step 1 here', copy({ step: 1, here: true, only: 'space' })],
    ['same angle on step 3 as on step 2', copy({ step: 2, to: [3], only: 'angle' })], ['copy the angle of step 2 to step 5', copy({ step: 2, to: [5], only: 'angle' })],
    ['use this scene on the next step', copy({ here: true, next: 1 })], ['use this angle on steps 3 and 5', copy({ to: [3, 5], only: 'angle' })], ['use this angle on every step', copy({ only: 'angle' })],
    ['undo', { want: 'undo' }], ['Undo that please', { want: 'undo' }], ['take that back', { want: 'undo' }],
    // what the talk says is the agent's
    ...['same story as the step before', 'use the numbers from the previous step', 'undo the merger on step 3', 'start here', 'same as last time', 'a warmer tone here'].map((words) => [words, null]),
  ]) assert.deepEqual(liftAsk(words, { presenting: true }), want, words)
  // on the canvas "here" and "this one" may be a note: only what is said of a light is read there
  for (const words of ['closer here', 'turn it more to the left here', 'same angle as the step before', 'make this one evening', 'undo', 'dark blue background here']) assert.equal(liftAsk(words), null, words)
  assert.deepEqual(liftAsk('evening light on this one'), { want: 'scene', set: { look: 'dusk' }, here: true })
  // which steps that is, told from the one on the screen
  assert.deepEqual(placed(liftAsk('same angle as the step before', { presenting: true }), 3), { want: 'copy', step: 2, to: [3], only: 'angle' })
  assert.deepEqual(placed(liftAsk('use this scene on the next step', { presenting: true }), 3), { want: 'copy', step: 3, to: [4] })
  assert.deepEqual(placed(liftAsk('same light as step 1 here', { presenting: true }), 3), { want: 'copy', step: 1, to: [3], only: 'light' })
  assert.equal(placed(liftAsk('same light as step 1 here'), -1), null)
  assert.match(sayWhich({ want: 'copy' }), /Nothing was changed\.$/)
})

test('in a chat that leads the presentation the same words are about the step everyone sees', () => {
  const ask = (text, leading = true) => matchSharePresent(text, { solids: true, live: true, rooms: true, leading })?.params.ask ?? null
  assert.deepEqual(ask('turn it more to the left here'), { want: 'scene', by: { turn: -15 }, here: true })
  assert.deepEqual(placed(ask('use this angle on every step'), 2), { want: 'copy', only: 'angle', step: 2 })
  assert.deepEqual(placed(ask('back to automatic'), 2), { want: 'auto', step: 2 })
  assert.deepEqual(ask('make step 3 flat'), { want: 'off', step: 3 })
  for (const words of ['undo', 'draw a cat']) assert.equal(ask(words), null, words)
  assert.equal(ask('turn it more to the left here', false), null)
})

test('a light said in words does something on a dark slate too: Dusk and Night bring their own there, and the answer says the light alone', () => {
  const steps = [0, 1, 2].map((k) => ({ id: `d${k}`, layout: 'group', nodeIds: [`n${k}`], narrative: `W ${k}`, box: { x: k * 300, y: 0, width: 200, height: 80 }, ...(k && { lift: { move: 'rise', light: { from: 10 } } }) }))
  const on = (color, ask) => applyLift({ ask, deck: { steps }, slate: { options: { containerStyle: { backgroundColor: color } }, nodes: [] } })
  for (const want of [{ want: 'scene', step: 1, set: { look: 'dusk' } }, { want: 'look', step: 1, look: 'dusk' }]) {
    const dark = on('#0b1020', want), pale = on('#ffffff', want), lift = dark.lifts[0].lift
    assert.equal(dark.say, pale.say)
    assert.ok(lift.look === 'dusk' && lift.light.warmth > 0.5 && lift.light.from === 200, JSON.stringify(lift))
    assert.equal(pale.lifts[0].lift.light, undefined)
  }
  assert.ok(on('#0b1020', { want: 'look', look: 'night' }).lifts.every(({ lift }) => lift.light.warmth < 0))
  assert.deepEqual(on('#0b1020', { want: 'scene', step: 1, set: { look: 'dusk', light: { from: 90 } } }).lifts[0].lift.light, { from: 90 }, 'a light said with it is the one')
})

test('"the same as step 2" reads step 2 and changes the step named before it, never the other way round', () => {
  const copy = (step, to, only) => ({ want: 'copy', step, to, ...(only && { only }) })
  for (const [words, want] of [
    ['make the background of step 3 the same as step 2', copy(2, [3], 'space')], ['make the light of step 3 the same as step 2', copy(2, [3], 'light')],
    ['make the angle of step 3 the same as step 2', copy(2, [3], 'angle')], ['make the camera of step 3 the same as step 2', copy(2, [3], 'angle')],
    ['make the background of step 3 like step 2', copy(2, [3], 'space')], ['the light of step 4 should be the same as step 1', copy(1, [4], 'light')],
    ['set the light of step 4 like step 1', copy(1, [4], 'light')], ['give step 3 the same angle as step 2', copy(2, [3], 'angle')],
    ['same background on step 3 as on step 2', copy(2, [3], 'space')], ['make the scene of step 5 the same as step 2', copy(2, [5])],
    ['make the background of the opening the same as step 2', copy(2, [0], 'space')], ['make the light of step 3 the same as the opening', copy(0, [3], 'light')],
    ['make step 3 the same as step 2', copy(2, [3])], ['make step 3 look like step 2', copy(2, [3])], ['make the opening the same as step 2', copy(2, [0])],
    ['copy the angle of step 2 to step 3', copy(2, [3], 'angle')], ['use the light of step 1 on steps 3 and 4', copy(1, [3, 4], 'light')],
    // of the step on the screen: the fifth
    ['like step 2', copy(2, [5])], ['make this like step 2', copy(2, [5])], ['make the light like step 2', copy(2, [5], 'light')], ['same background as step 2', copy(2, [5], 'space')],
    ['the same as the step before', copy(4, [5])], ['make the light of step 3 the same as the step before', copy(4, [3], 'light')],
  ]) assert.deepEqual(placed(liftAsk(words, { presenting: true }), 5), want, words)
  // the canvas chat, where only words of a talk's scene are read, changes the same step
  assert.deepEqual(matchSharePresent('make the background of step 3 the same as step 2', { solids: true, live: true, rooms: true })?.params.ask, copy(2, [3], 'space'))
  // on the page: step 2 keeps what it has
  const steps = [0, 1, 2, 3].map((k) => ({ id: `d${k}`, layout: 'group', nodeIds: [`n${k}`], narrative: `W ${k}`, box: { x: k * 300, y: 0, width: 200, height: 80 }, ...(k && { lift: { move: 'rise', ...(k === 2 && { space: { name: 'stars' }, set: true }) } }) }))
  const { scenes } = applyLift({ ask: placed(liftAsk('make the background of step 3 the same as step 2', { presenting: true }), 1), deck: { steps }, slate: { options: {}, nodes: [] } })
  assert.deepEqual(scenes.map(({ step }) => step), [3])
})
