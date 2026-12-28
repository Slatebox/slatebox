// The tags of a list of 5,000 slates on a real MongoDB (server/slate-kinds): old slates are marked in steps that each stay
// short, a list that is marked is answered from the index alone, and a save beside the marking keeps its own mark.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mongoUnavailable, openDatabase } from './rooms-mongo.mjs'
import { MARK_MS, createSlateKinds } from '../web/app/server/slate-kinds/core.mjs'
import { PRESENTATION_SLATE_INDEX, SLATE_KINDS_INDEX } from '../web/app/server/indexes/slates.mjs'

const COUNT = 5000
const notes = (page) => Array.from({ length: 30 }, (_, i) => ({ options: { id: `n${i}`, text: 'Some words on a note '.repeat(6), xPos: i * 40, yPos: 10, ...(page && i === 0 && { page: { name: 'Front' } }) }, relationships: {} }))

test('5,000 slates: marked in short steps, then counted and filtered from the index', { skip: mongoUnavailable() }, async (t) => {
  const { db, close } = await openDatabase('slatebox_slate_kinds_')
  try {
    const slates = db.collection('slates')
    const presentations = db.collection('slatePresentations')
    for (let at = 0; at < COUNT; at += 500) {
      await slates.insertMany(Array.from({ length: 500 }, (_, k) => at + k).map((i) => ({ _id: `s${i}`, shareId: `h${i}`, userId: 'ana', revision: 1, lastSaved: i, projectId: null, nodes: notes(i % 4 === 0), options: { id: `s${i}`, name: `Slate ${i}`, isPrivate: i % 5 !== 0, isPublic: i % 5 === 0, isUnlisted: false } })))
    }
    await presentations.insertMany(Array.from({ length: 500 }, (_, i) => ({ _id: `d${i}`, slateShareId: `h${i * 10}`, userId: 'ana' })))
    await slates.createIndex(SLATE_KINDS_INDEX.key, { name: SLATE_KINDS_INDEX.name })
    await presentations.createIndex(PRESENTATION_SLATE_INDEX.key, { name: PRESENTATION_SLATE_INDEX.name })
    const kinds = createSlateKinds({ slates, presentations })
    const list = { query: { $and: [{ userId: 'ana' }] }, userId: 'ana' }

    let rounds = 0
    let longest = 0
    let got
    do {
      const from = performance.now()
      got = await kinds.tags(list)
      longest = Math.max(longest, performance.now() - from)
      rounds += 1
      assert.ok(rounds < 100)
    } while (got.left)
    assert.ok(longest < MARK_MS * 4, `the longest step took ${Math.round(longest)} ms`)
    assert.deepEqual(got.tags.map(({ id, count }) => [id, count]), [['plain', 3500], ['design', 1250], ['presentation', 500], ['private', 4000], ['public', 1000]])

    const plan = await slates.find(list.query, { projection: { _id: 1, shareId: 1, projectId: 1, kindMark: 1, 'options.isPublic': 1, 'options.isUnlisted': 1 } }).sort({ lastSaved: -1 }).explain('executionStats')
    assert.equal(plan.executionStats.totalDocsExamined, 0, 'no slate is read to count them')
    const times = []
    for (let i = 0; i < 10; i += 1) { const from = performance.now(); await (i % 2 ? kinds.tags(list) : kinds.pick({ ...list, only: ['design'], not: ['public'] })); times.push(performance.now() - from) }
    times.sort((a, b) => a - b)
    t.diagnostic(`marking: ${rounds} steps, the longest ${Math.round(longest)} ms; then a count or a filter: ${Math.round(times[5])} ms in the middle, ${Math.round(times[9])} at most`)
    assert.ok(times[5] < 1500, `${Math.round(times[5])} ms`)
    const picked = await kinds.pick({ ...list, only: ['design'], not: ['public'] })
    assert.equal(picked.ids.length, 1000)
    assert.equal(picked.ids[0], 's4996', 'the latest saved first')
  } finally { await close() }
})
