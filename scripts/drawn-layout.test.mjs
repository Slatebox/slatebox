// Where a finished drawing's notes go (drawn-layout.mjs), with the engine's own operations on a stored slate: what the agent
// placed stays, the few notes without a place go below everything, and nobody's own note is ever moved.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { drawnNotes, givesPlaces, keepsSize, withoutPlace } from '../web/app/imports/api/common/drawn-layout.mjs'
import { allFitted, fittedInPage, fittedSize, neededHeight, SMALLEST } from '../web/app/imports/api/common/drawn-size.mjs'
import KINDS from '../web/app/server/methods/ai/generation-kinds-data.mjs'

const context = (id) => {
  const { layoutType, functions } = KINDS.find((kind) => kind._id === id).ai.decisionTree.inline
  return { layoutType, functions, isConversation: { id }, mainNodeId: 'first' }
}
const note = (id, x, y, width = 200, height = 90) => ({ id, x, y, width, height, text: id })
// new: what has just arrived, as the server sent it; drawn: the same page's notes so far
const lay = (kind, notes, { news = [], lines = [], drawn = drawnNotes() } = {}) => {
  for (const one of news) drawn.add(one, context(kind))
  const operations = drawn.operations(context(kind), notes)
  if (!operations.length) { drawn.settled(notes, notes); return { operations, after: notes } }
  const slate = { options: { id: 's', name: 's' }, nodes: notes.map((one) => ({ options: { ...one, xPos: one.x, yPos: one.y },
    relationships: { associations: lines.filter(([from]) => from === one.id).map(([from, to]) => ({ id: `${from}-${to}`, parentId: from, childId: to })) } })) }
  const out = applyPlanToJSON(slate, { message: 'Laid out.', operations })
  const nodes = (out.slate ?? out.json ?? out).nodes
  const after = nodes.map(({ options: o }) => ({ id: o.id, x: o.xPos, y: o.yPos, width: o.width, height: o.height }))
  drawn.settled(notes, after)
  return { operations, after }
}
const unplaced = (ids) => ids.map((id) => ({ id }))
const placed = (notes, more) => notes.map(({ id, x, y, width, height }) => ({ id, xPos: x, yPos: y, width, height, ...more }))
const at = (list, id) => { const one = list.find((n) => n.id === id); return [one.x, one.y] }
const over = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const FAR = 10000
const SCENE = [note('note_bg', 0, 0, 3400, 1100), note('note_line', 60, 500, 3000, 14), note('note_dot', 400, 480, 28, 65), note('note_era', 380, 200)]

test('only timelines, presentations, pitch decks and the like come with places', () => {
  assert.deepEqual(KINDS.map((kind) => kind._id).filter((id) => givesPlaces(context(id))).sort(),
    ['dynamic-presentation', 'marketing-expert', 'pitch-deck-writer', 'timeline-visualizer', 'traditional-slide-deck-presentation'])
  assert.deepEqual([{ xPos: 0, yPos: 0 }, { xPos: '5', yPos: 9 }, { xPos: 5 }, {}, { xPos: 'left', yPos: 1 }].map(withoutPlace), [false, false, true, true, true])
})

test('a note keeps the size planned for it where the kind places its notes, and only when it has one', () => {
  const planned = { xPos: 0, yPos: 5, width: 500, height: '130' }
  assert.deepEqual(['timeline-visualizer', 'pitch-deck-writer', 'scribe', 'expert-collaborator'].map((kind) => keepsSize(context(kind), planned)), [true, true, false, false])
  for (const less of [{ width: undefined }, { height: 0 }, { xPos: undefined }]) assert.equal(keepsSize(context('timeline-visualizer'), { ...planned, ...less }), false)
  assert.equal(keepsSize(null, planned), false)
})

test('what the agent placed stays: background, line, dot and era lie over each other as planned', () => {
  for (const kind of ['timeline-visualizer', 'dynamic-presentation', 'pitch-deck-writer']) assert.deepEqual(lay(kind, SCENE, { news: placed(SCENE) }).operations, [])
})

