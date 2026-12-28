// slates.list (web/app/server/actions/slate-list.mjs): the query it builds, each entry's creation time,
// and sort "created" (the newest slate first, for the Zapier New Slate trigger); and slate-created-001
// (web/app/server/migrations/slate-created-001.mjs), which makes every slate's creation time a number.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { slateListEntry, slateListSelector, slateListSort } from '../web/app/server/actions/slate-list.mjs'
import { normalizeSlateCreated } from '../web/app/server/migrations/slate-created-001.mjs'

const agent = { kind: 'agent', userId: 'owner', tokenId: 't1', tokenName: 'Zapier', scopes: ['slates:read'] }

test('the selector: mine, the team\'s, a project\'s, and a name filter', () => {
  assert.deepEqual(slateListSelector({ userId: 'u' }), { userId: 'u' })
  assert.equal(slateListSelector({ userId: 'u', scope: 'team' }), null, 'no team, no team slates')
  assert.equal(slateListSelector({ userId: 'u', scope: 'project', projectIds: [] }), null)
  assert.deepEqual(slateListSelector({ userId: 'u', scope: 'project', projectIds: ['p1', 'f1'] }), { projectId: { $in: ['p1', 'f1'] } })
  const { $and: [mine, { 'options.name': name }, ...more] } = slateListSelector({ userId: 'u', q: 'a.b' })
  assert.deepEqual([mine, more, Object.keys(name)], [{ userId: 'u' }, [], ['$regex', '$options']])
  const found = (text) => new RegExp(name.$regex, name.$options).test(text)
  assert.deepEqual(['Plan A.B', 'a.b', 'axb', 'ab', 'a b'].map(found), [true, true, false, false, false], 'what is typed is words, never a pattern')
})

test('each entry says when the slate was made and last edited, as ISO text, or null when unknown', () => {
  const row = { shareId: 's1', userId: 'owner', created: Date.UTC(2026, 10, 28, 15), lastSaved: new Date(Date.UTC(2026, 10, 28, 16)), options: { name: 'Plan' } }
  const entry = slateListEntry(row, 'owner', 'https://app.example')
  assert.equal(entry.created, '2026-11-28T15:00:00.000Z')
  assert.equal(entry.updated, '2026-11-28T16:00:00.000Z')
  assert.equal(entry.url, 'https://app.example/canvas/s1')
  assert.equal(slateListEntry({ ...row, created: undefined }, 'owner', 'https://app.example').created, null)
  assert.equal(slateListEntry({ ...row, created: 'not a time' }, 'owner', 'https://app.example').created, null)
})

test('sort: the latest edit first by default, the newest slate first with "created"', () => {
  assert.deepEqual(slateListSort(), { lastSaved: -1 })
  assert.deepEqual(slateListSort('updated'), { lastSaved: -1 })
  assert.deepEqual(slateListSort('created'), { created: -1, _id: -1 })
})

test('slates.list passes sort to the store, refuses any other sort, and lists created', async () => {
  const asked = []
  const deps = {
    loadUser: async () => ({ _id: 'owner' }),
    appOrigin: () => 'https://app.example',
    listSlates: async (query) => {
      asked.push(query)
      return [{ shareId: 'new', userId: 'owner', created: 2000, lastSaved: 2000, options: { name: 'New' } }, { shareId: 'old', userId: 'owner', created: 1000, lastSaved: 3000, options: { name: 'Old' } }]
    },
  }
  const registry = createAppRegistry({ deps })
  const created = await registry.run(agent, 'slates.list', { sort: 'created', limit: 100 })
  assert.equal(asked.at(-1).sort, 'created')
  assert.deepEqual(created.body.slates.map((s) => [s.shareId, s.created]), [['new', new Date(2000).toISOString()], ['old', new Date(1000).toISOString()]])
  await registry.run(agent, 'slates.list', {})
  assert.equal(asked.at(-1).sort, 'updated', 'the default')
  await assert.rejects(registry.run(agent, 'slates.list', { sort: 'name' }), (error) => error.status === 400)
  const output = registry.get('slates.list').output.properties.slates.items.properties
  assert.deepEqual(output.created.type, ['string', 'null'])
})

