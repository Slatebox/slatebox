// Join by phone, a poll opened and revealed again, a poll added before the slate had a presentation, and where a
// poll card lands (TEST, 2026-12-05):
//   1. Opening and revealing an already revealed poll again redraws its bars in place: the ids it drew before are
//      taken off in the same save, never added a second time (the save core refused "Operation 2 names note ids
//      already in use"), and the room chrome's error never covers the presenter's bar.
//   2. A step finds the poll it shows by the notes it frames, not by the step index the poll was asked on: a poll
//      added before the presentation existed (step 0) is found on the step a later deck put it in.
//   3. A poll card (and the join card) lands on free space: never over a board's columns or other notes.
//   4. A plan that took too long offers Try again.
// Run: node --test scripts/rooms-poll-repeat.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { SHARE, roomWithSeats, roomsWorld } from './rooms-test-world.mjs'
import { askNoteIds, clearSpot, resultsPrefix } from '../web/app/imports/api/common/rooms/layout.mjs'
import { askForStep, askInPanel, asksInPanel, pressesFor } from '../web/app/imports/ui/components/rooms/room-chrome.mjs'
import { boardBoxes } from '../web/app/imports/api/common/slate-boards.mjs'
import { boardRoom } from '../web/app/server/board-room.mjs'

const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const poll = { kind: 'poll', publicPart: { question: 'Which first?', options: ['Red', 'Blue', 'Green'] } }

async function answer(w, room, askId, choices) {
  for (const [i, choice] of choices.entries()) {
    await w.rooms.respond(room.roomId, room.tokens[i], { activityId: askId, response: { choices: [choice] } })
  }
}

test('a revealed poll opened and revealed again redraws its bars in place: no id is added twice', async () => {
  const w = roomsWorld()
  const ask = await w.run('rooms.ask', { shareId: SHARE, stepIndex: 1, ...poll })
  const room = await roomWithSeats(w, 3)
  await w.run('rooms.openActivity', { roomId: room.roomId, askId: ask.askId })
  await answer(w, room, ask.askId, [0, 0])
  const first = await w.run('rooms.reveal', { roomId: room.roomId })
  assert.equal(first.drawn, true)
  const prefix = resultsPrefix(ask.askId)
  assert.equal(w.nodeText(`${prefix}c0`), '2 (100%)')

  // Asked again (the panel's Ask again): a round of its own since 2026-12-28 (rooms-ask-again.test.mjs), then reveal.
  const { activity } = await w.run('rooms.openActivity', { roomId: room.roomId, askId: ask.askId })
  await answer(w, room, activity.id, [0, 1, 1])
  const again = await w.run('rooms.reveal', { roomId: room.roomId })
  assert.equal(again.drawn, true, 'the second reveal draws the new count')
  assert.equal(w.nodeText(`${prefix}c1`), '2 of 3', 'the bars show the new count')
  const ids = w.nodeIds()
  assert.equal(new Set(ids).size, ids.length, 'no note id on the slate twice')
  assert.deepEqual(ids.filter((id) => id.startsWith(prefix)).sort(), [...again.noteIds].sort(), 'only the new drawing is on the slate')
  const step = w.deck.viewpoints[1].nodeIds
  assert.equal(new Set(step).size, step.length, 'the step lists each note once')
  assert.ok(again.noteIds.every((id) => step.includes(id)))
})

test('a poll revealed in one room and revealed again in a new room redraws in place', async () => {
  const w = roomsWorld()
  const ask = await w.run('rooms.ask', { shareId: SHARE, stepIndex: 0, ...poll })
  const one = await roomWithSeats(w, 1)
  await w.run('rooms.openActivity', { roomId: one.roomId, askId: ask.askId })
  await answer(w, one, ask.askId, [2])
  assert.equal((await w.run('rooms.reveal', { roomId: one.roomId })).drawn, true)
  await w.run('rooms.end', { roomId: one.roomId })

  const two = await roomWithSeats(w, 2)
  await w.run('rooms.openActivity', { roomId: two.roomId, askId: ask.askId })
  await answer(w, two, ask.askId, [1, 1])
  const out = await w.run('rooms.reveal', { roomId: two.roomId })
  assert.equal(out.drawn, true)
  assert.equal(w.nodeText(`${resultsPrefix(ask.askId)}c1`), '2 (100%)')
  const ids = w.nodeIds()
  assert.equal(new Set(ids).size, ids.length)
})

