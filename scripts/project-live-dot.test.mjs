// The live dot beside a project (owner 2026-12-07: "something pulsing next to any projects that are
// recurring and automatically updated ... in the left hand menu for all projects"). The rows and the
// words are pure (enterprise/common/recipes/live-projects.mjs, projectsModel.mjs); the wiring (one
// publication, one slot, reduced motion) is checked in the source.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { createLiveGate, LIVE_DRIVES_MAX, liveByDrive, liveDriveIds, liveRow, runsByItself } from '../enterprise/common/recipes/live-projects.mjs'
import { liveAgo, liveDotLabel, liveState } from '../web/app/imports/ui/components/projects/projectsModel.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const NOW = Date.parse('2026-12-07T12:00:00Z')

test('a recipe runs by itself on a schedule, a vendor event, a slate save, a webhook or another recipe; never only when asked', () => {
  assert.equal(runsByItself([{ kind: 'schedule', cron: '0 3 * * *' }]), true)
  assert.equal(runsByItself([{ kind: 'manual' }, { kind: 'vendor', event: 'github.push' }]), true)
  assert.equal(runsByItself([{ kind: 'slate_saved' }]), true)
  assert.equal(runsByItself([{ kind: 'inbound' }]), true)
  assert.equal(runsByItself([{ kind: 'manual' }]), false)
  assert.equal(runsByItself([]), false)
  assert.equal(runsByItself(null), false)
})

test('the published row says only what observeChanges gave, with folders counted as their drive', () => {
  const driveOf = new Map([['d1', 'd1'], ['f1', 'd1']])
  assert.deepEqual(liveRow({ projectId: 'f1', triggers: [{ kind: 'schedule' }], lastRun: { at: new Date(NOW) }, lock: { runId: 'r1' } }, driveOf),
    { driveId: 'd1', auto: true, lastRunAt: '2026-12-07T12:00:00.000Z', running: true })
  assert.deepEqual(liveRow({ lock: null }, driveOf), { running: false })
  assert.deepEqual(liveRow({ lock: undefined }, driveOf), { running: false }, 'a lock unset after a run')
  assert.deepEqual(liveRow({ lastRun: null }, driveOf), { lastRunAt: null })
  assert.deepEqual(liveRow({ projectId: 'elsewhere' }, driveOf), { driveId: null })
  assert.deepEqual(liveRow(null, driveOf), {})
})

test('one answer per drive: live when a recipe runs by itself, running when any is, the latest last run', () => {
  const live = liveByDrive([
    { driveId: 'd1', auto: true, lastRunAt: '2026-12-07T10:00:00.000Z', running: false },
    { driveId: 'd1', auto: true, lastRunAt: '2026-12-07T11:00:00.000Z', running: false },
    { driveId: 'd1', auto: false, lastRunAt: '2026-12-07T11:59:00.000Z', running: true },
    { driveId: 'd2', auto: true, lastRunAt: null, running: true },
    { driveId: 'd3', auto: false, lastRunAt: '2026-12-07T11:00:00.000Z', running: false },
    { driveId: null, auto: true },
  ])
  assert.deepEqual(live.get('d1'), { running: false, lastRunAt: '2026-12-07T11:00:00.000Z' }, 'a manual-only recipe running does not count')
  assert.deepEqual(live.get('d2'), { running: true, lastRunAt: null })
  assert.equal(live.has('d3'), false)
  assert.equal(live.size, 2)
  assert.equal(liveByDrive(undefined).size, 0)
})

test('the drives asked about are one stable, capped list', () => {
  assert.deepEqual(liveDriveIds(['b', 'a', 'b', '', null, 7]), ['a', 'b'])
  assert.equal(liveDriveIds(Array.from({ length: 500 }, (_, k) => `d${k}`)).length, LIVE_DRIVES_MAX)
  assert.deepEqual(liveDriveIds('d1'), [])
})

