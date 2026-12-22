// Every collection the server keeps says what becomes of a person's rows when their account ends
// (web/app/server/account-data/register.mjs). A collection added without saying so fails here.
// Run: node --import ./scripts/one-engine.mjs --test scripts/account-data.test.mjs
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { ACCOUNT_DATA, DECLARED_ELSEWHERE } from '../web/app/server/account-data/register.mjs'
import { PRIVATE_BY_RULE, PRIVATE_ROWS } from '../web/app/server/account-data/private-rows.mjs'
import { INTEGRATION_ROWS, NAMED_ROWS } from '../web/app/server/integrations/account-removal.mjs'
import { ALL_INDEXES } from '../web/app/server/indexes/all.mjs'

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

// A name worked out at run time says here where its names are written: a frozen list, or the calls of a small helper.
const listIn = (file, constant) => {
  const text = readFileSync(join(root, file), 'utf8')
  const body = new RegExp(`${constant} = (?:Object\\.freeze\\()?(\\{[^}]*\\}|'\\w+')`).exec(text)?.[1]
  assert.ok(body, `${file} no longer has ${constant}`)
  return [...body.matchAll(/'(\w+)'/g)].map((m) => m[1])
}
const callsIn = (file, helper) => [...readFileSync(join(root, file), 'utf8').matchAll(new RegExp(`\\b${helper}\\(\\s*'(\\w+)'`, 'g'))].map((m) => m[1])
const WORKED_OUT = {
  'web/app/server/updates/meteor.js': () => listIn('web/app/server/updates/policy.mjs', 'EVENTS_COLLECTION'),
  'web/app/server/roster/meteor.js': () => callsIn('web/app/server/roster/meteor.js', 'collection'),
  'web/app/server/confirm-address/meteor.js': () => callsIn('web/app/server/confirm-address/meteor.js', 'raw'),
  'web/app/server/social-signin/connect.js': () => callsIn('web/app/server/social-signin/connect.js', 'raw'),
  'web/app/server/methods/slateAccess.js': () => callsIn('web/app/server/methods/slateAccess.js', 'collection'),
  // what the removal itself reads: the collections of private-rows.mjs, of account-removal.mjs, and any that names a file
  'web/app/server/account-data/meteor.js': () => PRIVATE_ROWS.map((entry) => entry.collection),
  'web/app/server/integrations/meteor.js': () => [...INTEGRATION_ROWS, ...NAMED_ROWS].map(([name]) => name),
  'web/app/server/upload-removal.js': () => [],
  // declared indexes, by the name in each
  'web/app/server/indexes/meteor.js': () => ALL_INDEXES.map(([name]) => name),
  'enterprise/server/connect-hub/meteor.js': () => callsIn('enterprise/server/connect-hub/meteor.js', 'raw'),
  'enterprise/server/infra/kubernetes/meteor.js': () => listIn('enterprise/server/infra/kubernetes/connections.mjs', 'COLLECTIONS'),
  'enterprise/server/live/meteor.js': () => [...listIn('enterprise/server/live/store.mjs', 'LIVE_COLLECTIONS'), ...listIn('enterprise/server/live/zoom/streams.mjs', 'ZOOM_COLLECTIONS')],
  'enterprise/server/recipes/meteor.js': () => [...listIn('enterprise/server/recipes/store.mjs', 'COLLECTIONS'), ...listIn('enterprise/server/recipes/vendors/github/factory.mjs', 'GITHUB_COLLECTIONS'), ...callsIn('enterprise/server/recipes/vendors/linear/factory.mjs', 'collection')],
}