test('a few notes without a place go together below everything, on nothing and beside nothing far away; the rest stays', () => {
  const loose = ['note_a', 'note_b', 'note_c']
  const own = note('Kx92', 100, 1200)
  const { after } = lay('timeline-visualizer', [...SCENE, own, ...loose.map((id, i) => note(id, FAR, FAR, 200 + 80 * i, 90))], { news: unplaced(loose) })
  for (const one of [...SCENE, own]) assert.deepEqual(at(after, one.id), [one.x, one.y], one.id)
  const moved = after.filter((one) => loose.includes(one.id))
  assert.equal(moved.length, 3)
  for (const one of moved) {
    assert.ok(one.y >= 1290 && one.y < 1800 && one.x >= 0 && one.x < 1000, JSON.stringify(one))
    for (const other of after) if (other !== one) assert.ok(!over(one, other), `${one.id} on ${other.id}`)
  }
})

test('many notes without a place make a block, not one long row', () => {
  const loose = Array.from({ length: 9 }, (_, i) => `note_a${i}`)
  const { after } = lay('timeline-visualizer', [...SCENE, ...loose.map((id) => note(id, FAR, FAR))], { news: unplaced(loose) })
  const moved = after.filter((one) => loose.includes(one.id))
  assert.ok(Math.max(...moved.map((one) => one.x)) < 800, JSON.stringify(moved.map((one) => one.x)))
})

test('a drawing in which no note has a place is laid out, not left in a pile', () => {
  const ids = ['note_a', 'note_b', 'note_c']
  const { after } = lay('timeline-visualizer', ids.map((id) => note(id, FAR, FAR)), { news: unplaced(ids), lines: [['note_a', 'note_b'], ['note_a', 'note_c']] })
  after.forEach((one, i) => after.slice(i + 1).forEach((other) => assert.ok(!over(one, other))))
  assert.ok(at(after, 'note_b')[1] > at(after, 'note_a')[1])
})

for (const kind of ['scribe', 'expert-collaborator', 'populate-template']) {
  test(`${kind}: the agent's notes are laid out as a tree around a person's own, which stay`, () => {
    const mine = [note('Kx92', 0, 200), note('Pq31', 260, 210)]
    const drawn = [note('first', 0, 0), ...['note_a', 'note_b'].map((id) => note(id, FAR, FAR)), note('category_c', FAR, FAR)]
    const { after } = lay(kind, [...mine, ...drawn], { news: unplaced(['note_a', 'note_b', 'category_c']), lines: [['first', 'note_a'], ['first', 'note_b'], ['first', 'category_c']] })
    for (const one of mine) assert.deepEqual(at(after, one.id), [one.x, one.y])
    after.forEach((one, i) => after.slice(i + 1).forEach((other) => assert.ok(!over(one, other), `${one.id} on ${other.id}`)))
  })
}

// (every letter half as wide as it is tall)
const measure = (part) => Array.from(part).length * 50
const words = (n) => Array.from({ length: n }, () => 'word').join(' ')

test('words too many for the planned height are set smaller, only as far as needed, and never larger than asked', () => {
  const short = { text: 'Tea', size: 24, width: 300, height: 80, measure }
  assert.equal(fittedSize(short), 24)
  assert.equal(fittedSize({ ...short, size: '24' }), 24)
  const long = { text: words(30), size: 32, width: 500, height: 150, measure }, size = fittedSize(long)
  assert.ok(size < 32 && size > 18, size)
  const lines = (at) => Math.ceil(30 / Math.floor((486 / (at / 2) + 1) / 5))
  assert.ok(((lines(size) - 1) * 1.3 + 1.45) * size + 14 <= 150)
  assert.ok(((lines(size + 2) - 1) * 1.3 + 1.45) * (size + 2) + 14 > 150)
  assert.ok(fittedSize({ text: '1817', size: 150, width: 500, height: 170, measure }) <= 107)
  assert.ok(fittedSize({ text: 'Donaudampfschiff', size: 60, width: 200, height: 200, measure }) <= 23, 'one long word')
  assert.equal(fittedSize({ ...long, height: 20 }), SMALLEST)
  assert.equal(fittedSize({ ...long, text: '' }), 32)
  assert.equal(fittedSize({ ...long, size: 10, height: 20 }), 10)
})

