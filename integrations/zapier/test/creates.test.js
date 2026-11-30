'use strict'

const { test, afterEach } = require('node:test')
const assert = require('node:assert/strict')
const { App, appTester, api, bundle, reset, assertSampleKeys, appError } = require('./helpers')
const fx = require('./fixtures')

afterEach(reset)

const run = (key, inputData) => appTester(App.creates[key].operation.perform, bundle(inputData))
const KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

// ---- Create Slate ----

test('Create Slate sends an outline by default, with a fresh Idempotency-Key', async () => {
  let sent
  api().post('/api/v1/slates/mermaid', (body) => { sent = body; return true }).matchHeader('idempotency-key', KEY)
    .reply(201, { ok: true, mode: 'save', shareId: 'q8Zt3LmP', url: 'https://app.slatebox.com/canvas/q8Zt3LmP', revision: 1, kind: 'mindmap', notes: 12, lines: 11, message: 'Made a mind map.' })
  const result = await run('create_slate', { name: 'Q3 launch plan', content: 'Launch\n  Pricing (draft)\n  "Docs"', format: 'outline', project_id: 'p_launch' })
  assert.deepEqual(sent, { name: 'Q3 launch plan', projectId: 'p_launch', outline: 'Launch\n  Pricing (draft)\n  "Docs"' })
  assert.equal(result.id, 'q8Zt3LmP')
  assert.equal(result.frames, 0)
  assertSampleKeys('create_slate', result)
})

test('Create Slate sends Mermaid when asked, and no project when none is chosen', async () => {
  let sent
  api().post('/api/v1/slates/mermaid', (body) => { sent = body; return true })
    .reply(201, { ok: true, mode: 'save', shareId: 'flow0001', url: 'https://app.slatebox.com/canvas/flow0001', revision: 1, kind: 'flowchart', notes: 2, frames: 0, lines: 1, message: 'ok' })
  await run('create_slate', { name: 'Flow', content: 'flowchart LR\n  A-->B', format: 'mermaid', project_id: '' })
  assert.deepEqual(sent, { name: 'Flow', mermaid: 'flowchart LR\n  A-->B' })
})

test('Create Slate passes on Slatebox\'s sentence for content that is too large', async () => {
  api().post('/api/v1/slates/mermaid').reply(422, { error: { code: 'mermaid_too_large', message: 'An outline holds up to 1,000 items.' } })
  await assert.rejects(run('create_slate', { name: 'Big', content: 'x', format: 'outline' }), (error) => {
    assert.equal(appError(error).message, 'An outline holds up to 1,000 items.')
    return true
  })
})

// ---- Add Notes to Slate ----

test('Add Notes reads the slate\'s revision, then sends one sticky note per item, each after the one before, connected when asked', async () => {
  let sent
  api().get('/api/v1/slates/q8Zt3LmP').query({ fields: 'text', limit: '1' }).reply(200, fx.boardSlate)
  api().post('/api/v1/slates/q8Zt3LmP/operations', (body) => { sent = body; return true }).matchHeader('idempotency-key', KEY)
    .reply(202, { ok: true, mode: 'save', shareId: 'q8Zt3LmP', revision: 7, message: 'Added 2 notes as suggestions.', operations: [], report: {}, outcome: 'suggested' })
  const result = await run('add_notes', { share_id: 'q8Zt3LmP', notes: ['First idea', '  ', 'Second idea'], connect: true })
  const [a, b] = sent.plan.operations
  assert.equal(sent.expectedRevision, fx.boardSlate.revision)
  assert.equal(sent.plan.message, 'Added from Zapier')
  assert.equal(sent.plan.operations.length, 2)
  assert.deepEqual({ ...a, ids: undefined }, { kind: 'add_nodes', count: 1, ids: undefined, text: 'First idea', preset: 'sticky' })
  assert.match(a.ids[0], /^zap_[0-9a-f]{8}$/)
  assert.deepEqual(b.placement, { relativeTo: a.ids[0], direction: 'right', connect: true })
  assert.equal(result.outcome, 'suggested')
  assert.deepEqual(result.note_ids, [a.ids[0], b.ids[0]])
  assert.equal(result.id, 'q8Zt3LmP:7')
  assertSampleKeys('add_notes', result)
})

