// No stray projects (owner, 2026-12-07: "i don't want this kind of thing to happen to users"; the sidebar showed
// "Living architecture: code" twice, one an empty project a recipe setup made and never turned on, and an empty
// "My first course"). A project code makes on the person's way somewhere is a starter (server/projects/core.mjs):
// left out of their projects until it holds something or its way is finished, deleted when the way is left, and
// swept after settings.projects.unusedStarterHours (24 by default) while still untouched. The sweep never takes a
// project with a slate, a folder the person made, anyone else given access, a new name or description, course
// steps, or a recipe that is on. The wizard's side is in recipe-install.test.mjs; the course start's in
// educator-start.test.mjs.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/no-stray-projects.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { projectWorld } from './project-test-stores.mjs'
import { STARTER_SWEEP_HOURS, starterSweepHours } from '../web/app/server/projects/core.mjs'
import { createProjectsApi } from '../web/app/server/projects/api.mjs'
import { cancelPath, existingProject } from '../enterprise/client/recipes/install/wizardModel.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const HOUR = 3600000
const NOW = new Date('2026-11-27T12:00:00Z').getTime()

async function starterWorld() {
  const w = projectWorld()
  const ana = w.person('ana')
  const starter = await w.core.create(ana, { name: 'Living architecture: code' }, { starter: { kind: 'recipe install' } })
  const plain = await w.core.create(ana, { name: 'Platform' })
  const age = async (projectId, hours) => w.projects.updateOne({ _id: projectId }, { $set: { 'starter.at': new Date(NOW - hours * HOUR) } })
  return { w, ana, starter, plain, age }
}
const listed = async (w, who) => (await w.core.list(w.person(who))).map((p) => p.name)

test('a starter project is not listed (sidebar, projects.list, exec and MCP alike) until it holds something', async () => {
  const { w, starter } = await starterWorld()
  assert.deepEqual(await listed(w, 'ana'), ['Platform'], 'an untouched starter is hidden')
  // still opens for its person (the wizard and its project page)
  assert.equal((await w.core.get(w.person('ana'), starter.projectId)).name, 'Living architecture: code')
  await w.slate('s1', 'ana', starter.projectId)
  assert.deepEqual((await listed(w, 'ana')).sort(), ['Living architecture: code', 'Platform'], 'a slate in it: listed')
  assert.equal((await w.projects.findOne({ _id: starter.projectId })).starter, undefined, 'and kept for good (settled)')
})

test('settleStarter keeps it (Turn on); a plain project never had the marker', async () => {
  const { w, starter, plain } = await starterWorld()
  assert.equal(await w.core.settleStarter(starter.projectId), true)
  assert.equal(await w.core.settleStarter(plain.projectId), false)
  assert.deepEqual((await listed(w, 'ana')).sort(), ['Living architecture: code', 'Platform'])
})

test('discardStarter (the setup left) deletes only its caller\'s untouched starter', async () => {
  const { w, ana, starter, plain } = await starterWorld()
  assert.deepEqual(await w.core.discardStarter(w.person('ben'), starter.projectId), { deleted: false }, 'someone else\'s: kept')
  assert.deepEqual(await w.core.discardStarter(ana, plain.projectId), { deleted: false }, 'a project the person made: never')
  // a folder a recipe keeps does not count as the person's
  await w.core.create(ana, { name: 'acme/api', parentId: starter.projectId }, { managedBy: { key: 'repo:acme/api' } })
  assert.deepEqual(await w.core.discardStarter(ana, starter.projectId), { deleted: true })
  assert.equal(await w.projects.findOne({ _id: starter.projectId }), null)
  assert.equal(await w.projects.countDocuments({ rootId: starter.projectId }), 0, 'its folders go with it')
  assert.deepEqual(w.hookCalls.deleted, [starter.projectId], 'the recipes hear it (its drafts go)')
  assert.ok(w.recorded.some((e) => e.action === 'project.deleted' && e.details?.reason === 'unused recipe install'))
})

