// What only the person knows is never made up for them (server/own-facts.mjs): the agent says by the meaning of the ask, in the
// call that draws, whether such facts are needed, and every door goes by it. Stand-in agents here; the real runner.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { renderExecTool } from '../web/app/server/actions/client-render.mjs'
import { createCanvasConversation, sessionPrincipal } from '../web/app/server/exec/conversation.mjs'
import { EXEC_LIMITS } from '../web/app/server/exec/limits.mjs'
import { chatPrompts, chatSystemValues, askTool } from '../web/app/server/methods/ai/exec-chat.mjs'
import { promptText } from '../web/app/server/ai-control/prompts/index.mjs'
import { OWN_FACTS_WORDS, deciding, decided, draftBy, heldBack, ownFactsOn, ownOfDraft, readOwnFacts, strangeNumbers, toolSaid, turnBy, turnOf, wayTo, withOwnFacts } from '../web/app/server/own-facts.mjs'
import { filesForAgent } from '../web/app/server/chat-files/prompt.mjs'
import { listedIn } from '../web/app/server/exec/named-list.mjs'
import { boardFor, describedBoard } from '../web/app/server/tool-boards/draft.mjs'
import { buildProblems } from '../web/app/server/personal/core.mjs'
import { factsRequest } from '../web/app/server/infographics/facts.mjs'
import { pointsBy, pointsFunctions } from '../web/app/server/methods/presentationPoints.mjs'
import { prepareLaneReply } from '../web/app/server/methods/lane-chat.mjs'
import { previewCheck } from '../web/app/imports/api/common/conversation-preview.mjs'
import { heldSummary } from '../web/app/server/agents/teammate.mjs'
import { makeExecWorld } from './exec-test-world.mjs'

// (finished pages are made only where designs are on)
process.env.SLATEBOX_DESIGN = '1'

const JIRA = [{ name: 'Jira, Confluence and Loom', cardId: 'atlassian' }]
const ops = (list) => `return await slatebox.slates.applyOperations({shareId:"demo", expectedRevision:0, plan:{message:"Drew it", operations:${JSON.stringify(list)}}})`
const draw = (...texts) => ops(texts.map((text) => ({ kind: 'add_nodes', count: 1, shape: 'rectangle', text })))
const not = (code) => ({ ownFacts: 'not_needed', code })
const missing = (say, more = {}) => ({ ownFacts: 'missing', ownFactsSay: say, code: '', ...more })
const examples = (code, say = 'These are examples: put your own in their place.', exampleWord = 'Example') => ({ ownFacts: 'examples', ownFactsSay: say, exampleWord, code })

function setUp(t, answers, { tools = [], may = true } = {}) {
  const world = makeExecWorld({ limits: { ...EXEC_LIMITS, cpuMs: 1500, wallMs: 8000, killGraceMs: 2000 } })
  t.after(() => world.close())
  const { name, description, inputSchema } = renderExecTool(world.exec.manifest).exec
  const conversation = createCanvasConversation({ registry: world.registry, gate: world.exec.gate, service: world.exec.service, manifest: world.exec.manifest, tool: { name, description, parameters: inputSchema },
    toolsOf: () => ({ tools: async () => tools, may: async () => may }) })
  const seen = []
  const model = async (request) => ({ toolCall: { name: 'exec', arguments: { intent: 'Draw', ...answers[Math.min(seen.push(request) - 1, answers.length - 1)] } }, rejected() {} })
  const board = structuredClone(world.slate('demo'))
  const ask = (message, history = [], more = {}) => conversation.preview({ principal: sessionPrincipal('owner', 'conn-1'), shareId: 'demo', board: structuredClone(board), message, history, id: 'B'.repeat(17), useAI: true, model, ...more })
  return { ask, seen, board }
}
const drawn = (answer) => answer.canvas.nodes.map((node) => node.options.text)

test('public knowledge is drawn as it is: every right name stays, nothing is asked twice, nothing is said', async (t) => {
  for (const [message, texts] of [
    ['Checklist of the four gospels and who wrote them', ['Matthew', 'Mark', 'Luke', 'John']],
    ['Organize the Beatles songs by who wrote them', ['Lennon: Help!', 'Harrison: Something', 'McCartney: Yesterday']],
    ['Plan our next sprint with an owner for each step', ['Sign-in page: engineering lead', 'Copy: writer']],
    ['Write the tickets for the new sign-up page', ['Sign-up form', 'Welcome mail']],
  ]) {
    const s = setUp(t, [not(draw(...texts))], { tools: JIRA }), answer = await s.ask(message)
    assert.deepEqual([drawn(answer), s.seen.length, answer.warnings], [texts, 1, []], message)
  }
})

