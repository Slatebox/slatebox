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
meteor.mock('server/common/photo-clean', { PHOTO_CLEAN_LIMITS: { maxBytes: 1e6 }, PhotoRefused: class extends Error {}, cleanPhoto: async (bytes) => ({ bytes, type: 'image/png', ext: 'png', width: 10, height: 10 }) })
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

test('an order for a new presentation starts one; everything else goes to the model (with typos and other word orders)', () => {
  // START a new one: make|create|build|generate|draft|write|put together, an optional polite opening and "me/us", then
  // (a|another|a new)? presentation/deck/slides/talk, then a topic/source/style or nothing. The determiner is optional
  // ("create slides"); "the/my/this" is never a determiner, so a change to the one there is never starts one.
  const START = ['make a presentation', 'make me a presentation', 'Make us a deck', 'please make a presentation', 'can you make a presentation',
    'could you build a deck', 'create a presentation', 'build a presentation', 'make another presentation', 'Make one more presentation',
    'create another short deck', 'make a new presentation', 'make a quick deck', "let's make a presentation", "i'd like to make a presentation",
    'i want to make a deck', 'make a slideshow', 'make a slide deck', 'make a pitch deck', 'MAKE A PRESENTATION', 'make me a short presentation',
    'build us a deck', 'create slides', 'make another slideshow', 'create a new slide deck']
  for (const said of START) {
    assert.equal(matchSharePresent(said)?.intent, 'present.create', said)
    const more = `${said} about our Q3 plan`, styled = `${said} in the neon style about our Q3 plan`
    assert.deepEqual([matchSharePresent(more)?.intent, matchSharePresent(more)?.params.brief], ['present.create', 'our Q3 plan'], more)
    assert.deepEqual([matchSharePresent(styled)?.params.brief, matchSharePresent(styled)?.params.style], ['our Q3 plan', 'neon'], styled)
    const empty = makeRequest(styled, { empty: true })
    assert.deepEqual([empty?.kind, empty?.brief, empty?.style], ['presentation', 'our Q3 plan', 'neon'], `${styled}, on an empty slate`)
  }
  // also start one (intent): more verbs, a topic, a source, a style (draw-reviewer's list, which this merges)
  const START_ALSO = ['could you put together a presentation', 'generate a slideshow', 'write a presentation about tides', 'draft a deck about pricing for the sales team',
    'make slides', 'make me slides', 'can you make me a presentation?', 'make me a talk', 'create another deck',
    'make a presentation from this slate', 'make a presentation out of this', 'create slides for this', 'make a deck from my notes', 'build a deck for the board',
    'make me a deck for new teachers', 'make me a presentation, please', 'make a presentation about remote work',
    'make a presentation on bees', 'Create a deck on our hiring plan', 'make a presentation on the French Revolution', 'make me a talk on my first year here',
    'make a presentation on climate change', 'make a presentation: about bees', 'make a presentation covering the launch', 'create another presentation about the budget',
    'make me another deck about hiring', 'make a new talk about whales', 'make a presentation explaining photosynthesis', 'make a hand-drawn presentation', 'make a glowing neon deck',
    // "turn/make this (slate) into a presentation/deck/talk" starts one, as on main today (owner, 05:23Z)
    'turn this into a presentation', 'turn this slate into a deck', 'make this into a presentation', 'make it into a deck',
    'turn this into a short presentation', 'turn this slate into a deck for investors', 'make this into a presentation I can share',
    'turn this into a presentation about our plan', 'turn this into slides for my class',
    // "talk" starts one with a topic right after it ("about …", "on …"), never "talk for room B" logistics
    'create a talk about bees', 'write a talk on climate change', 'make a talk about onboarding',
    // real orders that start on main and must keep starting (arrow-reviewer's fresh list): a topic whose words happen to
    // name a place, an audience, a gerund, a describing word — none of these is a place, a change or several
    'create a presentation on board games', 'create a presentation on card games', 'create a presentation on wall art',
    'make a presentation about larger cities', 'make a presentation about the board of directors', 'create a presentation for all staff',
    'create a presentation for both teams', 'create a presentation for 5th graders', 'create a presentation teaching fractions',
    'create a presentation covering the war', 'create a presentation focused on safety', 'create a presentation without animations',
    // draw-runner's cases: a topic word that also names a place is a topic unless the thought ends on the bare place
    // ("on stage fright", "on roadmaps" start; "on stage" alone does not — it is below in MODEL), and "for all/both/every …"
    // is an audience, not several ("for each/per …" is several — in MODEL)
    'make a presentation on stage fright', 'make a presentation on roadmaps', 'make a presentation on kanban methods',
    'make a presentation for all hands', 'make a presentation for every new hire', 'make a presentation for both teams',
    // more of arrow-reviewer's fresh list: a size word that opens a topic, more joining words, punctuation and a quoted title
    'make a presentation about half-life', 'make a presentation about 20% growth', 'create a presentation on page speed',
    'create a presentation on the right to vote', 'create a presentation discussing climate change', 'create a presentation featuring our team',
    'create a presentation under 5 minutes', 'create a presentation like a TED talk about bees', 'create a presentation. It should be about bees']
  for (const said of START_ALSO) assert.equal(matchSharePresent(said)?.intent, 'present.create', said)
  for (const [said, id] of [['make me a neon presentation', 'neon'], ['make another neon presentation', 'neon'], ['create a neon-style deck', 'neon'], ['make me a deck in the neon style', 'neon']])
    assert.equal(matchSharePresent(said)?.params.style, id, said)

  // DO NOT start one — these go to the model, on a slate with notes too. First my own set:
  const MINE_MODEL = [
    'make the presentation shorter', 'make the deck longer', 'make my slides blue', 'make the deck more formal', 'make this presentation pop',
    'shorten the presentation', 'change the presentation', 'edit the deck', 'update my slides', 'make the slides bigger', 'make the presentation about something else',
    'make a presentation style like Apple', 'make a presentation mode', 'give me a presentation link', 'I want a presentation mode', 'make a deck template',
    'I want a presentation', 'I need a deck', "I'd like a slideshow", 'give me a deck', 'we would like a presentation',
    // "make this a presentation" (no "into") points at the one there is; "turn/make this INTO a presentation" now starts one
    'make this a presentation', 'make this into a flowchart', 'turn this into a mind map',
    "don't make a presentation", 'do I need a presentation?', 'why would I make a presentation', 'can you explain presentations', 'should I make a deck or a doc',
    'make a flowchart', 'make another board', 'make a mind map', 'draw a presentation flow', 'map our presentation process',
    'make me a Google Slides presentation', 'make a Gamma deck',
    'make a presentaton', 'mkae a presentation', 'a presentation make me', 'presentation, make one please']
  // draw-reviewer's negatives (a thing of one, a change, a place, a time), merged:
  const DR_MODEL = ["I want a presentation title at the top", "I need a deck name", "I need a deck outline", "I need a presentation outline as a mind map", "I want a presentation checklist", "I need a presentation plan with dates", "I want a presentation schedule for next week", "I need a presentation room by the entrance", "We need a presentation clicker on the shopping list", "I need a presentation date on this note", "I need a deck review next to QA", "We want a deck review step between draft and send", "I want a presentation box after the design box", "I'd like a presentation card in the Done column", "I need a presentation note", "We need a presentation layer above the API", "We need a presentation layer in the architecture diagram", "I want a presentation tier, a logic tier and a data tier", "I want a slides column", "I need some slides feedback notes", "Give me a presentation tip", "Give me a presentation idea", "Give me a deck chair icon", "I want a deck and a patio on the floor plan", "I need a deck on the back of the house drawing", "We want a deck around the pool", "I want a deck of 52 cards", "Give me a deck of cards", "I need a presentation, but first a mind map", "I need a presentation tomorrow, what should I prepare?", "We need a presentation by Friday, who does what?", "I want a presentation to have speaker notes", "I want some slides removed", "I need some slides deleted", "I want some slides to be darker", "I need some slides shorter", "I'd like some slides changed", "I want another slide show speed", "I want a presentation remote", "I need a presentation skills workshop board", "We need a presentation skills course", "I want a slideshow of my photos", "I need a presentation timer", "I want a presentation theme like the logo", "I want a presentation background in blue", "Give me a deck summary", "Give me a presentation script", "Give us a presentation rubric for grade 5", "I need a presentation rubric", "I need a presentation grading table", "make this presentation shorter", "make this presentation public", "make this presentation darker", "make this deck shorter", "make this deck blue", "make it presentation ready", "make it presentation-ready", "make it slides", "make this slides wider", "make the slides shorter", "make the presentation shorter", "make the deck darker", "make the deck bigger", "make the presentation box bigger", "make the slides blue", "make me the presentation owner", "make us the presentation team", "make another deck box", "make another slides column", "make a presentation box", "make a presentation layer", "make a presentation rubric", "make a presentation checklist", "make a deck of cards", "make me a deck of cards", "make a pitch deck checklist", "make a pitch deck outline", "make a slide deck outline as a mind map", "make a short presentation checklist", "put together a presentation checklist", "put together a presentation outline", "put together a deck of cards", "put together a presentation team chart", "turn this into a presentation checklist", "turn this slate presentation mode on", "turn it presentation mode", "turn this slides on", "turn this presentation off", "turn this presentation into a flowchart", "turn this deck into a mind map", "turn this presentation into a PDF", "turn this deck into a video", "make this presentation into a video", "make this deck into a PDF", "make this slides into a mind map", "make this presentation a flowchart", "make this deck look like our brand", "make this presentation more fun", "make it a deck", "make it a presentation", "turn this slate into a presentation box", "create another presentation step after review", "create another deck lane", "create a quick presentation agenda", "build another presentation stage in the pipeline", "I would like a presentation of the results in a table", "I want a presentation and a handout", "I want a presentation about the slate to stay private", "I need a presentation about bees by Friday on the calendar", "We need a presentation from Mia on Tuesday", "I want a presentation when all cards are done", "I want another presentation deleted", "I really need a presentation coach", "I'd love some slides back", "We need a deck lead, a writer and a designer", "I need a slides owner for each step",
    "make the presentation public", "make my presentation shorter", "make my deck blue", "make our slides look nicer", "make some slides darker", "make the talk shorter", "make this talk public", "turn this deck into a PDF", "turn my presentation into a video", "create a presentation timer", "create a deck lane after review", "build a talk schedule", "make a presentation box on the left", "create a deck on the shopping list", "make a presentation on this note", "make a talk on Friday at 10", "make a presentation for Monday", "make a deck of 52 cards", "make a presentation and a handout", "create a talk title at the top", "make a presentation shorter", "make a deck blue", "make me a presentation owner", "make another presentation public", "create another deck like the last one, but blue", "make a presentation, but first a mind map", "make a presentation ready slate", "make a deck chair icon", "build a slide show remote",
    'I want the presentation to start on slide 2', 'give me the presentation', 'make this a decision',
    // a bare place word with nothing after it is a place, not a topic (draw-runner): "on stage" alone, "on the left", several
    'make a presentation on stage', 'make a presentation on the left', 'make a presentation on this slide', 'make a presentation for each room', 'make a talk for every speaker', 'make a presentation per team']
  const MODEL = [...MINE_MODEL, ...DR_MODEL]
  for (const said of MODEL) {
    assert.notEqual(matchSharePresent(said)?.intent, 'present.create', said)
    assert.notEqual(makeRequest(said, { empty: true })?.kind, 'presentation', `${said}, on an empty slate`)
  }
  assert.ok(MODEL.length >= START.length + START_ALSO.length, `at least half must not start one: ${START.length + START_ALSO.length} start, ${MODEL.length} model`)

  // named styles are kept exactly as in 38552ba59
  for (const [said, id] of [['make a presentation in the neon style', 'neon'], ['make me a deck in a glowing neon style', 'neon'],
    ['make another presentation that looks like a chalkboard', 'sketch'], ['build a quick deck in a magazine style', 'editorial']])
    assert.equal(matchSharePresent(said)?.params.style, id, said)
})

