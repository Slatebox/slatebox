// A board asked for in Ask Slatebox is a real one: "Set up a smart task board ...", "... as a board with the columns To do, Doing and
// Done" (TEST, 2026-12-31: both came as plain notes). named-board.mjs reads the words; nativeCanvas.preview and .land make it, as Meteor
// runs them (scripts/meteor-stubs.mjs). The columns a person names are the board's, whatever is drafted.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test, { beforeEach } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import 'slateboxjs/workshops/behaviour'

process.env.SLATEBOX_DESIGN = '1'
process.chdir(join(fileURLToPath(new URL('..', import.meta.url)), 'web/app'))
const { askedBoard, asAsked, boardAsWritten, boardBrief, namedBoard, withoutColumnsLine } = await import('../web/app/imports/api/common/named-board.mjs')

const SMART = "Set up a smart task board for our bakery's opening day on May 8, with an owner on every card and three cards in To do"
const COLUMNS = 'Draw how our bakery gets ready for the opening day, as a board with the columns To do, Doing and Done and two or three cards in each'
const YES = [
 [SMART, null],
 [COLUMNS, 'To do|Doing|Done'],
 ['Board: To do, Doing, Done', 'To do|Doing|Done'],
 ['Make a board with columns Ideas, Research and development, Sales', 'Ideas|Research and development|Sales'],
 ['Make a board with To do, Doing and Done columns for the office move', 'To do|Doing|Done'],
 ['Can you make a board with the columns "Backlog", "This week" and "Done" for our newsletter?', 'Backlog|This week|Done'],
 ['Erstelle ein Board mit den Spalten Offen, In Arbeit und Fertig für unseren Umzug', 'Offen|In Arbeit|Fertig'],
 ['Crea un tablero con las columnas Pendiente, En curso y Hecho para la mudanza', 'Pendiente|En curso|Hecho'],
 ['Fais un tableau avec les colonnes À faire, En cours et Terminé, avec trois cartes', 'À faire|En cours|Terminé'],
 ['Faça um quadro com as colunas A fazer, Em andamento e Feito para a festa', 'A fazer|Em andamento|Feito'],
 ['Crea una bacheca con le colonne Da fare, In corso e Fatto', 'Da fare|In corso|Fatto'],
 ['Make a kanban board for our marketing launch', null], ['Erstelle ein Kanban-Board für den Umzug', null],
 ['I need a hiring board with columns: Applied, Interview, Offer, Hired', 'Applied|Interview|Offer|Hired'],
 ['Make a board with three columns: Now, Next, Later', 'Now|Next|Later'],
 ['Our sprint board with the columns To do, Doing, Review and Done. Put the login bug in Doing.', 'To do|Doing|Review|Done'],
 ['Create a board with To do, Doing, Done', 'To do|Doing|Done'], ['Make a board: To do, Doing, Done, with cards for the bake sale', 'To do|Doing|Done'], ['Make a Kanban with To do / Doing / Done for my thesis', 'To do|Doing|Done'],
 ['Set up a board for our move with columns for each room', null], ['Make a board with columns for Monday to Friday', null], ['Haz un tablero de tareas para la boda', null], ['Crée un tableau kanban pour le déménagement', null],
 ['Quiero un tablero con tres columnas: Ideas, En curso, Listo', 'Ideas|En curso|Listo'], ['Give me a task board for my wedding with 8 cards', null],
 ['A volunteer board with lanes Monday, Tuesday and Wednesday, four people in each', 'Monday|Tuesday|Wednesday'],
]
const NO = ['Make a table with the columns Name, Price and Date', 'Fais un tableau avec les colonnes Nom, Prix et Date', 'Faça um quadro com as colunas Nome, Preço e Data', 'Draw a white board on a wall with a cat', 'Draw our board of directors with the columns Chair, Member',
 'How do I make a board with the columns To do and Done?', 'What is a kanban board?', 'Explain a task board', 'Draw a flowchart of how a card moves across a board with the columns To do, Doing and Done', 'Our sprint board with To do, Doing and Done, and a drawing of how a card moves',
 'Make a flyer for it and a board with the jobs until then', 'Make a flyer and a board with the columns To do, Doing and Done', 'Not a board, just notes about the columns Doric, Ionic and Corinthian', 'Draw a Greek temple with the columns Doric, Ionic and Corinthian',
 'Add a column called Blocked', 'Turn this into a board with the columns A, B and C', 'Draw a circuit board with three lanes', 'Make a mind map of our task board', 'Draw our onboarding with lanes for HR, IT and the manager', 'Add notes about our board meeting', 'Plan the board game night',
 'Make a board with the columns One, Two, Three, Four, Five and Six', 'A mood board for the bakery', 'Make a dashboard with columns Sales and Costs', 'Compare a kanban board and a scrum board', 'Make our task board blue', 'Make a picture of a kanban board', 'Design a task board icon', 'Write a note about the new kanban board', 'Our board has the columns To do and Done. Add a drawing of it', 'Zeichne eine Tabelle mit den Spalten Name, Preis',
 'Please make a kanban for the launch and a mind map of the risks', 'I need a poster and a task board for the team with To do, Doing and Done', 'Make a comparison with the columns Slatebox, Miro and Mural',
 'Draw the floor plan with columns every 3 m']