test('own facts nobody gave: the sentence in their language, nothing drawn, nothing charged, and the way to them', async (t) => {
  const refused = [{ message: 'Put our open Jira tickets on a slate', reply: 'Slatebox has not read your Jira. Paste the tickets here.' }]
  for (const [message, say, from, history, tools, way] of [
    ['same as last time but as sticky notes', 'Your Jira tickets are not here. Paste them, or connect Jira.', 'Jira', refused, [], { connect: 'Jira' }],
    ['same as last time but as sticky notes', 'Your Jira tickets are not here.', 'Jira tickets', refused, JIRA, { toolBoard: 'a board of my Jira issues' }],
    ['Org chart of our team with names', 'Who is on your team, and who reports to whom?', undefined, [], [], {}],
    ['¿Qué lanzamos la semana pasada? Ponlo en tarjetas', '¿Qué lanzaron? Pégalo aquí.', undefined, [], [], {}],
    ['Bring in the bugs customers reported this month', 'Paste the bugs here.', 'Zendesk', [], [], {}],
  ]) {
    const s = setUp(t, [missing(say, { ownFactsFrom: from })], { tools }), answer = await s.ask(message, history)
    assert.deepEqual([answer.reply, answer.canvas, answer.nothingMade, answer.writes, s.seen.length], [say, undefined, true, [], 1], message)
    assert.deepEqual({ ...(answer.connect && { connect: answer.connect }), ...(answer.toolBoard && { toolBoard: answer.toolBoard }) }, way, message)
  }
  const closed = setUp(t, [missing('Paste them here.', { ownFactsFrom: 'Jira' })], { tools: JIRA, may: false })
  const answer = await closed.ask('our Jira tickets')
  assert.deepEqual([answer.connect, answer.toolBoard], [undefined, undefined], 'on a class’s slate no tool is offered')
})

test('an empty structure is kept, with its blanks; numbers nobody gave never come with one, on a note, a changed note or a design', async (t) => {
  const s = setUp(t, [missing('Who has which task?', { code: draw('This week', 'Name: [name]', 'Task: [task]') })])
  const empty = await s.ask('Fill our sprint board with what the team is doing this week')
  assert.deepEqual([drawn(empty), previewCheck(empty), s.seen.length], [['This week', 'Name: [name]', 'Task: [task]'], 'Who has which task?', 1])
  const id = s.board.nodes[0].options.id
  for (const code of [draw('PROJ-101 Fix login, Alex', 'PROJ-102 Totals, Priya'), ops([{ kind: 'update_nodes', ids: [id], text: 'WEB-7 Login\nWEB-8 Totals' }])]) {
    const answer = await setUp(t, [missing('Paste them here.', { code })]).ask('Add the tickets Marek and Ingrid are on to this slate')
    assert.deepEqual([answer.reply, answer.canvas], ['Paste them here.', undefined])
  }
  const poster = await setUp(t, [{ ...missing('Paste them here.', { code: draw('ABC-1 Login', 'ABC-2 Totals') }), design: ['poster'] }]).ask('a poster of our open tickets')
  assert.equal(poster.reply, 'Paste them here.')
})

