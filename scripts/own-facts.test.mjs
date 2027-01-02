// What only the person knows is never made up for them (server/own-facts.mjs): the agent says by the meaning of the ask, in the
// call that draws, whether such facts are needed, and every door goes by it. Stand-in agents here; the real runner.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { renderExecTool } from '../web/app/server/actions/client-render.mjs'
import { createCanvasConversation, sessionPrincipal } from '../web/app/server/exec/conversation.mjs'
import { EXEC_LIMITS } from '../web/app/server/exec/limits.mjs'
import { chatPrompts, chatSystemValues, askTool } from '../web/app/server/methods/ai/exec-chat.mjs'
import { promptText } from '../web/app/server/ai-control/prompts/index.mjs'
import { OWN_FACTS_WORDS, deciding, decided, draftBy, heldBack, holdsTheirs, ownFactsOn, ownOfDraft, readOwnFacts, strangeNumbers, toolSaid, turnBy, turnOf, wayTo, withOwnFacts } from '../web/app/server/own-facts.mjs'
import { filesForAgent } from '../web/app/server/chat-files/prompt.mjs'
import { listedIn } from '../web/app/server/exec/named-list.mjs'
import { boardFor, describedBoard } from '../web/app/server/tool-boards/draft.mjs'
import { SOME_WORDS, exampleSource } from '../web/app/imports/api/common/tool-boards.mjs'
import languageOf from '../web/app/imports/api/common/tongue.mjs'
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
  // (null: the agent gives no answer)
  const model = async (request) => { const given = answers[Math.min(seen.push(request) - 1, answers.length - 1)]; return given === null ? { abort: true } : { toolCall: { name: 'exec', arguments: { intent: 'Draw', ...given } }, rejected() {} } }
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
  for (const [message, say, from, history, tools, way, asked = 1] of [
    ['same as last time but as sticky notes', 'Your Jira tickets are not here. Paste them, or connect Jira.', 'Jira', refused, [], { connect: 'Jira' }],
    ['same as last time but as sticky notes', 'Your Jira tickets are not here.', 'Jira tickets', refused, JIRA, { toolBoard: 'a board of my Jira issues' }],
    ['¿Qué lanzamos la semana pasada? Ponlo en tarjetas', '¿Qué lanzaron? Pégalo aquí.', undefined, [], [], {}, 2],
    ['Bring in the bugs customers reported this month', 'Paste the bugs here.', 'Zendesk', [], [], {}],
  ]) {
    const s = setUp(t, [missing(say, { ownFactsFrom: from })], { tools }), answer = await s.ask(message, history)
    assert.deepEqual([answer.reply, answer.canvas, answer.nothingMade, answer.writes, s.seen.length], [say, undefined, true, [], asked], message)
    assert.deepEqual({ ...(answer.connect && { connect: answer.connect }), ...(answer.toolBoard && { toolBoard: answer.toolBoard }) }, way, message)
  }
  const closed = setUp(t, [missing('Paste them here.', { ownFactsFrom: 'Jira' })], { tools: JIRA, may: false })
  const answer = await closed.ask('our Jira tickets')
  assert.deepEqual([answer.connect, answer.toolBoard], [undefined, undefined], 'on a class’s slate no tool is offered')
})

