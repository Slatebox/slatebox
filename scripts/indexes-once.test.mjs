// Indexes made once per build, sweeps run once per period (2026-12-11 posture audit, speed P1-7 and P2-1). Before,
// every server sent every createIndex at every start (about 10,000 for a 24-server rollout) and raced to build a
// changed spec; six hourly sweeps ran on all 24 servers. Covered here:
//   - ensureIndexes (server/indexes/ensure.mjs): makes only the missing indexes, keeps one whose keys exist under any
//     name, reports one whose options differ without touching it, drops the index a spec `replaces`, reports a
//     failure and goes on;
//   - ensureIndexesOnce under the start-up lease: of 24 servers starting at once one makes the indexes, the others
//     send no createIndex at all; the next start of the same build sends none; a changed spec runs again;
//   - the declared specs are well formed, named uniquely, and the start runs them (startup.js);
//   - singleton (server/startup-lease.mjs createSingleton): one run per period across servers, a dead server's
//     period moves to another, a failure is logged and never stops the timer; the six sweeps use it.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createSingleton, createStartupLease } from '../web/app/server/startup-lease.mjs'
import { ensureIndexes, ensureIndexesOnce, specsHash, toSpec, defaultName } from '../web/app/server/indexes/ensure.mjs'
import { ALL_INDEXES, INDEX_GROUPS } from '../web/app/server/indexes/all.mjs'
import { libraryCollection } from './library-test-stores.mjs'
import RECIPE_INDEXES from '../enterprise/server/indexes/recipes.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const quiet = { info() {}, warn() {} }

/** A database of index lists: collection(name) → { indexes, createIndex, dropIndex }, counting the calls. */
function fakeDb(existing = {}) {
  const calls = { createIndex: 0, dropIndex: 0, indexes: 0 }
  const lists = {}
  const listOf = (name) => {
    lists[name] ??= existing[name] === 'missing' ? null : [{ key: { _id: 1 }, name: '_id_' }, ...(existing[name] || [])]
    return lists[name]
  }
  const collection = (name) => ({
    indexes: async () => {
      calls.indexes += 1
      await new Promise((resolve) => setImmediate(resolve))
      const list = listOf(name)
      if (!list) throw Object.assign(new Error('ns does not exist'), { codeName: 'NamespaceNotFound', code: 26 })
      return list.map((index) => ({ ...index }))
    },
    createIndex: async (key, options) => {
      calls.createIndex += 1
      await new Promise((resolve) => setImmediate(resolve))
      lists[name] = listOf(name) || [{ key: { _id: 1 }, name: '_id_' }]
      lists[name].push({ key, ...options })
      return options.name
    },
    dropIndex: async (indexName) => {
      calls.dropIndex += 1
      lists[name] = listOf(name).filter((index) => index.name !== indexName)
    },
  })
  return { collection, calls, lists }
}

test('ensureIndexes makes only the missing ones, one call each, named', async () => {
  const db = fakeDb({ comments: 'missing', slates: [{ key: { shareId: 1 }, name: 'shareId_1', unique: false }] })
  const specs = [
    ['slates', { shareId: 1 }, { name: 'launch_shareId' }],
    ['comments', { slateId: 1, timestamp: -1 }, { name: 'launch_slate_comments' }],
    ['projects', { rootId: 1 }],
  ]
  const report = await ensureIndexes({ collection: db.collection, specs, log: quiet })
  assert.deepEqual(report.made, ['comments.launch_slate_comments', 'projects.rootId_1'])
  assert.deepEqual(report.kept, ['slates.launch_shareId'], 'Cloud\'s shareId_1 (unique: false) is the same index')
  assert.equal(report.created, 2)
  assert.equal(db.calls.createIndex, 2)
  assert.deepEqual(db.lists.projects.at(-1), { key: { rootId: 1 }, name: 'rootId_1' }, 'MongoDB\'s default name, given explicitly')
  // again: nothing to make
  const again = await ensureIndexes({ collection: db.collection, specs, log: quiet })
  assert.equal(again.created, 0)
  assert.equal(db.calls.createIndex, 2)
})

