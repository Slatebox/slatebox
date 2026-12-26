// Start-up seeding when many servers start at once (a rollout starts 24 on Slatebox Cloud). On 2026-12-08 the
// servers seeded side by side: E11000 duplicate keys in libraryVersions and slateEvents, "[library] courses not
// refreshed", and 15 of 19 built-in courses left pointing at slates that did not exist (one server's share ids
// recorded, another server's slates stored or removed). Covered here:
//   - the lease (server/startup-lease.mjs): one server seeds at a time; the others start without waiting, look again,
//     and skip a build that already seeded successfully;
//   - seeders run side by side without the lease (server/library/seed-insert.mjs): no duplicate-key failure, one
//     version and one event per change;
//   - courses published by servers side by side end whole, and a broken course record is repaired by the next seed;
//   - a slate event row left by a removed slate with the same id is replaced, not reported.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getHeapStatistics } from 'node:v8'
import 'slateboxjs/workshops/behaviour'
import { validateWorkshop } from 'slateboxjs/workshops/model'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { catalogSamples } from 'slateboxjs/workshops/samples'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { bundleBuild, createStartupLease, seedBuild, seedOnce } from '../web/app/server/startup-lease.mjs'
import { seedingOf } from '../web/app/imports/api/common/library-talks/index.mjs'
import { seedBuiltins } from '../web/app/server/library/builtins.mjs'
import { smallSteps } from '../web/app/server/common/memory-room.mjs'
import { insertVersionOnce } from '../web/app/server/library/seed-insert.mjs'
import { COURSE_PACK_PREFIX, seedCoursePack } from '../web/app/server/learn/course-pack.mjs'
import { createCoursePublisher } from '../web/app/server/learn/course-publish.mjs'
import { createLearnKeys } from '../web/app/server/learn/keys.mjs'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import { libraryCollection } from './library-test-stores.mjs'

// A collection whose every call first yields to the other callers, as a database round trip does: servers seeding
// "at once" interleave their reads and writes, which is where the races were.
function racing(collection) {
  const tick = () => new Promise((resolve) => setImmediate(resolve))
  const wrapped = { docs: collection.docs }
  for (const name of ['insertOne', 'findOne', 'countDocuments', 'updateOne', 'deleteOne', 'updateMany', 'deleteMany', 'createIndex', 'replaceOne']) {
    if (typeof collection[name] !== 'function') continue
    wrapped[name] = async (...args) => { await tick(); return collection[name](...args) }
  }
  wrapped.find = (...args) => {
    const cursor = collection.find(...args)
    return { toArray: async () => { await tick(); return cursor.toArray() } }
  }
  return wrapped
}

// replaceOne, which the real driver has and the in-memory store lacks
function withReplace(collection) {
  collection.replaceOne = async (selector, doc) => {
    const index = collection.docs.findIndex((row) => row._id === selector._id)
    if (index < 0) return { matchedCount: 0 }
    collection.docs[index] = structuredClone(doc)
    return { matchedCount: 1 }
  }
  return collection
}

const SERVERS = 24

// ---- the lease --------------------------------------------------------------------------------------------------------

test('the lease: one holder at a time; a dead holder\'s lease expires; release records how the run went', async () => {
  let clock = 1_000
  const locks = libraryCollection()
  const a = createStartupLease({ locks, holder: 'pod-a', now: () => clock, ttlMs: 60_000 })
  const b = createStartupLease({ locks, holder: 'pod-b', now: () => clock, ttlMs: 60_000 })
  assert.equal(await a.acquire('seed'), true)
  assert.equal(await b.acquire('seed'), false, 'held by pod-a')
  assert.equal(await a.acquire('seed'), true, 'the holder may take it again')
  clock += 30_000
  assert.equal(await a.renew('seed'), true)
  clock += 59_000
  assert.equal(await b.acquire('seed'), false, 'renewed, so still held')
  clock += 2_000
  assert.equal(await b.acquire('seed'), true, 'pod-a stopped renewing (it died): the lease expired')
  assert.equal(await a.renew('seed'), false, 'pod-a no longer holds it')
  await b.release('seed', { build: 'x', ok: true })
  const row = await b.read('seed')
  assert.equal(row.holder, null)
  assert.deepEqual(row.done, { build: 'x', ok: true })
  assert.equal(await a.acquire('seed'), true, 'released: free for anyone')
})

