// Words typed on /new open a conversation that understands first (owner, 2026-12-02). Without the agent a board is made only when the
// words are really a list of tasks. TEST, 2026-12-31: "Our sprint board with To do, Doing and Done, and a drawing of how a card moves
// from To do to Done and who moves it" became a board whose three cards were pieces of that sentence, and nothing was drawn.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { firstTextPlan, resolveFirstText, textRoute } from '../web/app/imports/api/common/first-slate.mjs'
import { firstWorkshop } from '../web/app/server/first-slate-board.mjs'

const made = (words) => { const plan = firstTextPlan(words), board = firstWorkshop(plan, { today: '2026-12-31' }); return { title: board.title, columns: board.lanes.map((lane) => lane.label), cards: board.cards.map((card) => card.label) } }

test('a sentence about a board is the agent\'s: no piece of it is ever a card', () => {
  for (const words of [
    'Our sprint board with To do, Doing and Done, and a drawing of how a card moves from To do to Done and who moves it',
    'A kanban board with Backlog, Ready, In progress, Review and Done',
    'Kanban for our support team, with a column for urgent tickets, and explain how we should use it',
    'Scrum board for the mobile app, two-week sprints, six people',
    'We need a task board for the office move, movers come on Friday, IT on Monday',
    'Kanban showing who works on what, what is late, what comes next',
    'Task board of our wedding, guests, food, music, and draw the seating plan',
    'Sprint board To do, Doing, Done',
    'Sprint planning board, velocity 24, three developers, bugs first',
    'Ein Kanban-Board mit Offen, In Arbeit, Geprüft und Fertig', 'Ein Board mit Offen, In Arbeit, Fertig',
    'Un tablero kanban con Pendiente, En curso, Revisión y Hecho', 'Un tablero con Pendiente, En curso, Hecho',
    'Un tableau kanban avec À faire, En cours, Terminé, et un schéma du parcours d’une carte',
  ]) {
    assert.equal(textRoute(words), 'talk', words)
    assert.ok(!(resolveFirstText(words).board?.cards ?? []).some((card) => words.includes(card.label)), words)
  }
})

test('a drawing, a question or an explanation in the sentence: the agent gets it, whatever list stands beside it', () => {
  for (const words of [
    'Sprint board: fix login, ship export, and a drawing of how a card moves',
    'Kanban: fix login, ship export, who does what',
    'Kanban for the launch: design, build, ship. How many at once?',
    'Tasks: call Ana, order paint, a sketch of the hall',
    'Aufgaben: Ana anrufen, Farbe bestellen, und eine Zeichnung, wie der Saal aussieht',
    'Tareas: llamar a Ana, comprar pintura, y un dibujo de la sala',
    'Columns: To do, Doing, Done, and a diagram of how a card moves',
    'To do -> Doing -> Done, and explain why cards wait',
  ]) {
    assert.equal(textRoute(words), 'talk', words)
    assert.ok(!(resolveFirstText(words).board?.cards ?? []).some((card) => words.includes(card.label)), words)
  }
})

test('column names they give are columns, never cards', () => {
  for (const [words, columns, title] of [
    ['To do, Doing, Done', ['To do', 'Doing', 'Done']],
    ['Backlog, In progress, In review, Done', ['Backlog', 'In progress', 'In review', 'Done']],
    ['To do\nDoing\nDone', ['To do', 'Doing', 'Done']],
    ['Kanban: To do, Doing, Done', ['To do', 'Doing', 'Done'], 'Kanban'],
    ['Sprint board: Backlog, In progress, Review and Done', ['Backlog', 'In progress', 'Review', 'Done'], 'Sprint board'],
    ['Our board: To do, Doing, Waiting, Done', ['To do', 'Doing', 'Waiting', 'Done'], 'Our board'],
    ['Hiring board: Applied, Interview, Offer, Hired', ['Applied', 'Interview', 'Offer', 'Hired'], 'Hiring board'],
    ['Kanban-Board: Offen, In Arbeit, Fertig', ['Offen', 'In Arbeit', 'Fertig'], 'Kanban-Board'],
  ]) {
    assert.equal(textRoute(words), 'structured', words)
    const board = made(words)
    assert.deepEqual([board.columns, board.cards], [columns, []], words)
    if (title) assert.equal(board.title, title)
  }
  // some of them are, or more than a board of columns holds: the agent looks at it
  for (const words of ['Ideas, Doing, Done', 'Board: Backlog, Ready, Doing, Review, Blocked, Waiting, Done']) assert.equal(textRoute(words), 'talk', words)
})

