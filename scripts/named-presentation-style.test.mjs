// A style a person names in their words is the style their presentation has, whatever the planner answers (owner's test
// 2026-12-23: "Make a presentation in the neon style" was stored as Sketchbook). Every way in, all eight styles, with a
// model that always answers another style: Ask Slatebox on a slate and on an empty one, and an agent's
// create_presentation with a `style`.
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { readFileSync } from 'node:fs'
import { meteor } from './meteor-stubs.mjs'
import { STYLES, STYLE_IDS } from '../web/app/imports/ui/components/presentations/presentationStyles.mjs'
import { STYLE_NAMES, styleAsked, styleSentence } from '../web/app/imports/api/common/presentation-style-words.mjs'
import { matchSharePresent } from '../web/app/imports/api/common/chat-intents/share-present.mjs'
import { goalMessage, makeRequest } from '../web/app/imports/api/common/start-goals.mjs'
import { createConversation } from './chat-transcripts/share-present-harness.mjs'

const answers = []
let sent = []
meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
meteor.mock('server/common/s3Utils', { putS3Object: async () => {}, deleteS3Object() {}, listS3Keys() {}, readS3Object() {}, s3ObjectExists() {}, createCloudFrontInvalidation() {} })
meteor.mock('server/ai-control', { snapshotHolder: { current: () => null } })
meteor.mock('server/common/photo-clean', { cleanPhoto: async (bytes) => ({ bytes, type: 'image/png', ext: 'png', width: 10, height: 10 }) })
meteor.mock('server/methods/ai/req', { default: async (opts) => { sent.push(opts); return answers.shift() ?? { abort: true, abortMessage: 'no more answers' } } })
meteor.mock('server/methods/ai/ai-settings', { auxCredential: async () => null, resolveRequestConnection: async () => null, surfaceOffFor: async () => null, guardedFetch: () => fetch })
meteor.Meteor.settings = { public: { env: 'dev' }, aws: { imageBucket: 'pictures', cloudUrl: 'https://files.example' } }
const { createPresentationFor } = await import('../web/app/server/methods/presentations.js')
const { db } = meteor
const quiet = async (fn) => { const { log, error, warn } = console; console.log = console.error = console.warn = () => {}; try { return await fn() } finally { Object.assign(console, { log, error, warn }) } }

const note = (id, text, x, y, to = []) => ({ options: { id, text, xPos: x, yPos: y, width: 160, height: 80 }, relationships: { associations: to.map((childId) => ({ id: `${id}-${childId}`, childId })) } })
const FOUR = [note('a', 'Launch', 0, 0, ['b']), note('b', 'Goals', 300, 0), note('c', 'Risks', 0, 300), note('d', 'Next steps', 300, 300)]
// the model's answer: always `style`, never the one asked for
const plan = (style, title = 'Our launch') => ({ json: { content: [{ type: 'tool_use', id: 't1', input: {
  name: 'Launch', description: 'The launch', opening: 'All of it', closing: 'That is all', style, title,
  segments: [{ nodeIds: ['a', 'b'], narrative: 'Why', duration: 3000, layout: 'group' }, { nodeIds: ['c', 'd'], narrative: 'What next', duration: 3000, layout: 'group' }],
} }] } })
const other = (id) => (id === 'sketch' ? 'voyage' : 'sketch')
const stored = () => db.slatePresentations.findOne({ slateShareId: 'four' }, { sort: { version: -1 } })

beforeEach(async () => {
  meteor.resetDb()
  answers.length = 0; sent = []
  await db.users.insertMany([{ _id: 'ana', profile: { name: 'Ana' } }])
  await db.slates.insertMany([
    { _id: 's1', shareId: 'four', userId: 'ana', options: { id: 's1', name: 'Launch' }, nodes: FOUR },
    { _id: 's2', shareId: 'two', userId: 'ana', options: { id: 's2', name: 'Two' }, nodes: FOUR.slice(2) },
  ])
})

test('the names are the styles there are', () => {
  assert.deepEqual(Object.keys(STYLE_NAMES), STYLE_IDS)
  for (const id of STYLE_IDS) assert.equal(STYLE_NAMES[id], STYLES[id].name)
})