// what has a form is made first and the question stands beside it (the owner, 2027-01-02)
test('an org chart, a dashboard or a calendar of their own is drawn with marked blanks, the question beside it', async (t) => {
  for (const [message, say, blanks] of [
    ['Org chart of our team with names', 'Who is on your team, and who reports to whom?', ['[name], manager', '[name], [role]']],
    ['sales dashboard for our team', 'What did you sell, month by month?', ['[month]', '[amount]']],
    ['organigrama de nuestra empresa', '¿Quién trabaja con ustedes y en qué puesto?', ['[nombre], dirección', '[nombre], [puesto]']],
  ]) {
    const s = setUp(t, [missing(say), missing(say, { code: draw(...blanks) })]), answer = await s.ask(message)
    assert.deepEqual([drawn(answer), previewCheck(answer), s.seen.length, answer.nothingMade], [blanks, say, 2, undefined], message)
    assert.match(s.seen[1].prompts.at(-1).content, /marked blank/)
  }
  // an agent that draws nothing even then: its question alone, and no third time
  const s = setUp(t, [missing('Who is on your team?')]), answer = await s.ask('Org chart of our team with names')
  assert.deepEqual([answer.reply, answer.canvas, answer.nothingMade, s.seen.length], ['Who is on your team?', undefined, true, 2])
  // nor one that gives no answer the second time: the question it had is what they read
  const silent = setUp(t, [missing('Who is on your team?'), null]), still = await silent.ask('Org chart of our team with names')
  assert.deepEqual([still.reply, still.canvas, still.nothingMade, silent.seen.length], ['Who is on your team?', undefined, true, 2])
  // and numbers made up at the second time of asking are held back as at the first
  const made = setUp(t, [missing('Paste them here.'), missing('Paste them here.', { code: draw('PROJ-101 Fix login', 'PROJ-102 Totals') })]), held = await made.ask('a board of what we are on')
  assert.deepEqual([held.reply, held.canvas], ['Paste them here.', undefined])
})

test('a form with marked blanks is no placeholder drawing, however often a blank comes, and its question always stands beside it', async (t) => {
  const Q = 'Who is on your team, and who reports to whom?', M = 'Org chart of our team with names', role = (n, text = '[name], [role]') => Array(n).fill(text)
  for (const [message, blanks] of [
    [M, ['[name], manager', ...role(3)]],
    [M, ['Our team', '[name], manager', ...role(5)]],
    ['organigrama de nuestra empresa', ['[nombre], dirección', ...role(4, '[nombre], [puesto]')]],
    ['sales dashboard for our team', ['Sales this quarter', ...role(4, '[amount]')]],
    ['timeline of our project', role(4, '[date]: [milestone]')],
  ]) {
    const s = setUp(t, [missing(Q), missing(Q, { code: draw(...blanks) })]), answer = await s.ask(message)
    assert.deepEqual([drawn(answer), previewCheck(answer), s.seen.length], [blanks, Q, 2], blanks.join(' | '))
    const at = setUp(t, [missing(Q, { code: draw(...blanks) })]), once = await at.ask(message)
    assert.deepEqual([drawn(once), previewCheck(once), at.seen.length], [blanks, Q, 1], `at the first asking: ${blanks.join(' | ')}`)
  }
  // the second answer says not_needed, or nothing of it: the first one's word and its question hold, and the blanks stay blanks
  const four = ['[name], head', '[name], sales', '[name], design', '[name], support']
  for (const second of [not(draw(...four)), { code: draw(...four) }, missing('', { code: draw(...four) })]) {
    const s = setUp(t, [missing(Q), second]), answer = await s.ask(M)
    assert.deepEqual([drawn(answer), previewCheck(answer), s.seen.length], [four, Q, 2])
  }
  const named = await setUp(t, [missing(Q), not(draw('Sam Lee, manager', 'Priya Shah, designer', 'Marco Ruiz, engineer'))]).ask(M)
  assert.equal(previewCheck(named), Q)
  // wanted as examples after all: marked as those
  const marked = await setUp(t, [missing(Q), examples(draw('Example: Sam, manager', 'Example: Priya, designer'))]).ask(M)
  assert.match(previewCheck(marked), /examples/)
  // notes that say nothing stay no drawing, and the agent is told to leave a marked blank, never to write names it does not have
  const hollow = setUp(t, [missing(Q), missing(Q, { code: draw('TBD', 'TBD', 'placeholder', '[placeholder]') })]), none = await hollow.ask(M)
  assert.deepEqual([none.reply, none.canvas, none.nothingMade], [Q, undefined, true])
  assert.match(hollow.seen.at(-1).prompts.at(-1).content, /marked blank/)
  assert.doesNotMatch(hollow.seen.at(-1).prompts.at(-1).content, /real names/)
})

