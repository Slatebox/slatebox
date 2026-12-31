// What the agent of a board of columns says and may refuse (TEST, 2026-12-31): a board made from a plain list refused "move the first card
// to the last column" by a rule nobody asked for, called it noSkip, and asked "Move it anyway?" in English under a German request.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import 'slateboxjs/workshops/behaviour'
import { catalogPreset } from 'slateboxjs/catalog'
import { validateWorkshop } from 'slateboxjs/workshops/model'
import * as laneChat from '../web/app/server/methods/lane-chat.mjs'

const boardForAgent = (board) => laneChat.boardForAgent(board)
const ruled = () => { const board = catalogPreset('team-board'); board.cards = [{ id: 'hedge', label: 'cut the hedge', laneId: 'todo' }, { id: 'tulips', label: 'plant tulips', laneId: 'todo' }]; return validateWorkshop(board) }

test('the agent is given the rules in sentences, never as data', () => {
  const seen = boardForAgent(ruled()), text = JSON.stringify(seen)
  assert.deepEqual(seen.rules.slice(0, 2), ['Cards move one column at a time.', 'Doing holds 3.'])
  assert.doesNotMatch(text, /noSkip|severity|"kind":"path"|behaviour/)
  assert.deepEqual(seen.cards, ruled().cards)
  const plain = { version: 1, title: 'Plain', lanes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], cards: [] }
  assert.equal(boardForAgent(plain), plain, 'a board without rules is sent as it always was')
  assert.match(readFileSync(new URL('../web/app/server/methods/workshops.js', import.meta.url), 'utf8'), /map \? workshop : boardForAgent\(workshop\)/)
})