test('notes are answered in the order they came, however slowly a font arrives, and each font is waited for once', async (t) => {
  const asked = []
  t.after(() => { delete globalThis.document })
  globalThis.document = {
    fonts: { load: (face) => { asked.push(face); return face.includes('Slow') ? new Promise((done) => setTimeout(done, 60)) : face.includes('Gone') ? Promise.reject(new Error('gone')) : Promise.resolve([]) } },
    createElement: () => ({ getContext: () => ({ measureText: (part) => ({ width: measure(part) }) }) }),
  }
  const order = [], note = { size: 32, width: 500, height: 150 }
  const ask = (name, family, text) => fittedInPage({ ...note, family, text }).then(({ size }) => order.push([name, size < 32]))
  const all = [ask('first', 'Slow', words(30)), ask('background', 'Manrope', ''), ask('second', 'Manrope', words(30)), ask('third', 'Slow', 'Tea'), ask('fourth', 'Gone', words(30))]
  await allFitted()
  await Promise.all(all)
  assert.deepEqual(order, [['first', true], ['background', false], ['second', true], ['third', false], ['fourth', true]])
  assert.deepEqual(asked, ['100px "Slow"', '100px "Manrope"', '100px "Gone"'])
})

test('a note that came out taller than planned gets its height back once; what somebody resizes later stays', () => {
  const drawn = drawnNotes(), dot = placed([{ ...SCENE[2], height: 50 }]), byEngine = SCENE.map((one) => ({ ...one, fitted: [one.height] }))
  const { operations, after } = lay('timeline-visualizer', byEngine, { news: dot, drawn })
  assert.deepEqual(operations, [{ kind: 'update_nodes', target: { ids: ['note_dot'] }, changes: { height: 50 } }])
  assert.equal(after.find((one) => one.id === 'note_dot').height, 50)
  assert.deepEqual(lay('timeline-visualizer', byEngine, { drawn }).operations, [])
  const both = lay('timeline-visualizer', [...byEngine, note('note_a', FAR, FAR)], { news: [...dot, { id: 'note_a' }] }).after
  assert.equal(both.find((one) => one.id === 'note_dot').height, 50, 'also when another note has to be placed')
})

test('a size a person gave a note stays, however soon after it was drawn', () => {
  const dot = placed([{ ...SCENE[2], height: 50 }]), resized = SCENE.map((one) => (one.id === 'note_dot' ? { ...one, height: 140, fitted: [65] } : one))
  assert.deepEqual(lay('timeline-visualizer', resized, { news: dot }).operations, [])
  const drawn = drawnNotes()
  drawn.needs('note_dot', 200)
  assert.deepEqual(lay('timeline-visualizer', resized, { news: dot, drawn }).operations, [], 'also when its words need more')
})

test('words that need more than was planned even in the smallest letters say how much', () => {
  const box = { text: words(40), size: 12, width: 160, height: 60, measure }, need = neededHeight(box)
  assert.equal(need, Math.ceil((7 * 1.3 + 1.45) * 12 + 14)) // eight lines of five words
  assert.equal(neededHeight({ ...box, height: need }), null)
  assert.equal(neededHeight({ ...box, text: 'Tea', height: 20 }), null)
  assert.equal(neededHeight({ ...box, text: '━━━━ ━━━━ ━━━━', height: 12 }), null, 'a drawn line may run over')
})

// a card with a head, words that need 100 more, a line below them, a foot; beside it another card; below both a footer
const CARDS = [note('note_bg', 0, 0, 1000, 600), note('note_card', 20, 20, 300, 400), note('note_head', 30, 30, 280, 60), note('note_words', 30, 100, 280, 60),
  note('note_under', 30, 170, 280, 60), note('note_beside', 400, 100, 280, 60), note('note_deep', 400, 170, 280, 60), note('note_foot', 20, 500, 900, 50)]
