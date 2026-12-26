// The first start fills the library, and a small server can be ended in the middle of it (1 GB of memory: the system
// stops the app). The next start carries on: whatever write was the last one, the library ends as an undisturbed start
// leaves it, with nothing twice and nothing missing.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import 'slateboxjs/workshops/behaviour'
import { validateWorkshop } from 'slateboxjs/workshops/model'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { catalog } from 'slateboxjs/catalog'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { CATALOG_DECKS } from '../web/app/imports/api/common/library-decks/index.mjs'
import { LIBRARY_INFOGRAPHICS } from '../web/app/imports/api/common/library-infographics/index.mjs'
import { LIBRARY_SLATES } from '../web/app/imports/api/common/library-slates/index.mjs'
import { RECIPE_TEMPLATES } from '../web/app/imports/api/common/recipe-templates.mjs'
import { SECURITY_TEMPLATES } from '../web/app/imports/api/common/security/templates.mjs'
import { seedBuiltins, seedRecipeBuiltins } from '../web/app/server/library/builtins.mjs'
import { seedCatalogDecks } from '../web/app/server/library/catalog-decks.mjs'
import { seedInfographicShowcase } from '../web/app/server/library/infographic-showcase.mjs'
import { versionToWrite } from '../web/app/server/library/seed-insert.mjs'
import { seedSecurityTemplates } from '../web/app/server/library/security-pack.mjs'
import { showcasePresentations } from '../web/app/server/library/showcase/presentations.mjs'
import { seedShowcase } from '../web/app/server/library/showcase.mjs'
import { seedLibrarySlates } from '../web/app/server/library/slate-pack.mjs'
import { seedCoursePack } from '../web/app/server/learn/course-pack.mjs'
import { createCoursePublisher } from '../web/app/server/learn/course-publish.mjs'
import { createLearnKeys } from '../web/app/server/learn/keys.mjs'
import { createStartupLease, goneHere, runs, seedOnce } from '../web/app/server/startup-lease.mjs'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import { libraryCollection } from './library-test-stores.mjs'

const WRITES = ['insertOne', 'updateOne', 'updateMany', 'deleteOne', 'deleteMany', 'replaceOne']
const READS = ['findOne', 'countDocuments', 'createIndex']
const now = () => Date.parse('2026-12-26T00:00:00Z')

function store() {
  const collection = libraryCollection()
  collection.replaceOne = async ({ _id }, doc) => {
    const index = collection.docs.findIndex((row) => row._id === _id)
    if (index >= 0) collection.docs[index] = structuredClone(doc)
    return { matchedCount: index < 0 ? 0 : 1 }
  }
  return collection
}

/** One server's hold on the stores: it dies when it is about to make write number `last + 1`, and does nothing after. */
function server(stores, last = Infinity) {
  const life = { writes: 0, dead: false }
  const alive = () => { if (life.dead) throw new Error('killed') }
  const held = {}
  for (const [name, collection] of Object.entries(stores)) {
    const own = { docs: collection.docs }
    for (const method of READS) own[method] = async (...args) => { alive(); return collection[method](...args) }
    for (const method of WRITES) {
      own[method] = async (...args) => {
        alive()
        if (life.writes >= last) life.dead = true
        alive()
        life.writes += 1
        return collection[method](...args)
      }
    }
    own.find = (...args) => ({ toArray: async () => { alive(); return collection.find(...args).toArray() } })
    held[name] = own
  }
  return { ...held, life }
}

const NAMES = ['items', 'versions', 'events', 'slates', 'slateEvents', 'access', 'presentations', 'keys', 'secrets']
const world = () => Object.fromEntries(NAMES.map((name) => [name, store()]))
/** What the library holds, without the ids and keys made at random. */
const holds = (stores) => ({
  items: stores.items.docs.map((item) => {
    const version = stores.versions.docs.find((row) => row.itemId === item._id && row.n === item.publishedVersion)
    return [item._id, item.status, item.versionCount, item.publishedVersion, version?.contentHash ?? 'no version']
  }).sort(),
  ...Object.fromEntries(NAMES.filter((name) => !['items', 'events', 'slateEvents'].includes(name)).map((name) => [name, stores[name].docs.map((row) => row._id).sort()])),
})

/** Ends a first start after each of its writes in turn (every `step`th), starts again, and compares with an undisturbed one. */
async function killedAnywhere(seed, { step = 1 } = {}) {
  const whole = world()
  const first = server(whole)
  await seed(first)
  const { writes } = first.life
  const wanted = holds(whole)
  assert.ok(writes > 2 && wanted.items.length)
  for (let last = 0; last < writes; last += step) {
    const stores = world()
    await seed(server(stores, last)).catch((error) => assert.equal(error.message, 'killed'))
    const next = await seed(server(stores))
    assert.deepEqual(next.failed ?? [], [], `after write ${last} of ${writes}`)
    assert.deepEqual(holds(stores), wanted, `after write ${last} of ${writes}`)
  }
  return writes
}

