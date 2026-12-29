// Where a slate an agent made opens (web/app/imports/api/common/first-view.mjs).
import assert from 'node:assert/strict'
import test from 'node:test'
import { firstView, stillShows } from '../web/app/imports/api/common/first-view.mjs'
import { beginningView } from '../web/app/imports/api/client/beginning-view.mjs'
import { keepLastView, lastView } from '../web/app/imports/api/client/last-view.mjs'

const LAPTOP = { width: 1440, height: 835 }, PHONE = { width: 390, height: 720 }
const note = (id, x, y, more = {}, lines = []) => ({ options: { id, x, y, width: 300, height: 120, text: `Step ${id}`, fontSize: 24, ...more }, relationships: { associations: lines.map((childId) => ({ parentId: id, childId })) } })
const made = (nodes, options = {}) => ({ options: { madeByAgent: 'Claude', isPublic: true, ...options }, nodes })
const grid = (cols, rows, more) => Array.from({ length: cols * rows }, (_, i) => note(`n${i}`, (i % cols) * 400, Math.floor(i / cols) * 200, more))
const letters = (view, canvas, size) => (canvas.width / view.width) * size

test('a slate whose words can be read whole opens whole; so do a person\'s own, a board, a page and a slate that names its note', () => {
  assert.equal(firstView(made(grid(5, 6)), LAPTOP), null)
  const tall = grid(4, 14, { fontSize: 18 })
  assert.ok(firstView(made(tall), LAPTOP))
  assert.equal(firstView({ options: {}, nodes: tall }, LAPTOP), null)
  assert.equal(firstView(made(tall, { openOn: 'n1' }), LAPTOP), null)
  assert.equal(firstView(made(tall, { made: { make: 'flyer' } }), LAPTOP), null)
  const board = { kind: 'workshop', workshop: { title: 'Q1 bets', lanes: [], cards: [] } }
  assert.equal(firstView({ ...made(tall), creative: { model: board } }, LAPTOP), null)
  // (its first board deleted, another one still there)
  assert.equal(firstView({ ...made(tall), creative: null, boards: { b2: { revision: 1, model: board, origin: { x: 0, y: 0 } } } }, LAPTOP), null)
  assert.equal(firstView(made(grid(1, 3)), PHONE), null)
  assert.equal(firstView(made(tall), { width: 0, height: 0 }), null)
})

test('a tall sheet opens at its whole width from the top; a wide one at its beginning; both readable', () => {
  const tall = firstView(made(grid(4, 14, { fontSize: 18 })), LAPTOP)
  assert.deepEqual([tall.x, tall.y, tall.width], [-50, -50, 1600])
  assert.ok(letters(tall, LAPTOP, 18) >= 11)
  for (const [view, canvas] of [[firstView(made(grid(16, 4)), LAPTOP), LAPTOP], [firstView(made(grid(5, 6)), PHONE), PHONE]]) {
    assert.deepEqual([view.x, view.y], [-28, -28])
    assert.equal(Math.round(letters(view, canvas, 24)), 14)
  }
})

test('on a phone it goes as far out as shows the whole title, and never so far that words are under 11 px', () => {
  const titled = (text, more) => made([note('title', 0, -200, { text, fontSize: 48, width: 2000, height: 80, textXAlign: 'left', ...more }), ...grid(6, 5)])
  const plain = firstView(made(grid(6, 5)), PHONE)
  const some = firstView(titled('How our system fits together'), PHONE)
  assert.ok(some.width > plain.width)
  assert.ok(some.x + some.width >= 28 * 48 * 0.5)
  assert.ok(letters(some, PHONE, 24) >= 11)
  const long = firstView(titled('How our system fits together, and what each of its parts is for'), PHONE)
  assert.equal(Math.round(letters(long, PHONE, 24)), 11)
  // in two lines it is as wide as its longer line; one narrower than that wraps
  assert.equal(firstView(titled('How our system\nfits together'), PHONE).width, plain.width)
  assert.equal(firstView(titled('How our system fits together, and what each of its parts is for', { width: 500 }), PHONE).width, plain.width)
})

