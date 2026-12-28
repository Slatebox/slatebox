// The Slates page's list (slates.open, getSlatesForUser) reads slate rows raw: the server's own fields (the nameless
// student mark, whose a held slate was) come off before it answers.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/slate-list-hidden.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

meteor.mock('server/exec/meteor', { createMeteorExec: () => ({}), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null })
// the stand-in has no text search: every row answers any word, so only a list's own limits decide what it holds
const everyWord = (part) => (Array.isArray(part) ? part.map(everyWord)
  : part?.constructor === Object ? Object.fromEntries(Object.entries(part).filter(([key]) => key !== '$text').map(([key, value]) => [key, everyWord(value)])) : part)
meteor.mock('server/common/rawMongoSearch', { default: async (collection, query, op, sort, skip, limit) => {
  const rows = await collection.rawCollection().find(query, { sort: typeof sort === 'string' ? { [sort]: -1 } : sort }).toArray()
  return op === 'count' ? rows.length : rows.slice(skip || 0, limit ? (skip || 0) + limit : undefined)
} })
await import('../web/app/server/methods/slates.js')
const { db } = meteor
// on every road a slate is looked for: the list's own, and the one that finds names beside it (search-by-name.mjs)
const find = db.slates.find.bind(db.slates)
db.slates.find = (query, ...more) => find(everyWord(query), ...more)

test('the Slates page\'s list never carries the student mark or a held slate\'s owner', async () => {
  meteor.resetDb()
  await db.users.insertOne({ _id: 'ana', orgId: 'A', teams: [{ orgId: 'A', owner: true }], emails: [{ address: 'ana@a.example', verified: true }], profile: { firstName: 'Ana' } })
  await db.slates.insertOne({ _id: 's1', shareId: 'share1', userId: 'ana', orgId: 'A', lastSaved: 2, nodes: [], studentTouched: true, heldOwnerId: 'ben', held: { classId: 'c1' }, options: { id: 's1', name: 'Plan', nameSearch: 'plan', isPrivate: true } })
  const listed = await meteor.call('slates.open', { userId: 'ana' }, { type: 'mine', skip: 0, limit: 20 })
  assert.equal(listed.slates.length, 1, 'the slate is listed')
  for (const field of ['studentTouched', 'heldOwnerId', 'held']) assert.equal(field in listed.slates[0], false, field)
  assert.equal(listed.slates[0].shareId, 'share1')
  // and the slate opened by its share id (read through the Slates wrapper, models.js)
  const opened = await meteor.call('slates.open', { userId: 'ana' }, { shareId: 'share1' })
  const one = opened?.slates?.[0] ?? opened?.slate ?? opened
  assert.ok(one && typeof one === 'object', 'the slate opens')
  for (const field of ['studentTouched', 'heldOwnerId', 'held']) assert.equal(JSON.stringify(opened).includes(`"${field}"`), false, field)
})

// (an undefined selector is passed on as it came, so Meteor matches nothing: models.js selectorOf, checked in
// student-marks.test.mjs; the in-memory stand-in here does not model Meteor's undefined)
test('a read with no selector at all is every row, the mark left out', async () => {
  meteor.resetDb()
  await db.slates.insertOne({ _id: 's1', shareId: 'share1', userId: 'ana', studentTouched: true, options: { id: 's1' } })
  const { Slates, SlatePresentations } = await import('../web/app/imports/api/common/models.js')
  await db.slatePresentations.insertOne({ _id: 'p1', slateShareId: 'share1', sourceOwnerId: 'ana' })
  assert.equal('sourceOwnerId' in (await SlatePresentations.findOneAsync()), false)
  const all = await Slates.find().fetchAsync()
  assert.deepEqual(all.map((one) => [one._id, 'studentTouched' in one]), [['s1', false]])
})