// Finished pages (server/design/ready) make a flyer or a newsletter the agent names. They hold what is missing open and name it. The
// decision comes first: turned around, the examples they wanted and the sentence that goes with them would be lost.
test('the decision comes before a finished page: only made-up examples keep a design from one', async (t) => {
  const named = [], handed = (design) => { named.push(design.labels); return true }
  const written = (answer) => drawn(answer).filter(Boolean) // (the page itself has no words)
  const page = (more) => ({ design: ['newsletter'], code: draw('What we shipped', 'Name: [name]'), ...more })
  const ask = (answer, message) => setUp(t, [answer]).ask(message, [], { handed })
  assert.deepEqual(await ask(page({ ownFacts: 'not_needed' }), 'something to send to parents about the bake sale'), { handed: ['newsletter'] })
  assert.deepEqual(named.splice(0), [['newsletter']])
  for (const code of [page().code, ''])
    assert.deepEqual(await ask(page(missing('What did you ship? Paste it here.', { code })), 'something for the team about what we shipped'), { handed: ['newsletter'] }, 'never a question in place of the page')
  assert.deepEqual(named.splice(0), [['newsletter'], ['newsletter']])
  const wanted = await ask(page(examples(draw('Example: New sign-in page'))), 'something like a team update, with invented news')
  assert.deepEqual([wanted.handed, written(wanted), previewCheck(wanted)], [undefined, ['Example: New sign-in page'], 'These are examples: put your own in their place.'])
  assert.deepEqual(named, [], 'nor is a finished page even looked for')
  const was = process.env.SLATEBOX_OWN_FACTS
  process.env.SLATEBOX_OWN_FACTS = '0'
  try { assert.deepEqual(await ask(page(missing('Paste it here.', { code: page().code })), 'something for the team'), { handed: ['newsletter'] }, 'turned off, as it was') }
  finally { if (was === undefined) delete process.env.SLATEBOX_OWN_FACTS; else process.env.SLATEBOX_OWN_FACTS = was }
})

test('numbers that look like tickets are asked about once more; then the agent’s word stands, and given ones are never doubted', async (t) => {
  const doubt = setUp(t, [not(draw('PROJ-101 Fix login', 'PROJ-102 Totals')), missing('Paste them here.')])
  assert.equal((await doubt.ask('What is everybody on?')).reply, 'Paste them here.')
  assert.match(doubt.seen[1].prompts.at(-1).content, /PROJ-101, PROJ-102, which nobody gave you/)
  const stands = setUp(t, [not(draw('AK-47', 'AK-74'))])
  assert.deepEqual([drawn(await stands.ask('Cards of old Soviet rifles')), stands.seen.length], [['AK-47', 'AK-74'], 2])
  const given = setUp(t, [not(draw('NW-41 Refund', 'NW-42 Mail'))])
  await given.ask('cards for NW-41 refund and nw-42 mail')
  assert.equal(given.seen.length, 1)
  assert.deepEqual(strangeNumbers(['ISO-9001 and RFC-2119', 'Boeing 747-8'], ''), [], 'one of a kind is a standard')
})

test('what a file with the message says was given: its numbers are never doubted, its things never named examples', async (t) => {
  const files = filesForAgent([{ id: 'a', name: 'tickets.txt', text: 'NW-41 Refund\n- NW-42 Mail\nNW-43 Totals' }])
  assert.match(files.words, /NW-42 Mail/)
  const plain = setUp(t, [not(draw('NW-41 Refund', 'NW-42 Mail'))]), got = await plain.ask('a card for each ticket in this', [], { files })
  assert.deepEqual([drawn(got), plain.seen.length], [['NW-41 Refund', 'NW-42 Mail'], 1])
  const marked = setUp(t, [examples(draw('To do', 'Example: NW-41 Refund', 'Example: NW-42 Mail', 'Example: NW-43 Totals'), 'These are examples.')]), all = await marked.ask('kanban of this', [], { files })
  assert.deepEqual(drawn(all), ['To do', 'NW-41 Refund', 'NW-42 Mail', 'NW-43 Totals'])
})

test('examples they want are drawn, and say so once above Keep and in the drawing, in their language', async (t) => {
  for (const [message, code, say, word, first] of [
    ['table of our jira tickets but it is only for a mockup so fake ones are fine', draw('PROJ-101 Fix login', 'PROJ-102 Totals'), 'These are examples.', 'Example', 'Example: PROJ-101 Fix login'],
    ['Zeichne ein Kanban-Board', draw('Zu tun', 'Rechnung prüfen'), 'Das sind Beispiele.', 'Beispiel', 'Beispiel: Zu tun'],
    ['draw a sprint board', draw('To do', 'Example task'), 'These are examples.', 'Example', 'To do'],
  ]) {
    const s = setUp(t, [examples(code, say, word)], { tools: JIRA }), answer = await s.ask(message)
    assert.deepEqual([drawn(answer)[0], previewCheck(answer), s.seen.length], [first, say, 1], message)
    assert.equal(answer.writes[0].input.plan.operations[0].text, first, 'Keep saves what is shown')
    assert.equal(heldSummary({ ...answer, removed: [] }), 'make this change', 'the @Slatebox teammate asks no yes for it')
  }
})

