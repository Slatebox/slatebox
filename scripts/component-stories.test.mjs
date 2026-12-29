// The stories the library's smart components tell (component-stories.mjs): real boards, sentences that work on them, and
// new boards left as empty as they were.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import 'slateboxjs/workshops/rules'
import 'slateboxjs/workshops/behaviour'
import { catalog, catalogPreset } from 'slateboxjs/catalog'
import { catalogSamples } from 'slateboxjs/workshops/samples'
import * as model from 'slateboxjs/workshops/model'
import { applyWorkshopEdits, studioBoard, validateWorkshop } from 'slateboxjs/workshops/model'
import { columnLayout, lanesPerRow } from '../web/app/imports/api/common/workshop-look.mjs'
import { phoneBoardRegion } from '../web/app/imports/api/common/workshop-phone-view.mjs'
import { COMPONENT_STORIES, storySayings } from '../web/app/imports/api/common/component-stories.mjs'
import { boardMoves, catalogSample, entryOfBoard, pageSayings } from '../web/app/imports/api/common/library.mjs'
import { proposeLaneReply } from '../web/app/imports/api/common/lane-conversation.mjs'
import { proposeDirectMapEdit } from '../web/app/imports/api/common/map-direct-edits.mjs'
import { builtinContent } from '../web/app/server/library/builtins.mjs'
import { componentAddition } from '../web/app/imports/api/common/component-add.mjs'
import { TEAM_CARD, TEAM_CARD_ID, TEAM_LANE, TEAM_LANES_BESIDE } from './team-board-card.mjs'

const stories = Object.entries(COMPONENT_STORIES)
const boardOf = id => catalogSample(id, catalogSamples)
const say = (board, text) => board.lanes[0].station ? proposeDirectMapEdit(board, text) : proposeLaneReply(board, text, null, null)

