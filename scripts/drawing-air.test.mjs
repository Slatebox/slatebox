// A new person's first drawing (seen on TEST 2026-12-29: a support team's move to another help desk): rows 20 apart, lines that left a
// wide row at its far corner and came back, words on the very edge. server/exec/drawing-air.mjs puts it right before it is shown.
import assert from 'node:assert/strict'
import test from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { slateLineLayout } from 'slateboxjs/lines'
import { airOperations, lookOperations, withLook } from '../web/app/server/exec/drawing-air.mjs'

const add = (id, x, y, width, height, more = {}) => ({ kind: 'add_nodes', count: 1, shape: more.shape ?? 'rectangle', ids: [id], text: more.text ?? id, x, y, width, height, style: more.style ?? {} })
const join = (from, to, style) => ({ kind: 'connect_nodes', from: { ids: [from] }, to: { ids: [to] }, ...(style && { style }) })
const apply = (operations, slate = { options: {}, nodes: [] }) => applyPlanToJSON(structuredClone(slate), { message: 'm', operations }, { requireMatches: false }).slate
const at = (slate, id) => { const { options: o } = slate.nodes.find((n) => n.options.id === id); return { ...o, x: o.x ?? o.xPos, y: o.y ?? o.yPos } }
const start = (slate, from, to) => {
  const line = slateLineLayout(slate).lines.find((l) => (l.from ?? l.parentId) === from && (l.to ?? l.childId) === to)
  assert.ok(line, `${from} to ${to}`)
  return /M\s*(-?[\d.]+)[ ,](-?[\d.]+)/.exec(typeof line.d === 'string' ? line.d : JSON.stringify(line)).slice(1).map(Number)
}
const KIDS = ['setup', 'data', 'training', 'cover']
const PLAN = [
  add('work', 0, 0, 970, 40, { shape: 'roundedrectangle' }), ...KIDS.map((id, i) => add(id, i * 248, 60, 226, 88, { style: { textXAlign: 'left', textYAlign: 'top' } })),
  add('stages', 0, 168, 970, 40, { shape: 'roundedrectangle' }), ...KIDS.map((id) => join('work', id)), ...KIDS.map((id) => join(id, 'stages')),
]
const put = (operations, before = { options: {}, nodes: [] }) => {
  const drawn = apply(operations, before), { room, words } = airOperations(drawn.nodes, new Set(before.nodes.map((n) => n.options.id))), air = [...room, ...words]
  return { drawn, air, slate: apply([...operations, ...air], before) }
}

test('rows that a line joins stand 56 apart, in their order and at their places from side to side', () => {
  const { slate } = put(PLAN)
  for (const id of KIDS) assert.ok(at(slate, id).y - 40 >= 56, id)
  assert.ok(at(slate, 'stages').y - (at(slate, 'setup').y + at(slate, 'setup').height) >= 56)
  assert.deepEqual(KIDS.map((id) => at(slate, id).x), [0, 248, 496, 744])
  assert.equal(new Set(KIDS.map((id) => at(slate, id).y)).size, 1)
})

test('a line of a wide row leaves from its foot, not from its far corner', () => {
  const { slate } = put(PLAN)
  for (const id of KIDS) {
    const [x, y] = start(slate, 'work', id)
    assert.ok(Math.abs(x - 485) < 2 && Math.abs(y - 40) < 2, `${id} starts at ${x}, ${y}`)
    const [out, foot] = start(slate, id, 'stages')
    assert.ok(Math.abs(out - at(slate, id).x - 113) < 2 && Math.abs(foot - at(slate, id).y - at(slate, id).height) < 2, `${id} leaves at ${out}, ${foot}`)
  }
})