test('turned off, Ask Slatebox is as it was: no field, no word of the tools, and no second ask over numbers', async (t) => {
  const was = process.env.SLATEBOX_OWN_FACTS
  process.env.SLATEBOX_OWN_FACTS = '0'
  t.after(() => { if (was === undefined) delete process.env.SLATEBOX_OWN_FACTS; else process.env.SLATEBOX_OWN_FACTS = was })
  const s = setUp(t, [{ code: draw('PROJ-101 Fix login', 'PROJ-102 Totals') }], { tools: JIRA }), answer = await s.ask('What is everybody on?')
  assert.deepEqual([drawn(answer).length, s.seen.length, answer.warnings], [2, 1, []])
  assert.doesNotMatch(JSON.stringify(s.seen[0]), /ownFacts|connectedTools/)
})

test('the decision is the first field of the call, in the same call, and off it is not there at all', (t) => {
  const tool = { name: 'exec', parameters: { type: 'object', required: ['code'], properties: { code: { type: 'string', minLength: 1 } } } }
  const on = withOwnFacts(tool, { on: true })
  assert.equal(Object.keys(on.parameters.properties)[0], 'ownFacts')
  assert.deepEqual(on.parameters.required, ['ownFacts', 'code'])
  assert.equal(withOwnFacts(tool, { on: false }), tool)
  assert.equal(ownFactsOn({}, {}), true)
  assert.equal(ownFactsOn({ ownFacts: { on: false } }, {}), false)
  assert.equal(ownFactsOn({}, { SLATEBOX_OWN_FACTS: '0' }), false)
  const world = makeExecWorld({ limits: EXEC_LIMITS }), { manifest } = world.exec
  t.after(() => world.close())
  assert.equal(chatSystemValues(manifest, 's').ownFacts, true)
  const was = process.env.SLATEBOX_OWN_FACTS
  try {
    process.env.SLATEBOX_OWN_FACTS = '0'
    assert.equal(askTool(tool), tool)
    assert.equal(chatSystemValues(manifest, 's').ownFacts, undefined)
    assert.deepEqual(readOwnFacts({ code: 'x' }), { own: { kind: 'not_needed', say: null, word: null, from: null }, args: { code: 'x' } })
  } finally { if (was === undefined) delete process.env.SLATEBOX_OWN_FACTS; else process.env.SLATEBOX_OWN_FACTS = was }
  assert.match(chatPrompts({ board: { nodes: [] }, shareId: 's', message: 'hi', tools: ['Linear'] }).at(-1).content, /Linear\. None of them was read/)
  for (const id of [...OWN_FACTS_WORDS, 'own.facts.say']) assert.doesNotMatch(promptText(id), /[A-Z]{4,}/)
})

const lanes = (...cards) => ({ version: 1, title: 'Work', lanes: [{ id: 'a', label: 'To do' }, { id: 'b', label: 'Done' }], cards: cards.map((label, i) => ({ id: `c${i}`, laneId: 'a', label })) })
const drafts = (own, board) => async () => { decided({ say: null, word: null, from: null, ...own }); return draftBy({ word: 'Example', ...own }, board) }

test('a drafted board: one example where only they know, their tool’s board where one holds them, examples named, any other as drafted', async () => {
  const made = (own, board = lanes('Fix login', 'Totals'), tools = []) => boardFor({ tools, words: ['Work'], title: 'Work', draft: drafts(own, board) })
  const bare = await made({ kind: 'missing', say: 'Paste them.' })
  assert.deepEqual([bare.board.cards.map((card) => card.label), bare.board.lanes.length, bare.say], [['Example: Fix login'], 2, 'Paste them.'])
  const theirs = await made({ kind: 'missing', from: 'Jira' }, undefined, JIRA)
  assert.deepEqual([theirs.source.ref, theirs.board.cards], ['atlassian', []])
  assert.deepEqual((await made({ kind: 'examples' })).board.cards.map((card) => card.label), ['Example: Fix login', 'Example: Totals'])
  assert.deepEqual((await made({ kind: 'not_needed' })).board, lanes('Fix login', 'Totals'))
  await deciding(async () => { decided({ kind: 'missing' }); assert.deepEqual(buildProblems(lanes(), 'component', 'x'), [], 'lanes alone pass the gate then') })
  assert.ok(buildProblems(lanes(), 'component', 'x').length, 'and only then')
  assert.equal(describedBoard({ tools: JIRA, message: 'Set up a board for Jira tickets with four lanes', own: { kind: 'not_needed' }, workshop: lanes('x') }), null)
  assert.equal(describedBoard({ tools: JIRA, message: 'what we are on in Jira', own: { kind: 'missing', from: 'Jira', say: 's' }, workshop: lanes('x') }).source.ref, 'atlassian')
})

