// The composited camera's wiring in the app (web/app/imports/ui/common/gpuCamera.mjs): the engine's gpuCamera attached to
// slates only looked at (the live presenter: Present, a course, the library's live slate and full view; a view-only
// canvas), before the slate loads and before anything pins the view cull, never in the editor, with this browser's
// switch to turn it off. The browser side (the layer moves while the viewBox stays, it commits on landing, frame rate at
// 4x CPU, looks the same at rest) is gpu-camera.spec.mjs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { GPU_CAMERA_KEY, composeCamera, gpuCameraOn } from '../web/app/imports/ui/common/gpuCamera.mjs'

const read = (p) => readFileSync(new URL(`../web/app/${p}`, import.meta.url), 'utf8')
const store = (v) => ({ getItem: (k) => (k === GPU_CAMERA_KEY ? v : null) })

test("on by default, off with this browser's switch, and never throws on blocked storage", () => {
  assert.equal(GPU_CAMERA_KEY, 'slatebox:gpuCamera')
  assert.equal(gpuCameraOn(), true)
  assert.equal(gpuCameraOn({ storage: store(null) }), true)
  assert.equal(gpuCameraOn({ storage: store('1') }), true)
  assert.equal(gpuCameraOn({ storage: store('0') }), false)
  assert.equal(gpuCameraOn({ storage: () => { throw new Error('blocked') } }), true)
})

test("composeCamera attaches through the engine, or answers null (off, no canvas, an engine without it, a failure)", async () => {
  const slate = { canvas: { node: {} } }
  const handle = { destroy() {} }
  const seen = []
  const engine = { gpuCamera: async (s) => { seen.push(s); return handle } }
  assert.equal(await composeCamera(slate, { load: async () => engine }), handle)
  assert.deepEqual(seen, [slate])
  assert.equal(await composeCamera(slate, { load: async () => engine, storage: store('0') }), null)
  assert.equal(await composeCamera({}, { load: async () => engine }), null)
  assert.equal(await composeCamera(slate, { load: async () => ({}) }), null)
  assert.equal(await composeCamera(slate, { load: async () => { throw new Error('no chunk') } }), null)
  assert.equal(await composeCamera(slate, { load: async () => ({ gpuCamera: async () => { throw new Error('no page') } }) }), null)
})

test("the live presenter attaches it before the cull is pinned and the slate loads, and lets it go on destroy", () => {
  const src = read('imports/ui/components/presentations/livePresenter.mjs')
  const attach = src.indexOf('await composeCamera(slate')
  assert.ok(attach > 0)
  assert.ok(attach < src.indexOf('pinView(slate, startBox)'), 'attached before the first stop is pinned')
  assert.ok(attach < src.indexOf('await slate.loadJSON(presented'), 'attached before the slate loads')
  assert.match(src, /function destroy\(\) \{[\s\S]{0,120}gpu\?\.destroy\(\)/)
})

test("with it, a flight changes the step's dims once the camera lands; the step's own notes leave at once", () => {
  const src = read('imports/ui/components/presentations/livePresenter.mjs')
  assert.match(src, /const own = gpu \? hideOwn\(index, override\) : paint\(index, \{ hideOwn: true, override \}\)/)
  assert.match(src, /if \(!landedHere\(\)\) return\n\s+if \(gpu\) paint\(index, \{ hideOwn: true, override \}\)\n\s+rest\(\)\n\s+reveal\(index, own, override\)/)
  // an instant write fades nothing, the next one fades as before
  assert.match(src, /el\.style\.transitionDuration = '0s'/)
  assert.match(src, /if \(el\.style\.transitionDuration && text !== '0'\) el\.style\.transitionDuration = ''/)
})

test("with it, the next page of a design stands there as the camera sets out: the one before goes once it has landed", () => {
  const src = read('imports/ui/components/presentations/livePresenter.mjs')
  assert.match(src, /if \(gpu && deck\.pages\) showPage\(index\)\n\s+const own = gpu \?/)
  assert.match(src, /function showPage\(index\) \{\n[^\n]*level > 0 && nodeEl\(id\)/)
})

test("the library's live slate (and its full view) attaches it before the slate loads; a view-only canvas only while view-only", () => {
  const lib = read('imports/ui/components/library/LibraryLiveSlate.jsx')
  assert.ok(lib.indexOf('gpu = await composeCamera(slate') > 0)
  // the slate loads in slices since boot TBT (2026-12-14): the camera is still attached before the first piece
  assert.ok(lib.indexOf('await loadSlateInSlices(slate, notesOnly') > 0)
  assert.ok(lib.indexOf('gpu = await composeCamera(slate') < lib.indexOf('await loadSlateInSlices(slate, notesOnly'))
  assert.match(lib, /gpu\?\.destroy\(\)[\s\S]{0,80}slate\?\.destroy\?\.\(\)/)
  const canvas = read('imports/ui/pages/Canvas.jsx')
  assert.match(canvas, /if \(!cullEngine \|\| !viewOnly\) return undefined\n\s+let gone = false\n\s+let gpu = null\n\s+composeCamera\(cullEngine/)
  assert.equal((canvas.match(/composeCamera\(/g) || []).length, 1)
})
