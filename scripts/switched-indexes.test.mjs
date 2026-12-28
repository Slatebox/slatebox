// Indexes only a switched-off feature reads by (server/indexes/all.mjs SWITCHED_INDEXES) are made by that feature's own
// start, only while its switch is on. Most are on collections that are in use on every server, so a server that never turned
// the feature on must not build them. Run through the server's own start over the in-memory database.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/switched-indexes.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'

process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
const { Meteor } = meteor
globalThis.Meteor = Meteor // the shared code reads the switches from here, as in the app
const app = '../web/app/server'
const { ALL_INDEXES, SWITCHED_INDEXES } = await import(`${app}/indexes/all.mjs`)
const { toSpec } = await import(`${app}/indexes/ensure.mjs`)

// what a start runs, kept to run again with other settings
const starts = []
const { startup } = Meteor
Meteor.startup = (fn) => { starts.push(fn); return startup(fn) }
const wallet = await import(`${app}/methods/wallet.js`)
meteor.mock('server/methods/wallet', { ...wallet, refundBalance: async () => {} })
await import(`${app}/connections/meteor.js`)
const { startReportTimers } = await import(`${app}/slate-reports/meteor.js`)
Meteor.startup = startup
const forgetting = starts.filter((fn) => String(fn).includes('whenConnectionEnds('))

const label = (row) => { const spec = toSpec(row); return `${spec.collection}.${spec.name}` }
const names = (rows) => rows.map(label).sort()
const switched = Object.values(SWITCHED_INDEXES).flat()

// what is there now; nothing for one that is held back
const listed = (name) => Promise.race([meteor.db[name].indexes(), new Promise((resolve) => { setTimeout(resolve, 20, []) })])
const settle = () => new Promise((resolve) => { setTimeout(resolve, 200) })

async function madeWith({ connections, reports, holding = () => {} }) {
  Meteor.settings.connections = connections
  Meteor.settings.public = { ...Meteor.settings.public, slateReports: { on: reports } }
  const made = new Set()
  const wanted = new Set(switched.map((row) => row[0]))
  const before = new Map()
  for (const name of wanted) before.set(name, (await meteor.db[name].indexes()).length)
  meteor.resetDb()
  holding()
  assert.equal(forgetting.length, 1)
  await forgetting[0]()
  await startReportTimers(() => {})
  await settle()
  for (const name of wanted) for (const index of (await listed(name)).slice(before.get(name))) made.add(`${name}.${index.name}`)
  return [...made].sort()
}

test('no index of a switched-off feature is declared for every server', () => {
  assert.equal(SWITCHED_INDEXES.connections.length, 16)
  assert.equal(SWITCHED_INDEXES.slateReports.length, 12)
  const everywhere = new Set(names(ALL_INDEXES))
  assert.deepEqual(names(switched).filter((name) => everywhere.has(name)), [])
  // nor one that names their own collections under another key
  const own = ['endedConnections', 'slateReports', 'slateReportCases', 'personBlocks']
  assert.deepEqual(ALL_INDEXES.map(toSpec).filter((spec) => own.includes(spec.collection)), [])
})

// One after another, off first: the in-memory database keeps an index once it is made, as a real one does.
test('off, the start makes none of them; reporting makes its own group and no other', async () => {
  assert.deepEqual(await madeWith({ connections: undefined, reports: false }), [])
  assert.deepEqual(await madeWith({ connections: { forgetOnEnd: 'yes' }, reports: false }), [], 'only true turns it on')
  assert.deepEqual(await madeWith({ connections: undefined, reports: true }), names(SWITCHED_INDEXES.slateReports))
})

test('forgetting makes its own group and no other, and looks for nothing in the large collections before it is there', async () => {
  const { db } = meteor
  let open = null
  const held = new Promise((resolve) => { open = resolve })
  const { indexes } = db.slateEvents // the last one of the group
  const { find } = db.slateApiTokens
  let reads = 0
  db.slateApiTokens.find = (...args) => { reads += 1; return find.apply(db.slateApiTokens, args) }
  const { connectionEnded } = await import(`${app}/connections/soon.mjs`)
  try {
    const before = await madeWith({ connections: { forgetOnEnd: true }, reports: false, holding: () => { db.slateEvents.indexes = async () => { await held; return indexes.call(db.slateEvents) } } })
    db.slateEvents.indexes = indexes
    assert.deepEqual(before, names(SWITCHED_INDEXES.connections).filter((name) => !name.startsWith('slateEvents.')))
    connectionEnded()
    await settle()
    assert.equal(reads, 0, 'not yet')
    open()
    await settle()
    assert.ok((await indexes.call(db.slateEvents)).some((index) => index.name === 'actor.tokenId_1'))
    connectionEnded()
    await settle()
    assert.ok(reads > 0, 'now')
  } finally {
    open()
    db.slateEvents.indexes = indexes
    db.slateApiTokens.find = find
  }
})
