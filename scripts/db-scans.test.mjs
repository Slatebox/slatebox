// Runtime collection scans the 2026-12-14 PROD verify found in the mongod log (read with the app's own sources, no
// database needed):
//   - a slate opened by its link: find slates { $or: [{ shareId }, { 'options.url_name' }] } was a COLLSCAN, because
//     MongoDB answers an $or from indexes only when every side has one and options.url_name had none;
//   - every server counted every collaboration row (818k) at every start (bootstrap/all.js), about 25 counts a rollout,
//     to make an index only when the collection was empty.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { ALL_INDEXES } from '../web/app/server/indexes/all.mjs'
import { toSpec } from '../web/app/server/indexes/ensure.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const read = (path) => readFileSync(join(root, path), 'utf8')

function sources(folders) {
  const out = []
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      if (name === 'node_modules' || name.startsWith('.')) continue
      const path = join(dir, name)
      if (statSync(path).isDirectory()) walk(path)
      else if (/\.(m?js|jsx|ts)$/.test(name) && !/\.test\./.test(name)) out.push(relative(root, path).split('\\').join('/'))
    }
  }
  for (const folder of folders) walk(join(root, folder))
  return out.sort()
}

const declared = ALL_INDEXES.map(toSpec)
/** A declared index on the collection whose first key is the field. */
const leadsWith = (collection, field) => declared.find((spec) => spec.collection === collection && Object.keys(spec.key)[0] === field)

// A lookup of a slate by its link: one $or naming shareId and options.url_name.
const LINK_LOOKUP = /\$or:\s*\[\s*\{\s*shareId:\s*\w+\s*\}\s*,\s*\{\s*'options\.url_name':\s*\w+\s*\}\s*\]/g

test('a slate found by its link reads two indexes, never every slate: both sides of the $or are indexed', () => {
  const sites = []
  for (const file of sources(['web/app/server', 'enterprise'])) {
    const hits = read(file).match(LINK_LOOKUP)
    if (hits) sites.push(...hits.map(() => file))
  }
  // the lookups the mongod log showed (slate-open-role is the one every visit to a shared slate takes)
  for (const file of ['web/app/server/common/slate-open-role.mjs', 'web/app/server/oembed/meteor.js', 'web/app/server/link-protection/core.mjs']) {
    assert.ok(sites.includes(file), `${file} still looks a slate up by shareId or url name`)
  }
  assert.ok(leadsWith('slates', 'shareId'), 'slates { shareId } is declared')
  const urlName = leadsWith('slates', 'options.url_name')
  assert.ok(urlName, 'slates { options.url_name } is declared (server/indexes/slates.mjs)')
  // sparse is enough for an equality on a string, and keeps the slates without a url name out of it
  assert.equal(urlName.options.sparse, true)
  assert.equal(urlName.options.unique, undefined, 'never unique: a restored slate may meet its old url name (trash/core.mjs)')
})

// A slate read by its own id (options.id): any filter on slates naming 'options.id' as a field to match (not a
// projection), found in the sources.
const OPTIONS_ID_FILTER = /(?:Slates\.(?:findOneAsync|findOne|find|updateAsync|update|removeAsync)\(\s*\{\s*'options\.id':|\{\s*'options\.id':\s*shareId\s*\})/g

test('a slate read by its options.id reads an index, never every slate (110 ms COLLSCANs on TEST, r10 rollout)', () => {
  const sites = []
  for (const file of sources(['web/app/server', 'enterprise'])) {
    const hits = read(file).match(OPTIONS_ID_FILTER)
    if (hits) sites.push(...hits.map(() => file))
  }
  // the reads the log showed: a new id checked against every slate, and a slate's cloud picture saved and read back
  for (const file of ['web/app/server/methods/slates.js', 'web/app/server/methods/cloudLinks.js']) assert.ok(sites.includes(file), `${file} still reads a slate by options.id`)
  const byId = leadsWith('slates', 'options.id')
  assert.ok(byId, 'slates { options.id } is declared (server/indexes/slates.mjs)')
  assert.deepEqual(byId.key, { 'options.id': 1 }, 'the id alone: an equality read')
  assert.equal(byId.options.unique, undefined, 'never unique: made once per build over the data as it is, never a failed build over an old duplicate')
  assert.equal(byId.options.sparse, undefined, 'every slate has an id: a plain index')
  assert.equal(byId.name, 'slates_options_id')
  // one declaration, in the declared files only (index-sites.test.mjs keeps createIndex calls out of everywhere else)
  assert.equal(declared.filter((spec) => spec.collection === 'slates' && Object.keys(spec.key)[0] === 'options.id').length, 1)
})

// A count with no filter reads every row of the collection: at start it runs on every server.
const COUNT_ALL = /\.find\(\s*(\{\s*\})?\s*\)\s*\.count(Async)?\(|\.countDocuments\(\s*(\{\s*\})?\s*\)/
const START_FILES = ['web/app/server/main.js', 'web/app/server/startup.js', ...sources(['web/app/server/bootstrap'])]

test('nothing a server runs at start counts every row of a collection (collaboration held 818k)', () => {
  const found = []
  for (const file of START_FILES) {
    read(file).split('\n').forEach((line, at) => {
      if (/^\s*\/\//.test(line)) return
      if (COUNT_ALL.test(line)) found.push(`${file}:${at + 1}: ${line.trim()}`)
    })
  }
  assert.deepEqual(found, [])
  assert.doesNotMatch(read('web/app/server/bootstrap/all.js'), /Collaboration/, 'bootstrap no longer touches collaboration')
  // the live-edits read keeps its index (declared, made once per build)
  assert.ok(declared.some((spec) => spec.collection === 'collaboration' && JSON.stringify(spec.key) === '{"slateId":1,"dated":1}'))
})

test('the pattern is not vacuous', () => {
  assert.ok(START_FILES.includes('web/app/server/bootstrap/all.js'))
  for (const line of ['await Collaboration.find().countAsync()', 'X.find({}).count()', 'c.countDocuments({})', 'c.countDocuments()']) assert.match(line, COUNT_ALL, line)
  for (const line of ["Claims.find({ _id: 'admin' }).countAsync()", 'c.countDocuments({ a: 1 })', 'c.estimatedDocumentCount()']) assert.doesNotMatch(line, COUNT_ALL, line)
  assert.equal("findSlate({ $or: [{ shareId: key }, { 'options.url_name': key }] })".match(LINK_LOOKUP).length, 1)
  assert.equal("await Slates.findOneAsync({ 'options.id': slateId }, { fields: { shareId: 1 } })".match(OPTIONS_ID_FILTER).length, 1)
  assert.equal("const query = asId ? { 'options.id': shareId } : { shareId }".match(OPTIONS_ID_FILTER).length, 1)
  assert.equal("Slates.findOneAsync({ shareId }, { fields: { 'options.id': 1 } })".match(OPTIONS_ID_FILTER), null, 'a projection is not a read by it')
})
