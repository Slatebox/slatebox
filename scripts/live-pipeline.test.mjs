// Slatebox Live's pipeline (enterprise/server/live/pipeline.mjs): each closed window folded into the
// ledger and saved to the slate as native notes, through slates.applyOperations only, one save a
// window with expectedRevision, as the "Slatebox agent"; a person's edits win; placed notes never
// move; only the agent's notes are removed; 423 agents_paused stops saving (folding goes on) and
// one catch-up saves the rest; slate_changed is retried once; receipts are kept and each window is
// undone on its own. Against a fake registry over the real engine's applier, with the golden
// standup (enterprise/live/fixtures/standup.mjs). Run with --import ./scripts/enterprise-resolve.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { createLivePipeline, LIVE_PREFIX, summaryOf } from '../enterprise/server/live/pipeline.mjs'
import { createLiveSlates } from '../enterprise/server/live/slates.mjs'
import { createPipelineStore, createSessionRecord } from '../enterprise/server/live/store.mjs'
import { liveActions } from '../enterprise/server/live/actions.mjs'
import { liveTokenId } from '../enterprise/server/live/principal.mjs'
import { liveConfig } from '../enterprise/live/config.mjs'
import { CENTER_KEY } from '../enterprise/live/desired.mjs'
import { noteId } from '../enterprise/server/recipes/reconcile.mjs'
import { UPDATE_WORDS } from '../enterprise/common/live/words.mjs'
import { parseServerMessage, serverMessage } from '../enterprise/common/live/protocol.mjs'
import { problem } from '../web/app/server/actions/errors.mjs'
import { createMemoryCollection } from './fakes/mongo-memory.mjs'
import { STANDUP_EXPECTED, STANDUP_TOPIC, standupModel, standupSegments } from '../enterprise/live/fixtures/standup.mjs'

const SLATE = 'slate1'
const SHARE = 'share1'
const idOf = (key) => noteId(LIVE_PREFIX, `node:${key}`)
const clone = (v) => structuredClone(v)
const byId = (nodes) => new Map(nodes.map((n) => [n.options.id, n]))

