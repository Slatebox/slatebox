// The publications that sit inside a larger start-up (web/app/server/agents/meteor.js, server/projects/meteor.js and the
// enterprise module's recipes, connectors and Live) end what is open once its person may no longer have it. Each is read out
// of its file and run as it is, on the real sharing rules and the in-memory database (scripts/meteor-stubs.mjs).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
const { presentationRights, resolvePresentationSlate } = await import('../web/app/server/methods/creative-slates.js')
const recheck = await import('../web/app/server/link-protection/live-recheck-meteor.js')
const { publishShownComments } = await import('../web/app/server/common/outside-names.mjs')
const names = await import('../web/app/server/common/outside-names-meteor.js')
const { LATER_MS } = await import('../web/app/server/link-protection/live-recheck.mjs')
const { projectAccess } = await import('../web/app/server/projects/access-meteor.js')
const { Projects, Organizations } = await import('../web/app/imports/api/common/models.js')
const { createLiveGate, liveDriveIds } = await import('../enterprise/common/recipes/live-projects.mjs')
const { followShown } = await import('../enterprise/server/recipes/runs-live.mjs')
const { listeningRow } = await import('../enterprise/live/listening.mjs')
const ts = createRequire(new URL('../web/app/package.json', import.meta.url))('typescript')
const { db, Meteor, Mongo } = meteor

/** The function a file publishes under this name (as it is written there), with what it takes from around it. */
function publish(file, name, around) {
  const source = ts.createSourceFile(file, readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true)
  let found = null
  const look = (node) => {
    if (ts.isCallExpression(node) && node.expression.getText() === 'Meteor.publish' && node.arguments[0].getText() === name) found = node.arguments[1].getText()
    ts.forEachChild(node, look)
  }
  look(source)
  assert.ok(found, `${file} publishes ${name}`)
  meteor.publications.set(name, new Function(...Object.keys(around), `return (${found})`)(...Object.values(around))) // eslint-disable-line no-new-func
}
const collection = (name) => new Mongo.Collection(name)
const collections = { recipeInstances: collection('recipeInstances'), recipeRuns: collection('recipeRuns'), recipeNotes: collection('recipeNotes') }
const projects = {
  roleFor: async (userId, projectId) => projectAccess.roleFor({ _id: userId }, projectId),
  get: async (projectId) => db.projects.findOne({ _id: projectId }),
  folders: async (driveId) => db.projects.find({ rootId: driveId, parentId: { $ne: null } }).toArray(),
}
const common = { Meteor, Projects, Organizations, ...recheck, ...names, publishShownComments, presentationRights, resolvePresentationSlate, projects, collections, isUnlocked: () => true }
// (a class's own rules: scripts/student-outside-apps.test.mjs)
// (which runs somebody is told of: scripts/recipe-github-mermaid-runtime.test.mjs)
let told = () => true
let refusedRun = null
const service = { boardCall: async (userId, _id, runId) => (told(userId, _id, runId) && runId === refusedRun ? 'new' : null), tellsRun: async (...asked) => told(...asked), shownRuns: async (userId, instanceId, rows) => rows.map(({ note, ...run }) => (told(userId, instanceId, run._id) ? { ...run, note } : run)) }
const recipes = { ...common, followShown, service, classSlates: { inClassProject: async () => false }, on: async () => true, firstName: async () => 'Ana', store: { instances: db.recipeInstances }, createLiveGate, liveDriveIds, switches: { ownerPaused: async () => false, orgRecipesOff: async () => false } }
for (const name of ["'recipes.forProject'", "'recipes.liveProjects'", "'recipes.runsFor'", "'recipes.notesOn'"]) publish('enterprise/server/recipes/meteor.js', name, recipes)
publish('enterprise/server/meteor.js', "'connectors.forSlate'", {
  ...common, McpConnections: collection('mcpConnections'), cardFor: () => null, retiredFor: () => null, outsideApps: { refusal: async () => null },
  forUser: async (shareId, userId) => { const opened = await resolvePresentationSlate(shareId, userId); return opened?.slateBase ? { slate: opened.slateBase, canRead: Boolean(opened.accessLevel) } : null },
})
publish('enterprise/server/live/meteor.js', "'live.listening'", {
  ...common, SHARE_ID: /^[A-Za-z0-9_-]{1,128}$/, sessions: collection('liveSessions'), person: async () => ({ user: null }), listeningRow, LISTENING_WITHIN_MS: 180000, LISTENING_SWEEP_MS: 30000, LISTENING_COLLECTION: 'liveListening',
})
publish('web/app/server/agents/meteor.js', "'agentTasks.forSlate'", {
  ...common, AgentTasks: collection('agentTasks'), RECENT_MS: 86400000, OPEN_STATES: ['submitted'], publicTask: ({ _id, ...doc }) => ({ id: _id, ...doc }),
})
publish('web/app/server/projects/meteor.js', 'CONSTANTS.publications.projects', { ...common, projectAccess })

