// Finding B3 (infographics review, 2026-12-03): the welcome kinds still asked the model for raw SVG (templateDetails),
// and processConversation now leaves such a note out. The kinds build charts and diagrams from notes (role shapes,
// short labels, icons, lines), never as a picture or drawing code; a picture that still arrives is logged and said.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import KINDS from '../web/app/server/methods/ai/generation-kinds-data.mjs'
import { SKIPPED_PICTURE_WORDS, skippedPictureLog, skippedPictureNotes } from '../web/app/server/methods/ai/skipped-pictures.mjs'

test('no welcome kind asks for SVG or templateDetails, in its prompts or its tool schema', () => {
  assert.ok(KINDS.length >= 7)
  for (const kind of KINDS) {
    const text = JSON.stringify(kind)
    assert.doesNotMatch(text, /templateDetails|svgString|<svg|\bsvg\b/i, `${kind._id} still offers raw SVG`)
  }
  // the kinds that drew charts before now say how: from notes
  for (const id of ['marketing-expert', 'expert-collaborator', 'timeline-visualizer', 'dynamic-presentation']) {
    const kind = KINDS.find((k) => k._id === id)
    assert.ok(kind, id)
    assert.match(JSON.stringify(kind), /from notes: shapes that fit each part's role, short labels, icons and connecting lines/, id)
  }
})

test('a picture that still arrives is found, logged with its kind, and said plainly', () => {
  const notes = [{ id: 'a', description: 'Plan' }, { id: 'b', templateDetails: { svgString: '<svg/>' } }, null]
  assert.deepEqual(skippedPictureNotes(notes).map((n) => n.id), ['b'])
  assert.deepEqual(skippedPictureNotes(undefined), [])
  assert.equal(SKIPPED_PICTURE_WORDS, 'A picture was skipped.')
  const line = skippedPictureLog(1, { kind: 'generation', conversation: 'c1', shareId: 's1' })
  assert.match(line, /^\[welcome\] 1 picture the model drew as raw SVG skipped /)
  assert.match(line, /"kind":"generation"/)
  assert.doesNotMatch(skippedPictureLog(2), /picture the/)
  // processConversation says it in the conversation and logs it, never silently
  const pc = readFileSync(new URL('../web/app/server/methods/ai/processConversation.js', import.meta.url), 'utf8')
  assert.match(pc, /const skipped = skippedPictureNotes\(parsedResponse\.notes\)\.length/)
  assert.match(pc, /console\.warn\(skippedPictureLog\(skipped, \{ kind: aiOpts\.type \?\? aiOpts\.feature \?\? null/)
  assert.match(pc, /text: SKIPPED_PICTURE_WORDS,/)
  assert.match(pc, /const addNote = !note\.templateDetails/)
})

// Asked with tool choice "auto" (Muse), an agent told to write an outline first answered with the outline and stopped:
// nothing was drawn (TEST, 2026-12-24, both timelines of ten requests).
test('no kind tells the agent to write something out before it draws', () => {
  for (const kind of KINDS) for (const prompt of kind.ai?.decisionTree?.inline?.prompts ?? []) {
    assert.doesNotMatch(String(prompt), /Only once this outline is produced|(?<!plan )\bCreate an outline|Begin by formulating/i, kind._id)
  }
  for (const id of ['timeline-visualizer', 'dynamic-presentation', 'pitch-deck-writer']) {
    const said = KINDS.find((kind) => kind._id === id).ai.decisionTree.inline.prompts.join(' ')
    assert.match(said, /only for you: never write it out as an answer\./, id)
    assert.match(said, /Your whole answer is one call of the respond function/, id)
  }
})
