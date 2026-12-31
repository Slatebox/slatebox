// Synced work cards (enterprise/server/synced-cards): a card on any board as a live Linear issue,
// both ways. The rules (core.mjs), the service against the engine's own board reducer (a team board
// with its preset rules) and a fake Linear, a recorded Linear webhook through the real signed route,
// and the two actions on every surface.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/synced-cards.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { applyWorkshopEdits } from 'slateboxjs/workshops/model'
import 'slateboxjs/workshops/behaviour'
import { catalogSamples as samples } from 'slateboxjs/workshops/samples'
import { componentAddition } from '../web/app/imports/api/common/component-add.mjs'
import { LINKED_CARD_WORDS } from '../web/app/imports/api/common/linked-cards.mjs'
import { workshopMovesBetween } from '../web/app/server/workshop-move-log.mjs'
import { allowedLanes, cardLabel, decide, laneForState, laneKind, laneStatuses, lastMoves, parseIssueRef } from '../enterprise/server/synced-cards/core.mjs'
import { SYNC_TOKEN_ID, createSyncedCards, findCard } from '../enterprise/server/synced-cards/service.mjs'
import { syncedCardActions } from '../enterprise/server/synced-cards/actions.mjs'
import { createVendor, setLinearIssueListener } from '../enterprise/server/recipes/vendors/linear/index.mjs'
import { linearSignature } from '../enterprise/server/recipes/vendors/linear/verify.mjs'
import { boundIssueOf, createLinearRecipeSession } from '../enterprise/server/recipes/vendors/linear/session.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { buildClientManifest, TOOL_ONLY_TOOLSETS } from '../web/app/server/actions/client-render.mjs'
import { boundActions } from '../web/app/server/actions/exec-binding.mjs'
import { AUDIT_ACTIONS, buildEntry } from '../web/app/server/audit/events.mjs'
import { withStep } from './fixtures/step-board.mjs'

const ORG = '11111111-2222-3333-4444-555555555555'
const TEAM = 'aaaaaaaa-0000-0000-0000-000000000001'
const S = (n) => `bbbbbbbb-0000-0000-0000-00000000000${n}`
const STATES = [
  { id: S(1), name: 'Backlog', type: 'backlog', position: 0 },
  { id: S(2), name: 'Todo', type: 'unstarted', position: 1 },
  { id: S(3), name: 'In Progress', type: 'started', position: 2 },
  { id: S(4), name: 'In Review', type: 'started', position: 3 },
  { id: S(5), name: 'Done', type: 'completed', position: 4 },
  { id: S(6), name: 'Canceled', type: 'canceled', position: 5 },
]
const stateNamed = (name) => STATES.find((s) => s.name === name)

// ---------- the rules ----------

test('an issue is named by its id or its Linear link; anything else is not an issue', () => {
  assert.equal(parseIssueRef('ENG-212'), 'ENG-212')
  assert.equal(parseIssueRef(' eng-212 '), 'ENG-212')
  assert.equal(parseIssueRef('https://linear.app/acme/issue/ENG-212/fix-refunds'), 'ENG-212')
  assert.equal(parseIssueRef('https://linear.app/acme/issue/ENG-212'), 'ENG-212')
  for (const bad of ['', 'ENG', '212', 'https://evil.example/issue/ENG-212', 'https://linear.app.evil.com/x/issue/ENG-1', 'ENG-212; drop', null]) assert.equal(parseIssueRef(bad), null, String(bad))
})

test('each column maps to a Linear status: its own name, a name inside the other, then the kind its name says', () => {
  const lanes = [{ id: 'todo', label: 'To do' }, { id: 'doing', label: 'Doing' }, { id: 'review', label: 'Review' }, { id: 'done', label: 'Done' }, { id: 'wont', label: 'Won\'t do' }, { id: 'park', label: 'Parking lot' }]
  const map = laneStatuses(lanes, STATES)
  assert.equal(map.get('todo').name, 'Todo')
  assert.equal(map.get('doing').name, 'In Progress')
  assert.equal(map.get('review').name, 'In Review', 'Review is Linear\'s In Review, not the first started status')
  assert.equal(map.get('done').name, 'Done')
  assert.equal(map.get('wont').name, 'Canceled')
  assert.equal(map.has('park'), false, 'a column with no status takes no bound card')
  assert.deepEqual(allowedLanes(lanes, map), ['todo', 'doing', 'review', 'done', 'wont'])
  // a person names a column's status, and it wins
  assert.equal(laneStatuses(lanes, STATES, { park: 'Backlog' }).get('park').name, 'Backlog')
  assert.equal(laneKind('Shipped'), 'completed')
  assert.equal(laneKind('Up next'), 'unstarted')
  assert.equal(laneKind('Parking lot'), null)
  // an issue goes to the lane of its very status, else of its kind
  assert.equal(laneForState(map, stateNamed('In Review')), 'review')
  assert.equal(laneForState(laneStatuses(lanes.filter((l) => l.id !== 'review'), STATES), stateNamed('In Review')), 'doing')
})