test('Add Notes refuses an empty list, more than 20 notes and a note over 10,000 characters', async () => {
  await assert.rejects(run('add_notes', { share_id: 'q8Zt3LmP', notes: [] }), (error) => appError(error).message === 'Add at least one note.')
  await assert.rejects(run('add_notes', { share_id: 'q8Zt3LmP', notes: Array.from({ length: 21 }, (_, i) => `n${i}`) }), (error) => /up to 20 notes/.test(appError(error).message))
  await assert.rejects(run('add_notes', { share_id: 'q8Zt3LmP', notes: ['ok', 'x'.repeat(10001)] }), (error) => /Note 2 is longer than 10,000 characters/.test(appError(error).message))
})

test('Add Notes asks the person to reconnect when the connection lacks a scope', async () => {
  api().get('/api/v1/slates/q8Zt3LmP').query(true).reply(200, fx.boardSlate)
  api().post('/api/v1/slates/q8Zt3LmP/operations').reply(403, { error: { code: 'insufficient_scope', message: 'This token cannot change slates.', details: { requiredScope: 'slates:write' } } })
  await assert.rejects(run('add_notes', { share_id: 'q8Zt3LmP', notes: 'One note' }), (error) => {
    assert.equal(appError(error).message, 'Reconnect Slatebox and allow Zapier to change your slates. This token cannot change slates.')
    return true
  })
})

test('Add Notes halts (rather than fails) when Slatebox needs a person to confirm', async () => {
  api().get('/api/v1/slates/q8Zt3LmP').query(true).reply(200, fx.boardSlate)
  api().post('/api/v1/slates/q8Zt3LmP/operations').reply(409, { error: { code: 'confirmation_required', message: 'Someone on the slate must agree first.' } })
  await assert.rejects(run('add_notes', { share_id: 'q8Zt3LmP', notes: 'One note' }), (error) => {
    assert.equal(error.name, 'HaltedError')
    assert.match(error.message, /^Someone on the slate must agree first\./)
    return true
  })
})

test('a 429 from Slatebox is retried later by Zapier', async () => {
  api().get('/api/v1/slates/q8Zt3LmP').query(true).reply(200, fx.boardSlate)
  api().post('/api/v1/slates/q8Zt3LmP/operations').reply(429, { error: { code: 'rate_limited', message: 'Slow down.' } }, { 'Retry-After': '30' })
  await assert.rejects(run('add_notes', { share_id: 'q8Zt3LmP', notes: 'One note' }), (error) => {
    assert.equal(error.name, 'ThrottledError')
    assert.equal(JSON.parse(error.message).delay, 30)
    return true
  })
})

// ---- Add Card to Board ----

const cardReply = { ok: true, mode: 'save', shareId: 'q8Zt3LmP', revision: 13, message: 'Added a card.', operations: [], report: { addedCards: ['card_10'] }, receiptId: 'rcpt_19', outcome: 'saved' }

test('Add Card reads the board\'s revision, then adds the card to the chosen lane', async () => {
  let sent
  api().get('/api/v1/slates/q8Zt3LmP').query({ fields: 'text', limit: '1' }).reply(200, fx.boardSlate)
  api().post('/api/v1/slates/q8Zt3LmP/operations', (body) => { sent = body; return true }).matchHeader('idempotency-key', KEY).reply(200, cardReply)
  const result = await run('add_board_card', { share_id: 'q8Zt3LmP', board_id: 'b2', lane_id: 'lane_todo', label: 'Globex deal', amount: '5000' })
  assert.deepEqual(sent, {
    plan: {
      message: 'Added from Zapier',
      operations: [{ kind: 'workshop_edits', boardId: 'b2', expectedRevision: 3, edits: [{ kind: 'add_card', lane: { id: 'lane_todo' }, label: 'Globex deal', amount: 5000 }] }],
    },
  })
  assert.equal(result.id, 'card_10')
  assert.equal(result.receipt_id, 'rcpt_19')
  assertSampleKeys('add_board_card', result)
})