const SAID = (id) => {
  const name = STYLE_NAMES[id]
  return [`Make a presentation in the ${id} style`, `make a presentation in the ${name} style`, `Please make a deck in ${id} style about our Q3 plan`, `create slides about our Q3 plan, in the ${id} look`,
    `Make a presentation about our Q3 plan in the ${id} style.`, `make a ${id}-style presentation about our Q3 plan`, `make a presentation with a ${id} theme`, `build a presentation, style: ${id}`]
}
test('Ask Slatebox on a slate with notes: each style, in many words, is sent with the request and out of the topic', async () => {
  for (const id of STYLE_IDS) for (const said of SAID(id)) {
    const match = matchSharePresent(said)
    assert.equal(match?.intent, 'present.create', said)
    assert.equal(match.params.style, id, said)
    if (/Q3/.test(said)) assert.equal(match.params.brief, /plan in the/.test(said) ? `our Q3 plan in the ${id} style` : 'our Q3 plan', said)
    const chat = createConversation({ answers: { 'presentations.create': (input) => ({ presentationId: 'p', steps: [{ caption: 'One' }], style: input.style }) } })
    const card = await chat.say(said)
    assert.equal(chat.calls[0].input.style, id, said)
    assert.match(card.words, new RegExp(`^1 step, saved for you\\. Its style is saved as ${STYLE_NAMES[id]}\\. Present`), said)
  }
})