test('a mind map opens round its middle with all of its first ring; a flow under a title at its title', () => {
  const ring = [[-500, -500], [-500, 0], [-500, 500], [500, -500], [500, 0], [500, 500]].map(([x, y], i) => note(`r${i}`, x, y, { width: 260, height: 90, fontSize: 40 }, [`l${i}`]))
  const leaves = Array.from({ length: 30 }, (_, i) => note(`l${i}`, i % 2 ? 1300 : -1300, (i - 15) * 80, { height: 60 }))
  const map = [note('root', 0, 0, { fontSize: 48 }, ring.map((n) => n.options.id)), ...ring, ...leaves]
  const view = firstView(made(map), PHONE), high = (view.width * PHONE.height) / PHONE.width
  for (const { options: o } of [map[0], ...ring]) assert.ok(o.x >= view.x && o.x + o.width <= view.x + view.width && o.y >= view.y && o.y + o.height <= view.y + high, o.id)
  assert.ok(letters(view, PHONE, 40) >= 11)
  // (one of the ring standing at the very top is no title)
  const high1 = firstView(made([...map.slice(0, 7), ...leaves.map((n) => ({ ...n, options: { ...n.options, y: n.options.y / 3 } }))]), PHONE)
  assert.ok(high1.x < 0 && high1.x + high1.width > 300, 'the middle is in sight')
  const flow = grid(16, 4)
  flow[0].relationships.associations = flow.slice(1).map((n) => ({ parentId: 'n0', childId: n.options.id }))
  const titled = firstView(made([note('title', 0, -200, { text: 'Refunds', fontSize: 48 }), ...flow]), LAPTOP)
  assert.deepEqual([titled.x, titled.y], [-28, -228])
})

// the engine as the canvas has it: its view keeps its middle and its scale when the canvas changes size (Slate._syncViewBoxToElement)
function engineOf(size, notes) {
  const element = { clientWidth: size.width, clientHeight: size.height }
  let box = { x: 0, y: 0, width: size.width, height: size.height }
  const right = Math.max(...notes.map((n) => n.options.x + n.options.width)), foot = Math.max(...notes.map((n) => n.options.y + n.options.height))
  const at = (x, y, width) => { box = { x, y, width, height: (width * element.clientHeight) / element.clientWidth } }
  return {
    element,
    canvas: { viewbox: () => box },
    fitToWidth(b, pad, most) { at(b.x, b.y, Math.max(b.width, element.clientWidth / most)) },
    fitToContent() { const width = Math.max(right, (foot * element.clientWidth) / element.clientHeight); at(right / 2 - width / 2, foot / 2 - (width * element.clientHeight) / element.clientWidth / 2, width) },
    move(dx, dy) { at(box.x + dx, box.y + dy, box.width) },
    resize({ width, height }) {
      const units = box.width / element.clientWidth, cx = box.x + box.width / 2, cy = box.y + box.height / 2
      Object.assign(element, { clientWidth: width, clientHeight: height })
      box = { x: cx - (width * units) / 2, y: cy - (height * units) / 2, width: width * units, height: height * units }
    },
  }
}

