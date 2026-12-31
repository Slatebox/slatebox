// What the agent of a board of columns says and may refuse (TEST, 2026-12-31): a board made from a plain list refused "move the first card
// to the last column" by a rule nobody asked for, called it noSkip, and asked "Move it anyway?" in English under a German request.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import 'slateboxjs/workshops/behaviour'
import { catalogPreset } from 'slateboxjs/catalog'
import { validateWorkshop } from 'slateboxjs/workshops/model'
import { fallbackPlanOf, firstTextPlan, keywordPlan } from '../web/app/imports/api/common/first-slate.mjs'
import { firstWorkshop } from '../web/app/server/first-slate-board.mjs'
import * as laneChat from '../web/app/server/methods/lane-chat.mjs'
import { moveAnywaySentence } from '../web/app/imports/api/common/move-anyway.mjs'

const { laneChangeTool, prepareLaneReply } = laneChat, boardForAgent = (board) => laneChat.boardForAgent(board)
const made = (words) => firstWorkshop(firstTextPlan(words), { today: '2026-12-31' }), steps = (board) => (board.behaviour?.rules ?? []).some((rule) => rule.kind === 'path')
const ruled = () => { const board = catalogPreset('team-board'); board.cards = [{ id: 'hedge', label: 'cut the hedge', laneId: 'todo' }, { id: 'tulips', label: 'plant tulips', laneId: 'todo' }]; return validateWorkshop(board) }
const said = (board, message, to = 'Done') => prepareLaneReply({ reply: 'Moved it.', commands: [`Move ${board.cards[0].label} to ${to}`] }, board, null, message)

test('a board made from a plain list lets a card go straight to any column', () => {
  for (const words of ['Garden board: cut the hedge, plant tulips, mend the fence', 'Aufgaben: Hecke schneiden, Tulpen setzen, Zaun reparieren', 'cut the hedge\nplant tulips\nmend the fence', 'Kanban for our team', 'Onboarding for new hires']) {
    const board = made(words)
    assert.equal(steps(board), false, words)
    assert.equal(board.lanes.length > 2, true)
    if (!board.cards.length) continue
    const move = said(board, 'Move the first card to the last column', board.lanes.at(-1).label)
    assert.equal(move.override, undefined, words)
    assert.equal(move.workshop.cards[0].laneId, board.lanes.at(-1).id, words)
  }
  assert.equal(steps(catalogPreset('team-board')), true, 'the Team board of the library keeps its rule')
})

test('where their words ask for one column at a time, the rule stands; a task that says skip asks for nothing', () => {
  for (const words of ['one column at a time', 'no skipping', 'don’t skip columns', 'ohne Spalten zu überspringen', 'keine Spalte überspringen', 'sin saltar columnas', 'une colonne à la fois', 'uma coluna de cada vez']) {
    assert.equal(steps(made('Kanban board, ' + words + ': cut the hedge, plant tulips, mend the fence')), true, words)
  }
  // (a talk that falls back to a board: the same)
  for (const [words, on] of [['Our week, no skipping', true], ['Our week', false]]) {
    const plan = keywordPlan(words, { orTeam: true })
    for (const one of [plan, fallbackPlanOf(plan)]) assert.equal(steps(firstWorkshop(one, { today: '2026-12-31' })), on, words)
  }
  for (const words of ['Don’t skip lunch, buy milk, call Ana', 'Garden board: write a step by step guide, plant tulips, skip the fair']) assert.equal(steps(made(words)), false, words)
})

test('the agent is given the rules in sentences, never as data', () => {
  const seen = boardForAgent(ruled()), text = JSON.stringify(seen)
  assert.deepEqual(seen.rules.slice(0, 2), ['Cards move one column at a time.', 'Doing holds 3.'])
  assert.doesNotMatch(text, /noSkip|severity|"kind":"path"|behaviour/)
  assert.deepEqual(seen.cards, ruled().cards)
  const plain = { version: 1, title: 'Plain', lanes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], cards: [] }
  assert.equal(boardForAgent(plain), plain, 'a board without rules is sent as it always was')
  assert.match(readFileSync(new URL('../web/app/server/methods/workshops.js', import.meta.url), 'utf8'), /map \? workshop : boardForAgent\(workshop\)/)
})

test('a move the rules refuse is asked about in the language of the request', () => {
  const board = ruled(), english = said(board, 'Move the first card to the last column').reply
  assert.equal(english, '“cut the hedge” can’t move to “Done” by this board’s rules. Cards move one column at a time. cut the hedge is in To do, so Doing comes first. Move it anyway?')
  const asked = { 'Verschiebe die erste Karte in die letzte Spalte': /^„cut the hedge“ kann nach den Regeln dieses Boards nicht nach „Done“\. Karten gehen immer nur eine Spalte weiter\. .*„Doing“\. Trotzdem verschieben\?$/,
    'Mueve la primera tarjeta a la última columna': /^«cut the hedge» no puede ir a «Done».*«Doing»\. ¿Moverla de todos modos\?$/, 'Déplace la première carte dans la dernière colonne': /^« cut the hedge » ne peut pas aller dans « Done ».*quand même \?$/,
    'Mova o primeiro cartão para a última coluna': /^“cut the hedge” não pode ir para “Done”.*Mover mesmo assim\?$/ }
  for (const [message, expected] of Object.entries(asked)) {
    const answer = said(board, message)
    assert.match(answer.reply, expected, message)
    assert.equal(answer.override.sentence, 'Cards move one column at a time. cut the hedge is in To do, so Doing comes first.', 'what the page shows and saves is as before')
  }
  const named = ruled(); named.cards[0].label = 'Review the plan for the team'
  assert.match(said(named, 'Mueve Review the plan for the team a Done').reply, /¿Moverla de todos modos\?$/, 'the names in the request do not decide its language')
  assert.match(said(board, 'Sposta la prima scheda nell’ultima colonna').reply, /Move it anyway\?$/, 'a language that is not one of ours: English, never a neighbor’s')
  assert.match(moveAnywaySentence('A', 'Doing', 'Doing holds 3. It has 3.', 'de'), /„Doing“ fasst 3 Karten, darin sind 3\./)
  assert.match(moveAnywaySentence('A', 'Done', 'From In progress, cards go only to Requested or With client.', 'de'), /Aus „In progress“ gehen Karten nur nach „Requested“ oder „With client“\./)
  assert.equal(moveAnywaySentence('A', 'Done', 'Done needs an owner. A has none.', 'es'), '«A» no puede ir a «Done» según las reglas de este tablero. ¿Moverla de todos modos?', 'no English sentence in a Spanish line')
})

test('what names a card or a column is about the board, also what it cannot do', () => {
  assert.match(laneChangeTool.parameters.properties.elsewhere.description, /names a card or a column of this board is about the board, also when the board cannot do it/)
})
