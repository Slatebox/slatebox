// Bringing library packages into a server (server/library/package-import.mjs, server/learn/course-import.mjs): every
// kind lands as its importer's draft (origin imported) with its upstream; a course is compiled again here, started as
// the person's own project and graded with the answers it brought; an administrator may publish one to everyone here;
// share-alike stays locked on a copy; integrations and recipes never come in; a guest is refused; the day's allowance is
// spent only by an import that happened; the same package twice is the same item.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { COURSE_PACK_PREFIX, createCourseStarter, seedCoursePack } from '../web/app/server/learn/course-pack.mjs'
import { cleanEntry, createCourseImporter, createCourseSource } from '../web/app/server/learn/course-import.mjs'
import { coursePackContent } from '../web/app/server/learn/course-pack.mjs'
import { quizBoardByPlace } from '../web/app/imports/api/common/learn/quiz.mjs'
import { GROUP_TYPES } from '../web/app/imports/api/common/learn/course-script.mjs'
import { buildPackage, canonicalDigest } from '../web/app/server/library/package.mjs'
import { packageOpenToAnyone } from '../web/app/server/library/package-import.mjs'
import { LEFT_OUT } from '../web/app/imports/api/common/left-out.mjs'
import { LIBRARY_LIMITS } from '../web/app/imports/api/common/library-model.mjs'
import { libraryCollection, makeLibrary } from './library-test-stores.mjs'
import { learnWorld } from './learn-build-world.mjs'
import { OVER, UNDER } from "./drawing-samples.mjs";
import { samplePipeline } from 'slateboxjs/workshops/rules'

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
  return { t, lib, secrets, hooks }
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

test('a course goes out only as the source of the version published: never a builder draft edited since, with or without a script', async () => {
  const source = LIBRARY_COURSES.find((entry) => entry.slug === SECURITY)
  const entry = cleanEntry(source)
  const slug = 'my-course'
  const version = { n: 1, content: { ...coursePackContent({ ...entry, slug }).content, compiled: { slates: [] } } }
  const item = { _id: 'c1', kind: 'course', origin: 'user', slug, provenance: { draftId: 'd1' } }
  const none = { findOne: async () => null }
  const draftOf = (draft) => ({ findOne: async () => ({ entry: draft }) })
  // the draft as published: it goes out
  assert.ok(await createCourseSource({ secrets: none, drafts: draftOf(entry), courses: [] })(item, version))
  // edited since (a step renamed, the script the same): it never goes out as the published version
  const edited = structuredClone(entry)
  edited.steps[0].title = 'Something the author has not published'
  assert.equal(await createCourseSource({ secrets: none, drafts: draftOf(edited), courses: [] })(item, version), null)
  // a course with no script: the script alone matching (both missing) is not enough
  const plainEntry = structuredClone(entry)
  delete plainEntry.script
  const plainVersion = { n: 1, content: coursePackContent({ ...plainEntry, slug }).content }
  const plainEdited = structuredClone(plainEntry)
  plainEdited.steps[0].title = 'An unpublished change'
  assert.ok(await createCourseSource({ secrets: none, drafts: draftOf(plainEntry), courses: [] })(item, plainVersion))
  assert.equal(await createCourseSource({ secrets: none, drafts: draftOf(plainEdited), courses: [] })(item, plainVersion), null)
})

// a course version as servers stored it while a check's chips were named by their place: [content, answers]
function storedBefore(entry) {
  const { content, secrets } = structuredClone(coursePackContent(entry))
  for (const step of entry.steps) {
    const questions = step.kind === 'check' ? step.questions.filter((q) => !Object.hasOwn(GROUP_TYPES, String(q.type))).map(({ factId: _f, ...q }) => q) : []
    if (!questions.length) continue
    const { workshop, keys } = quizBoardByPlace({ title: step.title, mode: 'graded', questions })
    content.steps[step.stepId].slate.creative.model.workshop = workshop
    secrets.keys[step.stepId] = keys
  }
  return [content, secrets]
}