test('every end without a drawing gives them the question, never an error in its place', async (t) => {
  const Q = 'Who is on your team?', bad = missing(Q, { code: 'throw new Error("no")' })
  for (const answers of [[missing(Q), bad], [missing(Q), bad, null], [missing(Q), not('throw new Error("no")')], [bad], [bad, null]]) {
    const answer = await setUp(t, answers).ask('Org chart of our team with names')
    assert.deepEqual([answer.reply, answer.canvas, answer.nothingMade], [Q, undefined, true], JSON.stringify(answers))
  }
  // where nothing of theirs was missing, a failure is said as before
  await assert.rejects(setUp(t, [not('throw new Error("no")')]).ask('Draw the four seasons'))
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
  const none = 'A board for our hiring with the columns Applied, Interview and Offer', made = ['Maya Lopez, support lead', 'Omar Reed, designer', 'Candidate name']
  assert.deepEqual(kept({ ownFacts: 'missing', exampleWord: 'Example' }, made, none), [['Example: Maya Lopez, support lead', 'a']])
  assert.deepEqual(kept({ ownFacts: 'missing', exampleWord: 'Beispiel' }, ['Beispiel: Maya Lopez, Support'], 'Ein Board für unsere Bewerber'), [['Beispiel: Maya Lopez, Support', 'a']])
  assert.deepEqual(kept({ ownFacts: 'missing' }, ['Ejemplo: Maya Lopez, soporte', 'Omar Reed'], 'Un tablero para nuestros candidatos'), [['Ejemplo: Maya Lopez, soporte', 'a']], 'the mark on the card is enough')
  assert.deepEqual(kept({ ownFacts: 'missing' }, made, none), [], 'nothing invented without that word')
  assert.deepEqual(kept({ ownFacts: 'missing', exampleWord: 'Example' }, ['Interview', 'Applied'], none), [['Example: Interview', 'a']], 'the name of a lane is no entry of theirs')
  // one card with a word of theirs, and the board stays as drafted: a card too many costs a press, a lost name costs trust
  assert.deepEqual(kept({ ownFacts: 'missing', exampleWord: 'Example' }, ['Ana Ruiz', 'Ben Cole', 'Maya Lopez'], 'Our candidates: Ana Ruiz, Ben Cole, Eva Lind'), [['Ana Ruiz', 'b'], ['Ben Cole', 'a'], ['Maya Lopez', 'b']])
  // one marked card alone is that example, whatever the decision said; any other board is as drafted
  assert.deepEqual(kept({ ownFacts: 'not_needed' }, ['Example: Maya Lopez, support lead'], none), [['Example: Maya Lopez, support lead', 'a']])
  assert.equal(kept({ ownFacts: 'not_needed' }, ['Feed the cat', 'Water the plants', 'Fold laundry'], 'chores').length, 3)
  const shown = describedBoard({ tools: [], message: none, own: { kind: 'missing', say: 'Paste them.', word: 'Example' }, workshop: { ...board('Example: Maya Lopez') } })
  assert.deepEqual([shown.workshop.cards.length, shown.source, shown.said], [1, exampleSource(shown.workshop), 'Paste them.'])
  assert.deepEqual(shown.source.cards, { c0: 'Example: Maya Lopez' })
  // a role is no name: it stays the one example also where the person named that role, and the clearing button finds it
  const role = 'Example: senior designer, portfolio sent', roles = none + ', we look for a senior designer'
  assert.deepEqual(kept({ ownFacts: 'missing', exampleWord: 'Example' }, [role], roles), [[role, 'a']])
  assert.deepEqual(kept({ ownFacts: 'not_needed' }, [role], none), [[role, 'a']])
  assert.deepEqual(kept({ ownFacts: 'missing', exampleWord: 'Beispiel' }, ['Beispiel: Senior Designer, Mappe geschickt'], 'Ein Board für unsere Bewerber'), [['Beispiel: Senior Designer, Mappe geschickt', 'a']])
  assert.deepEqual(kept({ ownFacts: 'examples', exampleWord: 'Example' }, [role, 'Support lead, first call'], none).map(([label]) => label), [role, 'Example: Support lead, first call'], 'marked once')
  assert.deepEqual(describedBoard({ tools: [], message: none, own: { kind: 'missing', say: 's', word: 'Example' }, workshop: board(role) }).source.cards, { c0: role })
  // one rule in every text that has a say in it
  for (const id of ['workshop.draft.component', 'workshop.draft.system', 'own.facts.missing']) {
    assert.match(promptText(id), /no made-up name of a person or a company \("Example: senior designer, portfolio sent"\), never a second/, id)
    assert.doesNotMatch(promptText(id), /Maya Lopez|reads like a real one/, id)
  }
  for (const id of ['workshop.draft.tile', 'workshop.draft.personal']) assert.match(promptText(id, { instructions: 'X', why: 'Y', summary: 'Z', hasName: false, hasFacts: false, hasTools: false }), /Invent no names of [^;]+, on the one example card told of above too;/, id)
  assert.match(promptText('own.facts.examples'), /never a made-up name, unless made-up people or companies are what they asked for/)
  for (const id of ['workshop.draft.component', 'workshop.draft.system']) assert.doesNotMatch(promptText(id), /sample person/, id)
})