test('a list is My slates, a team\'s or a project\'s: any other kind is an empty one', async () => {
  meteor.resetDb()
  await db.users.insertOne({ _id: 'ana', orgId: 'A', teams: [{ orgId: 'A' }], emails: [{ address: 'ana@a.example', verified: true }], profile: { firstName: 'Ana' } })
  await db.users.insertOne({ _id: 'guest', isAnonymous: true, profile: { firstName: 'Guest' } })
  const slate = (id, userId, orgId, options) => ({ _id: id, shareId: `share-${id}`, userId, orgId, lastSaved: 1, nodes: [{ options: { id: 'n', text: 'plan words' } }], options: { id, name: `Plan ${id}`, nameSearch: 'plan', ...options } })
  await db.slates.insertOne(slate('own', 'ana', 'A', { isPrivate: true }))
  await db.slates.insertOne(slate('mate', 'ben', 'A', { isPublic: true }))
  await db.slates.insertOne(slate('mate-private', 'ben', 'A', { isPrivate: true }))
  await db.slates.insertOne(slate('stranger', 'cy', 'B', { isPrivate: true }))
  await db.slates.insertOne(slate('stranger-public', 'cy', null, { isPublic: true }))
  const ids = async (userId, opts) => (await meteor.call('slates.open', { userId }, { skip: 0, limit: 20, ...opts }))?.slates?.map((one) => one.shareId).sort()
  for (const filterString of ['', 'plan']) {
    for (const userId of ['ana', 'guest']) {
      for (const type of [undefined, null, '', 'all', 'Mine', 'community', 'constructor', 1, true, ['mine'], ['team'], { type: 'mine' }]) {
        for (const more of [{}, { private: true }, { projectId: 'p1' }, { projectIds: ['p1'] }, { orgId: 'B' }, { courseSlates: 'hide' }]) {
          const said = await meteor.call('slates.open', { userId }, { skip: 0, limit: 20, type, filterString, ...more })
          assert.deepEqual(said, { slates: [], counts: { total: 0 } }, `${userId} ${JSON.stringify({ type, filterString, ...more })}`)
        }
      }
    }
    // the three kinds hold what they held
    assert.deepEqual(await ids('ana', { type: 'mine', filterString }), ['share-own'])
    assert.deepEqual(await ids('guest', { type: 'mine', filterString }), [])
    assert.deepEqual(await ids('ana', { type: 'team', filterString }), ['share-mate'])
    assert.deepEqual(await ids('guest', { type: 'team', filterString }), [])
    assert.deepEqual(await ids('ana', { type: 'project', projectId: 'none', filterString }), [])
  }
})

