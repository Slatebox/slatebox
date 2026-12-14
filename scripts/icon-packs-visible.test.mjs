// The icon picker's packs (the iconPacks publication, web/app/server/icon-packs/visible.mjs): a person's own packs come
// first and are never cut by the 500 limit; other people's visible packs fill the rest by name (edges A16, 2026-12-13: the
// publication took any 500 with no order, so on a server with many public packs a person's own could be left out).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { ICON_PACKS_MAX, iconPacksSelector, visibleIconPacksQuery } from '../web/app/server/icon-packs/visible.mjs'

// a small Mongo selector matcher: $or, $and, $ne, $in and equality, which is all the selectors use
function matches(row, sel) {
  return Object.entries(sel).every(([key, want]) => {
    if (key === '$or') return want.some((s) => matches(row, s))
    if (key === '$and') return want.every((s) => matches(row, s))
    if (want && typeof want === 'object' && '$ne' in want) return row[key] !== want.$ne
    if (want && typeof want === 'object' && '$in' in want) return want.$in.includes(row[key])
    return row[key] === want
  })
}
// rows in insertion order, as Mongo returns them with no sort: the old publication's 500 were whichever came first
function store(rows) {
  const reads = []
  const fetch = async (sel, { sort, limit } = {}) => {
    reads.push({ sel, sort, limit })
    let out = rows.filter((r) => matches(r, sel))
    if (sort?.name) out = [...out].sort((a, b) => a.name.localeCompare(b.name))
    return (limit ? out.slice(0, limit) : out).map(({ _id }) => ({ _id }))
  }
  return { fetch, reads, find: (sel) => rows.filter((r) => matches(r, sel)) }
}
const pad = (n) => String(n).padStart(4, '0')

test('a person\'s own packs are never cut, however many public packs come before them', async () => {
  const rows = []
  for (let i = 0; i < 700; i++) rows.push({ _id: `pub${pad(i)}`, userId: `someone${i}`, visibility: 'public', name: `Public ${pad(i)}` })
  rows.push({ _id: 'mine-private', userId: 'ana', visibility: 'private', name: 'Zebra icons' })
  rows.push({ _id: 'mine-public', userId: 'ana', visibility: 'public', name: 'Yak icons' })
  rows.push({ _id: 'team', userId: 'ben', orgId: 'org1', visibility: 'org', name: 'Alpha team icons' })
  rows.push({ _id: 'other-team', userId: 'cy', orgId: 'org2', visibility: 'org', name: 'Not ours' })
  rows.push({ _id: 'bens-private', userId: 'ben', visibility: 'private', name: 'Ben only' })
  const db = store(rows)
  // the old publication: any 500 visible, no order
  const before = rows.filter((r) => matches(r, visibleIconPacksQuery({ userId: 'ana', orgId: 'org1' }))).slice(0, 500).map((r) => r._id)
  assert.ok(!before.includes('mine-private'), 'the bug: with 700 public packs first, the person\'s own pack fell outside the 500')

  const shown = db.find(await iconPacksSelector(db.fetch, { userId: 'ana', orgId: 'org1' })).map((r) => r._id)
  assert.equal(shown.length, ICON_PACKS_MAX)
  assert.ok(shown.includes('mine-private') && shown.includes('mine-public'), 'both of their own')
  assert.ok(shown.includes('team'), 'their team\'s pack, by name among the rest')
  assert.ok(!shown.includes('other-team') && !shown.includes('bens-private'), 'never another team\'s or someone\'s private pack')
  // the rest are other people's, by name: the first 498 names
  const others = shown.filter((id) => !id.startsWith('mine-')).sort()
  assert.equal(others.length, ICON_PACKS_MAX - 2)
  assert.equal(db.reads[1].sort.name, 1)
  assert.equal(db.reads[1].limit, ICON_PACKS_MAX - 2, 'others fill what their own leave')
})

test('the own packs stay live in the selector (a pack made after subscribing shows); no team, no team packs', async () => {
  const rows = [{ _id: 'pub', userId: 'x', visibility: 'public', name: 'A' }, { _id: 'org', userId: 'y', orgId: 'org1', visibility: 'org', name: 'B' }]
  const db = store(rows)
  const selector = await iconPacksSelector(db.fetch, { userId: 'ana' })
  rows.push({ _id: 'new-mine', userId: 'ana', visibility: 'private', name: 'New' })
  assert.deepEqual(db.find(selector).map((r) => r._id).sort(), ['new-mine', 'pub'])
})

test('the publication reads through the selector, headers only, with no unordered limit', () => {
  const pub = readFileSync(new URL('../web/app/server/publications.js', import.meta.url), 'utf8')
  const body = pub.slice(pub.indexOf('Meteor.publish(CONSTANTS.publications.iconPacks'))
  const own = body.slice(0, body.indexOf('\n})\n'))
  assert.match(own, /iconPacksSelector\(\(query, options\) => IconPacks\.find\(query, options\)\.fetchAsync\(\), \{ userId: this\.userId, orgId: user\?\.orgId \}\)/)
  assert.match(own, /return IconPacks\.find\(selector, \{ fields: \{ icons: 0 \}, sort: \{ name: 1 \} \}\)/)
  assert.doesNotMatch(own, /limit: 500/)
})