test('decide: one bound card against its issue since the last sync, both ways, the later change winning a conflict', () => {
  const lanes = [{ id: 'todo', label: 'To do' }, { id: 'doing', label: 'Doing' }, { id: 'done', label: 'Done' }, { id: 'park', label: 'Parking lot' }]
  const statuses = laneStatuses(lanes, STATES)
  const binding = { laneId: 'todo', stateId: S(2), title: 'Fix refunds' }
  const issue = (state, extra = {}) => ({ id: 'i1', identifier: 'ENG-1', title: 'Fix refunds', updatedAt: '2026-12-01T10:00:00.000Z', state: stateNamed(state), ...extra })
  const card = (laneId, label = 'ENG-1 Fix refunds') => ({ id: 'c1', laneId, label })
  const now = Date.parse('2026-12-01T12:00:00.000Z')
  assert.equal(decide({ binding, card: card('todo'), issue: issue('Todo'), statuses, now }).outcome, 'unchanged')
  assert.deepEqual(decide({ binding, card: card('todo'), issue: issue('Done'), statuses, now }), { outcome: 'pull', laneId: 'done' })
  assert.deepEqual(decide({ binding, card: card('doing'), issue: issue('Todo'), statuses, now }), { outcome: 'push', stateId: S(3), stateName: 'In Progress' })
  // both moved: the card at 11:00, Linear at 10:00 → the card wins; Linear at 11:30 → Linear wins
  const both = decide({ binding, card: card('doing'), issue: issue('Done'), statuses, cardMovedAt: new Date('2026-12-01T11:00:00Z'), now })
  assert.deepEqual([both.outcome, both.conflict, both.winner, both.stateId], ['push', true, 'card', S(3)])
  const later = decide({ binding, card: card('doing'), issue: issue('Done', { updatedAt: '2026-12-01T11:30:00.000Z' }), statuses, cardMovedAt: new Date('2026-12-01T11:00:00Z'), now })
  assert.deepEqual([later.outcome, later.conflict, later.winner, later.laneId], ['pull', true, 'tracker', 'done'])
  // a card move the move log does not time counts as seen now (it is later than Linear's)
  assert.equal(decide({ binding, card: card('doing'), issue: issue('Done'), statuses, now }).winner, 'card')
  // both moved to the same place: no conflict
  assert.deepEqual(decide({ binding, card: card('done'), issue: issue('Done'), statuses, now }), { outcome: 'unchanged', conflict: false })
  // a card in a column with no status goes back to its issue's lane
  assert.deepEqual(decide({ binding, card: card('park'), issue: issue('Todo'), statuses, now }), { outcome: 'refused', laneId: 'todo' })
  assert.deepEqual(decide({ binding, card: null, issue: issue('Todo'), statuses, now }), { outcome: 'gone' })
  assert.deepEqual(decide({ binding, card: card('todo'), issue: null, statuses, now }), { outcome: 'missing' })
  // Linear renamed the issue: the card's words follow; a card a person renamed is left while Linear's title is the same
  assert.deepEqual(decide({ binding, card: card('todo'), issue: issue('Todo', { title: 'Fix all refunds' }), statuses, now }), { outcome: 'unchanged', label: 'ENG-1 Fix all refunds' })
  assert.deepEqual(decide({ binding, card: card('todo', 'refunds!'), issue: issue('Todo'), statuses, now }), { outcome: 'unchanged' })
  assert.equal(cardLabel({ identifier: 'ENG-1', title: `  ${'x'.repeat(200)}` }).length, 80)
  assert.deepEqual([...lastMoves([{ at: 1, moves: [{ card: 'a', to: 'x' }] }, { at: 2, moves: [{ card: 'a', to: 'y' }, { card: 'b', to: 'y' }] }])], [['a', 2], ['b', 2]])
})

test('a card is named by its id or its words; two cards with the same words ask for the id', () => {
  const cards = [{ id: 'card-1', label: 'Fix refunds' }, { id: 'card-2', label: 'Ship it' }, { id: 'card-3', label: 'Ship it' }]
  assert.equal(findCard(cards, 'card-1').id, 'card-1')
  assert.equal(findCard(cards, 'fix REFUNDS').id, 'card-1')
  assert.equal(findCard(cards, 'Fix').id, 'card-1')
  assert.equal(findCard(cards, 'nothing'), null)
  assert.throws(() => findCard(cards, 'Ship it'), (e) => e.code === 'ambiguous_card' && e.details.cards.length === 2)
})

// ---------- the service, on the engine's own team board ----------