test('an empty slate: the topic is drawn without the style, and the presentation made of it has it', () => {
  for (const id of STYLE_IDS) {
    const made = makeRequest(goalMessage('presentation', `photosynthesis, in the ${id} style`), { empty: true })
    assert.deepEqual([made?.brief, made?.style], ['photosynthesis', id], id)
    assert.doesNotMatch(made.draw, new RegExp(id, 'i'))
  }
  const page = readFileSync(new URL('../web/app/imports/ui/components/NativeCanvasConversation.jsx', import.meta.url), 'utf8')
  assert.match(page, /present:\{brief:made\.brief,\.\.\.\(made\.style && \{style:made\.style\}\)/)
  assert.match(page, /intent:'present\.create',params:draft\.present,typed:true/)
})

test('in other words: the closest style, and one sentence that says so', async () => {
  for (const [said, id, near] of [['Make a presentation in a glowing neon style', 'neon'], ['make a glowing neon presentation about tides', 'neon'], ['Make a presentation that looks like a chalkboard', 'sketch', 'chalkboard'],
    ['make a presentation about tides, like a chalkboard', 'sketch', 'chalkboard'], ['Make a hand-drawn presentation', 'sketch'], ['make a presentation in a magazine style', 'editorial'], ['make a deck that looks like a blueprint', 'blueprint'],
    ['make a presentation in a minimalist style', 'calm', 'minimalist'], ['make a presentation in neon', 'neon'], ['make a presentation in the neon style, not blueprint', 'neon'], ['make a presentation not in the neon style but in the calm style', 'calm']]) {
    const { params } = matchSharePresent(said) ?? {}
    assert.deepEqual([params?.style, params?.near], [id, near], said)
  }
  const chat = createConversation({ answers: { 'presentations.create': (input) => ({ presentationId: 'p', steps: [{ caption: 'One' }], style: input.style }) } })
  assert.match((await chat.say('Make a presentation that looks like a chalkboard')).words, /Slatebox has no "chalkboard" style, so it uses Sketchbook, the closest one\./)
})

test('a style there is none of: the agent chooses, and the card says so', async () => {
  const chat = createConversation({ answers: { 'presentations.create': { presentationId: 'p', steps: [{ caption: 'One' }], style: 'editorial' } } })
  const card = await chat.say('Make a presentation in a steampunk style')
  assert.deepEqual(chat.calls[0].input, { shareId: 'share1', brief: 'in a steampunk style' })
  assert.match(card.words, /Slatebox has no "steampunk" style, so the agent chose Editorial\./)
  assert.equal(matchSharePresent('make a presentation in an art deco style').params.brief, 'in an art deco style')
})

// A reader's sentences (2026-12-23): a style, or a look there is none of, read inside the topic, and its words cut out of it.
const INSIDE = ['trends in web design', 'careers in interior design', 'a calm talk with your teen', 'how to give a calm presentation', 'the clean design system we use', 'our move to a store with a modern look',
  'working with a difficult vibe at work', 'differences in learning style', 'changes in leadership style', 'mistakes in user interface design', 'the history of neon in Las Vegas', 'how artists work in neon',
  'life in space', 'companies that look like a journey', 'a house drawn in blueprint', 'how a galaxy looks like a sketch', 'a cafe with a calm look', 'kitchens in a minimalist style', 'signs in neon', 'our talk in the calm style of Bob Ross',
  'colors: red, blue, neon', 'how to write in an editorial style', 'homes styled by teens in a calm style']
// "in the neon style" at the very end may be the topic's or the request's: the style is passed on and every word stays.
const AT_END = [['our Q3 plan', 'neon'], ['writing', 'editorial'], ['architects working', 'blueprint'], ['a room painted', 'neon'], ['bars lit', 'neon'], ['homes styled', 'calm'], ['streets glowing', 'neon'],
  ['how magazines are laid out', 'editorial'], ['plays staged', 'stage'], ['bridges engineered', 'blueprint'], ['how to plan a trip', 'journey'], ['people who sing', 'calm'], ['Las Vegas signs', 'neon'], ['a wedding', 'calm'],
  ['Tokyo at night', 'neon'], ['walls painted entirely', 'neon'], ['our spring planning', 'calm'], ['careers in interior design', 'calm'], ['the voyage of the Beagle', 'voyage'], ['our office', 'sketch']].map(([about, id]) => [`${about} in the ${id} style`, id])
const MEMO = 'this memo: The new shop opens in May. Visitors asked for a calm look in the waiting room, and the hall is painted in neon, with a modern design. Costs are 40,000 dollars, and staff want it in the calm style.'
test('a topic keeps every word it has, on a slate with notes and on an empty one', () => {
  for (const topic of [...INSIDE, MEMO.replace(/\.$/, '')]) {
    const said = `make a presentation about ${topic}`
    const full = matchSharePresent(said)
    // (a topic that says "sketch" is read as a drawing there, as before)
    if (/sketch/.test(topic)) assert.equal(full, null, said)
    else if (said.length < 200) assert.deepEqual(full?.params, { brief: topic }, said)
    else assert.equal(full?.params?.style, undefined)
    assert.deepEqual(makeRequest(said, { empty: true }), { kind: 'presentation', brief: topic, draw: makeRequest(said, { empty: true }).draw }, said)
  }
})
test('"about ... in the neon style" at the very end: the style is passed on, and the topic keeps every word', () => {
  for (const [topic, style] of AT_END) for (const end of ['', '.', ' please']) {
    const said = `make a presentation about ${topic}${end}`
    const full = matchSharePresent(said)
    assert.equal(full?.params.style, style, said)
    assert.ok(full.params.brief.startsWith(topic), `${said}: ${full.params.brief}`)
    const empty = makeRequest(said, { empty: true })
    assert.equal(empty?.style, style, said)
    assert.ok(empty.brief.startsWith(topic) && empty.draw.includes(topic), `${said}: ${empty.brief}`)
  }
})
test('in words that stand apart from the topic, a style is read, and the topic is what is left', () => {
  for (const [said, brief, id] of [['make a presentation about our Q3 plan. Use the neon style', 'our Q3 plan', 'neon'], ['make a presentation about our Q3 plan. Use neon.', 'our Q3 plan', 'neon'], ['make a presentation about our Q3 plan, in the neon look', 'our Q3 plan', 'neon'],
    ['make a calm presentation about a neon sign', 'a neon sign', 'calm'],
    ['make a presentation for the board in the editorial style about revenue', 'the board in the editorial style about revenue', 'editorial'], ['make a presentation, neon style', undefined, 'neon'], ['make a presentation - neon style', undefined, 'neon'],
    ['make a presentation of this slate in the neon style', undefined, 'neon'],
    ['make a presentation about how bees fly, in the neon style', 'how bees fly', 'neon'], ['make a presentation about bars lit at night. Use the calm style', 'bars lit at night', 'calm'], ['make a deck in the style of a magazine', undefined, 'editorial']]) {
    const match = matchSharePresent(said)
    assert.deepEqual([match?.params?.brief, match?.params?.style], [brief, id], said)
  }
})

test('a topic is never a style', () => {
  for (const said of ['make a presentation about neon signs', 'make a presentation on neon signs', 'make a presentation on blueprint reading for apprentices', 'make a presentation about keynote speakers', 'make a presentation about a sketch of our Q3 plan', 'make a presentation with a blueprint design process', 'make a presentation about a neon sign', 'make a presentation on chalkboard paint', 'make a presentation on a chalkboard', 'make a deck for a sketch comedy night', 'make a presentation about painting like a pro', 'make a presentation about our customer journey', 'make a presentation on stage two results', 'make a presentation about blueprints', 'make a road map presentation',
    'make a presentation about how to stay calm', 'create a deck on editorial calendars', 'make a presentation about life on a stage', 'make a presentation in the same style', 'make a presentation in English', 'make a presentation for the calm app',
    'make a presentation about the neon tetra', 'make a presentation about our voyage in space', 'make the neon presentation shorter', 'make a presentation in web design', 'make a presentation, the theme is journey to Mars',
    ...INSIDE.map((topic) => `make a presentation about ${topic}`)]) {
    const match = matchSharePresent(said)
    assert.equal(match?.params?.style, undefined, said)
    assert.equal(match?.params?.unknown, undefined, said)
  }
  for (const said of ['make a sketch of our Q3 plan', 'a sketch of our Q3 plan', 'draw a sketch of our office', 'draw a flowchart in the neon style', 'sketch a share button', 'draw a customer journey']) assert.equal(matchSharePresent(said), null, said)
})

test('"make it blueprint", "make the slate blueprint", "make these notes neon": the drawing\'s, as before', () => {
  for (const id of STYLE_IDS) for (const said of [`make it ${id}`, `make the slate ${id}`, `make these notes ${id}`, `use the ${id} style`])
    assert.equal(matchSharePresent(said), null, said)
})

test('the stored presentation has the style named, whatever the model answers', async () => {
  for (const id of STYLE_IDS) {
    answers.push(plan(other(id)))
    const made = await quiet(() => createPresentationFor({ userId: 'ana', shareId: 'four', style: id }))
    assert.equal(made.automatic, false, made.reason)
    const row = await stored()
    assert.deepEqual([row.style.id, row.direction.style.id, made.row.style.id], [id, id, id])
  }
  // nobody named one: the planner's choice, as before
  answers.push(plan('editorial'))
  await quiet(() => createPresentationFor({ userId: 'ana', shareId: 'four' }))
  assert.equal((await stored()).style.id, 'editorial')
  // the agent out of reach: the grouped plan has it too
  await quiet(() => createPresentationFor({ userId: 'ana', shareId: 'four', style: 'neon' }))
  assert.deepEqual([(await stored()).automatic, (await stored()).style.id], [true, 'neon'])
  assert.equal(sent.length, STYLE_IDS.length + 2, 'one request each, no more agent use than before')
})

test('a slate too small for a style says so', async () => {
  const two = await quiet(() => createPresentationFor({ userId: 'ana', shareId: 'two', style: 'neon' }))
  assert.equal(two.row.style?.id ?? null, null)
  assert.equal(styleSentence({ style: 'neon' }, null), 'The Neon style needs at least three notes on the slate, so this one has no style yet.')
})

test('nothing long or odd slows the reader down', () => {
  const started = performance.now()
  for (const said of ['make a presentation in the ' + 'very '.repeat(800), 'in a '.repeat(900), 'like a '.repeat(600), 'make the presentation ' + 'x-'.repeat(1900)]) { styleAsked(said); }
  assert.ok(performance.now() - started < 400, String(performance.now() - started))
})

test('"make me a", "I want a", "make another": a presentation as well, with its topic and its style', () => {
  const asked = ['make me a presentation', 'Please make us a deck', 'I want a presentation', 'I need a presentation', "I'd like a presentation", 'I’d like a short deck', 'we would like a presentation', 'make another presentation', 'Make one more presentation',
    'create another short deck', 'give me a slide deck', 'make a pitch deck', 'make a quick presentation', 'turn this slate into a presentation', 'make this a presentation', 'make it into a deck', 'can you put together a presentation']
  for (const said of asked) {
    assert.equal(matchSharePresent(said)?.intent, 'present.create', said)
    assert.equal(matchSharePresent(said).params.brief, undefined, said)
    const more = `${said} about our Q3 plan`, styled = `${said} in the neon style about our Q3 plan`
    assert.deepEqual([matchSharePresent(more)?.intent, matchSharePresent(more)?.params.brief], ['present.create', 'our Q3 plan'], more)
    assert.deepEqual([matchSharePresent(styled)?.params.brief, matchSharePresent(styled)?.params.style], ['our Q3 plan', 'neon'], styled)
    if (/\b(?:this|it)\b/.test(said)) continue
    const empty = makeRequest(styled, { empty: true })
    assert.deepEqual([empty?.kind, empty?.brief, empty?.style], ['presentation', 'our Q3 plan', 'neon'], `${styled}, on an empty slate`)
  }
  for (const said of ['make me a neon presentation', 'I want a neon presentation', 'make another neon presentation', 'give me a neon-style deck']) assert.equal(matchSharePresent(said)?.params.style, 'neon', said)
  for (const said of ['I want the presentation to start on slide 2', 'I want a presentation mode', 'I need a presentation link', 'give me the presentation', 'I want a deck of cards', 'I want to change the presentation', 'I want a Gamma presentation', 'make me a Google Slides presentation',
    'I need a diagram of a presentation', 'do I need a presentation?', 'I want a summary of the deck', 'make me a flowchart', 'make this a decision', 'make another board'])
    assert.notEqual(matchSharePresent(said)?.intent, 'present.create', said)
})
