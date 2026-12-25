// Words on a new slate, from the page's own call on: openai.chat, the pipeline and the request itself, all real, against a
// provider that answers from a list. How often it is asked, how often the person is charged, and what the page is told.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { after, beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import KINDS from '../web/app/server/methods/ai/generation-kinds-data.mjs'

const call = (args) => ({ role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'respond', arguments: args } }] })
const WHOLE = JSON.stringify({ notes: [{ id: 'n1', parentId: 'main', description: 'Book the hall' }] })
const ANSWERS = {
  drawn: ['stop', call(WHOLE)],
  empty: ['stop', call(JSON.stringify({ notes: [], suggestion: '' }))],
  words: ['stop', call(JSON.stringify({ notes: [], suggestion: 'Here is your plan.' }))],
  cut: ['length', call(WHOLE.slice(0, 40))],
  // the thinking took the whole answer (TEST, 2026-12-24)
  silent: ['length', { role: 'assistant', content: '' }],
  broken: ['stop', call(WHOLE.slice(0, 40))],
  question: ['stop', call(JSON.stringify({ notes: [], suggestion: 'What should the diagram show?' }))],
  // the same question outside the call, and an outline, both in plain text
  asks: ['stop', { role: 'assistant', content: 'What should the diagram show?' }],
  outline: ['stop', { role: 'assistant', content: 'Here is an outline:\n1. Tea in China\n2. Tea in Lisbon\nShall I draw it?' }],
}
const HANDED = 'A clear map of the animals and the work. '.repeat(40).trim() // (shorter ones are asked for again)
// the welcome turn's choice, the person's "with pictures" left out by the agent
const chose = (intentionId) => ['stop', { role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'setIntention', arguments: JSON.stringify({ intentionId,
  background: { baseColor: '#ffffff', gradientLength: 2, radialOrLinear: 'linear' }, instructions: HANDED, intentionItems: [{ key: 'idea', value: 'a farm' }] }) } }] }]
ANSWERS.map = chose('expert-collaborator')
ANSWERS.deck = chose('traditional-slide-deck-presentation')
let answers = []
const seen = []
// whether the provider honors a tool asked for by its name (Meta takes only tool choice "auto")
let takesNames = false
const charged = []
const server = createServer((request, response) => {
  let body = ''
  request.on('data', (chunk) => { body += chunk })
  request.on('end', () => {
    const json = JSON.parse(body)
    seen.push(json)
    const say = (status, out) => { response.writeHead(status, { 'content-type': 'application/json' }); response.end(JSON.stringify(out)) }
    // as Meta answers: a request that ends with the agent's own words is refused
    if (json.messages.at(-1).role === 'assistant') return say(400, { error: { message: 'the last message must be from the user' } })
    const name = answers.shift() ?? 'drawn'
    if (name === 'refused') return say(400, { error: { message: 'no' } })
    const [finish, message] = ANSWERS[name]
    return say(200, { id: 'x', object: 'chat.completion', created: 1, model: json.model, choices: [{ index: 0, finish_reason: finish, message }], usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 } })
  })
})
await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve) })
after(() => { server.closeAllConnections(); server.close() })

meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
let freePictures = false // whether the open collections are on
meteor.mock('server/methods/images', { ownPicturesOpen: async () => false, freePicturesOn: () => freePictures, googleOrOwnPictureForNote: async () => null, accountBringsPictures: async () => false, ownPictureForNote: async () => null, articlePicturesFor: async () => new Map(), googlePicturesFirst: async () => false, picturesOpen: async () => true, pictureForNote: async () => null, searchYourselfWords: async () => null })
meteor.mock('server/methods/ai/getNounPaths', { default: async () => 'M0,0' })
const { endpointRules } = await import('../web/app/server/methods/ai/endpoint-policy.mjs')
const { setProviderSource } = await import('../web/app/server/methods/ai/connections.mjs')
const baseUrl = `http://127.0.0.1:${server.address().port}/v1`
meteor.mock('server/methods/ai/ai-settings', { aiSettings: {}, auxCredential: async () => null, guardedFetch: () => fetch, hosted: false, isServerAdmin: () => false, setAISettingsAudit() {}, surfaceOffFor: async () => null, resolveRequestConnection: async ({ useDefault, useFallback } = {}) => (useDefault || useFallback ? null : {
  ref: 'server:stub', scope: 'server', own: false, feature: 'generation', surface: 'generation', provider: 'stub', modelId: 'stub:muse-ember-1.0', rules: endpointRules({ hosted: false, level: 'server' }), label: 'muse-ember-1.0',
  connection: { name: 'stub', type: 'stub', baseUrl, model: 'muse-ember-1.0', apiKey: 'sk-test-road-0000', capabilities: { tools: true }, ...(takesNames && { toolChoice: 'named' }) } }) })