test('a board of real people or things: theirs and no others, or one card in the first lane that says it is an example', () => {
  const board = (...labels) => ({ version: 1, title: 'Hiring', lanes: [{ id: 'a', label: 'Applied' }, { id: 'b', label: 'Interview', capacity: 2 }, { id: 'c', label: 'Offer' }], cards: labels.map((label, i) => ({ id: `c${i}`, laneId: i % 2 ? 'a' : 'b', label })) })
  const kept = (given, labels, said) => { const made = board(...labels); return draftBy(ownOfDraft(readOwnFacts(given).own, made), made, listedIn([said]), said).cards.map((card) => [card.label, card.laneId]) }
  const none = 'A board for our hiring with the columns Applied, Interview and Offer', made = ['Maya Lopez, support lead', 'Omar Reed, designer', 'Candidate name and role']
  assert.deepEqual(kept({ ownFacts: 'missing', exampleWord: 'Example' }, made, none), [['Example: Maya Lopez, support lead', 'a']])
  assert.deepEqual(kept({ ownFacts: 'missing', exampleWord: 'Beispiel' }, ['Beispiel: Maya Lopez, Support'], 'Ein Board für unsere Bewerber'), [['Beispiel: Maya Lopez, Support', 'a']])
  assert.deepEqual(kept({ ownFacts: 'missing' }, ['Ejemplo: Maya Lopez, soporte', 'Omar Reed'], 'Un tablero para nuestros candidatos'), [['Ejemplo: Maya Lopez, soporte', 'a']], 'the mark on the card is enough')
  assert.deepEqual(kept({ ownFacts: 'missing' }, made, none), [], 'nothing invented without that word')
  assert.deepEqual(kept({ ownFacts: 'missing', exampleWord: 'Example' }, ['Interview', 'Applied'], none), [['Example: Interview', 'a']], 'the name of a lane is no entry of theirs')
  // theirs, listed or named in a sentence: no example beside them, and each where the agent put it
  assert.deepEqual(kept({ ownFacts: 'missing', exampleWord: 'Example' }, ['Ana Ruiz', 'Ben Cole', 'Example: Maya Lopez'], 'Our candidates: Ana Ruiz, Ben Cole, Eva Lind').map(([label]) => label), ['Ana Ruiz', 'Ben Cole'])
  assert.deepEqual(kept({ ownFacts: 'missing', exampleWord: 'Example' }, ['Ana Ruiz, applied for support', 'Omar Reed'], 'Put Ana Ruiz on a hiring board').map(([label]) => label), ['Ana Ruiz, applied for support'])
  // the same words in another order, ending or script are theirs still, and none of them goes without a word
  const say = (labels, said) => kept({ ownFacts: 'missing', exampleWord: 'Example' }, labels, said).map(([label]) => label)
  for (const [labels, said] of [
    [['Müller: Dach', 'Weber: Bad'], 'Unsere Aufträge: Müllers Dach und das Bad von Weber'], [['Anna Schmidt', 'Ben Cole'], 'our candidates are schmidt anna, cole ben'],
    [['Sr. Vega: presupuesto'], 'un tablero de clientes, el señor Vega espera su presupuesto'], [['Order 1042: Smith, two tables'], 'our orders, #1042 Smith two tables'],
    [['José Nuñez', 'Muller'], 'board for jose nunez and Mullers'], [['Rossi, tetto', 'Bianchi'], 'il tetto di Rossi, poi Bianchi'], [['Lefèvre: devis'], 'nos clients : le devis de Lefevre'],
    [['佐藤', '鈴木: 面接'], '応募者は佐藤さんと鈴木さんです'], [['Bo Li'], 'Li Bo applied yesterday'],
  ]) assert.deepEqual(say(labels, said), labels, said)
  // a word for what is wanted is no name: what stands behind it was made up
  assert.deepEqual(say(['Candidate: Maya Lopez', 'Candidate: Omar Reed'], 'A board that shows where each candidate is'), ['Example: Candidate: Maya Lopez'])
  assert.deepEqual(say(['Customer', 'Maya Lopez'], 'A board for our customers'), ['Example: Customer'])
  assert.deepEqual(say(['Maya Lopez, designer', 'Omar Reed'], 'A hiring board for a designer'), ['Example: Maya Lopez, designer'])
  // one marked card alone is that example, whatever the decision said; any other board is as drafted
  assert.deepEqual(kept({ ownFacts: 'not_needed' }, ['Example: Maya Lopez, support lead'], none), [['Example: Maya Lopez, support lead', 'a']])
  assert.equal(kept({ ownFacts: 'not_needed' }, ['Feed the cat', 'Water the plants', 'Fold laundry'], 'chores').length, 3)
  const shown = describedBoard({ tools: [], message: none, own: { kind: 'missing', say: 'Paste them.', word: 'Example' }, workshop: { ...board('Example: Maya Lopez') } })
  assert.deepEqual([shown.workshop.cards.length, shown.source, shown.said], [1, { from: 'examples', cards: { c0: 'Example: Maya Lopez' } }, 'Paste them.'])
  // one rule in every text that has a say in it
  for (const id of ['workshop.draft.component', 'workshop.draft.system', 'own.facts.missing']) assert.match(promptText(id), /Example: Maya Lopez, support lead/, id)
  for (const id of ['workshop.draft.component', 'workshop.draft.system']) assert.doesNotMatch(promptText(id), /sample person/, id)
})

