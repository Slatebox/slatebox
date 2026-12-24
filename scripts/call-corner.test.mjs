// The call in the canvas's corner, as plain data (api/common/call-corner.mjs): how large the circles are for 2, 5, 9 and
// 20 people, on a desktop and a phone, who is behind the "+12", and the one line about this person's own microphone.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { barHeight, CALL_LAYER, callSaid, CONTROL, CORNER_FOOT, cornerHint, cornerLayout, maySend, personLabel, ringsOf, seatedPeople, shownPeople, SLIM, slimLayout, smallCanvas } from '../web/app/imports/api/common/call-corner.mjs'

// how wide the row is: every circle, the gaps, the "+N" and the outer rings
const width = ({ size, shown, more }) => { const { own, gap } = ringsOf(size); const places = shown + (more ? 1 : 0); return places * size + (places - 1) * gap + 2 * own }
const crowd = (count) => Array.from({ length: count }, (_, i) => ({ key: i ? `p${i}` : 'you', you: i === 0, name: `P${i}` }))

test('circles are larger than the small rectangles were: 112 to 120 px with cameras on a desktop, smaller for voice', () => {
  for (const count of [1, 2, 3]) {
    const video = cornerLayout({ count, video: true, room: 1100 })
    assert.ok(video.size >= 112 && video.size <= 120, `${count}: ${video.size}`)
    assert.equal(video.shown, count)
    assert.ok(cornerLayout({ count, video: false, room: 1100 }).size < video.size)
  }
})

test('2, 5, 9 and 20 people: everybody up to nine, then eight and "+12"; circles get smaller, never past the room', () => {
  const rows = [2, 5, 9, 20].map((count) => cornerLayout({ count, video: true, room: 1100 }))
  assert.deepEqual(rows.map((row) => [row.shown, row.more]), [[2, 0], [5, 0], [9, 0], [8, 12]])
  for (let i = 1; i < rows.length; i += 1) assert.ok(rows[i].size < rows[i - 1].size)
  // any width (Ask Slatebox open beside the canvas, a narrow window, a phone), any number, voice or video
  for (const phone of [false, true]) for (const video of [false, true]) for (const room of [260, 312, 380, 560, 800, 1100]) for (let count = 1; count <= 20; count += 1) {
    const row = cornerLayout({ count, video, phone, room })
    assert.ok(width(row) <= room, `${count} people in ${room}px: ${JSON.stringify(row)} takes ${width(row)}px`)
    assert.equal(row.shown + row.more, count)
    assert.ok(row.shown >= 1)
    assert.ok(row.size >= 48, 'still a face')
  }
  // a phone 390px wide, beside its zoom column
  assert.deepEqual([2, 5, 9, 20].map((count) => { const { shown, more } = cornerLayout({ count, video: true, phone: true, room: 312 }); return [shown, more] }), [[2, 0], [5, 0], [4, 5], [4, 16]])
})

test('a canvas is small from 480 px down, and large again from 520 up: in between it stays what it was', () => {
  // measured with the app on 2026-12-24: 320 x 568; 430 x 932, 768 x 1024 and 844 x 390 with Ask Slatebox open; 844 x 390
  for (const height of [440, 342, 412, 128, 270]) assert.equal(smallCanvas(height), true, `${height}`)
  // 360 x 740, 390 x 844, a laptop's 1280 x 720 with the chat open or closed, a low 1280 x 600 window
  for (const height of [620, 724, 656, 536]) assert.equal(smallCanvas(height, true), false, `${height}`)
  assert.deepEqual([smallCanvas(500), smallCanvas(500, true)], [false, true], 'a few px more or less never flip it')
  for (const unknown of [null, undefined, NaN, 0]) assert.equal(smallCanvas(unknown), false, 'not measured: as on a large one')
})