async function school(t) {
  meteor.resetDb()
  const { default: CONSTANTS } = await import('../web/app/imports/api/common/constants.js')
  const { projectsCore } = await import('../web/app/server/projects/meteor.js')
  const { projectsHost } = await import('../web/app/server/projects/host.mjs')
  const { createProjectOrganizer } = await import('../web/app/server/projects/organize.mjs')
  const organizer = createProjectOrganizer({ core: projectsCore, stores: { reorgs: db.reorgs, projects: db.projects, slates: db.slates }, request: async () => null, run: async () => null, newId: () => 'x' })
  const { deps } = await import('../web/app/server/actions/mount.js')
  const KEY = 'k'.repeat(24)
  const person = (id, orgId, more = {}) => db.users.insertOne({ _id: id, orgId, teams: [{ orgId }], emails: [{ address: `${id}@a.example`, verified: true }], profile: { firstName: id }, ...more })
  // tess teaches maya now, lee and lena did; ada runs the team, olly owns a project, mo is a member of it, linda holds its link
  for (const id of ['tess', 'lee', 'ada', 'olly', 'mo', 'tim']) await person(id, 'T')
  for (const id of ['linda', 'lena']) await person(id, 'L')
  await person('maya', 'T', { classroom: { student: true } })
  const row = (userId, role, more = {}) => db.rosterIdentities.insertOne({ _id: `row-${userId}`, userId, role, connectionId: 'R', externalId: userId, ...more })
  await row('maya', 'student'); await row('tess', 'teacher'); await row('lee', 'teacher', { archivedAt: new Date() }); await row('lena', 'teacher', { archivedAt: new Date() })
  await db.permissions.insertOne({ _id: 'p', userId: 'ada', orgId: 'T', claimId: CONSTANTS.claims.admin._id })
  await db.rosterClasses.insertOne({ _id: 'K', connectionId: 'R', projectId: 'class', teacherUserId: 'tess' })
  const project = async (id, ownerId, more = {}) => {
    await db.projects.insertOne({ _id: id, rootId: id, parentId: null, ownerId, orgId: 'T', name: id, ...more })
    await db.projects.insertOne({ _id: `${id}-in`, rootId: id, parentId: id, ownerId, orgId: 'T', name: 'Inside' })
    await db.projectAccess.insertOne({ _id: `mo-${id}`, projectId: id, kind: 'user', userId: 'mo', role: 'viewer' })
    if (!more.roster) await db.projectAccess.insertOne({ _id: `lee-${id}`, projectId: id, kind: 'user', userId: 'lee', role: 'editor' })
    if (!more.roster) await db.projectAccess.insertOne({ _id: `link-${id}`, projectId: id, kind: 'link', accessKey: KEY, role: 'viewer' })
    const slate = (name, userId, options, projectId = id) => db.slates.insertOne({ _id: `${id}-${name}`, shareId: `share-${id}-${name}`, userId, orgId: 'T', projectId, lastSaved: 1, nodes: [{ options: { id: 'n', text: 'words' } }], options: { id: `${id}-${name}`, name, ...options } })
    await slate('own', 'maya', { isPrivate: true }); await slate('inside', 'maya', { isPrivate: true }, `${id}-in`)
    await slate('unlisted', 'maya', { isUnlisted: true }); await slate('public', 'maya', { isPublic: true })
    await slate('named', 'maya', { isPrivate: true }); await slate('colleague', 'tim', { isPrivate: true })
    await db.slateAccess.insertOne({ _id: `u-${id}`, slateId: `${id}-unlisted`, type: 'unlisted', accessKey: `u-${id}`, slateAccessPermissionId: 'READ' })
    for (const userId of ['olly', 'lee', 'ada']) await db.slateAccess.insertOne({ _id: `${userId}-${id}`, slateId: `${id}-named`, type: 'private', userId, orgId: 'T', accessKey: `${userId}-${id}`, slateAccessPermissionId: 'READ' })
  }
  await project('ordinary', 'olly'); await project('class', 'tess', { roster: { classId: 'K' } })
  // (one shared with the whole team: tim is in it by that alone)
  await project('teams', 'olly'); await db.projectAccess.insertOne({ _id: 'team-teams', projectId: 'teams', kind: 'team', orgId: 'T', role: 'viewer' })
  // the numbers beside the folders are counted by the database (core.mjs countsOf)
  const raw = db.slates
  t.after(() => { delete raw.aggregate })
  raw.aggregate = ([{ $match }]) => ({ toArray: async () => [...Map.groupBy(await raw.find($match).toArray(), (one) => one.projectId)].map(([_id, rows]) => ({ _id, n: rows.length })) })
  return { projectsCore, projectsHost, createProjectOrganizer, organizer, deps, KEY }
}

