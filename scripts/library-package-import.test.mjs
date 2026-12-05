// Bringing library packages into a server (server/library/package-import.mjs, server/learn/course-import.mjs): every
// kind lands as its importer's draft (origin imported) with its upstream; a course is compiled again here, started as
// the person's own project and graded with the answers it brought; an administrator may publish one to everyone here;
// share-alike stays locked on a copy; integrations and recipes never come in; a guest is refused; the day's allowance is
// spent only by an import that happened; the same package twice is the same item.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { COURSE_PACK_PREFIX, createCourseStarter, seedCoursePack } from '../web/app/server/learn/course-pack.mjs'
import { createCourseImporter, createCourseSource } from '../web/app/server/learn/course-import.mjs'
import { buildPackage, canonicalDigest } from '../web/app/server/library/package.mjs'
import { LIBRARY_LIMITS } from '../web/app/imports/api/common/library-model.mjs'
import { libraryCollection, makeLibrary } from './library-test-stores.mjs'
import { learnWorld } from './learn-build-world.mjs'

const SECURITY = 'security-awareness'
const boardOf = (slate) => slate.creative?.model?.workshop

function rightPlacements(workshop, keys) {
  const placements = []
  for (const question of workshop.quiz.questions) {
    const key = keys[`k-${question.qid}`]
    if (key.lane) placements.push({ cardId: question.cards[0], laneId: key.lane, index: 0 })
    else if (key.lanes) key.lanes.forEach((laneId, j) => placements.push({ cardId: question.cards[j], laneId, index: 0 }))
    else if (key.order) key.order.forEach((cardId, j) => placements.push({ cardId, laneId: question.lanes[j], index: 0 }))
    else Object.entries(key.pairs).forEach(([cardId, laneId]) => placements.push({ cardId, laneId, index: 0 }))
  }
  return placements
}

// One server: the learn world, the library over its slates, the course starter, and the package hooks for courses.
async function server({ seed = false, users = {} } = {}) {
  const t = await learnWorld()
  const secrets = libraryCollection()
  const starter = createCourseStarter({
    projectsCore: t.w.core, courses: t.learn.courses, keys: t.learn.keys, buildStore: t.buildStore, secrets, slateIO: t.slateIO,
    copyPresentation: async () => {}, loadUser: async (userId) => ({ _id: userId, orgId: null }), appOrigin: () => 'https://app.example',
  })
  t.deps.resolveSlateForUser = async (shareId, userId) => {
    const slate = await t.w.slates.findOne({ shareId })
    if (!slate) return null
    return { slate, canRead: slate.userId === userId, canEdit: slate.userId === userId }
  }
  let lib = null
  const hooks = { courseEntry: null, importCourse: null, compilerVersion: 1 }
  lib = makeLibrary({ slates: t.w.slates, saveCore: t.saveCore, seed, courses: () => starter, packages: () => hooks, users: { gina: { isAnonymous: true }, ...users } })
  hooks.courseEntry = createCourseSource({ secrets })
  hooks.importCourse = createCourseImporter({ versions: lib.versions, secrets, publisher: null })
  await lib.ready
  return { t, lib, secrets }
}

async function cloudWithCourses() {
  const cloud = await server()
  await seedCoursePack({ items: cloud.lib.items, versions: cloud.lib.versions, events: cloud.lib.events, secrets: cloud.secrets, newId: () => 'ev' + Math.random().toString(36).slice(2) })
  return cloud
}