let id = 0
const newId = () => `e${id += 1}`
const few = (list) => list.slice(0, 3)
const deps = ({ items, versions, events }) => ({ items, versions, events, newId, now, apply: applyPlanToJSON })
const SEEDERS = {
  'built-in components': (s) => seedBuiltins({ ...deps(s), catalog: few(catalog) }),
  recipes: (s) => seedRecipeBuiltins({ ...deps(s), templates: few(RECIPE_TEMPLATES), check: () => ({ ok: true }) }),
  presentations: (s) => seedShowcase({ ...deps(s), presentations: few(showcasePresentations) }),
  'catalog decks': (s) => seedCatalogDecks({ ...deps(s), decks: few(CATALOG_DECKS) }),
  infographics: (s) => seedInfographicShowcase({ ...deps(s), entries: few(LIBRARY_INFOGRAPHICS) }),
  'security templates': (s) => seedSecurityTemplates({ ...deps(s), templates: few(SECURITY_TEMPLATES) }),
  slates: (s) => seedLibrarySlates({ ...deps(s), slates: few(LIBRARY_SLATES) }),
}
for (const [name, seed] of Object.entries(SEEDERS)) {
  test(`${name}: a start ended after any of its writes is finished by the next one`, () => killedAnywhere(seed))
}

/** An item whose published version was lost, or never written: the next start writes it, and the one after finds all as it should be. */
async function writtenAgain(seed) {
  const stores = world()
  await seed(server(stores))
  const wanted = holds(stores)
  stores.versions.docs.splice(0, 1)
  await seed(server(stores))
  assert.deepEqual(holds(stores), wanted)
  const { life } = await (async () => { const s = server(stores); await seed(s); return s })()
  assert.equal(life.dead, false)
  assert.deepEqual(holds(stores), wanted, 'and stays so')
}
for (const [name, seed] of Object.entries(SEEDERS)) test(`${name}: a published version that has no row gets one at the next start`, () => writtenAgain(seed))

// An update ended after the new version was written and before the item moved to it; the next start is another build, with
// other words for the same item (the seeders stopped there with version_raced, at that start and every later one).
const deck = (word) => ({ slug: 'one', title: 'One', summary: 's', description: 'd', attribution: { text: 't', sources: [] }, build: () => ({ slate: { nodes: [], options: { word } }, deck: { steps: [] } }) })
test('an update ended half way does not stop the next build, which has other content', async () => {
  const stores = world()
  const seed = (s, word) => seedCatalogDecks({ ...deps(s), decks: [deck(word), { ...deck(word), slug: 'two' }] })
  await seed(server(stores), 'first')
  await assert.rejects(seed(server(stores, 1), 'second'), /killed/)
  assert.deepEqual([stores.versions.docs.map((row) => row._id).sort(), stores.items.docs.map((item) => item.versionCount)], [['builtin-deck-one:1', 'builtin-deck-one:2', 'builtin-deck-two:1'], [1, 1]])
  const { updated } = await seed(server(stores), 'third')
  assert.deepEqual(updated, ['builtin-deck-one', 'builtin-deck-two'])
  for (const item of stores.items.docs) {
    const version = stores.versions.docs.find((row) => row._id === `${item._id}:${item.publishedVersion}`)
    assert.deepEqual([version.content.slate.options.word, item.versionCount], ['third', item.publishedVersion], item._id)
  }
  assert.equal(stores.versions.docs.find((row) => row._id === 'builtin-deck-one:2').content.slate.options.word, 'second', 'what was written stays as it is')
})

test('a server that is writing that version right now keeps its number: the race is reported, as before', async () => {
  const items = store(), versions = store()
  await items.insertOne({ _id: 'x', versionCount: 1, publishedVersion: 1 })
  await versions.insertOne({ _id: 'x:2', contentHash: 'theirs' })
  const existing = { _id: 'x', versionCount: 1, publishedVersion: 1 }, current = { n: 1 }
  const ask = (hash, wait) => versionToWrite({ items, versions, existing, current, hash, wait })
  assert.equal(await ask('theirs', () => assert.fail('no need to wait')), 2, 'the same content')
  assert.equal(await ask('mine', async () => { await items.updateOne({ _id: 'x' }, { $set: { versionCount: 2 } }) }), 2, 'the other server moved the item meanwhile')
  await items.updateOne({ _id: 'x' }, { $set: { versionCount: 1 } })
  assert.equal(await ask('mine', async () => {}), 3, 'nobody did')
  await versions.insertOne({ _id: 'x:3', contentHash: 'older' })
  assert.equal(await ask('mine', async () => {}), 4)
})