test(`${SERVERS} servers start at once: one seeds while the others start; the others skip the build it seeded`, async () => {
  const locks = racing(libraryCollection())
  const stores = { items: racing(libraryCollection()), versions: racing(libraryCollection()), events: racing(libraryCollection()) }
  let n = 0
  let running = 0
  let most = 0
  let runs = 0
  const seed = async () => {
    running += 1; runs += 1
    most = Math.max(most, running)
    try {
      await seedBuiltins({ ...stores, newId: () => 'e' + (n += 1), now: () => Date.parse('2026-12-08T20:18:00Z') })
      return { ok: true }
    } finally { running -= 1 }
  }
  const sleep = () => new Promise((resolve) => setTimeout(resolve, 2))
  const servers = Array.from({ length: SERVERS }, (_, i) => seedOnce({
    lease: createStartupLease({ locks, holder: `pod-${i}` }), name: 'library-seed', build: 'sha-1', seed, retryMs: 2, sleep, renewMs: 5,
  }))
  const firsts = await Promise.all(servers.map((server) => server.first))
  assert.equal(firsts.filter(Boolean).length, 1, 'exactly one server seeds before it serves')
  // the start-up log says why: one seeds, the rest find the lease held (not "another server is seeding" for all)
  const whys = await Promise.all(servers.map((server) => server.why))
  assert.deepEqual([whys.filter((why) => why === 'seeding').length, whys.filter((why) => why === 'held').length], [1, SERVERS - 1])
  const outs = await Promise.all(servers.map((server) => server.settled))
  assert.equal(most, 1, 'never two seeding at once')
  assert.equal(runs, 1, 'the others found the build seeded and skipped it')
  assert.equal(outs.filter((out) => out.ran).length, 1)
  assert.equal(outs.filter((out) => out.skipped === 'seeded').length, SERVERS - 1)
  // one item and one version per catalogue entry, one event each
  assert.equal(stores.items.docs.length, stores.versions.docs.length)
  assert.equal(stores.events.docs.length, stores.items.docs.length)

  // the next build: one server seeds it again (a run per build), and a failed run is tried again by the next server
  let attempts = 0
  const flaky = async () => { attempts += 1; return { ok: attempts > 1 } }
  const next = Array.from({ length: 4 }, (_, i) => seedOnce({
    lease: createStartupLease({ locks, holder: `pod-new-${i}` }), name: 'library-seed', build: 'sha-2', seed: flaky, retryMs: 2, sleep, renewMs: 5,
  }))
  const settled = await Promise.all(next.map((server) => server.settled))
  assert.equal(attempts, 2, 'the first run failed, so a second server ran it; then the rest skipped')
  assert.equal(settled.filter((out) => out.ran).length, 2)
  assert.equal((await locks.findOne({ _id: 'library-seed' })).done.ok, true)

  // a server started after the run is recorded: nothing to seed, and it says so at once
  const late = seedOnce({ lease: createStartupLease({ locks, holder: 'pod-late' }), name: 'library-seed', build: 'sha-2', seed: flaky, retryMs: 2, sleep })
  assert.deepEqual([await late.first, await late.why, (await late.settled).skipped], [false, 'seeded', 'seeded'])
  assert.equal(attempts, 2)
})