test('until somebody moves it, the beginning is framed again when the canvas changes size: a phone turned, a notice at its foot', () => {
  const slate = made(grid(12, 1)), first = slate.nodes[0].options
  const inSight = (engine) => { const v = engine.canvas.viewbox(); return first.x >= v.x && first.y >= v.y && first.x + first.width <= v.x + v.width && first.y + first.height <= v.y + v.height }
  const engine = engineOf(PHONE, slate.nodes), view = beginningView(engine, slate)
  view.show()
  assert.ok(inSight(engine))
  const opened = engine.canvas.viewbox()
  for (const size of [{ width: 844, height: 266 }, { width: 390, height: 664 }, PHONE]) {
    engine.resize(size)
    // turned, or lower, the engine alone loses the first note; higher again, it leaves it away from where the slate opened
    if (size === PHONE) assert.notDeepEqual(engine.canvas.viewbox(), opened)
    else assert.equal(inSight(engine), false, 'the engine alone loses the first note')
    assert.equal(view.resized(), true)
    assert.ok(inSight(engine))
  }
  assert.deepEqual(engine.canvas.viewbox(), opened)
  // all of it, once asked for, stays all of it
  view.whole()
  engine.resize({ width: 844, height: 266 })
  assert.equal(view.resized(), true)
  const v = engine.canvas.viewbox()
  assert.ok(v.x <= 0 && v.x + v.width >= 11 * 400 + 300)
})

test('a view the person moved, or left here before, is not framed again', () => {
  const slate = made(grid(12, 1)), engine = engineOf(PHONE, slate.nodes), view = beginningView(engine, slate)
  view.show()
  engine.move(300, 0)
  engine.resize({ width: 390, height: 664 })
  const theirs = engine.canvas.viewbox()
  assert.equal(view.resized(), false)
  assert.deepEqual(engine.canvas.viewbox(), theirs)
  view.start()
  engine.resize(PHONE)
  assert.equal(view.resized(), true, 'back at the start it is')
  const again = engineOf(PHONE, slate.nodes), left = beginningView(again, slate, { x: 900, y: 0, width: 500, height: 900, seen: true })
  left.show()
  assert.deepEqual([again.canvas.viewbox().x, left.seen], [900, true])
  again.resize({ width: 844, height: 266 })
  assert.equal(left.resized(), false)
})

test('a view somebody left is taken up again only while a note with words stands in it', () => {
  const slate = made(grid(6, 5)), at = (x, y, width) => ({ x, y, width, height: 10 })
  assert.equal(stillShows(slate, at(0, 0, 800), PHONE), true)
  assert.equal(stillShows(slate, at(20, 20, 60), LAPTOP), true, 'close to one note')
  assert.equal(stillShows(slate, at(0, 0, 9000), LAPTOP), true, 'all of it, from far out')
  assert.equal(stillShows(slate, at(9000, 9000, 800), PHONE), false, 'the notes stand elsewhere now')
  assert.equal(stillShows(slate, at(-795, -1400, 800), PHONE), false, 'only a corner of one')
  assert.equal(stillShows(made([note('a', 0, 0, { text: ' ' })]), at(0, 0, 800), PHONE), false)
  assert.equal(stillShows(made([]), at(0, 0, 800), PHONE), false)
  assert.equal(stillShows(slate, null, PHONE), false)
})

test('where a person last looked is kept, a few slates of it, and sound or not at all', () => {
  const kept = new Map(), storage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) }
  assert.equal(lastView('s1', storage), null)
  keepLastView('s1', { x: 1.234, y: 2, width: 300, height: 200 }, { storage })
  assert.deepEqual(lastView('s1', storage), { x: 1.2, y: 2, width: 300, height: 200, seen: false })
  keepLastView('s1', { x: NaN, y: 2, width: 300, height: 200 }, { storage })
  assert.equal(lastView('s1', storage).x, 1.2)
  keepLastView('s1', { x: 5, y: 2, width: 300, height: 200 }, { seen: true, storage })
  assert.equal(lastView('s1', storage).seen, true)
  for (let i = 0; i < 60; i += 1) keepLastView(`t${i}`, { x: i, y: 0, width: 10, height: 10 }, { storage })
  assert.equal(lastView('s1', storage), null)
  assert.equal(JSON.parse([...kept.values()][0]).length, 40)
  storage.setItem([...kept.keys()][0], 'not json')
  assert.equal(lastView('t59', storage), null)
  assert.equal(keepLastView('s1', { x: 0, y: 0, width: 1, height: 1 }, { storage: { getItem: () => null, setItem() { throw new Error('full') } } }), undefined)
})
