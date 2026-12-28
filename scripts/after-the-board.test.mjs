// What nobody needs before a slate's notes are drawn never shares the line with them: the page that says "did not load" (2 KB, a
// request of its own) came before the board on a slow phone (2026-12-28).
// Run: node --test scripts/after-the-board.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test, { mock } from 'node:test'
import { afterTheBoard } from '../web/app/imports/api/client/after-the-board.mjs'

const app = (path) => readFileSync(new URL('../web/app/imports/' + path, import.meta.url), 'utf8')

/** A slate's page as its code comes: `canvas` its empty SVG, `nodes` what the slate holds, `drawn` a note on the screen. */
function page({ path = '/canvas/abc', search = '' } = {}) {
  const on = new Map(), at = { canvas: false, nodes: null, drawn: false, idle: [] }
  const win = {
    location: { pathname: path, search, get href() { return `https://app.example${path}${this.search}` } }, history: { state: null, replaceState(_state, _title, to) { win.location.search = new URL(to, 'https://app.example').search } },
    setTimeout: (go, ms) => setTimeout(go, ms), clearTimeout: (id) => clearTimeout(id), requestIdleCallback: (go) => at.idle.push(go), cancelIdleCallback: (id) => { at.idle[id - 1] = null },
    document: { querySelector: (what) => ((/data-node-id/.test(what) ? at.drawn : at.canvas) ? {} : null) }, get slate() { return at.nodes && { v2: { nodes: { allNodes: at.nodes } } } },
    addEventListener: (type, fn) => on.set(type, fn), removeEventListener: (type) => on.delete(type),
  }
  return { win, at, on, quiet: () => { for (const go of at.idle.splice(0)) go?.() }, say: (type, event) => on.get(type)?.({ preventDefault() {}, ...event }) }
}
const clock = (t) => { mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_700_000_000_000 }); t.after(() => mock.timers.reset()) }

test('it comes once the notes are drawn and the browser is idle, never with the canvas or the slate alone', (t) => {
  clock(t)
  const { win, at, quiet } = page(), ran = []
  afterTheBoard(win, () => ran.push('come'))
  const wait = (ms) => { mock.timers.tick(ms); quiet() }
  wait(2000)
  at.canvas = true; wait(500)
  at.nodes = []; wait(500)
  assert.deepEqual(ran, [], 'a full slate holds no notes for a moment, while they come')
  at.nodes = [{}, {}]; wait(1500)
  assert.deepEqual(ran, [], 'the canvas and the slate are here, no note is on the screen')
  at.drawn = true; mock.timers.tick(100)
  assert.deepEqual(ran, [], 'and not in the same breath as the notes')
  quiet()
  wait(20000)
  assert.deepEqual(ran, ['come'])
})

test('an empty slate, one with no note in sight, and one that never comes do not wait for ever', (t) => {
  clock(t)
  const after = ({ canvas, nodes }, ms) => { const p = page(), ran = []; Object.assign(p.at, { canvas, nodes }); afterTheBoard(p.win, () => ran.push(1)); mock.timers.tick(ms); p.quiet(); return ran.length }
  assert.deepEqual([after({ canvas: true, nodes: [] }, 2800), after({ canvas: true, nodes: [] }, 3100)], [0, 1], 'empty')
  assert.deepEqual([after({ canvas: true, nodes: [{}] }, 2800), after({ canvas: true, nodes: [{}] }, 3100)], [0, 1], 'no note in sight')
  assert.deepEqual([after({ canvas: false, nodes: null }, 14800), after({ canvas: false, nodes: null }, 15100)], [0, 1], 'no slate')
  const other = page({ path: '/library' }), ran = []
  afterTheBoard(other.win, () => ran.push(1))
  assert.equal(ran.length, 1, 'a page that shows no slate: at once')
  const left = page(), never = []
  afterTheBoard(left.win, () => never.push(1))()
  mock.timers.tick(20000); left.quiet()
  assert.deepEqual(never, [], 'called off')
})

test('the pages ask for it this way alone', () => {
  const guarded = app('ui/common/guarded.jsx')
  assert.match(guarded, /React\.useEffect\(\(\) => afterTheBoard\(window, \(\) => \{ bringPageStopped\(\)\.catch\(\(\) => \{\}\) \}\), \[\]\)/)
  // and a page that stops before that asks for its words at once
  assert.match(guarded, /if \(PageStopped\) return\n\s+authShellLost\(\)\n\s+this\.bring\(\)/)
  assert.equal(guarded.match(/bringPageStopped\(\)/g).length, 2)
})
