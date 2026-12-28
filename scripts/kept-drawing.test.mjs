// A Keep in Ask Slatebox that changed the drawing alone is drawn by the page that kept it as its person's own step, so one
// Undo takes it back (server/methods/kept-drawing.mjs). An infographic is kept through infographics.create / .update, not
// slates.applyOperations: it was answered as someone else's change, and Undo had nothing to take back.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { drawingEdit, keptRevision } from '../web/app/server/methods/kept-drawing.mjs'

const board = { shareId: 'sh1' }
const write = (method, body) => ({ method, body })

test('an infographic made or changed on this slate is a change of its drawing, at the revision it was saved at', () => {
  const made = write('infographics.create', { shareId: 'sh1', revision: 5, outcome: 'saved' })
  const changed = write('infographics.update', { shareId: 'sh1', revision: 6, outcome: 'saved' })
  assert.equal(drawingEdit(made, board), true)
  assert.equal(drawingEdit(changed, board), true)
  assert.deepEqual([made, changed].map(keptRevision), [5, 6])
  // a plan saved on it, as before
  assert.equal(drawingEdit(write('slates.applyOperations', { revision: 7 }), board), true)
  assert.equal(keptRevision(write('slates.applyOperations', { revision: 7 })), 7)
})

test('a change that changed nothing names no revision: the one it answers with was there already, maybe a teammate\'s', () => {
  const same = write('infographics.update', { shareId: 'sh1', revision: 9, outcome: 'unchanged' })
  assert.equal(drawingEdit(same, board), true, 'nothing else to open for it')
  assert.equal(keptRevision(same), null)
})

test('a suggestion, a preview, another slate or a new slate is not a change of this drawing', () => {
  for (const body of [
    { shareId: 'sh1', revision: 4, outcome: 'suggested' },
    { shareId: 'sh1', revision: 4, outcome: 'preview' },
    { shareId: 'other', revision: 1, outcome: 'saved' },
    { shareId: null, revision: 1, outcome: 'saved' },
  ]) assert.equal(drawingEdit(write('infographics.create', body), board), false, JSON.stringify(body))
  assert.equal(drawingEdit(write('slates.applyOperations', { revision: 2, boardId: 'b1' }), board), false, 'a board')
  assert.equal(drawingEdit(write('library.add', { revision: 2 }), board), false)
})

test('the Keep answers with those revisions: the page draws them as its own (canvas-conversation.js)', () => {
  const source = readFileSync(new URL('../web/app/server/methods/canvas-conversation.js', import.meta.url), 'utf8')
  assert.match(source, /edits\.every\(\(edit\) => drawingEdit\(edit, board\)\)/)
  assert.match(source, /const revisions = edits\.map\(keptRevision\)\.filter\(Number\.isInteger\)/)
})