test('a board is asked for, and its columns are the names they gave it, in six languages', () => {
  for (const [words, columns] of YES) assert.deepEqual(askedBoard(words)?.columns, columns && columns.split('|'), words)
})
test('a table, a drawing, a design beside it, a question and a board that is turned down stay what they are', () => {
  for (const words of NO) assert.equal(askedBoard(words), null, words)
})
test('only on a slate that holds no board, and never where a smart component is being built', () => {
  assert.ok(namedBoard({}, COLUMNS))
  assert.equal(namedBoard({ creative: { model: { kind: 'workshop' } } }, COLUMNS), null)
  assert.equal(namedBoard({ library: { mode: 'build' } }, COLUMNS), null)
})

const card = (id, laneId, more = {}) => ({ id, label: { flour: 'Order flour', sign: 'Paint the sign', oven: 'Test the oven', staff: 'Brief the staff' }[id], laneId, ...more })
// what the agent drafts: columns of its own naming in another order, a limit and a rule nobody asked for
const DRAFT = { version: 1, title: 'Opening day', lanes: [{ id: 'todo', label: 'To Do' }, { id: 'doing', label: 'In progress', capacity: 3 }, { id: 'done', label: 'Done' }],
  cards: [card('flour', 'todo'), card('sign', 'todo'), card('oven', 'doing'), card('staff', 'done')], behaviour: { version: 1, rev: 1, rules: [{ id: 'one-step', kind: 'path', from: 'any', noSkip: true, on: true, severity: 'refuse', set: { by: 'agent', at: '2026-12-31T00:00:00.000Z', via: 'chat' } }] } }

