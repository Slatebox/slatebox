// growth tick 49: on a slate that holds a board (the launch-day slates open on a launch plan), a request for a
// new drawing or notes is drawn beside the board by the slate's conversation, never refused by the board's turn.
import { strict as assert } from 'node:assert'
import fs from 'node:fs'
import test from 'node:test'
import { asksForDrawingKind, asksForSlateDrawing, drawnInstead, slateAskAfterRefusal, talksAboutBoard, unaskedRename } from '../web/app/imports/api/common/slate-ask.mjs'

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
  // restated 2026-12-05 (fix/hn-slate-routing): the same import, now with unaskedRename beside it
  // restated 2026-12-06 (fix/launch-paste-and-mcp-answer): the same import, now with asksForDrawingKind beside it
  assert.match(page, /import \{ asksForDrawingKind, asksForSlateDrawing, drawnInstead \} from '\.\.\/\.\.\/\.\.\/api\/common\/slate-ask\.mjs'/)
  // restated 2026-12-31 (here and below): the same calls in the same places, each with a name now, so that it can be stopped
  // the lane board: after the library's own turn, before the catalogue suggestion and workshops.laneChat
  const lane = page.indexOf('if (asksForSlateDrawing(message, model)) return drawOnSlate(message)\n      // The board in focus')
  assert.ok(lane > 0, 'the lane path checks it')
  assert.ok(lane > page.indexOf("if (local) return { reply: full"), 'after the library turn')
  assert.ok(lane < page.indexOf('const better = focus && lib?.catalogSuggest(message, model)'), 'before the catalogue suggestion')
  assert.ok(lane < page.indexOf("Meteor.callAsync('workshops.laneChat', { shareId, ask, revision, selection: context"), 'before the board turn')
  // the map: after its own sentences, before workshops.mapChat
  const map = page.indexOf("if (asksForSlateDrawing(message, model)) return drawOnSlate(message)\n        if (access) return viaAgent(askNamed(shareId, (ask) => Meteor.callAsync('workshops.mapChat'")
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
  // restated 2026-12-05 (fix/hn-slate-routing): the same import, now with unaskedRename beside it
  // restated 2026-12-06 (fix/launch-paste-and-mcp-answer): the same import, now with asksForDrawingKind beside it
  assert.match(page, /import \{ asksForDrawingKind, asksForSlateDrawing, drawnInstead \} from '\.\.\/\.\.\/\.\.\/api\/common\/slate-ask\.mjs'/)
  const turn = page.indexOf("const answer = await viaAgent(askNamed(shareId, (ask) => Meteor.callAsync('workshops.laneChat', { shareId, ask, revision, selection: context")
  const named = page.indexOf('if (named && !answer.workshop) return { reply: answer.reply, catalog: [named.id]', turn)
  // restated 2026-12-31: by the answer's own mark (drawnInstead, below), no longer by English words in the request
  const after = page.indexOf('if (drawnInstead(answer, message, model)) return drawOnSlate(message)', turn)
  assert.ok(turn > 0 && named > turn, 'the board turn, then a board it names')
  assert.ok(after > named, 'then the slate, for a refusal in words')
  assert.ok(after < page.indexOf('return answer', after) && page.indexOf('return answer', after) > 0, 'before the words are shown')
})

// Canvas effort A/B on TEST (2026-12-05, 60 fresh guests on /new?ref=hn): 12 asks drew nothing. They reached the launch plan's
// own turn, which refused ("does not fit that kind of board", "use a lane workshop instead") or proposed renaming the board
// to the ask. Each run, by its tag. Every one of these failed on base (v2.10.10).
const refused = [
  ['m1-mm1', 'Mind map of launch ideas for our product on Hacker News'],
  ['m1-cp4', 'Build vs buy for our analytics dashboard'],
  ['m1-ar5', 'AWS architecture for an e-commerce site'],
  ['h1-ar3', 'Architecture of a real-time chat app with websockets, Redis and Postgres'],
  ['h1-ar5', 'AWS architecture for an e-commerce site'],
  ['h1-ar6', 'Data pipeline architecture: ingest events from Kafka, process with Spark, store in a warehouse, dashboards'],
  ['h1-mm1', 'Mind map of launch ideas for our product on Hacker News'],
  ['h1-cp4', 'Build vs buy for our analytics dashboard'],
  ['m2-ar3', 'Architecture of a real-time chat app with websockets, Redis and Postgres'],
  ['m2-ar6', 'Data pipeline architecture: ingest events from Kafka, process with Spark, store in a warehouse, dashboards'],
  ['m2-mm1', 'Mind map of launch ideas for our product on Hacker News'],
  ['m2-cp4', 'Build vs buy for our analytics dashboard'],
]
// The person clearly talking about the board itself: these stay with the board.
const boardAsks = [
  'Rename this board to Q1 launch',
  'Rename the board to Architecture review',
  'Add a column for Security review',
  'Add another lane for Sales',
  'Move my card Design to Engineering',
  'Move Announce to Product',
  'Make Build 8 days',
  'Push the launch a week',
  'Remove the QA card',
  'Add a card to Marketing for the launch blog post',
  'Swap Design and Scope',
  'Why is Build on the critical path?',
]