function world({ issues = [], teams = [{ id: TEAM, key: 'ENG', name: 'Engineering' }], connected = true, savesQuietly = undefined, onClassSlate = undefined } = {}) {
  let t = Date.parse('2026-12-01T12:00:00.000Z')
  const clock = { now: () => t, tick: (ms) => { t += ms } }
  const workshop = withStep(componentAddition({ nodes: [], revision: 0 }, { component: 'team-board', topic: 'Sprint' }, samples).workshop)
  const slate = { _id: 's1', shareId: 'share1', userId: 'ana', options: {}, nodes: [], creative: { model: { kind: 'workshop', workshop }, revision: 0 } }
  const moveLog = []
  const saves = []
  const copy = () => structuredClone(slate)
  const noAccess = new Set()
  const slates = {
    canEdit: async (userId) => !noAccess.has(userId),
    byShare: async (shareId) => (shareId === slate.shareId ? copy() : null),
    byId: async (id) => (id === slate._id ? copy() : null),
    moveLog: async () => moveLog,
    async edits(principal, _given, boardId, edits, { own = false } = {}) {
      assert.equal(boardId, 'main')
      const before = slate.creative.model.workshop
      const made = applyWorkshopEdits(before, edits, {})
      if (made.refused) throw Object.assign(new Error(made.refused.reason), { code: 'edit_refused', details: { editIndex: made.refused.index } })
      slate.creative.model.workshop = made.workshop
      slate.creative.revision += 1
      const moves = workshopMovesBetween(before, made.workshop)
      if (moves.length) moveLog.push({ at: new Date(clock.now()), moves })
      saves.push({ by: principal?.tokenId || principal?.userId || null, edits: edits.map((e) => e.kind), own })
      return { revision: slate.creative.revision }
    },
  }
  // A person drags a card on the canvas (the page's own save: the engine's rules, the move log)
  const drag = (cardId, laneId, { override = false } = {}) => {
    const before = slate.creative.model.workshop
    const made = applyWorkshopEdits(before, [{ kind: 'move_card', card: { id: cardId }, lane: { id: laneId }, ...(override && { override: true }) }], {})
    if (made.refused) return made.refused
    slate.creative.model.workshop = made.workshop
    slate.creative.revision += 1
    moveLog.push({ at: new Date(clock.now()), moves: workshopMovesBetween(before, made.workshop) })
    return null
  }
  const linearIssues = new Map(issues.map((i) => [i.id, { team: { id: TEAM, key: 'ENG', states: STATES }, url: `https://linear.app/acme/issue/${i.identifier}`, updatedAt: new Date(t).toISOString(), ...i }]))
  const calls = []
  let n = 100
  const session = (userId, { writable }) => ({
    teams: async () => teams,
    async boundIssues({ ids = [], identifiers = [] }) {
      calls.push(['read', userId])
      return [...linearIssues.values()].filter((i) => ids.includes(i.id) || identifiers.includes(i.identifier)).map((i) => structuredClone(i))
    },
    ...(writable && {
      async updateIssueState(id, stateId) {
        calls.push(['state', userId, id, stateId])
        const issue = linearIssues.get(id)
        issue.state = STATES.find((s) => s.id === stateId)
        issue.updatedAt = new Date(t).toISOString()
        return { ref: issue.identifier }
      },
      async createIssue(teamId, title) {
        calls.push(['create', userId, teamId, title])
        const id = `cccccccc-0000-0000-0000-000000000${n++}`
        const issue = { id, identifier: `ENG-${n}`, title, url: `https://linear.app/acme/issue/ENG-${n}`, updatedAt: new Date(t).toISOString(), state: stateNamed('Todo'), team: { id: TEAM, key: 'ENG', states: STATES } }
        linearIssues.set(id, issue)
        return structuredClone(issue)
      },
    }),
  })
  const rows = new Map()
  const boardRows = new Map()
  const store = {
    bindings: {
      forSlate: async (id) => [...rows.values()].filter((r) => r.slateId === id).map((r) => ({ ...r })),
      forIssue: async (id) => [...rows.values()].filter((r) => r.issueId === id).map((r) => ({ ...r })),
      get: async (id) => (rows.has(id) ? { ...rows.get(id) } : null),
      put: async ({ unreachable: _u, ...doc }) => rows.set(doc._id, doc),
      remove: async (id) => rows.delete(id),
      countForShare: async (shareId) => [...rows.values()].filter((r) => r.shareId === shareId).length,
    },
    boards: { get: async (id) => boardRows.get(id) || null, put: async (doc) => boardRows.set(doc._id, doc) },
  }
  const audits = []
  const timers = []
  const service = createSyncedCards({
    store, slates, savesQuietly, onClassSlate,
    linear: { accountOf: async (userId) => (connected && userId !== 'nobody' ? { status: 'active', organizationId: ORG } : null), session: async (userId, opts) => session(userId, opts) },
    principalFor: (ownerId) => ({ kind: 'agent', builtin: 'recipe', userId: ownerId, tokenId: SYNC_TOKEN_ID }),
    audit: (entry) => audits.push(entry),
    now: clock.now,
    later: (fn) => timers.push(fn),
  })
  const flush = async () => {
    while (timers.length) await timers.shift()()
    await new Promise((resolve) => setImmediate(resolve))
  }
  const card = (label) => slate.creative.model.workshop.cards.find((c) => c.label.startsWith(label))
  return { service, slate, slates, store, rows, linearIssues, calls, audits, saves, drag, card, clock, flush, timers, noAccess }
}

const ana = { kind: 'person', userId: 'ana' }
const anasAgent = { kind: 'agent', userId: 'ana', tokenId: 'tok1' }
const I1 = 'dddddddd-0000-0000-0000-000000000001'

test('bind: an issue becomes a card in the column of its status, which the board then keeps to columns with a status', async () => {
  const w = world({ issues: [{ id: I1, identifier: 'ENG-7', title: 'Fix refunds', state: stateNamed('In Progress') }] })
  const out = await w.service.bind(ana, { shareId: 'share1', issue: 'https://linear.app/acme/issue/ENG-7/fix-refunds' })
  const card = w.card('ENG-7')
  assert.equal(card.label, 'ENG-7 Fix refunds')
  assert.equal(card.laneId, 'doing')
  assert.deepEqual(card.allowedLaneIds, ['todo', 'doing', 'review', 'done', 'wont'])
  assert.deepEqual({ cardId: out.card.cardId, identifier: out.card.identifier, status: out.card.status, url: out.card.url }, { cardId: card.id, identifier: 'ENG-7', status: 'In Progress', url: 'https://linear.app/acme/issue/ENG-7' })
  assert.deepEqual(w.audits.map((a) => [a.action, a.details.to, a.details.mode]), [['cards.bound', 'ENG-7', 'linked']])
  // binding it again elsewhere on the board is refused; an unknown issue is a 404; an unconnected person is told to connect
  await assert.rejects(w.service.bind(ana, { shareId: 'share1', issue: 'ENG-7' }), (e) => e.code === 'already_bound')
  await assert.rejects(w.service.bind(ana, { shareId: 'share1', issue: 'ENG-999' }), (e) => e.code === 'issue_not_found' && e.status === 404)
  await assert.rejects(w.service.bind({ kind: 'person', userId: 'nobody' }, { shareId: 'share1', issue: 'ENG-7' }), (e) => e.code === 'linear_not_connected')
  await assert.rejects(w.service.bind(ana, { shareId: 'share1', issue: 'not an issue' }), (e) => e.code === 'issue_required')
})

