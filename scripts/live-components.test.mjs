// Slatebox Live's smart components (enterprise/live/components.mjs): the decision log, action items,
// open questions and pros and cons, as native library boards filled through the recipes' board
// reconcile. Decision cards never land in Final, and a person moving one there is respected; action
// cards carry owner and due; a slate never holds more than 8 boards; lanes are renamed on a fresh
// board only. Against the fake app over the real engine (scripts/fakes/live-app.mjs).
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/live-components.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { applyWorkshopEdits } from 'slateboxjs/workshops/model'
import 'slateboxjs/workshops/behaviour'
import { catalogSamples as samples } from 'slateboxjs/workshops/samples'
import { componentAddition } from '../web/app/imports/api/common/component-add.mjs'
import { MAX_BOARDS } from '../web/app/imports/api/common/slate-boards.mjs'
import {
  BOARD_LIMITS, DECISION_LEGEND, LIVE_BOARDS, actionCard, cardLabel, decisionCard, desiredBoards, planBoards, proconKey, refuseAgentLanes,
} from '../enterprise/live/components.mjs'
import { desiredFromLedger } from '../enterprise/live/desired.mjs'
import { merge } from '../enterprise/live/ledger.mjs'
import { reconcileBoard } from '../enterprise/server/recipes/reconcile.mjs'
import { boardView } from '../enterprise/server/live/slates.mjs'
import { STANDUP_STRETCHES } from '../enterprise/live/fixtures/standup.mjs'
import { liveRig, boardLanes } from './fakes/live-rig.mjs'

// the standup's ledger, folded as a well-behaved model would (one window a stretch)
function standupLedger() {
  let rows = []
  STANDUP_STRETCHES.forEach((stretch, k) => {
    const upserts = stretch.flatMap((line) => line.rows).filter((row) => !/we should write/.test(row.text)).map(({ sentiment: _s, mood: _m, ...row }) => row)
    rows = merge(rows, upserts, { at: { startMs: k * 15_000, endMs: k * 15_000 + 8_000 }, seq: k + 1 }).rows
  })
  return rows
}
const SPAN = 20 * 15_000

test('the boards a ledger wants: a decision log, action items, open questions, and pros and cons for what the call weighed', () => {
  const boards = desiredBoards(standupLedger())
  assert.deepEqual(boards.map((b) => b.key), ['decisions', 'actions', 'questions', 'procon:offsite'])
  assert.deepEqual(boards.map((b) => b.component), ['team-board', 'team-board', 'triage', 'pros-cons'])
  const log = boards[0]
  assert.deepEqual(log.lanes.map((l) => l.label), ['Proposed', 'Agreed', 'Final'])
  assert.deepEqual(boards[1].lanes.map((l) => l.label), ['To do', 'Doing', 'Done'])
  assert.deepEqual(boards[2].lanes.map((l) => l.label), ['Open', 'Parked', 'Answered'])
  assert.deepEqual(boards[3].lanes.map((l) => l.label), ['Pros', 'Cons', 'Questions'])
  assert.equal(boards[3].title, 'Team offsite next month')
  // who decided and when, in the card's words and its fields
  const hold = log.cards.find((c) => c.key === 'point:hold-release')
  assert.deepEqual(hold, { key: 'point:hold-release', label: 'Hold release until SSO fix · Ana · 1:00', lane: 'agreed', fields: { by: 'Ana', at: '1:00' } })
  for (const card of boards.flatMap((b) => b.cards)) assert.ok(card.label.length <= BOARD_LIMITS.label, card.label)
  // the slate's limit is the app's
  assert.equal(BOARD_LIMITS.perSlate, MAX_BOARDS)
})

test('decision cards never land in Final: proposed or agreed as the fold heard it, and agreed never goes back', () => {
  let rows = merge([], [{ kind: 'decision', key: 'march', text: 'Launch in March', status: 'proposed', speaker: 'Priya' }], { at: { startMs: 61_000, endMs: 64_000 }, seq: 1 }).rows
  assert.equal(decisionCard(rows[0]).lane, 'proposed')
  rows = merge(rows, [{ kind: 'decision', key: 'march', text: 'Launch in March', status: 'agreed', speaker: 'Sam' }], { at: { startMs: 70_000, endMs: 72_000 }, seq: 2 }).rows
  assert.equal(decisionCard(rows[0]).lane, 'agreed')
  rows = merge(rows, [{ kind: 'decision', key: 'march', text: 'Launch in March', status: 'proposed' }], { at: { startMs: 80_000, endMs: 82_000 }, seq: 3 }).rows
  assert.equal(decisionCard(rows[0]).lane, 'agreed', 'agreed stays agreed')
  // nothing the ledger holds puts a card in Final
  for (const status of ['proposed', 'agreed', 'final', undefined]) {
    const card = decisionCard({ key: 'point:x', kind: 'decision', data: { text: 'X', status }, speakers: ['A'], firstAt: 0 })
    assert.notEqual(card.lane, 'final')
  }
  // and whatever reconcile asked, the agent's adds and moves into Final are never sent
  const lanes = new Map([['proposed', 'todo'], ['agreed', 'doing'], ['final', 'review']])
  const edits = [{ kind: 'add_card', lane: 'review', label: 'A' }, { kind: 'move_card', card: 'c1', lane: { id: 'review' } }, { kind: 'add_card', lane: 'doing', label: 'B' }, { kind: 'rename_card', card: 'c2', label: 'C' }]
  const held = refuseAgentLanes('decisions', edits, lanes)
  assert.equal(held.refused, 2)
  assert.deepEqual(held.edits.map((e) => e.kind), ['add_card', 'rename_card'])
  assert.equal(refuseAgentLanes('actions', edits, lanes).refused, 0, 'only the decision log has a people-only lane')
})

