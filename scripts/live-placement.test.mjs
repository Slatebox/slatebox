// Slatebox Live places its notes on free space (launch video, PROD 2026-12-05): about 40 s into a call the agent
// put later notes on top of the action board's "To do" header. A board's lanes are drawn by the page from its
// model (not stored as notes), so the reconcile that clears every note never saw them. Notes added during Live
// now keep clear of every board's room (boardBoxes + boardRoom, as rooms' poll cards do), of board headers and of
// every note. Run with --import ./scripts/enterprise-resolve.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createLivePipeline } from '../enterprise/server/live/pipeline.mjs'
import { createPipelineStore, createSessionRecord } from '../enterprise/server/live/store.mjs'
import { liveConfig } from '../enterprise/live/config.mjs'
import { fakeLiveApp } from './fakes/live-app.mjs'
import { createMemoryCollection } from './fakes/mongo-memory.mjs'
import { STANDUP_TOPIC, standupModel, standupSegments } from '../enterprise/live/fixtures/standup.mjs'
import { boardBoxes } from '../web/app/imports/api/common/slate-boards.mjs'
import { boardRoom } from '../web/app/server/board-room.mjs'
import { boardChromeBox } from 'slateboxjs/workshops/model'
import { slateBoards } from '../web/app/imports/api/common/slate-boards.mjs'

const SLATE = 'slate1'
const SHARE = 'share1'

async function rig({ app = fakeLiveApp({ name: STANDUP_TOPIC, slateId: SLATE, shareId: SHARE }), sessionId = 'standup1' } = {}) {
  const model = standupModel()
  const clock = { at: 0, now: () => clock.at, setInterval: () => 1, clearInterval: () => {} }
  const sessions = createSessionRecord(createMemoryCollection('liveSessions'), { now: clock.now })
  await sessions.start({ _id: sessionId, run: 'r1', userId: 'ana', slateId: SLATE, shareId: SHARE, source: 'device', startedAt: new Date(0), lastTickAt: new Date(0) })
  const store = { ...createPipelineStore({ ledger: createMemoryCollection('liveLedger'), notes: createMemoryCollection('liveNotes'), receipts: createMemoryCollection('liveReceipts') }, { now: clock.now }), sessions }
  const pipeline = createLivePipeline({
    slates: app.slates, presence: null, store, config: () => liveConfig({}), clock, log: { warn() {}, error(message) { throw new Error(message) } },
    ai: (session) => ({ userId: session.starterId, text: (id) => `<${id}>`, complete: model.complete }),
  })
  const sink = pipeline.open({ session: { id: sessionId, starterId: 'ana', slateId: SLATE, shareId: SHARE }, emit: () => {} })
  const arrivals = standupSegments(sessionId)
  let next = 0
  const playTo = async (until) => {
    for (; clock.at <= until; clock.at += 500) {
      while (next < arrivals.length && arrivals[next].arriveAt <= clock.at) sink.segment(arrivals[next++].segment)
      await sink.tick()
    }
  }
  return { app, sink, playTo }
}

const boxOf = (n) => ({ id: n.options.id, x: n.options.xPos, y: n.options.yPos, width: n.options.width, height: n.options.height })
const hits = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

// Each board as the page draws it now: its lanes and their headers, and its title row above them (its chrome).
function boardsDrawn(slate) {
  const models = new Map(slateBoards(slate).map((board) => [board.id, board.model.workshop]))
  return boardBoxes(slate, boardRoom).map((box) => {
    const chrome = boardChromeBox(models.get(box.id), { width: box.width, height: box.height }, { room: box.width })
    return { ...box, y: box.y + Math.min(0, chrome.y), height: box.height - Math.min(0, chrome.y) }
  })
}

function overlaps(slate) {
  const notes = (slate.nodes || []).map(boxOf)
  const boards = boardsDrawn(slate)
  const out = []
  for (const note of notes) for (const board of boards) if (hits(note, board)) out.push(`${note.id} covers board ${board.id}`)
  notes.forEach((a, i) => notes.slice(i + 1).forEach((b) => { if (hits(a, b)) out.push(`${a.id} covers ${b.id}`) }))
  return out
}

test('every note Live adds lands on free space: never over a board, its header, or another note', async () => {
  const r = await rig()
  let sawBoard = false
  for (let stretch = 0; stretch < 20; stretch += 1) {
    await r.playTo(stretch * 15_000 + 14_000)
    sawBoard ||= boardBoxes(r.app.slate, boardRoom).length > 0
    assert.deepEqual(overlaps(r.app.slate), [], `after ${stretch * 15 + 14} s`)
  }
  await r.sink.end()
  assert.ok(sawBoard, 'the call added a board')
  assert.deepEqual(overlaps(r.app.slate), [], 'after the recap')
})