const { installMeter } = await import('../web/app/server/metering/context.mjs')
await import('../web/app/server/methods/openai.js')
setProviderSource(() => ({ stub: { _id: 'stub', preset: 'other', label: 'stub', baseUrl, protocol: 'openai-chat', auth: { style: 'bearer' }, toolChoice: 'auto', extraHeaders: {}, status: 'active' } }))
const { db } = meteor

beforeEach(async () => {
  takesNames = false
  meteor.resetDb()
  for (const list of [seen, charged]) list.length = 0
  installMeter({ enabled: () => true, begin: async () => ({ hold: null, route: 'balance' }), finish: async () => {}, absorbedCapReached: async () => false, giveBack: async () => {},
    record: async (action, entry) => { charged.push(entry.absorbed === true ? 'slatebox' : 'person'); return { costMicros: 1 } } })
  await db.users.insertOne({ _id: 'u1', orgId: null, emails: [{ address: 'a@qa.slatebox.invalid', verified: true }] })
  await db.slates.insertOne({ _id: 's1', shareId: 'sh1', userId: 'u1', options: {} })
})
async function draw(...list) {
  await ask({ isConversation: { id: 'timeline-visualizer' }, functions: [RESPOND], function_call: { name: 'respond' } }, ...list)
  const told = (await db.aiContent.find({ abort: true, aiDerived: true }).toArray()).map((row) => row.text)
  return { asked: seen.length, person: charged.filter((who) => who === 'person').length, told }
}
const RESPOND = { name: 'respond', parameters: { type: 'object', properties: { notes: { type: 'array', items: { type: 'object' } } } } }
async function ask(opts, ...list) {
  answers = [...list]
  const quiet = ['log', 'warn', 'error'].map((how) => [how, console[how]])
  for (const [how] of quiet) console[how] = () => {}
  try {
    await meteor.call('openai.chat', { userId: 'u1' }, {
      content: ['draw a plan for a school fair'], shareId: 'sh1', type: 'conversation', errorChecks: [], ...opts,
    })
    const until = Date.now() + 8000
    let still = -1
    while (Date.now() < until && still !== seen.length + charged.length) { still = seen.length + charged.length; await new Promise((resolve) => { setTimeout(resolve, 500) }) }
  } finally { for (const [how, real] of quiet) console[how] = real }
}
const UNUSABLE = 'The agent’s answer could not be used. Try again, or say it another way.'
const RAN_OUT = 'The agent ran out of room before it finished. Try again, or ask for something smaller.'

// Live charged, before: empty, words, cut and broken 1 each; silent 2 or 3. Never more than one now, and always told.
for (const [name, words] of [['empty', UNUSABLE], ['words', 'Here is your plan.'], ['cut', RAN_OUT], ['silent', RAN_OUT], ['broken', UNUSABLE]]) {
  test(`a first drawing answered ${name}: asked once, charged once, and told to the page`, async () => {
    assert.deepEqual(await draw(name, 'drawn'), { asked: 1, person: 1, told: [words] })
    assert.equal(await db.aiContent.countDocuments({ nodeId: { $exists: true } }), 0)
  })
}

test('a request the provider refuses is told and charges nobody', async () => {
  const { person, told } = await draw('refused', 'refused')
  assert.deepEqual([person, told.length], [0, 1])
})

test('a drawing is asked for once and drawn', async () => {
  assert.deepEqual(await draw('drawn'), { asked: 1, person: 1, told: [] })
  assert.equal(await db.aiContent.countDocuments({ nodeId: { $exists: true } }), 1)
})

test('a drawn note has an outline in one piece, whichever default shape its kind names', async () => {
  for (const note of ['stickyNote', 'circle', 'rect']) {
    await db.aiContent.deleteMany({})
    await ask({ isConversation: { id: 'timeline-visualizer' }, functions: [RESPOND], function_call: null, defaultShapes: { category: 'circle', note } }, 'drawn')
    const { nouns } = await db.aiContent.findOne({ nodeId: { $exists: true } })
    assert.deepEqual([nouns.length, nouns[0].match(/m/gi).length], [1, 1], note)
  }
})

