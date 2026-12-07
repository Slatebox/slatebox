// The view cull's wiring in the app (web/app/imports/ui/common/viewCull.mjs): the engine's slate.viewCull turned on for
// slates only looked at (the live presenter's courses and decks, view-only canvases, the library's preview), after
// whatever measures notes, the course stop pinned for the player's answer guard, and never in the editor. The browser
// side (looks the same at rest, measuring after it is on, keyboard, a phone following) is learn-view-cull.spec.mjs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { CULLED, CULL_MIN_NOTES, PIN_PAD, cullView, measureView, noteCount, pinBox, pinView, rectOfNote, uncullView } from '../web/app/imports/ui/common/viewCull.mjs'

const read = (p) => readFileSync(new URL(`../web/app/${p}`, import.meta.url), 'utf8')

function fakeSlate(n, { fails = false } = {}) {
  const calls = []
  let on = false
  return {
    calls,
    nodes: { allNodes: Array.from({ length: n }, (_, i) => ({ options: { id: `n${i}` } })) },
    viewCull: {
      async enable(o) { calls.push(['enable', o]); if (fails) throw new Error('no chunk'); on = true },
      disable() { calls.push(['disable']); on = false },
      enabled: () => on,
      pin(b) { calls.push(['pin', b]) },
      measure(fn) { calls.push(['measure']); return fn() },
    },
  }
}

test('cullView turns the cull on at CULL_MIN_NOTES notes and more, never throws, and says whether it runs', async () => {
  assert.equal(CULL_MIN_NOTES, 150)
  const small = fakeSlate(149)
  assert.equal(await cullView(small), false)
  assert.deepEqual(small.calls, [], 'a small slate does not even fetch the cull')
  const big = fakeSlate(1275)
  assert.equal(await cullView(big), true)
  assert.deepEqual(big.calls, [['enable', { minNotes: 150 }]])
  // a canvas whose notes are still coming: asked whatever the count (the engine counts them as they come)
  const loading = fakeSlate(3)
  assert.equal(await cullView(loading, { count: false }), true)
  assert.equal(await cullView(fakeSlate(400, { fails: true })), false)
  assert.equal(await cullView({ nodes: { allNodes: [] } }), false, 'an engine without the cull draws everything, as before')
  assert.equal(await cullView(null), false)
  assert.equal(noteCount(big), 1275)
  uncullView(big)
  assert.deepEqual(big.calls.at(-1), ['disable'])
  uncullView(null)
})

test('pinBox keeps a course stop and a margin around it; pinView and measureView reach the engine or step aside', () => {
  assert.equal(PIN_PAD, 0.25)
  assert.deepEqual(pinBox({ x: 100, y: 200, width: 1800, height: 658 }), { x: -350, y: -250, width: 2700, height: 1558 })
  assert.equal(pinBox(null), null)
  assert.equal(pinBox({ x: 0, y: 0, width: 0, height: 10 }), null)
  assert.equal(pinBox({ x: NaN, y: 0, width: 10, height: 10 }), null)
  const s = fakeSlate(200)
  pinView(s, { x: 0, y: 0, width: 100, height: 40 })
  assert.deepEqual(s.calls, [['pin', { x: -25, y: -25, width: 150, height: 90 }]])
  assert.equal(measureView(s, () => 42), 42)
  assert.deepEqual(s.calls.at(-1), ['measure'])
  assert.equal(measureView({}, () => 7), 7)
  pinView(null, null)
})