test('the asks the launch plan refused in the A/B are drawn on the slate, before any board turn', () => {
  for (const [tag, said] of refused) {
    assert.equal(asksForDrawingKind(said, plan), true, tag + ': ' + said)
    assert.equal(asksForSlateDrawing(said, plan), true, tag + ': ' + said)
  }
})

test('every launch-style drawing ask goes to the slate: architecture, flowchart, mind map, comparison, a plan', () => {
  for (const said of [
    'Architecture diagram of our SaaS: web app, API, database, queue, workers',
    'Draw the system architecture for a mobile banking app',
    'Diagram our microservices: auth, billing, orders, notifications behind an API gateway',
    'Architecture diagram for an LLM-powered support bot with RAG',
    'Draw our CI/CD pipeline and deployment architecture on Kubernetes',
    'Flowchart of our customer onboarding process',
    'Flowchart: user signup with email verification and password reset',
    'Mind map of risks for migrating to the cloud',
    'Mind map for planning a team offsite',
    'Postgres vs Mongo for our app',
    'Compare React, Vue and Svelte for our new frontend',
    'AWS vs GCP vs Azure for a small startup',
    'Make a plan for our Q1 hiring',
    'Roadmap for our mobile app',
    'A comparison of Stripe and Paddle',
    'Draw a mind map of the Engineering hiring plan beside the board',
  ]) assert.equal(asksForSlateDrawing(said, plan), true, said)
})

test('asks about the board itself stay with the board, drawing words or not', () => {
  for (const said of boardAsks) {
    assert.equal(talksAboutBoard(said, plan), true, said)
    assert.equal(asksForSlateDrawing(said, plan), false, said)
    assert.equal(slateAskAfterRefusal(said, plan), false, said)
  }
  // a lane or card named in passing is not talk about the board; two named, a lane, the plan itself, or a question is
  assert.equal(talksAboutBoard('Mind map of launch ideas for our product on Hacker News', plan), false)
  assert.equal(talksAboutBoard('Build vs buy for our analytics dashboard', plan), false)
  assert.equal(talksAboutBoard('Draw a flowchart beside the board', plan), false)
  assert.equal(asksForDrawingKind('Add a flowchart column', plan), false)
  assert.equal(asksForDrawingKind('Compare Design and Build', plan), false)
  assert.equal(asksForDrawingKind('', plan), false)
})

test('a rename the person did not ask for is not the answer to a drawing ask', () => {
  const renamed = { ...plan, title: 'AWS architecture for an e-commerce site' }
  assert.equal(unaskedRename('AWS architecture for an e-commerce site', plan, renamed), true)
  assert.equal(unaskedRename('Rename the board to AWS architecture', plan, renamed), false)
  assert.equal(unaskedRename('Call it AWS architecture', plan, renamed), false)
  assert.equal(unaskedRename('AWS architecture for an e-commerce site', plan, plan), false)
  assert.equal(unaskedRename('AWS architecture for an e-commerce site', plan, { ...renamed, cards: [...plan.cards, { label: 'AWS' }] }), false)
  assert.equal(unaskedRename('x', null, renamed), false)
  const page = fs.readFileSync(new URL('../web/app/imports/ui/components/workshop/WorkshopConversation.jsx', import.meta.url), 'utf8')
  const turn = page.indexOf("const answer = await viaAgent(askNamed(shareId, (ask) => Meteor.callAsync('workshops.laneChat', { shareId, ask, revision, selection: context")
  const rename = page.indexOf('if (drawnInstead(answer, message, model)) return drawOnSlate(message)', turn)
  assert.ok(turn > 0 && rename > turn, 'after the board turn')
  assert.equal(page.indexOf('return answer', turn) > rename, true, 'before the proposal is shown')
})