const DRIVE = { _id: 'drive', rootId: 'drive', parentId: null, ownerId: 'lead', orgId: 'team1', name: 'Plans', sharingRevision: 0 }
beforeEach(async () => {
  told = () => true
  meteor.resetDb()
  await db.users.insertMany([{ _id: 'owner', orgId: 'team1' }, { _id: 'lead', orgId: 'team1' }, { _id: 'ana', orgId: 'team2' }, { _id: 'mate', orgId: 'team9' }])
  await db.projects.insertMany([DRIVE, { ...DRIVE, _id: 'folder', parentId: 'drive' }, { ...DRIVE, _id: 'other', rootId: 'other' }])
  await db.projectAccess.insertMany([
    { _id: 'grant', projectId: 'drive', kind: 'user', userId: 'ana', role: 'editor', orgId: null },
    { _id: 'too', projectId: 'other', kind: 'user', userId: 'ana', role: 'viewer', orgId: null },
    { _id: 'team', projectId: 'drive', kind: 'team', orgId: 'team9', userId: null, role: 'editor' },
  ])
  await db.slates.insertOne({ _id: 'S', shareId: 'share', userId: 'owner', orgId: 'team1', projectId: 'folder', sharingRevision: 0, nodes: [], options: { name: 'Plan', isPrivate: true } })
  await db.recipeInstances.insertMany([{ _id: 'r1', projectId: 'folder', state: 'active', ownerId: 'lead', orgId: 'team1', triggers: [] }, { _id: 'r2', projectId: 'other', state: 'active', ownerId: 'lead', orgId: 'team1', triggers: [] }])
  await db.recipeRuns.insertOne({ _id: 'run', instanceId: 'r1', mode: 'run', created: 1 })
  await db.recipeNotes.insertOne({ _id: 'note', slateId: 'S', owner: 'recipe', gone: false, pending: false })
  await db.mcpConnections.insertOne({ _id: 'agent', slateId: 'S', ownerId: 'owner', name: 'Helper', status: 'on' })
  await db.liveSessions.insertOne({ _id: 'call', slateId: 'S', userId: 'owner', state: 'open', source: 'zoom', startedAt: new Date(), lastTickAt: new Date() })
  await db.agentTasks.insertOne({ _id: 'task', slateId: 'S', status: 'submitted', updatedAt: new Date() })
})

