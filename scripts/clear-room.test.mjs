// Where a note's words can be read while the slate's call is on (web/app/imports/api/common/clear-room.mjs). On 2026-12-23
// the first note made on a phone in a call opened under the call's own buttons, or under its line about the microphone, and
// none of its words could be seen. The boxes here are the ones measured in the app that day.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { barBeside, clearRooms, moveInto, newNoteAt, placeForNote, seenCanvas } from '../web/app/imports/api/common/clear-room.mjs'
import { addNoteInView } from '../web/app/imports/ui/common/newNote.mjs'
import { spotInCall } from '../web/app/imports/ui/components/node/freeSpot.mjs'

const box = (left, top, width, height) => ({ left, top, right: left + width, bottom: top + height })
const over = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
const NOTE = { width: 160, height: 150 }
const around = (x, y, { width, height } = NOTE) => box(x - width / 2, y - height / 2, width, height)
const LINE = 24
const wordsAt = (note, lines = 1) => { const middle = (note.top + note.bottom) / 2; return box(note.left + 10, middle - (lines * LINE) / 2, 140, lines * LINE) }
const moved = (one, { x, y }) => ({ left: one.left + x, right: one.right + x, top: one.top + y, bottom: one.bottom + y })

/** A phone's canvas with a call on it: foot is the canvas's lower edge (Ask Slatebox open under it, or the page's bar). */
function phone({ width, foot, video = false, hint = true, people = 2 }) {
  const canvas = box(0, 64, width, foot - 64)
  const tools = [box(12, foot - 102, 40, 90), box(width - 56, foot - 166, 40, 154)]
  const bottom = foot - 110
  const bar = box(16, bottom - 54, 246, 54)
  const size = video ? 96 : 72
  const short = bottom - 64 < 320
  const circles = short ? (hint ? 0 : 56) : size + 34
  const row = circles ? box(16, bar.top - 12 - circles, Math.min(width - 90, people * (size + 22)), circles) : null
  const lineTop = (row ?? bar).top - 12 - 54
  return { canvas, tools, call: { bar, people: row, line: hint ? box(16, lineTop, 298, 54) : null } }
}
const everyPhone = function* () {
  for (const width of [320, 360, 390, 430]) for (const foot of [300, 770]) for (const video of [false, true]) for (const hint of [false, true]) {
    yield { name: `${width} wide, chat ${foot < 400 ? 'open' : 'closed'}, ${video ? 'video' : 'voice'}, ${hint ? 'with' : 'without'} the line`, ...phone({ width, foot, video, hint }) }
  }
}
/** What still covers the canvas once `waits` have stepped aside. */
const left = ({ call, tools }, waits) => [...tools, ...Object.entries(call).filter(([part, one]) => one && !waits.includes(part)).map(([, one]) => one)]

test('a new note on a phone in a call: its words are clear of the call and the tools, with a line of room over and under them, at every width', () => {
  for (const at of everyPhone()) {
    const middle = around((at.canvas.left + at.canvas.right) / 2, (at.canvas.top + at.canvas.bottom) / 2)
    const { room, waits } = placeForNote({ ...at, at: { note: middle, words: wordsAt(middle) } })
    const on = newNoteAt(room, NOTE)
    const note = around(on.x, on.y)
    const words = wordsAt(note, 3)
    for (const one of left(at, waits)) assert.ok(!over(words, one), at.name)
    assert.ok(words.top >= at.canvas.top && words.bottom <= at.canvas.bottom, at.name)
    if (room.whole) for (const one of left(at, waits)) assert.ok(!over(note, one), `the whole note: ${at.name}`)
  }
})

test('before, the middle of the canvas was under the call: the buttons with the chat open, the line with it closed', () => {
  const open = phone({ width: 390, foot: 300 })
  assert.ok(over(wordsAt(around(195, 182)), open.call.bar))
  const closed = phone({ width: 390, foot: 770, video: true })
  assert.ok(over(wordsAt(around(195, 417)), closed.call.line))
})

test('a call that turns to video, or grows, while someone types: the view moves so that the words stay readable, and only then', () => {
  for (const at of everyPhone()) for (const lines of [1, 2]) for (const y of [120, 180, 240, 420, 500, 600]) {
    if (y > at.canvas.bottom) continue
    const note = around(195, y)
    const words = wordsAt(note, lines)
    const { room, waits } = placeForNote({ ...at, at: { note, words } })
    const by = moveInto(room, { note, words })
    for (const one of left(at, waits)) assert.ok(!over(moved(words, by), one), `${at.name}, a note at ${y}`)
    // and it stays there: asked again, nothing moves
    const again = moveInto(room, { note: moved(note, by), words: moved(words, by) })
    assert.ok(Math.hypot(again.x, again.y) < 0.01)
  }
})

test('more words than there is room for: the line being written is the one in sight', () => {
  const at = phone({ width: 390, foot: 300 })
  const note = around(195, 180, { width: 160, height: 420 })
  const words = box(note.left + 10, note.top + 10, 140, 400)
  const line = box(words.left, words.bottom - LINE, 80, LINE)
  const { room } = placeForNote({ ...at, at: { note, words, line } })
  const by = moveInto(room, { note, words, line })
  for (const one of left(at, [])) assert.ok(!over(moved(line, by), one))
  assert.ok(moved(line, by).bottom <= at.canvas.bottom)
})

