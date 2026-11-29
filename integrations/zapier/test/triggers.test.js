'use strict'

const { test, afterEach } = require('node:test')
const assert = require('node:assert/strict')
const { App, appTester, api, bundle, reset, assertSampleKeys, appError } = require('./helpers')
const fx = require('./fixtures')

afterEach(reset)

const run = (key, inputData, extra) => appTester(App.triggers[key].operation.perform, bundle(inputData, extra))

test('New Slate lists my newest slates first and skips slates with no known creation time', async () => {
  api().get('/api/v1/slates').query({ scope: 'mine', sort: 'created', limit: '100' }).reply(200, fx.slates)
  const items = await run('new_slate', { scope: 'mine' })
  assert.deepEqual(items.map((item) => item.id), ['q8Zt3LmP', 'older001'])
  assert.equal(items[0].project_id, 'p_launch')
  assert.equal(items[1].project_id, null)
  assert.equal(items[0].url, 'https://app.slatebox.com/canvas/q8Zt3LmP')
  assertSampleKeys('new_slate', items[0])
})

test('New Slate in a project asks for that project', async () => {
  api().get('/api/v1/slates').query({ scope: 'project', projectId: 'p_launch', sort: 'created', limit: '100' }).reply(200, { slates: [] })
  assert.deepEqual(await run('new_slate', { scope: 'team', project_id: 'p_launch' }), [])
})

test('New Comment lists the newest comment first, for one note and unresolved only when asked', async () => {
  api().get('/api/v1/slates/q8Zt3LmP/comments').query({ noteId: 'n_42', unresolved: 'true' }).reply(200, fx.comments)
  const items = await run('new_comment', { share_id: 'q8Zt3LmP', note_id: 'n_42', unresolved_only: true })
  assert.deepEqual(items.map((item) => item.id), ['c_7fK2', 'c_1aaa'])
  assert.equal(items[0].slate_url, 'https://app.slatebox.com/canvas/q8Zt3LmP')
  assertSampleKeys('new_comment', items[0])
})

test('New Comment without filters asks for every comment on the slate', async () => {
  api().get('/api/v1/slates/q8Zt3LmP/comments').query({}).reply(200, { comments: [] })
  assert.deepEqual(await run('new_comment', { share_id: 'q8Zt3LmP', unresolved_only: false }), [])
})

test('New Board Card lists every card on every board, newest (last) first, keyed by board and card', async () => {
  api().get('/api/v1/slates/q8Zt3LmP').query({ fields: 'text', limit: '1' }).reply(200, fx.boardSlate)
  const items = await run('new_board_card', { share_id: 'q8Zt3LmP' })
  assert.deepEqual(items.map((item) => item.id), ['b2:deal_1', 'main:card_9', 'main:card_8'])
  assert.equal(items[0].amount, 12000)
  assert.equal(items[1].lane, 'Done')
  assert.equal(items[1].board, 'Launch board')
  assertSampleKeys('new_board_card', items[1])
})

test('New Board Card with a lane fires for cards in that lane, keyed by the lane too', async () => {
  api().get('/api/v1/slates/q8Zt3LmP').query({ fields: 'text', limit: '1' }).reply(200, fx.boardSlate)
  const items = await run('new_board_card', { share_id: 'q8Zt3LmP', board_id: 'main', lane_id: 'lane_done' })
  assert.deepEqual(items.map((item) => item.id), ['main:card_9:lane_done'])
})

test('New Board Card on a slate with no board returns nothing', async () => {
  api().get('/api/v1/slates/q8Zt3LmP').query({ fields: 'text', limit: '1' }).reply(200, fx.plainSlate)
  assert.deepEqual(await run('new_board_card', { share_id: 'q8Zt3LmP' }), [])
})

test('Agent Task Finished lists finished tasks, latest first, and filters by status', async () => {
  api().get('/api/v1/slates/q8Zt3LmP/agent-tasks').query({ all: 'true' }).reply(200, fx.tasks)
  const items = await run('agent_task_finished', { share_id: 'q8Zt3LmP', status: 'any' })
  assert.deepEqual(items.map((item) => item.id), ['task_31:completed', 'task_29:failed', 'task_28:canceled'])
  assert.equal(items[0].result, 'Grouped 14 notes into 4 themes.')
  assert.equal(items[0].task_id, 'task_31')
  assertSampleKeys('agent_task_finished', items[0])

  api().get('/api/v1/slates/q8Zt3LmP/agent-tasks').query({ all: 'true' }).reply(200, fx.tasks)
  const failed = await run('agent_task_finished', { share_id: 'q8Zt3LmP', status: 'failed' })
  assert.deepEqual(failed.map((item) => item.id), ['task_29:failed'])
})

test('a slate Zapier may not read answers with Slatebox\'s own sentence', async () => {
  api().get('/api/v1/slates/nope/agent-tasks').query(true).reply(404, { error: { code: 'not_found', message: 'That slate does not exist or is not shared with you.' } })
  await assert.rejects(run('agent_task_finished', { share_id: 'nope' }), (error) => {
    assert.deepEqual(appError(error), { message: 'That slate does not exist or is not shared with you.', code: 'not_found', status: 404 })
    return true
  })
})

// ---- Recipe Run Finished (instant) ----

const hook = App.triggers.recipe_run_finished.operation