test('whatever is drafted, their columns stand by name and in order, every card on one of them, and a card may go to any', () => {
  const board = asAsked(DRAFT, { columns: ['To do', 'Doing', 'Done'] }, COLUMNS)
  assert.deepEqual(board.lanes.map(({ label }) => label), ['To do', 'Doing', 'Done'])
  assert.deepEqual(board.lanes.map(({ id }) => board.cards.filter(({ laneId }) => laneId === id).map(({ label }) => label)), [['Order flour', 'Paint the sign'], ['Test the oven'], ['Brief the staff']])
  assert.equal((board.behaviour?.rules ?? []).some(({ kind }) => kind === 'path'), false)
  const five = asAsked(DRAFT, { columns: ['Ideas', 'To do', 'Doing', 'Check', 'Done'] }, '')
  assert.deepEqual(five.cards.map(({ laneId }) => five.lanes.find(({ id }) => id === laneId).label), ['To do', 'To do', 'To do', 'Done'])
  const two = asAsked(DRAFT, { columns: ['Now', 'Later'] }, '')
  assert.deepEqual(two.cards.map(({ laneId }) => two.lanes.find(({ id }) => id === laneId).label), ['Now', 'Now', 'Later', 'Later'])
})
test('asked for, "one column at a time" stays', () => {
  const board = asAsked(DRAFT, { columns: ['To do', 'Doing', 'Done'] }, 'A task board with the columns To do, Doing and Done, one column at a time')
  assert.equal(board.behaviour.rules.some(({ kind, noSkip }) => kind === 'path' && noSkip), true)
})
test('columns and nothing else: the board as they wrote it, named by the words before it', () => {
  const board = boardAsWritten(askedBoard('Hiring board: Applied, Interview, Offer').columns, 'Hiring board: Applied, Interview, Offer')
  assert.equal(board.title, 'Hiring board')
  assert.deepEqual(board.lanes.map(({ label }) => label), ['Applied', 'Interview', 'Offer'])
  assert.deepEqual(board.cards, [])
})

// ---- as Meteor runs it --------------------------------------------------------------------------------------------------
const realFetch = globalThis.fetch
globalThis.fetch = async (url) => { throw new Error(`no network in this test (${String(url).slice(0, 80)})`) }
test.after(() => { globalThis.fetch = realFetch })
meteor.mock('server/cloud-lock-meteor', { cloudOn: () => false, paymentsOn: () => false, requireCloudLicense() {} })
meteor.mock('server/methods/no-agent', { noGuestPicture: async () => null, noAgentFor: async () => ({ error: 'ai-unavailable', reason: 'The agent is not available just now.' }) })
await import('../web/app/server/main.js').catch(() => {})
await import('../web/app/server/methods/canvas-conversation.js')
await import('../web/app/server/methods/native-conversation.js')
const { db, Meteor } = meteor
globalThis.Meteor = Meteor
test.after(async () => { (await import('../web/app/server/actions/mount.js')).exec.pool.close(); delete globalThis.Meteor })
let drafts = [], agent = true, n = 0
const at = { connection: { id: 'c1', clientAddress: '127.0.0.1', httpHeaders: {}, onClose() {} } }
const call = (name, ...args) => meteor.call(name, { userId: 'ana', ...at }, ...args)
const ask = (words) => call('nativeCanvas.preview', 'share1', words, [], null, { lands: `ask${String(n += 1).padStart(14, '0')}` })
const slate = () => db.slates.findOne({ _id: 'd1' })
beforeEach(async () => {
  meteor.resetDb()
  drafts = []; agent = true; at.connection = { ...at.connection, id: `c${n}` }
  meteor.methods.set('workshops.account', async () => ({ canGenerate: agent }))
  meteor.methods.set('workshops.draft', async (brief, format) => { drafts.push([brief, format]); return structuredClone(DRAFT) })
  await db.users.insertOne({ _id: 'ana', isAnonymous: false, profile: { firstName: 'ana' }, emails: [{ address: 'ana@example.com', verified: true }] })
  await db.slates.insertOne({ _id: 'd1', shareId: 'share1', userId: 'ana', orgId: null, revision: 0, nodes: [], options: { name: 'Untitled slate', isPrivate: true } })
})

