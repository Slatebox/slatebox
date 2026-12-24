// The Slates page's search: a note a board still keeps back is found by nobody who may not edit the slate, and nothing tells of it.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/search-for-reader.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { findsIn, searchForReader } from '../web/app/server/common/search-for-reader.mjs'
import { searchFieldsOf } from '../web/app/server/slate-search-fields.mjs'

const board = (laneId) => ({ kind: 'workshop', workshop: { version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((id) => ({ id, label: id })), cards: [{ id: 'chip', label: 'chip', laneId }],
  quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip'] }] },
  behaviour: { version: 1, rev: 1, rules: [{ id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'p', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes: ['answer'] }] } } })
const slate = (_id, texts, extra = {}) => {
  const row = { _id, userId: 'owner', options: { name: 'Plan', description: 'For Spain' }, nodes: Object.entries(texts).map(([id, text]) => ({ options: { id, text, xPos: 0, yPos: 0, width: 100, height: 50 }, relationships: { associations: [] } })), ...extra }
  return { ...row, options: { ...row.options, ...searchFieldsOf(row) } }
}
const SAID = { intro: 'Your turn', answer: 'Quokka sales tripled' }
// a stand-in for the collection: MongoDB's text search over the stored search fields, hidden words and all
const store = (rows) => {
  const seen = []
  const fits = (row, part) => Object.entries(part).every(([key, want]) => {
    if (key === '$text') return findsIn({ options: { name: Object.values(searchFieldsOf(row)).join(' ') }, nodes: [] }, want.$search)
    if (key === '$or') return want.some((one) => fits(row, one))
    if (key === 'boards') return Boolean(row.boards)
    if (key.startsWith('creative.')) return Boolean(row.creative?.model.workshop.behaviour.rules.some((rule) => rule.kind === want))
    if (want?.$in) return want.$in.includes(row[key]); if (want?.$nin) return !want.$nin.includes(row[key]); if (want?.$ne) return row[key] !== want.$ne
    return row[key] === want
  })
  return { seen, find: async (parts) => { seen.push(parts); return rows.filter((row) => parts.every((part) => fits(row, part))) } }
}
const search = async (rows, asked, { edits = [], userId = 'reader' } = {}) => {
  const { find } = store(rows), query = [{ orgId: 'A' }, { $text: { $search: asked } }]
  return (await find(await searchForReader({ query, asked, userId, find, mayEdit: async (row) => edits.includes(row._id) }))).map((row) => row._id)
}

test('a hidden word finds nothing for somebody who may only look, and does for whoever may edit or once the board is answered', async () => {
  for (const [name, place] of [['the first board', (model) => ({ creative: { model } })], ['a further board', (model) => ({ boards: { b2: { model } } })]]) {
    const rows = (laneId) => [slate('s1', SAID, { orgId: 'A', ...place(board(laneId)) }), slate('s2', { a: 'Something else' }, { orgId: 'A' }), slate('s3', { a: 'Quokka in sight' }, { orgId: 'A' })]
    for (const asked of ['quokka', 'Quokk', 'tripled', 'the quokka sales', '"quokka"', 'QUÓKKA']) {
      assert.equal((await search(rows('tray'), asked)).includes('s1'), false, `${name}: ${asked}`)
    }
    assert.deepEqual(await search(rows('tray'), 'quokka'), ['s3'], 'the others are found as ever')
    assert.deepEqual(await search(rows('tray'), 'quokka', { edits: ['s1'] }), ['s1', 's3']); assert.deepEqual(await search(rows('tray'), 'quokka', { userId: 'owner' }), ['s1', 's3'])
    assert.deepEqual(await search(rows('yes'), 'quokka'), ['s1', 's3'], 'answered')
  }
})

test('nothing in what is found tells of it: a word in sight finds the slate, also beside "-hidden"', async () => {
  const rows = [slate('s1', SAID, { orgId: 'A', creative: { model: board('tray') } }), slate('s2', { a: 'Your turn too' }, { orgId: 'A' })]
  for (const asked of ['turn', 'turn -quokka', 'turn -"quokka"', 'turn quokka', 'spain', 'plan', 'turns']) assert.deepEqual((await search(rows, asked)).sort(), ['s1', 's2'], asked)
  assert.deepEqual(await search(rows, 'turn -your'), []); assert.deepEqual(await search(rows, 'nowhere'), [])
})

test('without such a slate, or without a search, the query is the one there was; the list asks it here', async () => {
  const { find, seen } = store([slate('s1', SAID, { orgId: 'A' })]), text = [{ orgId: 'A' }, { $text: { $search: 'quokka' } }], plainList = [{ orgId: 'A' }]
  const same = async (query, asked) => (await searchForReader({ query, asked, userId: 'reader', find, mayEdit: async () => false })) === query
  assert.ok(await same(plainList, undefined)); assert.ok(await same(plainList, '')); assert.equal(seen.length, 0); assert.ok(await same(text, 'quokka'))
  const list = readFileSync(new URL('../web/app/server/methods/slates.js', import.meta.url), 'utf8')
  assert.match(list, /const queryable = opts\.type === 'mine' \? sFilter : await searchForReader\(\{\n\s+query: sFilter, asked: opts\.filterString, userId: user\._id,/)
  assert.match(list, /'count'\)[\s\S]*slatesByOwnerName\(\{[^\n]*\{ \$and: queryable \}/, 'and the count and the pages go by it')
})
