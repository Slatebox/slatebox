// Words on a new slate, from the page's own call on: openai.chat, the pipeline and the request itself, all real, against a
// provider that answers from a list. How often it is asked, how often the person is charged, and what the page is told.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { after, beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { normalizeProviderResponse } from '../web/app/server/methods/ai/provider.mjs'
import { drawingIn, joinCalls, PARTLY, picksWordsOrPicture, readLists, shapeOf, wordsNotPictures } from '../web/app/server/methods/ai/note-lists.mjs'
import { drawnPlace } from '../web/app/imports/api/common/drawn-place.mjs'
import validateGenerationResponse, { normalizeGenerationParentIds } from '../web/app/server/methods/ai/generation-response.mjs'
import KINDS from '../web/app/server/methods/ai/generation-kinds-data.mjs'

const call = (args) => ({ role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'respond', arguments: args } }] })
const WHOLE = JSON.stringify({ notes: [{ id: 'n1', parentId: 'main', description: 'Book the hall' }] })
const ERAS = [1, 2].map((n) => ({ id: `n${n}`, parentCategoryIds: '["main"]', description: `Era ${n}` }))
const REAL = JSON.parse(readFileSync(new URL('./fixtures/agent-notes-as-text.json', import.meta.url), 'utf8'))
const split = (...all) => ({ role: 'assistant', content: null, tool_calls: all.map((args, i) => ({ id: `c${i}`, type: 'function', function: { name: 'respond', arguments: args } })) })
const ANSWERS = {
  // two answers of a real model on TEST, 2026-12-24, with invented words
  company: ['stop', call(JSON.stringify(REAL.company))],
  pitch: ['stop', call(JSON.stringify(REAL.pitch))],
  drawn: ['stop', call(WHOLE)],
  // the same two notes as models send them (TEST, 2026-12-24)
  'as text': ['stop', call(JSON.stringify({ suggestion: 'Tea in two eras', notes: JSON.stringify(ERAS) }))],
  'as text with bare line breaks': ['stop', call(JSON.stringify({ suggestion: 'Tea in two eras', notes: `Notes:\n${JSON.stringify(ERAS, null, 2).replace('Era 1', 'Era\n1')}\n` }))],
  'each as text': ['stop', call(JSON.stringify({ suggestion: 'Tea in two eras', notes: ERAS.map((note) => JSON.stringify(note)) }))],
  'under numbers': ['stop', call(JSON.stringify({ suggestion: 'Tea in two eras', notes: { 0: ERAS[0], 1: ERAS[1] } }))],
  'under their name': ['stop', call(JSON.stringify({ suggestion: 'Tea in two eras', notes: ERAS.map((note) => ({ note })) }))],
  'with a line beside the call': ['stop', { ...call(JSON.stringify({ suggestion: 'Tea in two eras', notes: ERAS })), content: 'Tea in two eras' }],
  'behind an empty call': ['stop', split('{}', JSON.stringify({ suggestion: 'Tea in two eras', notes: ERAS }))],
  'in two calls': ['stop', split(...ERAS.map((note) => JSON.stringify({ suggestion: 'Tea in two eras', notes: [note] })))],
  'in plain text': ['stop', { role: 'assistant', content: JSON.stringify({ suggestion: 'Tea in two eras', notes: ERAS }) }],
  'in fenced text': ['stop', { role: 'assistant', content: `Here it is:\n\`\`\`json\n${JSON.stringify({ notes: ERAS }, null, 2)}\n\`\`\`\nShall I add more?` }],
  'in a call that broke off half way': ['length', call(`{"suggestion":"Tea","notes":[${JSON.stringify(ERAS[0])},${JSON.stringify(ERAS[1])},{"id":"n3","descr`)],
  'as text in a call that broke off half way': ['length', call(`{"notes":${JSON.stringify(`[${JSON.stringify(ERAS[0])}, ${JSON.stringify(ERAS[1])}, {"id":"n3","descr`).slice(0, -1)}`)],
  'in plain text that broke off': ['length', { role: 'assistant', content: `{"notes":[${JSON.stringify(ERAS[0])},${JSON.stringify(ERAS[1])},{"id":"n3"` }],
  'twice over': ['stop', split(...[1, 2].map(() => JSON.stringify({ suggestion: 'Tea in two eras', notes: ERAS })))],
  'under one id': ['stop', call(JSON.stringify({ suggestion: 'Tea in two eras', notes: ERAS.map((note) => ({ ...note, id: 'n1' })) }))],
  'without ids': ['stop', call(JSON.stringify({ suggestion: 'Tea in two eras', notes: ERAS.map(({ id, ...note }) => note) }))],
  'under their ids': ['stop', call(JSON.stringify({ suggestion: 'Tea in two eras', notes: Object.fromEntries(ERAS.map(({ id, ...note }) => [id, note])) }))],
  'beside an empty one': ['stop', call(JSON.stringify({ suggestion: 'Tea in two eras', notes: [{}, { color: '#fff' }, ...ERAS] }))],
  // whole, by the strict check's rules, but for the line to the chat; and a note that says of no place it hangs on
  quiet: ['stop', call(JSON.stringify({ notes: [{ id: 'n1', description: 'Book the hall', isUpdate: false, parentCategoryIds: ['main'] }] }))],
  'one id for two': ['stop', call(JSON.stringify({ suggestion: 'Here', notes: [{ id: 'n1', description: 'Step 1' }], categories: [{ id: 'n1', description: 'Plan' }] }))],
  loose: ['stop', call(JSON.stringify({ suggestion: 'Here', notes: [{ id: 'n1', description: 'Step 1', isUpdate: false }] }))],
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
const seen = [], logged = []
// whether the provider honors a tool asked for by its name (Meta takes only tool choice "auto")
let takesNames = false
// whether Slatebox still pays for a second try today
let mayAgain = true
// the day's ceiling for Slatebox's own costs is reached; the person's own endpoint; a model to fall back on
let capReached = false, own = false, spare = false
let triedBy = null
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
meteor.mock('server/methods/ai/ai-settings', { aiSettings: {}, auxCredential: async () => null, guardedFetch: () => fetch, hosted: false, isServerAdmin: () => false, setAISettingsAudit() {}, surfaceOffFor: async () => null, resolveRequestConnection: async ({ useDefault, useFallback } = {}) => (useDefault || (useFallback && !spare) ? null : {
  ref: 'server:stub', scope: 'server', own, feature: 'generation', surface: 'generation', provider: 'stub', modelId: useFallback ? 'stub:other-1.0' : 'stub:muse-ember-1.0', ...(spare && !useFallback && { fallbackModelId: 'stub:other-1.0' }), rules: endpointRules({ hosted: false, level: 'server' }), label: 'muse-ember-1.0',
  connection: { name: 'stub', type: 'stub', baseUrl, model: 'muse-ember-1.0', apiKey: 'sk-test-road-0000', capabilities: { tools: true }, ...(takesNames && { toolChoice: 'named' }) } }) })
const { installMeter } = await import('../web/app/server/metering/context.mjs')
await import('../web/app/server/methods/openai.js')
setProviderSource(() => ({ stub: { _id: 'stub', preset: 'other', label: 'stub', baseUrl, protocol: 'openai-chat', auth: { style: 'bearer' }, toolChoice: 'auto', extraHeaders: {}, status: 'active' } }))
const { db } = meteor

beforeEach(async () => {
  takesNames = false
  mayAgain = true
  capReached = own = spare = false
  triedBy = null
  meteor.resetDb()
  for (const list of [seen, charged, logged]) list.length = 0
  installMeter({ enabled: () => true, begin: async () => ({ hold: null, route: 'balance' }), finish: async () => {}, absorbedCapReached: async () => capReached, giveBack: async () => {}, giveBackTry: async (action) => { triedBy = { ...action }; if (!mayAgain) return false; charged[charged.lastIndexOf('person')] = 'slatebox'; return true },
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
  for (const [how] of quiet) console[how] = (...said) => { logged.push(said.map(String).join(' ')) }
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
// (whoever would have paid, a balance here, reads that it cost nothing: metering/context.mjs drewNothing)
const FREE = ' Nothing was charged.'
const RAN_OUT = 'The agent ran out of room before it finished. Try again, or ask for something smaller.'

// Never more than one charge, and always told. What ran out of room is not asked for again.
for (const [name, words, again] of [['empty', UNUSABLE, true], ['words', UNUSABLE, true], ['outline', UNUSABLE, true], ['broken', UNUSABLE, true], ['cut', RAN_OUT], ['silent', RAN_OUT]]) {
  test(`a first drawing answered ${name}: ${again ? 'asked once more, paid by Slatebox' : 'asked once'}, charged once, told to the page when nothing comes`, async () => {
    if (again) {
      assert.deepEqual(await draw(name, 'drawn'), { asked: 2, person: 1, told: [] })
      assert.equal(await db.aiContent.countDocuments({ nodeId: { $exists: true } }), 1)
      await db.aiContent.deleteMany({})
      for (const list of [seen, charged]) list.length = 0
      assert.deepEqual(await draw(name, name, 'drawn'), { asked: 2, person: 1, told: [words + FREE] })
      await db.aiContent.deleteMany({})
      for (const list of [seen, charged]) list.length = 0
      mayAgain = false
    }
    assert.deepEqual(await draw(name, 'drawn'), { asked: 1, person: 1, told: [words + FREE] })
    assert.equal(await db.aiContent.countDocuments({ nodeId: { $exists: true } }), 0)
  })
}

test('a request the provider refuses is told and charges nobody', async () => {
  const { person, told } = await draw('refused', 'refused')
  assert.deepEqual([person, told.length], [0, 1])
})

for (const how of Object.keys(ANSWERS).filter((name) => / /.test(name) && name !== 'one id for two')) {
  test(`notes sent ${how} are drawn, asked and charged once`, async () => {
    assert.deepEqual(await draw(how), { asked: 1, person: 1, told: [] })
    const notes = await db.aiContent.find({ nodeId: { $exists: true } }).toArray()
    assert.deepEqual([notes.length, new Set(notes.map((note) => note.nodeId)).size], [2, 2])
    assert.ok(notes.every((note) => /^Era\s[12]$/.test(note.text ?? note.description ?? note.options?.text)), JSON.stringify(notes[0]))
  })
}

// (one note of the pitch deck's 34 is broken: "xPos": 80, "830,)
for (const [name, notes] of [['company', 31], ['pitch', 33]]) {
  test(`the ${name} answer that TEST lost is drawn`, async () => {
    assert.deepEqual(await draw(name), { asked: 1, person: 1, told: [] })
    assert.equal(await db.aiContent.countDocuments({ nodeId: { $exists: true } }), notes)
  })
}

// ---- what an answer in an odd form does to the slate and the chat, turn by turn (reader-one's findings, 2026-12-24)
const respond = (args) => JSON.stringify({ suggestion: 'Done', ...args })
const N = (id, description, more = {}) => ({ id, description, isUpdate: false, parentCategoryIds: ['main'], ...more })
const PART = 'Part of the agent’s answer could not be read, so something may be missing.'
const FIRST = split(respond({ notes: [N('n1', 'Era 1'), N('n2', 'Era 2')] }))
async function start() {
  meteor.resetDb()
  await db.users.insertOne({ _id: 'u1', orgId: null, emails: [{ address: 'a@qa.slatebox.invalid', verified: true }] })
  await db.slates.insertOne({ _id: 's1', shareId: 'sh1', userId: 'u1', options: {} })
}
let turns = 0
// each turn is one answer, or several when it is asked again
async function talk(kind, ...answersOfTurns) {
  let aid
  for (const list of answersOfTurns) {
    seen.length = charged.length = 0
    const names = [list].flat().map((message) => { const name = `turn ${turns += 1}`; ANSWERS[name] = message.role ? ['stop', message] : message; return name })
    await ask({ ...(aid && { aid }), isConversation: { id: kind }, functions: [RESPOND], function_call: null }, ...names)
    aid = (await db.aiContent.findOne({ humanDerived: true, prompt: { $exists: true } })).aid
  }
  const rows = (await db.aiContent.find({ nodeId: { $exists: true } }).toArray()).map((row) => ({ id: row.nodeId, text: row.text ?? row.description ?? row.options?.text, parents: row.parentCategoryIds ?? [], change: row.isUpdate === true, deleted: row.deleted === true }))
  return { asked: seen.length, person: charged.filter((who) => who === 'person').length, rows, texts: rows.filter((row) => !row.deleted).map((row) => row.text).sort(),
    chat: (await db.messages.find({ userId: 'ai' }).toArray()).map((row) => row.text) }
}
const TL = 'timeline-visualizer', EC = 'expert-collaborator'

test('the same call twice is one drawing and one charge, for a kind with strict rules too', async () => {
  const same = respond({ notes: [N('n1', 'Era 1'), N('n2', 'Era 2')], categories: [] })
  const { asked, person, texts, chat } = await talk(EC, [split(same, same)])
  assert.deepEqual([asked, person, texts, chat], [1, 1, ['Era 1', 'Era 2'], ['Done']])
})

test('two calls that both number from n1: every note is kept, and hangs on the one of its own call', async () => {
  const two = (a, b) => respond({ notes: [N('n1', a), N('n2', b, { parentCategoryIds: ['note_n1'] })] })
  const { rows, texts } = await talk(TL, [split(two('Era 1', 'Era 2'), two('Era 3', 'Era 4'))])
  assert.deepEqual(texts, ['Era 1', 'Era 2', 'Era 3', 'Era 4'])
  const named = (text) => rows.find((row) => row.text === text)
  assert.deepEqual([named('Era 2').parents, named('Era 4').parents], [[named('Era 1').id], [named('Era 3').id]])
})

test('calls that can\'t be read are a broken answer, not an empty one', async () => {
  const cut = respond({ notes: [N('n1', 'Era 1')] }).slice(0, 40)
  const later = await talk(TL, [FIRST], [split(cut, cut), split(respond({ notes: [N('n3', 'Era 3')] }))])
  assert.deepEqual([later.asked, later.texts], [2, ['Era 1', 'Era 2', 'Era 3']])
  await start()
  assert.deepEqual((await talk(TL, [['length', split(cut, cut)]])).chat, [RAN_OUT + FREE])
})

test('a whole call beside a broken one is drawn, and the chat says that something may be missing', async () => {
  const { texts, chat } = await talk(TL, [['length', split(respond({ notes: [N('n1', 'Era 1')] }), respond({ notes: [N('n2', 'Era 2'), N('n3', 'Era 3')] }).slice(0, -30))]])
  assert.deepEqual([texts, chat], [['Era 1', 'Era 2'], [`Done. ${PART}`]])
})

for (const [how, note] of [['beside its name', { isUpdate: true, note: { id: 'n1', description: 'Era ONE' } }], ['under its id', { n1: { description: 'Era ONE', isUpdate: true } }], ['under its id, with no flag', { n1: { description: 'Era ONE' } }]]) {
  test(`a change sent ${how} changes that note and adds none`, async () => {
    const { rows, chat } = await talk(TL, [FIRST], [split(respond({ notes: note.isUpdate ? [note] : note }))])
    assert.deepEqual(rows.map((row) => [row.id, row.text, row.change]), [['note_n1', 'Era ONE', true], ['note_n2', 'Era 2', false]])
    assert.deepEqual(chat, ['Done', 'Done'])
  })
}

test('a change that names no note adds none: the chat says so, and a kind with strict rules asks again', async () => {
  const nameless = split(respond({ suggestion: 'I renamed Era 1', notes: [{ isUpdate: true, note: { description: 'Era ONE' } }] }))
  const loose = await talk(TL, [FIRST], [nameless])
  assert.deepEqual(readLists({ notes: [{ isUpdate: 'true', description: 'Era ONE' }] }).notes, [])
  assert.deepEqual([loose.asked, loose.texts, loose.chat.at(-1)], [1, ['Era 1', 'Era 2'], `I renamed Era 1. ${PART}`])
  await start()
  const strict = await talk(EC, [FIRST], [nameless, split(respond({ notes: [N('n1', 'Era ONE', { isUpdate: true })] }))])
  assert.deepEqual([strict.asked, strict.texts, strict.chat], [2, ['Era 2', 'Era ONE'], ['Done', 'Done']])
})

test('notes sent as plain words are asked for again by a kind with strict rules', async () => {
  const { asked, texts } = await talk(EC, [split(respond({ notes: 'Era 1, then Era 2' })), FIRST])
  assert.deepEqual([asked, texts], [2, ['Era 1', 'Era 2']])
})

test('one entry that is nothing does not cost a first drawing its notes, nor a second charge', async () => {
  const { asked, texts, chat } = await talk(EC, [split(respond({ notes: [null, N('n1', 'Era 1')] }))])
  assert.deepEqual([asked, texts, chat], [1, ['Era 1'], [`Done. ${PART}`]])
})

// One entry with a field that is not what it should be, beside two good notes: the good notes are drawn, by one answer that is
// charged once, for every kind of slate, as its first drawing and on a later turn.
const ODD = [null, 7, true, {}, { a: 1 }, [], [null, 3], [{ id: 'main' }]]
const FIELDS = ['parentCategoryIds', 'description', 'noun', 'id', 'isUpdate', 'imageSearch']
const odds = FIELDS.flatMap((field) => ODD.map((value, i) => ({ how: `${field} ${JSON.stringify(value)}`, entry: { ...N(`${field}${i}`, 'Odd'), [field]: value } })))
  .concat([null, 7, 'Tea', []].map((entry) => ({ how: `an entry that is ${JSON.stringify(entry)}`, entry })))
const besideGood = (...entries) => respond({ notes: [...entries, N('g1', 'Good 1'), N('g2', 'Good 2')] })
const goodOf = (texts) => texts.filter((text) => /^Good [12]$/.test(text)).length

test('one odd entry never refuses the good notes beside it, whatever is odd about it', () => {
  const wrong = []
  for (const { how, entry } of odds) for (const first of [true, false]) {
    const args = JSON.parse(besideGood(entry))
    const refused = validateGenerationResponse({ toolCall: { name: 'respond', arguments: args }, first })
    if (args.notes.some((note) => /object/.test(note.id) || ['description', 'noun', 'imageSearch'].some((key) => key in note && typeof note[key] !== 'string'))) wrong.push(`${how}: kept as it came`)
    const parents = () => args.notes.map((note) => normalizeGenerationParentIds(note.parentCategoryIds, { noteIds: args.notes.map((one) => one.id) }))
    try { if (refused || goodOf(args.notes.map((note) => note.description)) !== 2 || parents().length < 2) wrong.push(`${how}: ${refused?.code}`) } catch (fault) { wrong.push(`${how}: ${fault.message}`) }
  }
  assert.deepEqual(wrong, [])
  const { notes } = readLists({ notes: [{ id: 5, description: 7 }, { id: 'n2', description: ['Tea', 3] }] })
  assert.deepEqual(notes.map((note) => [note.id, note.description]), [['5', '7'], ['n2', 'Tea 3']])
})

for (const kind of KINDS.map((one) => one._id)) {
  test(`all of them in one answer cost nobody the good notes: ${kind}`, async () => {
    for (const turns of [[], [[FIRST]]]) {
      await start()
      const { asked, person, texts, chat } = await talk(kind, ...turns, [split(besideGood(...odds.map((one) => one.entry)))])
      assert.deepEqual([asked, person, goodOf(texts), chat.at(-1)], [1, 1, 2, `Done. ${PART}`])
    }
  })
}

test('words that can\'t be read never empty a note that is there, and are no empty box', async () => {
  for (const kind of [EC, TL]) for (const description of [{ a: 1 }, [{ id: 'main' }]]) {
    await start()
    const { asked, person, rows, chat } = await talk(kind, [FIRST], [split(respond({ notes: [N('n1', description, { isUpdate: true }), N('n4', description), N('n3', 'Era 3')] }))])
    assert.deepEqual([asked, person, rows.map((row) => [row.id, row.text, row.change])], [1, 1, [['note_n1', 'Era 1', false], ['note_n2', 'Era 2', false], ['note_n3', 'Era 3', false]]], `${kind} ${JSON.stringify(description)}`)
    assert.equal(chat.at(-1), `Done. ${PART}`)
  }
  // no words and nothing else to show is no note either; a background without words is one
  const { notes } = readLists({ notes: [{ id: 'a', description: {} }, { id: 'b', description: [], width: 900, height: 500 }, { id: 'c', isUpdate: true, description: {}, color: '#fff' }, { id: 'd', description: { a: 1 }, noun: 'ship' }, { id: 'e', description: '', width: 900 }] })
  assert.deepEqual(notes.map((note) => note.id), ['b', 'c', 'd', 'e'])
})

test('an odd flag on a note that is there changes that note, once, and what a strict kind can\'t show is left out and said', async () => {
  for (const [kind, flag] of [[EC, undefined], [EC, null], [EC, 'true'], [EC, {}], [TL, null], [TL, 'true'], [TL, 'false']]) {
    await start()
    const { asked, person, rows } = await talk(kind, [FIRST], [split(respond({ notes: [N('n1', 'Era ONE', { isUpdate: flag }), N('n3', 'Era 3', { isUpdate: flag })] }))])
    assert.deepEqual([asked, person, rows.map((row) => [row.id, row.text])], [1, 1, [['note_n1', 'Era ONE'], ['note_n2', 'Era 2'], ['note_n3', 'Era 3']]], `${kind} ${JSON.stringify(flag)}`)
    if (flag !== 'true') assert.deepEqual(rows.map((row) => row.change), [true, false, false], `${kind} ${JSON.stringify(flag)}`)
  }
  await start()
  const { asked, texts, chat } = await talk(EC, [split(respond({ notes: [N('n1', 'Era 1'), N('n2', '  ')] }))])
  assert.deepEqual([asked, texts, chat], [1, ['Era 1'], [`Done. ${PART}`]])
})

test('what stands behind the notes in the same text goes to its place: deletions, categories, the words', async () => {
  const text = `${JSON.stringify([N('n3', 'Era 3')])}, "deleteNoteIds": ["n1"], "categories": [${JSON.stringify(N('c1', 'Asia'))}], "suggestion": "Took out Era 1."`
  const { rows, texts, chat } = await talk(TL, [FIRST], [split(JSON.stringify({ notes: text }))])
  assert.deepEqual(texts, ['Asia', 'Era 2', 'Era 3'])
  assert.deepEqual(rows.filter((row) => row.deleted).map((row) => row.id), ['note_n1'])
  assert.ok(rows.some((row) => row.id === 'category_c1'))
  assert.ok(chat.includes('Took out Era 1.'), chat.join(' / '))
})

test('the same with one broken note: the others are drawn, no category becomes a note', async () => {
  const text = `[${JSON.stringify(N('n1', 'Era 1'))}, {"id":"n2","xPos":80,"83}, ${JSON.stringify(N('n3', 'Era 3'))}], "categories": [${JSON.stringify(N('c1', 'Asia'))}, ${JSON.stringify(N('c2', 'Africa'))}], "suggestion": "Tea by land"`
  const { rows, chat } = await talk(TL, [split(JSON.stringify({ notes: text }))])
  assert.deepEqual(rows.map((row) => row.id).sort(), ['category_c1', 'category_c2', 'note_n1', 'note_n3'])
  assert.deepEqual(chat, [`Tea by land. ${PART}`])
})

test('nothing is said of missing parts when nothing is missing, and no mark of ours is kept for the next turn', async () => {
  const { chat } = await talk(TL, [FIRST])
  assert.deepEqual(chat, ['Done'])
  const cut = await talk(TL, [['length', call(`{"suggestion":"Tea","notes":[${JSON.stringify(ERAS[0])},{"id":"n3","descr`)]])
  assert.match(cut.chat.at(-1), /something may be missing/)
  assert.doesNotMatch(JSON.stringify(await db.aiContent.find({ 'prompt.role': 'assistant' }).toArray()), /something may be missing/)
})

test('an answer that only talks about notes is no drawing', () => {
  for (const text of ['{ "notes": [] }', 'I would send { "id": "n1" } for each note.', 'A note has "notes": [ and a color {red}.', '[1, 2]', 'x', null]) assert.equal(drawingIn(text), null, String(text))
})

test('a first drawing without a note is in the log, once a try: which kind and why, none of its words', async () => {
  await ask({ isConversation: { id: TL }, functions: [RESPOND], function_call: null }, 'words', 'words')
  const lines = logged.filter((line) => /a first drawing without a note/.test(line)).map((line) => JSON.parse(line.slice(line.indexOf('{'))))
  assert.deepEqual(lines.map((line) => [line.kind, line.try]), [[TL, 1], [TL, 2]])
  for (const line of lines) assert.ok(line.why, JSON.stringify(line))
  assert.doesNotMatch(logged.join('\n'), /Here is your plan/)
  // a browser sends the kind: only one of ours is written
  for (const id of ['Tea for Mrs Miller', { note: 'Tea for Mrs Miller' }]) {
    logged.length = 0
    await start()
    await ask({ isConversation: { id }, functions: [RESPOND], function_call: null }, 'words', 'words')
    assert.match(logged.join('\n'), /a first drawing without a note.*"kind":"other"/)
    assert.doesNotMatch(logged.join('\n'), /Miller/)
  }
})

test('an Anthropic answer in several calls is read whole as well', () => {
  const use = (input, i) => ({ type: 'tool_use', id: `t${i}`, name: 'respond', input })
  const { toolCall } = normalizeProviderResponse({ provider: 'anthropic', response: { content: [use({}, 0), use({ notes: [N('n1', 'Era 1')] }, 1), use({ notes: [N('n2', 'Era 2')] }, 2)] } })
  assert.deepEqual(toolCall.arguments.notes.map((note) => note.description), ['Era 1', 'Era 2'])
})

test('words in place of a picture\'s name are drawn as words by the pipeline itself', async () => {
  const PICKS = KINDS.find((kind) => kind._id === TL).ai.decisionTree.inline.functions
  ANSWERS.labels = ['stop', call(respond({ notes: [N('n1', 'Our roof', { noun: 'title' }), { id: 'n2', noun: 'HOW IT WORKS', parentCategoryIds: ['main'] }] }))]
  await ask({ isConversation: { id: TL }, functions: PICKS, function_call: null }, 'labels')
  const rows = await db.aiContent.find({ nodeId: { $exists: true } }).toArray()
  assert.deepEqual(rows.map((row) => (row.text ?? row.description).replace(/\s+/g, ' ')), ['Our roof', 'HOW IT WORKS'])
  assert.ok(rows.every((row) => !row.nouns?.includes('M0,0')), JSON.stringify(rows.map((row) => row.nouns)))
})

test('the last note is drawn too, whatever stands around the answer or is broken before it', async () => {
  const three = [N('n1', 'Era 1'), N('n2', 'Era 2'), N('n3', 'Era 3')], whole = JSON.stringify({ suggestion: 'Tea.', notes: three })
  for (const text of [`As agreed [with you]: ${whole}`, `${whole} Shall I add {more}?`, `{"name":"respond","arguments":${whole}}`]) {
    const read = drawingIn(text)
    assert.deepEqual(read?.notes.map((note) => note.description), ['Era 1', 'Era 2', 'Era 3'], text.slice(0, 30))
    assert.equal(read.suggestion, 'Tea.')
  }
  const broken = drawingIn(whole.replace('"id":"n2"', '"id":"n2","x":"8'))
  assert.deepEqual(broken.notes.map((note) => note.description), ['Era 1', 'Era 3'])
  assert.equal(broken[PARTLY], 'lists')
})

test('a long run of anything takes no time: nobody else is answered while the server reads', () => {
  const runs = [' ', '\t', '\n', '\r\n', '\\', '\\"', '"', '[', ']', '{', '}', ',', ':', '},{', '} , {', '},', '"notes":', '"notes" : "', '"suggestion":"', '{"notes":[', '{"note":', 'a ', '1. ', '\\n', '\u0000']
  const slow = []
  for (const run of runs) {
    const long = run.repeat(Math.ceil(100_000 / run.length))
    const texts = [long, `{"notes":${long}`, `{"notes"${long}`, `{"notes":"${long}`, `{"notes":[{"id":"n1","description":"Era 1"}${long}`, `{"notes":[{"id":"n1"${long}`, `{"suggestion":"${long}`, `{"suggestion"${long}`]
    for (const [i, text] of texts.entries()) for (const [how, read] of [['text', () => drawingIn(text)], ['a list', () => readLists({ notes: text })], ['ids', () => readLists({ deleteNoteIds: text })], ['two calls', () => joinCalls([WHOLE, text])]]) {
      const from = performance.now()
      read()
      const took = performance.now() - from
      if (took > 250) slow.push(`${JSON.stringify(run)} ${i} ${how}: ${Math.round(took)} ms`)
    }
  }
  assert.deepEqual(slow, [])
})

test('"none" in place of a list is no list and nothing missing; a list in a wrapper is read', () => {
  for (const none of ['none', 'None', 'null', '', false, null]) {
    const read = readLists({ notes: [N('n1', 'Era 1')], categories: none })
    assert.equal(read[PARTLY], undefined, String(none))
    assert.deepEqual(read.categories ?? [], [])
  }
  assert.deepEqual(readLists({ notes: { items: [N('n1', 'Era 1')] } }).notes.map((note) => note.id), ['n1'])
})

test('notes to take out are taken out, also when their ids come as text', async () => {
  for (const ids of ['["n1"]', 'n1', ['n1']]) {
    await start()
    const { rows, chat } = await talk(TL, [FIRST], [split(respond({ suggestion: 'Gone', deleteNoteIds: ids }))])
    assert.deepEqual(rows.filter((row) => row.deleted).map((row) => row.id), ['note_n1'], JSON.stringify(ids))
    assert.ok(chat.includes('Gone'), chat.join(' / '))
  }
})

test('when the call with the replacements broke off, nothing is taken out, and that is said', async () => {
  const { texts, chat } = await talk(TL, [FIRST], [split(respond({ suggestion: 'Replaced', deleteNoteIds: ['n1'], notes: [N('n3', 'Era 3')] }), respond({ notes: [N('n4', 'Era 4')] }).slice(0, 40))])
  assert.deepEqual([texts, chat.at(-1)], [['Era 1', 'Era 2', 'Era 3'], `Replaced. ${PART}`])
})

test('the same deletion sent twice is one', () => {
  const twice = joinCalls([1, 2].map(() => JSON.stringify({ suggestion: 'Out', deleteNoteIds: ['n1'] })))
  assert.deepEqual(twice.deleteNoteIds, ['n1'])
})

test('a change that names no place leaves the note where it is', () => {
  const page = readFileSync(new URL('../web/app/imports/api/common/ai.js', import.meta.url), 'utf8')
  assert.match(page, /const moveX = isPlace\(nodeToCreate\.xPos\) \? xPos - \(is\.x \?\? is\.xPos\) : 0\n\s*const moveY = isPlace\(nodeToCreate\.yPos\) \? yPos - \(is\.y \?\? is\.yPos\) : 0\n\s*if \(moveX \|\| moveY\)/)
})

test('the page puts a drawn note where drawnPlace says', () => {
  const page = readFileSync(new URL('../web/app/imports/api/common/ai.js', import.meta.url), 'utf8')
  assert.match(page, /let xPos = drawnPlace\(slate\.options\.viewPort\.left, nodeToCreate\.xPos\)\n\s*let yPos = drawnPlace\(slate\.options\.viewPort\.top, nodeToCreate\.yPos\)/)
})

test('a note without an id gets one no earlier answer had; a change that names no note is left out; no word reaches the log', () => {
  const read = () => readLists({ notes: [{ description: 'Era 1' }, { id: 7, description: 'Era 2' }, { isUpdate: true, description: 'Era 9' }] }).notes
  const [one, two] = [read(), read()]
  assert.deepEqual(one.map((note) => note.description), ['Era 1', 'Era 2'])
  assert.equal(one[1].id, '7')
  assert.notEqual(one[0].id, two[0].id)
  const whole = { suggestion: 'Tea', categories: [], notes: [{ id: 'n1', description: 'Era 1', isUpdate: false, parentCategoryIds: ['main'] }] }
  assert.deepEqual(readLists(structuredClone(whole)), whole)
  assert.doesNotMatch(JSON.stringify(shapeOf({ 'My secret plan': 'Tea', notes: [{ description: 'Tea' }] }, { content: 'Tea' })), /secret|Tea/)
})

test('slides, timelines and pitch decks: words in `noun` are shown as words, a plain name stays a picture', () => {
  const asks = (id) => picksWordsOrPicture(KINDS.find((kind) => kind._id === id).ai.decisionTree.inline.functions)
  assert.deepEqual(['timeline-visualizer', 'dynamic-presentation', 'pitch-deck-writer', 'traditional-slide-deck-presentation', 'scribe', 'expert-collaborator'].map(asks), [true, true, true, true, false, false])
  const notes = [{ noun: 'title', description: 'Our roof' }, { noun: 'slide background' }, { noun: 'HOW IT WORKS' }, { noun: 'Verified profiles' }, { noun: 'solar panel' }, { noun: 'rocket', description: ' ' }, { noun: 'árbol' }, { noun: 'Rounded Rectangle' }, { noun: 'headline' }]
  wordsNotPictures(notes)
  assert.deepEqual(notes, [{ description: 'Our roof' }, {}, { description: 'HOW IT WORKS' }, { description: 'Verified profiles' }, { noun: 'solar panel' }, { noun: 'rocket', description: ' ' }, { noun: 'árbol' }, {}, {}])
})

test('a note at 0 is drawn there, beside the others; only one without a place is left to the layout', () => {
  assert.deepEqual([0, 60, '60', undefined, null, 'left'].map((at) => drawnPlace(500, at)), [500, 560, 560, 10000, 10000, 10000])
})

test('a slate whose view has no corner of its own places notes from 0, not at "not a number"', () => {
  assert.deepEqual([undefined, null, NaN].map((from) => drawnPlace(from, 60)), [60, 60, 60])
})

test('a kind with a strict check: a drawing that only misses its line for the chat is drawn; any other fault is asked for once more', async () => {
  const strict = { ...KINDS.find((kind) => kind._id === 'expert-collaborator') }
  const opts = { isConversation: { id: strict._id }, functions: structuredClone(strict.ai.decisionTree.inline.functions), function_call: null, useStrictGenerationValidation: true, validateResponse: undefined }
  await ask(opts, 'quiet')
  assert.deepEqual([seen.length, charged], [1, ['person']])
  assert.equal(await db.aiContent.countDocuments({ nodeId: { $exists: true } }), 1)
  for (const list of [seen, charged]) list.length = 0
  await db.aiContent.deleteMany({})
  await ask(opts, 'loose')
  assert.deepEqual([seen.length, charged, await db.aiContent.countDocuments({ nodeId: { $exists: true } })], [1, ['person'], 1])
  for (const list of [seen, charged]) list.length = 0
  await db.aiContent.deleteMany({})
  await ask(opts, 'one id for two', 'quiet')
  assert.deepEqual([seen.length, charged], [2, ['slatebox', 'person']])
  assert.equal(await db.aiContent.countDocuments({ nodeId: { $exists: true } }), 1)
})

test('the second try is asked for as plain text, without the tool, and within the drawing\'s one deadline', async () => {
  assert.deepEqual(await draw('empty', 'in fenced text'), { asked: 2, person: 1, told: [] })
  assert.equal(await db.aiContent.countDocuments({ nodeId: { $exists: true } }), 2)
  const [one, two] = seen
  assert.equal(one.tools.length, 1)
  assert.equal(two.tools, undefined)
  assert.match(lastWords(two), /as plain text: one JSON object/)
  assert.match(lastWords(two), /"notes"/)
  assert.doesNotMatch(JSON.stringify(two.messages), /one call of the respond function/)
})

test('an answer without a drawing never goes to the model to fall back on: the person would pay for both', async () => {
  spare = true
  mayAgain = false
  await draw('broken')
  assert.deepEqual([seen.length, charged.length], [1, 1])
})

test('no second try once the day\'s ceiling is reached; a person\'s own endpoint is known to the meter as theirs', async () => {
  capReached = true
  assert.equal((await draw('empty')).asked, 1)
  assert.equal(triedBy, null)
  capReached = false
  own = true
  await draw('empty', 'empty')
  assert.equal(triedBy.ownServed, true)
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

// The next words go out with the drawing as the call it was, whichever way the request hands its answer over: a call's
// arguments, a question in plain text (wrapped as text), and rows kept before 2026-12-24.
const next = async (aid) => {
  seen.length = 0
  await ask({ aid, content: ['add one about the budget'], isConversation: { id: 'timeline-visualizer' }, functions: [RESPOND], function_call: null }, 'drawn')
  assert.equal(seen.length, 1)
  assert.match(lastWords(seen[0]), /add one about the budget/)
  return seen[0].messages
}
for (const [name, how, args] of [['a drawing', 'drawn', WHOLE], ['a question in plain text', 'asks', JSON.stringify({ suggestion: 'What should the diagram show?' })]]) {
  test(`after ${name}, the next words reach the agent, with that turn as the call it was`, async () => {
    await draw(how)
    const { aid } = await db.aiContent.findOne({ humanDerived: true, prompt: { $exists: true } })
    const messages = await next(aid)
    assert.deepEqual(messages.map((m) => m.role), ['user', 'assistant', 'tool', 'user'])
    assert.equal(messages[1].tool_calls[0].function.name, 'respond')
    assert.deepEqual(JSON.parse(messages[1].tool_calls[0].function.arguments), JSON.parse(args))
    assert.equal(messages[2].tool_call_id, messages[1].tool_calls[0].id)
  })
}
test('a later turn answered with nothing at all is told so and costs nothing; one with only words is an answer', async () => {
  await draw('drawn')
  const { aid } = await db.aiContent.findOne({ humanDerived: true, prompt: { $exists: true } })
  const turn = async (how) => {
    await db.aiContent.deleteMany({ abort: true })
    await db.messages.deleteMany({})
    await ask({ aid, content: ['add one about the budget'], isConversation: { id: 'timeline-visualizer' }, functions: [RESPOND], function_call: null }, how)
    return (await db.messages.find({ userId: 'ai' }).toArray()).map((row) => row.text)
  }
  assert.deepEqual(await turn('empty'), [UNUSABLE + FREE])
  assert.deepEqual(await turn('words'), ['Here is your plan.'])
  assert.equal(await db.aiContent.countDocuments({ nodeId: { $exists: true } }), 1, 'the slate keeps what it had')
})
test('a turn kept wrapped as text is unwrapped, one that was cut off is left out', async () => {
  await draw('drawn')
  const { aid } = await db.aiContent.findOne({ humanDerived: true, prompt: { $exists: true } })
  const keep = (function_call) => db.aiContent.updateMany({ aid, 'prompt.role': 'assistant' }, { $set: { 'prompt.function_call': function_call } })
  await keep({ content: [], arguments: WHOLE })
  assert.deepEqual(JSON.parse((await next(aid))[1].tool_calls[0].function.arguments), JSON.parse(WHOLE))
  for (const broken of [{ content: [], arguments: WHOLE.slice(0, 30) }, { content: [] }, null]) {
    await keep(broken)
    assert.ok((await next(aid)).every((m) => m.role === 'user'), JSON.stringify(broken))
  }
})

// Two timelines of ten were answered with their outline in words (TEST, 2026-12-24): nothing named the tool.
const lastWords = (request) => String(request.messages.at(-1).content?.[0]?.text ?? request.messages.at(-1).content)
for (const kind of KINDS) {
  const { functions, function_call: named } = kind.ai.decisionTree.inline
  const opts = { isConversation: { id: kind._id }, functions: JSON.parse(JSON.stringify(functions)), function_call: named }
  test(`${kind._id}: the first drawing names the tool and asks for it in words, a later turn does neither`, async () => {
    takesNames = true
    mayAgain = false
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
  mayAgain = false
  assert.deepEqual(await draw('outline'), { asked: 1, person: 1, told: [UNUSABLE + FREE] })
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

// ---- the brief the first agent wrote for the drawing agent, put on the slate itself (TEST, 2026-12-30)
const BRIEF = 'Clear left-to-right diagram of the shop. Browser: place at left as the customer entry point, light tint of blue. Web server: place in the center as the core hub, labeled large. Database: place at right, shaped as a cylinder. Legend at the bottom, ample spacing, no extra parts.'
const NOTED = [N('n1', 'Browser: the entry point on the far left, with a browser icon, labeled large, in a light tint of blue'), N('n2', 'Database')]
const shop = async (asked, ...all) => {
  const names = all.map((notes) => { const name = `turn ${turns += 1}`; ANSWERS[name] = ['stop', split(respond({ notes }))]; return name })
  await ask({ isConversation: { id: 'scribe' }, functions: [RESPOND], function_call: null, content: [`Create the notes about: a web shop. ${BRIEF}`], ...(asked !== undefined && { asked }) }, ...names)
  const texts = (await db.aiContent.find({ nodeId: { $exists: true } }).toArray()).map((row) => row.text ?? row.description ?? row.options?.text).sort()
  return { asked: seen.length, person: charged.filter((who) => who === 'person').length, texts, told: (await db.aiContent.find({ abort: true, aiDerived: true }).toArray()).map((row) => row.text) }
}
const ASKED = 'Diagram of a web shop: browser, web server, database'

test('the brief written as a note is no drawing: asked once more, and only the second is charged', async () => {
  assert.deepEqual(await shop(ASKED, NOTED, [N('n1', 'Browser'), N('n2', 'Database')]), { asked: 2, person: 1, texts: ['Browser', 'Database'], told: [] })
  assert.ok(logged.some((line) => /without a note/.test(line) && /"why":"brief"/.test(line)))
  assert.ok(!logged.some((line) => line.includes('light tint of blue')), 'its words are not logged')
})

test('the brief written a second time is left out, and with nothing beside it nothing was made', async () => {
  assert.deepEqual(await shop(ASKED, NOTED, NOTED), { asked: 2, person: 1, texts: ['Database'], told: [] })
  await start()
  for (const list of [seen, charged]) list.length = 0
  assert.deepEqual(await shop(ASKED, NOTED.slice(0, 1), NOTED.slice(0, 1)), { asked: 2, person: 1, texts: [], told: [UNUSABLE + FREE] })
})

test('long words the person wrote themselves stay as they are, and a page that sends none is asked nothing new', async () => {
  for (const own of [`Diagram of a web shop with a browser icon on the far left, labeled, in blue tints`, `Write this on it: ${NOTED[0].description}`, undefined]) {
    await start()
    for (const list of [seen, charged]) list.length = 0
    const { asked, person, texts } = await shop(own, NOTED)
    assert.deepEqual([asked, person, texts.length], [1, 1, 2])
  }
})

test('a branch gets an icon for a thing the agent names, none for the shape it is drawn in', async () => {
  const names = `turn ${turns += 1}`
  ANSWERS[names] = ['stop', split(respond({ categories: [['c1', 'Browser', 'laptop'], ['c2', 'Database', 'rectangle'], ['c3', 'Cache', ' Rounded rectangle'], ['c4', 'Title', undefined]].map(([id, words, noun]) => ({ ...N(id, words), noun })) }))]
  await ask({ isConversation: { id: 'scribe' }, functions: [RESPOND], function_call: null, defaultShapes: { category: 'roundedRect', note: 'stickyNote' } }, names)
  const rows = await db.aiContent.find({ nodeId: { $exists: true } }).toArray()
  assert.deepEqual(rows.map((row) => [row.description, row.nouns.length]).sort(), [['Browser', 2], ['Cache', 1], ['Database', 1], ['Title', 1]])
})

test('a branch that only says the title again is left out, what hangs on it hangs on the title, and nothing is asked twice', async () => {
  const part = (id, words, parent) => ({ ...N(id, words), parentCategoryIds: [parent] })
  const web = [part('c1', 'Web Shop', 'main'), part('c2', 'Browser', 'c1'), part('c3', 'Database', 'c1')]
  for (const [stands, texts, tops] of [['Web Shop Diagram', ['Browser', 'Database'], 2], [undefined, ['Browser', 'Database', 'Web Shop'], 1]]) {
    const name = `turn ${turns += 1}`
    ANSWERS[name] = ['stop', split(respond({ categories: web }))]
    seen.length = 0
    await db.aiContent.deleteMany({})
    await ask({ isConversation: { id: 'scribe' }, functions: [RESPOND], function_call: null, mainNodeId: 'title', ...(stands && { stands }) }, name)
    const rows = await db.aiContent.find({ nodeId: { $exists: true } }).toArray()
    assert.deepEqual([seen.length, rows.map((row) => row.description).sort(), rows.filter((row) => (row.parentCategoryIds ?? []).includes('title')).length], [1, texts, tops])
  }
})