// The app's registry as the pipeline meets it: slates.applyOperations (the real engine's applier,
// a revision a save, an operation run per save, the event log) and slates.undo (the caller's newest
// run taken back, note by note, unless someone changed that note since).
function fakeApp({ name = STANDUP_TOPIC } = {}) {
  const app = { slate: { _id: SLATE, shareId: SHARE, revision: 0, nodes: [], options: { name } }, events: [], runs: [], calls: [], paused: false, failNext: 0, failCode: 'slate_changed' }
  const notesOf = (nodes) => new Map(nodes.map((n) => [n.options.id, JSON.stringify(n)]))
  const changedProps = (before, after) => {
    const out = []
    const b = byId(before)
    const a = byId(after)
    for (const [id, node] of a) {
      if (!b.has(id)) out.push([id, '*'])
      else if (JSON.stringify(b.get(id)) !== JSON.stringify(node)) {
        for (const key of Object.keys(node.options)) if (JSON.stringify(node.options[key]) !== JSON.stringify(b.get(id).options[key])) out.push([id, key === 'xPos' ? 'x' : key === 'yPos' ? 'y' : key])
        if (JSON.stringify(node.relationships) !== JSON.stringify(b.get(id).relationships)) out.push([id, 'associations'])
      }
    }
    for (const id of b.keys()) if (!a.has(id)) out.push([id, '*'])
    return out
  }
  const save = (nodes, actor) => {
    const before = app.slate.nodes
    app.slate.nodes = nodes
    app.slate.revision += 1
    app.events.push({ slateId: SLATE, revision: app.slate.revision, actor, properties: changedProps(before, nodes) })
    return before
  }
  app.registry = {
    async run(principal, id, input, { idempotencyKey } = {}) {
      app.calls.push({ id, principal, input: clone(input), idempotencyKey })
      if (app.paused) throw problem(423, 'agents_paused', 'People on this slate paused its agents.')
      if (id === 'slates.applyOperations') {
        assert.equal(input.shareId, SHARE)
        assert.equal(input.mode, 'save')
        assert.ok(Number.isInteger(input.expectedRevision), 'a canvas plan names its revision')
        if (app.failNext > 0) {
          app.failNext -= 1
          throw problem(409, app.failCode, 'The slate changed.')
        }
        const applied = applyPlanToJSON({ nodes: clone(app.slate.nodes) }, input.plan, { requireMatches: false }).slate
        const before = save(applied.nodes, { userId: principal.userId, tokenId: principal.tokenId })
        const run = { _id: `run${app.runs.length + 1}`, tokenId: principal.tokenId, idempotencyKey, before: clone(before), after: clone(applied.nodes), undoneBy: null, plan: input.plan }
        app.runs.push(run)
        return { status: 201, body: { revision: app.slate.revision } }
      }
      if (id === 'slates.undo') {
        const run = [...app.runs].reverse().find((r) => r.tokenId === principal.tokenId && !r.undoneBy)
        if (!run) throw problem(409, 'nothing_to_undo', 'Nothing to undo.')
        const was = notesOf(run.before)
        const became = notesOf(run.after)
        const now = clone(app.slate.nodes)
        const current = byId(now)
        let nodes = now
        for (const [nid, json] of became) {
          if (!was.has(nid)) nodes = nodes.filter((n) => n.options.id !== nid)
          else if (was.get(nid) !== json && JSON.stringify(current.get(nid)) === json) nodes = nodes.map((n) => (n.options.id === nid ? JSON.parse(was.get(nid)) : n))
        }
        for (const [nid, json] of was) if (!became.has(nid) && !current.has(nid)) nodes.push(JSON.parse(json))
        const ids = new Set(nodes.map((n) => n.options.id))
        for (const n of nodes) n.relationships = { ...(n.relationships || {}), associations: (n.relationships?.associations || []).filter((a) => ids.has(a.childId) && ids.has(a.parentId || n.options.id)) }
        save(nodes, { userId: principal.userId, tokenId: principal.tokenId })
        run.undoneBy = 'undo'
        return { status: 200, body: { ok: true, shareId: SHARE, undone: run._id, revision: app.slate.revision, operations: [], left: [] } }
      }
      throw new Error(`unexpected ${id}`)
    },
  }
  // a person's own edit, as a canvas save (their user id, no token)
  app.personEdit = (fn) => {
    const nodes = clone(app.slate.nodes)
    fn(nodes)
    save(nodes, { userId: 'ben' })
  }
  app.slates = createLiveSlates({
    registry: app.registry,
    readSlate: async (slateId) => (slateId === SLATE ? clone(app.slate) : null),
    events: async (slateId, since) => app.events.filter((e) => e.slateId === slateId && e.revision > (since ?? -1)),
    paused: async () => app.paused,
    runOf: async (tokenId, key) => app.runs.find((r) => r.tokenId === tokenId && r.idempotencyKey === key) || null,
  })
  app.saves = () => app.calls.filter((c) => c.id === 'slates.applyOperations')
  app.note = (key) => app.slate.nodes.find((n) => n.options.id === idOf(key)) || null
  return app
}

// A pipeline over the fake app, its store on in-memory collections, a clock the test moves.
async function rig({ app = fakeApp(), model = standupModel(), sessionId = 'standup1' } = {}) {
  const clock = { at: 0, now: () => clock.at, setInterval: () => 1, clearInterval: () => {} }
  const sessions = createSessionRecord(createMemoryCollection('liveSessions'), { now: clock.now })
  await sessions.start({ _id: sessionId, run: 'r1', userId: 'ana', slateId: SLATE, shareId: SHARE, source: 'device', startedAt: new Date(0), lastTickAt: new Date(0) })
  const ledger = createMemoryCollection('liveLedger')
  const store = { ...createPipelineStore({ ledger, notes: createMemoryCollection('liveNotes'), receipts: createMemoryCollection('liveReceipts') }, { now: clock.now }), sessions }
  const presence = { plans: [], ended: [], plan: async (principal, slate, steps) => { presence.plans.push({ principal, slate, steps }) }, end: async (runId, outcome) => { presence.ended.push({ runId, outcome }) } }
  const pipeline = createLivePipeline({
    slates: app.slates, presence, store, config: () => liveConfig({}), clock, log: { warn() {}, error(message) { throw new Error(message) } },
    ai: (session) => ({ userId: session.starterId, text: (id) => `<${id}>`, complete: model.complete }),
  })
  const emitted = []
  const session = { id: sessionId, starterId: 'ana', slateId: SLATE, shareId: SHARE }
  const sink = pipeline.open({ session, emit: (type, fields) => { serverMessage(type, fields); emitted.push({ type, ...fields }) } })
  const arrivals = standupSegments(sessionId)
  let next = 0
  // the call, up to a moment: segments as they arrive, the window closed when it is due
  const playTo = async (until) => {
    for (; clock.at <= until; clock.at += 500) {
      while (next < arrivals.length && arrivals[next].arriveAt <= clock.at) sink.segment(arrivals[next++].segment)
      await sink.tick()
    }
  }
  return { app, model, clock, store, presence, pipeline, sink, emitted, playTo, sessionId, ledger }
}