test('an index with other options is reported and left alone; a replaced one is dropped first; a failure goes on', async () => {
  const db = fakeDb({
    slateApiTokens: [{ key: { tokenHash: 1 }, name: 'tokenHash_1' }],
    projects: [{ key: { rootId: 1, 'managedBy.key': 1 }, name: 'rootId_1_managedBy.key_1' }],
  })
  const failing = (name) => (name === 'feedback' ? { ...db.collection(name), createIndex: async () => { throw new Error('boom') } } : db.collection(name))
  const report = await ensureIndexes({
    collection: failing,
    log: quiet,
    specs: [
      ['slateApiTokens', { tokenHash: 1 }, { unique: true }],
      ['projects', { rootId: 1, 'managedBy.key': 1 }, { unique: true, name: 'one_managed_folder_per_key', replaces: ['rootId_1_managedBy.key_1'] }],
      ['feedback', { userId: 1 }],
      ['slateTrash', { purgeAt: 1 }],
    ],
  })
  assert.deepEqual(report.differs, ['slateApiTokens.tokenHash_1'], 'not unique live: said, never dropped behind anyone\'s back')
  assert.deepEqual(report.dropped, ['projects.rootId_1_managedBy.key_1'])
  assert.ok(report.made.includes('projects.one_managed_folder_per_key'))
  assert.deepEqual(db.lists.projects.at(-1), { key: { rootId: 1, 'managedBy.key': 1 }, unique: true, name: 'one_managed_folder_per_key' }, '`replaces` is not sent to MongoDB')
  assert.deepEqual(report.failed.map((f) => f.name), ['feedback.userId_1'])
  assert.ok(report.made.includes('slateTrash.purgeAt_1'), 'the rest is still made')
  // the replaced index is gone: the next run drops nothing
  const again = await ensureIndexes({ collection: db.collection, log: quiet, specs: [['projects', { rootId: 1, 'managedBy.key': 1 }, { unique: true, name: 'one_managed_folder_per_key', replaces: ['rootId_1_managedBy.key_1'] }]] })
  assert.deepEqual(again.dropped, [])
  assert.deepEqual(again.kept, ['projects.one_managed_folder_per_key'])
})

test('a key order difference is a different index', async () => {
  const db = fakeDb({ messages: [{ key: { type: 1, userId: 1, timestamp: -1 }, name: 'other_order' }] })
  const report = await ensureIndexes({ collection: db.collection, log: quiet, specs: [['messages', { userId: 1, type: 1, timestamp: -1 }, { name: 'launch_own_messages' }]] })
  assert.deepEqual(report.made, ['messages.launch_own_messages'])
})

test('of 24 servers starting at once, one makes the indexes and the others send no createIndex', async () => {
  const locks = libraryCollection()
  const db = fakeDb()
  const sleep = () => new Promise((resolve) => setImmediate(resolve))
  const runs = Array.from({ length: 24 }, (_, i) => ensureIndexesOnce({
    lease: createStartupLease({ locks, holder: `pod-${i}` }), build: 'build-1', specs: ALL_INDEXES, collection: db.collection, log: quiet, retryMs: 1, sleep, renewMs: 1_000_000,
  }))
  const whys = await Promise.all(runs.map((run) => run.why))
  assert.equal(whys.filter((why) => why === 'seeding').length, 1)
  const settled = await Promise.all(runs.map((run) => run.settled))
  assert.equal(settled.filter((out) => out.ran).length, 1)
  assert.equal(db.calls.createIndex, ALL_INDEXES.length, 'createIndex calls per rollout ≤ 1 × specs')
  const ran = settled.find((out) => out.ran)
  assert.equal(ran.ok, true)
  assert.equal(ran.report.made.length, ALL_INDEXES.length)
  assert.ok(settled.filter((out) => !out.ran).every((out) => out.skipped === 'seeded'))

  // the next server of the same build: nothing, not even a list of indexes
  const listed = db.calls.indexes
  const late = ensureIndexesOnce({ lease: createStartupLease({ locks, holder: 'pod-late' }), build: 'build-1', specs: ALL_INDEXES, collection: db.collection, log: quiet })
  assert.equal(await late.why, 'seeded')
  assert.equal(db.calls.indexes, listed)

  // a changed spec (same build) runs once more and makes only the new index
  const changed = [...ALL_INDEXES, ['slates', { orgId: 1, lastSaved: -1 }]]
  const next = ensureIndexesOnce({ lease: createStartupLease({ locks, holder: 'pod-next' }), build: 'build-1', specs: changed, collection: db.collection, log: quiet })
  assert.equal(await next.why, 'seeding')
  const out = await next.settled
  assert.deepEqual(out.report.made, ['slates.orgId_1_lastSaved_-1'])
  assert.equal(db.calls.createIndex, ALL_INDEXES.length + 1)
})