test('a board with their own cards is never said to hold examples', async () => {
  const from = async (own, board, said = '') => (await boardFor({ tools: [], words: ['Hiring'], title: 'Hiring', draft: async () => { decided({ say: null, word: null, from: null, ...own }); return draftBy(own, board, listedIn([said]), said) } })).source.from
  assert.equal(await from({ kind: 'missing', word: 'Example' }, lanes('Anna Schmidt', 'Ben Cole'), 'Anna Schmidt and Ben Cole applied'), 'person')
  assert.equal(await from({ kind: 'missing', word: 'Example' }, lanes('Anna Schmidt', 'Ben Cole')), 'examples')
  assert.equal(await from({ kind: 'examples', word: 'Example' }, lanes('Fix login')), 'examples')
})

test('a board’s own conversation: no made-up card, examples named, the person’s cards untouched', () => {
  const before = lanes('Mine'), after = lanes('Mine', 'Call Priya', 'Fix login'), turn = { reply: 'Added two.', workshop: after }
  assert.deepEqual(turnBy({ kind: 'missing', say: 'Which ones?' }, turn, before), { reply: 'Which ones?', workshop: null })
  assert.equal(turnBy({ kind: 'missing', say: 's' }, { reply: 'Renamed.', workshop: { ...before, title: 'New' } }, before).workshop.title, 'New')
  const shown = turnBy({ kind: 'examples', say: 'Two are examples.', word: 'Example' }, turn, before)
  assert.deepEqual([shown.workshop.cards.map((card) => card.label), shown.reply], [['Mine', 'Example: Call Priya', 'Example: Fix login'], 'Added two. Two are examples.'])
  assert.equal(turnBy({ kind: 'not_needed' }, turn, before), turn)
})

test('a board’s own conversation: a question with no change beside it is an answer, never a proposal sent back', () => {
  const before = lanes('Mine'), of = (given) => turnOf(given, { prepare: (args) => prepareLaneReply(args, before), before, known: '' })
  assert.deepEqual(of({ ownFacts: 'missing', ownFactsSay: 'Which bugs came in?', reply: 'I need them.' }), { reply: 'Which bugs came in?', workshop: null })
  assert.deepEqual(of({ ownFacts: 'missing', ownFactsSay: 'Which bugs came in?', reply: '', commands: [] }), { reply: 'Which bugs came in?', workshop: null })
  assert.throws(() => of({ ownFacts: 'not_needed', reply: 'Done.', commands: [] }), /Invalid workshop proposal/)
})

test('infographics and presentations carry the same decision', () => {
  const request = factsRequest({ brief: 'what we shipped', sources: [], maxFacts: 5 })
  assert.equal(Object.keys(request.functions[0].parameters.properties)[0], 'ownFacts')
  assert.equal(request.responseFormat.json_schema.schema, request.functions[0].parameters)
  assert.equal(Object.keys(pointsFunctions()[0].parameters.properties)[0], 'ownFacts')
  const sections = [{ heading: 'Wins', points: ['Two launches'] }, { heading: 'Next', points: ['One more'] }]
  assert.deepEqual(pointsBy({ ownFacts: 'missing', ownFactsSay: 'What did you ship?', sections }), { asks: 'What did you ship?' })
  assert.deepEqual(pointsBy({ ownFacts: 'not_needed', sections }), { outline: 'Wins\n  Two launches\nNext\n  One more' })
  assert.deepEqual(pointsBy({ ownFacts: 'examples', ownFactsSay: 'Examples.', exampleWord: 'Example', sections }), { outline: 'Wins\n  Example: Two launches\nNext\n  One more', says: 'Examples.' })
})

