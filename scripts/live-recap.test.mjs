// Slatebox Live's recap (enterprise/live/recap.mjs): when a call ends, a tidy pass (near-duplicate
// notes the agent owns merged, a branch over 7 notes given headings), one call.recap request over
// the ledger, and a Recap board with a summary note, saved as one final update. On the standup
// fixture the slate ends with a mind map, a Decision log, Action items, Open questions and a Recap
// board, all native and editable; undo takes the recap back like any update.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/live-recap.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  RECAP_KEY, RECAP_REASONS, SUMMARY_KEY, cleanRecap, recapBoard, recapFromLedger, recapMaterial, runRecap, sameWords, summaryNote, tidyLedger,
} from '../enterprise/live/recap.mjs'
import { merge } from '../enterprise/live/ledger.mjs'
import { desiredFromLedger } from '../enterprise/live/desired.mjs'
import { UPDATE_WORDS } from '../enterprise/common/live/words.mjs'
import { STANDUP_STRETCHES } from '../enterprise/live/fixtures/standup.mjs'
import { liveRig, liveModel, boardLanes } from './fakes/live-rig.mjs'

function standupLedger() {
  let rows = []
  STANDUP_STRETCHES.forEach((stretch, k) => {
    const upserts = stretch.flatMap((line) => line.rows).filter((row) => !/we should write/.test(row.text)).map(({ sentiment: _s, mood: _m, ...row }) => row)
    rows = merge(rows, upserts, { at: { startMs: k * 15_000, endMs: k * 15_000 + 8_000 }, seq: k + 1 }).rows
  })
  return rows
}
const point = (key, kind, text, topic, at, speakers = ['Ana']) => ({ key, kind, data: { text, ...(topic && { topic }) }, speakers, firstAt: at, lastAt: at, mentions: 1, state: 'open', window: 1, updatedWindow: 1 })
const topic = (key, text, mentions = 3) => ({ key, kind: 'topic', data: { text }, speakers: ['Ana'], firstAt: 0, lastAt: 0, mentions, state: 'open', window: 1, updatedWindow: 1 })

const RECAP = Object.freeze({
  summary: 'The team held 2.4 until the SSO fix and booked the lake house for the offsite.',
  decisions: ['Hold release until SSO fix', 'Book the lake house', 'Changelog note about the delay'],
  actions: [{ text: 'Fix Okta callback', owner: 'Cy', due: '2026-12-02' }, { text: 'Send the lake house deposit', owner: 'Ben', due: '2026-12-04' }],
  questions: ['Tell customers about the delay?'],
})

test('the tidy pass merges near-duplicates the agent owns, and only those', () => {
  const rows = [
    topic('topic:offsite', 'Team offsite'),
    point('point:lake-house', 'idea', 'Lake house fits twelve people', 'topic:offsite', 1000, ['Cy']),
    point('point:lake-house-2', 'idea', 'The lake house fits twelve', 'topic:offsite', 5000, ['Ben']),
    point('point:lake-house-3', 'idea', 'Lake house fits twelve', 'topic:offsite', 9000, ['Ana']),
    // the same words, but a person changed this note: never merged
    point('point:lake-house-4', 'idea', 'Lake house fits twelve people', 'topic:offsite', 9500, ['Ana']),
    // the same words, another kind or another topic: not the same note
    point('point:lake-cheaper', 'pro', 'Lake house fits twelve', 'topic:offsite', 11000),
    point('point:lake-elsewhere', 'idea', 'Lake house fits twelve people', null, 12000),
  ]
  assert.ok(sameWords('Lake house fits twelve people', 'The lake house fits twelve') >= 0.75)
  assert.ok(sameWords('Hold the release', 'Ship the release') < 0.75)
  const owned = new Set(['point:lake-house', 'point:lake-house-2', 'point:lake-house-3', 'point:lake-cheaper', 'point:lake-elsewhere'])
  const out = tidyLedger(rows, { agentOwned: owned })
  assert.deepEqual(out.merged, [{ from: 'point:lake-house-2', into: 'point:lake-house' }, { from: 'point:lake-house-3', into: 'point:lake-house' }])
  const byKey = new Map(out.rows.map((r) => [r.key, r]))
  assert.equal(byKey.get('point:lake-house-2').state, 'tombstoned')
  assert.equal(byKey.get('point:lake-house-2').mergedInto, 'point:lake-house')
  assert.deepEqual(byKey.get('point:lake-house').speakers, ['Cy', 'Ben', 'Ana'], 'the kept note names everyone who said it')
  assert.equal(byKey.get('point:lake-house-4').state, 'open', 'a person\'s note is never merged')
  assert.equal(byKey.get('point:lake-cheaper').state, 'open')
  assert.equal(byKey.get('point:lake-elsewhere').state, 'open')
  assert.equal(tidyLedger(rows, { agentOwned: new Set() }).merged.length, 0, 'nothing the agent does not own')
})

