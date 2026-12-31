// What agents suggest for notes that stand already: a row for each change (note-suggestions.mjs). In a browser: note-rows.spec.mjs.
// Run: node --test scripts/note-suggestions.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { buttonsFor, changeSays, countSays, keepWord, noteRows, onItsNote, placeRows, removeSays, wayTo } from '../web/app/imports/api/common/note-suggestions.mjs'

const note = { text: 'Plan', x: 100, y: 100, width: 180, height: 90, backgroundColor: '#dbeafe', shape: 'rectangle' }
const says = (changes, at = note) => changeSays({ kind: 'update', changes }, at).words
const action = (n, items, label = `Agent ${n}`) => ({ actionId: `a${n}`, agentId: `g${n}`, label, colorIndex: n, items: items.map((item, i) => ({ id: `i${n}${i}`, state: 'pending', ...item })) })

test('a change is said against the note as it is now', () => {
  assert.equal(says({ x: -100 }), 'suggests moving it left')
  assert.equal(says({ x: 400, y: -200 }), 'suggests moving it up and right')
  assert.equal(says({ text: 'Plan the\nlaunch' }), 'suggests “Plan the launch”')
  assert.equal(says({ text: '' }), 'suggests no words in it')
  assert.equal(says({ width: 300 }), 'suggests making it larger')
  assert.equal(says({ height: 40 }), 'suggests making it smaller')
  assert.equal(says({ backgroundColor: '#ff0000' }), 'suggests another color')
  assert.equal(says({ shape: 'ellipse', text: 'B', x: 0 }), 'suggests “B”, moving it left and another shape')
  assert.equal(says({ fontSize: 40 }), 'suggests another look')
  assert.equal(says({ x: 0 }, { ...note, x: -300 }), 'suggests moving it right', 'the other agent’s move was kept: the way is told from there')
  assert.equal(changeSays({ kind: 'remove' }, note).words, 'suggests removing it')
})

test('a change that no longer fits says so, and why', () => {
  assert.deepEqual(changeSays({ kind: 'update', changes: { x: 0 } }, null), { words: 'No longer fits: the note is gone', whole: 'No longer fits: the note is gone', fits: 'gone' })
  assert.deepEqual(changeSays({ kind: 'remove' }, null).fits, 'gone')
  assert.deepEqual(changeSays({ kind: 'update', changes: { x: 100.4, backgroundColor: '#DBEAFE' } }, note), { words: 'The note is like that already', whole: 'The note is like that already', fits: 'done' })
  assert.equal(changeSays({ kind: 'update', changes: { something: 1 } }, note).fits, 'yes', 'what the page can’t compare is still offered')
})

test('a hardly slanted way is one direction', () => {
  assert.equal(wayTo({ x: 0, y: 0 }, { x: 300, y: 20 }), 'right')
  assert.equal(wayTo({ x: 0, y: 0 }, { x: 0, y: 0 }), '')
})

test('each waiting change to a note is a row, in the order they came; new notes, lines and decided ones are none', () => {
  const rows = noteRows([
    action(1, [{ kind: 'update', nodeId: 'n1', changes: { x: 0 } }, { kind: 'add', nodeId: 'new' }, { kind: 'link' }]),
    action(2, [{ kind: 'remove', nodeId: 'n1' }, { kind: 'update', nodeId: 'n2', changes: { text: 'B' } }]),
    action(3, [{ kind: 'update', nodeId: 'n1', changes: { x: 5 }, state: 'kept' }]),
  ], (id) => (id === 'n1' ? note : null))
  assert.deepEqual(rows.map(({ nodeId, rows: all }) => [nodeId, all.map((row) => [row.name, row.fits])]), [['n1', [['Agent 1', 'yes'], ['Agent 2', 'yes']]], ['n2', [['Agent 2', 'gone']]]])
  assert.equal(rows[0].text, 'Plan')
})

test('two agents of one name are told apart by where they come from, one agent twice is not', () => {
  const change = { kind: 'update', nodeId: 'n1', changes: { x: 0 } }, full = ({ agentId, label }) => `${label} via ${agentId}`
  assert.deepEqual(noteRows([action(1, [change], 'Claude'), action(2, [change], 'Claude')], () => note, full)[0].rows.map((row) => row.name), ['Claude via g1', 'Claude via g2'])
  assert.deepEqual(noteRows([action(1, [change, change], 'Claude')], () => note, full)[0].rows.map((row) => row.name), ['Claude', 'Claude'])
})