function gateWith() {
  const log = []
  const rows = new Map()
  const out = {
    added: (id, row) => { log.push(['added', id]); rows.set(id, { ...row }) },
    changed: (id, row) => { log.push(['changed', id]); rows.set(id, { ...rows.get(id), ...row }) },
    removed: (id) => { log.push(['removed', id]); rows.delete(id) },
  }
  const gate = createLiveGate(out, new Map([['d1', 'd1'], ['f1', 'd1'], ['d2', 'd2']]))
  return { gate, log, rows }
}
const SCHEDULED = [{ kind: 'schedule', cron: '0 * * * *' }]

test('a recipe whose owner paused their recipes sends no row, and comes back when they resume', () => {
  const { gate, rows } = gateWith()
  gate.owner('u1', true)
  gate.added('i1', { projectId: 'f1', ownerId: 'u1', triggers: SCHEDULED })
  gate.added('i2', { projectId: 'd2', ownerId: 'u2', triggers: SCHEDULED })
  assert.deepEqual([...rows.keys()], ['i2'], 'Pause my recipes leaves the instance active, the dot goes anyway')
  gate.owner('u1', false)
  assert.deepEqual(rows.get('i1'), { driveId: 'd1', auto: true, lastRunAt: null, running: false })
  assert.equal('ownerId' in rows.get('i1'), false, 'who owns it is never published')
  gate.owner('u1', true)
  assert.equal(rows.has('i1'), false, 'pausing later takes it away live')
})

test('a team that turned recipes off, or a project whose recipes are paused, sends no rows', () => {
  const { gate, rows } = gateWith()
  gate.added('i1', { projectId: 'd1', ownerId: 'u1', orgId: 'o1', triggers: SCHEDULED })
  gate.added('i2', { projectId: 'd2', ownerId: 'u1', triggers: SCHEDULED })
  assert.equal(rows.size, 2)
  gate.org('o1', true)
  assert.deepEqual([...rows.keys()], ['i2'])
  gate.org('o1', false)
  gate.drive('d2', true)
  assert.deepEqual([...rows.keys()], ['i1'], 'the per-project pause stops the pulse without a reload')
  gate.drive('d2', false)
  assert.equal(rows.size, 2)
})

test('changes pass through while shown, are held while paused, and the latest is sent on resume', () => {
  const { gate, rows, log } = gateWith()
  gate.added('i1', { projectId: 'd1', ownerId: 'u1', triggers: SCHEDULED })
  gate.changed('i1', { lock: { runId: 'r1' } })
  assert.equal(rows.get('i1').running, true)
  gate.drive('d1', true)
  log.length = 0
  gate.changed('i1', { lock: undefined, lastRun: { at: new Date(NOW) } })
  assert.deepEqual(log, [], 'nothing sent for a paused project')
  gate.drive('d1', false)
  assert.deepEqual(rows.get('i1'), { driveId: 'd1', auto: true, lastRunAt: '2026-12-07T12:00:00.000Z', running: false })
  gate.removed('i1')
  assert.equal(rows.size, 0)
  log.length = 0
  gate.removed('i1')
  gate.changed('nope', { lock: null })
  assert.deepEqual(log, [], 'unknown ids are ignored')
})

test('the dot pulses only for a live project whose recipes are not paused, and says so in words', () => {
  assert.equal(liveState({ _id: 'd1' }, undefined), null)
  assert.equal(liveState({ _id: 'd1' }, { running: false, lastRunAt: null }), 'live')
  assert.equal(liveState({ _id: 'd1' }, { running: true, lastRunAt: null }), 'running')
  assert.equal(liveState({ _id: 'd1', recipesPaused: true }, { running: true, lastRunAt: null }), null)
  assert.equal(liveDotLabel({ running: false, lastRunAt: new Date(NOW - 5 * 60e3).toISOString() }, NOW), 'Updates automatically · last run 5 min ago')
  assert.equal(liveDotLabel({ running: false, lastRunAt: null }, NOW), 'Updates automatically')
  assert.equal(liveDotLabel({ running: true, lastRunAt: null }, NOW), 'Updates automatically · updating now')
  assert.equal(liveDotLabel(null, NOW), '')
  assert.equal(liveAgo(NOW - 3 * 3600e3, NOW), '3 h ago')
  assert.equal(liveAgo(NOW - 30 * 3600e3, NOW), 'yesterday')
  assert.equal(liveAgo('nonsense', NOW), '')
})