const positions = (app) => new Map(app.slate.nodes.map((n) => [n.options.id, [n.options.xPos, n.options.yPos]]))

test('golden: the standup becomes a native mind map, one applyOperations a window, each its own run', async () => {
  const r = await rig()
  const placed = new Map()
  for (let stretch = 0; stretch < 20; stretch += 1) {
    await r.playTo(stretch * 15_000 + 14_000)
    // R2: a note the agent placed never moves
    for (const [id, at] of positions(r.app)) {
      if (placed.has(id)) assert.deepEqual(at, placed.get(id), `${id} moved`)
      else placed.set(id, at)
    }
  }
  await r.sink.end()
  const saves = r.app.saves()
  const receipts = await r.store.receipts.list(r.sessionId)
  // one save a window that changed the slate: not the three of small talk, the one with nothing new,
  // nor the one that only named a theme for the first time (a theme is a branch from its second mention)
  assert.equal(saves.length, 15)
  assert.equal(receipts.length, 15)
  const runIds = saves.map((s) => s.principal.runId)
  assert.equal(new Set(runIds).size, saves.length, 'each window its own run')
  for (const s of saves) {
    assert.equal(s.principal.builtin, 'slatebox')
    assert.equal(s.principal.tokenId, liveTokenId(r.sessionId))
    assert.equal(s.principal.tokenName, 'Slatebox agent')
    assert.ok(s.input.plan.operations.length <= 50)
    // native notes and lines only: no boards, no components, nothing laid over the canvas
    for (const op of s.input.plan.operations) assert.ok(['add_nodes', 'update_nodes', 'connect_nodes', 'disconnect_nodes', 'delete_nodes', 'update_connections'].includes(op.kind), op.kind)
  }
  // each save names the revision it read
  saves.forEach((s, i) => assert.equal(s.input.expectedRevision, i, 'the slate only changed by these saves'))
  // the cursor: one plan of at most 3 steps a run, ended when saved
  assert.equal(r.presence.plans.length, 15)
  for (const p of r.presence.plans) {
    assert.ok(p.steps.length <= 3)
    assert.equal(p.principal.tokenName, 'Slatebox agent')
  }
  assert.deepEqual(r.presence.ended.map((e) => e.runId), runIds)
  // the slate: the meeting in the center, its three themes, every point under its theme
  const center = r.app.note(CENTER_KEY)
  assert.equal(center.options.text, STANDUP_TOPIC)
  const parentOf = new Map()
  for (const n of r.app.slate.nodes) for (const a of n.relationships?.associations || []) parentOf.set(a.childId, a.parentId || n.options.id)
  for (const [from, to] of STANDUP_EXPECTED.graph.edges) assert.equal(parentOf.get(idOf(to)), idOf(from), `${from} → ${to}`)
  // one line into each note: a point that moved under its theme lost its line from the center
  const lines = r.app.slate.nodes.flatMap((n) => n.relationships?.associations || [])
  assert.equal(lines.length, STANDUP_EXPECTED.graph.edges.length)
  assert.equal(r.app.slate.nodes.length, 1 + STANDUP_EXPECTED.ledger.length)
  assert.equal(r.app.note('point:fix-okta').options.text, 'Fix Okta callback\nAction · Cy · for Cy · due Dec 2 · 1:15')
  // receipts: each window, its run, its saves, the revision, words and counts; the browser was told.
  // The first: the center and the first point under it (its theme is not a branch yet)
  const first = receipts[0]
  assert.deepEqual({ windowSeq: first.windowSeq, runId: first.runId, revision: first.revision, counts: first.counts }, { windowSeq: 1, runId: `${r.sessionId}:w1`, revision: 1, counts: { added: 2, updated: 0, removed: 0 } })
  assert.deepEqual(first.operationRunIds, ['run1'])
  assert.equal(first.summary, 'Added 2 notes.')
  assert.deepEqual(first.added.filter((a) => a.kind === 'note').map((a) => a.key).sort(), ['node:center', 'node:point:beta-smoke'])
  const saved = r.emitted.filter((e) => e.type === 'saved')
  assert.deepEqual(saved.map((e) => e.receiptId), receipts.map((x) => x._id))
  // latency, numbers only, a row a window
  const row = await r.store.sessions.get(r.sessionId)
  assert.equal(row.latency.length, 20, 'every window, the quiet ones too')
  for (const entry of row.latency) assert.ok(entry.length === 3 && entry.every(Number.isInteger))
})

