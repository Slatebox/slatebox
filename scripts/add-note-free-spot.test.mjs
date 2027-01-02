// A note added from the dock goes in the middle of the view, or beside a note already there (freeSpot.mjs), and
// lands where it was sent to collaborators. Pressing Add twice drew both notes on one spot: in the 2026-12-16
// TEST collab walk the visitor "could not move" the first note 10/10, because the drag took the note on top of it.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { freeSpot, noteBoxes, spotInSight } from '../web/app/imports/ui/components/node/freeSpot.mjs'

const view = { x: 0, y: 0, width: 1440, height: 900 }
const center = { x: 720, y: 450 }
const size = { width: 160, height: 68 }
const overlaps = (a, b) => !(a.x >= b.x + b.width || a.x + a.width <= b.x || a.y >= b.y + b.height || a.y + a.height <= b.y)

test('an empty middle: the new note is centred in the view', () => {
  assert.deepEqual(freeSpot({ center, ...size, notes: [], view }), { x: 640, y: 416 })
  // a note elsewhere does not move it
  assert.deepEqual(freeSpot({ center, ...size, notes: [{ x: 0, y: 0, width: 100, height: 100 }], view }), { x: 640, y: 416 })
})

test('a note in the middle: the next one goes beside it, never over it', () => {
  const first = { x: 640, y: 416, ...size }
  const second = freeSpot({ center, ...size, notes: [first], view })
  assert.deepEqual(second, { x: 640 + 160 + 20, y: 416 })
  const notes = [first, { ...second, ...size }]
  const third = freeSpot({ center, ...size, notes, view })
  assert.deepEqual(third, { x: 640, y: 416 + 68 + 20 })
  // Add pressed ten times: ten notes, none over another, all in view
  const all = [first]
  for (let i = 0; i < 9; i++) all.push({ ...freeSpot({ center, ...size, notes: all, view }), ...size })
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) assert.equal(overlaps(all[i], all[j]), false, `notes ${i} and ${j} overlap`)
    assert.ok(all[i].x >= 0 && all[i].y >= 0 && all[i].x + 160 <= 1440 && all[i].y + 68 <= 900)
  }
})

test('a note partly over the middle counts too', () => {
  const at = freeSpot({ center, ...size, notes: [{ x: 700, y: 440, width: 40, height: 40 }], view })
  assert.equal(overlaps({ ...at, ...size }, { x: 700, y: 440, width: 40, height: 40 }), false)
})

test('a frame the middle sits in is not in the way', () => {
  assert.deepEqual(freeSpot({ center, ...size, notes: [{ x: 300, y: 200, width: 800, height: 500 }], view }), { x: 640, y: 416 })
})

// (Until 2026-12-27 a view with no clear spot kept the middle: 8 of 18 shapes added on a phone lay on one pile, and a
// person saw the last one only.)
const seen = (at, box, view, by = spotInSight({ ...at, ...box }, view)) =>
  at.x >= view.x + by.x && at.y >= view.y + by.y && at.x + box.width <= view.x + by.x + view.width && at.y + box.height <= view.y + by.y + view.height

test('a full view: the nearest clear spot outside it, and the view moves only as far as it takes', () => {
  const small = { x: 600, y: 400, width: 240, height: 100 }
  const tight = { x: 580, y: 390, width: 280, height: 120 }
  const at = freeSpot({ center, ...size, notes: [small], view: tight })
  assert.deepEqual(at, { x: 640, y: 400 + 100 + 20 }) // (as near above: below comes first, as in the view)
  assert.deepEqual(spotInSight({ ...at, ...size }, tight), { x: 0, y: 520 + 68 + 24 - (390 + 120) })
  assert.deepEqual(spotInSight({ x: 640, y: 312, ...size }, tight), { x: 0, y: 312 - 24 - 390 })
  // in view already, also right at the edge: it stays as the person has it
  assert.deepEqual(spotInSight({ x: 580, y: 390, ...size }, tight), { x: 0, y: 0 })
  assert.deepEqual(spotInSight({ x: 700, y: 442, ...size }, tight), { x: 0, y: 0 })
  // wider than the view: its middle
  assert.deepEqual(spotInSight({ x: 0, y: 390, width: 1000, height: 50 }, tight), { x: 500 - 720, y: 0 })
})

