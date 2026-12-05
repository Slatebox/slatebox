// growth tick 49: on a slate that holds a board (the launch-day slates open on a launch plan), a request for a
// new drawing or notes is drawn beside the board by the slate's conversation, never refused by the board's turn.
import { strict as assert } from 'node:assert'
import fs from 'node:fs'
import test from 'node:test'
import { asksForSlateDrawing } from '../web/app/imports/api/common/slate-ask.mjs'

// The launch plan a ?ref=hn visitor opens on (server/first-slate-board.mjs), as far as this reads it.
const plan = {
  lanes: [{ label: 'Product' }, { label: 'Engineering' }, { label: 'Marketing' }],
  cards: [{ label: 'Scope' }, { label: 'Design' }, { label: 'Build' }, { label: 'QA' }, { label: 'Launch copy' }, { label: 'Announce' }],
}

test('a new drawing or notes for the slate goes to the slate', () => {
  for (const said of [
    // the three PROD asks the launch plan refused on 2026-12-05 (growth/t49)
    'Add three launch risks as notes next to the plan',
    'Make a mind map of a product launch',
    'make a mindmap of our launch',
    'Draw a flowchart of our onboarding',
    'Can you sketch a diagram of how the relay works?',
    'Could you please add some sticky notes with ideas for the launch party',
    'Add 5 notes about pricing questions',
    'Brainstorm names for the launch',
    "Let's brainstorm launch risks",
    'Create an org chart for the launch team',
    'Put notes beside the board about Engineering hiring',
    'I want a concept map of our product',
  ]) assert.equal(asksForSlateDrawing(said, plan), true, said)
})

test('edits of the board itself stay with the board', () => {
  for (const said of [
    'Add a note to Engineering',
    'Add notes for Design and QA',
    'Turn this into a mind map',
    'Convert the plan into a flowchart',
    'Make Build 8 days',
    'Move Design to Engineering',
    'Rename the board to Team review',
    'Remove the note Scope',
    'Add a risks column with three risks',
    'Why is QA on the critical path?',
    'What does the red line mean?',
    '',
  ]) assert.equal(asksForSlateDrawing(said, plan), false, said)
  assert.equal(asksForSlateDrawing(null, plan), false)
  assert.equal(asksForSlateDrawing('Add a note', undefined), true)
})

test('the workshop conversation draws such a request on the slate before any board turn', () => {
  const page = fs.readFileSync(new URL('../web/app/imports/ui/components/workshop/WorkshopConversation.jsx', import.meta.url), 'utf8')
  assert.match(page, /import \{ asksForSlateDrawing \} from '\.\.\/\.\.\/\.\.\/api\/common\/slate-ask\.mjs'/)
  // the lane board: after the library's own turn, before the catalogue suggestion and workshops.laneChat
  const lane = page.indexOf('if (asksForSlateDrawing(message, model)) return drawOnSlate(message)\n      // The board in focus')
  assert.ok(lane > 0, 'the lane path checks it')
  assert.ok(lane > page.indexOf("if (local) return { reply: full"), 'after the library turn')
  assert.ok(lane < page.indexOf('const better = focus && lib?.catalogSuggest(message, model)'), 'before the catalogue suggestion')
  assert.ok(lane < page.indexOf("Meteor.callAsync('workshops.laneChat', { shareId, revision, selection: context"), 'before the board turn')
  // the map: after its own sentences, before workshops.mapChat
  const map = page.indexOf("if (asksForSlateDrawing(message, model)) return drawOnSlate(message)\n        if (access) return viaAgent(Meteor.callAsync('workshops.mapChat'")
  assert.ok(map > 0, 'the map path checks it')
})

test('a drawing asked with the board in focus reaches canvasConversation without a board selection it refuses', async () => {
  const { validSelection } = await import('../web/app/imports/api/common/chat-selection.mjs')
  assert.equal(validSelection({ kind: 'board', label: 'Launch plan' }), false)
  assert.equal(validSelection(null), true)
  const page = fs.readFileSync(new URL('../web/app/imports/ui/components/workshop/WorkshopConversation.jsx', import.meta.url), 'utf8')
  assert.match(page, /context\?\.kind === 'board' && via === 'nativeCanvas' \? \{ kind: 'board', label: model\.title\.slice\(0, 120\) \} : null/)
})