test('a board rule cannot hold Final for people: the engine refuses gate { needs: by } on a lane board, so the agent holds itself to it', () => {
  const board = componentAddition({ nodes: [], revision: 0 }, { component: 'team-board', topic: 'Decision log' }, samples).workshop
  const made = applyWorkshopEdits(board, [{ kind: 'add_rule', rule: { kind: 'gate', into: { id: board.lanes[2].id }, needs: ['by'] } }], {})
  assert.match(made.refused?.reason || '', /carry no by/)
  assert.match(DECISION_LEGEND, /Only people do that; the agent never moves a decision to Final/)
  assert.ok(desiredFromLedger(standupLedger(), { meetingTopic: 'Atlas standup' }).notes.some((n) => n.key === 'legend:decisions' && n.text === DECISION_LEGEND))
})

test('action cards carry owner and due, in To do', () => {
  const rows = standupLedger()
  const fix = actionCard(rows.find((r) => r.key === 'point:fix-okta'))
  assert.deepEqual(fix, { key: 'point:fix-okta', label: 'Fix Okta callback · Cy · due Dec 2', lane: 'todo', fields: { owner: 'Cy', due: '2026-12-02' } })
  const notes = actionCard(rows.find((r) => r.key === 'point:release-notes'))
  assert.deepEqual(notes.fields, { owner: 'Ben', due: null })
  const nobody = actionCard({ key: 'point:x', kind: 'action', data: { text: 'Book the room' }, speakers: [], firstAt: 0 })
  assert.equal(nobody.label, 'Book the room · no owner yet')
  // long words make room for the details, within a card's 80 characters
  const long = cardLabel('Write the very long migration guide for every customer on the old plan and more', ['Priya Raman', 'due Dec 31'])
  assert.ok(long.length <= 80 && long.endsWith(' · Priya Raman · due Dec 31'), long)
})

test('lanes are renamed on a fresh board only', () => {
  const fresh = boardView({ id: 'b2', revision: 0, model: { workshop: componentAddition({ nodes: [], revision: 0 }, { component: 'team-board', topic: 'Decision log' }, samples).workshop } })
  const desired = { ...desiredBoards(standupLedger())[0] }
  const first = reconcileBoard({ desired, current: fresh, instanceId: 's1', slateId: 'slate1' })
  assert.deepEqual(first.edits.filter((e) => e.kind === 'rename_lane').map((e) => e.label), ['Proposed', 'Agreed', 'Final'])
  assert.equal(first.edits.filter((e) => e.kind === 'remove_lane').length, 2, 'Done and Won\'t do go')
  // a board with a card on it is not fresh: its lanes are people's, never renamed
  const used = { ...fresh, cards: [{ id: 'card-1', label: 'Ben\'s card', laneId: fresh.lanes[0].id }] }
  const again = reconcileBoard({ desired, current: used, instanceId: 's1', slateId: 'slate1' })
  assert.equal(again.edits.filter((e) => e.kind === 'rename_lane' || e.kind === 'remove_lane').length, 0)
})

test('no more than 8 boards a slate: the agent keeps its own and adds new ones only while there is room', () => {
  const wanted = ['decisions', 'actions', 'questions', proconKey('topic:pricing')].map((key) => ({ key }))
  assert.deepEqual(planBoards(wanted, { onSlate: 6 }), { boards: [{ key: 'decisions' }, { key: 'actions' }], skipped: ['questions', 'procon:pricing'] })
  assert.deepEqual(planBoards(wanted, { onSlate: 8, ours: new Set(['actions']) }).boards, [{ key: 'actions' }], 'a full slate: only the agent\'s own')
  assert.equal(planBoards(wanted, { onSlate: 0 }).boards.length, 4)
})