test('a failed run is run again by the next server; the run logs one "ensured" line', async () => {
  const locks = libraryCollection()
  const db = fakeDb()
  let broken = true
  const flaky = (name) => (broken && name === 'feedback' ? { ...db.collection(name), createIndex: async () => { throw new Error('boom') } } : db.collection(name))
  const lines = []
  const log = { info: (line) => lines.push(line), warn: (line) => lines.push(line) }
  const first = ensureIndexesOnce({ lease: createStartupLease({ locks, holder: 'pod-a' }), build: 'b', specs: ALL_INDEXES, collection: flaky, log })
  const one = await first.settled
  assert.equal(one.ok, false)
  assert.ok(lines.some((line) => line.startsWith('[indexes] failed feedback.')), 'the ship\'s seed check can grep "[indexes] failed"')
  assert.equal(lines.filter((line) => line.startsWith('[indexes] ensured')).length, 1)
  assert.match(lines.find((line) => line.startsWith('[indexes] ensured')), /^\[indexes\] ensured \d+ in \d+ ms/)
  broken = false
  const second = ensureIndexesOnce({ lease: createStartupLease({ locks, holder: 'pod-b' }), build: 'b', specs: ALL_INDEXES, collection: flaky, log })
  assert.equal(await second.why, 'seeding')
  const two = await second.settled
  assert.equal(two.ok, true)
  assert.deepEqual(two.report.made.map((name) => name.split('.')[0]), ALL_INDEXES.map(toSpec).filter((spec) => spec.collection === 'feedback').map(() => 'feedback'))
})

test('the recipes\' indexes are their own group under their own lease: well formed, made once, apart from the rest', async () => {
  const specs = RECIPE_INDEXES.map(toSpec)
  assert.equal(specs.length, 28, 'the 28 createIndex calls recipes/store.mjs made at every start')
  const keys = specs.map((spec) => `${spec.collection}:${JSON.stringify(Object.entries(spec.key))}`)
  assert.equal(new Set(keys).size, keys.length)
  assert.ok(specs.every((spec) => spec.collection.startsWith('recipe')))
  assert.deepEqual(specs.find((spec) => spec.collection === 'recipeCards' && spec.options.unique)?.key, { instanceId: 1, key: 1 })
  assert.equal(specs.find((spec) => spec.collection === 'recipeRuns' && spec.key.finishedAt)?.options.expireAfterSeconds, 90 * 86400)
  const locks = libraryCollection()
  const db = fakeDb()
  const sleep = () => new Promise((resolve) => setImmediate(resolve))
  const all = ensureIndexesOnce({ lease: createStartupLease({ locks, holder: 'pod-a' }), build: 'b', specs: ALL_INDEXES, collection: db.collection, log: quiet })
  await all.settled
  const lines = []
  const runs = Array.from({ length: 3 }, (_, i) => ensureIndexesOnce({ lease: createStartupLease({ locks, holder: `pod-${i}` }), build: 'b', name: 'recipe-indexes', specs: RECIPE_INDEXES, collection: db.collection, log: { info: (line) => lines.push(line), warn: () => {} }, retryMs: 1, sleep, renewMs: 1_000_000 }))
  assert.equal((await Promise.all(runs.map((run) => run.why))).filter((why) => why === 'seeding').length, 1, 'the main group being done does not skip the recipes')
  await Promise.all(runs.map((run) => run.settled))
  assert.equal(db.calls.createIndex, ALL_INDEXES.length + RECIPE_INDEXES.length)
  assert.ok(lines.every((line) => !line.startsWith('[indexes] ensured')), 'the ship reads one "[indexes] ensured" line per build')
  assert.ok(lines.some((line) => line.startsWith('[indexes] recipe-indexes ensured 28')))
})

test('slateSnapshots keeps 3 rolling days (TTL 259200 s) and its compound index, declared, not made only on an empty collection', () => {
  const specs = ALL_INDEXES.map(toSpec)
  const ttl = specs.filter((spec) => spec.collection === 'slateSnapshots' && spec.options.expireAfterSeconds !== undefined)
  assert.deepEqual(ttl.map((spec) => [spec.key, spec.options.expireAfterSeconds]), [[{ created: 1 }, 259200]])
  assert.ok(specs.some((spec) => spec.collection === 'slateSnapshots' && JSON.stringify(spec.key) === JSON.stringify({ slateId: 1, userId: 1, created: 1 })))
  // cachedImages: declared by address, and no TTL (a poster a saved note names lives there on a server with no file store)
  const cached = specs.filter((spec) => spec.collection === 'cachedImages')
  assert.deepEqual(cached.map((spec) => [spec.key, spec.options.expireAfterSeconds]), [[{ url: 1, created: 1 }, undefined]])
  const bootstrap = read('web/app/server/bootstrap/all.js')
  assert.doesNotMatch(bootstrap, /SlateSnapshots|CachedImages/)
})

