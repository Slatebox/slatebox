'use strict'

const { test, afterEach } = require('node:test')
const assert = require('node:assert/strict')
const { App, appTester, api, bundle, reset, assertSampleKeys } = require('./helpers')
const fx = require('./fixtures')

afterEach(reset)

const run = (key, inputData, extra) => appTester(App.triggers[key].operation.perform, bundle(inputData, extra))

test('every dropdown trigger is hidden', () => {
  for (const key of ['slate_list', 'project_list', 'board_list', 'lane_list', 'note_list', 'recipe_list']) {
    assert.equal(App.triggers[key].display.hidden, true, key)
  }
})

test('the slate dropdown joins my slates and my team\'s, once each', async () => {
  api().get('/api/v1/slates').query({ scope: 'mine', limit: '100' }).reply(200, fx.slates)
  api().get('/api/v1/slates').query({ scope: 'team', limit: '100' }).reply(200, fx.teamSlates)
  const items = await run('slate_list', {})
  assert.deepEqual(items.map((item) => item.id), ['older001', 'q8Zt3LmP', 'legacy01', 'team0001'])
  assertSampleKeys('slate_list', items[1])
})

test('the slate dropdown still works for someone with no team', async () => {
  api().get('/api/v1/slates').query({ scope: 'mine', limit: '100' }).reply(200, fx.teamSlates)
  api().get('/api/v1/slates').query({ scope: 'team', limit: '100' }).reply(403, { error: { code: 'forbidden', message: 'You are not on a team.' } })
  assert.equal((await run('slate_list', {})).length, 2)
})

test('the project dropdown names folders under their project', async () => {
  api().get('/api/v1/projects').reply(200, fx.projects)
  const items = await run('project_list', {})
  assert.deepEqual(items, [
    { id: 'p_launch', path: 'Launch' },
    { id: 'f_design', path: 'Launch › Design' },
    { id: 'p_launch2', path: 'Launch party' },
  ])
  assertSampleKeys('project_list', items[0])
})

test('the board and lane dropdowns read the slate\'s boards', async () => {
  api().get('/api/v1/slates/q8Zt3LmP').query({ fields: 'text', limit: '1' }).reply(200, fx.boardSlate)
  const boards = await run('board_list', { share_id: 'q8Zt3LmP' })
  assert.deepEqual(boards, [{ id: 'main', title: 'Launch board' }, { id: 'b2', title: 'Deals' }])
  assertSampleKeys('board_list', boards[0])

  api().get('/api/v1/slates/q8Zt3LmP').query({ fields: 'text', limit: '1' }).reply(200, fx.boardSlate)
  const lanes = await run('lane_list', { share_id: 'q8Zt3LmP', board_id: 'b2' })
  assert.deepEqual(lanes, [{ id: 'lane_todo', label: 'To do' }, { id: 'lane_done', label: 'Done' }])
  assertSampleKeys('lane_list', lanes[0])
})

test('the board and lane dropdowns are empty until a slate is chosen', async () => {
  assert.deepEqual(await run('board_list', {}), [])
  assert.deepEqual(await run('lane_list', {}), [])
  assert.deepEqual(await run('note_list', {}), [])
  assert.deepEqual(await run('recipe_list', {}), [])
})

test('the note dropdown pages through the slate\'s notes with Slatebox\'s cursor', async () => {
  const longText = 'A very long note that goes on and on about the pricing page and the launch plan for Q3'
  api().get('/api/v1/slates/q8Zt3LmP').query({ fields: 'text', limit: '100' })
    .reply(200, { ...fx.plainSlate, nodes: [{ id: 'n_42', text: 'Pricing page copy' }, { id: 'n_43', text: longText }, { id: 'n_44', text: '' }], nextCursor: 'cur_2' })
  const first = await appTester(App.triggers.note_list.operation.perform, bundle({ share_id: 'q8Zt3LmP' }, { meta: { page: 0 } }))
  assert.deepEqual(first.map((item) => item.id), ['n_42', 'n_43', 'n_44'])
  assert.equal(first[1].label.length, 60)
  assert.ok(first[1].label.endsWith('…'))
  assert.equal(first[2].label, '(note n_44)')
  assertSampleKeys('note_list', first[0])
  assert.equal(App.triggers.note_list.operation.canPaginate, true)

  // Page 1: the first page's cursor gives the next notes; past the last page there are none.
  api().get('/api/v1/slates/q8Zt3LmP').query({ fields: 'text', limit: '100' }).reply(200, { ...fx.plainSlate, nodes: [{ id: 'n_42', text: 'a' }], nextCursor: 'cur_2' })
  api().get('/api/v1/slates/q8Zt3LmP').query({ fields: 'text', limit: '100', cursor: 'cur_2' }).reply(200, { ...fx.plainSlate, nodes: [{ id: 'n_99', text: 'Last note' }], nextCursor: null })
  const second = await appTester(App.triggers.note_list.operation.perform, bundle({ share_id: 'q8Zt3LmP' }, { meta: { page: 1 } }))
  assert.deepEqual(second, [{ id: 'n_99', label: 'Last note' }])

  api().get('/api/v1/slates/q8Zt3LmP').query({ fields: 'text', limit: '100' }).reply(200, { ...fx.plainSlate, nodes: [{ id: 'n_42', text: 'a' }], nextCursor: null })
  assert.deepEqual(await appTester(App.triggers.note_list.operation.perform, bundle({ share_id: 'q8Zt3LmP' }, { meta: { page: 1 } })), [])
})

test('the recipe dropdown lists the recipes in the chosen project', async () => {
  api().get('/api/v1/projects/p_launch/recipes').reply(200, fx.recipes)
  const items = await run('recipe_list', { project_id: 'p_launch' })
  assert.deepEqual(items, [{ id: 'ri_8Kd1', name: 'Architecture map' }])
  assertSampleKeys('recipe_list', items[0])
})