for (const [name, words] of [['the smart task board', SMART], ['the board with three columns', COLUMNS]]) {
  test(`${name} lands on an empty slate as a board with cards, and no note stands for it`, async () => {
    const shown = await ask(words)
    assert.equal(shown.format, 'lanes')
    assert.equal(shown.provider, 'ai')
    assert.equal(drafts.length, 1, 'one draft')
    assert.equal(drafts[0][1], 'component')
    assert.ok(drafts[0][0].includes(words), 'the agent has all of their words')
    await call('nativeCanvas.land', 'share1', shown.id)
    const { workshop } = (await slate()).creative.model
    assert.deepEqual(workshop.lanes.map(({ label }) => label), words === COLUMNS ? ['To do', 'Doing', 'Done'] : ['To Do', 'In progress', 'Done'])
    assert.equal(workshop.cards.length, 4)
    assert.deepEqual((await slate()).nodes, [], 'nothing is drawn beside it')
  })
}
test('columns alone are made as written, with no agent, also where there is none', async () => {
  agent = false
  const shown = await ask('Board: To do, Doing, Done')
  assert.equal(shown.provider, 'direct')
  await call('nativeCanvas.land', 'share1', shown.id)
  const { workshop } = (await slate()).creative.model
  assert.deepEqual([workshop.title, workshop.lanes.map(({ label }) => label), workshop.cards], ['Board', ['To do', 'Doing', 'Done'], []])
  assert.deepEqual(drafts, [])
})
test('with no agent for its cards it says so, and nothing is made', async () => {
  agent = false
  await assert.rejects(ask(COLUMNS), { error: 'ai-unavailable' })
  assert.deepEqual([(await slate()).creative, drafts], [undefined, []])
})
test('a board by its columns, of things only they have: their columns and no question back, and it says what its card is', async () => {
  const { decided } = await import('../web/app/server/own-facts.mjs')
  meteor.methods.set('workshops.draft', async () => { decided({ kind: 'missing', from: 'GitHub', say: 'The card is an example. Paste yours here.' }); return { ...structuredClone(DRAFT), cards: DRAFT.cards.slice(0, 1) } })
  const shown = await ask('A board of our open GitHub issues with the columns To do, Doing and Done')
  assert.equal(shown.reply, undefined, 'the board is made')
  assert.deepEqual(shown.warnings, [{ rule: 'own_facts', words: 'The card is an example. Paste yours here.' }])
  await call('nativeCanvas.land', 'share1', shown.id)
  const { workshop } = (await slate()).creative.model
  assert.deepEqual([workshop.lanes.map(({ label }) => label), workshop.cards.length], [['To do', 'Doing', 'Done'], 1])
})
test('the agent\'s example cards come with the board, so the page offers to clear them without a reload', async () => {
  const { decided } = await import('../web/app/server/own-facts.mjs')
  meteor.methods.set('workshops.draft', async () => { decided({ kind: 'examples' }); return structuredClone(DRAFT) })
  const shown = await ask(COLUMNS)
  const { landed } = await call('nativeCanvas.land', 'share1', shown.id), stored = (await slate()).options.boardSource
  assert.equal(Object.keys(stored.main.cards).length, 4)
  assert.deepEqual(landed.examples, stored)
  // asked again, after its answer was lost
  assert.deepEqual((await call('nativeCanvas.land', 'share1', shown.id)).landed.examples, stored)
})