// what people wrote and the cards an agent words from it: each is theirs, and none may ever go
const THEIRS = [
  ['Hiring board. We have Anna Schmidt for sales, Ben Cole for support and two more coming.',['Anna Schmidt, sales','Ben Cole, support']],
  ['Track our orders: 12 cupcakes for Miller on Friday, a wedding cake for the Lopez family, more to come',['Miller: 12 cupcakes, Friday','Lopez family: wedding cake']],
  ['Board for our customers. So far Acme wants a quote and Birch Ltd is waiting for the invoice, the rest I will add',['Acme - quote','Birch Ltd - invoice']],
  ['Order board: #1042 Smith two tables, #1043 Jones a desk, others follow',['Order 1042: Smith, two tables','Order 1043: Jones, desk']],
  ['candidates: schmidt anna, cole ben, more later',['Anna Schmidt','Ben Cole']],
  ['Our candidates are Anna and Ben Cole, the others come next week',['Anna','Ben Cole']],
  ["I have Mia's cake, Tom's cookies and other orders I will add",['Mia: cake','Tom: cookies']],
  ['orders so far are a blue sofa for Mrs. Hall and 4 oak chairs for the Red Lion pub',['Blue sofa for Mrs. Hall','Oak chairs (4) for the Red Lion pub']],
  ['Ein Board für unsere Bewerber. Bisher Frau Weber für den Vertrieb und Herr Kaya für die Werkstatt, weitere folgen',['Frau Weber, Vertrieb','Herr Kaya, Werkstatt']],
  ['Auftragsboard: Müllers Dach, das Bad von Familie Krause, der Rest kommt noch',['Müller: Dach','Familie Krause: Bad']],
  ['Unsere Bestellungen: 3 Torten für Frau Beck am Samstag und 40 Brötchen für die Schule, mehr folgt',['Frau Beck: 3 Torten, Samstag','Schule: 40 Brötchen']],
  ['Bewerber sind Anna Schmidt und Ben Cole und noch einige',['Schmidt, Anna','Cole, Ben']],
  ['Tablero de pedidos: la tarta de Lucía para el viernes, 20 croissants para el hotel Sol, y otros',['Lucía: tarta, viernes','Hotel Sol: 20 croissants']],
  ['Nuestros clientes: el señor Vega espera presupuesto y Marta Gil ya pagó, los demás los pongo luego',['Sr. Vega: presupuesto','Marta Gil: pagado']],
  ["Tableau des commandes : le gâteau de Julie pour samedi, 30 pains pour l'école, d'autres suivront",['Julie : gâteau, samedi','École : 30 pains']],
  ['Nos candidats : Mme Petit pour la vente et M. Roux pour l’atelier, il y en aura d’autres',['Mme Petit, vente','M. Roux, atelier']],
  ['Quadro de encomendas: o bolo da Rita para sábado, 50 pastéis para o café Central, e outras',['Rita: bolo, sábado','Café Central: 50 pastéis']],
  ['Os nossos candidatos: Ana Sousa para vendas e o João Dias para a oficina, mais virão',['Ana Sousa (vendas)','João Dias (oficina)']],
  // typed small, as people do
  ['hiring board, so far anna and ben applied, more next week',['Anna, applied','Ben, applied']],
  ['customers board. acme wants a quote, birch still owes us money, rest later',['Acme: quote requested','Birch: payment due']],
  ['so far only maria sent her cv',['Maria - CV received']],
  ['orders: one for julia, one for the smiths. more will come',['Julia: order','Smiths: order']],
  ['We have Priya in interviews and Tom just applied',['Priya, interview stage','Tom, new applicant']],
  ['bewerber bisher: lena und herr kaya, weitere folgen',['Lena, beworben','Herr Kaya, beworben']],
  ['kunden: bäckerei huber will ein angebot, mehr trage ich nach',['Bäckerei Huber: Angebot offen']],
  ['Aufträge bisher: Küche Meier, Bad Schulz, weitere folgen',['Meier, Küche','Schulz, Bad']],
  ['pedidos: carmen quiere una tarta, luis dos, ya pondré más',['Carmen: una tarta','Luis: dos tartas']],
  ['clientes: rosa ya pagó, javier no, faltan otros',['Rosa: pagado','Javier: pendiente']],
  ['candidats pour le moment : camille et hugo, la suite plus tard',['Camille, candidature reçue','Hugo, candidature reçue']],
  ['commandes : sophie veut un gâteau, les autres viendront',['Sophie : gâteau au four']],
  ['clientes por agora: beatriz e o hotel mar, o resto depois',['Beatriz, contacto feito','Hotel Mar']],
  ['encomendas: tiago quer pão, mais logo digo as outras',['Tiago: pão']],
  ['orders so far two sofas for hall and a desk for jones, i add the rest',['Hall: 2 sofas','Jones: 1 desk']],
  ['Candidates: Zoë and O’Brien, others to come',['Zoe','OBrien']],
  ['応募者は佐藤さんと鈴木さんです', ['佐藤さんの面接', '鈴木: 面接']], ['Li Bo applied yesterday, orders 42 and 43 are open', ['Bo Li', '#42']],
]
// the board named after them, as the agent likes to do
const NAMED = [
  ['Hiring board for Anna and Ben, more to come', 'Hiring: Anna and Ben', ['Anna', 'Ben']], ['board for the Miller order, others follow', 'Miller order', ['Miller']],
  ['Ein Board für die Bewerber Lena und Kaya, weitere folgen', 'Bewerber Lena und Kaya', ['Lena', 'Kaya']], ['tablero para los clientes Vega y Gil, luego más', 'Clientes Vega y Gil', ['Vega: presupuesto', 'Gil: contacto']],
  ['tableau pour Camille et Hugo, nos candidats', 'Camille et Hugo', ['Camille, reçue', 'Hugo, reçu']], ['quadro para a encomenda do Tiago', 'Encomenda do Tiago', ['Tiago: pão']],
  ['Acme and Birch are our customers so far', 'Acme and Birch', ['Acme', 'Birch']],
]
// nobody gave an entry, and the agent did not do as told: what is left. A made-up card with a word of the request stays, and its board with it
const NOT_THEIRS = [
  ['en','A board for our hiring with the columns Applied, Interview and Offer. Roles: support lead, designer',['Support lead candidate','Designer','Maya Lopez, support lead']],
  ['en','A board to track customer orders from new to delivered for my bakery',['Customer orders','Bakery','New order']],
  ['en','Hiring board for our café, we look for a cook and a waiter',['Cook','Waiter','Example: Maya Lopez, cook']],
  ['de','Ein Board für unsere Bewerber, wir suchen Koch und Kellner',['Koch','Kellner','Maya Lopez, Köchin']],
  ['es','Un tablero para los pedidos de mi panadería',['Pedido: pan','Pedidos','Tarta para Lucía']],
  ['fr','Un tableau pour nos candidats, postes de vendeur et de comptable',['Vendeur','Comptable','Candidat']],
  ['pt','Um quadro para os clientes da minha oficina',['Clientes','Oficina - carro do Rui','Maria']],
  ['en','I am Rosa Diaz of Blue Bakery. Make a board for our orders.',['Rosa Diaz, birthday cake','Blue Bakery order','John Hale, bread']],
  ['en','Board for candidates. Tom does the interviews, Eva signs the offers.',['Tom','Eva: signs offers','Maya Lopez']],
  // (one small word in common is enough)
  ['en', 'A board for our hiring with the columns Applied, Interview and Offer', ['Candidate name and role', 'Maya Lopez']],
  // nothing in common: one example
  ['en', 'A board for our hiring with the columns Applied, Interview and Offer', ['Maya Lopez, designer', 'Omar Reed', 'Candidate name'], ['Example: Maya Lopez, designer']],
  ['de', 'Ein Board für unsere Bewerber', ['Maya Lopez, Köchin', 'Omar Reed'], ['Example: Maya Lopez, Köchin']],
]
const LANES_OF = { en: ['Applied', 'Interview', 'Offer'], de: ['Beworben', 'Gespräch', 'Angebot'], es: ['Recibidos', 'En curso', 'Listos'], fr: ['Reçues', 'En cours', 'Livrées'], pt: ['Recebidos', 'Em curso', 'Entregues'] }
const leftOn = (lang, said, labels, title = 'Board') => {
  const own = { kind: 'missing', say: 's', word: 'Example', from: null }, board = { version: 1, title, lanes: LANES_OF[lang].map((label, i) => ({ id: `l${i}`, label })), cards: labels.map((label, i) => ({ id: `c${i}`, laneId: `l${i % 3}`, label })) }
  return draftBy(own, board, listedIn([said]), said).cards.map((card) => card.label)
}
test('no card with a word of theirs ever goes, and what that lets through', () => {
  let count = 0
  for (const [said, labels] of THEIRS) for (const lang of Object.keys(LANES_OF)) for (const wrote of [said, said.toLowerCase()]) {
    assert.deepEqual(leftOn(lang, wrote, labels), labels, wrote)
    // (each by itself too: none stays only for the sake of its neighbor)
    for (const label of labels) { assert.deepEqual(leftOn(lang, wrote, [label]), [label], wrote); count += 1 }
  }
  assert.ok(count >= 64 * 10)
  for (const [said, title, labels] of NAMED) for (const wrote of [said, said.toLowerCase()]) assert.deepEqual(leftOn('en', wrote, labels, title), labels, wrote)
  for (const [lang, said, labels, left] of NOT_THEIRS) assert.deepEqual(leftOn(lang, said, labels), left ?? labels, said)
})