test('the slim call: every button, and the people small in one row, in the room there is', () => {
  const wide = ({ button, people, shown, more, size }) => { const places = shown + (more ? 1 : 0); const { own, gap } = ringsOf(28)
    const row = places ? places * size + (places - 1) * gap + 2 * own : 0; const bar = 5 * button + 4 * SLIM.between + 2 * SLIM.around
    return people === 'over' ? Math.max(row, bar) : bar + (row ? 12 + row : 0) }
  // between Undo and zoom at 320, 360, 390 and 430 px, Ask Slatebox open: they never reach either
  for (const room of [196, 236, 266, 306]) for (let count = 1; count <= 20; count += 1) {
    const row = slimLayout({ count, column: true, room, height: 243 })
    assert.equal(row.people, 'over')
    assert.ok(wide(row) <= room, `${count} in ${room}: ${JSON.stringify(row)}`)
    assert.equal(row.shown + row.more, count)
    assert.equal(row.button, room < 216 ? 36 : 40)
  }
  assert.deepEqual([2, 5].map((count) => { const { shown, more } = slimLayout({ count, column: true, room: 266, height: 243 }); return [shown, more] }), [[2, 0], [5, 0]])
  assert.equal(slimLayout({ count: 5, column: true, room: 196, height: 125 }).people, 'none', 'a phone this low keeps its buttons')
  // sideways, 844 x 390 with the chat open: a note's 160 px stay free between the call and the zoom control at 541
  for (let count = 1; count <= 20; count += 1) { const row = slimLayout({ count, room: 505, height: 128 }); assert.equal(row.people, 'beside'); assert.ok(16 + wide(row) + 8 + 160 + 8 <= 541, `${count}`) }
  assert.deepEqual([slimLayout({ count: 5, room: 720, height: 412 }).shown, slimLayout({ count: 5, room: 505, height: 128 }).more], [5, 3])
  // nobody writing, the line, a microphone: none of it is asked
  assert.equal(slimLayout.length <= 1, true)
})

test('the call lies under everything a person opens on the canvas: one layer, below the note bar, the + menu and every sheet', () => {
  const read = (path) => readFileSync(new URL(`../web/app/imports/ui/${path}`, import.meta.url), 'utf8')
  const layers = [...read('components/stylebar/bar.css').matchAll(/^\.(sb-style-layer|sb-line-tool-status|sb-sheet) \{[^}]*?z-index: (\d+)/gms)]
  assert.deepEqual(layers.map(([, name]) => name).sort(), ['sb-line-tool-status', 'sb-sheet', 'sb-style-layer'])
  for (const [, name, layer] of layers) assert.ok(CALL_LAYER < Number(layer), name)
  assert.ok(CALL_LAYER > 0, 'and over the slate, which has none')
  assert.ok(CALL_LAYER < Number(read('components/ink/ink.css').match(/^\.sb-ink \{[^}]*?z-index: (\d+)/ms)[1]), 'the Pen')
  for (const file of ['components/workshop/WorkshopChrome.jsx', 'components/workshop/GridPrintButton.jsx', 'components/SlateTrail.jsx', 'components/UndoRedoControls.jsx', 'components/presence/CornerPresence.jsx', 'components/CanvasCornerDock.jsx']) {
    const floating = [...read(file).matchAll(/position: '(?:absolute|fixed)',[^}]*?zIndex: (\d+)/gs)].map(([, layer]) => Number(layer))
    assert.ok(floating.length, file)
    for (const layer of floating) assert.ok(CALL_LAYER < layer, `${file}: ${layer}`)
  }
  // the + menu is MUI's SpeedDial, in MUI's own layer for one (1050)
  assert.doesNotMatch(read('components/node/QuickNodeActions.jsx').match(/className="sb-add-dock"[\s\S]*?'& \.MuiSpeedDial-fab'/)[0], /zIndex/)
  const huddle = read('components/huddle/CollaborationHuddle.jsx')
  assert.deepEqual([...huddle.matchAll(/zIndex: ([^,]+)/g)].map(([, one]) => one), ['CALL_LAYER'], 'named, and nowhere else')
})

test('a camera the browser blocks has a line of its own, before the microphone\'s; a broken server is never quoted', () => {
  const both = { joined: true, micOff: true, micBlocked: true, camBlocked: true }
  assert.equal(cornerHint({ ...both, micBlocked: false }).kind, 'camera')
  assert.match(cornerHint({ ...both, micBlocked: false }).text, /blocking the camera\. Allow it/)
  assert.match(cornerHint(both).text, /the camera and the microphone/)
  assert.equal(cornerHint({ ...both, closed: ['camera'] }).kind, 'blocked')
  assert.equal(cornerHint({ joined: true, canTalk: false, camBlocked: true }).kind, 'listener')
  assert.equal(callSaid({ error: 500, reason: 'Internal server error' }, 'Try again.'), 'Try again.')
  assert.equal(callSaid({ error: 'huddle-ended', reason: 'This call has ended.' }, 'Try again.'), 'This call has ended.')
  assert.equal(callSaid(new Error('x'), 'Try again.'), 'Try again.')
})

test('one who speaks has room for both rings beside one who does not', () => {
  for (const size of [48, 52, 60, 76, 96, 116]) { const { own, speaking, gap } = ringsOf(size); assert.ok(own + speaking < gap, `${size}`) }
})