test('the card the browser specs take hold of is on the team board and may go to the columns beside it and back, and no spec names one by hand', () => {
  const board = builtinContent({ id: 'team-board' }).workshop
  assert.equal(board.cards.find(card => card.id === TEAM_CARD_ID)?.laneId, TEAM_LANE)
  for (const lane of TEAM_LANES_BESIDE) {
    const moved = model.workshopCandidate(board, TEAM_CARD_ID, lane)
    assert.equal(moved?.cards.find(card => card.id === TEAM_CARD_ID)?.laneId, lane, `${TEAM_LANE} to ${lane}`)
    assert.ok(model.workshopCandidate(moved, TEAM_CARD_ID, TEAM_LANE), `${lane} back to ${TEAM_LANE}`)
  }
  assert.equal(TEAM_CARD, 'card-' + TEAM_CARD_ID)
  const specs = readdirSync(import.meta.dirname).filter(name => name.endsWith('.spec.mjs')).map(name => [name, readFileSync(join(import.meta.dirname, name), 'utf8')])
  assert.ok(specs.some(([, text]) => text.includes('TEAM_CARD')))
  assert.deepEqual(specs.filter(([, text]) => /['"`](card-)?(example|story)-\d/.test(text)).map(([name]) => name), [])
})

test('every story is the board its component publishes, and a component of the catalogue', () => {
  for (const [id, story] of stories) {
    assert.ok(catalog.some(entry => entry.id === id), id)
    const board = builtinContent({ id }).workshop
    assert.equal(board.title, story.title)
    assert.deepEqual(board, boardOf(id))
    for (const [lane, label] of story.cards ?? []) assert.ok(board.cards.some(card => card.label === label && card.laneId === lane), `${id}: ${label}`)
    for (const lane of Object.keys(story.lanes ?? {})) assert.ok(board.lanes.some(item => item.id === lane && item.label === story.lanes[lane]), `${id}: ${lane}`)
  }
})

test('every sentence works on the very board it stands beside, and changes it', () => {
  let said = 0
  for (const [id, story] of stories) {
    const board = boardOf(id)
    assert.deepEqual(pageSayings(board).map(item => item.text), story.say.map(([, text]) => text), id)
    for (const [, text] of story.say) {
      const { workshop } = say(board, text)
      assert.ok(workshop, `${id}: ${text}`)
      assert.notDeepEqual(validateWorkshop(workshop), board, `${id}: ${text}`)
      said++
    }
  }
  assert.ok(said >= stories.length * 2)
})

test('a story obeys its board’s own rules: no column over its limit', () => {
  for (const [id] of stories) {
    const board = boardOf(id)
    for (const rule of board.behaviour?.rules ?? []) if (rule.kind === 'capacity' && board.lanes.some(lane => lane.id === rule.where)) {
      assert.ok(board.cards.filter(card => card.laneId === rule.where).length <= rule.max, `${id}: ${rule.where}`)
    }
  }
})

test('a story’s sentences go once the board is somebody’s own', () => {
  const board = boardOf('team-board')
  const own = validateWorkshop(applyWorkshopEdits(board, [{ kind: 'rename_workshop', title: 'Our week' }]).workshop)
  assert.deepEqual(storySayings('team-board', own), [])
  assert.ok(boardMoves(own).length)
})

test('a new board is as empty as before: a story is only ever the library’s', () => {
  for (const [id, story] of stories) {
    const added = componentAddition({ options: {}, nodes: [] }, { component: id }, catalogSamples).workshop
    assert.notEqual(added.title, story.title)
    assert.deepEqual(added.cards, validateWorkshop(catalogPreset(id, undefined, catalogSamples)).cards)
  }
})

test('every component’s own board is known as that component, so its page never offers another’s sentences', () => {
  for (const { id } of catalog) assert.equal(entryOfBoard(boardOf(id))?.id, id)
})

test('no placeholder stands in a story', () => {
  for (const [id] of stories) {
    const board = boardOf(id)
    for (const text of [board.title, board.callout?.text ?? '', ...board.lanes.map(lane => lane.label), ...board.cards.map(card => card.label)]) assert.doesNotMatch(text, /\b(?:option|choice|group) [a-c]\b|\b(?:first|second|third|fourth) item\b|lorem|example/i, `${id}: ${text}`)
  }
})

test('a sentence that sets a value names one on that board’s own line', () => {
  const board = boardOf('estimate')
  const own = validateWorkshop({ ...board, title: 'Hours per person', axis: { ...board.axis, min: 2, max: 12, tick: 2, anchors: [] }, behaviour: { ...board.behaviour, rules: board.behaviour.rules.map(rule => rule.kind === 'axisSnap' ? { ...rule, step: 0.5 } : rule) } })
  assert.equal(boardMoves(own).find(item => /^Set my guess/.test(item.text))?.text, 'Set my guess to 8')
  // a line that holds the catalogue's own value keeps it
  const large = validateWorkshop(catalogPreset('estimate', undefined, catalogSamples))
  assert.equal(boardMoves(large).find(item => /^Set my guess/.test(item.text))?.text, 'Set my guess to 175 billion')
})

test('on a phone every story is shown at reading size, its name whole and its steps one under the other', () => {
  for (const [id] of stories) {
    const board = studioBoard(boardOf(id))
    // (18 px bold on the 342 points a phone of 390 leaves a board)
    assert.ok(board.title.length * 18 * 0.58 <= 338, `${id}: "${board.title}" is cut on a phone`)
    const framed = phoneBoardRegion(board, { origin: { x: 0, y: 0 }, viewWidth: 390, columnLayout, model })
    if (framed) assert.ok(framed.zoom >= 0.95, `${id} is drawn at ${framed.zoom} on a phone`)
    if (framed) assert.equal(framed.size.width, 342, `${id} stands as wide as the screen leaves`)
  }
})

test('a board made before keeps its columns on a phone, and no board changes on a laptop', () => {
  for (const [id] of stories) {
    const { look: _look, ...before } = validateWorkshop(boardOf(id))
    assert.deepEqual(columnLayout(390, before), { lanesPerRow: lanesPerRow(390, before) })
    assert.deepEqual(columnLayout(1440, studioBoard(before)), { lanesPerRow: lanesPerRow(1440, before) })
  }
})

test('only a path made in the studio look goes one step under the other, and only on a phone', () => {
  const path = validateWorkshop(boardOf('decision-path')), { look: _look, ...before } = path
  assert.equal(lanesPerRow(390, studioBoard(before)), 1)
  assert.equal(lanesPerRow(390, before), undefined)
  assert.equal(lanesPerRow(1440, studioBoard(before)), undefined)
})