const asPlanned = CARDS.map((one) => ({ ...one, fitted: [one.height] }))
const heightOf = (list, id) => list.find((one) => one.id === id).height

test('a note whose words need more grows, and what lies below makes room: nothing covers a neighbor', () => {
  const drawn = drawnNotes()
  drawn.needs('note_words', 160)
  const { after } = lay('pitch-deck-writer', asPlanned, { news: placed(CARDS), drawn })
  assert.deepEqual(Object.fromEntries(after.map((one) => [one.id.slice(5), [one.y, one.height]])), { bg: [0, 700], card: [20, 500], head: [30, 60], words: [100, 160], under: [270, 60], beside: [100, 60], deep: [270, 60], foot: [600, 50] })
  // the agent goes on in its own numbers
  assert.equal(drawn.add({ id: 'note_deep', isUpdate: true, xPos: 400, yPos: 300 }, context('pitch-deck-writer')).yPos, 400)
  assert.deepEqual(drawn.add({ id: 'note_foot', isUpdate: true, xPos: 20, yPos: 500 }, context('pitch-deck-writer')), { id: 'note_foot', isUpdate: true })
  assert.deepEqual(lay('pitch-deck-writer', after, { drawn }).operations, [], 'and it is done once')
  const later = [note('note_new', 700, 500), note('note_high', 700, 40)]
  const last = lay('pitch-deck-writer', [...after, ...later], { news: placed(later), drawn }).after
  assert.deepEqual([at(last, 'note_new'), at(last, 'note_high'), at(last, 'note_foot')], [[700, 600], [700, 40], [20, 600]])
})

test('a card beside it keeps what stands in it, a line goes on to its end, a picture and words beside it keep their size', () => {
  const beside = [note('note_card2', 390, 20, 300, 400), { ...note('note_line', 710, 0, 4, 600), text: ' ' }, note('note_icon', 730, 120, 80, 80), { ...note('note_tale', 830, 100, 150, 300), text: 'A long tale' }]
  const drawn = drawnNotes(), all = [...asPlanned, ...beside.map((one) => ({ ...one, fitted: [one.height] }))]
  drawn.needs('note_words', 160)
  const { after } = lay('pitch-deck-writer', all, { news: placed(all), drawn })
  assert.deepEqual(['card2', 'line', 'icon', 'tale'].map((id) => heightOf(after, `note_${id}`)), [500, 700, 80, 300])
  assert.deepEqual(['card2', 'line', 'icon', 'tale'].map((id) => at(after, `note_${id}`)[1]), [20, 0, 120, 100])
})

test('what comes after room was made: a whole new card keeps its contents, a note beside the grown one goes down with the rest', () => {
  const drawn = drawnNotes(), kind = 'pitch-deck-writer'
  drawn.needs('note_words', 160)
  const first = lay(kind, asPlanned, { news: placed(CARDS), drawn }).after.map((one) => ({ ...one, fitted: [one.height] }))
  // (a slide right of the first, in the agent's own numbers, and one more line under the footer)
  const slide = [note('note_slide', 1100, 0, 1000, 600), note('note_top', 1130, 40, 400, 80), note('note_mid', 1130, 300, 400, 80), note('note_end', 1130, 500, 400, 60)], line = note('note_line2', 20, 560, 900, 30)
  const { after } = lay(kind, [...first, ...[...slide, line].map((one) => ({ ...one, fitted: [one.height] }))], { news: placed([...slide, line]), drawn })
  assert.deepEqual(['slide', 'top', 'mid', 'end', 'line2'].map((id) => at(after, `note_${id}`)[1]), [0, 40, 300, 500, 660])
  for (const id of ['words', 'under', 'foot']) assert.deepEqual(at(after, `note_${id}`), at(first, `note_${id}`))
  // the agent moves one on the new slide, and one on the first
  assert.equal(drawn.add({ id: 'note_mid', isUpdate: true, xPos: 1130, yPos: 320 }, context(kind)).yPos, 320)
  assert.equal(drawn.add({ id: 'note_under', isUpdate: true, xPos: 30, yPos: 180 }, context(kind)).yPos, 280)
})