test('neighbors that a line joins stand 40 apart, and the bar over them stays as wide as they are', () => {
  const steps = ['prepare', 'train', 'switch', 'after'], row = (y, name) => steps.map((id, i) => add(name + id, i * 248, y, 238, 170))
  const { slate } = put([add('bar', 0, 0, 982, 40), ...row(100, ''), ...row(330, 'who-'), ...[0, 1, 2].map((i) => join(steps[i], steps[i + 1]))])
  for (const i of [0, 1, 2]) { const [l, r] = [at(slate, steps[i]), at(slate, steps[i + 1])]; assert.equal(r.x - l.x - l.width, 40); assert.equal(l.width, 238) }
  assert.deepEqual([at(slate, 'bar').x, at(slate, 'bar').width], [0, 982 + 90])
  for (const id of steps) assert.equal(at(slate, `who-${id}`).x, at(slate, id).x, 'the row under it keeps its columns')
})

test('a drawing is not opened where that would tear a shape, make it a third wider, or push it onto what stands there', () => {
  const pair = (more = []) => [add('a', 0, 0, 200, 80), add('b', 210, 0, 200, 80), join('a', 'b'), ...more]
  assert.equal(at(put(pair()).slate, 'b').x, 240)
  assert.equal(at(put(pair([add('round', 120, 200, 180, 180, { shape: 'ellipse' })])).slate, 'b').x, 210)
  assert.equal(at(put(pair(), apply([add('old', 420, 0, 200, 80)])).slate, 'b').x, 210)
  const tight = [0, 1, 2, 3, 4].map((i) => add(`n${i}`, i * 62, 0, 60, 60))
  assert.equal(at(put([...tight, ...[0, 1, 2, 3].map((i) => join(`n${i}`, `n${i + 1}`))]).slate, 'n4').x, 248)
})

const path = (slate, from, to) => {
  const line = slateLineLayout(slate).lines.find((l) => (l.from ?? l.parentId) === from && (l.to ?? l.childId) === to)
  return [...String(line.d).matchAll(/(-?[\d.]+)[ ,](-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])])
}
const long = (points) => points.slice(1).reduce((sum, [x, y], i) => sum + Math.hypot(x - points[i][0], y - points[i][1]), 0)

test('the lines of a list under its heading go beside it, not behind the notes above', () => {
  const list = ['art', 'ux', 'brand'], { slate } = put([add('other', -205, 0, 190, 52), add('dept', 0, 0, 190, 52), ...list.map((id, i) => add(id, 0, 72 + i * 46, 190, 36)), ...list.map((id) => join('dept', id))])
  for (const id of ['ux', 'brand']) {
    const points = path(slate, 'dept', id), art = at(slate, 'art')
    assert.ok(points.every(([x, y]) => y <= art.y || y >= art.y + art.height || x <= art.x || x >= art.x + art.width), `${id}: ${JSON.stringify(points)}`)
  }
})