// what each sends somebody in the project, and whether it is for people who may edit only
const OPEN = {
  'recipes.forProject': [['folder'], ['r1']],
  'recipes.liveProjects': [[['drive', 'other']], ['r1', 'r2']],
  'recipes.runsFor': [['r1'], ['run']],
  'recipes.notesOn': [['share'], ['note']],
  'connectors.forSlate': [['share'], ['agent']],
  'live.listening': [['share'], ['call']],
  'agentTasks.forSlate': [['share'], ['task'], { editors: true }],
  'CONSTANTS.publications.projects': [[], ['drive', 'folder', 'other']],
}
const taken = {
  ana: () => db.projectAccess.deleteOne({ _id: 'grant' }),
  mate: () => db.projectAccess.deleteOne({ _id: 'team' }),
}
for (const [name, [args, sent, { editors = false } = {}]] of Object.entries(OPEN)) {
  test(`${name}: ends once its person has no role there, and is sent nothing when asked for again`, async () => {
    const mark = name.includes("'") || name.startsWith('CONSTANTS') ? name : `'${name}'`
    const open = () => meteor.subscribe(mark, { userId: 'ana' }, ...args)
    const mates = await meteor.subscribe(mark, { userId: 'mate' }, ...args)
    const one = await open()
    await meteor.observed()
    assert.deepEqual((await one.now()).map((row) => row._id).sort(), sent)
    assert.equal(one.stopped(), false)
    // somebody else is let in: nothing of theirs ends
    await db.projectAccess.insertOne({ _id: 'new', projectId: 'drive', kind: 'user', userId: 'new', role: 'viewer', orgId: null })
    await meteor.observed()
    assert.equal(one.stopped(), false)
    if (editors) {
      await db.projectAccess.updateOne({ _id: 'grant' }, { $set: { role: 'viewer' } })
      await meteor.observed()
      assert.equal(one.stopped(), true, 'a reader is sent none of it')
      one.stop()
    } else {
      await taken.ana()
      await meteor.observed()
      assert.equal(one.stopped(), true)
    }
    assert.equal(mates.stopped(), false)
    const again = await open()
    const left = (await again.now()).map((row) => row._id)
    assert.ok(!left.some((id) => ['r1', 'run', 'note', 'agent', 'call', 'task', 'drive', 'folder'].includes(id)), left.join())
    await meteor.observed()
    assert.equal(again.stopped(), false, 'and is not ended again and again')
    again.stop()
    // a grant to their team
    await taken.mate()
    await meteor.observed()
    assert.equal(mates.stopped(), true)
    assert.equal(meteor.watches(), 0)
  })
}

test('a team\'s admin who is one no longer: the lists and what is open of its projects end', async () => {
  const { default: CONSTANTS } = await import('../web/app/imports/api/common/constants.js')
  await db.users.insertOne({ _id: 'admin', orgId: 'team1' })
  await db.permissions.insertOne({ _id: 'claim', userId: 'admin', orgId: 'team1', claimId: CONSTANTS.claims.admin._id })
  const names = ["'recipes.forProject'", "'recipes.liveProjects'", "'recipes.runsFor'", "'recipes.notesOn'", "'connectors.forSlate'", "'live.listening'", 'CONSTANTS.publications.projects']
  const open = await Promise.all(names.map((name) => meteor.subscribe(name, { userId: 'admin' }, ...OPEN[name.replaceAll("'", '')][0])))
  await meteor.observed()
  assert.deepEqual(open.map((one) => one.stopped()), names.map(() => false))
  assert.ok((await Promise.all(open.map((one) => one.now()))).every((rows) => rows.length > 0))
  await db.permissions.deleteOne({ _id: 'claim' })
  await meteor.observed()
  assert.deepEqual(open.map((one) => one.stopped()), names.map(() => true))
  assert.equal(meteor.watches(), 0)
})