// Two timelines of ten were answered with their outline in words (TEST, 2026-12-24): nothing named the tool.
const lastWords = (request) => String(request.messages.at(-1).content?.[0]?.text ?? request.messages.at(-1).content)
for (const kind of KINDS) {
  const { functions, function_call: named } = kind.ai.decisionTree.inline
  const opts = { isConversation: { id: kind._id }, functions: JSON.parse(JSON.stringify(functions)), function_call: named }
  test(`${kind._id}: the first drawing names the tool and asks for it in words, a later turn does neither`, async () => {
    takesNames = true
    await ask(opts, 'broken')
    assert.deepEqual(seen[0].tool_choice, { type: 'function', function: { name: 'respond' } })
    assert.match(lastWords(seen[0]), /your whole answer is one call of the respond function/)
    const { aid } = await db.aiContent.findOne({ humanDerived: true, prompt: { $exists: true } })
    seen.length = 0
    await ask({ ...opts, aid, content: ['make the first note shorter'] }, 'drawn')
    assert.ok(seen.length > 0)
    assert.doesNotMatch(JSON.stringify(seen[0].messages), /your whole answer is one call/i)
    if (named?.name !== 'respond') assert.notEqual(seen[0].tool_choice?.function?.name, 'respond')
  })
  test(`${kind._id}: a provider that takes no named tool is asked in words`, async () => {
    await ask(opts, 'drawn')
    assert.equal(seen[0].tool_choice, 'auto')
    assert.match(lastWords(seen[0]), /your whole answer is one call of the respond function/)
  })
}

for (const kind of KINDS) for (const how of ['question', 'asks']) {
  test(`${kind._id}: one short question back (${how === 'asks' ? 'in plain text' : 'in the call'}) reaches the person, asked and charged once`, async () => {
    await ask({ isConversation: { id: kind._id }, functions: structuredClone(kind.ai.decisionTree.inline.functions), function_call: null }, how)
    const rows = await db.aiContent.find({ abort: true, aiDerived: true }).toArray()
    assert.deepEqual(rows.map((row) => [row.text, row.answered]), [['What should the diagram show?', true]])
    assert.deepEqual([seen.length, charged], [1, ['person']])
    assert.equal((await db.messages.find({ userId: 'ai' }).toArray()).filter((row) => row.text === 'What should the diagram show?').length, 1)
  })
}

test('an outline in plain text is no question, even when it ends with one', async () => {
  assert.deepEqual(await draw('outline'), { asked: 1, person: 1, told: [UNUSABLE] })
})

test('the words a first drawing is asked with allow one short question, and nothing else outside the notes', async () => {
  const { DRAW_NOW, shortQuestion } = await import('../web/app/server/methods/ai/generation-response.mjs')
  assert.match(DRAW_NOW, /no outline and no introduction\. The only exception: when the request does not say what the drawing is about, .*one short question in suggestion instead\.$/)
  assert.equal(DRAW_NOW.match(/question|exception|unless|except /gi).length, 2)
  for (const yes of ['What should it show?', ' Was soll das Diagramm zeigen? ', '図は何についてですか？', 'ما موضوع الرسم؟']) assert.equal(shortQuestion(yes), true, yes)
  for (const no of ['Here is your plan.', 'Intro\nWhat next?', '1. Tea 2. Milk. Ready?', '- Tea - Milk?', `${'long '.repeat(50)}?`, '', null, 7]) assert.equal(shortQuestion(no), false, String(no))
})

// What the drawing is asked with is written from the welcome turn's answer alone (initAIConversation.js).
test('"with pictures" reaches the drawing though the agent did not hand it on, only when it was asked for and the free pictures are on', async () => {
  const { asksForPictures } = await import('../web/app/server/methods/ai/skipped-pictures.mjs')
  const handed = async (kind, initialPrompt) => {
    answers = [kind]
    const { instructions, intentionItems } = await meteor.call('openai.welcome', { userId: 'u1' }, { shareId: 'sh1', initialPrompt, currentSlate: { nodes: [] } })
    return { instructions, idea: intentionItems[0].value }
  }
  // off, as they are by default: exactly what the agent handed on
  for (const kind of ['map', 'deck']) assert.deepEqual(await handed(kind, 'a farm, with pictures'), { instructions: HANDED, idea: 'a farm' })
  freePictures = true
  const map = await handed('map', 'a mind map of a farm, with pictures')
  assert.deepEqual(map, { instructions: `${HANDED} Draw it with pictures.`, idea: 'a farm' })
  assert.equal(asksForPictures(map.instructions), true)
  // this kind's request takes no instructions
  assert.deepEqual(await handed('deck', 'slides about a farm, with pictures'), { instructions: HANDED, idea: 'a farm, with pictures' })
  for (const words of ['a mind map of a farm', 'a mind map of a farm without pictures'])
    assert.deepEqual(await handed('map', words), { instructions: HANDED, idea: 'a farm' })
  freePictures = false
})