test('the declared specs are well formed, uniquely named, and hash stably', () => {
  const specs = ALL_INDEXES.map(toSpec)
  const names = specs.map((spec) => `${spec.collection}.${spec.name}`)
  assert.equal(new Set(names).size, names.length, 'no two specs share a name in one collection')
  const keys = specs.map((spec) => `${spec.collection}:${JSON.stringify(Object.entries(spec.key))}`)
  assert.equal(new Set(keys).size, keys.length, 'no two specs share a key in one collection')
  for (const spec of specs) {
    for (const dir of Object.values(spec.key)) assert.ok(dir === 1 || dir === -1 || dir === 'text', `${spec.collection}.${spec.name}`)
    assert.ok(!('replaces' in spec.options))
  }
  assert.equal(defaultName({ a: 1, 'b.c': -1 }), 'a_1_b.c_-1')
  assert.equal(specsHash(ALL_INDEXES), specsHash([...ALL_INDEXES]))
  assert.notEqual(specsHash(ALL_INDEXES), specsHash(ALL_INDEXES.slice(1)))
  assert.notEqual(specsHash([['a', { x: 1 }]]), specsHash([['a', { x: -1 }]]))
  assert.notEqual(specsHash([['a', { x: 1 }]]), specsHash([['a', { x: 1 }, { unique: true }]]))
  assert.deepEqual(Object.keys(INDEX_GROUPS), ['launch', 'publications', 'projects', 'slateApi', 'sweeps', 'learn', 'startup', 'slates', 'messages', 'email', 'repoMaps', 'accounts', 'roster', 'installs', 'shapes', 'designs', 'sound', 'imports', 'sharedLinks', 'growth'])
  assert.throws(() => toSpec(['slates', {}]), /needs a collection and a key/)
})

test('the start makes the declared indexes under the lease, beside the start', () => {
  const startup = read('web/app/server/startup.js')
  assert.match(startup, /import \{ ensureDeclaredIndexes \} from '\.\/indexes\/meteor'/)
  assert.match(startup, /\n  ensureDeclaredIndexes\(\)\n/)
  assert.doesNotMatch(startup, /ensureLaunchIndexes|Projects\.rawCollection\(\)\.createIndex|SlateOperationRuns\.rawCollection\(\)\.createIndex/)
  const meteor = read('web/app/server/indexes/meteor.js')
  assert.match(meteor, /createStartupLease\(\{ locks: db\.collection\('startupLeases'\), holder, gone: goneHere\(\) \}\)/)
  assert.match(meteor, /export function ensureDeclaredIndexes\(\{ name = 'indexes', specs = ALL_INDEXES \} = \{\}\)/)
  assert.match(meteor, /ensureIndexesOnce\(\{ lease, build, name, specs, collection: \(collectionName\) => db\.collection\(collectionName\) \}\)/)
  // Learn and the recipes no longer make their own indexes at every start (speed P2-1, 2026-12-14)
  assert.doesNotMatch(read('web/app/server/learn/meteor.js'), /rawCollection\(\)\.createIndex/)
  assert.doesNotMatch(read('enterprise/server/recipes/store.mjs'), /createIndex/)
  assert.match(read('enterprise/server/recipes/meteor.js'), /ensureDeclaredIndexes\(\{ name: 'recipe-indexes', specs: RECIPE_INDEXES \}\)/)
  // the sweeps' collections no longer make their own indexes at every start
  assert.doesNotMatch(read('web/app/server/trash/meteor.js'), /createIndex/)
  assert.doesNotMatch(read('web/app/server/upload-removal.js'), /createIndex/)
  assert.doesNotMatch(read('web/app/server/team-export/meteor.js'), /createIndex/)
  assert.doesNotMatch(read('web/app/server/feedback/meteor.js'), /createIndex/)
})

// ---- singleton ---------------------------------------------------------------------------------------------------------

