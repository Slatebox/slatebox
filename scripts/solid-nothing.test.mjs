// 3D on a slate where nothing stands up: a board, words or a picture stay in sight with one quiet line beside them, and
// only an empty slate gets the card in the middle. The app's own component under jsdom, on what the real engine builds.
// In a browser, with the slate turned: scripts/solid-nothing.spec.mjs.
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { createRequire } from 'node:module'
import { absent } from './dom-assert.mjs'
import { pathToFileURL } from 'node:url'

const { JSDOM } = await import(pathToFileURL(createRequire(new URL('../web/app/package.json', import.meta.url)).resolve('jsdom')).href)
const { window: win } = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/a1?view=3d', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'getComputedStyle']) Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const React = (await import('app:react')).default, { act } = await import('app:react'), { createRoot } = await import('app:react-dom/client')
const { solidEngine } = await import('slateboxjs/solid')
const { learn } = await import('../web/app/imports/api/common/solids/page.mjs')
const { boardStands } = await import('../web/app/imports/ui/common/boardPlaces.mjs')
const { default: SolidNothing } = await import('../web/app/imports/ui/components/solid/SolidNothing.jsx')
test.after(() => win.close())

const LINE = 'Boards, words and pictures stay flat in 3D. Notes with a fill color stand up.'
const note = (id, more = {}) => ({ options: { id, text: id, xPos: 0, yPos: 0, width: 180, height: 120, shape: 'rectangle', vectorPath: 'rectangle', backgroundColor: 'transparent', opacity: 1, ...more }, relationships: { associations: [] } })
const WORDS = note('Only words'), PICTURE = note('A picture', { backgroundColor: '#336699', image: 'https://example.com/a.png' }), SOLID = note('Solid', { backgroundColor: '#336699' })
const known = async (nodes) => learn(null, await solidEngine().build({ slate: { options: { id: 's', name: 'S' }, nodes } }))
const slateOf = (nodes, more = {}) => ({ v2: { nodes: { allNodes: nodes } }, ...more })

async function show(t, nodes, more = {}) {
  const at = win.document.body.appendChild(win.document.createElement('div')), root = createRoot(at), left = []
  t.after(async () => { await act(async () => root.unmount()); at.remove() })
  const page = {
    at, left, slate: more.slate ?? slateOf(nodes), text: () => at.textContent,
    card: () => at.querySelectorAll('.sb-solid-empty').length, line: () => at.querySelectorAll('.sb-solid-flat').length,
    draw: async (now, props = {}) => { page.slate.v2.nodes.allNodes = now; const knows = await known(now); await act(async () => root.render(React.createElement(SolidNothing, { slate: page.slate, known: knows, onLeave: () => left.push(1), ...props }))) },
  }
  await page.draw(nodes)
  return page
}
test.beforeEach(() => win.sessionStorage.clear())

test('an exhausted 3D build offers a way back even after the ordinary flat hint was dismissed', async (t) => {
  win.sessionStorage.setItem('slatebox:solid-flat', 'closed')
  const page = await show(t, [WORDS])
  assert.equal(page.line(), 0)
  const empty = await known([])
  empty.issues = [{ level: 'stop', code: 'too_complex' }]
  await page.draw([WORDS], { known: empty })
  assert.deepEqual([page.card(), page.line()], [1, 0])
  assert.match(page.text(), /Too much detail for this 3D view/)
  assert.doesNotMatch(page.text(), /This slate is empty/)
  await act(async () => page.at.querySelector('button').click())
  assert.equal(page.left.length, 1)
  await page.draw([WORDS], { known: { ...empty, flats: [{ noteId: 'one' }] } })
  assert.equal(page.card(), 0)
})

test('an empty slate says so in the middle, with the way back', async (t) => {
  const page = await show(t, [])
  assert.deepEqual([page.card(), page.line()], [1, 0])
  assert.match(page.text(), /This slate is empty/)
  await act(async () => page.at.querySelector('button').click())
  assert.equal(page.left.length, 1)
})

for (const [what, nodes] of Object.entries({ 'only words': [WORDS], 'one picture': [PICTURE], 'words and a picture': [WORDS, PICTURE] })) {
  test(`${what}: one quiet line, and no card over the slate`, async (t) => {
    const page = await show(t, nodes)
    assert.deepEqual([page.card(), page.line(), page.text()], [0, 1, LINE])
  })
}

const BOARD = { value: { title: 'Team board' }, frame: { x: 0, y: 0, width: 900, height: 600 } }
test('a board and no note of its own is not an empty slate: nothing is said while it loads, then the line, and the card once it is taken off', async (t) => {
  const slate = slateOf([], { creativeKind: 'workshop' }), page = await show(t, [], { slate })
  assert.equal(page.at.childElementCount, 0, 'the board has not come yet')
  let read = { value: BOARD.value, frame: null }
  const gone = boardStands(slate, 'main', () => read)
  await page.draw([])
  assert.equal(page.at.childElementCount, 0, 'it has its place, and is not drawn yet')
  read = BOARD
  await page.draw([])
  assert.deepEqual([page.card(), page.line(), page.text()], [0, 1, LINE])
  gone()
  await page.draw([])
  assert.deepEqual([page.card(), page.line()], [1, 0], 'taken off, the slate is empty')
})

test('the line goes with the first note that stands up, and is back while none does', async (t) => {
  const page = await show(t, [WORDS])
  await page.draw([WORDS, SOLID])
  assert.equal(page.at.childElementCount, 0)
  await page.draw([WORDS])
  assert.equal(page.line(), 1)
})

test('the last note taken off a moment before 3D has built again: nothing is said until it has', async (t) => {
  const page = await show(t, [SOLID])
  await page.draw([], { known: await known([SOLID]) })
  assert.equal(page.at.childElementCount, 0)
  await page.draw([])
  assert.equal(page.card(), 1)
})

test('it steps aside for a card or something said, and keeps clear of the list beside a picture', async (t) => {
  const page = await show(t, [WORDS])
  assert.equal(page.at.querySelectorAll('[role=status]').length, 1, 'read out once')
  await page.draw([WORDS], { aside: true })
  assert.equal(page.at.childElementCount, 0)
  await page.draw([WORDS], { over: true })
  absent(page.at, '[role=status]', 'back again, it is not read out a second time')
  assert.equal(page.at.querySelector('.sb-solid-flat').hasAttribute('data-over'), true)
})

test('an empty slate has its card whatever else is up, and the line comes with the first words on it', async (t) => {
  const page = await show(t, [])
  await page.draw([], { aside: true })
  assert.equal(page.card(), 1)
  await page.draw([WORDS])
  assert.deepEqual([page.card(), page.line()], [0, 1])
})

// last: closed is closed for the visit, which here is this file
test('closed, it stays away for the visit, also where the browser keeps nothing; the card of an empty slate does not', async (t) => {
  const page = await show(t, [WORDS])
  await act(async () => page.at.querySelector('[aria-label="Close"]').click())
  assert.equal(page.at.childElementCount, 0)
  assert.equal(win.sessionStorage.length, 1)
  win.sessionStorage.clear()
  const again = await show(t, [PICTURE])
  assert.equal(again.at.childElementCount, 0)
  const empty = await show(t, [])
  assert.equal(empty.card(), 1)
})
