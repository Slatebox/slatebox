// Every collection the server keeps says what becomes of a person's rows when their account ends
// (web/app/server/account-data/register.mjs). A collection added without saying so fails here.
// Run: node --import ./scripts/one-engine.mjs --test scripts/account-data.test.mjs
import { BESIDE } from '../web/app/server/slates-opened/hidden.mjs'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { ACCOUNT_DATA, DECLARED_ELSEWHERE } from '../web/app/server/account-data/register.mjs'
import { PRIVATE_BY_RULE, PRIVATE_ROWS } from '../web/app/server/account-data/private-rows.mjs'
import { INTEGRATION_ROWS, NAMED_ROWS } from '../web/app/server/integrations/account-removal.mjs'
import { COMES_ALONG, COURSE_ROWS } from '../web/app/server/roster/join-accounts.mjs'
import { purgeSelectors } from '../web/app/server/trash/core.mjs'
import { ALL_INDEXES, SWITCHED_INDEXES } from '../web/app/server/indexes/all.mjs'
import { ownDocuments } from '../web/app/server/slate-reports/files.mjs'
import { PERSON, collectionsIn, namesIn, writesOfPeople } from './collection-reader.mjs'
import { FORGOTTEN } from './fixtures/connection-records.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const FIX = 'Say what happens to a person\'s rows when their account ends: add it to web/app/server/account-data/register.mjs.'
const FATES = ['goes', 'ownRows', 'withSlate', 'expires', 'stays', 'nobody']

// The server's own code: enterprise/ is not in every copy of this repository.
const ROOTS = ['web/app/server', 'web/app/imports/api/common', 'enterprise'].filter((dir) => existsSync(join(root, dir)))
const CLIENT = /^enterprise\/(?:client|.*\/client)\//
function sources() {
  const out = []
  const walk = (dir) => {
    for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.') || entry.isSymbolicLink()) continue
      const path = `${dir}/${entry.name}`
      if (entry.isDirectory()) walk(path)
      else if (/\.(?:m?js|jsx|tsx?)$/.test(entry.name) && !/\.test\./.test(entry.name) && !CLIENT.test(path)) out.push(path)
    }
  }
  ROOTS.forEach(walk)
  return out.sort()
}

