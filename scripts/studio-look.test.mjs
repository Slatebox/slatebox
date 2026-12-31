// The studio look on a new slate (2026-12-27): a heading as wide as its column with its count beside the name, cards in
// their column's own paper, one typeface; and the first picture the server sends is the board the canvas then draws.
import test from 'node:test'
import assert from 'node:assert/strict'
import 'slateboxjs/workshops/behaviour'
import { catalogPreset } from 'slateboxjs/catalog'
import { studioBoard, validateWorkshop, workshopToSlate } from 'slateboxjs/workshops/model'
import { CARD_LOOK_SINCE, workshopStyle } from '../web/app/imports/api/common/workshop-look.mjs'
import { slatePreview } from '../web/app/imports/api/common/slate-preview.mjs'
import { firstSlatePlan } from '../web/app/imports/api/common/first-slate.mjs'
import { firstRunReplace, firstSlateContent } from '../web/app/server/first-slate-board.mjs'
import { componentAddition, componentPlacing } from '../web/app/imports/api/common/component-add.mjs'
import { slateBoards } from '../web/app/imports/api/common/slate-boards.mjs'
import { boardSlateContent } from '../web/app/server/actions/mermaid-board.mjs'
import { replaceWorkshop } from '../web/app/server/methods/workshop-replace.mjs'
import { previewSlateOf } from '../web/app/imports/ui/components/library/previewSlate.mjs'
import { librarySlateContent } from '../web/app/server/library/slate-pack.mjs'
import { LIBRARY_SLATES } from '../web/app/imports/api/common/library-slates/index.mjs'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { createSlateIO } from '../web/app/server/learn/slate-io.mjs'
import { canvasShellBoard, noteHtml } from '../web/app/server/first-load/canvas-shell-board.mjs'

const NEW = Date.UTC(2027, 0, 5), DAY = 864e5
const week = (created, nodes = []) => {
  const made = firstSlateContent(firstSlatePlan({ job: 'week', with: 'team' }), { today: '2026-12-28' })
  return { ...made, nodes, ...(created !== undefined && { created }), options: { ...made.options, id: 's1', isPublic: true } }
}
/** The same slate as it was made before the look: its board carries no mark. */
const before = (created) => {
  const slate = structuredClone(week(created))
  delete slate.creative.model.workshop.look
  return slate
}
const boardOf = (slate) => slate.creative.model.workshop
const kanban = () => validateWorkshop(catalogPreset('team-board'))

test('every road that makes a new board marks it, whatever the day', () => {
  assert.equal(boardOf(week()).look, 'studio', 'a new slate')
  const empty = { options: {}, nodes: [] }, first = componentAddition(empty, { component: 'team-board' })
  assert.equal(first.workshop.look, 'studio', 'the preview of a library board')
  assert.equal(first.set.creative.model.workshop.look, 'studio', 'a library board on an empty slate')
  const old = before(NEW), further = componentPlacing(old, kanban())
  assert.equal(further.set['boards.' + further.boardId].model.workshop.look, 'studio', 'one more board, on an old slate')
  assert.equal(boardOf({ creative: boardSlateContent(kanban(), 'Mine').extra.creative }).look, 'studio', 'a board drawn from Mermaid')
  assert.equal(boardOf(previewSlateOf({ kind: 'component', workshop: kanban() })).look, 'studio', 'its preview in the library')
  const packs = LIBRARY_SLATES.filter((entry) => typeof entry.board === 'function').slice(0, 3).map((entry) => librarySlateContent(entry, applyPlanToJSON).slate)
  assert.ok(packs.length)
  for (const slate of packs) assert.equal(boardOf(slate).look, 'studio', 'a finished slate of the library')
})

test('a board keeps the look it was made in: a rebuild, a whole save and an old page never change it', () => {
  const plan = firstSlateContent(firstSlatePlan({ job: 'ship', with: 'team' }), { today: '2026-12-28' }), old = structuredClone(plan)
  delete old.creative.model.workshop.look
  const next = boardOf(plan)
  assert.equal(firstRunReplace(plan, next).look, 'studio')
  assert.equal('look' in firstRunReplace(old, next), false)
  const plain = kanban(), marked = studioBoard(kanban()), renamed = (board) => ({ ...board, title: 'Renamed' })
  assert.equal(replaceWorkshop(marked, renamed(plain), { revision: 0 }).workshop.look, 'studio', 'a page from before the look saves it')
  const kept = replaceWorkshop(plain, renamed(marked), { revision: 0 }).workshop
  assert.equal(kept.title, 'Renamed')
  assert.equal('look' in kept, false)
})