function timers() {
  const made = []
  return {
    made,
    setTimeout: (fn, ms) => { const t = { fn, ms, kind: 'once', live: true }; made.push(t); return t },
    setInterval: (fn, ms) => { const t = { fn, ms, kind: 'every', live: true }; made.push(t); return t },
    clearTimeout: (t) => { t.live = false },
    clearInterval: (t) => { t.live = false },
  }
}

test('singleton: one run per period across 24 servers; a dead server\'s period moves to another', async () => {
  let clock = 1_000_000
  const locks = libraryCollection()
  const HOUR = 3_600_000
  let runs = 0
  const servers = Array.from({ length: 24 }, (_, i) => createSingleton({ locks, holder: `pod-${i}`, now: () => clock, ...timers() }))
  const sweeps = servers.map((server) => server.singleton('trash.sweep', HOUR, async () => { runs += 1 }))
  // every server's timer fires at about the same time
  let ran = await Promise.all(sweeps.map((sweep) => sweep.tick()))
  assert.equal(ran.filter(Boolean).length, 1)
  assert.equal(runs, 1)
  clock += HOUR / 2
  ran = await Promise.all(sweeps.map((sweep) => sweep.tick()))
  assert.equal(runs, 1, 'half an hour later: nobody')
  clock += HOUR / 2
  ran = await Promise.all(sweeps.slice(3).map((sweep) => sweep.tick()))
  assert.equal(runs, 2, 'pods 0-2 died: the next hour runs on another server, once')
  assert.equal(ran.filter(Boolean).length, 1)
  // another name is its own period
  assert.equal(await servers[5].singleton('feedback.sweep', HOUR, async () => {}).tick(), true)
})

test('singleton: timers as asked, a failure logged and the next period runs again, stop clears both', async () => {
  let clock = 0
  const t = timers()
  const logged = []
  const { singleton } = createSingleton({ locks: libraryCollection(), holder: 'pod-a', now: () => clock, log: (name, error) => logged.push([name, error.message]), ...t })
  let calls = 0
  const handle = singleton('uploads.removal', 1000, async () => { calls += 1; if (calls === 1) throw new Error('store down') }, { firstAfterMs: 120 })
  assert.deepEqual(t.made.map(({ kind, ms }) => [kind, ms]), [['once', 120], ['every', 1000]])
  assert.equal(await handle.tick(), false)
  assert.deepEqual(logged, [['uploads.removal', 'store down']])
  clock += 1000
  assert.equal(await handle.tick(), true)
  assert.equal(calls, 2)
  handle.stop()
  assert.ok(t.made.every((timer) => !timer.live))
  // no first run unless asked
  const plain = timers()
  createSingleton({ locks: libraryCollection(), holder: 'pod-b', ...plain }).singleton('x', 10, async () => {})
  assert.deepEqual(plain.made.map(({ kind }) => kind), ['every'])
  assert.throws(() => singleton('', 10, () => {}), /needs a name/)
})

test('the six sweeps run through singleton, never on every server', () => {
  const sweeps = {
    'web/app/server/projects/meteor.js': "singleton('projects.starterSweep', 3600000,",
    'web/app/server/trash/meteor.js': "singleton('trash.sweep', PURGE_LEASE_MS, sweepSoon, { firstAfterMs: 5 * 60 * 1000 })",
    'web/app/server/team-export/meteor.js': "singleton('teamImports.purge', 60 * 60 * 1000, purge, { firstAfterMs: 60 * 1000 })",
    'web/app/server/upload-removal.js': "singleton('uploads.removal', 60 * 60 * 1000, sweepSoon, { firstAfterMs: 2 * 60 * 1000 })",
    'web/app/server/feedback/meteor.js': "singleton('feedback.sweep', DAY_MS, sweep, { firstAfterMs: 15 * 60 * 1000 })",
    'web/app/server/education/meteor.js': "singleton('education.yearlySweep', 3600_000,",
  }
  for (const [file, call] of Object.entries(sweeps)) {
    const text = read(file)
    assert.ok(text.includes(call), `${file}: ${call}`)
    assert.doesNotMatch(text, /Meteor\.setInterval\(/, file)
    assert.match(text, /import \{ singleton \} from '\.\.?\/singleton'/, file)
  }
  const meteor = read('web/app/server/singleton.js')
  assert.match(meteor, /db\.collection\('startupLeases'\)/)
  assert.match(meteor, /setInterval: Meteor\.setInterval/)
})