test('Add Card cuts long text to 80 characters and uses the only board', async () => {
  let sent
  api().get('/api/v1/slates/q8Zt3LmP').query(true).reply(200, fx.singleBoardSlate)
  api().post('/api/v1/slates/q8Zt3LmP/operations', (body) => { sent = body; return true }).reply(200, cardReply)
  const result = await run('add_board_card', { share_id: 'q8Zt3LmP', lane_id: 'lane_done', label: 'y'.repeat(120) })
  const edit = sent.plan.operations[0].edits[0]
  assert.equal(edit.label.length, 80)
  assert.ok(edit.label.endsWith('…'))
  assert.equal(edit.amount, undefined)
  assert.equal(sent.plan.operations[0].boardId, 'main')
  assert.equal(sent.plan.operations[0].expectedRevision, 12)
  assert.equal(result.label, edit.label)
})

test('Add Card asks for a board when the slate has several, and for a slate with a board', async () => {
  api().get('/api/v1/slates/q8Zt3LmP').query(true).reply(200, fx.boardSlate)
  await assert.rejects(run('add_board_card', { share_id: 'q8Zt3LmP', lane_id: 'lane_todo', label: 'x' }), (error) => appError(error).message === 'This slate has 2 boards. Choose one in Board.')
  api().get('/api/v1/slates/q8Zt3LmP').query(true).reply(200, fx.plainSlate)
  await assert.rejects(run('add_board_card', { share_id: 'q8Zt3LmP', lane_id: 'lane_todo', label: 'x' }), (error) => /has no board/.test(appError(error).message))
  api().get('/api/v1/slates/q8Zt3LmP').query(true).reply(200, fx.singleBoardSlate)
  await assert.rejects(run('add_board_card', { share_id: 'q8Zt3LmP', lane_id: 'lane_gone', label: 'x' }), (error) => /lane is not on this board/.test(appError(error).message))
})

test('Add Card reads the board again and retries once when it changed in between', async () => {
  api().get('/api/v1/slates/q8Zt3LmP').query(true).reply(200, fx.singleBoardSlate)
  api().post('/api/v1/slates/q8Zt3LmP/operations').reply(409, { error: { code: 'slate_changed', message: 'The workshop changed. Read its current revision and choose again.' } })
  api().get('/api/v1/slates/q8Zt3LmP').query(true).reply(200, fx.singleBoardSlate)
  api().post('/api/v1/slates/q8Zt3LmP/operations').reply(200, cardReply)
  assert.equal((await run('add_board_card', { share_id: 'q8Zt3LmP', lane_id: 'lane_done', label: 'x' })).id, 'card_10')
})

test('Add Card passes on a full board\'s refusal', async () => {
  api().get('/api/v1/slates/q8Zt3LmP').query(true).reply(200, fx.singleBoardSlate)
  api().post('/api/v1/slates/q8Zt3LmP/operations').reply(409, { error: { code: 'edit_refused', message: 'This board already holds 24 cards, the most it can.' } })
  await assert.rejects(run('add_board_card', { share_id: 'q8Zt3LmP', lane_id: 'lane_done', label: 'x' }), (error) => appError(error).message === 'This board already holds 24 cards, the most it can.')
})

// ---- Add Comment, Ask the Slatebox Agent, Create Presentation ----