test('the live presenter asks for the cull before a big slate loads (the first stop pinned), centres after it applies; pins the learn stop', () => {
  // course-perf 2026-12-07: turned on last, the cull came 22-29 s into the AI course at 4x CPU, after every note was laid
  // out, measured and styled. A big slate asks for it before loadJSON (the engine sets aside what is far from the view as
  // the load ends); the words are centred once it applies: the notes laid out at once, the set-aside ones while idle.
  const src = read('imports/ui/components/presentations/livePresenter.mjs')
  const early = src.indexOf('culling = cullView(slate, { count: false })')
  const pinned = src.indexOf('pinView(slate, startBox)')
  const load = src.indexOf('await slate.loadJSON(presented, false, true)')
  const fonts = src.indexOf('await doc.fonts?.ready')
  const applied = src.indexOf('if (culling) await culling')
  const centred = src.indexOf('node.centerText?.()')
  const learner = src.indexOf('const learner = learning ? await mountLearner(')
  const late = src.indexOf('  if (!early) cullView(slate)\n')
  assert.ok(pinned > 0 && early > pinned && load > early, 'the first stop pinned, the cull asked for, then the slate loaded')
  assert.ok(fonts > load && applied > fonts && centred > applied && learner > centred, 'fonts, the cull applied, words, boards: in that order')
  assert.match(src, /const early = \(presented\.nodes\?\.length \|\| 0\) >= CULL_MIN_NOTES/)
  assert.match(src, /if \(node\?\.svgGroup\?\.node\?\.hasAttribute\?\.\(CULLED\)\) \{ if \(facesCame\) later\.push\(node\) \}/)
  assert.ok(late > learner, 'a slate that was small as it loaded is culled once its boards are drawn, as before')
  assert.match(src, /if \(learning && !same\) pinView\(slate, deck\.steps\[index\]\?\.box\)/)
})

test('view-only canvases and previews cull; the editor never does', () => {
  const canvas = read('imports/ui/pages/Canvas.jsx')
  assert.match(canvas, /const viewOnly = phoneView \|\| Boolean\(accessLevel\.current\.isReadOnly\)/)
  assert.match(canvas, /if \(!cullEngine \|\| !viewOnly\) return undefined\n\s+cullView\(cullEngine, \{ count: false \}\)\n\s+return \(\) => uncullView\(cullEngine\)/)
  assert.match(canvas, /\}, \[cullEngine, viewOnly\]\)/)
  const snap = read('imports/ui/components/SnapSlate.jsx')
  const load = snap.indexOf('snap.loadJSON(JSON.stringify(ss))')
  const boards = snap.indexOf('await drawSlateBoards(')
  const on = snap.indexOf('cullView(snap.v2 ?? snap)')
  assert.ok(load > 0 && boards > load && on > boards, 'a preview culls once it and its boards are drawn')
})

test('the engine the app is built with carries what the app calls (pin, measure), when it has the cull', () => {
  const dts = new URL('../web/app/node_modules/slateboxjs/dist/core/viewCullHandle.d.ts', import.meta.url)
  if (!existsSync(dts)) return
  const types = readFileSync(dts, 'utf8')
  for (const name of ['enable(', 'disable(', 'pin(', 'measure<', 'stats(']) assert.ok(types.includes(name), name)
})

test('rectOfNote lays a set-aside note out for its own measure and sets it aside again; the answer guard measures through it', () => {
  assert.equal(CULLED, 'data-sb-culled', 'the engine CULLED attribute (core/viewCullHandle.ts)')
  const attrs = new Set()
  const seen = []
  const el = {
    hasAttribute: (a) => attrs.has(a),
    removeAttribute: (a) => attrs.delete(a),
    setAttribute: (a) => attrs.add(a),
    // display:none reads as nothing: a zero box while the attribute is on
    getBoundingClientRect() { const r = attrs.has(CULLED) ? { left: 0, right: 0, top: 0, bottom: 0 } : { left: -900, right: -700, top: 10, bottom: 60 }; seen.push(r); return r },
  }
  assert.deepEqual(rectOfNote(el), { left: -900, right: -700, top: 10, bottom: 60 }, 'a note in layout measures as it is')
  attrs.add(CULLED)
  assert.deepEqual(rectOfNote(el), { left: -900, right: -700, top: 10, bottom: 60 }, 'a set-aside note is laid out for the measure')
  assert.equal(attrs.has(CULLED), true, 'and set aside again after it')
  assert.equal(rectOfNote(null), null)
  // CourseSlatePlayer's frameAnswer (the wrong-answer guard) reads the question and reveal through rectOfNote
  const player = read('imports/ui/components/learn/CourseSlatePlayer.jsx')
  const guard = player.slice(player.indexOf('const frameAnswer'), player.indexOf('answerCutOff(rects'))
  assert.match(guard, /rectOfNote\(host\.querySelector/)
  assert.doesNotMatch(guard, /\)\?\.getBoundingClientRect\(\)/)
})