test('a built-in course travels as a package: its catalog entry holds no answer, its package carries its source, and it lands here as the same course', async () => {
  const cloud = await cloudWithCourses()
  const catalog = await cloud.lib.library.catalog({ kind: 'visitor' }, { kind: 'course' })
  const listed = catalog.items.find((entry) => entry.id === COURSE_PACK_PREFIX + SECURITY)
  assert.ok(listed)
  assert.equal(listed.license, 'CC-BY-4.0')
  assert.match(listed.packageUrl, /\/api\/v1\/library\/package\/builtin-course-security-awareness\?version=1$/)
  const source = LIBRARY_COURSES.find((entry) => entry.slug === SECURITY)
  const anAnswer = JSON.stringify(source.steps.find((step) => step.kind === 'check').questions[0])
  assert.ok(!JSON.stringify(catalog).includes(anAnswer.slice(1, 60)), 'the catalog never carries a question with its answer')
  const pkg = await cloud.lib.library.package({ kind: 'visitor' }, { itemId: COURSE_PACK_PREFIX + SECURITY })
  assert.equal(pkg.item.kind, 'course')
  assert.ok(pkg.course.entry.steps.length > 3)
  assert.equal(pkg.content.compiled, undefined, 'this server\'s compiled boards stay here: the course is compiled again where it lands')

  // a fresh self-hosted server: Ana brings it in, publishes it (an administrator), and copies it
  const here = await server({ users: { ana: { name: 'Ana' } } })
  const made = await here.lib.library.importPackage(here.t.person('ana'), { package: JSON.parse(JSON.stringify(pkg)), copy: true })
  assert.equal(made.kind, 'course')
  assert.equal(made.status, 'draft')
  assert.ok(made.copy.projectId)
  const item = await here.lib.items.findOne({ _id: made.itemId })
  assert.equal(item.origin, 'imported')
  assert.equal(item.provenance.upstream.itemId, COURSE_PACK_PREFIX + SECURITY)
  assert.equal(item.authorName, 'Slatebox')
  const landed = await here.lib.versions.findOne({ itemId: made.itemId, n: 1 })
  const original = await cloud.lib.versions.findOne({ itemId: COURSE_PACK_PREFIX + SECURITY, n: 1 })
  assert.deepEqual(landed.content.course.path, original.content.course.path, 'the same path, step by step')
  assert.deepEqual(Object.keys(landed.content.steps).sort(), Object.keys(original.content.steps).sort())
  assert.deepEqual(landed.content.script, original.content.script, 'the same script the player plays')
  assert.ok(landed.content.compiled?.slates?.length, 'its boards compiled here, for learners to answer')
  const keptHere = await here.secrets.findOne({ _id: `${made.itemId}:1` })
  const keptThere = await cloud.secrets.findOne({ _id: `${COURSE_PACK_PREFIX}${SECURITY}:1` })
  assert.deepEqual(keptHere.keys, keptThere.keys, 'the same answers')
  assert.ok(!JSON.stringify(landed.content).includes('"keys":'), 'no answer in the version')

  // the copy is Ana's own course project, graded with the answers that came with it
  const drive = await here.t.w.projects.findOne({ _id: made.copy.projectId })
  assert.equal(drive.ownerId, 'ana')
  assert.equal(drive.libraryCourse, undefined, 'never a Slatebox library course: its certificates name Ana')
  const step = drive.course.path.find((entry) => entry.stepId === 'check-phishing')
  const slate = await here.t.w.slates.findOne({ _id: step.slateId })
  const attempt = await here.t.run(here.t.person('ana'), 'learn.startAttempt', { shareId: slate.shareId })
  await here.t.run(here.t.person('ana'), 'learn.answer', { shareId: slate.shareId, attemptId: attempt.attemptId, rev: attempt.rev, placements: rightPlacements(boardOf(slate), keptHere.keys['check-phishing']) })
  const passed = await here.t.run(here.t.person('ana'), 'learn.submit', { shareId: slate.shareId, attemptId: attempt.attemptId })
  assert.equal(passed.score, passed.max)
  const progress = await here.t.run(here.t.person('ana'), 'learn.progress', { projectId: made.copy.projectId })
  assert.ok(progress.progress.steps.find((entry) => entry.stepId === 'check-phishing').done)
})

test('an administrator may publish what comes in to everyone here; anyone else keeps a draft; a course newer than this compiler waits for an update', async () => {
  const cloud = await cloudWithCourses()
  const pkg = await cloud.lib.library.package({ kind: 'visitor' }, { itemId: COURSE_PACK_PREFIX + SECURITY })
  const here = await server({ users: { admin: { name: 'Root' }, ana: { name: 'Ana' } } })
  await assert.rejects(here.lib.library.importPackage(here.t.person('ana'), { package: pkg, publish: true }), { status: 403, code: 'reviewer_required' })
  const published = await here.lib.library.importPackage({ kind: 'person', userId: 'admin', scopes: ['slates:read', 'slates:write'] }, { package: pkg, publish: true })
  assert.equal(published.status, 'published')
  const listed = await here.lib.library.list({ kind: 'visitor' }, { kind: 'course' })
  assert.ok(listed.items.some((entry) => entry.id === published.itemId && entry.origin === 'imported'))
  // its own catalog lists it again for other servers, with the chain growing a link
  const again = await here.lib.library.package({ kind: 'visitor' }, { itemId: published.itemId })
  assert.deepEqual(again.attribution.chain.map((link) => link.itemId), [COURSE_PACK_PREFIX + SECURITY, published.itemId])
  const newer = structuredClone(pkg)
  newer.course.compilerVersion = 99
  newer.digest = canonicalDigest(newer)
  await assert.rejects(here.lib.library.importPackage(here.t.person('ana'), { package: newer }), { status: 422, code: 'update_server' })
})