test('the way to the facts, and what code holds back', () => {
  const own = (from) => ({ kind: 'missing', from, say: 's' })
  assert.deepEqual(wayTo(own('GitHub pull requests'), { tools: [{ name: 'GitHub', cardId: 'github' }] }), { toolBoard: 'a board of my GitHub pull requests' })
  assert.deepEqual(wayTo(own('Notion'), { tools: [{ name: 'Notion', cardId: 'notion' }] }), {})
  assert.equal(toolSaid(own('Notion'), [{ name: 'Notion', cardId: 'notion' }]).name, 'Notion')
  assert.equal(heldBack({ kind: 'examples' }, ['WEB-1', 'WEB-2'], ''), null)
})

// ---- a design is always a page (the lead, 2026-12-27) -------------------------------------------------------------------------

const PAGES = { handed: ({ labels }) => ['menu', 'poster'].includes(labels[0]) }
const blankPage = (...texts) => ops([{ kind: 'add_nodes', count: 1, ids: ['design-page'], shape: 'rectangle', text: '', x: 0, y: 0, width: 816, height: 1056, style: { backgroundColor: '#fff7ed', borderWidth: 0 } },
  ...texts.map((text, i) => ({ kind: 'add_nodes', count: 1, shape: 'rectangle', text, x: 80, y: 90 + i * 200, width: 600, height: 120, style: { backgroundColor: 'transparent', borderWidth: 0, foregroundColor: '#111827', fontSize: 48 } }))])

test('a design is never held back for what is missing: its page is made, in five languages', async (t) => {
  for (const [message, label] of [['A menu for a small taco truck', 'menu'], ['Speisekarte für unser Restaurant', 'menu'], ['Carta para mi bar', 'menu'], ['Menu pour notre crêperie', 'menu'], ['Cardápio para minha lanchonete', 'menu'], ['Poster with the names of our employees of the month', 'poster']]) {
    const s = setUp(t, [missing('Which dishes do you serve?', { design: [label] })]), answer = await s.ask(message, [], PAGES)
    assert.deepEqual([answer.handed, s.seen.length], [[label], 1], `${message}, with no second question to the agent`)
    // an answer that forgot to name it is asked once whether it is one
    const forgot = setUp(t, [missing('Which dishes do you serve?'), missing('Which dishes do you serve?', { design: [label] })]), again = await forgot.ask(message, [], PAGES)
    assert.deepEqual([again.handed, forgot.seen.length], [[label], 2], message)
  }
})

test('words that sound like a design decide nothing: the question for their own facts stands', async (t) => {
  for (const [message, asked] of [['Table of the newsletters we sent and their open rates', 1], ['Quadro dos cartazes que faltam imprimir', 1], ['Put our open support tickets on a board', 1], ['Os convites que voltaram', 2], ['Status of all posters for the spring campaign', 2]]) {
    const s = setUp(t, [missing('Paste them here.')]), answer = await s.ask(message, [], PAGES)
    assert.deepEqual([answer.handed, answer.reply, s.seen.length], [undefined, 'Paste them here.', asked], message)
  }
  assert.match(JSON.stringify((await (async () => { const s = setUp(t, [missing('Paste them here.')]); await s.ask('Os convites que voltaram', [], PAGES); return s.seen[1].prompts.at(-1) })())), /answer just as you did/)
})