// "A flyer and a board with the jobs until then", once the flyer is on the slate: the board's part of their words, with all they said.
const PAIR = 'Make a flyer for our bakery opening on May 8 at 12 Mill Street. And a board with the jobs until then'
const PART = 'A board with the jobs until then'
const flyer = { options: { id: 'flyer', xPos: 5000, yPos: 5000, width: 816, height: 1056, text: 'Opening day' } }
const askBeside = (view = {}) => call('nativeCanvas.preview', 'share1', PART, [], null, { lands: `ask${String(n += 1).padStart(14, '0')}`, beside: PAIR, ...view })
test('the board asked for with a design lands beside it by itself, made from all they said, and its Undo leaves the design', async () => {
  await db.slates.updateOne({ _id: 'd1' }, { $set: { nodes: [flyer] } })
  const shown = await askBeside()
  assert.equal(shown.lands, true, 'no Keep')
  assert.equal(drafts.length, 1)
  assert.equal(drafts[0][1], 'component')
  for (const words of [PART, '12 Mill Street', 'May 8']) assert.ok(drafts[0][0].includes(words), words)
  await call('nativeCanvas.land', 'share1', shown.id)
  const now = await slate()
  assert.equal(now.creative.model.workshop.cards.length, 4)
  assert.deepEqual(now.nodes.map(({ options }) => options), [flyer.options])
  await call('nativeCanvas.takeBack', 'share1', shown.id)
  const after = await slate()
  assert.equal(after.creative ?? null, null)
  assert.deepEqual(after.nodes.map(({ options }) => options), [flyer.options])
})
test('without that word a board beside notes waits for Keep, and nothing lands on an archived slate', async () => {
  await db.slates.updateOne({ _id: 'd1' }, { $set: { nodes: [flyer] } })
  assert.notEqual((await ask(COLUMNS)).lands, true)
  await db.slates.updateOne({ _id: 'd1' }, { $set: { archivedDate: new Date() } })
  assert.notEqual((await askBeside().catch(() => ({}))).lands, true)
})
test('a board that came meanwhile: the one beside the design waits', async () => {
  await db.slates.updateOne({ _id: 'd1' }, { $set: { nodes: [flyer] } })
  const shown = await askBeside()
  await db.slates.updateOne({ _id: 'd1' }, { $set: { creative: { model: { kind: 'workshop', workshop: structuredClone(DRAFT) }, revision: 2 } } })
  const out = await call('nativeCanvas.land', 'share1', shown.id).catch((error) => ({ error }))
  assert.equal(out.landed, undefined)
  assert.equal((await slate()).creative.revision, 2)
})
test('the word is words: nothing else is taken for it', async () => {
  for (const beside of ['', '  ', 4, null, {}, 'x'.repeat(40000)]) await assert.rejects(askBeside({ beside }), { error: 'invalid-turn' }, String(beside).slice(0, 9))
})
test('Ask Slatebox takes that way for a slate of theirs, never for what a plan sends to be drawn', () => {
  const page = readFileSync('imports/ui/components/NativeCanvasConversation.jsx', 'utf8')
  assert.match(page, /!\(own && namedBoard\(board,message\)\) \? 'canvasConversation' : 'nativeCanvas'/)
  assert.match(page, /made \|\| quiet \|\| answersIt\(openIn\(aiHistory\(\)\),message\) \? 'canvasConversation' : methodsFor\(message,board,isOwner\)/)
})

test('our own line about the columns is no word of theirs: made-up orders do not stay on a board because it says "in this order"', async () => {
  const { draftBy } = await import('../web/app/server/own-facts.mjs'), { listedIn } = await import('../web/app/server/exec/named-list.mjs')
  for (const [message, label, word] of [['Set up a board for our bakery sales with the columns New, Baking and Picked up', 'Order 1: Anna Miller, sourdough', 'Example'], ['Ein Board für unseren Laden mit den Spalten Neu, Bezahlt, Verschickt', 'Order 881 Weber', 'Beispiel']]) {
    const { columns } = namedBoard({}, message), brief = boardBrief(message, columns), wrote = withoutColumnsLine(brief)
    assert.equal(wrote, message)
    const board = { version: 1, title: 'Our board', lanes: columns.map((label, i) => ({ id: `l${i}`, label })), cards: [0, 1, 2].map((i) => ({ id: `c${i}`, label: `${label} ${i}`, laneId: `l${i}` })) }
    assert.equal(draftBy({ kind: 'missing', say: 'x', word, from: null }, board, listedIn([wrote]), wrote).cards.length, 1, message)
  }
  assert.equal(withoutColumnsLine('A board of our orders'), 'A board of our orders')
  // where the draft is read (Meteor's method): by the words without that line
  assert.match(readFileSync(new URL('../web/app/server/methods/workshops.js', import.meta.url), 'utf8'), /wrote = withoutColumnsLine\(brief\), isListed = listedIn\(\[wrote\]/)
})
