'use strict'

const { test, afterEach } = require('node:test')
const assert = require('node:assert/strict')
const { App, appTester, api, bundle, reset, assertSampleKeys } = require('./helpers')
const fx = require('./fixtures')

afterEach(reset)

const run = (key, inputData) => appTester(App.searches[key].operation.perform, bundle(inputData))

test('Find Slate searches by name and puts an exact match first', async () => {
  api().get('/api/v1/slates').query({ q: 'retro notes', scope: 'mine', limit: '25' }).reply(200, {
    slates: [
      { shareId: 'a1', name: 'Retro notes (old)', visibility: 'private', owner: 'you', updated: '2026-11-28T00:00:00.000Z', url: 'https://app.slatebox.com/canvas/a1' },
      { shareId: 'a2', name: 'Retro Notes', visibility: 'private', owner: 'you', created: '2026-11-01T00:00:00.000Z', updated: '2026-11-27T00:00:00.000Z', url: 'https://app.slatebox.com/canvas/a2' },
    ],
  })
  const items = await run('find_slate', { name: 'retro notes' })
  assert.deepEqual(items.map((item) => item.id), ['a2', 'a1'])
  assertSampleKeys('find_slate', items[0])
})

test('Find Slate in a project, with nothing found, returns an empty list', async () => {
  api().get('/api/v1/slates').query({ q: 'nothing', scope: 'project', projectId: 'p_launch', limit: '25' }).reply(200, { slates: [] })
  assert.deepEqual(await run('find_slate', { name: 'nothing', scope: 'team', project_id: 'p_launch' }), [])
})

test('Find Project puts the exact name first, then the same name in other case, then names that contain it', async () => {
  api().get('/api/v1/projects').reply(200, {
    projects: [...fx.projects.projects, { projectId: 'p_lower', kind: 'drive', driveId: 'p_lower', name: 'launch', role: 'viewer' }],
  })
  const items = await run('find_project', { name: 'Launch' })
  assert.deepEqual(items.map((item) => item.id), ['p_launch', 'p_lower', 'p_launch2'])
  assert.equal(items[0].kind, 'project')
  assertSampleKeys('find_project', items[0])
})

test('Find Project finds nothing for a name no project has', async () => {
  api().get('/api/v1/projects').reply(200, fx.projects)
  assert.deepEqual(await run('find_project', { name: 'Payroll' }), [])
})

test('Find Slate pairs with Create Slate for find-or-create', () => {
  assert.deepEqual(
    { search: App.searchOrCreates.find_slate.search, create: App.searchOrCreates.find_slate.create },
    { search: 'find_slate', create: 'create_slate' },
  )
})