test('a board made before is drawn exactly as it was, whatever its slate’s age', () => {
  for (const created of [NEW, CARD_LOOK_SINCE - DAY, undefined]) {
    const slate = before(created), plainCards = created === undefined || created < CARD_LOOK_SINCE
    const was = workshopToSlate(boardOf(slate), { native: true, origin: slate.options.workshopOrigin, style: workshopStyle([], { plainCards }), beside: [] }).nodes
    assert.deepEqual(slatePreview(slate).nodes, was)
    assert.equal(JSON.stringify(was).includes('"width":180'), true, 'its headings are the narrow ones')
  }
})

test('a new board beside an old one wears the look; the old one keeps its own', () => {
  const slate = before(NEW), made = componentPlacing(slate, kanban())
  const both = { ...slate, boards: { [made.boardId]: made.set['boards.' + made.boardId] } }
  assert.equal(slateBoards(both).length, 2)
  const width = (id) => slatePreview(both).nodes.find((node) => node.options.id === id)?.options.width
  assert.equal(width('lane-todo') ?? width('lane-' + boardOf(slate).lanes[0].id), 180)
  assert.equal(width(made.boardId + ':lane-' + kanban().lanes[0].id), 228)
})

test('the first picture of a new board: wide headings, the count in them, paper cards, one typeface', () => {
  const board = canvasShellBoard(week(NEW)), find = (text) => board.notes.find((note) => note.text === text)
  const head = find('To do'), count = board.notes.find((note) => note.text === '4'), card = find('Write the weekly update')
  assert.equal(head.w, card.w)
  assert.ok(count.y >= head.y && count.y + count.h <= head.y + head.h && count.x > head.x && count.x + count.w <= head.x + head.w)
  assert.deepEqual([...new Set(board.notes.filter((note) => note.text).map((note) => note.font))], ["'Manrope',sans-serif"])
  assert.notEqual(card.fill, '#fdeea6')
  assert.equal(card.strokeWidth, 1)
  assert.match(noteHtml(head), /padding-left:13px/)
})

test('the first picture has the corners the canvas draws: cards, headings and count pills, on a wide window and a phone', () => {
  const slate = week(NEW), board = canvasShellBoard(slate), drawn = slatePreview(slate).nodes.map((node) => node.options)
  for (const side of [board, board.phone]) for (const note of side.notes) {
    const same = drawn.find((o) => o.text === note.text && note.text && Math.round(o.width) === Math.round(note.w))
    if (!same) continue
    const r = Number(/^M ([\d.]+) 0 H/.exec(same.vectorPath)?.[1] ?? 0)
    assert.ok(r > 0, note.text)
    assert.match(noteHtml(note), new RegExp(`border-radius:${r}px`), note.text)
  }
  assert.ok(board.notes.filter((note) => note.corner > 0).length > 10)
})

test('a square note and an outline of another kind get no round corners', () => {
  const slate = { created: NEW, options: { id: 's1', isPublic: true }, nodes: [
    { options: { id: 'a', text: 'Square', xPos: 0, yPos: 0, width: 100, height: 60, vectorPath: 'M 0 0 H 100 V 60 H 0 Z' } },
    { options: { id: 'b', text: 'Blob', xPos: 200, yPos: 0, width: 100, height: 60, vectorPath: 'M 10 0 H 50 L 100 60 Z' } }] }
  for (const note of canvasShellBoard(slate).notes) assert.doesNotMatch(noteHtml(note), /border-radius/, note.text)
})

test('a lesson’s board keeps the lesson’s look, the first time and when it is put in its place again', async () => {
  let slate = { _id: 's1', nodes: [], options: {} }
  const saveCore = async ({ build }) => {
    for (const [key, value] of Object.entries((await build(slate)).set)) if (!key.includes('.')) slate = { ...slate, [key]: value }
    return { revision: 1 }
  }
  const io = createSlateIO({ saveCore: { save: saveCore }, applyPlan: applyPlanToJSON, validate: validateWorkshop })
  for (let time = 0; time < 2; time++) {
    await io.setBoard({ userId: 'u1' }, slate, catalogPreset('team-board'))
    assert.equal(slate.creative.model.workshop.look, undefined)
    assert.equal('cards' in slate.creative, false, 'nor the look of a board put on a slate: the published lesson has none')
    assert.ok(slate.creative.model.workshop.lanes.length)
  }
})