test('a teacher the roster takes out of a class: the lists with its project end, whatever gave them the project', async () => {
  const { default: CONSTANTS } = await import('../web/app/imports/api/common/constants.js')
  for (const as of ['owner', 'coteacher', 'admin']) {
    meteor.resetDb()
    await db.users.insertMany([{ _id: 'teach', orgId: 'T', teams: [{ orgId: 'T' }] }, { _id: 'other', orgId: 'T' }])
    await db.rosterConnections.insertOne({ _id: 'con', source: 'clever', scope: 'district', ownerUserId: 'boss', adminUserIds: [] })
    await db.rosterIdentities.insertOne({ _id: 'who', userId: 'teach', connectionId: 'con', role: 'teacher', externalId: 'e1' })
    await db.rosterClasses.insertOne({ _id: 'cl', connectionId: 'con', teacherUserId: as === 'coteacher' ? 'other' : 'teach', coTeacherIds: as === 'coteacher' ? ['e1'] : [], projectId: 'class', orgId: 'T', archivedAt: null })
    const drive = (_id, ownerId, more) => ({ _id, rootId: _id, parentId: null, ownerId, orgId: 'T', name: _id, sharingRevision: 0, ...more })
    await db.projects.insertMany([drive('class', as === 'owner' ? 'teach' : 'other', { roster: { classId: 'cl' } }), drive('mine', 'teach')])
    if (as === 'coteacher') await db.projectAccess.insertOne({ _id: 'g', projectId: 'class', kind: 'user', userId: 'teach', role: 'editor', orgId: null })
    if (as === 'admin') await db.permissions.insertOne({ _id: 'c', userId: 'teach', orgId: 'T', claimId: CONSTANTS.claims.admin._id })
    await db.recipeInstances.insertOne({ _id: 'r1', projectId: 'class', state: 'active', ownerId: 'other', orgId: 'T', triggers: [] })
    const lists = [['CONSTANTS.publications.projects'], ["'recipes.liveProjects'", ['class', 'mine']]]
    const open = () => Promise.all(lists.map(([name, ...args]) => meteor.subscribe(name, { userId: 'teach' }, ...args)))
    const sent = async (all) => (await Promise.all(all.map((one) => one.now()))).map((rows) => rows.map((row) => row._id).sort())
    const were = await open()
    await meteor.observed()
    assert.deepEqual(await sent(were), [['class', 'mine'], ['r1']], as)
    // what the roster writes (roster/service.mjs askAgainOf): the row, and a mark that names nobody
    await db.rosterIdentities.updateOne({ _id: 'who' }, { $set: { archivedAt: new Date() } })
    await db.projects.updateOne({ _id: 'class' }, { $inc: { sharingRevision: 1 } })
    await meteor.observed(LATER_MS + 200)
    assert.deepEqual(were.map((one) => one.stopped()), [true, true], as)
    const are = await open()
    assert.deepEqual(await sent(are), [['mine'], []], as)
    if (as === 'owner') {
      await db.projects.updateOne({ _id: 'mine' }, { $inc: { sharingRevision: 1 } })
      await meteor.observed(LATER_MS + 200)
      assert.deepEqual(are.map((one) => one.stopped()), [false, false], 'and what is left stays')
    }
    for (const one of are) one.stop()
    assert.equal(meteor.watches(), 0)
  }
})

test('the list beside the sidebar\'s projects opens for a few reads, and hardly more for fifteen projects than for two', async (t) => {
  const { createProjectsApi } = await import('../web/app/server/projects/api.mjs')
  const driveTree = (id) => db.projects.find({ rootId: Array.isArray(id) ? { $in: id } : id }).toArray()
  const api = createProjectsApi({ stores: { users: db.users, projects: db.projects }, access: projectAccess, driveTree })
  publish('enterprise/server/recipes/meteor.js', "'recipes.liveProjects'", { ...recipes, projects: api })
  t.after(() => publish('enterprise/server/recipes/meteor.js', "'recipes.liveProjects'", recipes))
  const ids = Array.from({ length: 15 }, (_, k) => `mine${k}`)
  await db.projects.insertMany(ids.map((_id) => ({ ...DRIVE, _id, rootId: _id, ownerId: 'ana', orgId: null })))
  await db.recipeInstances.insertOne({ _id: 'r3', projectId: 'mine3', state: 'active', ownerId: 'ana', orgId: null, triggers: [] })
  const kept = ['users', 'permissions', 'projects', 'projectAccess', 'rosterIdentities', 'rosterClasses', 'rosterConnections', 'organizations', 'recipeInstances']
    .flatMap((name) => ['find', 'findOne'].map((read) => [name, read, db[name][read]]))
  let count = 0
  for (const [name, read, fn] of kept) db[name][read] = (...args) => { count += 1; return fn.apply(db[name], args) }
  t.after(() => { for (const [name, read, fn] of kept) db[name][read] = fn })
  const cost = async (list) => {
    count = 0
    const one = await meteor.subscribe("'recipes.liveProjects'", { userId: 'ana' }, list)
    const [reads, rows] = [count, (await one.now()).map((row) => row._id)]
    assert.equal(one.stopped(), false)
    one.stop()
    return { reads, rows }
  }
  const [two, all] = [await cost(ids.slice(2, 4)), await cost(ids)]
  assert.deepEqual([two.rows, all.rows], [['r3'], ['r3']])
  // each project is still watched by itself: one more read for each
  assert.ok(all.reads - two.reads <= 13 && all.reads <= 50, `${two.reads} reads for two, ${all.reads} for fifteen`)
})