test('the rest of a slide whose card came before room was made stands in that card, as planned', () => {
  const drawn = drawnNotes(), kind = 'pitch-deck-writer', fitted = (notes) => notes.map((one) => ({ ...one, fitted: [one.height] }))
  const card = [note('note_slide', 1100, 0, 1000, 600), note('note_top', 1130, 40, 400, 80)], rest = [note('note_mid', 1130, 300, 400, 80), note('note_end', 1130, 500, 400, 60)]
  drawn.needs('note_words', 160)
  const first = lay(kind, [...asPlanned, ...card], { news: placed([...CARDS, ...card]), drawn }).after
  assert.equal(at(first, 'note_foot')[1], 600)
  const { after } = lay(kind, fitted([...first, ...rest]), { news: placed(rest), drawn })
  for (const one of [...card, ...rest]) assert.deepEqual([at(after, one.id), heightOf(after, one.id)], [[one.x, one.y], one.height], one.id)
})

test('a slide taken away and drawn anew, with the same names or without a card, is drawn as planned', () => {
  for (const some of [CARDS, CARDS.filter((one) => !/bg|card/.test(one.id))]) {
    const drawn = drawnNotes(), kind = 'pitch-deck-writer', fitted = some.map((one) => ({ ...one, fitted: [one.height] }))
    drawn.needs('note_words', 160)
    assert.equal(at(lay(kind, fitted, { news: placed(some), drawn }).after, 'note_foot')[1], 600)
    assert.deepEqual(lay(kind, fitted, { news: placed(some), drawn }).operations, [])
  }
  // also when another slide is still there
  const drawn = drawnNotes(), kind = 'pitch-deck-writer', other = CARDS.map((one) => ({ ...one, id: `${one.id}2`, x: one.x + 1100 }))
  drawn.needs('note_words', 160)
  const both = lay(kind, [...CARDS, ...other].map((one) => ({ ...one, fitted: [one.height] })), { news: placed([...CARDS, ...other]), drawn }).after
  const { after } = lay(kind, [...both.filter((one) => one.id.endsWith('2')), ...asPlanned], { news: placed(CARDS), drawn })
  for (const one of CARDS) assert.deepEqual([at(after, one.id), heightOf(after, one.id)], [[one.x, one.y], one.height], one.id)
})

test('one note drawn anew under its old name goes where the others are, in a drawing with room and in a tree', () => {
  const drawn = drawnNotes(), foot = [note('note_foot', 20, 500, 900, 50)]
  drawn.needs('note_words', 160)
  const first = lay('pitch-deck-writer', asPlanned, { news: placed(CARDS), drawn }).after
  assert.deepEqual(at(lay('pitch-deck-writer', [...first.filter((one) => one.id !== 'note_foot'), ...foot], { news: placed(foot), drawn }).after, 'note_foot'), [20, 600])
  const tree = drawnNotes(), three = ['a', 'b', 'c'].map((id) => note(`note_${id}`, FAR, FAR))
  const laid = lay('scribe', three, { news: three.map(({ id }) => ({ id })), drawn: tree }).after.map((one) => (one.id === 'note_a' ? { ...one, x: one.x - 700 } : one))
  const again = lay('scribe', [...laid.filter((one) => one.id !== 'note_c'), note('note_c', FAR, FAR)], { news: [{ id: 'note_c' }], drawn: tree }).after
  assert.notDeepEqual(at(again, 'note_c'), [FAR, FAR])
  assert.deepEqual([at(again, 'note_a'), at(again, 'note_b')], [at(laid, 'note_a'), at(laid, 'note_b')])
})

