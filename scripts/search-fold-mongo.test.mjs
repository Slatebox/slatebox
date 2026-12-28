// The same search on a real MongoDB, whose patterns and text search are not JavaScript's.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/search-fold-mongo.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { mongoUnavailable, openDatabase } from './rooms-mongo.mjs'
import { askedBothWays, wordsPattern } from '../web/app/imports/api/common/search-fold.mjs'
import { searchFieldsOf } from '../web/app/server/slate-search-fields.mjs'

test('names and notes are found in either form, and stay as typed', { skip: mongoUnavailable() }, async () => {
  const { db, close } = await openDatabase('slatebox_search_fold_')
  try {
    const slates = db.collection('slates')
    const rows = { raised: 'Cutting CO₂ at home', plain: 'Cutting CO2 at work', area: 'Areas in m²', square: 'Areas in ㎡', bold: '𝐁𝐨𝐥𝐝 ideas', other: 'Lunch' }
    for (const [_id, name] of Object.entries(rows)) {
      const row = { options: { name: 'slate' }, nodes: [{ options: { text: name } }] }
      await slates.insertOne({ _id, options: { name, ...searchFieldsOf(row) } })
    }
    await slates.createIndex({ 'options.searchName': 'text', 'options.searchDescription': 'text', 'options.searchText': 'text' })
    const ids = async (query) => (await slates.find(query).toArray()).map((row) => row._id).sort()
    for (const [asked, want] of [['co2', ['plain', 'raised']], ['CO₂', ['plain', 'raised']], ['m2', ['area', 'square']], ['m²', ['area', 'square']], ['Bold', ['bold']], ['x'.repeat(3000), []], ['a1 '.repeat(200), []]])
      assert.deepEqual(await ids({ 'options.name': wordsPattern(asked) }), want, `name: ${asked.slice(0, 9)}`)
    for (const [asked, want] of [['co2', ['plain', 'raised']], ['CO₂', ['plain', 'raised']], ['m2', ['area', 'square']], ['m²', ['area', 'square']], ['bold', ['bold']], ['cutting -CO₂', []], ['"in m²"', ['area']], ['lunch', ['other']]])
      assert.deepEqual(await ids({ $text: { $search: askedBothWays(asked) } }), want, `notes: ${asked}`)
    assert.equal((await slates.findOne({ _id: 'raised' })).options.name, rows.raised)
  } finally { await close() }
})