test('the line about the microphone, then the circles, wait only where the note has no other place; the buttons always stay', () => {
  const roomy = phone({ width: 390, foot: 770, video: true })
  const at = { note: around(195, 420), words: wordsAt(around(195, 420)) }
  assert.deepEqual(placeForNote({ ...roomy, at }).waits, [], 'a tall canvas has room over all of it')
  // a small phone: the line and the circles together leave 88px, the circles alone 154, and the note is 150 high
  const small = phone({ width: 320, foot: 540, video: true })
  const found = placeForNote({ ...small, at })
  assert.deepEqual(found.waits, ['line'])
  assert.ok(found.room.whole && found.room.bottom <= small.call.people.top)
  // lower still: over the circles there are 126 left, so they wait too
  const least = phone({ width: 320, foot: 512, video: true })
  const last = placeForNote({ ...least, at })
  assert.deepEqual(last.waits, ['line', 'people'])
  assert.ok(last.room.whole && last.room.bottom <= least.call.bar.top)
  assert.ok(placeForNote({ ...small, call: { bar: small.call.bar }, at }).waits.length === 0)
})

test('the phone\'s keyboard: only what the page still shows counts', () => {
  const at = phone({ width: 390, foot: 770, video: true, hint: false })
  const canvas = seenCanvas(at.canvas, { offsetTop: 0, height: 510 })
  assert.equal(canvas.bottom, 510)
  assert.deepEqual(seenCanvas(at.canvas, { offsetTop: 100, height: 510 }), { left: 0, right: 390, top: 100, bottom: 610 }, 'a page the browser has moved up')
  assert.deepEqual(seenCanvas(at.canvas, null), at.canvas)
  const note = around(195, 600)
  const { room, waits } = placeForNote({ ...at, canvas, at: { note, words: wordsAt(note) } })
  const words = moved(wordsAt(note, 3), moveInto(room, { note, words: wordsAt(note) }))
  assert.ok(words.bottom <= 510 && words.top >= 64)
  for (const one of left(at, waits)) assert.ok(!over(words, one))
})

test('the note\'s own bar stands over the call\'s buttons, not on the words, where the canvas is short; where there is no such place it says so', () => {
  const at = phone({ width: 390, foot: 300, hint: false })
  const note = around(195, 180)
  const { room } = placeForNote({ ...at, at: { note, words: wordsAt(note) } })
  const place = barBeside({ canvas: at.canvas, tools: at.tools, call: { bar: at.call.bar }, room, bar: { width: 284, height: 58 } })
  const bar = box(place.left, place.top, 284, 58)
  for (const one of [...at.tools, at.call.bar, room]) assert.ok(!over(bar, one))
  assert.equal(barBeside({ canvas: box(0, 64, 390, 130), tools: [], call: { bar: box(16, 80, 246, 54) }, room: box(60, 142, 260, 44), bar: { width: 284, height: 58 } }), null)
})

test('places are as large as they can be, none within another, and nothing that is not on the page takes room', () => {
  const canvas = box(0, 0, 400, 400)
  assert.deepEqual(clearRooms(canvas, [null, undefined, box(10, 10, 0, 0)], 0), [canvas])
  assert.deepEqual(clearRooms(canvas, [box(0, 100, 400, 100)], 0), [box(0, 0, 400, 100), box(0, 200, 400, 200)])
  assert.deepEqual(clearRooms(canvas, [canvas], 0), [])
  assert.deepEqual(clearRooms(null, []), [])
})

/** A slate whose call leaves this room on the screen, drawn at half size: 2 on the slate is 1 px. */
function inCall(room, notes = []) {
  const added = []
  const v2 = { clientToWorld: ({ x, y }) => ({ x: x * 2, y: y * 2 }), canvas: { point: (x, y) => ({ x: x * 2, y: y * 2 }) }, addNode: (options) => { added.push(options); return null } }
  const spot = (size) => ({ ...newNoteAt(room, { width: size.width / 2, height: size.height / 2 }), room })
  return { added, slate: { v2, duringCall: { spot }, nodes: { allNodes: notes.map((options) => ({ options })) } } }
}

test('"Add a note" and "+ Add" both open their note in the room the call leaves, and in the middle as before without a call', () => {
  const room = box(8, 72, 374, 317)
  const { slate, added } = inCall(room)
  globalThis.document = { getElementById: () => ({ getBoundingClientRect: () => ({ ...box(0, 64, 390, 706), width: 390, height: 706 }) }) }
  try {
    addNoteInView(slate, 'slateCanvas')
    addNoteInView({ ...slate, duringCall: undefined }, 'slateCanvas')
  } finally { delete globalThis.document }
  const [on, off] = added.map((one) => ({ x: one.x + one.width / 2, y: one.y + one.height / 2, bottom: (one.y + one.height) / 2 }))
  assert.ok(on.bottom <= room.bottom, 'clear of the call')
  assert.deepEqual([off.x, off.y], [390, 834])
  const at = spotInCall(slate, NOTE)
  assert.deepEqual([at.x + 80, at.y + 75], [on.x, on.y], 'the same place from "+ Add"')
  assert.equal(spotInCall({ ...slate, duringCall: undefined }, NOTE), null)
  assert.match(readFileSync(new URL('../web/app/imports/ui/components/node/addNote.js', import.meta.url), 'utf8'), /const at = called \?\? freeSpot/)
})

test('"+ Add" where the room is full: the next note is the nearest clear spot, never on top of the last one', () => {
  const band = box(60, 200, 262, 90)
  const { slate } = inCall(band)
  const first = { ...spotInCall(slate, NOTE), ...NOTE }
  const { slate: again } = inCall(band, [first])
  const next = { ...spotInCall(again, NOTE), ...NOTE }
  assert.ok(next.x >= first.x + 160 || next.x + 160 <= first.x || next.y >= first.y + 150 || next.y + 150 <= first.y)
})