test('Recipe Run Finished subscribes an outbound hook to the recipe and keeps only its id', async () => {
  let sent
  api()
    .post('/api/v1/recipes/hooks', (body) => { sent = body; return true })
    .matchHeader('idempotency-key', /^[0-9a-f-]{36}$/)
    .reply(201, { hook: { hookId: 'hk_1', direction: 'outbound', state: 'active' }, secret: 'whsec_shown_once', url: null })
  const data = await appTester(hook.performSubscribe, bundle({ project_id: 'p_launch', instance_id: 'ri_8Kd1' }, { targetUrl: 'https://hooks.zapier.com/hooks/standard/1/abc/' }))
  assert.deepEqual(data, { id: 'hk_1', secret: 'whsec_shown_once' })
  assert.deepEqual(sent, { direction: 'outbound', url: 'https://hooks.zapier.com/hooks/standard/1/abc/', events: ['run.finished', 'run.failed'], instanceId: 'ri_8Kd1' })
})

test('Recipe Run Finished unsubscribes by deleting the hook', async () => {
  api().delete('/api/v1/recipes/hooks/hk_1').reply(200, { removed: true })
  assert.deepEqual(await appTester(hook.performUnsubscribe, bundle({}, { subscribeData: { id: 'hk_1' } })), { removed: true })
})

test('Recipe Run Finished drops an event Slatebox did not sign, and keeps one it did', async () => {
  const crypto = require('node:crypto')
  const secret = 'whsec_shown_once'
  const content = JSON.stringify(fx.runFinishedEvent)
  const t = '1795885212'
  const sig = (key, body = content) => crypto.createHmac('sha256', key).update(`${t}.${body}`).digest('hex')
  const run = (headers, body = content) => appTester(hook.perform, bundle({ state: 'any' }, {
    cleanedRequest: JSON.parse(body), subscribeData: { id: 'hk_1', secret }, rawRequest: { method: 'POST', headers, content: body },
  }))
  // Zapier gives a hook's headers with an "Http-" prefix; either spelling is read.
  assert.equal((await run({ 'Http-Slatebox-Signature': `t=${t},v1=${sig(secret)}` })).length, 1)
  assert.equal((await run({ 'slatebox-signature': `t=${t},v1=${sig('whsec_old')},v1=${sig(secret)}` })).length, 1, 'a rotated secret signs beside the old one')
  assert.deepEqual(await run({}), [], 'no signature')
  assert.deepEqual(await run({ 'Http-Slatebox-Signature': `t=${t},v1=${sig('whsec_someone_else')}` }), [], 'a wrong secret')
  const forged = JSON.stringify({ ...fx.runFinishedEvent, data: { ...fx.runFinishedEvent.data, state: 'failed' } })
  assert.deepEqual(await run({ 'Http-Slatebox-Signature': `t=${t},v1=${sig(secret)}` }, forged), [], 'a changed body')
  assert.deepEqual(await run({ 'Http-Slatebox-Signature': `t=${t},v1=zz` }), [], 'not hex')
})

test('Recipe Run Finished unsubscribes cleanly when the hook is already gone', async () => {
  api().delete('/api/v1/recipes/hooks/hk_gone').reply(404, { error: { code: 'not_found', message: 'That webhook is not there any more.' } })
  assert.deepEqual(await appTester(hook.performUnsubscribe, bundle({}, { subscribeData: { id: 'hk_gone' } })), { removed: true })
  api().delete('/api/v1/recipes/hooks/hk_1').reply(403, { error: { code: 'insufficient_scope', message: 'No.', details: { requiredScope: 'recipes:write' } } })
  await assert.rejects(() => appTester(hook.performUnsubscribe, bundle({}, { subscribeData: { id: 'hk_1' } })))
})

test('Recipe Run Finished turns a finished run event into one record', async () => {
  const items = await appTester(hook.perform, bundle({ state: 'any' }, { cleanedRequest: fx.runFinishedEvent }))
  assert.equal(items.length, 1)
  assert.deepEqual(items[0], {
    id: 'evt_5Hq2', event: 'run.finished', at: '2026-11-28T17:00:12.000Z', recipe_id: 'ri_8Kd1', recipe_kind: 'github-architect',
    recipe_name: 'Architecture map', run_id: 'run_42', state: 'done', duration_ms: 8123, slates_changed: 'q8Zt3LmP', error_code: null, project_id: 'p_launch',
  })
  assertSampleKeys('recipe_run_finished', items[0])
})

test('Recipe Run Finished filters by result and ignores other events', async () => {
  assert.deepEqual(await appTester(hook.perform, bundle({ state: 'done' }, { cleanedRequest: fx.runFailedEvent })), [])
  const failed = await appTester(hook.perform, bundle({ state: 'failed' }, { cleanedRequest: fx.runFailedEvent }))
  assert.equal(failed[0].state, 'failed')
  assert.equal(failed[0].error_code, 'github_unavailable')
  assert.deepEqual(await appTester(hook.perform, bundle({}, { cleanedRequest: { ...fx.runFinishedEvent, type: 'slate.updated' } })), [])
})

test('Recipe Run Finished samples from the recipe\'s finished runs', async () => {
  api().get('/api/v1/recipes/ri_8Kd1/runs').query({ limit: '10' }).reply(200, fx.runs)
  const items = await appTester(hook.performList, bundle({ project_id: 'p_launch', instance_id: 'ri_8Kd1', state: 'any' }))
  assert.deepEqual(items.map((item) => [item.id, item.state, item.event]), [['run_run_42', 'done', 'run.finished'], ['run_run_41', 'failed', 'run.failed']])
  assert.equal(items[0].slates_changed, 'q8Zt3LmP')
  assert.equal(items[1].error_code, 'github_unavailable')
  assertSampleKeys('recipe_run_finished', items[0])
})