test('a course brought in before its chips were named by their words still goes out as a package; one changed since does not', async () => {
  const slug = 'mine', item = { _id: 'c1', kind: 'course', origin: 'imported', slug, provenance: { draftId: 'd1' } }
  const source = (doc, draft) => createCourseSource({ secrets: { findOne: async () => doc }, drafts: draft && { findOne: async () => ({ entry: draft }) }, courses: [] })
  let changed = 0
  for (const course of LIBRARY_COURSES) {
    const entry = cleanEntry(course), [content, secrets] = storedBefore({ ...entry, slug }), version = { n: 1, content }, today = coursePackContent({ ...entry, slug })
    if (JSON.stringify(content) !== JSON.stringify(today.content)) changed++
    assert.ok(await source({ ...secrets, entry })(item, version), `${course.slug}: as it was brought in`)
    assert.ok(await source({ ...today.secrets, entry })(item, { n: 1, content: today.content }), `${course.slug}: brought in today`)
  }
  assert.ok(changed >= 15, `${changed} were stored otherwise`)
  // the author's draft, edited after it was published: told apart by its words, by its answers, whichever way it was stored
  const entry = cleanEntry(LIBRARY_COURSES.find((one) => one.steps.some((step) => step.kind === 'check' && step.questions.some((q) => q.type === 'order'))))
  const edited = (change) => { const draft = structuredClone(entry); change(draft.steps.flatMap((step) => (step.kind === 'check' ? step.questions : []))); return draft }
  const drafts = {
    'another turn': edited((all) => all.find((q) => q.type === 'order').items.reverse()),
    'another word': edited((all) => { all.find((q) => q.type === 'order').items[0] += ' again' }),
    'another right choice': edited((all) => { const q = all.find((one) => one.type === 'single'); q.answer = q.choices.find((c, i) => c !== q.answer && i !== q.answer) }),
  }
  const now = coursePackContent({ ...entry, slug }), before = storedBefore({ ...entry, slug })
  for (const [when, content, secrets] of [['before', ...before], ['now', now.content, now.secrets]]) {
    assert.ok(await source(secrets, entry)(item, { n: 1, content }), `${when}: the draft as published`)
    for (const [what, draft] of Object.entries(drafts)) assert.equal(await source(secrets, draft)(item, { n: 1, content }), null, `${when}: ${what}`)
  }
})

test('two chips of the same words, or of words that differ in capitals only, never make a course look changed', async () => {
  const entry = cleanEntry(LIBRARY_COURSES.find((one) => one.steps.some((step) => step.kind === 'check' && step.questions.some((q) => q.type === 'match'))))
  const q = entry.steps.flatMap((step) => (step.kind === 'check' ? step.questions : [])).find((one) => one.type === 'match')
  delete q.alternates // (the built-in course's own second and third question are about the words replaced here)
  const [x, y] = q.targets, slug = 'mine', item = { _id: 'c1', kind: 'course', origin: 'user', slug, provenance: { draftId: 'd1' } }
  for (const words of [['Lab', 'Lab'], ['Lab', 'lab']]) {
    q.pairs = [{ item: words[0], target: x }, { item: words[1], target: y }]
    for (let i = 0; i < 12; i++) {
      const { content, secrets } = coursePackContent({ ...entry, slug })
      assert.ok(await createCourseSource({ secrets: { findOne: async () => secrets }, drafts: { findOne: async () => ({ entry }) }, courses: [] })(item, { n: 1, content }), `${words}, time ${i + 1}`)
    }
  }
})