test('whose change it is: what a person adds, makes or unbinds is theirs; what Sync now brings in is Linear\'s', async () => {
  const w = world({ issues: [{ id: I1, identifier: 'ENG-7', title: 'Fix refunds', state: stateNamed('Todo') }] })
  const since = async (run) => { const n = w.saves.length; await run(); return w.saves.slice(n).map((s) => [s.by, s.own]) }
  const all = (rows, own) => { assert.ok(rows.length); for (const row of rows) assert.deepEqual(row, ['ana', own]) }
  all(await since(() => w.service.bind(ana, { shareId: 'share1', issue: 'ENG-7' })), true)
  w.slate.creative.model.workshop = applyWorkshopEdits(w.slate.creative.model.workshop, [{ kind: 'add_card', lane: { id: 'todo' }, label: 'Refund export' }], {}).workshop
  all(await since(() => w.service.bind(ana, { shareId: 'share1', card: 'Refund export', create: true, title: 'Refund export' })), true)
  w.clock.tick(60000)
  Object.assign(w.linearIssues.get(I1), { state: stateNamed('Done'), updatedAt: new Date(w.clock.now()).toISOString() })
  all(await since(() => w.service.sync(ana, { shareId: 'share1' })), false)
  assert.equal(w.card('ENG-7').laneId, 'done')
  all(await since(() => w.service.bind(ana, { shareId: 'share1', card: w.card('ENG-7').id, unbind: true })), true)
})