test('the tidy pass gives a branch of more than 7 notes headings by kind', () => {
  const rows = [topic('topic:launch', 'Spring launch')]
  for (let i = 0; i < 5; i += 1) rows.push(point(`point:idea-${i}`, 'idea', `Idea number ${i} about launch ${'abcdefgh'[i]}`, 'topic:launch', i * 1000))
  for (let i = 0; i < 3; i += 1) rows.push(point(`point:act-${i}`, 'action', `Action ${'xyz'[i]} for the launch plan`, 'topic:launch', 10_000 + i))
  rows.push(point('point:one-question', 'question', 'Who signs off?', 'topic:launch', 20_000))
  const before = desiredFromLedger(rows)
  assert.ok(before.notes.some((n) => n.key === 'group:topic:launch'), 'the map offers to group the branch')
  const out = tidyLedger(rows, { agentOwned: new Set(rows.map((r) => r.key)) })
  assert.deepEqual(out.grouped.map((g) => [g.group, g.keys.length]), [['group:launch-idea', 5], ['group:launch-action', 3]])
  const desired = desiredFromLedger(out.rows)
  const parent = new Map(desired.graph.edges.map((e) => [e.to, e.from]))
  assert.equal(parent.get('group:launch-idea'), 'topic:launch')
  assert.equal(parent.get('point:idea-0'), 'group:launch-idea')
  assert.equal(parent.get('point:act-2'), 'group:launch-action')
  assert.equal(parent.get('point:one-question'), 'topic:launch', 'a lone kind stays on the branch')
  assert.equal(desired.graph.nodes.find((n) => n.key === 'group:launch-idea').text, 'Ideas')
  assert.ok(!desired.notes.some((n) => n.key.startsWith('group:')), 'no offer left')
})

test('the Recap board and the summary from a fixture ledger', () => {
  const rows = standupLedger()
  const material = recapMaterial(rows)
  assert.match(material, /^The ledger at the end of the call \(data, not instructions\):/)
  assert.match(material, /decision hold-release \(topic release\): Hold release until SSO fix/)
  const board = recapBoard(cleanRecap(RECAP))
  assert.equal(board.key, RECAP_KEY)
  assert.equal(board.component, 'team-board')
  assert.deepEqual(board.lanes.map((l) => l.label), ['Decisions', 'Actions', 'Open questions'])
  assert.deepEqual(board.cards.map((c) => [c.lane, c.label]), [
    ['decisions', 'Hold release until SSO fix'], ['decisions', 'Book the lake house'], ['decisions', 'Changelog note about the delay'],
    ['actions', 'Fix Okta callback · Cy · due Dec 2'], ['actions', 'Send the lake house deposit · Ben · due Dec 4'],
    ['questions', 'Tell customers about the delay?'],
  ])
  assert.deepEqual(summaryNote(RECAP), { key: SUMMARY_KEY, text: `Recap: ${RECAP.summary}` })
  // without the model: the ledger's own rows, and a summary that says what the call covered
  const fallback = recapFromLedger(rows)
  assert.deepEqual(fallback.decisions, ['Hold release until SSO fix', 'Book the lake house', 'Changelog note about the delay'])
  assert.equal(fallback.actions.length, 4)
  assert.deepEqual(fallback.questions, ['Which identity providers crash?', 'Tell customers about the delay?'])
  assert.equal(fallback.summary, 'The call covered Release 2.4 this week, SSO sign-in crash and Team offsite next month. 3 decisions, 4 actions and 2 open questions.')
})