test('an import too large is refused before any of its pictures is stored, and spends nothing', async () => {
  const here = await server({ users: { ana: { name: 'Ana' } } })
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fe0def46b80000000049454e44ae426082', 'hex')
  const { createHash } = await import('node:crypto')
  const hash = createHash('sha256').update(png).digest('hex')
  const nodes = Array.from({ length: 400 }, (_, i) => ({ options: { id: `n${i}`, text: 'x'.repeat(3000), image: `sbx-asset:${hash}` } }))
  const item = { _id: 'big1', kind: 'slate', slug: 'big-big1', title: 'Big', summary: 'Too big', authorName: 'Ben', license: 'CC-BY-4.0' }
  const pkg = buildPackage({ item, version: { n: 1, content: { kind: 'slate', slate: { options: { name: 'Big' }, nodes } } }, origin: 'https://app.slatebox.test', assets: { [hash]: { type: 'image/png', b64: png.toString('base64') } } })
  const stored = []
  here.hooks.storeAsset = async (_principal, asset) => { stored.push(asset); return 'https://files.example/x.png' }
  await assert.rejects(here.lib.library.importPackage(here.t.person('ana'), { package: pkg }), { status: 413 })
  assert.equal(stored.length, 0, 'no picture stored for an import refused')
  assert.equal(here.lib.counters.docs.filter((row) => row.action === 'importPackage').length, 0)
})

// ---- r2: answer keys go to signed-in accounts only; an imported draft an administrator publishes is published ----

async function userCourseOn(cloud, id = "uc1", extra = {}) {
  const source = cleanEntry(LIBRARY_COURSES.find((entry) => entry.slug === SECURITY));
  const content = coursePackContent({ ...source, slug: `${id}-slug` }).content;
  await cloud.lib.items.insertOne({
    _id: id, kind: "course", origin: "user", status: "published", slug: `${id}-slug`, title: "Ben's course", summary: "Made by Ben", authorId: "ben", authorName: "Ben",
    license: "CC-BY-4.0", versionCount: 1, publishedVersion: 1, publishedAt: new Date("2026-11-20T00:00:00Z"), counts: { copies: 0, adds: 0, branches: 0 }, popularity: 0,
    course: { visibility: "public", indexable: true }, provenance: {}, ...extra,
  });
  await cloud.lib.versions.insertOne({ _id: `${id}:1`, itemId: id, n: 1, content, contentHash: "h" + id });
  await cloud.secrets.insertOne({ _id: `${id}:1`, entry: { ...source, slug: `${id}-slug` } });
}

test("a course Slatebox did not make: its package goes to a signed-in account only, 30 a day per account, each fetch counted; Slatebox's own stay open", async () => {
  const cloud = await cloudWithCourses();
  await userCourseOn(cloud);
  assert.equal(packageOpenToAnyone({ kind: "course", origin: "builtin" }), true);
  assert.equal(packageOpenToAnyone({ kind: "slate", origin: "user" }), true, "only a course carries answers");
  assert.equal(packageOpenToAnyone({ kind: "course", origin: "user" }), false);
  assert.equal(packageOpenToAnyone({ kind: "course", origin: "imported", provenance: { upstream: { itemId: "builtin-course-security-awareness" } } }), true, "a copy of Slatebox's own");
  assert.equal(packageOpenToAnyone({ kind: "course", origin: "imported", provenance: { upstream: { itemId: "uc1" } } }), false, "a copy of a person's course");
  for (const who of [{ kind: "visitor" }, { kind: "guest", userId: "gina" }, { kind: "person", userId: "gina" }, {}]) {
    await assert.rejects(cloud.lib.library.package(who, { itemId: "uc1" }), { status: 403, code: "sign_in_required" });
  }
  assert.ok((await cloud.lib.library.package({ kind: "visitor" }, { itemId: COURSE_PACK_PREFIX + SECURITY })).course.entry, "a built-in course: anyone");
  const ana = { kind: "agent", userId: "ana", tokenId: "t1", scopes: ["slates:read"] };
  const pkg = await cloud.lib.library.package(ana, { itemId: "uc1" });
  assert.ok(pkg.course.entry.steps.length > 3);
  for (let i = 1; i < LIBRARY_LIMITS.perDay.coursePackage; i++) await cloud.lib.library.package(ana, { itemId: "uc1" });
  await assert.rejects(cloud.lib.library.package(ana, { itemId: "uc1" }), { status: 429, code: "library_limit" });
  await assert.rejects(cloud.lib.library.package({ ...ana, kind: "person", tokenId: null }, { itemId: "uc1" }), { status: 429 }, "per account, whichever way it asks");
  const counted = await cloud.lib.counters.findOne({ _id: "fetch:coursePackage:uc1:ana" });
  assert.equal(counted.n, LIBRARY_LIMITS.perDay.coursePackage, "every fetch that went out counted, none refused");
  assert.ok((await cloud.lib.library.package({ kind: "person", userId: "bo" }, { itemId: "uc1" })).course, "another account has its own day");
  // a copy of that course brought into a server and published there: still a signed-in account only
  const here = await server({ users: { admin: { name: "Root" } } });
  const admin = { kind: "person", userId: "admin", scopes: ["slates:read", "slates:write"] };
  const made = await here.lib.library.importPackage(admin, { package: pkg, publish: true });
  await assert.rejects(here.lib.library.package({ kind: "visitor" }, { itemId: made.itemId }), { status: 403, code: "sign_in_required" });
});

