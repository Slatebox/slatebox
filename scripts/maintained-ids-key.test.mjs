// The canvas re-applies resize and turn handles when the notes a recipe keeps change, not each time an equal set of
// them is stored again. TRAIN 2 TEST (2026-12-06): the enterprise chunk, deferred to the first key or press by the
// first-load fix, mounted CanvasRecipes at the press that began a resize; it stored a fresh empty Set, the canvas
// effect keyed on the Set's identity called updateSelectionResizeRotate, and the resize stopped mid-gesture
// (the note froze, its outline went on: engine tests/e2e/app-rotate-middrag.spec.ts cornerError 13.9).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { noteIdsKey } from '../web/app/imports/ui/common/noteIdsKey.mjs'

const canvas = readFileSync(process.env.CANVAS_JSX || new URL('../web/app/imports/ui/pages/Canvas.jsx', import.meta.url), 'utf8')

test('an equal set of kept notes gives the same key; a changed one does not', () => {
  assert.equal(noteIdsKey(new Set()), noteIdsKey(new Set()))
  assert.equal(noteIdsKey(undefined), noteIdsKey(new Set()))
  assert.equal(noteIdsKey(new Set(['b', 'a'])), noteIdsKey(new Set(['a', 'b'])))
  assert.notEqual(noteIdsKey(new Set(['a'])), noteIdsKey(new Set()))
  assert.notEqual(noteIdsKey(new Set(['a', 'b'])), noteIdsKey(new Set(['a'])))
  assert.notEqual(noteIdsKey(new Set(['a,b'])), noteIdsKey(new Set(['a', 'b'])))
})

test('the canvas re-applies the handles on the kept ids, never on a new Set of the same ids', () => {
  const effect = canvas.match(/React\.useEffect\(\(\) => \{ slate\.current\?\.v2\?\.updateSelectionResizeRotate\?\.\(\) \}, \[([^\]]*)\]\)/)
  assert.ok(effect, 'the handles effect is in Canvas.jsx')
  assert.equal(effect[1], 'maintainedKey', 'keyed on the ids (noteIdsKey), not the Set identity')
  assert.match(canvas, /const maintainedKey = noteIdsKey\(maintainedIds\)/)
})

test('React runs a [key] effect once for two equal Sets stored one after the other', () => {
  // What useEffect compares: Object.is on each dependency.
  const runs = (deps) => deps.reduce((n, d, i) => n + (i === 0 || !Object.is(d, deps[i - 1]) ? 1 : 0), 0)
  const stored = [new Set(), new Set()]
  assert.equal(runs(stored), 2, 'the Set itself changes identity: the old effect ran twice')
  assert.equal(runs(stored.map(noteIdsKey)), 1)
})
