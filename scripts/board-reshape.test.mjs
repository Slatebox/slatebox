// A board reshaped in place by chat (board-reshape.mjs): "make this a roadmap", "reshape this into a timeline by quarter",
// "redo the launch plan as a kanban" change THIS board, as a preview with Keep and Discard, every card kept. Before this,
// the board agent could only recommend another component beside the board, and its words said "Keep the proposal"
// with no Keep shown (v2.10.12 TEST hn-checks).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import 'slateboxjs/workshops/rules'
import 'slateboxjs/workshops/behaviour'
import { rulebook, validateWorkshop } from 'slateboxjs/workshops/model'
import { asksReshape, reshapeBoard, reshapeWorkshop, withoutDeadKeep, workshopReshapes } from '../web/app/imports/api/common/board-reshape.mjs'
import { proposeLaneReply } from '../web/app/imports/api/common/lane-conversation.mjs'
import { launchPlanFromBrief } from '../web/app/imports/api/common/launch-plan-brief.mjs'
import { catalogPreset } from '../web/app/imports/api/common/library.mjs'
import { rebaseBoardStep } from '../web/app/imports/api/common/board-undo.mjs'
import { laneChangeTool, prepareLaneReply } from '../web/app/server/methods/lane-chat.mjs'
import { replaceWorkshop } from '../web/app/server/methods/workshop-replace.mjs'
import { createWorkshopOperations } from '../web/app/server/workshop-operation-api.mjs'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import prompts from '../web/app/server/ai-control/prompts/workshop.mjs'
import { withStep } from './fixtures/step-board.mjs'

const app = path => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')

// The HN welcome board: the dated launch plan /new?ref=hn opens with (first-slate.mjs ship.team).
const launchPlan = () => launchPlanFromBrief('Plan a launch for day 25: Scope 2 days on Product, Design 4 days after Scope on Product, Build 6 days after Design on Engineering, QA 2 days after Build on Engineering, Launch copy 2 days on Marketing, Announce 1 day after QA on Marketing')
// A team board (kanban) with its working agreements: one step at a time, Doing holds 3, a bin.
const kanban = () => {
  const board = structuredClone(withStep(catalogPreset('team-board')))
  board.cards = [
    ['Write the weekly update', 'todo'], ['Review open requests', 'todo'], ['Prep the demo', 'todo'],
    ['Fix the top customer issue', 'doing'], ['Plan next sprint', 'doing'], ['Ship onboarding', 'review'], ['Hire a designer', 'done'],
  ].map(([label, laneId], i) => ({ id: 'c' + i, label, laneId }))
  return validateWorkshop(board)
}
const where = board => Object.fromEntries(board.cards.map(card => [card.label, board.lanes.find(lane => lane.id === card.laneId).label]))
const ids = board => board.cards.map(card => card.id).sort()

test('the six reshape asks of hn-checks read as a reshape of this board; edits and drawings do not', () => {
  for (const ask of ['make this a roadmap', 'reshape this into a timeline by quarter', 'redo the launch plan as a kanban',
    'Make it a timeline with quarters', 'Turn this board into Now, Next, Later', 'Can you reorganize the cards by quarter?']) {
    assert.ok(asksReshape(ask), ask)
  }
  for (const not of ['Move Build to QA', 'make this green', 'Add a card called Beta to Product', 'Make a mind map of our roadmap', 'What is a roadmap?',
    // a drawing or a look named with "turn this into …" is not a new structure for the board (review of 222641d42)
    'turn this into a mind map of the roadmap', 'turn this board into a flowchart', 'convert this into a flowchart with lanes', 'make this a timeline diagram',
    'change the board to dark mode']) {
    assert.ok(!asksReshape(not), not)
  }
})