test('on the slate: the standup ends with native boards beside the map; a person moving a decision to Final is respected', async () => {
  const r = await liveRig()
  await r.playTo(13 * 15_000 - 1) // through "book the lake house"
  const log = r.app.board('Decision log')
  assert.ok(log, 'the decision log is a native board')
  assert.deepEqual(log.model.workshop.lanes.map((l) => l.label), ['Proposed', 'Agreed', 'Final'], 'renamed on the fresh board')
  assert.deepEqual(log.model.workshop.behaviour?.rules || [], [], 'the team board\'s working rules are dropped (its three-card Doing limit would refuse the call)')
  const final = log.model.workshop.lanes.find((l) => l.label === 'Final')
  const hold = log.model.workshop.cards.find((c) => c.label.startsWith('Hold release'))
  // a person marks the decision final
  r.app.personBoardEdit(log.id, [{ kind: 'move_card', card: { id: hold.id }, lane: { id: final.id } }])
  await r.playTo(SPAN)
  const after = r.app.board('Decision log')
  assert.equal(after.model.workshop.cards.find((c) => c.id === hold.id).laneId, final.id, 'it stays in Final')
  assert.deepEqual(boardLanes(after), {
    Proposed: [],
    Agreed: ['Book the lake house · Ana · 3:00', 'Changelog note about the delay · Ana · 3:45'],
    Final: ['Hold release until SSO fix · Ana · 1:00'],
  })
  // no edit the agent sent ever put a card in Final
  for (const save of r.app.boardSaves().filter((s) => s.input.plan.operations[0].kind === 'workshop_edits' && s.input.plan.operations[0].boardId === log.id)) {
    for (const edit of save.input.plan.operations[0].edits) {
      const lane = typeof edit.lane === 'object' ? edit.lane?.id : edit.lane
      if (edit.kind === 'add_card' || edit.kind === 'move_card') assert.notEqual(lane, final.id, `${edit.kind} into Final`)
    }
  }
  // the action items carry owner and due; the open questions and the offsite's pros and cons
  assert.deepEqual(boardLanes(r.app.board('Action items'))['To do'], ['Fix Okta callback · Cy · due Dec 2', 'Draft the release notes · Ben', 'Send the lake house deposit · Ben · due Dec 4', 'Hand over the new icons · Cy · due Dec 1'])
  assert.deepEqual(boardLanes(r.app.board('Open questions')).Open, ['Which identity providers crash? · Ana', 'Tell customers about the delay? · Cy'])
  assert.deepEqual(boardLanes(r.app.board('Team offsite next month')), { Pros: ['Cheaper than the city hotel · Ben'], Cons: ['Two-hour drive for most · Ana'], Questions: [] })
  // Decision and Action as notes on the map too, with who and when in their detail
  const notes = r.app.slate.nodes.map((n) => n.options.text)
  assert.ok(notes.includes('Hold release until SSO fix\nDecision · Ana · 1:00'))
  assert.ok(notes.includes('Send the lake house deposit\nAction · Ben · for Ben · due Dec 4 · 3:15'))
  // every board was added with add_component (one operation, the slate's revision) as the agent
  const adds = r.app.boardSaves().filter((s) => s.input.plan.operations[0].kind === 'add_component')
  assert.equal(adds.length, 4)
  for (const add of adds) assert.equal(add.principal.builtin, 'slatebox')
  assert.equal(r.app.slate.options.name, 'Atlas standup', 'a named slate keeps its name')
})

test('a person\'s board edits win: a card they renamed or removed is never changed or brought back', async () => {
  const r = await liveRig()
  await r.playTo(14 * 15_000 - 1) // through the deposit
  const actions = r.app.board('Action items')
  const deposit = actions.model.workshop.cards.find((c) => c.label.startsWith('Send the lake house deposit'))
  const notes = actions.model.workshop.cards.find((c) => c.label.startsWith('Draft the release notes'))
  r.app.personBoardEdit(actions.id, [{ kind: 'rename_card', card: { id: deposit.id }, label: 'Deposit: Ben, by Friday' }, { kind: 'remove_card', card: { id: notes.id } }])
  await r.playTo(SPAN)
  const after = boardLanes(r.app.board('Action items'))['To do']
  assert.ok(after.includes('Deposit: Ben, by Friday'))
  assert.ok(!after.some((label) => label.startsWith('Draft the release notes')), 'a card a person removed stays removed')
  assert.ok(after.includes('Hand over the new icons · Cy · due Dec 1'), 'new actions still arrive')
})

test('a slate that already holds 7 boards gets only one more: the first the call needs', async () => {
  const r = await liveRig()
  for (let i = 0; i < 7; i += 1) {
    const made = componentAddition(r.app.slate, { component: 'retro', topic: `Sprint ${i + 1}` }, samples)
    for (const [path, value] of Object.entries(made.set)) {
      const parts = path.split('.')
      let at = r.app.slate
      for (const part of parts.slice(0, -1)) at = at[part] ??= {}
      at[parts.at(-1)] = structuredClone(value)
    }
    r.app.slate.revision += 1
  }
  assert.equal(r.app.boards().length, 7)
  await r.playTo(SPAN)
  assert.equal(r.app.boards().length, 8, 'never more than 8')
  const added = r.app.boards().filter((b) => !b.model.workshop.title.startsWith('Retro'))
  assert.deepEqual(added.map((b) => b.model.workshop.title), ['Triage: Open questions'], 'the SSO question came first')
  assert.ok(r.warnings.some((w) => /no room on the slate/.test(w)))
  assert.ok(LIVE_BOARDS.decisions)
})
