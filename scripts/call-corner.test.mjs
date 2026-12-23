// The call in the canvas's corner, as plain data (api/common/call-corner.mjs): how large the circles are for 2, 5, 9 and
// 20 people, on a desktop and a phone, who is behind the "+12", and the one line about this person's own microphone.
import assert from 'node:assert/strict'
import test from 'node:test'
import { barHeight, callSaid, CONTROL, CORNER_FOOT, cornerHint, cornerLayout, maySend, personLabel, ringsOf, seatedPeople, shownPeople } from '../web/app/imports/api/common/call-corner.mjs'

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

test('where little canvas is left (a phone with the chat open) the circles are the smallest, without names; where hardly any is, the buttons stay alone', () => {
  const at = (height, line = false) => cornerLayout({ count: 3, video: true, phone: true, room: 312, height, line })
  assert.deepEqual([at(600).size, at(600).names], [76, 'first'])
  // 390 x 844 with Ask Slatebox open: 224px of canvas above the corner's foot
  assert.deepEqual([at(224).size, at(224).names, at(224).shown], [48, 'none', 3])
  assert.equal(at(224, true).size, 48, 'with the line over them, too')
  assert.equal(at(150, true).size, 0)
  assert.equal(at(100).size, 0)
  // the line over the buttons, or, where the page's header would cover it, only for a screen reader
  assert.deepEqual([at(600, true).line, at(150, true).line, at(100, true).line, at(600).line], [true, true, false, false])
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