// TEST, 2026-12-31: "Verschiebe die erste Karte in die letzte Spalte" was answered rightly by the board's agent, in words (this board moves
// a card one column at a time). The page knew only English words for "this is about the board", threw the answer away, asked for a drawing
// of the same sentence and ended in "I couldn't fit that onto the canvas".
test('whether the slate draws it instead is what the agent said of its answer, in any language', async () => {
  const { prepareLaneReply } = await import('../web/app/server/methods/lane-chat.mjs')
  const words = (reply, more = {}) => ({ reply, workshop: null, ...more })
  for (const [said, reply] of [
    ['Verschiebe die erste Karte in die letzte Spalte', 'Karten wandern hier Spalte für Spalte.'],
    ['Mueve la primera tarjeta a la última columna', 'Aquí las tarjetas avanzan de columna en columna.'],
    ['Warum steht nichts unter Fertig?', 'Weil noch nichts fertig ist.'],
    ['Move the first card to the last column', 'Cards move one column at a time here.'],
  ]) assert.equal(drawnInstead(words(reply), said, plan), false, said)
  for (const said of ['Vergleiche Postgres und Mongo für unsere App', 'Retro for our last sprint', 'Un esquema de cómo llega un pedido']) {
    const answer = prepareLaneReply({ reply: 'That is not on this board.', elsewhere: true }, plan)
    assert.deepEqual(answer, { reply: 'That is not on this board.', workshop: null, elsewhere: true })
    assert.equal(drawnInstead(answer, said, plan), true, said)
  }
  assert.equal(prepareLaneReply({ reply: 'Not here.', elsewhere: true, commands: [] }, plan).elsewhere, true, 'an empty list of commands is none')
  assert.throws(() => prepareLaneReply({ reply: 'Words alone are no proposal.' }, plan))
  assert.throws(() => prepareLaneReply({ reply: 'Neither is this.', elsewhere: false }, plan))
  // a change it proposes is about the board, whatever else it says
  assert.equal(drawnInstead({ reply: 'Moved.', workshop: { ...plan, cards: [] }, elsewhere: true }, 'Verschiebe die Karte', plan), false)
  assert.equal(drawnInstead(null, 'Retro for our last sprint', plan), false)
  // a new name nobody asked for is drawn, one asked for in their own language is a new name
  const named = (title) => ({ reply: 'Renamed.', workshop: { ...plan, title } })
  assert.equal(drawnInstead(named('AWS architecture for an e-commerce site'), 'AWS architecture for an e-commerce site', plan), true)
  for (const [said, title] of [['Benenne das Board in Frühlingsplan um', 'Frühlingsplan'], ['Gib dem Plan einen besseren Namen', 'Start im Frühling'], ['Cambia el nombre a Plan de primavera', 'Plan de primavera']]) assert.equal(drawnInstead(named(title), said, plan), false, said)
})

// review of fix/hn-slate-routing (2026-12-05): drawing words that reshape the board itself, "plan" as a verb, and two
// cards one of which has a two-letter name went to the slate before any board turn. On base (v2.10.10) these all reached
// the board's turn; they still do.
test('reshaping the board, planning on it, and its two-letter cards stay with the board', () => {
  for (const said of [
    'Make this a roadmap',
    'Make it a timeline with quarters',
    'Reshape this into a roadmap by quarter',
    'Can you restructure the plan as a timeline by phase?',
    'Make this plan about launching a mobile app: rename each task to fit',
    'Redo the launch plan as a roadmap for a book launch',
    'Plan the QA week',
    'Plan a beta week before launch',
    'Plan our mobile app launch instead',
    'Compare Build and QA durations',
  ]) {
    assert.equal(asksForDrawingKind(said, plan), false, said)
    assert.equal(asksForSlateDrawing(said, plan), false, said)
  }
  for (const said of ['Make this a roadmap', 'Plan the QA week', 'Compare Build and QA durations']) assert.equal(talksAboutBoard(said, plan), true, said)
  // a plan or roadmap to draw, as a noun, still goes to the slate
  for (const said of ['Make a plan for our Q1 hiring', 'Roadmap for our mobile app', 'A plan to migrate to Postgres', 'Make a timeline of our funding rounds'])
    assert.equal(asksForSlateDrawing(said, plan), true, said)
})