test('kanban → quarter timeline: the same board in new columns, every card kept, the unplaced in Unsorted', () => {
  const board = kanban()
  const made = reshapeWorkshop(board, {
    title: 'Roadmap by quarter',
    lanes: ['Q1', 'Q2', 'Q3', 'Q4'],
    placements: [{ card: 'c0', lane: 'Q1' }, { card: '@c3', lane: 'Q1' }, { card: 'Prep the demo', lane: 'Q2' }, { card: 'Plan next sprint', lane: 'Q2' }, { card: 'Ship onboarding', lane: 'Q3' }, { card: 'Hire a designer', lane: 'Q4' }],
  })
  const next = made.workshop
  assert.equal(next.title, 'Roadmap by quarter')
  assert.deepEqual(next.lanes.map(lane => lane.label), ['Q1', 'Q2', 'Q3', 'Q4', 'Unsorted'])
  assert.deepEqual(ids(next), ids(board), 'every card, by id')
  assert.equal(where(next)['Review open requests'], 'Unsorted', 'the card no placement placed waits in Unsorted')
  assert.deepEqual(made.unsorted, ['Review open requests'])
  assert.equal(where(next)['Fix the top customer issue'], 'Q1')
  // the old columns' rules went with them (Doing holds 3, the bin); the board-wide one-step rule stays
  assert.deepEqual(next.behaviour.rules.map(rule => rule.kind), ['path'])
  assert.match(made.said, /^All 7 cards are kept: Q1 \(2\), Q2 \(2\), Q3 \(1\), Q4 \(1\) and Unsorted \(1\)\./)
  assert.equal(next.kind, undefined)
  assert.doesNotThrow(() => validateWorkshop(next))
  // the board the reshape was made from is unchanged (a preview)
  assert.deepEqual(where(board)['Prep the demo'], 'To do')
})

test('launch plan → roadmap lanes: plain columns, what waited on what kept as lines, time left behind and said so', () => {
  const plan = launchPlan()
  const made = reshapeWorkshop(plan, {
    as: 'lanes', title: 'Launch roadmap',
    lanes: [{ label: 'Now' }, { label: 'Next' }, { label: 'Later' }],
    placements: [{ card: 'scope', lane: 'Now' }, { card: 'design', lane: 'Now' }, { card: 'launch-copy', lane: 'Now' }, { card: 'build', lane: 'Next' }, { card: 'qa', lane: 'Next' }, { card: 'announce', lane: 'Later' }],
  })
  const next = made.workshop
  assert.equal(next.kind, undefined, 'a board of plain columns')
  assert.equal(next.launch, undefined)
  assert.deepEqual(next.lanes.map(lane => lane.label), ['Now', 'Next', 'Later'])
  assert.deepEqual(ids(next), ids(plan))
  assert.deepEqual(next.lines.map(line => line.parentId + '>' + line.childId), ['scope>design', 'design>build', 'build>qa', 'qa>announce'])
  assert.ok(next.cards.every(card => card.duration === undefined && card.dependsOn === undefined))
  assert.deepEqual(made.left, ['task lengths', 'the launch day', 'the plan’s time rules'])
  // new columns named like its tasks (Build, QA) never take a card's id: "@qa" names one thing on the board
  const named = reshapeWorkshop(plan, { as: 'lanes', lanes: ['Design', 'Build', 'QA'] }).workshop
  assert.ok(named.lanes.every(lane => !named.cards.some(card => card.id === lane.id)), named.lanes.map(lane => lane.id).join())
  assert.match(made.said, /Plain columns leave task lengths, the launch day and the plan’s time rules behind; Undo brings them back\.$/)
  // A launch plan may also stay a plan with new team lanes: its tasks keep their days and what they wait on.
  const same = reshapeWorkshop(plan, { lanes: [{ label: 'Plan', from: 'product' }, { label: 'Make', from: 'engineering' }, { label: 'Tell', from: 'marketing' }] }).workshop
  assert.equal(same.kind, 'launch-plan')
  assert.deepEqual(same.lanes.map(lane => lane.id), ['product', 'engineering', 'marketing'])
  assert.equal(same.cards.find(card => card.id === 'build').duration, 6)
  assert.deepEqual(same.cards.find(card => card.id === 'build').dependsOn, ['design'])
})