test('the room chrome error never covers the presenter\'s bar: clicks go through it, it can be closed, and it goes', () => {
  const src = read('imports/ui/components/rooms/RoomChrome.jsx')
  const toast = src.slice(src.indexOf('{error && <'), src.indexOf('<ButtonBase className="sb-room-badge"'))
  assert.match(toast, /pointerEvents: 'none'/, 'the words let clicks through to Next')
  assert.match(toast, /aria-label="Dismiss"/, 'it can be closed')
  assert.match(src, /setTimeout\(\(\) => setError\(''\)/, 'it goes by itself')
  assert.match(src, /useEffect\(\(\) => \{ setError\(''\) \}, \[view\]\)/, 'moving to another step clears it')
})

test('a step finds the poll it shows by the notes it frames: a poll asked before the presentation existed', () => {
  const one = { askId: 'askOneAAAAAA', stepIndex: 0, noteIds: askNoteIds('askOneAAAAAA') }
  const two = { askId: 'askTwoAAAAAA', stepIndex: 0, noteIds: askNoteIds('askTwoAAAAAA') }
  // The deck made later: an overview of everything, a segment, then each poll on its own step.
  const viewpoints = [
    { nodeIds: ['title', 'board', one.noteIds.card, one.noteIds.results, two.noteIds.card, two.noteIds.results] },
    { nodeIds: ['title'] },
    { nodeIds: [one.noteIds.card, one.noteIds.results] },
    { nodeIds: [two.noteIds.card, two.noteIds.results] },
  ]
  assert.equal(askForStep([one, two], 2, viewpoints)?.askId, one.askId)
  assert.equal(askForStep([one, two], 3, viewpoints)?.askId, two.askId, 'the second poll is found on its own step')
  assert.equal(askForStep([one, two], 0, viewpoints), null, 'the overview is not where either poll is asked')
  assert.equal(askInPanel([one, two], 3, viewpoints)?.askId, two.askId)
  // Without a deck's steps, the step it was asked on.
  assert.equal(askForStep([one], 0)?.askId, one.askId)
})

test('two polls a deck frames on one step are both listed in the room panel, each with its own Open', () => {
  const one = { askId: 'askOneAAAAAA', stepIndex: 0, noteIds: askNoteIds('askOneAAAAAA') }
  const two = { askId: 'askTwoAAAAAA', stepIndex: 0, noteIds: askNoteIds('askTwoAAAAAA') }
  const viewpoints = [{ nodeIds: ['title'] }, { nodeIds: [one.noteIds.card, one.noteIds.results, two.noteIds.card, two.noteIds.results] }]
  assert.deepEqual(asksInPanel([one, two], 1, viewpoints).map((a) => a.askId), [one.askId, two.askId])
  assert.deepEqual(asksInPanel([one, two], 0, viewpoints), [])
  assert.deepEqual(asksInPanel([two, one], -1).length, 2, 'not presenting: every question')
  const src = read('imports/ui/components/rooms/RoomChrome.jsx')
  assert.match(src, /listed\.map\(\(each\) =>/)
  assert.match(src, /pressesFor\(room, each\)\.map\(/)
  assert.deepEqual([one, two].map((each) => pressesFor({ status: 'open' }, each)), [one, two].map(({ askId }) => [{ words: 'Open', input: { askId } }]))
})

test('rooms.asks answers the step a deck made later shows each poll on', async () => {
  const w = roomsWorld()
  const a = await w.run('rooms.ask', { shareId: SHARE, stepIndex: 0, ...poll })
  const b = await w.run('rooms.ask', { shareId: SHARE, stepIndex: 0, ...poll })
  const ia = askNoteIds(a.askId)
  const ib = askNoteIds(b.askId)
  w.deck.viewpoints = [{ nodeIds: w.nodeIds() }, { nodeIds: ['title'] }, { nodeIds: [ia.card, ia.results] }, { nodeIds: [ib.card, ib.results] }]
  const listed = await w.run('rooms.asks', { shareId: SHARE })
  assert.deepEqual(listed.asks.map((x) => [x.askId, x.stepIndex]).sort(), [[a.askId, 2], [b.askId, 3]].sort())
})

test('the room chrome finds asks against the deck it plays, and lists them again when its panel opens', () => {
  const src = read('imports/ui/components/rooms/RoomChrome.jsx')
  assert.match(src, /askForStep\(asks, view, steps\)/)
  assert.match(src, /askInPanel\(asks, view, steps\)/)
  assert.match(src, /if \(panel\) loadAsks\(\)/)
})

test('clearSpot: free stays put; over a box it moves to the nearest free space; never on any box', () => {
  const size = { width: 720, height: 300 }
  assert.deepEqual(clearSpot({ x: 0, y: 0 }, size, [{ x: 2000, y: 2000, width: 100, height: 100 }]), { x: 0, y: 0 })
  const board = { x: 300, y: 200, width: 1220, height: 900 }
  const title = { x: 0, y: 200, width: 220, height: 80 }
  const spot = clearSpot({ x: 0, y: 340 }, size, [board, title])
  const hit = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
  assert.ok(![board, title].some((b) => hit({ ...spot, ...size }, b)), `the spot ${JSON.stringify(spot)} is clear`)
  // Boxed in on every side nearby: it goes past the right of everything.
  const wall = [{ x: -5000, y: -5000, width: 10000, height: 10000 }]
  const far = clearSpot({ x: 0, y: 0 }, size, wall)
  assert.ok(far.x >= 5000, 'past the right of everything')
})

/** The TEST slate: a title note left of a board of lanes (the board is drawn by the page, not stored as notes). */
function boardWorld() {
  const w = roomsWorld()
  const doc = w.slates.docs.get('slate-1')
  const lanes = ['backlog', 'doing', 'blocked', 'ready', 'done']
  doc.creative = { revision: 1, model: { version: 1, kind: 'workshop', workshop: { version: 1, title: 'Launch Task Board',
    lanes: lanes.map((id) => ({ id, label: id[0].toUpperCase() + id.slice(1) })), cards: [{ id: 'card-1', label: 'Finalize launch', laneId: 'backlog' }] } } }
  doc.options = { ...doc.options, workshopOrigin: { x: 300, y: 160 } }
  doc.nodes = [doc.nodes[0]] // the title at 100,100
  w.deck.viewpoints = [{ nodeIds: ['title'], narrative: '' }]
  return w
}
const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const boxOfNote = (w, id) => { const o = w.current().nodes.find((n) => n.options.id === id).options; return { x: o.xPos, y: o.yPos, width: o.width, height: o.height } }

test('a poll card lands on free space: never over a board\'s columns or another note', async () => {
  const w = boardWorld()
  const boards = boardBoxes(w.current(), boardRoom)
  assert.equal(boards.length, 1)
  const ask = await w.run('rooms.ask', { shareId: SHARE, stepIndex: 0, ...poll })
  const ids = askNoteIds(ask.askId)
  for (const id of [ids.card, ids.results]) {
    const b = boxOfNote(w, id)
    assert.ok(!overlaps(b, boards[0]), `${id} ${JSON.stringify(b)} is not over the board ${JSON.stringify(boards[0])}`)
    assert.ok(!overlaps(b, boxOfNote(w, 'title')), `${id} is not over the title`)
  }
  // A second poll lands clear of the first one too.
  const next = await w.run('rooms.ask', { shareId: SHARE, stepIndex: 0, ...poll })
  const n = askNoteIds(next.askId)
  for (const id of [n.card, n.results]) {
    const b = boxOfNote(w, id)
    for (const other of [ids.card, ids.results, 'title']) assert.ok(!overlaps(b, boxOfNote(w, other)), `${id} is not over ${other}`)
    assert.ok(!overlaps(b, boards[0]))
  }
})

test('a very long question has a taller card, and the room kept free for it is as tall', async () => {
  const question = 'The leaf we kept in the dark for a week turned yellow while the one by the window stayed green the whole time. Which of these is the best explanation of what happened, going by what we measured today?'
  const place = async (publicPart, below = null) => {
    const w = roomsWorld(), doc = w.slates.docs.get('slate-1')
    doc.nodes = [doc.nodes[0]]
    w.deck.viewpoints = [{ nodeIds: ['title'], narrative: '' }]
    if (below) doc.nodes.push({ options: { ...doc.nodes[0].options, id: 'below', text: 'Tomorrow', xPos: below.x, yPos: below.y, width: 300, height: 100 } })
    const ids = askNoteIds((await w.run('rooms.ask', { shareId: SHARE, stepIndex: 0, kind: 'poll', publicPart })).askId)
    return { w, card: boxOfNote(w, ids.card), results: boxOfNote(w, ids.results) }
  }
  const usual = await place(poll.publicPart), end = usual.results.y + usual.results.height
  // a note with just enough room above it for a card of the usual height
  const below = { x: usual.results.x + 100, y: end + 45 }
  assert.equal((await place(poll.publicPart, below)).card.y, usual.card.y, 'the usual card stays where it was')
  const { w, card, results } = await place({ ...poll.publicPart, question }, below)
  assert.ok(card.height > usual.card.height + 45 - 40, `${card.height}`)
  for (const [name, one] of [['card', card], ['results', results]]) {
    const clear = { x: one.x - 40, y: one.y - 40, width: one.width + 80, height: one.height + 80 }
    assert.ok(!overlaps(clear, boxOfNote(w, 'below')), `${name} ${JSON.stringify(one)} keeps clear of the note below`)
  }
})

test('the join card lands on free space too: never over a board or a poll', async () => {
  const w = boardWorld()
  const ask = await w.run('rooms.ask', { shareId: SHARE, stepIndex: 0, ...poll })
  const ids = askNoteIds(ask.askId)
  const room = await roomWithSeats(w, 0)
  const card = await w.run('rooms.showJoinCard', { roomId: room.roomId, code: room.opened.code, link: room.opened.link, stepIndex: 0 })
  const board = boardBoxes(w.current(), boardRoom)[0]
  for (const id of card.noteIds) {
    const b = boxOfNote(w, id)
    assert.ok(!overlaps(b, board), `${id} is not over the board`)
    for (const other of [ids.card, ids.results, 'title']) assert.ok(!overlaps(b, boxOfNote(w, other)), `${id} is not over ${other}`)
  }
})

test('a plan that took too long offers Try again in the presenter', () => {
  const src = read('imports/ui/components/PresentSlate.jsx')
  assert.match(src, /className="sb-presentation-plan-retry"/)
  assert.match(src, /planRetryable\(planNotice\)/)
  // only for a plan that was too slow or could not reach the model: a missing key is not fixed by trying again
  assert.match(src, /const planRetryable = .*took too long\|could not be reached\|couldn't answer just now/)
})