test('a board kept in doubt says that its cards may be the agent’s, at every door', async () => {
  const none = 'A board for our hiring, roles support lead and designer', made = lanes('Maya Lopez, support lead', 'Omar Reed, designer'), own = { kind: 'missing', say: 's', word: 'Example', from: null }
  const board = draftBy(own, made, listedIn([none]), none)
  assert.deepEqual(board, made)
  assert.equal((await boardFor({ tools: [], words: ['Hiring'], title: 'Hiring', draft: async () => { decided(own); return board } })).source.from, 'examples')
  assert.deepEqual(Object.values(describedBoard({ tools: [], message: none, own, workshop: board }).source.cards), made.cards.map((card) => card.label))
})

test('their own cards among the drafted ones: said beside the board in their language, never cleared together; else as before', async () => {
  const at = (said, labels, given = { kind: 'missing' }) => { const own = { say: 's', word: 'Example', from: null, ...given }, made = lanes(...labels), listed = listedIn([said]), board = draftBy(own, made, listed, said); return { own, board, some: holdsTheirs(own, board, listed, said) } }
  // of what only they have: one word of theirs on one card is enough, and one example or none of theirs is not
  assert.equal(at('Our candidates: Ana Ruiz and Ben Cole', ['Ana Ruiz', 'Ben Cole', 'Maya Lopez']).some, true)
  assert.equal(at('A board for our hiring', ['Maya Lopez', 'Omar Reed']).some, false)
  assert.equal(at('A board for our hiring, Done and To do', ['Example: senior designer']).some, false)
  // what the agent itself calls examples is cleared by one press, but not where a card is one they listed or wrote out whole
  for (const [said, labels] of [
    ['Track the leaking tap in flat 4 and the broken gate for me', ['Leaking tap, flat 4', 'Broken gate']],
    ['My clients are Greta Holm and the Oak Street bakery, one column per stage', ['Greta Holm', 'Oak Street bakery']],
    ['Leg ein Board für die Praxis Weber und das Café Linde an', ['Café Linde', 'Praxis Weber']],
    ['Quiero seguir el pedido de Lucía Prado y el de la librería Faro', ['Lucía Prado', 'Librería Faro']],
    ['Un tableau pour suivre le dossier de Karim Benali et celui de la mairie', ['Karim Benali', 'Mairie']],
    ['Acompanhar a obra da Rita Sousa e a da padaria Central', ['Rita Sousa', 'Padaria Central']],
  ]) assert.equal(at(said, labels, { kind: 'examples' }).some, true, said)
  // and a word in common is no card of theirs
  for (const [said, labels] of [
    ['A board to plan our school fair', ['Book the hall', 'Fair poster', 'Ask for volunteers']],
    ['Something to run our podcast', ['Pick a guest', 'Record the podcast intro', 'Publish']],
    ['Ein Board für unseren Umzug', ['Kartons besorgen', 'Umzug anmelden', 'Schlüssel übergeben']],
    ['Un tablero para abrir una cafetería', ['Buscar local', 'Permisos de la cafetería', 'Contratar personal']],
  ]) {
    assert.equal(at(said, labels, { kind: 'examples' }).some, false, said)
    // any other drafted board is never cleared by one press: whose words stand on it is nothing code can be sure of
    assert.equal(at(said, labels, { kind: 'not_needed' }).some, true, said)
  }
  const chores = 'Three cards in a kanban: buy paint, sand the door, call the electrician'
  assert.equal(at(chores, ['Buy paint', 'Sand the door', 'Call the electrician', 'Clean up'], { kind: 'examples' }).some, true)
  assert.equal(at('A board with sample customers', ['Example: Ana Ruiz', 'Example: Ben Cole'], { kind: 'examples' }).some, false)
  // every door keeps it with the board: the plans and the start page, the board builder, a library draft put on a slate
  const { own, board } = at('Unsere Bewerber: Anna Schmidt, Ben Vogel', ['Anna Schmidt', 'Maya Lopez'])
  const { source } = await boardFor({ tools: [], words: ['x'], title: 'x', draft: async () => { decided({ ...own, some: 'de' }); return board } })
  assert.deepEqual(source, { from: 'examples', some: 'de' })
  const { drafted, ...rest } = exampleSource(board, source)
  assert.deepEqual([rest, drafted.map(({ id }) => id)], [{ from: 'examples', cards: { c0: 'Anna Schmidt', c1: 'Maya Lopez' }, some: 'de' }, ['c0', 'c1']])
  assert.equal(describedBoard({ tools: [], message: 'x', own: { ...own, some: 'pt' }, workshop: board }).source.some, 'pt')
  assert.equal(exampleSource(board, { some: 'constructor' }).some, 'en')
  assert.equal('some' in exampleSource(board), false)
  for (const [language, words] of Object.entries(SOME_WORDS)) assert.equal(languageOf(words) ?? language, language)
  assert.equal(SOME_WORDS.en, 'Some of these cards may be made up by the agent. Check them.')
  // made-up people or companies they asked for may have names, in the same words for both
  assert.match(promptText('own.facts.examples'), /A person or a company among them .* unless made-up people or companies are what they asked for: then names may be made up too\./)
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
  // (asked once more, for a page or for a form with marked blanks, and the same answer stands)
  for (const message of ['Table of the newsletters we sent and their open rates', 'Quadro dos cartazes que faltam imprimir', 'Put our open support tickets on a board', 'Os convites que voltaram', 'Status of all posters for the spring campaign']) {
    const s = setUp(t, [missing('Paste them here.')]), answer = await s.ask(message, [], PAGES)
    assert.deepEqual([answer.handed, answer.reply, s.seen.length], [undefined, 'Paste them here.', 2], message)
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