test('card preservation: a full column and an unknown place send cards to Unsorted; no reshape ever drops one', () => {
  const board = kanban()
  // Doing kept (from), with its limit of 3: the fourth card for it waits in Unsorted.
  const made = reshapeWorkshop(board, {
    lanes: [{ label: 'Backlog', from: 'todo' }, { label: 'Doing', from: 'doing' }, { label: 'Shipped', from: 'done' }],
    placements: ['c0', 'c1', 'c2', 'c5'].map(card => ({ card, lane: 'Doing' })),
  })
  assert.deepEqual(ids(made.workshop), ids(board))
  assert.equal(made.workshop.cards.filter(card => card.laneId === 'doing').length, 3)
  assert.equal(made.unsorted.length, 3, 'one that did not fit, and Doing’s own two that came after it')
  // review and won't do went: their cards (Ship onboarding) wait in Unsorted too
  assert.ok(made.unsorted.includes('Ship onboarding'))
  // five columns and a card with nowhere to go: refused, never dropped
  assert.throws(() => reshapeWorkshop(board, { lanes: ['Q1', 'Q2', 'Q3', 'Q4', 'Q5'], placements: [{ card: 'c0', lane: 'Q1' }] }), /Every card needs a column/)
  // a placement that names no card or no new column is refused, not guessed
  assert.throws(() => reshapeWorkshop(board, { lanes: ['Q1', 'Q2'], placements: [{ card: 'Nope', lane: 'Q1' }] }), /There is no card/)
  assert.throws(() => reshapeWorkshop(board, { lanes: ['Q1', 'Q2'], placements: [{ card: 'c0', lane: 'Q9' }] }), /is not one of the new columns/)
  // commands after a reshape may not take a card away either
  assert.throws(() => reshapeBoard(board, { lanes: ['Q1', 'Q2'] }, ['Remove card Prep the demo']), /lose a card/)
  // a board of plain columns asked for "as lanes" is plain columns already: its kept column keeps its rules
  const asLanes = reshapeWorkshop(board, { as: 'lanes', lanes: [{ label: 'Doing', from: 'doing' }, { label: 'Later' }] }).workshop
  assert.ok(asLanes.behaviour.rules.some(rule => rule.kind === 'capacity' && rule.where === 'doing'))
  // a map, a release plan or a startup experience keeps its shape
  assert.ok(workshopReshapes(board) && workshopReshapes(launchPlan()))
})

test('rules after the reshape: a kept column keeps its limit, a new limit holds, and moves are checked by them', () => {
  const board = kanban()
  const made = reshapeBoard(board, {
    lanes: [{ label: 'Backlog', from: 'todo' }, { label: 'Doing', from: 'doing' }, { label: 'Q3', capacity: 1 }, { label: 'Done', from: 'done' }],
    placements: [{ card: 'Ship onboarding', lane: 'Q3' }],
  }, ['Set capacity of Backlog to 3'])
  const next = made.workshop
  assert.equal(next.lanes.find(lane => lane.label === 'Backlog').capacity, 3)
  assert.ok(next.behaviour.rules.some(rule => rule.kind === 'capacity' && rule.where === 'doing' && rule.max === 3), 'Doing holds 3, as it did')
  // Doing is not full (2 of 3); Q3 is (1 of 1): a move into Q3 is refused by its limit and offered as Move anyway.
  const anyway = proposeLaneReply(next, 'Move Prep the demo to Q3')
  assert.ok(anyway.override, 'the new limit refuses the move')
  // one step at a time still: Backlog → Done skips columns
  const skip = proposeLaneReply(next, 'Move Prep the demo to Done')
  assert.ok(skip.override, 'the one-step rule still holds after the reshape')
})

test('undo: the Keep is one step; Undo puts the launch plan back, Redo makes the reshape again', () => {
  const plan = launchPlan()
  const reshaped = reshapeWorkshop(plan, { as: 'lanes', lanes: ['Now', 'Next', 'Later'] }).workshop
  // the canvas's undo step rebases on the board as it stands: nobody changed it since, so it is the plan again
  const back = rebaseBoardStep({ from: reshaped, to: plan, current: reshaped })
  assert.deepEqual(back.board, plan)
  // the server takes that whole save as this person's recorded Undo (creativeSlates.reshape records it)
  const undone = replaceWorkshop(reshaped, back.board, { undo: { revision: 5, by: 'me', workshop: plan }, revision: 5, userId: 'me' })
  assert.equal(undone.undone, true)
  assert.equal(undone.workshop.kind, 'launch-plan')
  assert.deepEqual(ids(undone.workshop), ids(plan))
  // without the recorded Undo a whole save never changes the kind (the board keeps its kind otherwise)
  assert.ok(replaceWorkshop(reshaped, plan, { revision: 5, userId: 'me' }).refused)
  // Redo: the Undo of a reshape records the reshaped board in turn (creativeSlates.save reshapedBetween)
  const redone = replaceWorkshop(plan, reshaped, { undo: { revision: 6, by: 'me', workshop: reshaped }, revision: 6, userId: 'me' })
  assert.equal(redone.undone, true)
  assert.equal(redone.workshop.kind, undefined)
  const source = app('server/methods/creative-slates.js')
  assert.match(source, /const undo = \{ revision: revision \+ 1, by: userId, workshop: before \}/, 'a reshape always records the board before it')
  assert.match(source, /reshapedBetween\(before, replaced\.workshop\) \? \{ revision: revision \+ 1, by: this\.userId, workshop: before \}/, 'its Undo records the Redo')
})