test('slates.list: kinds and notKinds reach the store as tags; a word that is no kind, or one in both, is refused and lists nothing', async () => {
  const asked = []
  const registry = createAppRegistry({ deps: { loadUser: async () => ({ _id: 'owner' }), appOrigin: () => 'https://app.example', listSlates: async (query) => { asked.push(query); return [] } } })
  const list = (input) => registry.run(agent, 'slates.list', input)
  await list({ kinds: 'design, 3D ,design', notKinds: 'recipe:github-architecture' })
  assert.deepEqual([asked.at(-1).only, asked.at(-1).not], [['design', '3d'], ['recipe:github-architecture']])
  await list({ notKinds: 'private' })
  assert.deepEqual([asked.at(-1).only, asked.at(-1).not], [[], ['private']])
  await list({})
  assert.equal('only' in asked.at(-1) || 'not' in asked.at(-1), false, 'none asked: the list as it always was')
  const before = asked.length
  for (const [input, field] of [[{ kinds: 'desing' }, 'kinds'], [{ notKinds: 'design, sketch' }, 'notKinds'], [{ kinds: 'design', notKinds: 'design' }, 'notKinds']]) {
    await assert.rejects(list(input), (error) => error.status === 400 && error.details?.field === field, JSON.stringify(input))
  }
  assert.equal(asked.length, before, 'nothing was listed')
})

// Raw collections, in memory: the find / findOne / updateOne the migration uses.
function memoryRaw(rows) {
  const holds = (doc, q) => Object.entries(q).every(([key, want]) => {
    if (want && typeof want === 'object' && !(want instanceof Date)) {
      if ('$type' in want) return want.$type === 'date' ? doc[key] instanceof Date : typeof doc[key] === want.$type
      if ('$exists' in want) return (key in doc) === want.$exists
    }
    return doc[key] === want
  })
  return {
    rows,
    find: (q) => ({ toArray: async () => rows.filter((doc) => holds(doc, q)).map((doc) => ({ ...doc })) }),
    findOne: async (q) => rows.find((doc) => holds(doc, q)) || null,
    updateOne: async (q, update) => {
      const doc = rows.find((d) => holds(d, q))
      if (doc) Object.assign(doc, update.$set)
      return { matchedCount: doc ? 1 : 0 }
    },
  }
}

test('slate-created-001: a Date becomes milliseconds, a missing time comes from the first revision, nothing else moves', async () => {
  const slates = memoryRaw([
    { _id: 'a', created: new Date(1000), revision: 4, lastSaved: 9000 },
    { _id: 'b', revision: 2, lastSaved: 8000 },
    { _id: 'c', revision: 1 },
    { _id: 'd', created: 7000, revision: 3 },
  ])
  const events = memoryRaw([{ _id: 'b:1', at: 2500 }, { _id: 'd:1', at: 1 }])
  const report = await normalizeSlateCreated({ slates, events, log: {} })
  assert.deepEqual(report, { converted: 1, backfilled: 1, unknown: 1 })
  assert.deepEqual(slates.rows, [
    { _id: 'a', created: 1000, revision: 4, lastSaved: 9000 },
    { _id: 'b', created: 2500, revision: 2, lastSaved: 8000 },
    { _id: 'c', revision: 1 },
    { _id: 'd', created: 7000, revision: 3 },
  ])
  // Run again (every boot): nothing more to do but the slate with no first revision.
  assert.deepEqual(await normalizeSlateCreated({ slates, events, log: {} }), { converted: 0, backfilled: 0, unknown: 1 })
})

test('with 3D switched off, 3d is no kind to list by: not described, and refused like any word that is none', async () => {
  const was = process.env.SLATEBOX_3D
  try {
    for (const [word, there] of [['0', false], ['1', true]]) {
      process.env.SLATEBOX_3D = word
      const registry = createAppRegistry({ deps: { loadUser: async () => ({ _id: 'owner' }), appOrigin: () => 'https://app.example', listSlates: async () => [] } })
      const { kinds, notKinds } = registry.get('slates.list').input.properties
      assert.deepEqual([kinds, notKinds].map(({ description }) => /\b3d\b/i.test(description)), [there, there])
      assert.match(kinds.description, /import \(an imported diagram\), (3d, )?recipe \(kept/)
      const asked = registry.run(agent, 'slates.list', { kinds: '3d' })
      if (there) assert.deepEqual((await asked).body.slates, [])
      else await assert.rejects(asked, (error) => error.status === 400 && error.details?.field === 'kinds')
    }
  } finally {
    if (was === undefined) delete process.env.SLATEBOX_3D
    else process.env.SLATEBOX_3D = was
  }
})