test('Add Comment comments on the note and returns the agent task an @Slatebox comment starts', async () => {
  let sent
  api().post('/api/v1/slates/q8Zt3LmP/comments', (body) => { sent = body; return true }).matchHeader('idempotency-key', KEY)
    .reply(201, { commentId: 'c_8', noteId: 'n_42', author: 'Dana Ortiz', yours: true, text: '@Slatebox summarize this', resolved: false, created: '2026-11-28T16:01:00.000Z', agentTask: 'task_40' })
  const result = await run('add_comment', { share_id: 'q8Zt3LmP', note_id: 'n_42', text: '@Slatebox summarize this' })
  assert.deepEqual(sent, { noteId: 'n_42', text: '@Slatebox summarize this' })
  assert.equal(result.id, 'c_8')
  assert.equal(result.agent_task_id, 'task_40')
  assertSampleKeys('add_comment', result)
})

test('Ask the Slatebox Agent gives the Slatebox agent a task, about a note when chosen', async () => {
  let sent
  const task = { id: 'task_41', shareId: 'q8Zt3LmP', status: 'submitted', text: 'Group these ideas', assignee: 'slatebox', askedBy: 'Dana Ortiz', claimedBy: null, yours: true, log: [], createdAt: '2026-11-28T16:05:00.000Z' }
  api().post('/api/v1/slates/q8Zt3LmP/agent-tasks', (body) => { sent = body; return true }).matchHeader('idempotency-key', KEY).reply(201, { ok: true, task })
  const result = await run('ask_agent', { share_id: 'q8Zt3LmP', text: 'Group these ideas', note_id: 'n_42' })
  assert.deepEqual(sent, { text: 'Group these ideas', assignee: 'slatebox', nodeId: 'n_42' })
  assert.equal(result.id, 'task_41')
  assert.equal(result.status, 'submitted')
  assertSampleKeys('ask_agent', result)

  api().post('/api/v1/slates/q8Zt3LmP/agent-tasks', (body) => { sent = body; return true }).reply(201, { ok: true, task })
  await run('ask_agent', { share_id: 'q8Zt3LmP', text: 'Group these ideas' })
  assert.deepEqual(sent, { text: 'Group these ideas', assignee: 'slatebox' })
})

test('Create Presentation sends the style and focus only when chosen and counts the steps', async () => {
  let sent
  const reply = {
    presentationId: 'pr_6Tz1', version: 1, name: 'Q3 launch plan', published: true, style: 'voyage', automatic: false,
    steps: [{ step: 1, layout: 'title', caption: 'Q3' }, { step: 2, layout: 'overview', caption: 'All of it' }],
    link: 'https://app.slatebox.com/canvas/q8Zt3LmP?present=1',
  }
  api().post('/api/v1/slates/q8Zt3LmP/presentation', (body) => { sent = body; return true }).matchHeader('idempotency-key', KEY).reply(201, reply)
  const result = await run('create_presentation', { share_id: 'q8Zt3LmP', style: 'voyage', brief: 'For the board meeting' })
  assert.deepEqual(sent, { style: 'voyage', brief: 'For the board meeting' })
  assert.equal(result.steps, 2)
  assert.equal(result.id, 'pr_6Tz1')
  assertSampleKeys('create_presentation', result)

  api().post('/api/v1/slates/q8Zt3LmP/presentation', (body) => { sent = body; return true }).reply(201, { ...reply, automatic: true })
  await run('create_presentation', { share_id: 'q8Zt3LmP' })
  assert.deepEqual(sent, {})
})

test('every write sends its own Idempotency-Key', async () => {
  const keys = []
  for (let i = 0; i < 2; i += 1) {
    api().post('/api/v1/slates/q8Zt3LmP/comments').reply(function reply() { keys.push(this.req.headers['idempotency-key']); return [201, { commentId: `c_${i}`, noteId: 'n_42', author: 'A', text: 't', resolved: false }] })
    await run('add_comment', { share_id: 'q8Zt3LmP', note_id: 'n_42', text: 't' })
  }
  assert.equal(keys.length, 2)
  assert.notEqual(keys[0], keys[1])
})