test("a person's edit wins: the agent never changes or re-adds a note a person changed or deleted", async () => {
  // the model words the lake house again later, differently
  const base = standupModel()
  const model = {
    calls: base.calls,
    async complete(request) {
      const turn = await base.complete(request)
      if (/cheaper than the city hotel/.test(request.prompts[0].content)) turn.toolCall.arguments.rows.push({ kind: 'idea', key: 'lake-house', text: 'Lake house sleeps twelve', topic: 'offsite', speaker: 'Ben' })
      if (/two hour drive/.test(request.prompts[0].content)) turn.toolCall.arguments.rows.push({ kind: 'idea', key: 'beta-smoke', text: 'Beta smoke tests all green', topic: 'release', speaker: 'Ana' })
      return turn
    },
  }
  const r = await rig({ model })
  await r.playTo(9 * 15_000 - 1) // through the lake house (window 9)
  const lake = r.app.note('point:lake-house')
  assert.match(lake.options.text, /^Lake house fits twelve/)
  // a person rewrites the lake house note and deletes the beta note
  r.app.personEdit((nodes) => {
    nodes.find((n) => n.options.id === idOf('point:lake-house')).options.text = 'Lake house (Ben checks dates)'
    const gone = idOf('point:beta-smoke')
    nodes.splice(nodes.findIndex((n) => n.options.id === gone), 1)
    for (const n of nodes) n.relationships.associations = n.relationships.associations.filter((a) => a.childId !== gone)
  })
  const personRevision = r.app.slate.revision
  await r.playTo(12 * 15_000)
  // the next save read the slate after the person's edit
  const after = r.app.saves().filter((s) => s.input.expectedRevision >= personRevision)
  assert.ok(after.length >= 1)
  assert.equal(r.app.note('point:lake-house').options.text, 'Lake house (Ben checks dates)', 'the person\'s words stay')
  assert.equal(r.app.note('point:beta-smoke'), null, 'a note a person deleted is not added again')
  for (const s of after) for (const op of s.input.plan.operations) {
    for (const id of [...(op.ids || []), ...(op.target?.ids || [])]) assert.ok(id !== idOf('point:lake-house') && id !== idOf('point:beta-smoke'), `${op.kind} touched a person's note`)
  }
  const rows = await r.store.ledger.rows(r.sessionId)
  assert.equal(rows.find((x) => x.key === 'point:beta-smoke').state, 'tombstoned')
  assert.equal(rows.find((x) => x.key === 'point:beta-smoke').deletedByPerson, true)
  assert.equal(rows.find((x) => x.key === 'point:lake-house').state, 'open', 'an edited note keeps its row')
  await r.sink.end()
})