test('the sweep: an untouched starter older than the hours goes; a younger one waits; plain empty projects are never touched', async () => {
  const { w, starter, plain, age } = await starterWorld()
  assert.equal(STARTER_SWEEP_HOURS, 24)
  assert.equal(starterSweepHours({}), 24)
  assert.equal(starterSweepHours({ projects: { unusedStarterHours: 6 } }), 6)
  assert.equal(starterSweepHours({ projects: { unusedStarterHours: 0 } }), 24, 'nonsense falls back to the default')
  assert.equal(starterSweepHours({ projects: { unusedStarterHours: 'x' } }), 24)
  await age(starter.projectId, 23)
  assert.deepEqual(await w.core.sweepStarters({ olderThanMs: 24 * HOUR }), { deleted: 0, kept: 0 })
  await age(starter.projectId, 25)
  assert.deepEqual(await w.core.sweepStarters({ olderThanMs: 24 * HOUR }), { deleted: 1, kept: 0 })
  assert.equal(await w.projects.findOne({ _id: starter.projectId }), null)
  assert.ok(await w.projects.findOne({ _id: plain.projectId }), 'an empty project the person made stays')
  assert.ok(w.recorded.some((e) => e.action === 'project.deleted' && e.actor?.kind === 'system'))
})

test('the sweep never removes a starter with anything in it: kept and listed instead', async () => {
  const touches = {
    'a slate': async (w, p) => { await w.slate('s9', 'ana', p) },
    'a slate in a recipe folder': async (w, p) => {
      const folder = await w.core.create(w.person('ana'), { name: 'acme/api', parentId: p }, { managedBy: { key: 'repo:acme/api' } })
      await w.slate('s8', 'ana', folder.projectId)
    },
    'a folder the person made': async (w, p) => { await w.core.create(w.person('ana'), { name: 'Notes', parentId: p }) },
    'a new name': async (w, p) => { await w.core.update(w.person('ana'), p, { name: 'Our map' }) },
    'a description': async (w, p) => { await w.core.update(w.person('ana'), p, { description: 'For the team' }) },
    'someone given access': async (w, p) => { await w.core.share(w.person('ana'), p, { userId: 'ben', role: 'viewer' }) },
    'course steps': async (w, p) => { await w.projects.updateOne({ _id: p }, { $set: { course: { title: 'C', path: [{ stepId: 'a' }] } } }) },
    'a recipe that is on (holds)': async (w) => { w.core.hooks.holds = [async () => true] },
    'a holds hook that fails': async (w) => { w.core.hooks.holds = [async () => { throw new Error('down') }] },
  }
  for (const [what, touch] of Object.entries(touches)) {
    const { w, starter, age } = await starterWorld()
    await touch(w, starter.projectId)
    await age(starter.projectId, 48)
    assert.deepEqual(await w.core.sweepStarters({ olderThanMs: 24 * HOUR }), { deleted: 0, kept: 1 }, what)
    const row = await w.projects.findOne({ _id: starter.projectId })
    assert.ok(row, `${what}: kept`)
    assert.equal(row.starter, undefined, `${what}: settled, so it is listed`)
    assert.deepEqual(await w.core.discardStarter(w.person('ana'), starter.projectId), { deleted: false }, `${what}: never discarded`)
  }
})

test('a starter goes without ever deleting a slate: one that lands after the check goes back to its person', async () => {
  const { w, starter, age } = await starterWorld()
  await age(starter.projectId, 48)
  // the last look (the holds hooks) runs, then a slate lands before the drive goes
  w.core.hooks.holds = [async () => { await w.slate('late', 'ana', starter.projectId); return false }]
  assert.deepEqual(await w.core.sweepStarters({ olderThanMs: 24 * HOUR }), { deleted: 1, kept: 0 })
  assert.deepEqual(w.deleted, [], 'no slate deleted')
  const late = await w.slates.findOne({ _id: 'late' })
  assert.ok(late, 'the slate is still there')
  assert.equal(late.projectId, null, 'back in its person\'s slates')
})

test('two sweeps (two servers) and a Cancel racing for one starter: it goes once, its recipes hear it once', async () => {
  const { w, ana, starter, age } = await starterWorld()
  await age(starter.projectId, 48)
  const [a, b, c] = await Promise.all([
    w.core.sweepStarters({ olderThanMs: 24 * HOUR }),
    w.core.sweepStarters({ olderThanMs: 24 * HOUR }),
    w.core.discardStarter(ana, starter.projectId),
  ])
  assert.equal(a.deleted + b.deleted + (c.deleted ? 1 : 0), 1)
  assert.deepEqual(w.hookCalls.deleted, [starter.projectId])
  assert.equal(w.recorded.filter((e) => e.action === 'project.deleted').length, 1)
})