test('a project\'s list holds the slates its reader may open, and no other, at every door', async (t) => {
  const { projectsCore, projectsHost, organizer, deps, KEY } = await school(t)
  const ALL = ['colleague', 'inside', 'named', 'own', 'public', 'unlisted'], SHARED = ['colleague', 'named', 'public']
  const linkOf = (who) => (['linda', 'lena'].includes(who) ? KEY : null)
  const WANT = { ordinary: { olly: SHARED, lee: SHARED, ada: SHARED, mo: ALL, linda: ALL, lena: ['colleague', 'public'], tess: null, tim: null }, class: { tess: ALL, mo: ALL, ada: null, lee: null, olly: null }, teams: { tim: ALL, lee: SHARED } }
  for (const [projectId, people] of Object.entries(WANT)) {
    for (const [who, want] of Object.entries(people)) {
      const said = `${projectId}, ${who}`, linkKey = linkOf(who), names = (rows) => rows.map((one) => one.options.name).sort()
      const page = await meteor.call('slates.open', { userId: who }, { type: 'project', projectId, nested: true, skip: 0, limit: 50, linkKey })
      assert.deepEqual([names(page.slates), page.counts.total], [want ?? [], (want ?? []).length], said)
      for (const one of page.slates) assert.ok((await meteor.call('slates.open', { userId: who }, { shareId: one.shareId, ...(linkKey && { projectKey: linkKey }) }))?.slateBase, `${said}: ${one.options.name} opens`)
      for (const list of ['listSlates', 'listItems']) {
        if (want) assert.deepEqual(names(await projectsCore[list]({ userId: who, kind: 'user' }, projectId, { linkKey })), want, `${said}, ${list}`)
        else await assert.rejects(projectsCore[list]({ userId: who, kind: 'user' }, projectId, { linkKey }), said)
      }
      // what a search finds, the numbers beside the project and its folders, and what the agent would read to organize it
      const found = await meteor.call('slates.open', { userId: who }, { type: 'project', projectId, nested: true, filterString: 'words', skip: 0, limit: 50, linkKey })
      assert.deepEqual([names(found.slates), found.counts.total], [want ?? [], (want ?? []).length], `${said}, searched`)
      // and by the name of one that is shut for some of them: names are looked for beside the words (search-by-name.mjs)
      const named = await meteor.call('slates.open', { userId: who }, { type: 'project', projectId, nested: true, filterString: 'own', skip: 0, limit: 50, linkKey })
      assert.deepEqual([names(named.slates), named.counts.total], [want ?? [], (want ?? []).length], `${said}, searched by a name`)
      // the tags over the list count these slates and no other, and a tag shows none that the list does not
      const tags = await meteor.call('slates.kinds', { userId: who }, { type: 'project', projectId, nested: true, ...(linkKey && { linkKey }) })
      assert.equal(tags.total, (want ?? []).length, `${said}, tags`)
      const seen = { private: ['colleague', 'inside', 'named', 'own'], unlisted: ['unlisted'], public: ['public'] }
      for (const [tag, those] of Object.entries(seen)) {
        const may = those.filter((name) => (want ?? []).includes(name))
        assert.equal(tags.tags.find((one) => one.id === tag)?.count ?? 0, may.length, `${said}, how many are ${tag}`)
        const only = await meteor.call('slates.open', { userId: who }, { type: 'project', projectId, nested: true, skip: 0, limit: 50, linkKey, only: [tag] })
        assert.deepEqual([names(only.slates), only.counts.total], [may, may.length], `${said}, only ${tag}`)
        if (!linkKey) assert.deepEqual(names(await deps.listSlates({ userId: who, orgId: 'T', scope: 'project', projectId, limit: 50, only: [tag] })), who === 'ada' ? [] : may, `${said}, only ${tag}, by a token`)
      }
      // nor does a list with a tag left out, alone or with a search
      for (const more of [{}, { filterString: 'own' }]) {
        const left = await meteor.call('slates.open', { userId: who }, { type: 'project', projectId, nested: true, skip: 0, limit: 50, linkKey, not: ['design'], ...more })
        assert.deepEqual([names(left.slates), left.counts.total], [want ?? [], (want ?? []).length], `${said}, not designs ${JSON.stringify(more)}`)
      }
      if (!linkKey) assert.deepEqual(names(await deps.listSlates({ userId: who, orgId: 'T', scope: 'project', projectId, limit: 50, not: ['design'] })), who === 'ada' ? [] : want ?? [], `${said}, not designs, by a token`)
      if (want) {
        const shown = await projectsCore.get({ userId: who, kind: 'user' }, projectId, { linkKey }), inside = want.includes('inside') ? 1 : 0
        assert.deepEqual([shown.slateCount, shown.totalCount, shown.driveFolders.map((one) => one.totalCount)], [want.length - inside, want.length, [inside]], `${said}, counted`)
        if (!linkKey) assert.equal((await organizer.estimate({ userId: who, kind: 'user' }, projectId)).slates, want.length, `${said}, organized`)
      }
      // what a recipe lists for its person, as a token of theirs
      if (!linkKey && who !== 'ada' && want) assert.deepEqual((await projectsHost.api.listSlates(projectId, { userId: who })).map((one) => one.name).sort(), want, `${said}, for a recipe`)
      // a token has no link's right and no team admin's
      if (!linkKey) assert.deepEqual(names(await deps.listSlates({ userId: who, orgId: 'T', scope: 'project', projectId, limit: 50 })), who === 'ada' ? [] : want ?? [], `${said}, by a token`)
    }
  }
})