const read = (file) => readFileSync(join(root, file), 'utf8')
const listIn = (file, constant) => {
  const names = namesIn(read(file), constant)
  assert.ok(names, `${file} ${constant}: write each collection's name in it`)
  return names
}
const passes = () => [] // it is given each name by another place here, or by the database
const purged = () => purgeSelectors({ _id: 's', shareId: 'share', userId: 'u', slate: {} }).map((part) => part.collection)
// The rows an action's input can name (student-apps.mjs ROWS: key: ['collection', fields]); enterprise/ is not in every copy.
const STUDENT_APPS = 'enterprise/server/student-apps.mjs'
const rowsOfInputs = () => {
  if (!existsSync(join(root, STUDENT_APPS))) return []
  const block = /\bconst ROWS = Object\.freeze\(\{\n([^]*?)\n\}\)/.exec(read(STUDENT_APPS))?.[1].split('\n') || []
  const names = block.map((line) => /^ {2}\w+: \['(\w+)', /.exec(line)?.[1])
  assert.ok(names.length && names.every(Boolean), `${STUDENT_APPS} ROWS: write each collection's name in it`)
  return names
}
// Every place that works a collection's name out at run time, word for word, and where its names are written. A new such
// place fails, in a file already here too, and so does one of these reading another list: say where its names are
// written, then what becomes of them in the register.
const { OWNED } = await import('../web/app/server/teams/unused-account.mjs')
const { NAMED_THINGS } = await import('../web/app/server/teams/own-team.mjs')
// with the ones a feature makes only while it is on
const EVERY_INDEX = [...ALL_INDEXES, ...Object.values(SWITCHED_INDEXES).flat()]
const WORKED_OUT = {
  'web/app/server/updates/meteor.js': [['const Events = new Mongo.Collection(EVENTS_COLLECTION'], () => listIn('web/app/server/updates/policy.mjs', 'EVENTS_COLLECTION')],
  // what the removals themselves read
  'web/app/server/account-data/private-rows.mjs': [['for (const name of BESIDE_ITEMS) await collection(name', '...PRIVATE_ROWS.map(([name, of, files]) => [name, () => rowsOf(collection(name'], () => [...PRIVATE_ROWS.map(([name]) => name), ...PRIVATE_BY_RULE]],
  'web/app/server/integrations/account-removal.mjs': [[
    'const results = await Promise.all(INTEGRATION_ROWS.map(([name, field]) => collection(name',
    'const suggestions = collection(SUGGESTIONS',
    'for (const [name, field] of NAMED_ROWS) await collection(name',
  ], () => [...INTEGRATION_ROWS, ...NAMED_ROWS].map(([name]) => name).concat(listIn('web/app/server/integrations/account-removal.mjs', 'SUGGESTIONS'))],
  // what can be kept beside a slate nothing was done on
  'web/app/server/slates-opened/hidden.mjs': [['for (const key of await collection(name'], () => BESIDE.map(([name]) => name)],
  // what a call's input can name, and where a slate is kept
  'web/app/server/teams/own-team.mjs': [['const one = (name, query) => collection(name'], () => [...Object.values(NAMED_THINGS).flat().map((thing) => thing.in), 'slateTrash']],
  // what an account can own, looked at before one nobody used is deleted
  'web/app/server/teams/unused-account.mjs': [['collection(name'], () => Object.keys(OWNED)],
  // what goes along when two accounts of a student become one
  'web/app/server/roster/join-accounts.mjs': [[
    'await collection(name', 'const done = await collection(name', 'const drop = async (rows) => { for (const name of COURSE_ROWS) for (const row of rows[name] || []) await collection(name',
    'const rows = await collection(name', 'for (const row of await collection(name', 'if (_id !== row._id) await collection(name',
  ], () => [...Object.keys(COMES_ALONG), ...COURSE_ROWS]],
  // one row by its id, read only: which slate or project an action's input is about
  'web/app/server/classroom/outside-apps-meteor.js': [['export const findRow = (name, _id, projection) => MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection(name'], rowsOfInputs],
  // the rows a bill is on: handed to it by name (metering/meteor.js BILL_ROWS), each a collection of models.js
  'web/app/server/metering/when-made.mjs': [['await again(() => coll(store', ...Array(4).fill('const { modifiedCount } = await coll(store')], passes],
  'web/app/server/metering/refunds.mjs': [['const { modifiedCount } = await coll(store', 'if (modifiedCount) await coll(store', 'const back = await coll(store', 'const never = await coll(store', 'if (closed.length) for (const [store, key] of rows) coll(store'], passes],
  // what a connected app left: its own lists, which scripts/forget-app-decisions.test.mjs holds to connection-records.mjs
  'web/app/server/connections/ended.mjs': [['const queue = () => collection(ENDED_COLLECTION'], () => listIn('web/app/server/connections/ended.mjs', 'ENDED_COLLECTION')],
  'web/app/server/connections/forget.mjs': [['const idsOf = async (name, selector) => (await collection(name', 'await inBatches(await idsOf(name, own), beat, (ids) => collection(name', 'const rows = await collection(name'], () => FORGOTTEN],
  'web/app/server/connections/end-dates.mjs': [['const rows = await collection(name'], passes], // named in the calls of pages('x')
  // a removed slate's own documents
  'web/app/server/slate-reports/files.mjs': [['for await (const doc of collection(name'], () => ownDocuments({ slateId: 's', shareId: 'share', items: ['i'] }).map((part) => part.collection)],
  // whatever names a file (the whole database's own list), and declared indexes, by the name in each
  'web/app/server/common/file-keys.mjs': [['return collection(name'], passes],
  'web/app/server/indexes/ensure.mjs': [['present.set(name, await collection(name', 'await collection(spec.collection', 'await collection(spec.collection'], () => EVERY_INDEX.map(([name]) => name)],
  'enterprise/server/infra/kubernetes/meteor.js': [['const collections = Object.fromEntries(Object.entries(COLLECTIONS).map(([key, name]) => [key, new Mongo.Collection(name'], () => listIn('enterprise/server/infra/kubernetes/connections.mjs', 'COLLECTIONS')],
  'enterprise/server/live/meteor.js': [['const collections = Object.fromEntries([...Object.values(LIVE_COLLECTIONS), ...Object.values(ZOOM_COLLECTIONS)].map((name) => [name, new Mongo.Collection(name'], () => [...listIn('enterprise/server/live/store.mjs', 'LIVE_COLLECTIONS'), ...listIn('enterprise/server/live/zoom/streams.mjs', 'ZOOM_COLLECTIONS')]],
  'enterprise/server/live/store.mjs': [['usage', 'tickets', 'sessions', 'ledger', 'notes', 'receipts', 'roster', 'transcripts'].map((key) => `const ${key === 'roster' ? 'rosterRows' : key} = collection(LIVE_COLLECTIONS.${key}`), passes],
  'enterprise/server/recipes/meteor.js': [['const collections = Object.fromEntries(Object.values(COLLECTIONS).map((name) => [name, new Mongo.Collection(name'], () => listIn('enterprise/server/recipes/store.mjs', 'COLLECTIONS')],
  'enterprise/server/recipes/store.mjs': [['for (const [key, name] of Object.entries(COLLECTIONS)) store[key] = collection(name'], passes],
  'enterprise/server/recipes/vendors/github/factory.mjs': [['const collections = Object.fromEntries(Object.entries(GITHUB_COLLECTIONS).map(([key, name]) => [key, collection(name'], () => listIn('enterprise/server/recipes/vendors/github/factory.mjs', 'GITHUB_COLLECTIONS')],
}
// The parts of a slate deleted for good (trash/core.mjs purgeSelectors), where deleted-slates/core.mjs removes them.
const SLATE_PARTS = 'web/app/server/deleted-slates/core.mjs'
if (/\bremoveParts\b/.test(read(SLATE_PARTS))) WORKED_OUT[SLATE_PARTS] = [['const gone = await parts(collection'], purged]

const files = sources().map((path) => [path, readFileSync(join(root, path), 'utf8')])
const { names, places } = collectionsIn(files)
for (const [path, [, written]] of Object.entries(WORKED_OUT)) if (existsSync(join(root, path))) for (const name of written()) if (!names.has(name)) names.set(name, path)

test('every collection the server keeps is in the register', () => {
  assert.ok(names.size > (existsSync(join(root, 'enterprise/server')) ? 250 : 150), `read ${names.size} collections: the reader misses some`)
  const missing = [...names].filter(([name]) => !Object.hasOwn(ACCOUNT_DATA, name)).map(([name, where]) => `${name} (${where})`)
  assert.deepEqual(missing, [], FIX)
})

test('a collection whose name is worked out says where its names are written', () => {
  const now = Object.fromEntries([...places].map(([path, list]) => [path, [...list].sort()]))
  const said = Object.fromEntries(Object.entries(WORKED_OUT).filter(([path]) => existsSync(join(root, path))).map(([path, [list]]) => [path, [...list].sort()]))
  assert.deepEqual(now, said, 'Say in WORKED_OUT (scripts/account-data.test.mjs) where the names of each such place are written, and add its collections to the register.')
})

test('the register names nothing that is gone', () => {
  if (!existsSync(join(root, 'enterprise/server'))) return // half of it is enterprise code's
  const stale = Object.keys(ACCOUNT_DATA).filter((name) => !names.has(name) && !DECLARED_ELSEWHERE.includes(name))
  assert.deepEqual(stale, [])
})

test('each entry says what it holds, how it names a person, and what becomes of it', () => {
  for (const [name, entry] of Object.entries(ACCOUNT_DATA)) {
    assert.ok(typeof entry.holds === 'string' && entry.holds.length > 3, `${name}: holds`)
    assert.ok(FATES.includes(entry.fate), `${name}: fate`)
    assert.ok(Array.isArray(entry.by), `${name}: by`)
    if (entry.fate === 'nobody') assert.deepEqual(entry.by, [], `${name}: it names a person, so it is not nobody's`)
    if (['stays', 'expires', 'withSlate'].includes(entry.fate)) assert.ok(entry.words?.length > 5, `${name}: say why, or when`)
  }
})

test('what an entry says goes with the account is removed by the code it names', () => {
  for (const [name, entry] of Object.entries(ACCOUNT_DATA)) {
    if (entry.fate !== 'goes') continue
    const path = join(root, entry.file)
    if (!existsSync(path) && entry.file.startsWith('enterprise/')) continue
    assert.ok(existsSync(path), `${name}: ${entry.file} is gone`)
    assert.ok(readFileSync(path, 'utf8').includes(entry.code), `${name}: ${entry.file} no longer has ${entry.code}`)
  }
})

test('what goes with a slate is one of the parts removed with it, or its hook takes it', () => {
  // which parts those are is trash/core.mjs's to say; this one is not there on every line of work yet
  const COMING = ['workshopRooms']
  const parts = new Set(purged())
  const missing = Object.entries(ACCOUNT_DATA).filter(([name, entry]) => entry.fate === 'withSlate' && !entry.hook && !parts.has(name) && !COMING.includes(name)).map(([name]) => name)
  assert.deepEqual(missing, [])
})

test('the rows only their person sees are the ones private-rows.mjs removes, no more and no fewer', () => {
  const said = Object.entries(ACCOUNT_DATA).filter(([, entry]) => entry.fate === 'ownRows').map(([name]) => name).sort()
  assert.deepEqual([...PRIVATE_ROWS.map(([name]) => name), ...PRIVATE_BY_RULE].sort(), said)
  // every rule finds one account's rows: with no id there is nothing it could match by mistake
  for (const [collection, of] of PRIVATE_ROWS) assert.ok(Object.values(of('someone')).includes('someone'), `${collection}: its rule names the account`)
})

test('a collection found by a person says so', () => {
  const quiet = []
  for (const [name, keys] of EVERY_INDEX) {
    const person = Object.keys(keys).find((key) => PERSON.test(key))
    if (person && !ACCOUNT_DATA[name]?.by.length) quiet.push(`${name}.${person}`)
  }
  // an index made beside the collection's own declaration: Collection.rawCollection().createIndex({ userId: 1 })
  for (const [path, text] of files) {
    const declared = new Map([...text.matchAll(/const (\w+) = new Mongo\.Collection\(\s*'(\w+)'/g)].map((m) => [m[1], m[2]]))
    for (const [, variable, keys] of text.matchAll(/(\w+)\.rawCollection\(\)\.createIndex\((\{[^}]*\})/g)) {
      const person = [...keys.matchAll(/'?([\w.]+)'?\s*:/g)].map((m) => m[1]).find((key) => PERSON.test(key))
      if (person && declared.has(variable) && !ACCOUNT_DATA[declared.get(variable)]?.by.length) quiet.push(`${declared.get(variable)}.${person} (${path})`)
    }
  }
  assert.deepEqual(quiet, [], FIX)
})

test('a collection that a person\'s id is written to says so', () => {
  const silent = new Set([...names.keys()].filter((name) => ACCOUNT_DATA[name] && !ACCOUNT_DATA[name].by.length))
  assert.deepEqual(writesOfPeople(files, silent).map(({ name, key, path }) => `${name}.${key} (${path})`), [], FIX)
})

// ---------- the reader itself: each way this code adds a collection ----------
test('the reader finds a collection however it is named', () => {
  const seen = collectionsIn([
    ['a.js', "const A = new Mongo.Collection('plain')\nconst B = new Mongo.Collection(\n  'broken'\n)\nconst c = db().collection(\"rawOne\")\nconst local = new Mongo.Collection(null)\n// new Mongo.Collection('said') in a comment"],
    ['factory.mjs', "export function createDiary({ collection }) { const rows = collection('handed'); return rows }"],
    ['short.js', "const raw = (name) => db.collection(name)\nraw('shortName').find({})"],
    ['other.mjs', "export const diary = ({ parts }) => ({ save: (userId) => parts('otherName').insertOne({ userId }) })"],
  ])
  assert.deepEqual([...seen.names.keys()], ['plain', 'broken', 'rawOne', 'handed', 'shortName', 'otherName'])
  assert.deepEqual([...seen.places], [], 'a short name of its own: its names are where it is called')
})

test('the reader shows each place that works a name out, a second one in the same file too', () => {
  const places = (text) => collectionsIn([['x.js', text]]).places.get('x.js') || []
  assert.deepEqual(places('const D = new Mongo.Collection(NAME)'), ['const D = new Mongo.Collection(NAME'])
  const one = 'const all = Object.fromEntries(Object.values(LIST).map((name) => [name, new Mongo.Collection(name)]))'
  assert.equal(places(`${one}\nconst more = Object.values(MORE).map((name) => new Mongo.Collection(name))`).length, 2)
  assert.notDeepEqual(places(one.replace('LIST', '{ ...LIST, ...MORE }')), places(one), 'the same place reading another list')
  assert.deepEqual(places("const raw = (name) => db.collection(name)\nconst NOTES = 'notes'\nraw(NOTES).find({})"), ['raw(NOTES'])
  assert.deepEqual(places('const save = (row) => parts(NOTES).insertOne(row)'), ['const save = (row) => parts(NOTES'])
  assert.equal(namesIn("const LIST = Object.freeze({ a: 'one', ...MORE })", 'LIST'), null, 'a list made of another hides its names')
  assert.deepEqual(namesIn("const LIST = Object.freeze({\n  a: 'one', // why\n  b: 'two',\n})", 'LIST'), ['one', 'two'])
})

test('the reader finds a person\'s id written to a collection, with no index on it', () => {
  const writes = (...sources) => writesOfPeople(sources, new Set(['diaries'])).map(({ key, path }) => `${key} ${path}`)
  const declared = ['models.js', "export const Diaries = new Mongo.Collection('diaries')"]
  assert.deepEqual(writes(declared, ['a.js', 'Diaries.insertAsync({ text, userId })']), ['userId a.js'])
  assert.deepEqual(writes(declared, ['a.js', "const row = { _id: id, 'by.ownerId': me }\nawait Diaries.rawCollection().insertOne(row)"]), ['ownerId a.js'])
  assert.deepEqual(writes(declared, ['a.js', 'Diaries.updateAsync({ _id }, { $set: { text, createdBy: me } })']), ['createdBy a.js'])
  assert.deepEqual(writes(['a.js', "db().collection('diaries').insertOne({ userId: me })"]), ['userId a.js'])
  assert.deepEqual(writes(declared, ['web/a.js', "import { createDiary } from './core.mjs'\ncreateDiary({ rows: Diaries.rawCollection() })"], ['web/core.mjs', 'export const createDiary = ({ rows }) => (userId) => rows.insertOne({ userId })']), ['userId web/core.mjs'])
  assert.deepEqual(writes(declared, ['a.js', 'Diaries.insertAsync({ text })\nOthers.insertAsync({ userId })']), [])
})

test('the removal runs on every server, on the hook each way an account ends calls', () => {
  assert.match(read('web/app/server/main.js'), /^import '\.\/account-data\/meteor'/m)
  assert.match(read('web/app/server/account-data/meteor.js'), /addRemovalHooks\(\{ accountRemoved: removePrivateRows \}\)/)
  assert.match(read('web/app/server/account-data/meteor.js'), /addRemovalHooks\(\{ accountRemoved: removeGuestsOf \}\)/)
  assert.match(read('web/app/server/methods/account-rows.js'), /await removalHooks\.accountRemoved\(userId, how\)/)
  assert.match(read('web/app/server/methods/users.js'), /await removalHooks\.accountRemoved\(user\._id\)/)
  for (const path of ['web/app/server/methods/team-member-slates.js', 'web/app/server/roster/student-removal.mjs', 'web/app/server/social-signin/connect.js'])
    assert.match(read(path), /await removeAccountRows\(/, path)
  // deleting a team is no way an account ends any more (2026-12-24): the account always stays
  assert.doesNotMatch(read('web/app/server/methods/organizations.js'), /removeAccountRows\(/)
})

test('a teacher\'s own list: the three roster collections say what goes with the account, and the code that does it is there', () => {
  for (const name of ['rosterConnections', 'rosterIdentities', 'rosterClasses']) {
    assert.match(ACCOUNT_DATA[name].words, /teacher's own list is theirs: their row with their name goes with their account \(roster\/service\.mjs teacherGone\)/, name)
    assert.match(ACCOUNT_DATA[name].words, /after its last student's row has gone/, name)
  }
  assert.ok(ACCOUNT_DATA.rosterIdentities.by.includes('first') && ACCOUNT_DATA.rosterIdentities.by.includes('last'), 'the rows name people by their name')
  assert.match(read('web/app/server/roster/service.mjs'), /async function teacherGone\(userId\)/)
  assert.match(read('web/app/server/roster/meteor.js'), /addRemovalHooks\(\{ accountRemoved: \(userId\) => rosters\.teacherGone\(userId\) \}\)/)
  assert.match(read('web/app/server/main.js'), /^import '\.\/roster\/meteor'/m)
})