test('the board agent proposes a reshape as the usual preview: Keep saves it again from what was asked', () => {
  assert.ok(laneChangeTool.parameters.properties.reshape, 'the tool takes a reshape')
  const plan = launchPlan()
  const turn = prepareLaneReply({
    reply: 'Here is the launch plan as a roadmap by quarter.',
    reshape: { as: 'lanes', lanes: [{ label: 'Q1' }, { label: 'Q2' }], placements: [{ card: '@scope', lane: 'Q1' }, { card: '@design', lane: 'Q1' }, { card: '@build', lane: 'Q2' }] },
    commands: ['Set capacity of Q1 to 3'],
  }, plan, null)
  assert.ok(turn.workshop, 'a proposal: shown with Keep and Discard')
  assert.equal(turn.recommend, undefined, 'never another component beside it')
  assert.deepEqual(turn.reshape.commands, ['Set capacity of Q1 to 3'])
  assert.deepEqual(ids(turn.workshop), ids(plan))
  assert.match(turn.reply, /^Here is the launch plan as a roadmap by quarter\. All 6 cards are kept/)
  // the save makes the same board from the same words (creativeSlates.reshape, reshape_workshop)
  assert.deepEqual(reshapeBoard(plan, turn.reshape.spec, turn.reshape.commands).workshop, turn.workshop)
  // the page sends what was asked, never a board, and Keep goes through creativeSlates.reshape
  const page = app('imports/ui/components/workshop/WorkshopConversation.jsx')
  assert.match(page, /\.\.\.\(proposal\.reshape \? \{ reshape: proposal\.reshape \} : \{\}\)/)
  assert.match(page, /saveReshape\(preview\.workshop, preview\.revision, preview\.reshape\)/)
  assert.match(page, /if \(better && !asksReshape\(message\)\) \{/, 'a reshape is never answered with another component')
  assert.match(app('imports/ui/components/workshop/useWorkshopOnCanvas.js'), /Meteor\.callAsync\('creativeSlates\.reshape', shareId, revision, reshape/)
})

test('no dead copy: a reply that proposes nothing never says to keep anything, and the instructions no longer ask it to', () => {
  const said = 'I can’t convert this launch-plan into a roadmap by renaming it. Use a team-board component instead, with lanes for your flow. Keep the proposal if you want to rebuild it as a team-board; nothing has been changed yet.'
  assert.equal(withoutDeadKeep(said), 'I can’t convert this launch-plan into a roadmap by renaming it. Use a team-board component instead, with lanes for your flow.')
  assert.equal(withoutDeadKeep('A proposal remains private until you keep it.'), 'Nothing on the board has changed.')
  assert.equal(withoutDeadKeep('Nothing changes until you keep it.'), 'Nothing on the board has changed.')
  assert.equal(withoutDeadKeep('Press Keep to save the change.'), 'Nothing on the board has changed.')
  // advice that uses the word keeps its words: only sentences about the Keep control go (review of 222641d42)
  for (const advice of ['Doing holds 3 cards. The limit keeps it focused, so finish one before starting another.', 'To keep this simple, start with three columns.',
    'I would keep Review as its own column. It catches bugs before they ship.']) assert.equal(withoutDeadKeep(advice), advice)
  const recommend = prepareLaneReply({ reply: said, recommend: { component: 'team-board', why: 'A kanban.' } }, launchPlan(), null)
  assert.equal(recommend.workshop, null)
  assert.doesNotMatch(recommend.reply, /\bkeep\b/i)
  const system = prompts.find(prompt => prompt.id === 'workshop.lane.system').body
  assert.doesNotMatch(system, /remains private until the editor keeps it/)
  assert.match(system, /reshape this same board, never recommend another/)
  assert.match(system, /Mention Keep only when you propose a change/)
  // the words alone (no tool call) go through the same filter
  assert.match(app('server/methods/workshops.js'), /reply: map \? reply : withoutDeadKeep\(reply\)/)
})

test('parity: an agent reshapes the same board with reshape_workshop, previews it, saves it with a receipt and undoes it', async () => {
  const plan = launchPlan()
  const slate = { _id: 's1', shareId: 'abc', userId: 'owner', nodes: [], options: { isPrivate: true }, creative: { revision: 3, model: { version: 1, kind: 'workshop', workshop: plan } } }
  const receipts = new Map()
  const slates = {
    updateOne: async (selector, change) => {
      if (selector['creative.revision'] !== slate.creative.revision) return { matchedCount: 0 }
      for (const [path, value] of Object.entries(change.$set ?? {})) if (path === 'creative.model.workshop') slate.creative.model.workshop = value
      slate.creative.revision += change.$inc?.['creative.revision'] ?? 0
      return { matchedCount: 1 }
    },
    findOne: async () => slate,
  }
  const run = createWorkshopOperations({
    slates, saveCore: createSlateSaveCore({ slates, events: { insertOne: async () => {} } }),
    runs: { findOne: async query => query._id ? receipts.get(query._id) ?? null : [...receipts.values()].find(row => row.idempotencyKey === query.idempotencyKey) ?? null, insertOne: async row => { receipts.set(row._id, row) } },
    withTransaction: cb => cb({}),
  })
  const token = { _id: 'tok', userId: 'owner', name: 'Claude' }
  const reshape = { as: 'lanes', lanes: ['Q1', 'Q2'], placements: [{ card: 'scope', lane: 'Q1' }, { card: 'build', lane: 'Q2' }] }
  const plan2 = { message: 'Make it a roadmap by quarter', operations: [{ kind: 'reshape_workshop', reshape, commands: ['Set capacity of Q2 to 4'], expectedRevision: 3 }] }
  const preview = await run({ slate, token, plan: plan2, dryRun: true })
  assert.deepEqual(preview.body.report.reshaped.lanes, ['Q1', 'Q2', 'Unsorted'])
  assert.equal(slate.creative.revision, 3, 'a preview saves nothing')
  const saved = await run({ slate, token, plan: plan2, key: 'k1' })
  assert.equal(saved.status, 201)
  assert.equal(slate.creative.revision, 4)
  assert.deepEqual(ids(slate.creative.model.workshop), ids(plan), 'every card kept')
  // the same board the person's chat would have made from the same words
  assert.deepEqual(slate.creative.model.workshop, reshapeBoard(plan, reshape, ['Set capacity of Q2 to 4'], { by: 'Claude', via: 'exec' }).workshop)
  assert.deepEqual(saved.body.report.removedCards, [])
  const undo = await run({ slate, token, key: 'k2', plan: { message: 'Undo', operations: [{ kind: 'undo_workshop_edit', receiptId: saved.body.receiptId, expectedRevision: 4 }] } })
  assert.equal(undo.status, 201)
  assert.equal(slate.creative.model.workshop.kind, 'launch-plan', 'undo_workshop_edit puts the plan back')
  assert.deepEqual(slate.creative.model.workshop, plan)
  // refine (the board's conversation for an agent) saves a reshape the same way
  const refine = app('server/actions/smart-components-draft.mjs')
  assert.match(refine, /kind: 'reshape_workshop', \.\.\.\(input\.boardId && \{ boardId \}\), reshape: turn\.reshape\.spec/)
})

test('a reshaped board keeps the look it was made in, and one made without it gets none', () => {
  const plan = launchPlan()
  assert.equal(reshapeWorkshop({ ...plan, look: 'studio' }, { as: 'lanes', lanes: ['Now', 'Next', 'Later'] }).workshop.look, 'studio')
  assert.equal(reshapeWorkshop(plan, { as: 'lanes', lanes: ['Now', 'Next', 'Later'] }).workshop.look, undefined)
})

// A rule that led through a column that goes (a gate) is mended by the columns there were, so every road that takes one away says them.
test('a column taken away by chat, by a reshape and by a save: each tells the rulebook which columns there were', () => {
  const hooks = rulebook(), own = hooks.dropLane, told = []
  hooks.dropLane = (...all) => { told.push(all.slice(1)); return own(...all) }
  try {
    const board = kanban(), order = ['todo', 'doing', 'review', 'done', 'wont']
    const said = proposeLaneReply(board, 'Remove lane Won\'t do').workshop
    assert.deepEqual(said.lanes.map(lane => lane.id), order.slice(0, 4))
    assert.deepEqual(told.splice(0), [['wont', order]])
    const saved = replaceWorkshop(board, said, { revision: 1, userId: 'ana', actor: { by: 'Ana' } })
    assert.deepEqual(saved.workshop.behaviour.rules, said.behaviour.rules)
    assert.ok(told.length && told.every(([lane, before]) => lane === 'wont' && before.join() === order.join()), JSON.stringify(told))
    told.length = 0
    // two at once: the second is told what the first left
    reshapeWorkshop(board, { lanes: [{ label: 'To do', from: 'todo' }, { label: 'Done', from: 'done' }, { label: 'Later' }] })
    assert.deepEqual(told, [['doing', order], ['review', ['todo', 'review', 'done', 'wont']], ['wont', ['todo', 'done', 'wont']]])
  } finally { hooks.dropLane = own }
})