test('a tree takes a note\'s further pictures along, and one drawn after all of an arranged tree is gone is a tree again', () => {
  const drawn = drawnNotes(), ids = ['a', 'b', 'a_noun_1'].map((id) => `note_${id}`), mine = note('mine', 50, 50)
  const first = lay('scribe', [mine, ...ids.map((id) => note(id, FAR, FAR))], { news: [{ id: 'note_a' }, { id: 'note_b' }], drawn })
  assert.deepEqual(first.operations.map((one) => [one.layout, one.target.ids]), [['tree', ['note_a', 'note_b', 'note_a_noun_1'].sort((x, y) => ids.indexOf(x) - ids.indexOf(y))]])
  lay('scribe', first.after.map((one) => (one.id === 'note_a' ? { ...one, x: one.x - 700 } : one)), { drawn })
  const next = lay('scribe', [mine, ...['note_c', 'note_d'].map((id) => note(id, FAR, FAR))], { news: [{ id: 'note_c' }, { id: 'note_d' }], drawn })
  assert.deepEqual(next.operations.map((one) => [one.layout, one.target.ids]), [['tree', ['note_c', 'note_d']]])
  assert.deepEqual(at(next.after, 'mine'), [50, 50])
})

test('a note a person moves before anything was laid out stays there', () => {
  const drawn = drawnNotes()
  drawn.needs('note_words', 160)
  const { after } = lay('pitch-deck-writer', asPlanned.map((one) => (one.id === 'note_foot' ? { ...one, x: 40, y: 430 } : one)), { news: placed(CARDS), drawn })
  assert.deepEqual([at(after, 'note_foot'), at(after, 'note_under')], [[40, 430], [30, 270]])
})

test('a background drawn anew after room was made goes round all of it', () => {
  const drawn = drawnNotes(), kind = 'timeline-visualizer'
  drawn.needs('note_words', 160)
  const first = lay(kind, asPlanned, { news: placed(CARDS), drawn }).after, bg = note('note_bg2', -10, -10, 1100, 620)
  const { after } = lay(kind, [...first, bg], { news: placed([bg]), drawn })
  assert.deepEqual([at(after, 'note_bg2'), heightOf(after, 'note_bg2')], [[-10, -10], 720])
})

test('two notes in one row that both need more make room once, as much as the higher one needs', () => {
  const drawn = drawnNotes()
  drawn.needs('note_words', 160)
  drawn.needs('note_beside', 190)
  const { after } = lay('pitch-deck-writer', asPlanned, { news: placed(CARDS), drawn })
  assert.deepEqual(['words', 'beside', 'under', 'deep', 'foot'].map((id) => at(after, `note_${id}`)[1]), [100, 100, 300, 300, 630])
  assert.deepEqual([heightOf(after, 'note_words'), heightOf(after, 'note_beside')], [160, 190])
})

test('room is made without moving a note a person wrote or has moved', () => {
  const drawn = drawnNotes(), mine = { ...note('Kx92', 700, 300), fitted: [90] }
  const first = lay('pitch-deck-writer', [...asPlanned, mine], { news: placed(CARDS), drawn }).after
  const moved = first.map((one) => ({ ...one, fitted: [one.height], ...(one.id === 'note_foot' && { x: 60, y: 450 }) }))
  const late = { ...note('note_late', 30, 240, 280, 40), fitted: [40] }
  for (const one of placed([late])) drawn.add(one, context('pitch-deck-writer'))
  drawn.needs('note_late', 120)
  const { after } = lay('pitch-deck-writer', [...moved, late], { drawn })
  assert.deepEqual([at(after, 'note_foot'), at(after, 'Kx92'), heightOf(after, 'note_late'), heightOf(after, 'note_card')], [[60, 450], [700, 300], 120, 480])
})

test('a frame a person drew around what the agent drew, and a note of theirs below, keep their place and height when room is made', () => {
  const drawn = drawnNotes()
  const frame = { ...note('Kx92', -20, -20, 1000, 760), fitted: [760] }, under = { ...note('Lp31', 20, 720, 300, 40), fitted: [40] }
  drawn.needs('note_words', 160)
  const { after } = lay('pitch-deck-writer', [...asPlanned, frame, under], { news: placed(CARDS), drawn })
  assert.equal(heightOf(after, 'note_card'), 500, 'room was made')
  for (const mine of [frame, under]) assert.deepEqual([at(after, mine.id), heightOf(after, mine.id)], [[mine.x, mine.y], mine.height], mine.id)
})

