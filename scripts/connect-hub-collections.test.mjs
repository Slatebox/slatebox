// Slatebox Cloud Connect's hub on Cloud (enterprise/server/connect-hub/meteor.js) makes each of its
// Mongo collections once. Meteor throws "There is already a collection named …" on a second
// new Mongo.Collection of the same name, and the hub's indexes are made at start only when
// settings.cloudConnect.enabled is set: a second raw('connectHandoffs') there crash-looped Cloud the
// moment Connect was switched on (TEST, 2026-12-17), while every test with Connect off stayed green.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('../enterprise/server/connect-hub/meteor.js', import.meta.url), 'utf8')
const code = source.split('\n').filter((line) => !line.trim().startsWith('//')).join('\n')

test('each connect-hub collection is constructed exactly once', () => {
  const made = [...code.matchAll(/(?:\braw|new Mongo\.Collection)\(\s*['"]([A-Za-z0-9_]+)['"]/g)].map((m) => m[1])
  assert.ok(made.length >= 6, `found the hub's collections (${made.join(', ')})`)
  const twice = made.filter((name, at) => made.indexOf(name) !== at)
  assert.deepEqual(twice, [], `made more than once: ${twice.join(', ')}`)
})

test('the indexes made when Connect is on use the collections made at load', () => {
  const start = code.indexOf('if (hubOn()) Promise.all([')
  assert.ok(start > 0, 'the index block is there')
  const block = code.slice(start, code.indexOf(']).catch', start))
  assert.doesNotMatch(block, /\braw\(|new Mongo\.Collection/, 'no collection is constructed inside startHub')
  for (const name of ['handoffs', 'states', 'seen', 'installs', 'grants']) assert.match(block, new RegExp(`collections\\.${name}\\.createIndex`))
})