const cross = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
test('rows stand under their note, and cover no note and no other rows wherever there is room', () => {
  const view = { width: 1440, height: 900 }
  let seed = 7
  const random = (to) => { seed = (seed * 48271) % 2147483647; return seed % to }
  let clear = 0
  for (let round = 0; round < 400; round += 1) {
    const notes = []
    for (let i = 0; i < 12; i += 1) { const one = { x: random(1200), y: random(780), w: 100 + random(120), h: 50 + random(60) }; if (!notes.some((other) => cross(one, other))) notes.push(one) }
    const cards = notes.slice(0, 4).map((one, i) => ({ id: i, note: one, w: 300 + random(100), h: 40 + 34 * random(3) }))
    const placed = [...placeRows(cards, notes, view).values()]
    assert.equal(placed.every(Boolean), true)
    for (const [i, box] of placed.entries()) assert.equal(box.x >= 0 && box.x + box.w <= view.width && box.y >= 0 && box.y + box.h <= view.height, true, `round ${round}, rows ${i} are in sight`)
    clear += placed.every((box, i) => !notes.some((one) => cross(box, one)) && !placed.some((other, j) => j < i && cross(box, other))) ? 1 : 0
  }
  assert.ok(clear >= 380, `${clear} of 400 crowded slates have every row clear`)
  assert.equal(placeRows([{ id: 'a', note: { x: 100, y: 100, w: 180, h: 90 }, w: 300, h: 40 }], [{ x: 100, y: 100, w: 180, h: 90 }], view).get('a').side, 'under')
})

test('rows stay where they stood while that is free, and are out of sight with their note', () => {
  const view = { width: 1440, height: 900 }, at = { x: 400, y: 400, w: 180, h: 90 }, card = { id: 'a', note: at, w: 300, h: 40 }
  assert.equal(placeRows([{ ...card, was: { side: 'over' } }], [at], view).get('a').side, 'over')
  assert.equal(placeRows([{ ...card, note: { ...at, x: 2000 } }], [at], view).get('a'), null)
  assert.equal(placeRows([{ ...card, note: null }], [at], view).get('a').side, 'loose', 'a change whose note is gone is still said')
})

test('what takes a note away is called that, on the button and in the count', () => {
  const [change, removal] = [{ kind: 'update' }, { kind: 'remove', state: 'pending' }]
  assert.deepEqual(buttonsFor([change]), { yes: 'Keep', no: 'Discard' })
  assert.deepEqual(buttonsFor([removal]), { yes: 'Remove note', no: 'Discard' })
  assert.deepEqual(buttonsFor([{ kind: 'unlink' }]).yes, 'Remove line')
  assert.deepEqual([buttonsFor([removal, { kind: 'unlink' }]).yes, buttonsFor([{ kind: 'unlink' }, { kind: 'unlink' }]).yes, buttonsFor([]).yes], ['Remove all', 'Remove 2 lines', 'Keep'])
  assert.deepEqual(buttonsFor([change, removal]), { yes: 'Keep all', no: 'Discard all' })
  assert.deepEqual(buttonsFor([removal, removal]), { yes: 'Remove 2 notes', no: 'Discard all' })
  // the conversation and 3D never said "all"
  assert.deepEqual([[change, change], [change, removal], [removal], [removal, removal]].map(keepWord), ['Keep', 'Keep', 'Remove note', 'Remove 2 notes'])
  assert.deepEqual([[removal], [removal, removal], [{ kind: 'unlink' }], [removal, { kind: 'unlink' }], [change, removal], []].map((items) => removeSays(items, 'Planner')),
    ['Remove the note, as Planner suggests', 'Remove 2 notes, as Planner suggests', 'Remove the line, as Planner suggests', 'Remove all of it, as Planner suggests', undefined, undefined])
  assert.equal(countSays([change, removal, change]), '3 changes, removes 1 note')
  assert.equal(countSays([change, removal, removal]), '3 changes, removes 2 notes')
  assert.equal(countSays([change, change]), '2 changes')
  assert.equal(countSays([removal]), 'removing a note')
})

test('cut words are there whole beside the short ones', () => {
  const text = 'word '.repeat(40).trim(), { words, whole } = changeSays({ kind: 'update', changes: { text } }, note)
  assert.equal(whole, `suggests “${text}”`)
  assert.ok(words.length < 80 && words.endsWith('…”'))
})

test('on its note: the only change with nobody pointing, else the one pointed at', () => {
  const change = (x) => ({ kind: 'update', nodeId: 'n1', changes: { x } })
  const [one] = noteRows([action(1, [change(0)])], () => note), [two] = noteRows([action(1, [change(0)]), action(2, [change(5)])], () => note)
  assert.equal(onItsNote(one, null).itemId, 'i10')
  assert.equal(onItsNote(one, null, () => true), null, 'the note is in this person’s hand')
  assert.equal(onItsNote(one, 'i10', () => true).itemId, 'i10')
  for (const pointed of [null, 'i10']) assert.equal(onItsNote(one, pointed, () => true, (id) => id === 'n1'), null, 'this person writes in it')
  assert.equal(onItsNote(two, null), null)
  assert.equal(onItsNote(two, 'i20').itemId, 'i20')
  const words = (was) => noteRows([action(1, [{ kind: 'update', nodeId: 'n1', changes: { text: 'New' }, previous: { text: was } }])], () => note)[0]
  assert.equal(onItsNote(words('Plan'), null).itemId, 'i10')
  assert.equal(onItsNote(words('Before'), null), null, 'somebody wrote in the note since: their words are not covered')
})