test('a later answer moves nothing a person has moved: new notes go below, the rest stays', () => {
  for (const kind of ['expert-collaborator', 'scribe', 'timeline-visualizer']) {
    const drawn = drawnNotes(), lines = [['first', 'note_a'], ['first', 'note_b'], ['first', 'note_c']]
    const first = lay(kind, [note('first', 0, 0), note('note_a', FAR, FAR), note('note_b', FAR, FAR)], { news: unplaced(['note_a', 'note_b']), lines, drawn }).after
    const moved = first.map((one) => (one.id === 'note_b' ? { ...one, x: one.x + 700, y: one.y + 300 } : one))
    const { after } = lay(kind, [...moved, note('note_c', FAR, FAR)], { news: unplaced(['note_c']), lines, drawn })
    for (const one of moved) assert.deepEqual(at(after, one.id), [one.x, one.y], `${kind} ${one.id}`)
    const c = after.find((one) => one.id === 'note_c')
    assert.ok(c.y > 0 && c.y < 2000 && c.x < 2000 && !moved.some((one) => over(one, c)), JSON.stringify(c))
    assert.deepEqual(lay(kind, after, { lines, drawn }).operations, [], 'and nothing at all when nothing came')
  }
})

test('when nothing of a drawing is left, the next one is a new tree, whatever was moved in the old one', () => {
  const drawn = drawnNotes(), old = [note('note_a', FAR, FAR), note('note_b', FAR, FAR)]
  const first = lay('scribe', old, { news: unplaced(['note_a', 'note_b']), drawn }).after
  lay('scribe', first.map((one) => ({ ...one, x: one.x + 500 })), { drawn })
  const next = [note('note_c', FAR, FAR), note('note_d', FAR, FAR)]
  const { operations, after } = lay('scribe', next, { news: unplaced(['note_c', 'note_d']), lines: [['note_c', 'note_d']], drawn })
  assert.deepEqual(operations, [{ kind: 'arrange_nodes', target: { ids: ['note_c', 'note_d'] }, layout: 'tree' }])
  assert.ok(after.every((one) => Number.isFinite(one.x) && Number.isFinite(one.y)) && !over(...after))
})

test('a change moves a note only where the agent means it', () => {
  const change = { id: 'note_era', isUpdate: true, description: 'Song' }, at = (xPos, yPos) => ({ ...change, xPos, yPos })
  for (const kind of ['scribe', 'expert-collaborator']) {
    const drawn = drawnNotes(); drawn.add({ id: 'note_era', xPos: 380, yPos: 200 }, context(kind))
    assert.deepEqual(drawn.add(at(1000, 1000), context(kind)), change, `${kind}: its numbers mean nothing in a tree`)
  }
  const drawn = drawnNotes(), timeline = context('timeline-visualizer')
  drawn.add({ id: 'note_era', xPos: 380, yPos: 200 }, timeline)
  assert.deepEqual(drawn.add(at(380, 200), timeline), change, 'the same place again: a person may have moved it')
  assert.deepEqual(drawn.add(at(900, 200), timeline), { ...change, xPos: 900 }, 'another place')
  assert.deepEqual(drawn.add(at(900, 200), timeline), change)
  assert.deepEqual(drawn.add(change, timeline), change, 'a change that names no place')
  assert.deepEqual(drawn.add(at(900, 200), timeline), change, 'and the old place after it')
  assert.deepEqual(drawn.add({ ...change, xPos: '900' }, timeline), change, 'or half of it')
  assert.deepEqual(drawn.add(at(900, 260), timeline), { ...change, yPos: 260 }, 'only what is new of a place')
  assert.deepEqual(lay('timeline-visualizer', SCENE, { drawn }).operations, [], 'a change is no new note')
})