test('a proposal that renames the board and changes anything else is not an unasked rename', () => {
  const dated = { ...plan, launch: { day: 25 } }
  assert.equal(unaskedRename('Ship it on day 30', dated, { ...dated, title: 'Day 30 launch', launch: { day: 30 } }), false)
  assert.equal(unaskedRename('AWS architecture for an e-commerce site', dated, { ...dated, title: 'AWS architecture' }), true)
})

// HN desktop walk on PROD (2026-12-06): a pasted numbered list for a flowchart was read by the launch plan's sentences as
// "move the card '…requests changes,' back to 'step 1'" ("go back to step 1") and refused with "There is no card called …".
const pasted = [
  'Make a flowchart from this:\n1. User opens a PR\n2. CI runs lint and tests\n3. If tests fail, notify the author and stop\n4. If tests pass, request review\n5. If reviewer requests changes, go back to step 1\n6. If approved, merge and deploy to staging\n7. Run smoke tests, then promote to production',
  'Make a flowchart from this: 1. User opens a PR 2. CI runs lint and tests 3. If tests fail, notify the author and stop 4. If tests pass, request review 5. If reviewer requests changes, go back to step 1 6. If approved, merge and deploy to staging 7. Run smoke tests, then promote to production',
]
test('a pasted list for a flowchart asks for a drawing, not a board edit', () => {
  for (const said of pasted) {
    assert.equal(asksForDrawingKind(said, plan), true, said)
    assert.equal(talksAboutBoard(said, plan), false, said)
  }
  // a board sentence that names a drawing word in passing is still the board's
  for (const said of ['Move Design to Engineering', 'Rename the board to Flowchart review', 'Add a flowchart card to Product']) assert.equal(asksForDrawingKind(said, plan), false, said)
})

// The launch-day welcome slate (growth/hn-welcome-ecosystem: ?ref=hn and ?ref=producthunt open "Where Slatebox fits"
// instead of the launch plan) holds no board, so Ask Slatebox there is the canvas conversation: the same pasted list goes
// to the canvas agent and is drawn (no chat card takes it), and "how do I connect my agent over MCP" is answered by the
// agent-connect route, before any agent call (train c11 combo: the paste and MCP fixes on the slate HN visitors now see).
test('on the HN/PH welcome slate (no board): a pasted list is drawn, the MCP question answered', async () => {
  const { welcomeSlateContent } = await import('../web/app/server/first-slate-board.mjs')
  const { routeChatIntent } = await import('../web/app/imports/api/common/chat-intents/route.mjs')
  for (const welcome of ['hn', 'producthunt']) {
    const content = welcomeSlateContent({ welcome, origin: 'https://app.slatebox.com/' })
    assert.equal(content.nodes.filter((node) => node.options?.workshop || node.workshop).length, 0, `${welcome}: no board on the welcome slate`)
  }
  for (const said of pasted) assert.equal(routeChatIntent(said, { origin: 'https://app.slatebox.com/' }), null, said)
  assert.equal(routeChatIntent('how do I connect my agent over MCP', { origin: 'https://app.slatebox.com/' })?.kind, 'agentConnect')
})

test('a drawing ask the board sentences refused (not "not understood") is drawn on the slate, on a lane board and a map', () => {
  const page = fs.readFileSync(new URL('../web/app/imports/ui/components/workshop/WorkshopConversation.jsx', import.meta.url), 'utf8')
  const helper = page.indexOf('function refusedDrawing(err, message) {\n    if (asksForDrawingKind(message, model)) return drawOnSlate(message)\n    throw err\n  }')
  assert.ok(helper > 0, 'refusedDrawing draws a drawing ask and rethrows anything else')
  const lane = page.indexOf("if (err.code === 'drawing') return drawOnSlate(message)\n      if (err.code !== 'not-understood') return refusedDrawing(err, message)")
  assert.ok(lane > 0, 'the lane board: a refusal of a drawing ask goes to the slate')
  const map = page.indexOf("proposeDirectMapEdit(model, message, context ?? undefined), revision } } catch (err) {\n        if (err.code !== 'not-understood') return refusedDrawing(err, message)")
  assert.ok(map > 0, 'the map: the same')
})