const DECLARES = /(?:new\s+(?:Mongo|Meteor)\.Collection|\.collection)\(\s*([^)\n]{0,80})/g
// → Map(name → the first place that names it), and the places whose name is worked out
export function collectionsIn(files) {
  const names = new Map()
  const workedOut = new Set()
  const add = (name, where) => { if (!names.has(name)) names.set(name, where) }
  for (const [path, text] of files) {
    for (const m of text.matchAll(DECLARES)) {
      const literal = /^(['"`])([\w.]+)\1/.exec(m[1])
      if (literal) add(literal[2], path)
      else if (!/^(?:null\b|undefined\b|$)/.test(m[1])) workedOut.add(path)
    }
  }
  return { names, workedOut }
}

const files = sources().map((path) => [path, readFileSync(join(root, path), 'utf8')])
const { names, workedOut } = collectionsIn(files)
for (const [path, read] of Object.entries(WORKED_OUT)) if (existsSync(join(root, path))) for (const name of read()) if (!names.has(name)) names.set(name, path)

test('every collection the server keeps is in the register', () => {
  assert.ok(names.size > (existsSync(join(root, 'enterprise/server')) ? 250 : 150), `read ${names.size} collections: the reader misses some`)
  const missing = [...names].filter(([name]) => !Object.hasOwn(ACCOUNT_DATA, name)).map(([name, where]) => `${name} (${where})`)
  assert.deepEqual(missing, [], FIX)
})

test('a collection whose name is worked out says where its names are written', () => {
  const unknown = [...workedOut].filter((path) => !Object.hasOwn(WORKED_OUT, path)).sort()
  assert.deepEqual(unknown, [], 'Add the file to WORKED_OUT in scripts/account-data.test.mjs, and its collections to the register.')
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

test('the rows only their person sees are the ones private-rows.mjs removes, no more and no fewer', () => {
  const said = Object.entries(ACCOUNT_DATA).filter(([, entry]) => entry.fate === 'ownRows').map(([name]) => name).sort()
  assert.deepEqual([...PRIVATE_ROWS.map((entry) => entry.collection), ...PRIVATE_BY_RULE].sort(), said)
  // every rule finds one account's rows: with no id there is nothing it could match by mistake
  for (const { collection, of } of PRIVATE_ROWS) assert.ok(Object.values(of('someone')).includes('someone'), `${collection}: its rule names the account`)
})

// A person's id by the names this code gives it. An index on one is a collection keyed to a person.
const PERSON = /(?:^|\.)(?:userId|ownerId|authorId|createdBy|createdByUserId|guestId|teacherId|teacherUserId|hostUserId|personId|memberId|installedBy|assignedBy|owningUserId)$/
test('a collection found by a person says so', () => {
  const quiet = []
  for (const [name, keys] of ALL_INDEXES) {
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

test('the reader finds a collection however it is declared', () => {
  const seen = collectionsIn([['a.js', "const A = new Mongo.Collection('plain')\nconst B = new Mongo.Collection(\n  'broken'\n)\nconst c = db().collection(\"rawOne\")\nconst local = new Mongo.Collection(null)"], ['b.js', 'const D = new Mongo.Collection(NAME)']])
  assert.deepEqual([...seen.names.keys()], ['plain', 'broken', 'rawOne'])
  assert.deepEqual([...seen.workedOut], ['b.js'])
})

test('the removal runs on every server, on the hook each way an account ends calls', () => {
  const read = (path) => readFileSync(join(root, path), 'utf8')
  assert.match(read('web/app/server/main.js'), /^import '\.\/account-data\/meteor'/m)
  assert.match(read('web/app/server/account-data/meteor.js'), /addRemovalHooks\(\{ accountRemoved: removePrivateRows \}\)/)
  assert.match(read('web/app/server/methods/account-rows.js'), /await removalHooks\.accountRemoved\(userId\)/)
  assert.match(read('web/app/server/methods/users.js'), /await removalHooks\.accountRemoved\(user\._id\)/)
  for (const path of ['web/app/server/methods/organizations.js', 'web/app/server/methods/team-member-slates.js', 'web/app/server/roster/student-removal.mjs', 'web/app/server/social-signin/connect.js'])
    assert.match(read(path), /await removeAccountRows\(/, path)
})