test('a list of tasks is still their board at once, and the line above it is its name, not a card', () => {
  for (const [words, title, cards] of [
    ['Kanban for the launch: design, build, test, ship', 'Kanban for the launch', ['design', 'build', 'test', 'ship']],
    ['Board: paint the door, call Ana, order the cake', 'Board', ['paint the door', 'call Ana', 'order the cake']],
    ['Kanban board\n- Fix the login\n- Ship the export\n- Update the docs', 'Kanban board', ['Fix the login', 'Ship the export', 'Update the docs']],
    ['Office move\n- Book the movers\n- Cancel the internet', 'Office move', ['Book the movers', 'Cancel the internet']],
    ['- Draw the new logo\n- Explain the prices to Ben\n- Call the printer', 'Our board', ['Draw the new logo', 'Explain the prices to Ben', 'Call the printer']],
    ['Hiring tasks: interview, offer, contract', 'Hiring tasks', ['interview', 'offer', 'contract']],
    ['send the invitations, book the hall, order the cake', 'Our board', ['send the invitations', 'book the hall', 'order the cake']],
  ]) {
    assert.equal(textRoute(words), 'structured', words)
    const board = made(words)
    assert.deepEqual([board.title, board.cards], [title, cards], words)
  }
})

test('the parts of an analysis, a chain or a comparison are no tasks', () => {
  for (const words of ['SWOT for my bakery: Strengths, Weaknesses, Opportunities, Threats', 'Supply chain of my bakery: Farmer, Mill, Baker, Shop', 'Marktanalyse: Kunden, Preise, Wettbewerb',
    'Comparer trois appartements : Loyer, Taille, Trajet', 'Confronta tre appartamenti: Affitto, Grandezza']) assert.deepEqual([textRoute(words), resolveFirstText(words).board], ['talk', null], words)
})

// 175 typed starts, each with what a person gets: a board (name, columns, cards), "steps" (their arrows drawn) or "the agent"
const STARTS = JSON.parse(readFileSync(new URL('./fixtures/typed-starts.json', import.meta.url), 'utf8'))
const got = (words) => {
  if (textRoute(words) === 'talk') return 'the agent'
  if (resolveFirstText(words).route === 'steps') return 'steps'
  const { title: board, columns, cards } = made(words)
  return { board, columns, cards }
}

test('jobs under a heading, or with a picture in one of them, are their board at once', () => {
  for (const words of [
    'Tasks: finish the drawing of the hall, call Ana, order paint',
    'Call Ana\nSend pictures of the hall\nOrder paint',
    'Tasks:\nCall Ana\nSend pictures of the hall\nOrder paint',
    'Wedding\n- Book the hall\n- Order the cake\n- Send the invitations',
    'Rome trip\n1. Book flights\n2. Find a hotel\n3. Pack',
    'Hochzeit\n- Saal buchen\n- Torte bestellen\n- Einladungen schicken',
    'Fiesta de Ana\n- comprar bebidas\n- llamar a Luis\n- tarta',
    'Boda\n- reservar el salón\n- pedir la tarta\n- enviar invitaciones',
    'Newsletter\n- write the intro\n- pick a photo\n- send',
    'Training\n- book the room\n- order lunch\n- print handouts',
    'Team tasks\nSend a picture of the room\nOrder paint\nCall Ana',
    'Tareas:\nEnviar el dibujo de la sala\nLlamar a Ana\nComprar pintura',
    'Kanban: check the picture for the flyer, call Ana, order paint',
    'Tasks: send pictures for the flyer, call Ana, order paint',
    'To do: write an explanation for Ben, call Ana, order paint',
  ]) {
    assert.notEqual(got(words), 'the agent', words)
    assert.deepEqual(got(words), STARTS[words], words)
  }
})

test('a job or a name among the columns is no column: the agent reads it', () => {
  for (const words of [
    'Kanban: To do, Doing, Done, fix login, ship export',
    'Sprint board: To do, Doing, Done and fix login',
    'Kanban: review, draft, call Ana',
    'Hiring board: Ana, Ben, offer, interview',
    'Board for the shop: review, draft, proposal, invoice, stock',
  ]) assert.equal(got(words), 'the agent', words)
})

test('175 typed starts get what they got', () => {
  assert.equal(Object.keys(STARTS).length, 175)
  assert.deepEqual(Object.fromEntries(Object.keys(STARTS).map((words) => [words, got(words)])), STARTS)
})

test('a few words before the drawing do not hide it ("and we need a diagram of the flow"), and a job with a drawing in it stays a job', () => {
  for (const words of ['Sprint board: fix login, ship export, and we need a diagram of the flow', 'Kanban: fix login, ship export, and then also a drawing of how a card moves', 'Tasks: call Ana, order paint, and then a drawing of the hall',
    'Kanban: reparar la puerta, llamar a Ana, y también un dibujo de cómo se mueve', 'Aufgaben: Ana anrufen, Farbe bestellen, und wir brauchen eine Zeichnung von dem Saal', 'Kanban: réparer la porte, appeler Ana, et aussi un schéma du parcours']) assert.equal(got(words), 'the agent', words)
  for (const [words, last] of [['Tasks: call Ana, order paint, and send the drawing of the hall', 'send the drawing of the hall'], ['Tasks: call Ana, order paint, and then check the picture of the hall', 'check the picture of the hall'], ['Tareas: llamar a Ana, comprar pintura, y enviar el dibujo de la sala', 'enviar el dibujo de la sala']]) {
    const board = got(words)
    assert.equal(board.cards?.length, 3, words)
    assert.ok(board.cards[2].endsWith(last), board.cards[2])
  }
})