test('3D turned on, or off, restarts the same build: one of its servers seeds the library again, so its 3D presentations come and go', async () => {
  const locks = libraryCollection(), sleep = () => new Promise((resolve) => setTimeout(resolve, 2)), seeded = []
  const start = async (on) => {
    const outs = await Promise.all(Array.from({ length: 24 }, (_, i) => seedOnce({
      lease: createStartupLease({ locks, holder: `pod-${on}-${i}-${seeded.length}` }), name: 'library-seed', build: seedingOf('sha-1', on), seed: async () => { seeded.push(on); return { ok: true } }, retryMs: 2, sleep, renewMs: 5,
    }).settled))
    return outs.filter((out) => out.ran).length
  }
  assert.deepEqual([await start(false), await start(false), await start(true), await start(true), await start(false)], [1, 0, 1, 0, 1])
  assert.deepEqual(seeded, [false, true, false])
  const { readFile } = await import('node:fs/promises')
  assert.match(await readFile(new URL('../web/app/server/startup.js', import.meta.url), 'utf8'), /lease, name: 'library-seed', build: seedBuild\(seedingOf\(build\), /)
})

test('a part of the library that a setting turns on is seeded at the next start, with no new build, and taken out when it is off again', async () => {
  const { readFile } = await import('node:fs/promises')
  assert.match(await readFile(new URL('../web/app/server/startup.js', import.meta.url), 'utf8'), /name: 'library-seed', build: seedBuild\(seedingOf\(build\), \{ starters: designStartersOn\(process\.env, Meteor\.settings\) \}\)/)
  assert.equal(seedBuild('sha-1', { starters: false }), 'sha-1', 'off, a run is recorded as it always was')
  const locks = racing(libraryCollection())
  const seeded = []
  const start = async (starters) => (await seedOnce({
    lease: createStartupLease({ locks, holder: 'one-server' }), name: 'library-seed', build: seedBuild('sha-1', { starters }), seed: async () => { seeded.push(starters); return { ok: true } },
  }).settled).ran
  const ran = []
  for (const starters of [false, false, true, true, false]) ran.push(await start(starters))
  assert.deepEqual(ran, [true, false, true, false, true])
  assert.deepEqual(seeded, [false, true, false])
})

test('the start-up log lines keep apart from what the ship\'s seed check fails on, and print the courses verdict it reads', async () => {
  const { readFile } = await import('node:fs/promises')
  const source = await readFile(new URL('../web/app/server/startup.js', import.meta.url), 'utf8')
  assert.ok(!source.includes('another server is seeding'), 'the old line said every server waited on a seeder')
  // slatebox-seed-check.sh: any "[library] seed " line is a failure; info lines must not read like one
  const infos = [...source.matchAll(/console\.log\((['`])(\[library\][^'`]*)\1/g)].map((m) => m[2])
  assert.ok(infos.some((line) => line.startsWith('[library] seeding held by another server')))
  assert.ok(infos.some((line) => line.startsWith('[library] seeding skipped')))
  for (const line of infos) assert.doesNotMatch(line, /\[library\] seed /, line)
  // its verdict parse: "[library] courses whole N/M"
  const verdict = source.match(/console\.log\(`(\[library\] courses whole \$\{have\}\/\$\{want\})/)
  assert.ok(verdict, 'startup.js prints the courses verdict')
  const printed = verdict[1].replace('${have}', '18').replace('${want}', '19') + ' ["builtin-course-x"]'
  assert.deepEqual(printed.match(/\[library\] courses whole ([0-9]+)\/([0-9]+)/).slice(1), ['18', '19'])
})

// ---- seeders side by side, without the lease -------------------------------------------------------------------------

test('built-ins seeded by servers side by side: no duplicate-key failure, one version and one event per change', async () => {
  const stores = { items: racing(libraryCollection()), versions: racing(libraryCollection()), events: racing(libraryCollection()) }
  let n = 0
  const run = (extra = {}) => seedBuiltins({ ...stores, newId: () => 'e' + (n += 1), now: () => Date.parse('2026-12-08T20:18:00Z'), ...extra })
  const first = await Promise.all(Array.from({ length: 8 }, () => run()))
  const items = stores.items.docs.length
  assert.ok(items > 20)
  assert.equal(first.reduce((sum, report) => sum + report.created.length, 0), items, 'each item created by exactly one server')
  assert.equal(stores.versions.docs.length, items)
  assert.equal(stores.events.docs.filter((row) => row.type === 'created').length, items)

  // a changed board: every server sees version 1 and writes version 2; one writes it, the rest find it written
  const reshaped = { ...catalogSamples, budget: () => ({ ...catalogSamples.budget(), title: 'Budget, reshaped' }) }
  await Promise.all(Array.from({ length: 8 }, () => run({ samples: reshaped })))
  const budget = await stores.items.findOne({ _id: 'builtin-budget' })
  assert.deepEqual([budget.publishedVersion, budget.versionCount], [2, 2])
  assert.equal(stores.versions.docs.filter((row) => row.itemId === 'builtin-budget').length, 2)
  assert.equal(stores.events.docs.filter((row) => row.itemId === 'builtin-budget' && row.type === 'approved').length, 1)
})

test('a first start gives back what the items before took ahead of every version it writes, and waits for it', async () => {
  const versions = libraryCollection()
  const said = []
  const room = async () => { said.push(`asked with ${versions.docs.length}`); await new Promise((resolve) => setImmediate(resolve)); said.push(`given with ${versions.docs.length}`) }
  for (const n of [1, 2]) await insertVersionOnce(versions, { _id: `i:${n}`, contentHash: 'aa' }, { room })
  assert.deepEqual(said, ['asked with 0', 'given with 0', 'asked with 1', 'given with 1'])
})

test('small steps: collected at first and each time the app has grown by so much since, not in between', async () => {
  let heap = 300, collected = 0
  const keepSmall = smallSteps({ grown: 32, heap: () => heap, collect: async () => { collected += 1; heap = 290 } })
  const after = async (grew) => { heap += grew; return keepSmall() }
  assert.deepEqual([await after(0), await after(10), await after(21), await after(1), await after(31), await after(200)], [true, false, false, true, false, true])
  assert.equal(collected, 3)
  // the real one: 80 MB let go of is gone when the promise keeps
  let held = Array.from({ length: 80 }, () => new Array(131072).fill(0.5))
  const real = smallSteps({ grown: 1 }), used = () => getHeapStatistics().used_heap_size
  const full = used()
  assert.equal(held.length, 80)
  held = null
  assert.equal(await real(), true)
  assert.ok(full - used() > 60 * 1024 * 1024, `${Math.round((full - used()) / 1048576)} MB given back`)
})

test('a version another server wrote with other content is left as it is, and reported', async () => {
  const versions = libraryCollection()
  assert.equal(await insertVersionOnce(versions, { _id: 'i:2', contentHash: 'aa' }), true)
  assert.equal(await insertVersionOnce(versions, { _id: 'i:2', contentHash: 'aa' }), false, 'the same version: nothing to do')
  await assert.rejects(insertVersionOnce(versions, { _id: 'i:2', contentHash: 'bb' }), { code: 'version_raced' })
  assert.equal(versions.docs[0].contentHash, 'aa')
})

// ---- courses ----------------------------------------------------------------------------------------------------------

const COURSES = ['check-before-you-share', 'security-awareness'].map((slug) => LIBRARY_COURSES.find((entry) => entry.slug === slug))

function courseWorld({ race = true } = {}) {
  const wrap = race ? racing : (c) => c
  const now = () => Date.parse('2026-12-08T20:18:00Z')
  const store = () => wrap(withReplace(libraryCollection()))
  const shared = {
    slates: store(), events: store(), access: store(), presentations: store(), keys: store(),
    items: store(), versions: store(), libraryEvents: store(), secrets: store(),
  }
  const eventErrors = []
  let id = 0
  // each server has its own publisher (its own share ids), over the one database
  const server = (name) => {
    const saveCore = createSlateSaveCore({ slates: shared.slates, events: shared.events, now, onEventError: (error, row) => eventErrors.push([row._id, error.message]) })
    let share = 0; let key = 0
    const publisher = createCoursePublisher({
      saveCore, slates: shared.slates, access: shared.access, presentations: shared.presentations, keys: createLearnKeys({ collection: shared.keys, now }),
      generateShareId: async () => `${name}s${share += 1}`, applyPlan: applyPlanToJSON, validate: validateWorkshop, newKey: () => `${name}k${key += 1}`, now,
    })
    const seed = () => seedCoursePack({
      items: shared.items, versions: shared.versions, events: shared.libraryEvents, secrets: shared.secrets,
      newId: () => `${name}e${id += 1}`, now, courses: COURSES, publisher,
    })
    return { publisher, seed }
  }
  return { shared, server, eventErrors }
}

async function brokenRecords(w, publisher) {
  const out = {}
  for (const item of w.shared.items.docs) {
    const version = w.shared.versions.docs.find((row) => row.itemId === item._id && row.n === item.publishedVersion)
    const problems = await publisher.problemsOf(version?.compiled)
    if (problems.length) out[item._id] = problems
  }
  return out
}

test('courses published by servers side by side: every course ends whole, at most one more seed later', async () => {
  const w = courseWorld()
  const servers = Array.from({ length: 6 }, (_, i) => w.server(`p${i}`))
  const reports = await Promise.all(servers.map((s) => s.seed()))
  const created = reports.reduce((sum, report) => sum + report.created.length, 0)
  assert.equal(created, COURSES.length, 'each course item created once')
  const failed = reports.flatMap((report) => report.failed)
  // a server that lost a race reports it (the lease's next server seeds again); one more seed leaves everything whole
  if (failed.length || Object.keys(await brokenRecords(w, servers[0].publisher)).length) await servers[0].seed()
  assert.deepEqual(await brokenRecords(w, servers[0].publisher), {}, 'every published version names slates that are stored, on the share ids it records')
  for (const entry of COURSES) {
    const itemId = COURSE_PACK_PREFIX + entry.slug
    assert.equal(w.shared.versions.docs.filter((row) => row.itemId === itemId).length, 1, `${entry.slug}: one version`)
  }
  assert.deepEqual(w.eventErrors, [], 'no slate event lost')
})

test('a course record broken the way PROD was (slate gone, or another share id) is repaired by the next seed, same version', async () => {
  const w = courseWorld({ race: false })
  const { publisher, seed } = w.server('one')
  await seed()
  const [gone, moved] = COURSES.map((entry) => COURSE_PACK_PREFIX + entry.slug)
  const versionOf = (itemId) => w.shared.versions.docs.find((row) => row.itemId === itemId)
  // (1) the slate a version names was removed by a publish that failed on another server
  const goneRoot = versionOf(gone).compiled.rootSlateId
  w.shared.slates.docs.splice(w.shared.slates.docs.findIndex((row) => row._id === goneRoot), 1)
  // (2) the version records share ids another server picked; the stored slate has its own
  const record = versionOf(moved).compiled
  record.root = 'otherServerShare'
  for (const ref of Object.values(record.slates)) ref.shareId = 'otherServerShare'
  assert.deepEqual(Object.keys(await brokenRecords(w, publisher)).sort(), [gone, moved].sort())

  const report = await seed()
  assert.deepEqual(report.repaired.map((row) => row.id).sort(), [gone, moved].sort())
  assert.deepEqual(report.failed, [])
  assert.deepEqual(await brokenRecords(w, publisher), {}, 'whole again')
  for (const itemId of [gone, moved]) {
    const item = await w.shared.items.findOne({ _id: itemId })
    assert.equal(item.publishedVersion, 1, 'repaired in place: no new version')
    const version = versionOf(itemId)
    const tour = await w.shared.presentations.findOne({ _id: version.compiled.presentationId })
    assert.equal(tour.slateShareId, version.compiled.root, 'the tour plays the recorded root')
  }
  assert.deepEqual(w.eventErrors, [], 'remade slates take their event rows over from the removed ones')
  const again = await seed()
  assert.deepEqual([again.repaired.length, again.unchanged.length], [0, COURSES.length], 'a whole record is left alone')
  assert.deepEqual(again.whole, { have: COURSES.length, want: COURSES.length, broken: [] })
})

test('the courses verdict: every seeded course read back whole, and a record the repair cannot see is counted broken', async () => {
  const w = courseWorld({ race: false })
  const { seed } = w.server('one')
  const first = await seed()
  assert.deepEqual(first.whole, { have: COURSES.length, want: COURSES.length, broken: [] }, 'just published: whole')
  // a published version with no compiled record (the repair needs one to rebuild): left as it is, and reported
  const [lost] = COURSES.map((entry) => COURSE_PACK_PREFIX + entry.slug)
  delete w.shared.versions.docs.find((row) => row.itemId === lost).compiled
  const report = await seed()
  assert.deepEqual(report.repaired, [])
  assert.deepEqual(report.whole, { have: COURSES.length - 1, want: COURSES.length, broken: [lost] })
  // without a publisher (a seed that publishes no slates) there is no verdict
  const plain = await seedCoursePack({ items: libraryCollection(), versions: libraryCollection(), events: libraryCollection(), secrets: libraryCollection(), newId: () => 'x' + Math.random(), courses: COURSES })
  assert.equal(plain.whole, undefined)
})

// ---- slate events ------------------------------------------------------------------------------------------------------

test('a slate made again under a removed slate\'s id takes over its event row instead of failing to log', async () => {
  const slates = libraryCollection(); const events = withReplace(libraryCollection())
  const errors = []
  let clock = 0
  const core = createSlateSaveCore({ slates, events, now: () => (clock += 1), onEventError: (error, row) => errors.push(row._id) })
  await core.create({ row: { _id: 'crs1', shareId: 'a', nodes: [], options: {} }, actor: { kind: 'system' }, source: 'course' })
  await slates.deleteMany({ _id: 'crs1' })
  const made = await core.create({ row: { _id: 'crs1', shareId: 'b', nodes: [], options: {} }, actor: { kind: 'system' }, source: 'course' })
  assert.equal(made.created, true)
  assert.deepEqual(errors, [])
  assert.equal(events.docs.length, 1)
  assert.equal(events.docs[0]._id, 'crs1:1')
  assert.equal(events.docs[0].at, made.slate.lastSaved ?? events.docs[0].at)
  assert.ok(events.docs[0].at > 1, 'the row is the new slate\'s')
})

test('the build is the same on every server of one image (no .git in the image) and changes with the next image', () => {
  const image = (size, mtimeMs) => (path) => {
    assert.equal(path, '/opt/bundle/bundle/programs/server/app/app.js')
    return { size, mtimeMs }
  }
  const serverDir = '/opt/bundle/bundle/programs/server'
  const podA = bundleBuild({ env: { HOSTNAME: 'pod-a' }, serverDir, statSync: image(80439875, 1765224600000.4) })
  const podB = bundleBuild({ env: { HOSTNAME: 'pod-b' }, serverDir, statSync: image(80439875, 1765224600000.4) })
  assert.ok(podA)
  assert.equal(podA, podB, 'two servers of one image share the build, so the second skips a seeded build')
  assert.notEqual(bundleBuild({ serverDir, statSync: image(80440001, 1765300000000) }), podA, 'the next image is a new build')
  assert.equal(bundleBuild({ env: { SLATEBOX_BUILD: 'v2.17.13' }, serverDir, statSync: image(1, 1) }), 'v2.17.13')
  const missing = () => { throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' }) }
  assert.equal(bundleBuild({ serverDir, statSync: missing, commit: 'abc123' }), 'abc123')
  assert.equal(bundleBuild({ serverDir, statSync: missing }), null)
})