test('a starter settled (Turn on) just before the sweep reaches it is never deleted', async () => {
  const { w, starter, age } = await starterWorld()
  await age(starter.projectId, 48)
  w.core.hooks.holds = [async () => { await w.core.settleStarter(starter.projectId); return false }]
  assert.deepEqual(await w.core.sweepStarters({ olderThanMs: 24 * HOUR }), { deleted: 0, kept: 0 })
  assert.ok(await w.projects.findOne({ _id: starter.projectId }))
  assert.deepEqual(w.hookCalls.deleted, [])
})

test('the interface enterprise code holds: starters, the names a person has, and what holds a project', async () => {
  const { w } = await starterWorld()
  const api = createProjectsApi(w.core, { hooks: w.core.hooks })
  const id = await api.createStarter(w.person('ana'), 'Diagrams as code', 'recipe install')
  assert.equal((await w.projects.findOne({ _id: id })).starter.kind, 'recipe install')
  assert.deepEqual((await api.driveNames('ana')).sort(), ['Diagrams as code', 'Living architecture: code', 'Platform'])
  assert.deepEqual(await api.driveNames(null), [])
  api.onHolds(async () => true)
  assert.equal(await api.discardStarter(w.person('ana'), id), false, 'held: kept')
  w.core.hooks.holds = []
  assert.equal(await api.discardStarter(w.person('ana'), id), true)
  assert.equal(await api.settleStarter('nope'), false)
})

test('the wiring: the hourly sweep from settings, the wizard\'s starter projects and what holds them, Cancel and Open it', () => {
  const meteor = read('web/app/server/projects/meteor.js')
  assert.match(meteor, /sweepStarters\(\{ olderThanMs: starterSweepHours\(Meteor\.settings\) \* 3600000 \}\)/)
  const recipes = read('enterprise/server/recipes/meteor.js')
  assert.match(recipes, /createProject: \(principal, name\) => projects\.createStarter\(principal, String\(name\)\.slice\(0, 80\), 'recipe install'\)/)
  assert.doesNotMatch(recipes, /registry\.run\(principal, 'projects\.create'/, 'the wizard never makes a plain project')
  assert.match(recipes, /settleProject: \(projectId\) => projects\.settleStarter\(projectId\)/)
  assert.match(recipes, /discardProject: \(principal, projectId\) => projects\.discardStarter\(principal, projectId\)/)
  assert.match(recipes, /projects\.onHolds\?\.\(async \(_driveId, projectIds\) => \(await store\.instances\.countDocuments\(\{ projectId: \{ \$in: projectIds \}, state: \{ \$ne: 'draft' \} \}\)\) > 0\)/)
  const wizard = read('enterprise/client/recipes/install/InstallWizard.jsx')
  assert.match(wizard, /recipesApi\.install\.abandon\(\{ installId \}\)/, 'Cancel leaves the setup (abandon was never called before)')
  assert.match(wizard, /data-install-cancel/)
  assert.match(wizard, /data-install-existing/)
})

test('the wizard\'s words: Open it for a setup already on, and where Cancel goes', () => {
  const refusal = { error: 'already_installed', reason: 'You already have Living architecture: code for Slatebox/slatebox. Open it, or choose another repository.', details: { details: { action: 'open-project', projectId: '92YSrQ87WPQXzSDTy' } } }
  assert.deepEqual(existingProject(refusal), { projectId: '92YSrQ87WPQXzSDTy', path: '/projects/92YSrQ87WPQXzSDTy?tab=recipes' })
  assert.deepEqual(existingProject({ code: 'already_installed', details: { projectId: 'abc' } }), { projectId: 'abc', path: '/projects/abc?tab=recipes' })
  assert.equal(existingProject({ error: 'already_installed', details: { projectId: '../admin' } }), null)
  assert.equal(existingProject({ error: 'bad_config', details: { projectId: 'abc' } }), null)
  assert.equal(cancelPath({ discarded: true, projectId: null }, { projectId: 'p1', where: { projectId: 'p1' } }), '/')
  assert.equal(cancelPath({ discarded: false, projectId: 'mine' }, { projectId: 'mine', where: { projectId: 'mine' } }), '/projects/mine?tab=recipes')
  assert.equal(cancelPath(null, { projectId: null, where: { projectId: 'chosen' } }), '/projects/chosen?tab=recipes', 'before the preview: back to the project chosen')
  assert.equal(cancelPath(null, { projectId: null, where: { projectId: null } }), '/')
})
