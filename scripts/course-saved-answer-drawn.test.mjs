// A learner's saved answer is drawn on the course stop after a reload (r34/r35 TEST leave-save walks 2026-12-17: a
// marker dropped on a course stop came back empty after the reload 3 times in 160, though the server had the answer).
// CourseSlatePlayer finds the stop's board in a ref (specs, filled as loadSlate reads a slate) and hands it to
// useComponentTaking, whose effect starts the learner's attempt from their saved answer. When the course slate was read
// before the enrollment came back (the read ahead won), a render React was already doing for a state set to the value
// it had found the board first: React bails out of such a render (nothing of its own changed) and keeps its hook state
// but throws its effects away, so the attempt never started and the board was drawn empty, for good. loadSlate now bumps
// a state as it fills the ref, so the render that finds the board is a change React commits.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('the hazard, as React has it: a render that finds a ref-held value in a bailed-out render never runs its effect', async () => {
  const { JSDOM } = appRequire('jsdom')
  const dom = new JSDOM('<div id="root"></div>')
  const saved = { window: globalThis.window, document: globalThis.document, act: globalThis.IS_REACT_ACT_ENVIRONMENT }
  globalThis.window = dom.window
  globalThis.document = dom.window.document
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const React = appRequire('react')
  const { createRoot } = appRequire('react-dom/client')
  const { act } = React
  try {
    const run = async (bump) => {
      const started = []
      let api = null
      // the player's shape: its bar's measure (a state), the boards in a ref, the stop's attempt started in an effect
      function Player() {
        const [, setBar] = React.useState(0)
        const [, setSpecsRead] = React.useState(0)
        const specs = React.useRef(new Map())
        const board = specs.current.get('stop') ?? null
        const sourceKey = board ? 'course:stop' : 'none'
        React.useEffect(() => { if (board) started.push(sourceKey) }, [sourceKey])
        api = {
          measure: (h) => setBar(h),
          loadSlate: () => { specs.current.set('stop', { model: 'scale' }); if (bump) setSpecsRead((n) => n + 1) },
        }
        return null
      }
      const root = createRoot(dom.window.document.getElementById('root'))
      await act(async () => { root.render(React.createElement(Player)) })
      await act(async () => { api.measure(64) })
      // the slate comes in while the bar is measured again at the same height
      await act(async () => { api.loadSlate(); api.measure(64) })
      // the presenter mounts later: a real change
      await act(async () => { api.measure(70) })
      await act(async () => { root.unmount() })
      return started
    }
    assert.deepEqual(await run(false), [], 'read from the ref alone: the attempt never starts')
    assert.deepEqual(await run(true), ['course:stop'], 'bumped as the ref fills: it starts')
  } finally {
    globalThis.window = saved.window
    globalThis.document = saved.document
    globalThis.IS_REACT_ACT_ENVIRONMENT = saved.act
  }
})

test('CourseSlatePlayer bumps a state as loadSlate fills its boards, before anything else can render', () => {
  const player = read('web/app/imports/ui/components/learn/CourseSlatePlayer.jsx')
  assert.match(player, /const \[, setSpecsRead\] = useState\(0\)/)
  assert.match(player, /for \(const b of own\) specs\.current\.set\(b\.id, b\)\n\s*setSpecsRead\(\(n\) => n \+ 1\)\n/)
  // the stop's board is still read from the ref in render (what the bump makes safe)
  assert.match(player, /const spec = componentId \? specs\.current\.get\(componentId\) \|\| null : null/)
  // and that board is what starts the learner's attempt from their saved answer
  assert.match(player, /kind: 'course', itemId, componentId, stopId: stop\?\.id, board: spec\.model, saved: components\[componentId\] \|\| null/)
  const taking = read('web/app/imports/ui/components/learn/useComponentTaking.js')
  assert.match(taking, /const visitor = !course && taking && signedOut/, 'a course is never a visitor\'s: its attempt always starts')
  assert.match(taking, /if \(!taking\) return\n\s*if \(visitor\) return\n\s*start\(\)/)
})