/** Seeds one course, each time as another server. */
const courses = () => {
  let servers = 0
  return (s) => {
    const name = `s${servers += 1}`
    let n = 0
    const next = (what) => () => `${name}${what}${n += 1}`
    const publisher = createCoursePublisher({
      saveCore: createSlateSaveCore({ slates: s.slates, events: s.slateEvents, now, onEventError: () => {} }), slates: s.slates, access: s.access, presentations: s.presentations,
      keys: createLearnKeys({ collection: s.keys, now }), generateShareId: async () => next('s')(), applyPlan: applyPlanToJSON, validate: validateWorkshop, newKey: next('k'), now,
    })
    return seedCoursePack({ items: s.items, versions: s.versions, events: s.events, secrets: s.secrets, newId, now, publisher, courses: LIBRARY_COURSES.filter(({ slug }) => slug === 'check-before-you-share') })
      .then((report) => { if (!s.life.dead) assert.deepEqual([report.whole.have, report.whole.broken], [1, []]); return report })
  }
}
test('courses: a start ended after any of its writes is finished by the next one, slates, answers and tour too', async () => { await killedAnywhere(courses()) })
test('courses: a published version that has no row gets one at the next start', () => writtenAgain(courses()))

test('the lease a start held when it was ended: the same server started again takes it at once, another waits', async () => {
  const start = async ({ host, pid, alive, locks, own = true }) => {
    let ran = 0
    const run = seedOnce({
      lease: createStartupLease({ locks, holder: `${host}:${pid}`, now, gone: goneHere({ host, pid, own, alive: (other) => alive.includes(other) }) }),
      name: 'library-seed', build: 'one', seed: async () => { ran += 1; return { ok: true } }, sleep: async () => {}, giveUpMs: 0, now,
    })
    return [await run.why, (await run.settled).ran, ran]
  }
  // ended in the middle: held for minutes yet, nothing done
  const ended = () => { const locks = store(); locks.docs.push({ _id: 'library-seed', holder: 'box:187', expiresAt: now() + 240_000 }); return locks }
  assert.deepEqual(await start({ host: 'box', pid: 187, alive: [187], locks: ended() }), ['seeding', true, 1], 'a container gives the app the same number again')
  assert.deepEqual(await start({ host: 'box', pid: 190, alive: [190], locks: ended() }), ['seeding', true, 1], 'or another one')
  assert.deepEqual(await start({ host: 'box', pid: 190, alive: [187, 190], locks: ended() }), ['held', false, 0], 'the first one still runs')
  assert.deepEqual(await start({ host: 'other', pid: 187, alive: [187], locks: ended() }), ['held', false, 0], 'another server knows nothing of it')
  // two containers can bear one name and one number, each blind to the other's processes, on a database of the company's
  for (const pid of [187, 190]) assert.deepEqual(await start({ host: 'box', pid, alive: [pid], locks: ended(), own: false }), ['held', false, 0], 'a database others may use too: it waits')
  assert.equal(goneHere({ host: 'box', pid: 190, alive: () => false })('box:187'), false, 'nothing said about the database: it may be shared')
  assert.equal(goneHere({ own: true, host: undefined, pid: 5, alive: () => false })('server:4'), false, 'no name for this place: nobody is gone')
  for (const odd of [null, '', 'box', 'box:', 'box:x', 'box:0', 'box:-3']) assert.equal(goneHere({ own: true, host: 'box', pid: 5, alive: () => false })(odd), false, String(odd))
})

test('the number of the server before belongs to somebody else after a restart: that is not the server', () => {
  const missing = () => { throw Object.assign(new Error('gone'), { code: 'ENOENT' }) }
  const proc = (tgid, cmdline) => (file) => file === '/proc/self/cmdline' ? 'node\0main.js\0' : file === '/proc/148/status' ? `Name:\tx\nTgid:\t${tgid}\nPid:\t148\n` : file === '/proc/148/cmdline' ? cmdline : missing()
  const found = () => true
  assert.equal(runs(148, { linux: true, kill: found, read: proc(148, 'node\0main.js\0') }), true, 'the same command: that server runs')
  assert.equal(runs(148, { linux: true, kill: found, read: proc(24, 'mongod\0--port\0') }), false, 'a thread of the database')
  assert.equal(runs(148, { linux: true, kill: found, read: proc(166, 'node\0main.js\0') }), false, 'a thread of this very server')
  assert.equal(runs(148, { linux: true, kill: found, read: proc(148, 'node\0bin/server.js\0') }), false, 'another program')
  assert.equal(runs(148, { linux: true, kill: found, read: missing }), false, 'ended while we asked')
  assert.equal(runs(148, { linux: true, kill: found, read: () => { throw Object.assign(new Error('no'), { code: 'EACCES' }) } }), true, 'not told: it may run')
  assert.equal(runs(148, { linux: false, kill: () => { throw Object.assign(new Error('gone'), { code: 'ESRCH' }) } }), false)
  assert.equal(runs(148, { linux: false, kill: () => { throw Object.assign(new Error('not ours'), { code: 'EPERM' }) } }), true)
  assert.equal(runs(process.pid), true)
})

test('two servers started again in one place take one old lease once', async () => {
  const locks = store()
  locks.docs.push({ _id: 'x', holder: 'box:187', expiresAt: now() + 240_000 })
  const at = (pid) => createStartupLease({ locks, holder: `box:${pid}`, now, gone: goneHere({ own: true, host: 'box', pid, alive: () => false }) })
  assert.deepEqual([await at(190).acquire('x', 'box:187'), await at(191).acquire('x', 'box:187')], [true, false])
})