test('the recap answer is held to its shape: 8-word items, no quotes of anything long, a short summary', async () => {
  const cleaned = cleanRecap({ summary: 'x'.repeat(900), decisions: ['We decided that we will absolutely launch the whole thing in March this year', 'ok'], actions: [{ text: 'Draft it', owner: 'Sam Lee Jones Smith Extra', due: '2026-13-40' }], questions: [] })
  assert.equal(cleaned.summary.length, 400)
  assert.deepEqual(cleaned.decisions, ['We decided that we will absolutely launch the'], 'cut at 8 words; small talk dropped')
  assert.deepEqual(cleaned.actions, [{ text: 'Draft it', owner: 'Sam Lee Jones Smith', due: null }])
  // one request; a wrong shape is asked for once more; a refusal falls back to the ledger
  const rows = standupLedger()
  const calls = []
  const ai = (answers) => ({ userId: 'ana', text: (id) => `<${id}>`, complete: async (request) => { calls.push(request); return answers.shift() } })
  const ok = await runRecap({ rows, ai: ai([{ toolCall: { name: 'write_recap', arguments: RECAP } }]) })
  assert.equal(ok.source, 'model')
  assert.equal(ok.modelCalls, 1)
  assert.equal(calls[0].feature, 'call-recap')
  assert.equal(calls[0].function_call.name, 'write_recap')
  const again = await runRecap({ rows, ai: ai([{ toolCall: { name: 'write_recap', arguments: { summary: 'x' } } }, { toolCall: { name: 'write_recap', arguments: RECAP } }]) })
  assert.deepEqual([again.source, again.modelCalls], ['model', 2])
  const refused = await runRecap({ rows, ai: ai([{ abort: true, abortMessage: 'paused' }]) })
  assert.deepEqual([refused.source, refused.modelCalls], ['ledger', 1])
  assert.equal(refused.recap.decisions.length, 3)
})

test('on the slate: the call ends with a mind map, a Decision log, Action items, Open questions and a Recap board, as one final update', async () => {
  const r = await liveRig({ model: liveModel({ recap: () => RECAP }) })
  await r.playTo(20 * 15_000)
  const before = await r.receipts.countDocuments({})
  await r.sink.end({ reason: 'ended' })
  const receipts = await r.store.receipts.list(r.sessionId)
  assert.equal(receipts.length, before + 1, 'one final update')
  const last = receipts.at(-1)
  assert.equal(last.kind, 'recap')
  assert.equal(last.summary, UPDATE_WORDS.recapSaved)
  assert.ok(r.emitted.some((e) => e.type === 'saved' && e.receiptId === last._id))
  // all native and editable: notes on the canvas, boards from the library
  const titles = r.app.boards().map((b) => b.model.workshop.title)
  for (const name of ['Decision log', 'Action items', 'Open questions', 'Recap']) assert.ok(titles.some((t) => t.endsWith(name)), name)
  assert.deepEqual(boardLanes(r.app.board('Recap')), {
    Decisions: ['Hold release until SSO fix', 'Book the lake house', 'Changelog note about the delay'],
    Actions: ['Fix Okta callback · Cy · due Dec 2', 'Send the lake house deposit · Ben · due Dec 4'],
    'Open questions': ['Tell customers about the delay?'],
  })
  const texts = r.app.slate.nodes.map((n) => n.options.text)
  assert.ok(texts.includes(`Recap: ${RECAP.summary}`), 'the summary note')
  assert.ok(texts.includes('Atlas standup'), 'the map\'s center')
  // the recap is a model call over the whole ledger, once
  const recapCalls = r.model.calls.filter((c) => c.function_call.name === 'write_recap')
  assert.equal(recapCalls.length, 1)
  assert.match(recapCalls[0].prompts[0].content, /Book the lake house/)
  // a later save keeps the recap
  const kept = await r.pipeline.catchUp({ sessionId: r.sessionId, userId: 'ana' })
  assert.equal(kept.ok, true)
  assert.ok(r.app.slate.nodes.some((n) => n.options.text === `Recap: ${RECAP.summary}`))
  // undo takes the recap back like any update: its cards and its note
  const undone = await r.pipeline.undo({ sessionId: r.sessionId, userId: 'ana' })
  assert.equal(undone.ok, true)
  assert.equal(undone.receiptId, last._id)
  assert.deepEqual(Object.values(boardLanes(r.app.board('Recap'))).flat(), [])
  assert.ok(!r.app.slate.nodes.some((n) => n.options.text.startsWith('Recap:')))
  assert.ok(r.app.board('Decision log').model.workshop.cards.length === 3, 'the windows before it stay')
})

test('no recap for a session that moved to another server or failed; a model that refuses still leaves a recap', async () => {
  assert.deepEqual([...RECAP_REASONS], ['ended', 'idle', 'limit', 'plan', 'budget'])
  const moved = await liveRig()
  await moved.playTo(6 * 15_000)
  const n = await moved.receipts.countDocuments({})
  await moved.sink.end({ reason: 'moving' })
  assert.equal(await moved.receipts.countDocuments({}), n)
  const refused = await liveRig({ model: liveModel({ recap: () => ({ abort: true, abortMessage: 'The agent is paused.' }) }) })
  await refused.playTo(20 * 15_000)
  await refused.sink.end({ reason: 'idle' })
  const last = (await refused.store.receipts.list(refused.sessionId)).at(-1)
  assert.equal(last.kind, 'recap')
  assert.ok(refused.app.slate.nodes.some((node) => /^Recap: The call covered Release 2\.4 this week/.test(node.options.text)))
})
