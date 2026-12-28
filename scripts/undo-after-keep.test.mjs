import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { canvasStep, keysGoToCanvas, undoKeyOf } from '../web/app/imports/api/common/undo-after-keep.mjs'

const read = (p) => readFileSync(new URL('../web/app/imports/ui/' + p, import.meta.url), 'utf8')
const key = (over) => ({ key: 'z', code: 'KeyZ', ctrlKey: false, metaKey: false, shiftKey: false, ...over })

test('the keys the engine reads as Undo and Redo, and no others', () => {
  assert.equal(undoKeyOf(key({ metaKey: true })), 'undo')
  assert.equal(undoKeyOf(key({ ctrlKey: true })), 'undo')
  assert.equal(undoKeyOf(key({ metaKey: true, shiftKey: true, key: 'Z' })), 'redo')
  assert.equal(undoKeyOf(key({ ctrlKey: true, key: 'y', code: 'KeyY' })), 'redo')
  assert.equal(undoKeyOf(key({ ctrlKey: true, key: 'я', code: 'KeyZ' })), 'undo', 'another layout, by the key\'s place')
  assert.equal(undoKeyOf(key({ ctrlKey: true, shiftKey: true, key: 'Y', code: 'KeyY' })), null)
  assert.equal(undoKeyOf(key({})), null, 'z alone is a letter')
  assert.equal(undoKeyOf(key({ metaKey: true, key: 'a', code: 'KeyA' })), null)
  assert.equal(undoKeyOf(null), null)
  assert.equal(undoKeyOf(key({ ctrlKey: true, altKey: true, key: 'ż', code: 'KeyZ' })), null, 'AltGr+Z types a letter')
  assert.equal(undoKeyOf(key({ ctrlKey: true, altKey: true, shiftKey: true, key: 'Ż', code: 'KeyZ' })), null)
  assert.equal(undoKeyOf(key({ ctrlKey: true, altKey: true, key: 'y', code: 'KeyY' })), null)
})

test('the box hands them over only after a Keep, while it is empty, untouched, and nothing is being made or previewed', () => {
  assert.equal(keysGoToCanvas({ kept: true, text: '' }), true)
  assert.equal(keysGoToCanvas({ kept: false, text: '' }), false, 'nothing kept, or typed in since')
  assert.equal(keysGoToCanvas({ kept: true, text: 'a' }), false)
  assert.equal(keysGoToCanvas({ kept: true, text: '', busy: 'asking' }), false)
  assert.equal(keysGoToCanvas({ kept: true, text: '', preview: { id: 'p' } }), false)
})

test('the step is the Undo button\'s: only for whom it is shown, and only one the engine can take', () => {
  const calls = []
  const slate = { canUndo: () => true, canRedo: () => false, undo: () => calls.push('undo'), redo: () => calls.push('redo') }
  assert.equal(canvasStep(slate, 'undo', true), true)
  assert.equal(canvasStep(slate, 'redo', true), false)
  assert.equal(canvasStep(slate, 'undo', false), false, 'a view-only person')
  assert.equal(canvasStep(null, 'undo', true), false)
  assert.deepEqual(calls, ['undo'])
})

test('Ask Slatebox arms it at every Keep, and typing disarms it', () => {
  const src = read('components/NativeCanvasConversation.jsx')
  assert.equal(src.match(/keptQuiet\.current=true\n\s*setDraft\(null\);inFlight\.current=false;setBusy\(null\)\n\s*(focusMessageAfterReload\(shareId\)\n\s*)?onKeep\(/g)?.length, 3, 'the board, the drawing and the other Keep')
  assert.match(src, /const type = value => \{keptQuiet\.current=false;setText\(value\)/)
  assert.match(src, /onChange=\{type\}/)
  assert.match(src, /keptQuiet\.current=false\n\s*inFlight\.current=true;setBusy\('asking'\)/, 'a new request too, also one that is pressed')
  assert.match(src, /onKeyFirst=\{event=>\{const kind=undoKeyOf\(event\);return Boolean\(kind && onCanvasKey && keysGoToCanvas\(\{kept:keptQuiet\.current,text,busy,preview:draft\}\) && onCanvasKey\(kind\)\)\}\}/)
  assert.match(read('components/ConversationPanel.jsx'), /if \(onKeyFirst\?\.\(event\)\) \{ event\.preventDefault\(\); return \}/)
  assert.match(read('pages/Canvas.jsx'), /onCanvasKey=\{kind=>canvasStep\(slate\.current, kind, showTools\)\}/, 'the same rule as the Undo button: shown with the tools')
  assert.match(read('pages/Canvas.jsx'), /showTools && slate\.current && <React\.Suspense fallback=\{null\}><UndoRedoControls /)
})