test('share-alike stays locked: a copy of a CC BY-SA slate is published under CC BY-SA again', async () => {
  const here = await server({ users: { ana: { name: 'Ana' }, admin: { name: 'Root' } } })
  const item = { _id: 'up1', kind: 'slate', slug: 'map-up1', title: 'Team map', summary: 'Who does what', authorName: 'Ben', license: 'CC-BY-SA-4.0' }
  const pkg = buildPackage({ item, version: { n: 2, content: { kind: 'slate', slate: { options: { name: 'Team map' }, nodes: [] } } }, origin: 'https://app.slatebox.test' })
  const made = await here.lib.library.importPackage(here.t.person('ana'), { package: pkg, copy: true })
  const imported = await here.lib.items.findOne({ _id: made.itemId })
  assert.equal(imported.license, 'CC-BY-SA-4.0')
  const sent = await here.lib.library.submit(here.t.person('ana'), { kind: 'slate', shareId: made.copy.shareId, title: 'Our team map', summary: 'Who does what, ours' })
  const mine = await here.lib.items.findOne({ _id: sent.itemId })
  assert.equal(mine.license, 'CC-BY-SA-4.0', 'share-alike, whatever the default')
  assert.equal(mine.attribution.author, 'Ben')
  // the imported draft itself may be sent for review here, from its saved draft
  const draftSent = await here.lib.library.submit(here.t.person('ana'), { kind: 'slate', itemId: made.itemId })
  assert.equal(draftSent.status, 'submitted')
})

test('integrations and recipes never come in; a guest is refused; the allowance is spent only by an import that happened; the same package twice is one item', async () => {
  const here = await server({ users: { ana: { name: 'Ana' } } })
  const item = { _id: 'up2', kind: 'slate', slug: 'board-up2', title: 'Board', summary: 'A board', authorName: 'Ben', license: 'CC-BY-4.0' }
  const pkg = buildPackage({ item, version: { n: 1, content: { kind: 'slate', slate: { options: { name: 'Board' }, nodes: [] } } }, origin: 'https://app.slatebox.test' })
  for (const kind of ['integration', 'recipe']) {
    const other = structuredClone(pkg)
    other.item.kind = kind
    other.content = { kind, spec: {} }
    other.digest = canonicalDigest(other)
    await assert.rejects(here.lib.library.importPackage(here.t.person('ana'), { package: other }), { status: 400, code: 'invalid_package' })
  }
  await assert.rejects(here.lib.library.importPackage(here.t.guest('gina'), { package: pkg }), { status: 403, code: 'sign_in_to_use' })
  const tampered = structuredClone(pkg)
  tampered.item.title = 'Board (changed)'
  await assert.rejects(here.lib.library.importPackage(here.t.person('ana'), { package: tampered }), { status: 422, code: 'tampered' })
  const spent = () => here.lib.counters.docs.filter((row) => row.action === 'importPackage').reduce((sum, row) => sum + row.n, 0)
  assert.equal(spent(), 0, 'a refused import spends nothing')
  const first = await here.lib.library.importPackage(here.t.person('ana'), { package: pkg })
  const second = await here.lib.library.importPackage(here.t.person('ana'), { package: pkg })
  assert.equal(second.itemId, first.itemId)
  assert.equal(second.repeated, true)
  assert.equal(spent(), 1)
  for (let i = 2; i <= LIBRARY_LIMITS.perDay.importPackage; i += 1) {
    const each = structuredClone(pkg)
    each.source.itemId = `up2-${i}`
    each.digest = canonicalDigest(each)
    await here.lib.library.importPackage(here.t.person('ana'), { package: each })
  }
  const over = structuredClone(pkg)
  over.source.itemId = 'up2-over'
  over.digest = canonicalDigest(over)
  await assert.rejects(here.lib.library.importPackage(here.t.person('ana'), { package: over }), { status: 429 })
})