test('the finished page of a short ask is in the language of the ask', async () => {
  const { langOf } = await import('../web/app/server/design/ready/make.mjs')
  for (const [lang, asks] of Object.entries({
    pt: ['Cardápio para minha lanchonete', 'Cardápio para a minha lanchonete', 'cartão de visita para minha oficina', 'Cartaz para festa junina', 'Menu para meu café', 'Convite para o chá de bebê da Ana'],
    es: ['Carta para mi bar', 'Menú para mi cafetería', 'tarjeta de visita para mi taller', 'Menú para la boda de João', 'Cartel para la fiesta'],
    fr: ['Menu pour notre crêperie'], de: ['Speisekarte für unser Restaurant', 'Preisliste für meinen Friseursalon'], en: ['A menu for a small taco truck', 'price list for my hair salon'],
  })) for (const say of asks) assert.equal(langOf(say), lang, say)
  // an address is no word of theirs
  for (const [lang, say] of [['en', 'Yoga flyer, info@studio.com'], ['en', 'Dog walking flyer, pawsmaple.com, 555-0142'], ['pt', 'Cartaz da feira com música ao vivo, feira@example.com']]) assert.equal(langOf(say), lang, say)
})

test('a design no finished page is there for is drawn by the agent with marked blanks, and the question stands beside it', async (t) => {
  const s = setUp(t, [missing('Who plays what?', { design: ['program'] }), missing('Who plays what?', { design: ['program'], code: blankPage('Spring recital', '[date]', '[piece] · [player]') })])
  const answer = await s.ask('program for our spring recital', [], PAGES)
  assert.deepEqual(drawn(answer).filter(Boolean), ['Spring recital', '[date]', '[piece] · [player]'])
  assert.deepEqual(answer.warnings.filter(({ rule }) => rule === 'own_facts').map(({ words }) => words), ['Who plays what?'])
  assert.match(JSON.stringify(s.seen[1].prompts), /it is always drawn/)
  // and whoever downloads it is told once
  const { readPages } = await import('../web/app/imports/api/common/design/pages.mjs'), { unfinishedOn, unfinishedWords } = await import('../web/app/imports/api/common/design/unfinished.mjs')
  const pages = readPages(answer.canvas.nodes)
  assert.match(unfinishedWords(unfinishedOn(pages), { alone: true }), /\[date\].* are still stand-ins/)
  // an agent that will not draw it even then: its question, as before
  const no = setUp(t, [missing('Who plays what?', { design: ['program'] })]), last = await no.ask('program for our spring recital', [], PAGES)
  assert.deepEqual([last.reply, no.seen.length], ['Who plays what?', 2])
})

test('a thing the person listed is never named an example', async (t) => {
  const say = 'These are examples.', list = 'Kanban for the allotment: mend fence, sow beans, order compost'
  const own = setUp(t, [examples(draw('To do', 'Example: mend fence', 'Example: sow beans', 'Example: Order compost'), say)]), mine = await own.ask(list)
  assert.deepEqual(drawn(mine), ['To do', 'mend fence', 'sow beans', 'Order compost'])
  assert.doesNotMatch(JSON.stringify({ ...mine, writes: null, canvas: null }), /These are examples/)
  const mixed = setUp(t, [examples(draw('Beispiel: Zaun flicken', 'Beispiel: Bohnen säen', 'Beispiel: Kompost holen', 'Beispiel: Tor ölen'), 'Das eine ist ein Beispiel.', 'Beispiel')]), some = await mixed.ask('Kanban: Zaun flicken, Bohnen säen, Kompost holen')
  assert.deepEqual(drawn(some), ['Zaun flicken', 'Bohnen säen', 'Kompost holen', 'Beispiel: Tor ölen'])
  assert.match(JSON.stringify({ ...some, writes: null, canvas: null }), /Das eine ist ein Beispiel/)
  // the same on a board of cards, drafted or changed by talking
  const isListed = listedIn([list]), was = { kind: 'examples', say, word: 'Example' }, cards = [{ id: 'a', label: 'Example: mend fence' }, { id: 'b', label: 'sow beans' }]
  assert.deepEqual(draftBy(was, { cards }, isListed).cards.map(({ label }) => label), ['mend fence', 'sow beans'])
  assert.deepEqual(turnBy(was, { reply: 'Added.', workshop: { cards } }, { cards: [] }, '', isListed), { reply: 'Added.', workshop: { cards: [{ id: 'a', label: 'mend fence' }, { id: 'b', label: 'sow beans' }] } })
  assert.equal(turnBy(was, { reply: 'Added.', workshop: { cards: [...cards, { id: 'c', label: 'Oil the gate' }] } }, { cards: [] }, '', isListed).workshop.cards[2].label, 'Example: Oil the gate')
  const bare = setUp(t, [examples(draw('Example: Fix the sign-in page'), say)]), all = await bare.ask('sprint board')
  assert.deepEqual(drawn(all), ['Example: Fix the sign-in page'])
})