test("an administrator who brought something in as a draft and asks again to publish it: it is published, not handed back as the draft", async () => {
  const cloud = await cloudWithCourses();
  const slatePkg = buildPackage({ item: { _id: "map1", kind: "slate", slug: "map-map1", title: "Team map", summary: "Who does what", authorName: "Ben", license: "CC-BY-4.0" }, version: { n: 1, content: { kind: "slate", slate: { options: { name: "Team map" }, nodes: [] } } }, origin: "https://app.slatebox.test" });
  const coursePkg = await cloud.lib.library.package({ kind: "visitor" }, { itemId: COURSE_PACK_PREFIX + SECURITY });
  const here = await server({ users: { admin: { name: "Root" }, ana: { name: "Ana" } } });
  const readable = [];
  here.hooks.courseReadable = async (itemId, value) => { readable.push([itemId, value]); };
  const admin = { kind: "person", userId: "admin", scopes: ["slates:read", "slates:write"] };
  for (const pkg of [slatePkg, coursePkg]) {
    const draft = await here.lib.library.importPackage(admin, { package: pkg });
    assert.equal(draft.status, "draft");
    const again = await here.lib.library.importPackage(admin, { package: pkg, publish: true });
    assert.equal(again.itemId, draft.itemId, "the same item");
    assert.equal(again.status, "published");
    assert.equal(again.repeated, true);
    const item = await here.lib.items.findOne({ _id: draft.itemId });
    assert.equal(item.status, "published");
    assert.equal(item.publishedVersion, 1);
    assert.equal(item.draft, undefined);
    assert.equal(item.pendingVersion, undefined);
    assert.ok(await here.lib.versions.findOne({ itemId: draft.itemId, n: 1 }));
    const listed = await here.lib.library.list({ kind: "visitor" }, { kind: pkg.item.kind });
    assert.ok(listed.items.some((entry) => entry.id === draft.itemId), "everyone here sees it");
    assert.ok(await here.lib.events.findOne({ itemId: draft.itemId, type: "published" }), "said in its history");
    // asked a third time: already published, nothing more to do
    assert.equal((await here.lib.library.importPackage(admin, { package: pkg, publish: true })).status, "published");
  }
  const course = await here.lib.items.findOne({ kind: "course", origin: "imported" });
  assert.deepEqual(readable, [[course._id, true]], "the course's slates opened to everyone here");
  // someone else asking to publish their draft is still refused, and their draft stays theirs
  await here.lib.library.importPackage(here.t.person("ana"), { package: slatePkg });
  await assert.rejects(here.lib.library.importPackage(here.t.person("ana"), { package: slatePkg, publish: true }), { status: 403, code: "reviewer_required" });
});

test("a package's drawing that is more than a slate draws at once is left out; its note and the rest come in", async () => {
  const here = await server({ users: { ana: { name: "Ana" } } });
  const slate = { options: { name: "Map" }, nodes: [{ options: { id: "a", text: "kept", svgContent: OVER } }, { options: { id: "b", text: "too", svgContent: UNDER } }] };
  const pkg = buildPackage({ item: { _id: "p-map", kind: "slate", slug: "map", title: "Map", summary: "Who does what", authorName: "Ben", license: "CC-BY-4.0" }, version: { n: 1, content: { kind: "slate", slate } }, origin: "https://app.slatebox.test" });
  const made = await here.lib.library.importPackage(here.t.person("ana"), { package: pkg });
  const { nodes } = (await here.lib.items.findOne({ _id: made.itemId })).draft.slate;
  assert.deepEqual(nodes.map(({ options }) => [options.text, options.svgContent]), [["kept", undefined], ["too", UNDER]]);
});