// (the places of a real one: "Make a mind map of our team offsite in Lisbon", TEST 2026-12-29, on a phone)
test('a mind map with lists on both sides keeps every list as even as it was drawn', () => {
  const notes = [[320, 430, 260, 110], [20, 40, 260, 64], [20, 340, 260, 64], [20, 640, 260, 64], [620, 130, 260, 64], [620, 500, 260, 66], [20, 116, 260, 56], [20, 182, 260, 56], [20, 248, 260, 56], [20, 416, 260, 56], [20, 482, 260, 56], [20, 548, 260, 56], [20, 716, 260, 56], [20, 782, 260, 56], [20, 848, 260, 56], [620, 206, 260, 56], [620, 272, 260, 56], [620, 338, 260, 56], [620, 576, 260, 56], [620, 642, 260, 56], [620, 708, 260, 56]]
  const lines = [[0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [1, 6], [1, 7], [1, 8], [2, 9], [2, 10], [2, 11], [3, 12], [3, 13], [3, 14], [4, 15], [4, 16], [4, 17], [5, 18], [5, 19], [5, 20]]
  const { slate } = put([...notes.map((n, i) => add(`n${i}`, ...n)), ...lines.map(([a, b]) => join(`n${a}`, `n${b}`))])
  const heads = [...new Set(lines.map(([a]) => a))].filter((a) => lines.filter((line) => line[0] === a).length === 3)
  assert.equal(heads.length, 5)
  for (const head of heads) {
    const list = lines.filter(([a]) => a === head).map(([, b]) => b)
    for (const [i, b] of list.slice(1).entries()) assert.equal(at(slate, `n${b}`).y - at(slate, `n${list[i]}`).y, notes[b][1] - notes[list[i]][1], `n${head}`)
  }
})

test('an org chart with a second row of people: no line goes round the whole drawing', () => {
  const heads = [0, 1, 2].map((h) => add(`head${h}`, h * 520 + 110, 0, 280, 72)), people = [0, 1, 2].flatMap((h) => [0, 1, 2, 3, 4, 5].map((i) => add(`p${h}${i}`, h * 510 + (i % 3) * 170, 170 + Math.floor(i / 3) * 140, 160, 54)))
  const { slate, drawn } = put([...heads, ...people, ...[0, 1, 2].map((h) => ({ kind: 'connect_nodes', from: { ids: [`head${h}`] }, to: { ids: [0, 1, 2, 3, 4, 5].map((i) => `p${h}${i}`) } })),
    { kind: 'update_connections', from: { ids: ['head0', 'head1', 'head2'] }, to: { ids: people.map((op) => op.ids[0]) }, changes: { lineType: 'orthogonal' } }])
  const longest = (one) => Math.max(...[0, 1, 2].flatMap((h) => [0, 1, 2, 3, 4, 5].map((i) => long(path(one, `head${h}`, `p${h}${i}`)))))
  assert.ok(longest(drawn) > 1000, `was ${longest(drawn)}`)
  assert.ok(longest(slate) < 800, `is ${longest(slate)}`)
})

test('words at an edge get air and stay inside; words in the middle and an offset of their own are left alone', () => {
  const { slate } = put(PLAN)
  assert.deepEqual([at(slate, 'setup').textOffset, at(slate, 'setup').height], [{ x: 4, y: 5 }, 93])
  assert.equal(at(slate, 'work').textOffset, undefined)
  const own = put([add('a', 0, 0, 200, 80, { style: { textXAlign: 'left', textOffset: { x: 20, y: 0 } } })])
  assert.deepEqual(own.air, [])
})

test('a drawing that needs nothing is left as drawn: a mind map, a flow with room, a line whose ends are set', () => {
  assert.deepEqual(put([add('idea', 300, 200, 160, 80), add('one', 0, 0, 160, 80), add('two', 600, 0, 160, 80), join('idea', 'one'), join('idea', 'two')]).air, [])
  assert.deepEqual(put([add('a', 0, 0, 160, 80), add('b', 0, 160, 160, 80), join('a', 'b')]).air, [])
  const { air } = put([add('row', 0, 0, 900, 40), add('k', 0, 140, 200, 80), join('row', 'k'), { kind: 'update_connections', from: { ids: ['row'] }, to: { ids: ['k'] }, changes: { fromEnd: 'left', toEnd: 'left' } }])
  assert.deepEqual(air, [])
})

test('what was on the slate is never moved, and nothing new is moved onto it', () => {
  const before = apply([add('old', 0, 170, 900, 60)])
  const { slate, air } = put([add('row', 0, 0, 900, 40), add('k', 0, 60, 200, 80), join('row', 'k')], before)
  assert.equal(at(slate, 'old').y, 170)
  assert.ok(!air.some((op) => op.changes.y !== undefined), 'the note under the new ones keeps them where they are')
})

const FIRST = { fontFamily: 'Inter', fontSize: 18, borderColor: '#e8c266', borderWidth: 2, textXAlign: 'left', backgroundColor: '#fff4e0' }
const three = (name, x, style) => [0, 1, 2].map((i) => add(name + i, x, i * 120, 300, 90, { style }))
const beside = (operations, before) => {
  const ids = new Set(before.nodes.map((n) => n.options.id)), look = lookOperations(apply(operations, before).nodes, ids, operations)
  const last = operations.findLastIndex((op) => op.kind === 'add_nodes') + 1
  return { look, slate: apply([...operations.slice(0, last), ...look, ...operations.slice(last)], before) }
}
const seen = ({ fontFamily, fontSize, borderColor, borderWidth, textXAlign }) => ({ fontFamily, fontSize, borderColor, borderWidth, textXAlign })

test('three more notes beside three look like them, where the plan said nothing of it', () => {
  const before = apply(three('day', 0, FIRST)), { slate } = beside(three('more', 360, { backgroundColor: '#fff4e0' }), before)
  for (const i of [0, 1, 2]) assert.deepEqual(seen(at(slate, `more${i}`)), seen(at(slate, 'day0')))
  assert.deepEqual(before.nodes.map((n) => n.options), slate.nodes.slice(0, 3).map((n) => n.options), 'the first three stay as they are')
})

test('what the plan says of a look stands, and a fill is never changed', () => {
  const before = apply(three('day', 0, FIRST)), { slate } = beside(three('red', 360, { borderColor: '#c81e1e', backgroundColor: '#ffe4e4' }), before)
  assert.deepEqual([at(slate, 'red0').borderColor, at(slate, 'red0').backgroundColor, at(slate, 'red0').fontSize], ['#c81e1e', '#ffe4e4', 18])
})

test('other kinds keep their own look: a sticky, a note of another size, a drawing with lines, one note alone', () => {
  const before = apply(three('day', 0, FIRST))
  assert.deepEqual(beside([add('s', 360, 0, 300, 90, { shape: 'stickynote' })], before).look, [])
  assert.deepEqual(beside([add('title', 360, 0, 900, 40)], before).look, [])
  assert.deepEqual(beside([...three('flow', 360, {}), join('flow0', 'flow1')], before).look, [])
  assert.deepEqual(beside(three('more', 360, {}), apply([add('only', 0, 0, 300, 90, { style: FIRST })])).look, [])
})

test('the color of words goes with its fill: never white words on a pale note, nor dark ones on a dark note', () => {
  const dark = { ...FIRST, backgroundColor: '#12263f', foregroundColor: '#ffffff' }, pale = { ...FIRST, foregroundColor: '#222222' }
  for (const [peers, own] of [[dark, '#fff4c2'], [pale, '#12263f']]) {
    const operations = three('more', 360, { backgroundColor: own }), before = apply(three('day', 0, peers))
    assert.equal(at(beside(operations, before).slate, 'more0').foregroundColor, at(apply(operations, before), 'more0').foregroundColor)
  }
  assert.equal(at(beside(three('more', 360, { backgroundColor: '#12263f' }), apply(three('day', 0, dark))).slate, 'more0').foregroundColor, '#ffffff')
})

test('what the plan sets in a later step stands too', () => {
  const later = [...three('more', 360, {}), { kind: 'update_nodes', target: { ids: ['more0', 'more1'] }, changes: { borderColor: '#ff0000', fontSize: 30 } }]
  const { slate } = beside(later, apply(three('day', 0, FIRST)))
  assert.deepEqual([at(slate, 'more0').borderColor, at(slate, 'more0').fontSize, at(slate, 'more0').fontFamily], ['#ff0000', 30, 'Inter'])
  assert.deepEqual([at(slate, 'more2').borderColor, at(slate, 'more2').fontSize], ['#e8c266', 18])
})

test('rows that nearly touch come apart as well, whatever stood between them', () => {
  for (const gap of [0, 3, 4, 6, 20]) {
    const top = { style: { textYAlign: 'top' } }, { slate } = put([add('a', 0, 0, 200, 80, top), add('b', 0, 80 + gap, 200, 80, top), join('a', 'b')])
    assert.equal(at(slate, 'b').y - at(slate, 'a').height, 56, `from ${gap}`)
  }
})

test('a note does not grow onto one that stands right under it', () => {
  const { slate } = put([add('a', 0, 0, 200, 80, { style: { textYAlign: 'top' } })], apply([add('old', 0, 82, 200, 80)]))
  assert.equal(at(slate, 'a').height, 80)
})

test('rows inside a frame come apart, and the frame grows round them', () => {
  const { slate } = put([add('frame', -20, -20, 440, 220), add('a', 0, 0, 400, 80), add('b', 0, 100, 400, 80), join('a', 'b'), add('after', -20, 210, 440, 40)])
  assert.deepEqual([at(slate, 'a').y, at(slate, 'b').y, at(slate, 'frame').y, at(slate, 'frame').height, at(slate, 'after').y], [0, 136, -20, 256, 246])
})

test('a rich drawing costs few operations: notes that change alike share one', () => {
  const rows = [0, 1, 2, 3].flatMap((r) => [0, 1, 2, 3, 4, 5].map((c) => add(`n${r}${c}`, c * 240, r * 100, 200, 80, { style: { textXAlign: 'left' } })))
  const lines = [0, 1, 2].flatMap((r) => [0, 1, 2, 3, 4, 5].map((c) => join(`n${r}${c}`, `n${r + 1}${c}`)))
  const { air, slate } = put([...rows, ...lines])
  assert.ok(rows.length + lines.length + air.length <= 50, `${air.length} more`)
  assert.deepEqual([at(slate, 'n10').y, at(slate, 'n35').y, at(slate, 'n35').textOffset], [136, 408, { x: 4, y: 0 }])
})

test('a color or a size the plan sets itself stays when it adds another note afterwards', () => {
  const [one, two, last] = three('more', 360, {}), set = { kind: 'update_nodes', target: { ids: ['more0', 'more1'] }, changes: { borderColor: '#ff0000', fontSize: 30 } }
  const before = apply(three('day', 0, FIRST)), { slate } = beside([one, two, set, last], before)
  for (const id of ['more0', 'more1']) assert.deepEqual([at(slate, id).borderColor, at(slate, id).fontSize, at(slate, id).fontFamily], ['#ff0000', 30, 'Inter'], id)
  assert.deepEqual([at(slate, 'more2').borderColor, at(slate, 'more2').fontSize], ['#e8c266', 18])
  // (a step that names its notes in another way than by id: nothing is guessed)
  assert.deepEqual(lookOperations(apply([one, two], before).nodes, new Set(before.nodes.map((n) => n.options.id)), [one, two, { kind: 'update_nodes', target: { all: true }, changes: { fontSize: 30 } }]), [])
})

test('a new note is made in the look of the others; notes made together that differ in it get theirs after', () => {
  const plan = [add('a', 0, 0, 200, 80, { style: { borderWidth: 3 } }), { ...add('b', 0, 0, 200, 80), count: 2, ids: ['b', 'c'] }, { ...add('d', 0, 0, 200, 80), count: 2, ids: ['d', 'e'] }, { kind: 'update_nodes', target: { ids: ['a'] }, changes: { width: 220 } }]
  const look = [{ kind: 'update_nodes', target: { ids: ['a', 'b', 'c', 'd'] }, changes: { fontFamily: 'Inter' } }, { kind: 'update_nodes', target: { ids: ['a', 'e'] }, changes: { fontSize: 18 } }]
  const made = withLook(plan, look)
  assert.deepEqual(made[0].style, { borderWidth: 3, fontFamily: 'Inter', fontSize: 18 })
  assert.deepEqual(made[1].style, { fontFamily: 'Inter' })
  assert.deepEqual(made[2].style, {}, 'd and e differ')
  assert.deepEqual(made.slice(3), [{ ...look[0], target: { ids: ['d'] } }, { ...look[1], target: { ids: ['e'] } }, plan[3]])
  assert.deepEqual(plan[0].style, { borderWidth: 3 }, 'the plan it was given stays as it was')
  assert.deepEqual(withLook(plan, []), plan)
})