test('thirty notes added one after another on a phone: none over another, each seen, the view moved little', () => {
  for (const zoom of [1, 0.5]) {
    const phone = { x: 9805, y: 9700, width: 390 / zoom, height: 560 / zoom }
    const all = []
    for (const box of Array.from({ length: 30 }, (_, i) => [{ width: 160, height: 150 }, { width: 210, height: 100 }, { width: 120, height: 200 }][i % 3])) {
      const at = freeSpot({ center: { x: phone.x + phone.width / 2, y: phone.y + phone.height / 2 }, ...box, notes: all, view: phone })
      for (const other of all) assert.equal(overlaps({ ...at, ...box }, other), false, `note ${all.length} lies on another`)
      const by = spotInSight({ ...at, ...box }, phone)
      assert.ok(seen(at, box, phone, by), `note ${all.length} is not in view`)
      assert.ok(Math.abs(by.x) <= phone.width && Math.abs(by.y) <= phone.height, `note ${all.length} is more than a screen away: ${JSON.stringify(by)}`)
      phone.x += by.x
      phone.y += by.y
      all.push({ ...at, ...box })
    }
  }
})

test('a gap in the view that no whole step reaches is used before the view moves', () => {
  const phone = { x: 0, y: 0, width: 390, height: 560 }
  const box = { width: 160, height: 150 }
  // the free strip: the lowest 170 of the view
  const at = freeSpot({ center: { x: 195, y: 280 }, ...box, notes: [0, 130, 260].map((y) => ({ x: 0, y, width: 390, height: 130 })), view: phone })
  assert.ok(at.y >= 390 && at.y + 150 <= 560 && at.x >= 0 && at.x + 160 <= 390, JSON.stringify(at))
  assert.deepEqual(spotInSight({ ...at, ...box }, phone), { x: 0, y: 0 })
})

test('a large slate: beside all of its notes, found at once', () => {
  const notes = Array.from({ length: 2000 }, (_, i) => ({ x: (i % 50) * 170, y: Math.floor(i / 50) * 160, width: 170, height: 160 }))
  const from = performance.now()
  const at = freeSpot({ center: { x: 4000, y: 3000 }, width: 160, height: 150, notes, view: { x: 3805, y: 2700, width: 390, height: 600 } })
  assert.ok(performance.now() - from < 1000)
  for (const other of notes) assert.equal(overlaps({ ...at, width: 160, height: 150 }, other), false)
})

test('the view follows a note added with the + menu and a comment bubble, never during a call or by a second rule', () => {
  const src = readFileSync(new URL('../web/app/imports/ui/components/node/addNote.js', import.meta.url), 'utf8')
  assert.match(src, /if \(placed && !called\) showSpot\(slate, \{ x: nodeOpts\.xPos, y: nodeOpts\.yPos, width: nodeOpts\.width, height: nodeOpts\.height \}\)/)
  assert.match(src, /showSpot\(slate, \{ \.\.\.at, \.\.\.BUBBLE_SIZE \}\)/)
})