test("what a package brings is kept as plain values: every slate and deck, not only an infographic", async () => {
  const here = await server({ users: { ana: { name: "Ana" } } });
  const odd = "red;x:y";
  const slate = { options: { name: "Team map; {all}", containerStyle: { backgroundColor: odd } }, nodes: [
    { options: { id: "a", text: odd, backgroundColor: odd, lineColor: "#123456", fontFamily: 'x"}a{b:c', svgContent: '<path d="M0 0h9" fill="url(//elsewhere.example/x)" stroke="red"/>' } },
    { options: { id: "b", text: "kept", backgroundColor: ["red"], fontFamily: "IBM Plex Mono" } },
  ] };
  const deck = { name: "Deck", viewpoints: [], slateJSON: JSON.stringify(slate) };
  for (const [kind, content] of [["slate", { kind: "slate", slate }], ["presentation", { kind: "presentation", slate, deck }]]) {
    const pkg = buildPackage({ item: { _id: `p-${kind}`, kind, slug: `map-${kind}`, title: "Team map", summary: "Who does what", authorName: "Ben", license: "CC-BY-4.0" }, version: { n: 1, content }, origin: "https://app.slatebox.test" });
    const made = await here.lib.library.importPackage(here.t.person("ana"), { package: pkg });
    const { draft } = await here.lib.items.findOne({ _id: made.itemId });
    for (const kept of [draft.slate, ...(draft.deck ? [JSON.parse(draft.deck.slateJSON)] : [])]) {
      const [a, b] = kept.nodes.map((node) => node.options);
      assert.equal(kept.options.name, slate.options.name);
      assert.equal(kept.options.containerStyle.backgroundColor, "#ffffff");
      assert.deepEqual([a.text, a.backgroundColor, a.lineColor, a.fontFamily], [odd, "#ffffff", "#123456", undefined]);
      assert.equal(a.svgContent, '<path d="M0 0h9" stroke="red"/>');
      assert.deepEqual([b.text, b.fontFamily], ["kept", "IBM Plex Mono"]);
    }
    assert.equal(Boolean(draft.deck), kind === "presentation");
  }
});