test('nobody moves when someone speaks; a speaker behind the "+12" takes the last place, and keeps it', () => {
  const people = crowd(20)
  const quiet = shownPeople({ people, shown: 8 })
  assert.deepEqual(quiet.shown.map((p) => p.key), ['you', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7'])
  assert.equal(quiet.hidden.length, 12)
  assert.deepEqual(shownPeople({ people, shown: 8, speaking: 'p3' }).shown, quiet.shown, 'already in sight: the row stays')
  const late = shownPeople({ people, shown: 8, speaking: 'p15' })
  assert.deepEqual(late.shown.map((p) => p.key), ['you', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p15'])
  assert.equal(late.hidden.length, 12)
  const after = shownPeople({ people, shown: 8, speaking: 'p2', kept: late.kept })
  assert.equal(after.shown.at(-1).key, 'p15', 'they stay when somebody in sight speaks next')
  assert.equal(shownPeople({ people, shown: 8, speaking: 'p18', kept: late.kept }).shown.at(-1).key, 'p18')
  assert.equal(shownPeople({ people, shown: 8, speaking: 'p7', kept: late.kept }).shown.at(-1).key, 'p7', 'whoever lost the place speaks: always visible')
  // whoever speaks is in sight, whatever the row
  for (const shown of [2, 4, 8]) for (const { key } of people) assert.ok(shownPeople({ people, shown, speaking: key }).shown.some((p) => p.key === key), `${key} of ${shown}`)
  assert.equal(shownPeople({ people: [...people].reverse(), shown: 4 }).shown[0].key, 'you', 'you first')
})

test('while the call moves to another room, everybody keeps their place, and is themselves again once back', () => {
  const order = []
  const before = [{ key: 'you', id: 'a1' }, { key: 'ana', id: 'b1' }, { key: 'ben', id: 'c1' }]
  assert.deepEqual(seatedPeople({ order, now: before }).map((p) => p.key), ['you', 'ana', 'ben'])
  const between = seatedPeople({ order, now: [{ key: 'you', id: '' }], still: before })
  assert.deepEqual(between.map((p) => [p.key, Boolean(p.away)]), [['you', false], ['ana', true], ['ben', true]])
  // Ben is back first: he does not take Ana's place
  const back = seatedPeople({ order, now: [{ key: 'you', id: 'a2' }, { key: 'ben', id: 'c2' }], still: before })
  assert.deepEqual(back.map((p) => [p.key, Boolean(p.away)]), [['you', false], ['ana', true], ['ben', false]])
  assert.deepEqual(seatedPeople({ order, now: [{ key: 'you', id: 'a2' }, { key: 'ben', id: 'c2' }] }).map((p) => p.key), ['you', 'ben'], 'gone for good: her place goes')
})

test('who joined muted is told, with one press; not again once their microphone has been on, or the line is closed', () => {
  assert.equal(cornerHint({ joined: false }).kind, 'joining')
  const told = cornerHint({ joined: true, micOff: true })
  assert.equal(told.text, 'Others can’t hear you yet.')
  assert.equal(told.action, 'Turn on microphone')
  assert.equal(cornerHint({ joined: true, micOff: false }), null)
  assert.equal(cornerHint({ joined: true, micOff: true, micWasOn: true }), null, 'muted on purpose')
  assert.equal(cornerHint({ joined: true, micOff: true, closed: ['unheard'] }), null)
  assert.equal(cornerHint({ joined: true, micOff: true, micBlocked: true, micWasOn: true }).kind, 'blocked')
  const listener = cornerHint({ joined: true, canTalk: false, micOff: true })
  assert.equal(listener.kind, 'listener')
  assert.equal(listener.action, undefined, 'no button that could not work')
})

test('what the call lets a person send, in each form Daily gives it', () => {
  assert.equal(maySend(undefined), true)
  assert.equal(maySend({ canSend: true }), true)
  assert.equal(maySend({ canSend: false }), false)
  assert.equal(maySend({ canSend: new Set(['audio']) }), true)
  assert.equal(maySend({ canSend: new Set(['audio']) }, 'video'), false)
  assert.equal(maySend({ canSend: ['video'] }), false)
})

test('the buttons: 40 px, 44 on a phone, with even room around them; the words a screen reader hears', () => {
  assert.ok(CONTROL.wide >= 40)
  assert.ok(CONTROL.phone >= 44)
  assert.equal(barHeight(false) - CONTROL.wide, barHeight(true) - CONTROL.phone)
  assert.equal(personLabel({ name: 'Ana Ruiz', micOff: true }), 'Ana Ruiz, microphone off')
  assert.equal(personLabel({ name: 'Ana Ruiz', speaking: true, video: true }), 'Ana Ruiz, speaking, camera on')
  assert.equal(personLabel({ name: 'x', you: true }), 'You, microphone on')
  assert.match(CORNER_FOOT, /--sb-canvas-bottom.*--sb-board-footer.*67px.*--sb-undo-redo-rise/)
})
