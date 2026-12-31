// The preview of what a Keep keeps leaves the canvas in the same task that draws the kept run, right before it
// (conversation-preview.mjs takeDownPreviewsOf, SlateOperationListener). On the list beside the kept notes, its notes in
// the same places were read as frames around them, and the page kept another order than the server stored.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { showingPreview, takeDownPreviewsOf } from '../web/app/imports/api/common/conversation-preview.mjs'

const plan = (...operations) => ({ message: 'kept', operations })

test('the run that keeps a preview takes it down; a run of other notes leaves it up', () => {
  const engine = {}
  const down = []
  showingPreview(engine, ['preview-ig-1-frame', 'preview-ig-1-steps--badge-0', 'preview-caption'], () => down.push('ig-1'))
  showingPreview(engine, ['preview-n1', 'preview-caption'], () => down.push('n1'))
  assert.equal(takeDownPreviewsOf(engine, plan({ kind: 'add_nodes', ids: ['other'] })), 0, 'a teammate\'s run of other notes')
  assert.deepEqual(down, [])
  assert.equal(takeDownPreviewsOf(engine, plan({ kind: 'add_nodes', ids: ['ig-1-frame'] }, { kind: 'update_nodes', target: { ids: ['ig-1-frame'] }, changes: { order: 'back' } })), 1)
  assert.deepEqual(down, ['ig-1'])
  assert.equal(takeDownPreviewsOf(engine, plan({ kind: 'add_nodes', ids: ['ig-1-frame'] })), 0, 'once')
  // a change to notes already there: named by target
  assert.equal(takeDownPreviewsOf(engine, plan({ kind: 'delete_nodes', target: { ids: ['n1'] } })), 1)
  assert.deepEqual(down, ['ig-1', 'n1'])
})

test('a preview that went away is forgotten; the caption alone names no kept note', () => {
  const engine = {}
  let down = 0
  const forget = showingPreview(engine, ['preview-a'], () => { down++ })
  forget()
  assert.equal(takeDownPreviewsOf(engine, plan({ kind: 'add_nodes', ids: ['a'] })), 0)
  showingPreview(engine, ['preview-caption'], () => { down++ })
  assert.equal(takeDownPreviewsOf(engine, plan({ kind: 'add_nodes', ids: ['x'] })), 0)
  assert.equal(down, 0)
  assert.equal(takeDownPreviewsOf(null, plan()), 0)
})

test('the page takes the preview down right before it draws its own run, and a preview taken down stays down', () => {
  const listener = readFileSync(new URL('../web/app/imports/ui/components/SlateOperationListener.jsx', import.meta.url), 'utf8')
  // (restated 2026-12-31: with the plan itself, once the engine has taken it. A plan the engine refuses leaves the preview up, saved-edit-drawn.test.mjs)
  assert.match(listener, /const previewGoes = own \? \(\) => takeDownPreviewsOf\(slate\.v2 \?\? slate, runPlan\(run\)\) : null/)
  assert.match(listener, /onDraw: previewGoes,/)
  const draws = readFileSync(new URL('../web/app/imports/api/client/executeSlateOperations.js', import.meta.url), 'utf8')
  assert.match(draws, /const ownStep = \(draw\) => \{ onDraw\(\); return engine\.ownStep\(draw\) \}/)
  const preview = readFileSync(new URL('../web/app/imports/ui/components/useConversationPreview.js', import.meta.url), 'utf8')
  assert.match(preview, /const forget = showingPreview\(engine, \[\.\.\.wanted\], takeDown\)/)
  assert.match(preview, /onNotesReplaced\(\) \{ if \(gone\) return;/)
})