test('a comment bubble, small as it is, never lands on a note\'s words', () => {
  const bubble = { width: 42, height: 39 }
  const over = (a, b) => a.x < b.x + b.width && a.x + bubble.width > b.x && a.y < b.y + b.height && a.y + bubble.height > b.y
  const mid = (width, height, more = {}) => ({ x: center.x - width / 2, y: center.y - height / 2, width, height, ...more })
  // a sticky note, a default note, and a large note with words: beside each, in view
  for (const note of [mid(96, 96), mid(160, 68), mid(240, 130), mid(420, 300, { written: true })]) {
    const at = freeSpot({ center, ...bubble, notes: [note], view })
    assert.equal(over(at, note), false, `${note.width} by ${note.height}: ${JSON.stringify(at)}`)
    assert.ok(at.x >= view.x && at.y >= view.y && at.x + 42 <= view.x + view.width && at.y + 39 <= view.y + view.height)
  }
  // a frame with nothing written in its middle still holds it
  assert.deepEqual(freeSpot({ center, ...bubble, notes: [mid(800, 500)], view }), { x: center.x - 21, y: center.y - 19.5 })
  // which notes have words there: a frame's title stands at its top
  const boxes = noteBoxes({ nodes: { allNodes: [
    { options: { xPos: 0, yPos: 0, width: 9, height: 9, text: 'Read me' } },
    { options: { xPos: 0, yPos: 0, width: 9, height: 9, text: 'Group', textYAlign: 'top' } },
    { options: { xPos: 0, yPos: 0, width: 9, height: 9, text: ' ' } },
  ] } })
  assert.deepEqual(boxes.map((b) => b.written), [true, undefined, undefined])
})

test('noteBoxes reads the live place of each note', () => {
  const slate = { nodes: { allNodes: [
    { v2: { options: { x: 10, y: 20, width: 30, height: 40 } }, options: { xPos: 0, yPos: 0 } },
    { options: { xPos: 5, yPos: 6, width: 7, height: 8 } },
  ] } }
  assert.deepEqual(noteBoxes(slate), [{ x: 10, y: 20, width: 30, height: 40 }, { x: 5, y: 6, width: 7, height: 8 }])
  assert.deepEqual(noteBoxes(null), [])
})

test('addNote places the note by freeSpot and keeps it where collaborators were told it is', () => {
  const src = readFileSync(new URL('../web/app/imports/ui/components/node/addNote.js', import.meta.url), 'utf8')
  assert.match(src, /freeSpot\(\{ center, width: nodeOpts\.width, height: nodeOpts\.height, notes: takenBoxes\(slate\), view: visibleView\(slate\) \}\)/)
  // the local note is not re-centred over the one already there after the collab package went out
  assert.match(src, /if \(placed\) node\.position\(\{ x: nodeOpts\.xPos, y: nodeOpts\.yPos \}\)/)
  assert.doesNotMatch(src.slice(src.indexOf('slate?.collab.send(pkg)')), /^\s*node\.position\('center'\)\s*$/m)
})

// r26-1216 TEST collab walk: the owner's second note sat beside the first on the owner's screen and over it on the
// visitor's (and the visitor's likewise), 10/10. The base note's live options carry the canvas x/y, which win over
// xPos in the engine's v1NodeToV2, so the note was made, and sent, on the last note's place; only position() moved it
// locally. The copied base drops both spellings of the place, so the options sent are the spot freeSpot chose.
test('the new note copies the last note\'s look, never its place (x/y win over xPos in the engine)', () => {
  const src = readFileSync(new URL('../web/app/imports/ui/components/node/addNote.js', import.meta.url), 'utf8')
  const list = src.slice(src.indexOf('const bcopy = cloneDeep(baseOpts)'), src.indexOf('Object.assign(iOpts, bcopy)'))
  const dropped = [...list.matchAll(/^\s*'([A-Za-z]+)',\s*$/gm)].map((m) => m[1])
  for (const key of ['x', 'y', 'xPos', 'yPos']) assert.ok(dropped.includes(key), `the copied base drops ${key}`)
  // the engine's rule the drop answers: a v1 option set with both keeps x, so a copied x would beat the chosen xPos
  const v1NodeToV2 = (v1) => { const v2 = { ...v1 }; if (v1.xPos !== undefined && v2.x === undefined) { v2.x = v1.xPos; delete v2.xPos } return v2 }
  assert.equal(v1NodeToV2({ x: 640, xPos: 820 }).x, 640)
  assert.equal(v1NodeToV2({ xPos: 820 }).x, 820)
})