test("only the agent's own notes are removed; a person's notes and lines stay", async () => {
  const r = await rig()
  r.app.personEdit((nodes) => {
    nodes.push({ options: { id: 'mine1', text: 'Ben\'s own note', xPos: 0, yPos: 0, width: 140, height: 70 }, relationships: { associations: [] } })
  })
  await r.playTo(6 * 15_000) // through the hold decision: the beta note moves from the center to its branch
  const removals = r.app.saves().flatMap((s) => s.input.plan.operations.filter((op) => op.kind === 'delete_nodes' || op.kind === 'disconnect_nodes'))
  assert.ok(removals.length >= 1, 'the agent takes away its own line when a theme becomes a branch')
  for (const op of removals) {
    const ids = [...(op.target?.ids || []), ...(op.from?.ids || []), ...(op.to?.ids || [])]
    for (const id of ids) assert.match(id, /^lv_/, 'only the agent\'s ids')
  }
  assert.ok(r.app.slate.nodes.some((n) => n.options.id === 'mine1'))
  await r.playTo(20 * 15_000)
  await r.sink.end()
  assert.ok(r.app.slate.nodes.some((n) => n.options.id === 'mine1'), 'still there at the end')
})

test('423 agents_paused stops saving but folding goes on; once resumed, one catch-up saves the rest', async () => {
  const r = await rig()
  await r.playTo(4 * 15_000 - 1) // windows 1 to 4 saved
  const savedBefore = r.app.saves().length
  r.app.paused = true
  await r.playTo(7 * 15_000 - 1) // windows 5 to 7: folded, refused
  const refused = r.app.saves().length - savedBefore
  assert.equal(refused, 1, 'the first refusal marks the session; later windows do not try')
  assert.equal((await r.store.sessions.place(r.sessionId)).agents, 'paused')
  assert.ok(r.emitted.some((e) => e.type === 'notice' && e.reason === 'agents-paused'))
  const ledger = await r.store.ledger.rows(r.sessionId)
  assert.ok(ledger.some((x) => x.key === 'point:release-notes'), 'window 7 was folded while paused')
  assert.equal(r.app.note('point:release-notes'), null)
  // undo is refused while paused, in words that say so
  const undoPaused = await r.sink.undo()
  assert.deepEqual({ ok: undoPaused.ok, code: undoPaused.code, message: undoPaused.message }, { ok: false, code: 'agents_paused', message: UPDATE_WORDS.undoPaused })
  assert.ok(r.emitted.some((e) => e.type === 'undone' && e.ok === false && e.message === UPDATE_WORDS.undoPaused))
  // catch up while still paused: refused too
  assert.equal((await r.pipeline.catchUp({ sessionId: r.sessionId, userId: 'ana' })).code, 'agents_paused')
  // people resume agents: the next window offers the catch-up and saves nothing itself
  r.app.paused = false
  const beforeResume = r.app.saves().length
  await r.playTo(9 * 15_000 - 1)
  assert.equal(r.app.saves().length, beforeResume, 'nothing saved until the person catches up')
  assert.equal((await r.store.sessions.place(r.sessionId)).agents, 'resumable')
  assert.equal(r.emitted.filter((e) => e.type === 'notice' && e.reason === 'catch-up').length, 1, 'offered once')
  const caught = await r.sink.catchUp()
  assert.equal(caught.ok, true)
  assert.equal(r.app.saves().length, beforeResume + 1, 'one save')
  assert.ok(r.app.note('point:release-notes'), 'what was heard while paused is on the slate')
  assert.ok(r.app.note('point:lake-house'))
  assert.equal((await r.store.sessions.place(r.sessionId)).agents, 'live')
  assert.ok(r.emitted.some((e) => e.type === 'saved' && e.receiptId === caught.receiptId))
  // a second catch-up has nothing left; windows save on their own again
  assert.equal((await r.pipeline.catchUp({ sessionId: r.sessionId, userId: 'ana' })).message, UPDATE_WORDS.nothingToCatchUp)
  const live = r.app.saves().length
  await r.playTo(10 * 15_000 - 1)
  assert.equal(r.app.saves().length, live + 1)
  await r.sink.end()
})

test('slate_changed is retried once on a fresh read; a second conflict carries the window to the next', async () => {
  const r = await rig()
  await r.playTo(2 * 15_000 - 1)
  const before = r.app.saves().length
  r.app.failNext = 1
  await r.playTo(3 * 15_000 - 1)
  assert.equal(r.app.saves().length, before + 2, 'refused, then saved on the second try')
  const receipts = await r.store.receipts.list(r.sessionId)
  assert.equal(receipts.length, 2)
  assert.ok(r.app.note('point:which-idps'))
  // two conflicts: nothing saved this window, no receipt; the next window saves both
  r.app.failNext = 2
  await r.playTo(4 * 15_000 - 1)
  assert.equal((await r.store.receipts.list(r.sessionId)).length, 2)
  assert.equal(r.app.note('point:okta-only'), null)
  await r.playTo(5 * 15_000 - 1)
  assert.ok(r.app.note('point:okta-only'), 'carried into the next save')
  assert.ok(r.app.note('point:hold-release'))
  assert.equal((await r.store.receipts.list(r.sessionId)).length, 3)
  await r.sink.end()
})

