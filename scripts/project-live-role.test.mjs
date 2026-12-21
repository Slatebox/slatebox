// The open project page follows its person's own role (web/app/server/projects/live-role.mjs), and the page asks for the
// project again when it changes, so what they may do is what is offered.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createLiveRolePublisher } from '../web/app/server/projects/live-role.mjs'
import { projectAbilities, projectEmptyState } from '../web/app/imports/ui/components/projects/projectsModel.mjs'

const app = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')
const world = (role) => {
  const w = { role, sent: [], stops: [], stopped: 0, onChange: null, asked: [] }
  w.context = { userId: 'ben', added: (...a) => w.sent.push(['added', ...a]), changed: (...a) => w.sent.push(['changed', ...a]), ready: () => { w.sent.push(['ready']) }, onStop: (fn) => w.stops.push(fn) }
  w.publish = createLiveRolePublisher({
    roleOf: async (...a) => { w.asked.push(a); return w.role },
    driveIdOf: async () => 'drive',
    observe: async (what, onChange) => { w.watching = what; w.onChange = onChange; return { stop: () => { w.stopped += 1 } } },
  })
  return w
}

test('the role now, each change of it, and nothing when it stays the same', async () => {
  const w = world('editor')
  await w.publish(w.context, 'p', { linkKey: 'k' })
  assert.deepEqual(w.sent, [['added', 'projectLiveRoles', 'p', { role: 'editor' }], ['ready']])
  assert.deepEqual(w.watching, { driveId: 'drive', userId: 'ben' })
  assert.deepEqual(w.asked[0], ['ben', 'p', { linkKey: 'k' }])
  await w.onChange()
  w.role = 'viewer'; await w.onChange()
  w.role = null; await w.onChange()
  w.role = 'editor'; await w.onChange()
  assert.deepEqual(w.sent.slice(2).map((one) => one[3].role), ['viewer', null, 'editor'])
  w.stops.forEach((fn) => fn())
  w.role = 'viewer'; await w.onChange()
  assert.deepEqual([w.sent.length, w.stopped], [5, 1])
})

test('no role, no account, or a project that is not named: nothing is said or watched', async () => {
  for (const [role, userId, id] of [[null, 'ben', 'p'], ['editor', null, 'p'], ['editor', 'ben', { $ne: 1 }]]) {
    const w = world(role)
    w.context.userId = userId
    await w.publish(w.context, id)
    assert.deepEqual([w.sent, w.onChange], [[['ready']], null])
  }
})

test('a viewer is offered no Add a slate, and the page asks again when the role changes', () => {
  assert.equal(projectAbilities('viewer').addSlates, false)
  assert.deepEqual(projectEmptyState({ abilities: projectAbilities('viewer') }).actions, [])
  assert.match(app('imports/ui/pages/Project.jsx'), /useProjectLiveRole\(folderId \|\| projectId, linkKey\)/)
  assert.match(app('imports/ui/pages/Project.jsx'), /seenRole\.current !== liveRole\) \{ changed\(\)/)
})
