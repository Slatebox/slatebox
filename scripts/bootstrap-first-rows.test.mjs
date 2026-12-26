// The rows a new database gets at the first start (web/app/server/bootstrap/first-rows.mjs), with servers that start together.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { putOnce, seedGuides, seedTags, seedTemplate } from '../web/app/server/bootstrap/first-rows.mjs'
import { templateCategories } from '../web/app/server/bootstrap/template-categories.mjs'

const template = JSON.parse(readFileSync(new URL('../web/app/server/bootstrap/proConTemplate.json', import.meta.url)))
const turn = () => new Promise((resolve) => { setImmediate(resolve) })
const taken = () => Object.assign(new Error('E11000 duplicate key error'), { code: 11000 })
const at = (row, path) => path.split('.').reduce((value, key) => value?.[key], row)

// A collection as the servers share it: every call takes a turn, so servers that look at the same time all find nothing.
function collection(rows = [], { upsertCollides = false } = {}) {
  const held = new Map(rows.map((row) => [row._id, structuredClone(row)]))
  let made = 0
  const find = (query = {}) => [...held.values()].find((row) => Object.entries(query).every(([path, value]) => at(row, path) === value))
  return {
    rows: () => [...held.values()],
    find: () => ({ async fetchAsync() { await turn(); return structuredClone([...held.values()]) } }),
    async findOneAsync(query) { await turn(); return structuredClone(find(query)) },
    async insertAsync(row) { await turn(); const _id = row._id ?? `made-${++made}`; if (held.has(_id)) throw taken(); held.set(_id, { ...structuredClone(row), _id }) },
    async upsertAsync({ _id }, { $setOnInsert }) { await turn(); if (!held.has(_id)) held.set(_id, { _id, ...structuredClone($setOnInsert) }); else if (upsertCollides) throw taken() },
    async updateAsync(query, { $set }) { await turn(); const row = find(query); if (row) for (const [path, value] of Object.entries($set)) { const keys = path.split('.'), last = keys.pop(); keys.reduce((o, key) => (o[key] ??= {}), row)[last] = value } },
  }
}
const atOnce = (start, servers = 3) => Promise.all(Array.from({ length: servers }, start))

for (const upsertCollides of [false, true]) {
  test(`servers that start together on a new database all go on, and every row is there once${upsertCollides ? ' (the database reports the taken key)' : ''}`, async () => {
    const [slates, guides, settings, tags] = Array.from({ length: 4 }, () => collection([], { upsertCollides }))
    await atOnce(async () => {
      await seedGuides({ guides, settings, type: 'videoMetaData' })
      await seedTemplate({ slates, template })
      await seedTags({ tags, categories: templateCategories })
    })
    assert.deepEqual(slates.rows(), [template])
    assert.deepEqual(guides.rows().map((row) => row.path).sort(), ['/', '/canvas'])
    assert.deepEqual(settings.rows().map((row) => [row.type, row.path]).sort(), [['videoMetaData', '/'], ['videoMetaData', '/canvas']])
    assert.equal(tags.rows().length, templateCategories.length)
    assert.equal(new Set(tags.rows().map((row) => row.urlTitle)).size, templateCategories.length)
  })
}

test('a database that has its rows keeps them, under the ids they were given', async () => {
  const guides = collection([{ _id: 'old', path: '/', title: 'Ours', id: 'x' }]), settings = collection(), tags = collection([{ _id: 'old', title: 'Ours' }])
  const slates = collection([{ ...template, options: { ...template.options, name: 'Renamed', templatePrompt: 'old words' } }])
  await atOnce(async () => {
    await seedGuides({ guides, settings, type: 'videoMetaData' })
    await seedTags({ tags, categories: templateCategories })
    await seedTemplate({ slates, template })
  })
  assert.equal(guides.rows().length, 1)
  assert.equal(settings.rows().length, 0)
  assert.equal(tags.rows().length, 1)
  assert.equal(slates.rows()[0].options.templatePrompt, template.options.templatePrompt)
  assert.equal(slates.rows()[0].options.name, 'Renamed')
})

test('a start that was ended in the middle: the next one writes what is missing, and nothing after that', async () => {
  const ended = (collection, after) => ({ ...collection, async upsertAsync(...row) { if (after-- <= 0) throw new Error('ended here'); return collection.upsertAsync(...row) } })
  const guides = collection(), settings = collection(), tags = collection()
  await assert.rejects(seedTags({ tags: ended(tags, 5), categories: templateCategories }), /ended here/)
  await assert.rejects(seedGuides({ guides: ended(guides, 1), settings, type: 'videoMetaData' }), /ended here/)
  assert.deepEqual([tags.rows().length, guides.rows().length], [5, 1])
  for (let start = 0; start < 2; start += 1) {
    await seedTags({ tags: start ? ended(tags, 0) : tags, categories: templateCategories })
    await seedGuides({ guides: start ? ended(guides, 0) : guides, settings: start ? ended(settings, 0) : settings, type: 'videoMetaData' })
    assert.deepEqual([tags.rows().length, guides.rows().length, settings.rows().length], [templateCategories.length, 2, 2])
  }
})

test('any other error still stops the start, and a row without an _id is refused', async () => {
  await assert.rejects(putOnce({ upsertAsync: async () => { throw new Error('no space left') } }, { _id: 'a' }), /no space left/)
  await assert.rejects(putOnce(collection(), { title: 'a' }), /_id of its own/)
})

test('the start-up file itself inserts nothing: it looked, then inserted, and a second server ended', () => {
  const code = readFileSync(new URL('../web/app/server/bootstrap/all.js', import.meta.url), 'utf8').split('\n').filter((line) => !/^\s*\/\//.test(line)).join('\n')
  assert.doesNotMatch(code, /insert(Async|One|Many)?\(/)
  for (const call of ['seedGuides', 'seedTags', 'seedTemplate']) assert.match(code, new RegExp(`await ${call}\\(`))
})