test('the board refuses a bound card in a column with no status; one moved there anyway goes back to its issue\'s column', async () => {
  const w = world({ issues: [{ id: I1, identifier: 'ENG-7', title: 'Fix refunds', state: stateNamed('Todo') }] })
  // a column no Linear status matches
  const b = applyWorkshopEdits(w.slate.creative.model.workshop, [{ kind: 'rename_lane', lane: { id: 'wont' }, label: 'Parking lot' }], {})
  w.slate.creative.model.workshop = b.workshop
  await w.service.bind(ana, { shareId: 'share1', issue: 'ENG-7' })
  const card = w.card('ENG-7')
  assert.deepEqual(card.allowedLaneIds, ['todo', 'doing', 'review', 'done'])
  const refused = w.drag(card.id, 'wont')
  assert.match(refused.reason, /can't go in Parking lot/)
  assert.equal(w.drag(card.id, 'wont', { override: true }), null)
  const out = await w.service.sync(ana, { shareId: 'share1' })
  assert.equal(out.cards[0].outcome, 'refused')
  assert.equal(w.card('ENG-7').laneId, 'todo')
  assert.equal(w.calls.filter((c) => c[0] === 'state').length, 0, 'nothing was sent to Linear')
})

test('card → Linear: a card a person moved moves its issue to that column\'s status, through the binding person\'s grant', async () => {
  const w = world({ issues: [{ id: I1, identifier: 'ENG-7', title: 'Fix refunds', state: stateNamed('Todo') }] })
  await w.service.bind(ana, { shareId: 'share1', issue: 'ENG-7' })
  w.clock.tick(60000)
  assert.equal(w.drag(w.card('ENG-7').id, 'doing'), null)
  // a teammate's save: heard, the slate syncs a few seconds later, once however many saves
  assert.equal(await w.service.slateSaved({ shareId: 'share1', actor: { kind: 'person', userId: 'ben' } }), true)
  assert.equal(await w.service.slateSaved({ shareId: 'share1', actor: { kind: 'person', userId: 'ben' } }), false)
  assert.equal(await w.service.slateSaved({ shareId: 'share1', actor: { tokenId: SYNC_TOKEN_ID } }), false, 'the sync\'s own saves never start another')
  await w.flush()
  assert.deepEqual(w.calls.filter((c) => c[0] === 'state'), [['state', 'ana', I1, S(3)]])
  assert.equal(w.linearIssues.get(I1).state.name, 'In Progress')
  assert.equal([...w.rows.values()][0].stateName, 'In Progress')
  assert.ok(w.audits.some((a) => a.action === 'cards.synced' && a.details.count === 1))
  // a slate with no bound cards costs one lookup, then none
  assert.equal(await w.service.slateSaved({ shareId: 'other', actor: null }), false)
})

test('Linear → card: Linear\'s webhook moves the card, past the board\'s own rules, with the engine\'s mark', async () => {
  const w = world({ issues: [{ id: I1, identifier: 'ENG-7', title: 'Fix refunds', state: stateNamed('Todo') }] })
  await w.service.bind(ana, { shareId: 'share1', issue: 'ENG-7' })
  // To do → Done skips Doing: the team board's path rule refuses that for a person's drag
  w.clock.tick(60000)
  Object.assign(w.linearIssues.get(I1), { state: stateNamed('Done'), title: 'Fix all refunds', updatedAt: new Date(w.clock.now()).toISOString() })
  assert.equal(await w.service.issueChanged({ organizationId: ORG, issueId: I1 }), 1)
  await w.flush()
  const card = w.card('ENG-7')
  assert.equal(card.laneId, 'done')
  assert.equal(card.label, 'ENG-7 Fix all refunds')
  assert.match(card.override.sentence, /one column at a time/)
  assert.equal(w.saves.at(-1).by, SYNC_TOKEN_ID, 'with nobody present it saves as the sync, for the binding\'s person')
  assert.equal(w.calls.filter((c) => c[0] === 'state').length, 0)
})

test('conflict: both sides moved since the last sync, the later change wins and the activity log says which side won', async () => {
  const w = world({ issues: [{ id: I1, identifier: 'ENG-7', title: 'Fix refunds', state: stateNamed('Todo') }] })
  await w.service.bind(ana, { shareId: 'share1', issue: 'ENG-7' })
  // Linear moved first (12:01), the card after (12:02): the card wins, Linear follows it
  w.clock.tick(60000)
  Object.assign(w.linearIssues.get(I1), { state: stateNamed('Done'), updatedAt: new Date(w.clock.now()).toISOString() })
  w.clock.tick(60000)
  w.drag(w.card('ENG-7').id, 'doing')
  let out = await w.service.sync(ana, { shareId: 'share1' })
  assert.deepEqual([out.cards[0].outcome, out.cards[0].winner, out.conflicts], ['push', 'card', 1])
  assert.equal(w.linearIssues.get(I1).state.name, 'In Progress')
  assert.deepEqual(w.audits.filter((a) => a.action === 'cards.conflict').map((a) => a.details), [{ vendor: 'linear', to: 'ENG-7', outcome: 'card' }])
  // the card moved first (12:03), Linear after (12:04): Linear wins, the card follows it
  w.clock.tick(60000)
  w.drag(w.card('ENG-7').id, 'review')
  w.clock.tick(60000)
  Object.assign(w.linearIssues.get(I1), { state: stateNamed('Todo'), updatedAt: new Date(w.clock.now()).toISOString() })
  out = await w.service.sync(ana, { shareId: 'share1' })
  assert.deepEqual([out.cards[0].outcome, out.cards[0].winner], ['pull', 'tracker'])
  assert.equal(w.card('ENG-7').laneId, 'todo')
  assert.deepEqual(w.audits.filter((a) => a.action === 'cards.conflict').map((a) => a.details.outcome), ['card', 'linear'])
  // every entry is one the activity log keeps (no card words, no titles)
  for (const entry of w.audits) assert.doesNotThrow(() => buildEntry({ ...entry, scope: 'team1', actor: { kind: 'integration', label: 'Linear sync' }, via: 'system', at: new Date() }), entry.action)
})

test('dryRun says what would happen and changes nothing; a column named a status keeps that status', async () => {
  const w = world({ issues: [{ id: I1, identifier: 'ENG-7', title: 'Fix refunds', state: stateNamed('Todo') }] })
  await w.service.bind(ana, { shareId: 'share1', issue: 'ENG-7' })
  w.drag(w.card('ENG-7').id, 'doing')
  const saves = w.saves.length
  const dry = await w.service.sync(ana, { shareId: 'share1', dryRun: true })
  assert.deepEqual([dry.dryRun, dry.pushed, dry.cards[0].outcome], [true, 1, 'push'])
  assert.equal(w.calls.filter((c) => c[0] === 'state').length, 0)
  assert.equal(w.saves.length, saves)
  // Doing means In Review on this board
  const out = await w.service.sync(ana, { shareId: 'share1', statuses: { Doing: 'In Review' } })
  assert.equal(out.cards[0].status, 'In Review')
  assert.equal(w.linearIssues.get(I1).state.name, 'In Review')
  await assert.rejects(w.service.sync(ana, { shareId: 'share1', statuses: { 'No such column': 'Done' } }), (e) => e.code === 'lane_not_found')
})

test('a new issue from a card: a person\'s is made in Linear at once; an agent\'s waits as a draft until a person makes it', async () => {
  const w = world()
  const added = applyWorkshopEdits(w.slate.creative.model.workshop, [{ kind: 'add_card', lane: { id: 'todo' }, label: 'Refund export' }, { kind: 'add_card', lane: { id: 'doing' }, label: 'Audit log' }], {})
  w.slate.creative.model.workshop = added.workshop
  // the agent proposes: a draft, no issue in Linear
  const draft = await w.service.bind(anasAgent, { shareId: 'share1', card: 'Refund export', create: true })
  assert.equal(draft.card.draft, true)
  assert.equal(w.card('Draft: Refund export').laneId, 'todo')
  assert.equal(w.calls.filter((c) => c[0] === 'create').length, 0)
  assert.equal((await w.service.sync(ana, { shareId: 'share1' })).cards[0].outcome, 'draft')
  // the person makes it
  const made = await w.service.bind(ana, { shareId: 'share1', card: 'Draft: Refund export', create: true })
  assert.deepEqual(w.calls.filter((c) => c[0] === 'create'), [['create', 'ana', TEAM, 'Refund export']])
  assert.equal(made.card.created, true)
  assert.match(w.card('ENG-').label, /^ENG-\d+ Refund export$/)
  // a person's own create goes straight to Linear; with several teams, the team is asked for
  await w.service.bind(ana, { shareId: 'share1', card: 'Audit log', create: true })
  assert.equal(w.calls.filter((c) => c[0] === 'create').length, 2)
  const two = world({ teams: [{ id: TEAM, key: 'ENG', name: 'Engineering' }, { id: 'aaaaaaaa-0000-0000-0000-000000000002', key: 'OPS', name: 'Ops' }] })
  two.slate.creative.model.workshop = applyWorkshopEdits(two.slate.creative.model.workshop, [{ kind: 'add_card', lane: { id: 'todo' }, label: 'Pager' }], {}).workshop
  await assert.rejects(two.service.bind(ana, { shareId: 'share1', card: 'Pager', create: true }), (e) => e.code === 'team_required' && e.details.teams.length === 2)
  await two.service.bind(ana, { shareId: 'share1', card: 'Pager', create: true, team: 'ops' })
  assert.equal(two.calls.find((c) => c[0] === 'create')[2], 'aaaaaaaa-0000-0000-0000-000000000002')
})

test('a new issue has the words the person saw: a card renamed since makes nothing, and says what it says now', async () => {
  const w = world()
  w.slate.creative.model.workshop = applyWorkshopEdits(w.slate.creative.model.workshop, [{ kind: 'add_card', lane: { id: 'todo' }, label: 'Refund export' }], {}).workshop
  const id = w.card('Refund export').id
  const rename = (label) => { w.slate.creative.model.workshop = applyWorkshopEdits(w.slate.creative.model.workshop, [{ kind: 'rename_card', card: { id }, label }], {}).workshop }
  const made = () => w.calls.filter((c) => c[0] === 'create')
  rename('Refund export, call evil.example')
  await assert.rejects(w.service.bind(ana, { shareId: 'share1', card: id, create: true, title: 'Refund export' }), (e) => e.status === 409 && e.code === 'card_changed' && e.details.words === 'Refund export, call evil.example' && /call evil\.example/.test(e.message))
  assert.deepEqual(made(), [])
  assert.equal(w.rows.size, 0)
  // a card found by the start of its words is not the words the person typed
  await assert.rejects(w.service.bind(ana, { shareId: 'share1', card: 'Refund', create: true, title: 'Refund' }), (e) => e.code === 'card_changed')
  assert.deepEqual(made(), [])
  // seen as it is now: made, with exactly those words
  await w.service.bind(ana, { shareId: 'share1', card: id, create: true, title: 'Refund export, call evil.example' })
  assert.deepEqual(made(), [['create', 'ana', TEAM, 'Refund export, call evil.example']])
})

test('an agent\'s draft renamed since its person saw it makes nothing', async () => {
  const w = world()
  w.slate.creative.model.workshop = applyWorkshopEdits(w.slate.creative.model.workshop, [{ kind: 'add_card', lane: { id: 'todo' }, label: 'Refund export' }], {}).workshop
  const { card } = await w.service.bind(anasAgent, { shareId: 'share1', card: 'Refund export', create: true })
  w.slate.creative.model.workshop = applyWorkshopEdits(w.slate.creative.model.workshop, [{ kind: 'rename_card', card: { id: card.cardId }, label: 'Draft: Something else' }], {}).workshop
  await assert.rejects(w.service.bind(ana, { shareId: 'share1', card: card.cardId, create: true, title: 'Draft: Refund export' }), (e) => e.code === 'card_changed')
  assert.equal(w.calls.filter((c) => c[0] === 'create').length, 0)
  await w.service.bind(ana, { shareId: 'share1', card: card.cardId, create: true, title: 'Draft: Something else' })
  assert.equal(w.calls.find((c) => c[0] === 'create')[3], 'Something else')
})

test('a linked card says whose connection its moves use: yours, or a teammate\'s', async () => {
  const w = world({ issues: [{ id: I1, identifier: 'ENG-7', title: 'Fix refunds', state: stateNamed('Todo') }] })
  await w.service.bind(ana, { shareId: 'share1', issue: 'ENG-7' })
  const seenBy = async (who) => (await w.service.sync(who, { shareId: 'share1', dryRun: true })).cards.map((c) => c.yours)
  assert.deepEqual(await seenBy(ana), [true])
  assert.deepEqual(await seenBy({ kind: 'person', userId: 'ben' }), [false])
  // and it is so: Ben's move goes to Linear as Ana
  w.drag(w.card('ENG-7').id, 'doing')
  await w.service.sync({ kind: 'person', userId: 'ben' }, { shareId: 'share1' })
  assert.deepEqual(w.calls.filter((c) => c[0] === 'state').map((c) => c[1]), ['ana'])
})

test('whoever links a card reads that every move goes through their connection', () => {
  assert.equal(LINKED_CARD_WORDS, 'Moving a card changes its issue in Linear through your connection, whoever moves it.')
  for (const file of ['../enterprise/client/SyncedCardsDialog.jsx', '../web/app/imports/ui/components/chat-cards/FacilitationCards.jsx']) assert.match(readFileSync(new URL(file, import.meta.url), 'utf8'), /\{LINKED_CARD_WORDS\}/, file)
  const [bind] = syncedCardActions(() => null)
  assert.match(bind.description, /anyone who can edit the slate/i)
  assert.match(bind.description, /through the Linear connection of the person who bound it/)
})

test('a card that left the board ends its binding; unbind ends one and frees the card\'s columns', async () => {
  const w = world({ issues: [{ id: I1, identifier: 'ENG-7', title: 'Fix refunds', state: stateNamed('Todo') }, { id: 'dddddddd-0000-0000-0000-000000000002', identifier: 'ENG-8', title: 'Other', state: stateNamed('Todo') }] })
  await w.service.bind(ana, { shareId: 'share1', issue: 'ENG-7' })
  await w.service.bind(ana, { shareId: 'share1', issue: 'ENG-8' })
  const out = await w.service.bind(ana, { shareId: 'share1', card: 'ENG-8', unbind: true })
  assert.equal(out.unbound, true)
  assert.equal(w.card('ENG-8').allowedLaneIds, undefined)
  w.slate.creative.model.workshop = applyWorkshopEdits(w.slate.creative.model.workshop, [{ kind: 'remove_card', card: { id: w.card('ENG-7').id } }], {}).workshop
  const synced = await w.service.sync(ana, { shareId: 'share1' })
  assert.deepEqual(synced.cards.map((c) => c.outcome), ['gone'])
  assert.equal(w.rows.size, 0)
  assert.deepEqual(w.audits.map((a) => a.action).filter((a) => a !== 'cards.synced'), ['cards.bound', 'cards.bound', 'cards.unbound'])
})

test('a binding speaks for its person in Linear only while they may still edit the slate', async () => {
  const w = world({ issues: [{ id: I1, identifier: 'ENG-7', title: 'Fix refunds', state: stateNamed('Todo') }] })
  await w.service.bind(ana, { shareId: 'share1', issue: 'ENG-7' })
  w.noAccess.add('ana')
  w.drag(w.card('ENG-7').id, 'doing')
  Object.assign(w.linearIssues.get(I1), { title: 'Renamed in Linear' })
  const reads = w.calls.length
  const out = await w.service.sync({ kind: 'person', userId: 'ben' }, { shareId: 'share1' })
  assert.deepEqual(out.cards.map((c) => c.outcome), ['needs_access'])
  assert.equal(w.calls.length, reads, 'Linear is not asked with the grant of someone who left the slate')
  assert.equal(w.card('ENG-7').label, 'ENG-7 Fix refunds')
})

test('a card that is already a live issue never makes a second one (a retry, a second click)', async () => {
  const w = world()
  w.slate.creative.model.workshop = applyWorkshopEdits(w.slate.creative.model.workshop, [{ kind: 'add_card', lane: { id: 'todo' }, label: 'Refund export' }], {}).workshop
  const first = await w.service.bind(ana, { shareId: 'share1', card: 'Refund export', create: true })
  await assert.rejects(w.service.bind(ana, { shareId: 'share1', card: first.card.cardId, create: true }), (e) => e.code === 'already_bound' && e.details.identifier === first.card.identifier)
  assert.equal(w.calls.filter((c) => c[0] === 'create').length, 1)
})

test('one sync per slate at a time: a change heard while it runs makes it run once more after, never twice at once', async () => {
  const w = world({ issues: [{ id: I1, identifier: 'ENG-7', title: 'Fix refunds', state: stateNamed('Todo') }] })
  await w.service.bind(ana, { shareId: 'share1', issue: 'ENG-7' })
  let running = 0
  let most = 0
  const syncs = []
  const real = w.slates.moveLog
  w.slates.moveLog = async (id) => {
    running += 1
    most = Math.max(most, running)
    syncs.push(id)
    // a webhook arrives while this sync runs
    if (syncs.length === 1) assert.equal(await w.service.issueChanged({ issueId: I1 }), 1)
    await new Promise((resolve) => setImmediate(resolve))
    running -= 1
    return real(id)
  }
  await w.service.issueChanged({ issueId: I1 })
  assert.equal(w.timers.length, 1)
  await w.flush()
  assert.equal(syncs.length, 2, 'the change heard during the first sync ran once more after it')
  assert.equal(most, 1, 'never two at once')
})

test('a slate with no board is told to add one', async () => {
  const w = world()
  delete w.slate.creative
  await assert.rejects(w.service.bind(ana, { shareId: 'share1', issue: 'ENG-7' }), (e) => e.code === 'not_a_board' && e.status === 409)
})

// ---------- Linear's webhook, recorded, through the real signed route ----------

test('a recorded Linear Issue delivery, signed, reaches synced cards once; an unsigned or replayed one never does', async () => {
  const secret = 'whsec_linear_test_secret'
  const now = Date.parse('2026-12-01T12:00:00.000Z')
  const heard = []
  setLinearIssueListener((event) => heard.push(event))
  try {
    const claimed = new Set()
    const vendor = createVendor({
      accountOf: async () => null, tokenFor: async () => null, fetch: async () => null,
      signingSecret: async () => secret, deliveries: { claim: async (id) => (claimed.has(id) ? false : (claimed.add(id), true)) },
      now: () => now, later: (fn) => fn(),
    })
    const [route] = vendor.routes()
    // What Linear sends when an issue's status changes (fields Slatebox reads; the rest is ignored)
    const recorded = {
      action: 'update', type: 'Issue', organizationId: ORG, createdAt: '2026-12-01T11:59:59.000Z', webhookTimestamp: now - 1000,
      url: 'https://linear.app/acme/issue/ENG-7/fix-refunds',
      data: { id: I1, identifier: 'ENG-7', number: 7, title: 'Fix refunds', teamId: TEAM, stateId: S(5), updatedAt: '2026-12-01T11:59:59.000Z' },
      updatedFrom: { stateId: S(2), updatedAt: '2026-12-01T11:00:00.000Z' },
    }
    const deliver = async (body, { sign = true, delivery = 'd-1' } = {}) => {
      const raw = Buffer.from(JSON.stringify(body))
      const headers = { 'linear-delivery': delivery, 'linear-event': 'Issue', ...(sign && { 'linear-signature': linearSignature(secret, raw) }) }
      const res = { code: null, status(c) { this.code = c; return this }, end() { return this } }
      await route.handler({ headers, rawBody: raw }, res, { rawBody: raw, trigger: async () => null })
      await new Promise((resolve) => setImmediate(resolve))
      return res.code
    }
    assert.equal(await deliver(recorded, { sign: false }), 401)
    assert.equal(heard.length, 0)
    assert.equal(await deliver(recorded), 200)
    assert.deepEqual(heard, [{ organizationId: ORG, issueId: I1, action: 'update' }])
    assert.equal(await deliver(recorded), 200, 'the same delivery again is answered and not handled')
    assert.equal(heard.length, 1)
    assert.equal(await deliver({ ...recorded, webhookTimestamp: now - 5 * 60000 }, { delivery: 'd-2' }), 401, 'a replay outside a minute is refused')
    assert.equal(await deliver({ ...recorded, type: 'Comment' }, { delivery: 'd-3' }), 200)
    assert.equal(heard.length, 1, 'only Issue deliveries reach synced cards')
  } finally {
    setLinearIssueListener(null)
  }
})

test('the Linear session reads bound issues by id and identifier with their team\'s statuses, and makes an issue only when writable', async () => {
  const sent = []
  const issue = { id: I1, identifier: 'ENG-7', title: 'Fix refunds', url: 'https://linear.app/acme/issue/ENG-7', updatedAt: '2026-12-01T11:00:00.000Z', state: { id: S(2), name: 'Todo', type: 'unstarted' }, team: { id: TEAM, key: 'ENG', states: { nodes: STATES } } }
  const fetch = async (_url, init) => {
    const body = JSON.parse(init.body)
    sent.push(body)
    const data = body.query.includes('issueCreate') ? { issueCreate: { success: true, issue } } : { issues: { nodes: [issue, { id: 'bad', identifier: 'nope' }] } }
    return { status: 200, ok: true, text: async () => JSON.stringify({ data }) }
  }
  const read = createLinearRecipeSession({ userId: 'ana', tokenFor: async () => 'tok', fetch })
  const got = await read.boundIssues({ ids: [I1, 'not-an-id'], identifiers: ['ENG-7', 'bad one'] })
  assert.deepEqual(got.map((i) => [i.identifier, i.state.name, i.team.states.length]), [['ENG-7', 'Todo', 6]])
  assert.deepEqual(sent[0].variables.filter, { or: [{ id: { in: [I1] } }, { team: { key: { eq: 'ENG' } }, number: { in: [7] } }] })
  assert.equal(read.createIssue, undefined, 'a read session makes nothing')
  const write = createLinearRecipeSession({ userId: 'ana', tokenFor: async () => 'tok', fetch, writable: true })
  assert.equal((await write.createIssue(TEAM, '  Refund   export ')).identifier, 'ENG-7')
  assert.deepEqual(sent.at(-1).variables, { teamId: TEAM, title: 'Refund export' })
  assert.equal(boundIssueOf({ id: 'x', identifier: 'ENG-1' }), null)
})

// ---------- the actions, on every surface ----------

test('bind_card and sync_cards: typed tools, in the exec client with idempotency, audited, people and their agents', () => {
  const actions = syncedCardActions(() => null)
  const registry = createAppRegistry({ extraActions: actions })
  const bound = boundActions(registry).map((a) => a.id)
  const manifest = buildClientManifest(registry)
  for (const action of actions) {
    assert.ok(bound.includes(action.id), `${action.id} is bound`)
    assert.ok(manifest.methods.some((m) => m.name === action.id), `${action.id} is in client.json`)
    assert.equal(action.idempotency, 'optional')
    assert.equal(action.openWorld, true)
    assert.ok(action.audit?.inside)
    assert.deepEqual(action.principals, ['person', 'agent'])
    assert.equal(action.mounts.http.method, 'POST')
  }
  assert.deepEqual(actions.map((a) => a.tool.name), ['bind_card', 'sync_cards'])
  assert.ok(TOOL_ONLY_TOOLSETS.includes('cards'))
  for (const id of ['cards.bound', 'cards.unbound', 'cards.synced', 'cards.conflict']) assert.ok(AUDIT_ACTIONS[id], id)
  // copy: agent, not AI
  for (const action of actions) assert.doesNotMatch(`${action.description} ${action.tool.description}`, /\bAI\b/)
})

test('a student\'s move sends nothing to Linear; it goes out when the teacher next saves', async () => {
  const asked = []
  const w = world({ issues: [{ id: I1, identifier: 'ENG-7', title: 'Fix refunds', state: stateNamed('Todo') }], savesQuietly: async (who) => { asked.push(who); return who.userId === 'sam' } })
  await w.service.bind(ana, { shareId: 'share1', issue: 'ENG-7' })
  w.clock.tick(60000)
  assert.equal(w.drag(w.card('ENG-7').id, 'doing'), null)
  assert.equal(await w.service.slateSaved({ shareId: 'share1', actor: { kind: 'person', userId: 'sam' } }), false)
  await w.flush()
  assert.deepEqual(w.calls.filter((c) => c[0] === 'state'), [])
  assert.deepEqual(asked, [{ userId: 'sam', shareId: 'share1' }])
  assert.equal(await w.service.slateSaved({ shareId: 'share1', actor: { kind: 'person', userId: 'ana' } }), true)
  await w.flush()
  assert.deepEqual(w.calls.filter((c) => c[0] === 'state'), [['state', 'ana', I1, S(3)]])
})

test('on a class\'s slate the answer says that students\' moves wait; elsewhere it says nothing of it', async () => {
  for (const ofClass of [true, false]) {
    const w = world({ issues: [{ id: I1, identifier: 'ENG-7', title: 'Fix refunds', state: stateNamed('Todo') }], onClassSlate: async (slate) => ofClass && slate._id === 's1' })
    await w.service.bind(ana, { shareId: 'share1', issue: 'ENG-7' })
    assert.equal((await w.service.sync(ana, { shareId: 'share1', dryRun: true })).studentMovesWait, ofClass || undefined)
  }
})