test('a second list of projects, opened before the server hears of a removal, does not answer for the first', async () => {
  const open = () => meteor.subscribe('CONSTANTS.publications.projects', { userId: 'ana' })
  const first = await open()
  await meteor.observed()
  await db.projectAccess.deleteOne({ _id: 'grant' })
  const second = await open()
  await meteor.observed()
  assert.deepEqual([first.stopped(), second.stopped()], [true, false])
  assert.deepEqual((await second.now()).map((row) => row._id), ['other'])
})

test('an invitation\'s link is asked about as it was opened with: its reader stays until it ends', async () => {
  await db.slates.updateOne({ _id: 'S' }, { $set: { projectId: null, options: { name: 'Plan', isUnlisted: true } } })
  await db.slateAccess.insertOne({ _id: 'S', slateId: 'S', type: 'unlisted', userId: null, owningUserId: 'owner', slateAccessPermissionId: 'EDIT', accessKey: 'linkkey' })
  const names = ["'recipes.notesOn'", "'connectors.forSlate'", "'live.listening'", "'agentTasks.forSlate'"]
  const open = await Promise.all(names.map((name) => meteor.subscribe(name, { userId: 'ana' }, 'linkkey')))
  await meteor.observed()
  assert.ok((await Promise.all(open.map((one) => one.now()))).every((rows) => rows.length === 1))
  await db.slates.updateOne({ _id: 'S' }, { $set: { options: { name: 'Plan', isPrivate: true } }, $inc: { sharingRevision: 1 } })
  await meteor.observed()
  assert.deepEqual(open.map((one) => one.stopped()), names.map(() => true))
})

test('a creative slate\'s boards leave the page of someone its project no longer has', async () => {
  await db.slates.updateOne({ _id: 'S' }, { $set: { creative: { revision: 0, model: { kind: 'moon-gallery', hung: [] } } } })
  const open = await meteor.subscribe('creativeSlates.state', { userId: 'ana' }, 'share')
  await meteor.observed()
  assert.ok((await open.now()).length > 0)
  await new Promise((resolve) => { setTimeout(resolve, 330) }) // what a feed rests on is read a moment after it opens; from now on only a notice, or the next pass, says so
  await taken.ana()
  // what taking a person out of a project marks (projects/core.mjs askAgainIn)
  await db.slates.updateOne({ _id: 'S' }, { $inc: { sharingRevision: 1 } })
  await meteor.observed()
  assert.deepEqual(await open.now(), [])
  // given back: marked the same way, and there again at once
  await db.projectAccess.insertOne({ _id: 'grant', projectId: 'drive', kind: 'user', userId: 'ana', role: 'editor', orgId: null })
  await db.slates.updateOne({ _id: 'S' }, { $inc: { sharingRevision: 1 } })
  await meteor.observed()
  assert.ok((await open.now()).length > 0)
})