// Sentences left to the model ("I want a presentation", "give me a deck", "I need a presentation about bees") must still
// end well on a slate with notes: Ask Slatebox never gives an empty answer. Each is not a direct present card
// (matchSharePresent is null), so it goes on to the drawing model, which needsDrafting marks as a request to draft an answer
// (drawsRequestAsNote covers the no-AI fallback), and the reply then offers a presentation through the place.ask.suggest slot
// (NativeCanvasConversation.jsx: remember({…, suggest:!draft.present})). If any of these stopped needing drafting, it would
// risk an empty turn and should move to the direct way instead.
test('the sentences left to the model still end well on a slate with notes', async () => {
  const { needsDrafting, drawsRequestAsNote } = await import('../web/app/imports/api/common/native-canvas-conversation.mjs')
  for (const said of ['I want a presentation', 'give me a deck', 'I need a presentation about bees']) {
    assert.equal(matchSharePresent(said), null, `${said}: not a direct present card`)
    assert.equal(needsDrafting(said), true, `${said}: the model is asked to draft an answer, never an empty turn`)
    assert.equal(drawsRequestAsNote(said), true, `${said}: and even with no AI it is drawn, not dropped`)
  }
})

// An automatic stand-in for "compare with main over generated topics" (owner): every plain order that starts a presentation
// on main — a verb, a deck noun, then a real topic after about/on or a real audience after for — must start here too, since
// none of these is in the must-not table. A few hundred are generated so the next change cannot quietly lose orders. The
// topics are chosen to carry no place/time/several/size word at their end (those are the model's, tested above).
test('generated orders after about/on/for keep starting, as on main', () => {
  const VERBS = ['make a', 'create a', 'build a', 'generate a', 'make me a', 'put together a']
  const NOUNS = ['presentation', 'deck', 'slideshow']
  const TOPICS = ['bees', 'hiring', 'climate change', 'photosynthesis', 'the French Revolution', 'board games', 'stage fright',
    'roadmaps', 'note taking', 'kanban methods', 'machine learning', 'our product', 'the budget', 'remote work', 'onboarding',
    'page speed', 'the right to vote', 'wall art', 'larger cities', 'supply chains', 'customer churn', 'API design',
    'data privacy', 'the solar system', 'Roman history', 'the water cycle', 'our Q3 plan', 'team morale', 'first aid', 'jazz']
  const AUDIENCES = ['all hands', 'every new hire', 'both teams', 'the board', '5th graders', 'investors', 'new teachers',
    'all staff', 'the sales team', 'our customers', 'parents', 'the whole company']
  let started = 0
  for (const v of VERBS) for (const n of NOUNS) {
    for (const t of TOPICS) for (const j of ['about', 'on']) {
      const said = `${v} ${n} ${j} ${t}`
      assert.equal(matchSharePresent(said)?.intent, 'present.create', `direct: ${said}`)
      assert.equal(makeRequest(said, { empty: true })?.kind, 'presentation', `empty: ${said}`)
      started++
    }
    for (const a of AUDIENCES) {
      const said = `${v} ${n} for ${a}`
      assert.equal(matchSharePresent(said)?.intent, 'present.create', `direct: ${said}`)
      started++
    }
  }
  assert.ok(started >= 300, `a few hundred generated orders, all starting: ${started}`)

  // the other side of the same gate: a bare place, a time, several, or a thing after on/about/for never starts one
  const NOT = ['on stage', 'on the left', 'on this slide', 'on the shopping list', 'on my board', 'on the calendar',
    'on the kanban board', 'on Monday', 'on Friday', 'on March 3', 'for Monday', 'for next Tuesday at 3pm',
    'for each room', 'for every card', 'for each speaker', 'per team', 'about 20% smaller', 'of 52 cards']
  for (const tail of NOT) for (const v of VERBS.slice(0, 3)) for (const n of NOUNS.slice(0, 2)) {
    const said = `${v} ${n} ${tail}`
    assert.notEqual(matchSharePresent(said)?.intent, 'present.create', `direct: ${said}`)
    assert.notEqual(makeRequest(said, { empty: true })?.kind, 'presentation', `empty: ${said}`)
  }
})