test('what a project keeps about its slates is told to a reader as their list is: a proposal to organize it, a course, a change', async (t) => {
  const { projectsCore, createProjectOrganizer } = await school(t); let n = 0
  await db.projectAccess.insertOne({ _id: 'tess-ordinary', projectId: 'ordinary', kind: 'user', userId: 'tess', role: 'manager' })
  const as = (who) => ({ userId: who, kind: 'user' }), into = (name, slate) => ({ shareId: `share-ordinary-${slate}`, to: `new:${name}`, reason: `about ${slate}` })
  const organizer = createProjectOrganizer({
    core: projectsCore, stores: { reorgs: db.reorgs, projects: db.projects, slates: db.slates }, newId: () => `p${n += 1}`, run: (fn) => fn({}),
    request: async () => ({ json: { folders: [{ ref: 'new:essay', name: 'Essay', parent: 'ordinary' }, { ref: 'new:work', name: 'Work', parent: 'ordinary' }], moves: [into('essay', 'own'), into('work', 'named'), into('work', 'colleague')] } }),
  })
  const told = (one) => [one.moves.map((move) => move.name).sort(), one.folders.map((folder) => folder.name)], ALL = [['colleague', 'named', 'own'], ['Essay', 'Work']], SOME = [['colleague', 'named'], ['Work']]
  const { proposalId } = await organizer.propose(as('tess'), 'ordinary')
  for (const [who, want] of [['tess', ALL], ['mo', ALL], ['olly', SOME], ['lee', SOME]]) for (const input of [{}, { proposalId }])
    assert.deepEqual(told((await organizer.get(as(who), 'ordinary', input)).proposals[0]), want, `${who} ${JSON.stringify(input)}`)
  // naming the move by its number does not move it, nor close the proposal
  await assert.rejects(organizer.apply(as('olly'), proposalId, { accept: { moveIds: ['m1'] } }), { code: 'nothing_to_move' })
  // kept whole by somebody who may not open them all: what they were shown moves, and the rest stays
  const kept = await organizer.apply(as('olly'), proposalId)
  assert.deepEqual([told(kept), kept.applied.moved, kept.applied.skipped], [SOME, 2, []]); assert.equal((await db.slates.findOne({ _id: 'ordinary-own' })).projectId, 'ordinary')
  // kept by one who may open them all, undone by one who may not: all go back, and the answer names only theirs
  const second = await organizer.propose(as('tess'), 'ordinary')
  const all = await organizer.apply(as('tess'), second.proposalId); assert.ok(all.moves.some((move) => move.name === 'own'))
  await db.slates.updateOne({ _id: 'ordinary-own' }, { $set: { projectId: 'ordinary-in' } }) // moved since: undo leaves it, and says so
  const undone = await organizer.undo(as('olly'), second.proposalId)
  assert.ok(!JSON.stringify(undone).includes('ordinary-own') && !JSON.stringify(undone).includes('about own'))
  assert.ok(JSON.stringify((await organizer.get(as('tess'), 'ordinary', { proposalId: second.proposalId })).proposals[0].undone.skipped).includes('share-ordinary-own'))

  // a course's step on it is a step whose slate is no longer there, at each answer that shows the path
  const { createCourses } = await import('../web/app/server/learn/courses.mjs'), { projectAccess } = await import('../web/app/server/projects/access-meteor.js')
  await db.projects.updateOne({ _id: 'ordinary' }, { $set: { course: { title: 'Course', level: 'intro', path: ['own', 'colleague'].map((name) => ({ stepId: name, kind: 'exercise', slateId: `ordinary-${name}` })), completion: {}, rev: 1 } } })
  const progress = { update: async (_id, _who, fn) => ({ steps: {}, ...fn({ steps: {} }) }) }
  const courses = createCourses({ projects: db.projects, slates: db.slates, access: projectAccess, keys: { read: async () => null }, attempts: { mine: async () => [] }, progress, appOrigin: () => 'https://app.example' })
  for (const [who, sees] of [['tess', true], ['mo', true], ['olly', false], ['lee', false]]) {
    const asked = { userId: who, kind: 'person' }, answers = [await courses.get(asked, { projectId: 'ordinary' }), await courses.markSeen(asked, { projectId: 'ordinary', stepId: 'own' })]
    if (who === 'tess' || who === 'olly') answers.push(await courses.setCourse(asked, { projectId: 'ordinary', course: { summary: `By ${who}` } }))
    for (const { course } of answers) assert.deepEqual(course.path.map((step) => [step.title, step.shareId, Boolean(step.url)]), [sees ? ['own', 'share-ordinary-own', true] : ['Untitled step', null, false], ['colleague', 'share-ordinary-colleague', true]], who)
    assert.equal(Boolean((await courses.stepFor(asked, { projectId: 'ordinary', stepId: 'own' })).slate), sees, who)
    assert.deepEqual([...await courses.shutFor(asked, { _id: 'ordinary' })].includes('ordinary-own'), !sees)
  }
})