// A tracker runs again when its subscription ends only if it read ready(): that is what asks again, for what is left. What an
// effect opens asks again by askWhileOpen (scripts/project-link-agent-feed.test.mjs).
test('the pages ask again for a list the server ended', () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
  const pages = {
    'enterprise/client/recipes/ProjectRecipes.jsx': 2, 'enterprise/client/recipes/ProjectsLive.jsx': 1, 'enterprise/client/recipes/RecipeRuns.jsx': 1,
    'enterprise/client/recipes/install/steps/TurnOn.jsx': 1, 'enterprise/client/AgentsOnSlate.jsx': 1, 'enterprise/client/live/ListenButton.jsx': 1,
    'web/app/imports/ui/components/AgentTasksPanel.jsx': 1, 'web/app/imports/ui/components/SlateOperationListener.jsx': 1,
  }
  for (const [path, count] of Object.entries(pages)) {
    const lines = read(path).split('\n').filter((line) => line.includes('Meteor.subscribe('))
    assert.equal(lines.length, count, path)
    for (const line of lines) assert.ok(/askWhileOpen\(\(callbacks\) =>\n\s*Meteor\.subscribe\([^\n]*, callbacks\)[),]/.test(read(path)) || /\)\.ready\(\)/.test(line) || (/const sub = /.test(line) && /ready: sub\.ready\(\)/.test(read(path))), `${path}: ${line.trim()}`)
  }
})

test('recipes.runsFor and recipes.forProject: what a run said is asked about each time, not only when the page opens', async () => {
  const shut = new Set(); told = (userId, _instanceId, runId) => !shut.has(`${userId} ${runId}`)
  const note = { text: 'plan.mmd could not be read', action: null }, words = (one) => [...one.page.values()].filter((row) => JSON.stringify(row).includes('plan.mmd')).map((row) => row._id).sort()
  await db.recipeRuns.updateOne({ _id: 'run' }, { $set: { note } })
  const runs = await meteor.subscribe("'recipes.runsFor'", { userId: 'ana' }, 'r1'), cards = await meteor.subscribe("'recipes.forProject'", { userId: 'ana' }, 'folder')
  await db.recipeInstances.updateOne({ _id: 'r1' }, { $set: { lastRun: { at: 1, runId: 'run', outcome: 'failed', note } } })
  await meteor.observed()
  assert.deepEqual([words(runs), words(cards)], [['run'], ['r1']])
  assert.equal(cards.page.get('r1').boardCall, undefined)
  // a slate they may not open comes into its settings while the page is open: the next run is told without its words, and so is the one before
  shut.add('ana run').add('ana later')
  await db.recipeRuns.insertOne({ _id: 'later', instanceId: 'r1', mode: 'run', created: 2, state: 'failed', note })
  await db.recipeInstances.updateOne({ _id: 'r1' }, { $set: { lastRun: { at: 2, runId: 'later', outcome: 'failed', note } } })
  await meteor.observed()
  assert.deepEqual([[...runs.page.keys()].sort(), words(runs), words(cards)], [['later', 'run'], [], []])
  assert.equal(cards.page.get('r1').lastRun.outcome, 'failed')
  // a run that left a board without its data (service.boardCall): said on the card, to whoever is told of that run
  for (const [runId, call] of [['later', undefined], ['last', { runId: 'last', call: 'new' }]]) {
    refusedRun = runId
    await db.recipeInstances.updateOne({ _id: 'r1' }, { $set: { lastRun: { at: 3, runId, outcome: 'done', note: null } } })
    await meteor.observed()
    assert.deepEqual(cards.page.get('r1').boardCall, call)
  }
  await db.recipeRuns.deleteOne({ _id: 'run' }); await meteor.observed()
  assert.deepEqual([...runs.page.keys()], ['later'])
  runs.stop(); cards.stop(); assert.equal(meteor.watches(), 0)
})