test('each window is undone on its own: its notes go, and are not added again', async () => {
  const r = await rig()
  await r.playTo(3 * 15_000 - 1) // two saves: the center and the beta note, then the SSO question
  assert.ok(r.app.note('point:which-idps'))
  const out = await r.sink.undo()
  assert.equal(out.ok, true)
  assert.equal(out.receiptId, `${r.sessionId}:2`)
  assert.equal(r.app.note('point:which-idps'), null, 'the newest window is undone')
  assert.ok(r.app.note('point:beta-smoke'), 'the one before stays')
  assert.ok(r.emitted.some((e) => e.type === 'undone' && e.ok && e.receiptId === out.receiptId))
  const undoCall = r.app.calls.filter((c) => c.id === 'slates.undo')
  assert.equal(undoCall.length, 1)
  assert.equal(undoCall[0].principal.runId, `${r.sessionId}:w2`, 'as the window\'s own principal')
  assert.equal(undoCall[0].principal.builtin, 'slatebox')
  // the undone row stays away, while the rest of the call goes on
  await r.playTo(6 * 15_000)
  assert.equal(r.app.note('point:which-idps'), null)
  assert.ok(r.app.note('point:okta-only'))
  // the first window next, then nothing left: the center comes back with the next note
  await r.sink.undo()
  await r.sink.undo()
  await r.sink.undo()
  await r.sink.undo()
  const none = await r.sink.undo()
  assert.deepEqual({ ok: none.ok, code: none.code }, { ok: false, code: 'nothing_to_undo' })
  assert.equal(r.app.slate.nodes.length, 0)
  await r.playTo(9 * 15_000 - 1)
  assert.ok(r.app.note(CENTER_KEY), 'the map gets its middle back')
  assert.ok(r.app.note('point:lake-house'))
  assert.equal(r.app.note('point:beta-smoke'), null)
  await r.sink.end()
})

test('live.undo and live.catchUp: only the person who started the session', async () => {
  const r = await rig()
  await r.playTo(3 * 15_000 - 1)
  const actions = liveActions(() => ({ undo: r.pipeline.undo, catchUp: r.pipeline.catchUp }))
  const undo = actions.find((a) => a.id === 'live.undo')
  const catchUp = actions.find((a) => a.id === 'live.catchUp')
  assert.equal(undo.kind, 'write')
  assert.deepEqual(undo.principals, ['person'])
  await assert.rejects(undo.handler({ kind: 'person', userId: 'ben' }, { sessionId: r.sessionId }), (error) => error.status === 404 && error.message === UPDATE_WORDS.notYours)
  const done = await undo.handler({ kind: 'person', userId: 'ana' }, { sessionId: r.sessionId })
  assert.equal(done.status, 200)
  assert.equal(done.body.ok, true)
  assert.equal(r.app.note('point:which-idps'), null)
  const nothing = await catchUp.handler({ kind: 'person', userId: 'ana' }, { sessionId: r.sessionId })
  assert.equal(nothing.body.ok, true)
  await r.sink.end()
})

test('the words a receipt and the browser carry', () => {
  assert.equal(summaryOf({ added: 1 }), 'Added 1 note.')
  assert.equal(summaryOf({ added: 3, updated: 2, removed: 1 }), 'Added 3 notes, updated 2 and removed 1.')
  assert.equal(summaryOf({}), 'Updated the slate.')
  assert.deepEqual(parseServerMessage(serverMessage('undone', { ok: false, receiptId: null, message: UPDATE_WORDS.undoPaused })).ok, false)
  assert.equal(parseServerMessage(serverMessage('notice', { reason: 'agents-paused', seconds: 0 })).reason, 'agents-paused')
})