test('one publication with read rights, one slot, and the sidebar and /projects both use it', () => {
  const server = read('enterprise/server/recipes/meteor.js')
  const pub = server.slice(server.indexOf("Meteor.publish('recipes.liveProjects'"), server.indexOf("Meteor.publish('recipes.runsFor'"))
  assert.match(pub, /projects\.roleFor\(this\.userId, driveId\)/, 'only drives the person can read')
  assert.match(pub, /!isUnlocked\(\) \|\| !\(await on\(\)\)/, 'nothing where recipes are off')
  assert.match(pub, /state: 'active'/)
  assert.match(pub, /createLiveGate\(/, 'rows go through the gate')
  assert.match(pub, /Meteor\.users\.find\(\{ _id: \{ \$in: \[\.\.\.ownerIds\] \} \}, \{ fields: \{ 'profile\.recipesPaused': 1 \} \}\)/, 'Pause my recipes is watched')
  assert.match(pub, /Organizations\.find\(\{ _id: \{ \$in: \[\.\.\.orgIds\] \} \}, \{ fields: \{ recipesOff: 1 \} \}\)/, 'the team switch is watched')
  assert.match(pub, /Projects\.find\(\{ _id: \{ \$in: \[\.\.\.new Set\(driveOf\.values\(\)\)\] \} \}, \{ fields: \{ recipesPaused: 1 \} \}\)/, 'the project switch is watched')
  assert.match(pub, /this\.added\('recipeLive'/, 'its own client collection, never mixed into recipeInstances')
  assert.doesNotMatch(pub, /setInterval|setTimeout/, 'reactive, never polled')
  assert.match(read('enterprise/client/index.jsx'), /api\.fill\('projects\.live', ProjectsLive\)/)
  const client = read('enterprise/client/recipes/ProjectsLive.jsx')
  assert.match(client, /Meteor\.subscribe\('recipes\.liveProjects', ids\)/)
  assert.doesNotMatch(client, /setInterval|setTimeout/)
  const core = read('web/app/imports/ui/components/projects/ProjectsLive.jsx')
  assert.match(core, /enterpriseSlots\.get\('projects\.live'\)/)
  assert.match(core, /!d\.recipesPaused/)
  const nav = read('web/app/imports/ui/components/projects/ProjectsNav.jsx')
  assert.match(nav, /<ProjectsLive drives=\{listed\}>/)
  assert.match(nav, /<ProjectDot /)
  assert.match(nav, /<LiveWords /)
  assert.match(read('enterprise/client/recipes/ProjectRecipes.jsx'), /pauseProject\(\{ projectId, paused: next \}\); setPaused\(next\); projectsChanged\(\)/, 'the project list is asked again after a pause')
  const page = read('web/app/imports/ui/pages/Projects.jsx')
  assert.match(page, /<ProjectsLive drives=/)
  assert.match(page, /<ProjectDot size=\{10\}/)
})

test('the pulse stops with reduced motion, and the copy says agent-free plain words in US spelling', () => {
  const dot = read('web/app/imports/ui/components/projects/ProjectDot.jsx')
  assert.match(dot, /prefers-reduced-motion: reduce\)': \{ '&::after': \{ animation: 'none'/)
  assert.match(dot, /title=\{liveDotLabel\(live\)\}/)
  for (const f of ['web/app/imports/ui/components/projects/ProjectDot.jsx', 'web/app/imports/ui/components/projects/ProjectsLive.jsx', 'enterprise/common/recipes/live-projects.mjs']) {
    assert.doesNotMatch(read(f), /\bAI\b|colour|behaviour/, f)
  }
})
