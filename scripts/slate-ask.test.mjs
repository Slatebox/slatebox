// growth tick 49: on a slate that holds a board (the launch-day slates open on a launch plan), a request for a
// new drawing or notes is drawn beside the board by the slate's conversation, never refused by the board's turn.
import { strict as assert } from 'node:assert'
import fs from 'node:fs'
import test from 'node:test'
import { asksForSlateDrawing, slateAskAfterRefusal } from '../web/app/imports/api/common/slate-ask.mjs'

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
  // restated 2026-12-05 (growth tick 62): the same import, now with slateAskAfterRefusal beside it
  assert.match(page, /import \{ asksForSlateDrawing, slateAskAfterRefusal \} from '\.\.\/\.\.\/\.\.\/api\/common\/slate-ask\.mjs'/)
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

// growth tick 62, the launch dress rehearsal on PROD: typed the way people type a prompt, with no verb, these reached the
// launch plan's own turn, which answered after about 30 s with "This needs a different kind of board … No changes have
// been proposed" and no way on.
test('a drawing or a comparison asked with no verb goes to the slate', () => {
  for (const said of [
    'Architecture diagram of our SaaS: web app, API, database, queue, workers',
    'Architecture diagram for our startup: React web app, Node API, Postgres, Redis cache, S3 for files, Stripe for payments',
    'Mind map of the risks for this launch',
    'A simple flowchart of our signup',
    'Org chart for the launch team',
    'Compare Postgres vs Mongo for our app',
    'Compare Postgres vs Mongo for our app, as a pros and cons board',
    'Postgres versus Mongo for our app',
    'Pros and cons of a monorepo',
    'Can you compare Postgres and Mongo for us?',
  ]) assert.equal(asksForSlateDrawing(said, plan), true, said)
  for (const said of [
    'Compare Design and Build',
    'QA vs Build: which takes longer?',
    'Why is the diagram so wide?',
    'Turn this into a mind map',
    'Mind map the Engineering lane',
  ]) assert.equal(asksForSlateDrawing(said, plan), false, said)
})

test('after the board turn answers in words only, a request that is not about the board is drawn on the slate', () => {
  for (const said of [
    'Retro for our last sprint',
    'Roadmap for Q1: auth rewrite, billing, mobile app',
    'Compare Postgres vs Mongo for our app, as a pros and cons board',
    'Can you list the risks of launching on a Friday',
  ]) assert.equal(slateAskAfterRefusal(said, plan), true, said)
  for (const said of [
    'Why is QA on the critical path?',
    'What does the red line mean?',
    'Add a card to Engineering about hiring',
    'Make Build 8 days',
    'Turn this into a kanban',
    'Do it',
    '',
  ]) assert.equal(slateAskAfterRefusal(said, plan), false, said)
  assert.equal(slateAskAfterRefusal(null, plan), false)
})

test('the workshop conversation draws a refused request on the slate, after a named board and before the words', () => {
  const page = fs.readFileSync(new URL('../web/app/imports/ui/components/workshop/WorkshopConversation.jsx', import.meta.url), 'utf8')
  assert.match(page, /import \{ asksForSlateDrawing, slateAskAfterRefusal \} from '\.\.\/\.\.\/\.\.\/api\/common\/slate-ask\.mjs'/)
  const turn = page.indexOf("const answer = await viaAgent(Meteor.callAsync('workshops.laneChat', { shareId, revision, selection: context")
  const named = page.indexOf('if (named && !answer.workshop) return { reply: answer.reply, catalog: [named.id]', turn)
  const after = page.indexOf('if (answer && !answer.workshop && answer.reply && slateAskAfterRefusal(message, model)) return drawOnSlate(message)', turn)
  assert.ok(turn > 0 && named > turn, 'the board turn, then a board it names')
  assert.ok(after > named, 'then the slate, for a refusal in words')
  assert.ok(after < page.indexOf('return answer', after) && page.indexOf('return answer', after) > 0, 'before the words are shown')
})
