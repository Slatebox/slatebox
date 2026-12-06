// The editor's view cull behind its flag (perf/editor-viewcull-flag, 2026-12-06): Meteor.settings.public.editorViewCull
// (default false) or this browser's override (localStorage slatebox:editorViewCull '1'/'0'). Flag off: an editor never
// culls and the view-only surfaces cull exactly as before (the engine is asked for { minNotes: 150 } and nothing else).
// Flag on: the editor asks for the engine's editor mode (core/viewCull.ts editor: true, keyboard: 'hold'). The
// per-path proofs with the cull on (connectors, plugs, text fits, selection, export, undo, Tab, collaborators) are the
// engine's tests/unit/viewCullEditor.test.ts and tests/e2e/view-cull-editor.spec.ts; the app in a browser with the flag
// on is editor-view-cull.spec.mjs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  CULL_MIN_NOTES, EDITOR_CULL_KEY, EDITOR_CULL_OPTIONS, cullView, editorCullOn, rectOfNote, CULLED,
} from '../web/app/imports/ui/common/viewCull.mjs'

const read = (p) => readFileSync(new URL(`../web/app/${p}`, import.meta.url), 'utf8')
const store = (value) => ({ getItem: (k) => (k === EDITOR_CULL_KEY ? value : null) })

function fakeSlate(n) {
  const calls = []
  return {
    calls,
    nodes: { allNodes: Array.from({ length: n }, (_, i) => ({ options: { id: `n${i}` } })) },
    viewCull: { async enable(o) { calls.push(['enable', o]) }, disable() { calls.push(['disable']) }, enabled: () => true },
  }
}

test('the flag is off unless the setting is true; this browser can turn it on or off; storage that throws is ignored', () => {
  assert.equal(EDITOR_CULL_KEY, 'slatebox:editorViewCull')
  assert.equal(editorCullOn(), false)
  assert.equal(editorCullOn({ settings: {} }), false)
  assert.equal(editorCullOn({ settings: { public: {} } }), false)
  assert.equal(editorCullOn({ settings: { public: { editorViewCull: 'yes' } } }), false, 'only true turns it on')
  assert.equal(editorCullOn({ settings: { public: { editorViewCull: true } } }), true)
  assert.equal(editorCullOn({ settings: { public: { editorViewCull: false } }, storage: store('1') }), true)
  assert.equal(editorCullOn({ settings: { public: { editorViewCull: true } }, storage: store('0') }), false)
  assert.equal(editorCullOn({ settings: { public: { editorViewCull: true } }, storage: store('maybe') }), true, 'anything else: the setting')
  assert.equal(editorCullOn({ settings: { public: {} }, storage: () => store('1') }), true, 'storage given as a getter')
  const blocked = () => { throw new Error('SecurityError') }
  assert.equal(editorCullOn({ settings: { public: { editorViewCull: true } }, storage: blocked }), true)
  assert.equal(editorCullOn({ settings: { public: {} }, storage: { getItem: blocked } }), false)
})

test('cullView asks for the editor mode only for an editor; a viewer is asked exactly what it was before', async () => {
  assert.deepEqual(EDITOR_CULL_OPTIONS, { editor: true, keyboard: 'hold' })
  assert.ok(Object.isFrozen(EDITOR_CULL_OPTIONS))
  const viewer = fakeSlate(3)
  assert.equal(await cullView(viewer, { count: false }), true)
  assert.deepEqual(viewer.calls, [['enable', { minNotes: CULL_MIN_NOTES }]], 'flag-off surfaces: byte-identical request')
  const editor = fakeSlate(3)
  assert.equal(await cullView(editor, { count: false, editor: true }), true)
  assert.deepEqual(editor.calls, [['enable', { minNotes: 150, editor: true, keyboard: 'hold' }]])
  const small = fakeSlate(10)
  assert.equal(await cullView(small, { editor: true }), false, 'counted: a small slate does not fetch the cull')
  assert.deepEqual(small.calls, [])
})

test('Canvas: the view-only cull is unchanged; the editor culls only behind the flag, read once, and never as a viewer', () => {
  const canvas = read('imports/ui/pages/Canvas.jsx')
  // The view-only effect, as it was.
  assert.match(canvas, /if \(!cullEngine \|\| !viewOnly\) return undefined\n\s+cullView\(cullEngine, \{ count: false \}\)\n\s+return \(\) => uncullView\(cullEngine\)\n\s+\}, \[cullEngine, viewOnly\]\)/)
  // The editor's: off unless the flag, never on a view-only canvas (that one culls as a viewer), turned off on unmount.
  assert.match(canvas, /const editorCull = React\.useMemo\(\(\) => editorCullOn\(\{ settings: Meteor\.settings, storage: \(\) => globalThis\.localStorage \}\), \[\]\)/)
  assert.match(canvas, /if \(!cullEngine \|\| viewOnly \|\| !editorCull\) return undefined\n\s+cullView\(cullEngine, \{ count: false, editor: true \}\)\n\s+return \(\) => uncullView\(cullEngine\)\n\s+\}, \[cullEngine, viewOnly, editorCull\]\)/)
  assert.equal((canvas.match(/(?<!un)cullView\(cullEngine/g) || []).length, 2, 'two places turn the cull on, no more')
  // The drill's fallback measure goes through rectOfNote (a note set aside reads laid out).
  assert.match(canvas, /screenBoxIn\(canvas\.getBoundingClientRect\(\), rectOfNote\(note\)\)/)
  assert.doesNotMatch(canvas, /note\.getBoundingClientRect\(\)/)
})

test('rectOfNote with the cull off reads the note as before (the drill fallback is unchanged when nothing is set aside)', () => {
  let reads = 0
  const el = { hasAttribute: () => false, getBoundingClientRect: () => { reads++; return { left: 1, top: 2, width: 3, height: 4 } } }
  assert.deepEqual(rectOfNote(el), { left: 1, top: 2, width: 3, height: 4 })
  assert.equal(reads, 1)
  assert.equal(CULLED, 'data-sb-culled')
})

test('settings.example.json ships the flag off, documented', () => {
  const settings = JSON.parse(read('settings.example.json'))
  assert.equal(settings.public.editorViewCull, false)
  assert.match(settings.public['//editorViewCull'], /Off unless true/)
  assert.match(settings.public['//editorViewCull'], /slatebox:editorViewCull/)
})

test('the engine the app is built with has the editor mode, when it has it (core/viewCull.ts ViewCullOptions)', () => {
  let types = ''
  try { types = readFileSync(new URL('../web/app/node_modules/slateboxjs/dist/core/viewCull.d.ts', import.meta.url), 'utf8') } catch { return }
  if (!types.includes('editor?:')) return // an older engine: the flag stays off in practice (enable ignores the mode)
  assert.match(types, /keyboard\?: boolean \| 'hold'/)
})
