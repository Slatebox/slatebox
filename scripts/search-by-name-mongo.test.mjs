// A slate saved before its search fields held plain letters too is found by its name, on a real MongoDB; nothing else about a list changes.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/search-by-name-mongo.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { mongoUnavailable, openDatabase } from './rooms-mongo.mjs'
import { askedBothWays } from '../web/app/imports/api/common/search-fold.mjs'
import { alsoByName } from '../web/app/server/common/search-by-name.mjs'
import { slatesByOwnerName, slateSort } from '../web/app/server/projects/core.mjs'
import { edgeNGrams } from '../web/app/server/slate-search-fields.mjs'

test('an older slate is found by its name in either form, among the listed ones only', { skip: mongoUnavailable() }, async () => {
  const { db, close } = await openDatabase('slatebox_search_name_')
  try {
    const slates = db.collection('slates')
    const rows = { raised: ['me', 'Cutting CO₂ at home', 'heat pump'], plain: ['me', 'Cutting CO2 at work'], area: ['me', 'Paint, kg/m²'], hour: ['me', '1½ hour workshop'], art: ['me', 'Party list'], road: ['me', 'M25 and back'], theirs: ['you', 'CO₂ of others'] }
    // the fields as they were written before this
    for (const [_id, [userId, name, text = '']] of Object.entries(rows)) await slates.insertOne({ _id, userId, options: { name, searchName: edgeNGrams(name), searchDescription: '', searchText: edgeNGrams(text) } })
    await slates.createIndex({ 'options.searchName': 'text', 'options.searchDescription': 'text', 'options.searchText': 'text' })
    const find = (parts, projection) => slates.find({ $and: parts }, { projection }).toArray()
    const ask = async (asked, more = []) => {
      const query = [{ userId: 'me' }, { $text: { $search: askedBothWays(asked) } }]
      const searched = more.length ? [...query, ...more] : query
      const $and = await alsoByName({ query, searched, asked, find })
      // every way a page may sort (projects/core.mjs slateSort), and the count
      const found = (await slates.find({ $and }).sort({ _id: 1 }).toArray()).map((row) => row._id)
      for (const [sort, options] of [[{ lastSaved: -1 }, {}], [slateSort('name', 'asc').sort, { collation: { locale: 'en', strength: 2 } }], [slateSort('created', 'desc').sort, {}]])
        assert.deepEqual((await slates.find({ $and }, options).sort(sort).toArray()).map((row) => row._id).sort(), found, `${asked}: ${JSON.stringify(sort)}`)
      assert.deepEqual((await slatesByOwnerName({ slates, users: db.collection('users') }, { $and }, { dir: 'asc', skip: 0, limit: 50 })).map((row) => row._id).sort(), found, `${asked}: by owner`)
      assert.equal(await slates.countDocuments({ $and }), found.length)
      return found
    }
    for (const [asked, want] of [['CO2', ['plain', 'raised']], ['co₂', ['plain', 'raised']], ['m2', ['area']], ['1½', ['hour']], ['1½ hour', ['hour']], ['workshop CO2', ['hour', 'plain', 'raised']], ['pump', ['raised']], ['art', []], ['nowhere', []],
      ['"CO₂ at"', ['raised']], ['cutting -home', ['plain']], ['CO2 (', ['plain', 'raised']], ['.*', []]]) assert.deepEqual(await ask(asked), want, asked)
    // what a board keeps back is still judged apart (search-for-reader.mjs): its slate comes by its name, which is on the list anyway
    assert.deepEqual(await ask('pump', [{ _id: { $nin: ['raised'] } }]), [])
    assert.deepEqual(await ask('CO2', [{ _id: { $nin: ['plain'] } }]), ['plain', 'raised'])
    const plainList = [{ userId: 'me' }]
    assert.equal(await alsoByName({ query: plainList, asked: '', find }), plainList, 'a list without a search is the one there was')
    assert.deepEqual(await alsoByName({ query: [], asked: 'x', find }), [])
    const bare = [{ $text: { $search: 'CO₂ co2' } }]
    assert.equal(await alsoByName({ query: bare, asked: 'CO2', find }), bare, 'without a list to keep to, no names of everybody\'s slates')
  } finally { await close() }
})