test("bringing a package in says, once, when pictures or drawings in it could not be kept", async () => {
  const here = await server({ users: { ana: { name: "Ana" } } });
  const cut = `<g id="g">${'<rect width="9" height="9"/>'.repeat(520)}</g>${'<use href="#g"/>'.repeat(520)}`;
  const slate = (svgContent) => ({ options: { name: "Map" }, nodes: [{ options: { id: "a", text: "Kept", svgContent } }, { options: { id: "b", text: "Too", svgContent } }] });
  const large = `data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg">${cut}</svg>`).toString("base64")}`;
  const board = (src) => ({ version: 1, title: "Board", lanes: [{ id: "l", label: "To do" }, { id: "m", label: "Done" }], cards: [{ id: "one", label: "One", laneId: "l", asNote: { text: "One", image: { src, width: 90, height: 90 } } }] });
  const bring = (id, kind, content) => here.lib.library.importPackage(here.t.person("ana"), { package: buildPackage({ item: { _id: id, kind, slug: id, title: "Map", summary: "Who does what", authorName: "Ben", license: "CC-BY-4.0" }, version: { n: 1, content }, origin: "https://app.slatebox.test" }) });
  assert.deepEqual((await bring("p-cut", "slate", { kind: "slate", slate: slate(cut) })).warnings, [LEFT_OUT]);
  const plain = '<path d="M0 0h9"/>';
  assert.deepEqual((await bring("p-deck", "presentation", { kind: "presentation", slate: slate(plain), deck: { name: "Deck", viewpoints: [], slateJSON: JSON.stringify(slate(cut)) } })).warnings, [LEFT_OUT], "the deck's own copy counts");
  assert.equal((await bring("p-whole", "slate", { kind: "slate", slate: slate(plain) })).warnings, undefined);
  const made = await bring("p-board", "component", { kind: "component", workshop: board(large) });
  assert.deepEqual(made.warnings, [LEFT_OUT]);
  const { draft } = await here.lib.items.findOne({ _id: made.itemId });
  assert.deepEqual(draft.workshop.cards.map((card) => [card.label, card.asNote?.text, card.asNote?.image]), [["One", "One", undefined]], "the card stays");
});

// ---- the names of a package's fields ----

// A package as its file reads, with one more field put somewhere in it.
const withField = (pkg, at, name) => {
  const out = JSON.parse(JSON.stringify(pkg))
  Object.defineProperty(at(out), name, { value: { x: 1 }, enumerable: true, configurable: true, writable: true })
  out.digest = canonicalDigest(out)
  return out
}
const NAMES = ['$x', 'a.b', 'a\0b', '__proto__']

const madeAs = (kind, content) => buildPackage({ item: { _id: 'one-' + kind, kind, slug: 'one-' + kind, title: 'One', summary: 'One', authorName: 'Ben', license: 'CC-BY-4.0' }, version: { n: 1, content: { kind, ...content } }, origin: 'https://app.slatebox.test' })
const oneSlate = { options: { name: 'One' }, nodes: [{ options: { id: 'n1', text: 'Goals', width: 90 } }] }
const courseNamed = async (slug) => (await cloudWithCourses()).lib.library.package({ kind: 'visitor' }, { itemId: COURSE_PACK_PREFIX + slug })
const KINDS = {
  slate: [async () => madeAs('slate', { slate: oneSlate }), [(p) => p.content.slate, (p) => p.content.slate.options, (p) => p.content.slate.nodes[0].options]],
  presentation: [async () => madeAs('presentation', { slate: oneSlate, deck: { name: 'One', viewpoints: [{ name: 'a', nodeIds: ['n1'] }] } }), [(p) => p.content.deck.viewpoints[0], (p) => p.content.slate]],
  'smart component': [async () => madeAs('component', { workshop: samplePipeline() }), [(p) => p.content.workshop, (p) => p.content.workshop.cards[0]]],
  course: [() => courseNamed(SECURITY), [(p) => p.course.entry.course, (p) => p.course.entry.steps[0]]],
}
for (const [kind, [make, places]] of Object.entries(KINDS)) {
  test(`a ${kind} package with a field name this server does not store is refused and leaves nothing behind; as it was made it comes in`, async () => {
    const here = await server({ users: { ana: { name: 'Ana' } } })
    const ana = here.t.person('ana')
    const before = here.lib.items.docs.length
    const pkg = await make()
    const looked = JSON.parse(JSON.stringify(pkg))
    looked.item.version = { $x: 0 }
    looked.digest = canonicalDigest(looked)
    for (const [said, one] of [...places.flatMap((at) => NAMES.map((name) => [`${at} ${JSON.stringify(name)}`, withField(pkg, at, name)])), ['item.version', looked]]) {
      const answer = await here.lib.library.importPackage(ana, { package: one }).catch((error) => error)
      assert.deepEqual([answer.status, answer.code], [400, 'invalid_package'], said)
      assert.match(answer.message, /does not store/, said)
    }
    assert.deepEqual([here.lib.items.docs.length, here.lib.versions.docs.length, here.secrets.docs.length], [before, 0, 0])
    assert.equal(here.lib.counters.docs.filter((row) => row.action === 'importPackage').length, 0)
    assert.equal((await here.lib.library.importPackage(ana, { package: pkg })).status, 'draft')
  })
}

test('a course whose ids can\'t name a field is refused before anything of it is kept', async () => {
  const pkg = await courseNamed('accessibility-for-product-teams')
  for (const id of ['$laws', 'laws.x', '__proto__']) {
    const here = await server({ users: { ana: { name: 'Ana' } } })
    const other = JSON.parse(JSON.stringify(pkg), (key, value) => (value === 'laws' ? id : value))
    other.digest = canonicalDigest(other)
    assert.notEqual(other.digest, pkg.digest)
    await assert.rejects(here.lib.library.importPackage(here.t.person('ana'), { package: other }), { status: 400, code: 'invalid_package' }, id)
    assert.deepEqual([here.lib.versions.docs, here.secrets.docs, here.lib.items.docs.filter((row) => row.origin === 'imported')], [[], [], []], id)
  }
  const here = await server({ users: { ana: { name: 'Ana' } } })
  assert.equal((await here.lib.library.importPackage(here.t.person('ana'), { package: pkg })).status, 'draft')
})

test('an imported item is shown, copied and published only with field names this server stores', async () => {
  const here = await server({ users: { admin: { name: 'Root' } } })
  const admin = { kind: 'person', userId: 'admin', scopes: ['slates:read', 'slates:write'] }
  const pkg = buildPackage({ item: { _id: 'old1', kind: 'slate', slug: 'old-old1', title: 'Old', summary: 'Old', authorName: 'Ben', license: 'CC-BY-4.0' }, version: { n: 1, content: { kind: 'slate', slate: { options: { name: 'Old' }, nodes: [{ options: { id: 'n1', text: 'Goals' } }] } } }, origin: 'https://app.slatebox.test' })
  const { itemId } = await here.lib.library.importPackage(admin, { package: pkg })
  assert.ok((await here.lib.library.get(admin, { itemId })).version.content.slate)
  here.lib.items.docs.find((row) => row._id === itemId).draft.slate.nodes[0].options['a.b'] = 1
  for (const run of [() => here.lib.library.get(admin, { itemId }), () => here.lib.library.fork(admin, { itemId }), () => here.lib.library.importPackage(admin, { package: pkg, copy: true }), () => here.lib.library.importPackage(admin, { package: pkg, publish: true })])
    await assert.rejects(run, { code: 'invalid_package' }, String(run))
  assert.equal(here.lib.versions.docs.length, 0)
})

test('a package says whether it was made from a class slate; one from before every package said it is unknown, but for Slatebox\'s own items', async () => {
  const said = (mark, id = 'up1') => {
    const pkg = buildPackage({ item: { _id: id, kind: 'slate', slug: id, title: 'Team map', summary: 'Who does what', authorName: 'Ben', license: 'CC-BY-4.0' }, version: { n: 1, content: { kind: 'slate', slate: { options: { name: 'Team map' }, nodes: [] } } }, origin: 'https://app.slatebox.test', noPictures: mark === 'off' })
    assert.equal(pkg.item.pictureSearch, mark === 'off' ? 'off' : 'on')
    if (mark === 'nothing') {
      delete pkg.item.pictureSearch
      pkg.digest = canonicalDigest(pkg)
    }
    return pkg
  }
  const land = async (pkg, from = 'upload') => {
    const here = await server({ users: { ana: { name: 'Ana' } } })
    if (from !== 'upload') here.hooks.remote = () => ({ package: async () => ({ pkg, source: from }) })
    const made = await here.lib.library.importPackage(here.t.person('ana'), { ...(from === 'upload' ? { package: pkg } : { remote: { itemId: pkg.source.itemId } }), copy: true })
    const copy = await here.t.w.slates.findOne({ shareId: made.copy.shareId })
    return [(await here.lib.items.findOne({ _id: made.itemId })).fromClassSlate, copy.classCopy ?? false]
  }
  assert.deepEqual(await land(said('off')), [true, true])
  assert.deepEqual(await land(said('on')), [false, false])
  assert.deepEqual(await land(said('nothing')), ['unsure', 'unsure'])
  // the ones an image carries were written before; a file somebody sends under such a name is not believed
  assert.deepEqual(await land(said('nothing', 'builtin-map'), 'snapshot'), [false, false])
  assert.deepEqual(await land(said('nothing', 'builtin-map')), ['unsure', 'unsure'])
  assert.deepEqual(await land(said('nothing', 'someones'), 'cloud'), ['unsure', 'unsure'])
})