test('a line flatter than the engine takes does not spoil the heights of the others', () => {
  const flat = [note('note_line', 60, 500, 3000, 31), note('note_dot', 400, 480, 28, 65)].map((one) => ({ ...one, fitted: [one.height] }))
  const { after } = lay('timeline-visualizer', flat, { news: placed([{ ...flat[0], height: 14 }, { ...flat[1], height: 50 }]) })
  assert.deepEqual(after.map((one) => one.height), [20, 50])
})

test('cards side by side: each grows with its own words, however much its neighbors needed', () => {
  for (const needs of [[40, 0], [40, 40], [20, 60], [60, 20], [20, 40, 60], [60, 40, 20]]) {
    const drawn = drawnNotes(), of = (i) => [note(`note_card${i}`, i * 340, 0, 320, 160), note(`note_words${i}`, i * 340 + 16, 60, 288, 84)]
    const page = [...needs.flatMap((_, i) => of(i)), note('note_below', 0, 190, 1000, 40)]
    for (const one of placed(page)) drawn.add(one, context('traditional-slide-deck-presentation'))
    needs.forEach((more, i) => { if (more) drawn.needs(`note_words${i}`, 84 + more) })
    const { after } = lay('traditional-slide-deck-presentation', page, { drawn }), box = (id) => after.find((one) => one.id === id)
    needs.forEach((more, i) => {
      const card = box(`note_card${i}`), words = box(`note_words${i}`)
      assert.ok(words.height >= 84 + more, `${needs}: words ${i}`)
      assert.ok(words.y + words.height <= card.y + card.height, `${needs}: the words of card ${i} end at ${words.y + words.height}, the card at ${card.y + card.height}`)
      assert.ok(card.y + card.height <= box('note_below').y, `${needs}: card ${i} ends above what lies below`)
    })
  }
})

test('a tree nobody has touched is laid out again as a whole, with the new note in it', () => {
  const drawn = drawnNotes(), lines = [['first', 'note_a'], ['first', 'note_b']]
  const first = lay('scribe', [note('first', 0, 0), note('note_a', FAR, FAR)], { news: unplaced(['note_a']), lines, drawn }).after
  const { operations, after } = lay('scribe', [...first, note('note_b', FAR, FAR), note('note_a_noun_x', 5, 5, 90, 90)], { news: unplaced(['note_b']), lines, drawn })
  assert.deepEqual(operations[0].target.ids.slice(0, 3), ['first', 'note_a', 'note_b'])
  assert.equal(at(after, 'note_b')[1], at(after, 'note_a')[1])
})

test('notes an earlier visit drew are not touched', () => {
  const old = [note('note_old', 40, 700), note('category_old', 400, 700)]
  const { after } = lay('scribe', [...old, note('first', 0, 0), note('note_a', FAR, FAR)], { news: unplaced(['note_a']), lines: [['first', 'note_a']] })
  for (const one of old) assert.deepEqual(at(after, one.id), [one.x, one.y])
})

test('the page makes the note in that size and with the words as they came', () => {
  const page = readFileSync(new URL('../web/app/imports/api/common/ai.js', import.meta.url), 'utf8')
  assert.match(page, /const sized = !isUpdate && keepsSize\(currentAIContext, nodeToCreate\)\n\s*const text = sized\n\s*\? description\?\.trim\(\) \?\? ''/)
  assert.match(page, /else if \(sized\) \{\n\s*nodeWidth = Number\(nodeWidth\)/)
  assert.match(page, /if \(sized\) \(\{ size: fontSize, needs \} = await fittedInPage\(\{ text, size: fontSize, family: fontFamily, width: Number\(nodeToCreate\.width\), height: Number\(nodeToCreate\.height\) \}\)\)/)
  assert.match(page, /widthScalar = nodeWidth \/ vectDimens\.width\n\s*heightScalar = nodeHeight \/ vectDimens\.height/)
  assert.match(page, /nodeToCreate\.borderColor \? \{ borderColor: nodeToCreate\.borderColor \}/)
})

test('without a conversation (the older way to start a slate) everything is laid out, as before', () => {
  assert.deepEqual(drawnNotes().operations({ aid: 'a' }, []), [{ kind: 'arrange_nodes', target: { all: true }, layout: 'tree' }])
})