test('what a recipe offers to choose from is what that person\'s own list holds', async (t) => {
  const { projectsHost } = await school(t), { readFileSync } = await import('node:fs')
  // both pickers (the recipe's settings and its install) as enterprise/server/recipes/meteor.js has them, on the real rules
  const pickers = [...readFileSync(new URL('../enterprise/server/recipes/meteor.js', import.meta.url), 'utf8').matchAll(/(?:options|pickerOptions): (async \(userId, picker, projectId\) => \{\n[\s\S]*?\n +\}),?\n/g)].map(([, source]) => new Function('projects', 'pickerOptionsFor', `return ${source}`)(projectsHost.api, async () => [])) // eslint-disable-line no-new-func
  assert.equal(pickers.length, 2)
  const ALL = ['colleague', 'inside', 'named', 'own', 'public', 'unlisted'], SHARED = ['colleague', 'named', 'public']
  for (const offers of pickers) for (const [projectId, userId, want] of [['ordinary', 'mo', ALL], ['ordinary', 'olly', SHARED], ['ordinary', 'lee', SHARED], ['class', 'tess', ALL]]) {
    const rows = await offers(userId, 'slates', projectId)
    assert.deepEqual([rows.map((row) => row.label).sort(), rows.map((row) => row.value).sort()], [want, want.map((name) => `share-${projectId}-${name}`)], `${projectId}, ${userId}`)
  }
})

test('a list everybody in a project reads has none of a student\'s own slates; a deleted slate opens for nobody it was shut for', async (t) => {
  const { projectsHost } = await school(t), names = async (id, options) => (await projectsHost.api.listSlates(id, options)).map((one) => one.name).sort()
  for (const [id, userId] of [['ordinary', 'mo'], ['ordinary', 'olly'], ['class', 'tess']]) assert.deepEqual(await names(id, { userId, forAll: true }), ['colleague', 'public'], `${id}, ${userId}`)
  // the slate's door as the recipes ask it (enterprise/server/recipes/meteor.js), on the real rules
  const { readFileSync } = await import('node:fs'), { projectAccess } = await import('../web/app/server/projects/access-meteor.js')
  const { deletedSlate, deletedSlates } = await import('../web/app/server/deleted-slates/meteor.js'), { resolvePresentationSlate } = await import('../web/app/server/methods/creative-slates.js'), { Slates } = await import('../web/app/imports/api/common/models.js')
  const source = readFileSync(new URL('../enterprise/server/recipes/meteor.js', import.meta.url), 'utf8').match(/const slateIdFor = (async [\s\S]*?\n {2}\})\n/)[1]
  const door = new Function('resolvePresentationSlate', 'Slates', 'deletedSlate', 'projectAccess', 'recipeOwnerNames', 'firstName', `return ${source}`)(resolvePresentationSlate, Slates, deletedSlate, projectAccess) // eslint-disable-line no-new-func
  const opens = async (name) => Object.fromEntries(await Promise.all(['mo', 'olly', 'lee', 'tim'].map(async (userId) => [userId, (await door({ kind: 'person', userId }, `share-ordinary-${name}`)).canRead])))
  const OWN = { mo: true, olly: false, lee: false, tim: false }, COLLEAGUE = { mo: true, olly: true, lee: true, tim: true }
  assert.deepEqual([await opens('own'), await opens('colleague')], [OWN, COLLEAGUE])
  for (const name of ['own', 'colleague']) {
    const { _id, shareId, userId, projectId, ...slate } = await db.slates.findOne({ _id: `ordinary-${name}` })
    await db.slates.deleteOne({ _id }); await db.slateTrash.insertOne({ _id, shareId, userId, projectId, slate, trashedAt: new Date(), purgeAt: new Date() })
  }
  assert.deepEqual([await opens('own'), await opens('colleague')], [OWN, COLLEAGUE], 'in the trash')
  await deletedSlates.record(await db.slateTrash.find({}).toArray()); await db.slateTrash.deleteMany({})
  assert.deepEqual([await opens('own'), await opens('colleague')], [{ mo: false, olly: false, lee: false, tim: false }, { ...COLLEAGUE, tim: false }], 'for good')
  assert.deepEqual((await db.deletedSlates.find({}).toArray()).map((row) => Object.keys(row).sort()), [['_id', 'deletedAt', 'shareId'], ['_id', 'deletedAt', 'projectId', 'shareId']])
  assert.equal((await door({ kind: 'person', userId: 'mo' }, 'never')).canRead, false)
})