// A stored comparison with main (eb2c8d8b8), from arrow-reviewer's + draw-runner's fresh sentences: main's own answer for
// each is kept here, so the test goes red the moment an order that starts a presentation on main stops starting here.
// MAIN_STARTS holds every one of those 144 sentences main starts. DELIBERATELY_MODELLED names the 31 we send to the model
// on purpose though main starts them — three are real topics we still miss and accept (on Roman columns, like the one we
// did last year, use the neon style), the other 28 are where main was too loose and this change tightened it: a change to
// the one there is (make the presentation shorter/blue, make slides bigger), a thing of one (a presentation checklist,
// agenda, lane, a deck of cards, a deck chair), a place (on the board, on the left side, on the first card), a bare time
// (on Monday, for Monday at 3 pm), and the/my/this as a determiner (create the presentation). Every other main-start must
// start here; adding a new loss means naming it here on purpose, which is the point.
test('no order that starts a presentation on main is lost here, except the ones named', () => {
  const MAIN_STARTS = ['turn this into a presentation', 'turn it into slides', 'turn this into a presentation for my team', 'turn this into a presentation we can show on Friday', 'turn this into a presentation in the neon style', 'turn this into slides with speaker notes', 'make me a presentation about bees', 'make us a deck about hiring', 'make a presentation about the timeline of the war', 'make a presentation about a card game', 'make a presentation about our kanban board', 'make a presentation about cards', 'make a presentation about the board of directors', 'make a presentation about room 101', 'make a presentation about 5 habits', 'make a presentation about twice-baked potatoes', 'make a presentation about half-life', 'make a presentation about larger cities', 'make a presentation about 20% growth', 'make a presentation about the same old story', 'create a presentation on bees', 'create a presentation on the French Revolution', 'create a presentation on board games', 'create a presentation on card games', 'create a presentation on room acoustics', 'create a presentation on stage fright', 'create a presentation on note taking', 'create a presentation on the right to vote', 'create a presentation on left-handed people', 'create a presentation on March Madness', 'create a presentation on Good Friday', 'create a presentation on Monday blues', 'create a presentation on Sunday school lessons', 'create a presentation on wall art', 'create a presentation on page speed', 'create a presentation on list comprehension in Python', 'create a presentation on Roman columns', 'create a presentation on the roadmap to net zero', 'create a presentation on the canvas of history', 'create a presentation for the board', 'create a presentation for my class on cells', 'create a presentation for both teams', 'create a presentation for all staff', 'create a presentation for every new hire about safety', 'create a presentation for all hands', 'create a presentation for 5th graders', 'create a presentation for 12 year olds', 'create a presentation for next week\'s meeting', 'create a presentation for our Monday standup', 'create a presentation for investors by Friday', 'create a presentation of our product', 'create a presentation of 5 cards tricks', 'create a presentation from these notes', 'create a presentation out of this slate', 'create a presentation that covers photosynthesis', 'create a presentation, please', 'create a presentation please about bees', 'create a presentation and share it with my team', 'create a presentation and the speaker notes', 'create a presentation - not too long - about bees', 'create a presentation but keep it short', 'create a presentation then share it', 'create a presentation like the one we did last year', 'create a presentation like a TED talk about bees', 'create a presentation teaching fractions', 'create a presentation focused on safety', 'create a presentation focusing on safety', 'create a presentation discussing climate change', 'create a presentation covering the war', 'create a presentation summarizing this slate', 'create a presentation featuring our team', 'create a presentation containing five slides', 'create a presentation without animations', 'create a presentation between 5 and 10 minutes', 'create a presentation under 5 minutes', 'create a presentation at a 5th grade level about bees', 'create a presentation if you can', 'create a presentation when ready', 'create a presentation (short) about bees', 'create a presentation "Our Year"', 'create a presentation 5 minutes long about bees', 'create a presentation starring our dog', 'create a presentation via the notes', 'create a presentation through the lens of history', 'create a presentation pitching our startup', 'create a presentation walking through our plan', 'create a presentation use the neon style', 'create a presentation. It should be about bees', 'make a neon presentation about bees', 'make a blueprint presentation', 'create slides about bees', 'create slides for the board', 'create a slideshow about bees', 'create a slide show of our trip', 'create a pitch deck for our startup', 'put together a deck for investors', 'write a presentation about bees', 'generate a deck from this slate', 'build a deck on climate change', 'create a new presentation', 'create the presentation', 'make the presentation about bees', 'please make a presentation about bees', 'can you make a presentation about bees', 'could you please turn this into a presentation', 'i want you to make a presentation about bees', 'i need you to create a presentation about bees', 'let\'s make a presentation about bees', 'hey, make a presentation about bees', 'make the presentation shorter', 'make the presentation bigger', 'make the presentation blue', 'make a presentation mode', 'create a presentation checklist', 'create a presentation template card', 'create a deck chair', 'create a deck of cards', 'make slides 3 and 4 shorter', 'make slides bigger', 'make slides about twice as big', 'make slides in the second lane blue', 'make slides with too much text shorter', 'make slides to the left smaller', 'make slides that overlap smaller', 'make slides for step 3 blue', 'make slides from the first lane yellow', 'create slides on the left', 'create a presentation lane', 'create a presentation column on the right', 'create a presentation outline', 'create a presentation agenda', 'create a presentation on the board', 'create a presentation on the left side', 'create a presentation on Monday', 'create a presentation for Monday at 3 pm', 'create a presentation and a handout', 'make a presentation note', 'build a deck for the house', 'write presentation on the first card', 'write slides on the first card', 'create a presentation in the second lane', 'create a presentation to do list', 'create a presentation with a lane for each speaker', 'make deck blue']
  const DELIBERATELY_MODELLED = new Set(['create a presentation on Roman columns', 'create a presentation like the one we did last year', 'create a presentation use the neon style', 'create the presentation', 'make the presentation about bees', 'make the presentation shorter', 'make the presentation bigger', 'make the presentation blue', 'make a presentation mode', 'create a presentation checklist', 'create a presentation template card', 'create a deck chair', 'create a deck of cards', 'make slides 3 and 4 shorter', 'make slides bigger', 'make slides about twice as big', 'make slides for step 3 blue', 'create slides on the left', 'create a presentation lane', 'create a presentation column on the right', 'create a presentation outline', 'create a presentation agenda', 'create a presentation on the board', 'create a presentation on the left side', 'create a presentation on Monday', 'create a presentation for Monday at 3 pm', 'create a presentation and a handout', 'make a presentation note', 'write presentation on the first card', 'write slides on the first card', 'make deck blue'])
  const starts = (s) => matchSharePresent(s)?.intent === 'present.create' || makeRequest(s, { empty: true })?.kind === 'presentation'
  for (const said of MAIN_STARTS) {
    if (DELIBERATELY_MODELLED.has(said)) assert.equal(starts(said), false, `modelled on purpose, do not loosen: ${said}`)
    else assert.equal(starts(said), true, `starts on main, must still start here: ${said}`)
  }
  assert.equal(DELIBERATELY_MODELLED.size, 31, 'the named leavings are fixed; a new one must be added by hand, with a reason')
})
