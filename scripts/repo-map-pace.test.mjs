// How fast all servers together ask GitHub: a steady rate, places in a line, one pause for all of them when GitHub
// refuses, maps made ahead in quiet moments, and a removal that holds at once. No test here asks GitHub anything.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWindowQuota } from '../web/app/server/actions/rate-limit.mjs'
import { MAP_QUOTAS } from '../web/app/imports/api/common/repo-map/setting.mjs'
import { repoOf } from '../web/app/imports/api/common/repo-map/address.mjs'
import { KEEP, createRepoMaps } from '../web/app/server/repo-map/core.mjs'
import { PACE, createPace } from '../web/app/server/repo-map/pace.mjs'
import { SourceError } from '../web/app/server/repo-map/git-source.mjs'
import { createMapRoutes } from '../web/app/server/repo-map/routes.mjs'
import { waitWords } from '../web/app/server/repo-map/page.mjs'
import { WELL_KNOWN, preparedOf } from '../web/app/server/repo-map/well-known.mjs'
import { layoutOf } from '../web/app/imports/api/common/repo-map/layout.mjs'
import { collection } from './lib/fake-rows.mjs'

const MIN = 60_000
const at = (repo) => repoOf(...repo.split('/'))
const mapFor = (found) => {
  const map = { v: 1, repo: found.repo, sha: found.sha, branch: 'main', name: 'x', about: null, languages: [], files: { all: 3, code: 3, read: 3 }, left: {}, frames: [], lines: [], way: [], boxes: [{ id: 'p:a', kind: 'part', role: 'library', name: 'a', at: [{ file: 'a.js', line: 1 }], files: 3, dir: 'a' }] }
  return { map, layouts: { wide: layoutOf(map, 'wide'), tall: layoutOf(map, 'tall') } }
}
/** A cluster: so many servers over one database, and a GitHub that counts what it is asked. */
function cluster({ servers = 24, quotas = {}, keep = KEEP, room } = {}) {
  const w = { time: 1_800_000_000_000, asked: [], fail: null, sha: 'a'.repeat(40), rows: collection(), counts: collection() }
  const limits = { ...MAP_QUOTAS, ...quotas }
  const now = () => w.time
  w.pods = Array.from({ length: servers }, () => createRepoMaps({
    rows: w.rows, now, keep, quotas: () => limits, quota: createWindowQuota({ collection: w.counts, now }), ...(room && { room }),
    head: async (a) => { w.asked.push(w.time); if (w.fail) throw w.fail; return { ...(w.renamed || a), sha: w.sha, branch: 'main' } },
    scan: async (a) => { if (w.failScan) throw w.failScan; return mapFor(a) },
  }))
  return w
}

test('a burst across 24 servers: a few start, the rest get places a steady step apart, and past the line it says so', async () => {
  const w = cluster()
  const answers = []
  for (let i = 0; i < 60; i++) answers.push(await w.pods[i % 24].get(at(`a/r${i}`), { address: `v${i}`, waitMs: 500 }))
  const ready = answers.filter((a) => a.state === 'ready').length
  const line = answers.filter((a) => a.wait)
  assert.equal(ready, PACE.reserve)
  assert.equal(line.length, 15)
  assert.deepEqual(line.slice(0, 3).map((a) => a.wait), [60, 120, 180])
  const full = answers.filter((a) => a.code === 'full')
  assert.equal(full.length, 60 - ready - line.length)
  assert.ok(full.every((a) => a.retryAfter > 0))
  assert.equal(w.asked.length, ready, 'GitHub is asked only by those that started')
  // the place is kept on the repository: any server, at its time and not before, and it costs its asker nothing more
  assert.equal((await w.pods[3].get(at('a/r5'), { address: 'other', waitMs: 500 })).wait, 60)
  w.time += MIN
  assert.equal((await w.pods[9].get(at('a/r5'), { address: 'other', waitMs: 500 })).state, 'ready')
})

test('servers that ask in the same moment get places of their own, never the same one twice', async () => {
  const rows = collection()
  const time = 1_800_000_000_000
  const paces = Array.from({ length: 5 }, () => createPace({ rows, now: () => time, perHour: () => 60 }))
  await paces[0].place()
  const got = await Promise.all(paces.map((p) => p.place()))
  const waits = got.filter((g) => !g.full).map((g) => g.wait).sort((x, y) => x - y)
  assert.deepEqual(waits, [0, 0, 0, 0, MIN])
})

test('while GitHub is left alone, asking costs a visitor nothing', async () => {
  const w = cluster()
  w.fail = new SourceError('busy')
  await w.pods[0].get(at('a/one'), { address: 'x', waitMs: 500 })
  const counts = JSON.stringify([...w.counts.docs.values()])
  for (const r of ['a/two', 'a/three']) assert.equal((await w.pods[1].get(at(r), { address: 'y', waitMs: 500 })).code, 'busy')
  assert.equal(JSON.stringify([...w.counts.docs.values()]), counts)
})

test('whatever is thrown at it, GitHub is asked no more than the rate in any hour', async () => {
  const w = cluster({ quotas: { perDay: 1e6 } })
  let n = 0
  // (as the pages do: who has a place asks again)
  const line = new Set()
  for (let s = 0; s < 3 * 3600; s += 20) {
    w.time += 20_000
    for (const repo of line) if ((await w.pods[n % 24].get(at(repo), { address: 'v', waitMs: 100 })).state === 'ready') line.delete(repo)
    for (let k = 0; k < 4; k++) {
      n += 1
      if ((await w.pods[n % 24].get(at(`a/r${n}`), { address: `v${n}`, waitMs: 100 })).wait) line.add(`a/r${n}`)
    }
  }
  for (const t of w.asked) {
    const inHour = w.asked.filter((x) => x >= t && x < t + 60 * MIN).length
    assert.ok(inHour <= MAP_QUOTAS.perHour + PACE.reserve, String(inHour))
  }
  assert.ok(w.asked.length > 100, 'and it is used')
})

test('GitHub refuses: no server asks for a while, longer each time; maps already made stay open', async () => {
  const w = cluster()
  assert.equal((await w.pods[0].get(at('a/kept'), { address: 'v', waitMs: 500 })).state, 'ready')
  w.fail = new SourceError('busy')
  const pauses = []
  for (let i = 0; i < 9; i++) {
    w.time += 10
    const said = await w.pods[i % 24].get(at(`a/n${i}`), { address: `v${i}`, waitMs: 500 })
    assert.equal(said.code, 'busy')
    pauses.push(said.retryAfter)
    const before = w.asked.length
    for (let k = 0; k < 24; k++) assert.equal((await w.pods[k].get(at(`b/n${i}x${k}`), { address: `z${i}${k}`, waitMs: 500 })).code, 'busy')
    assert.equal(w.asked.length, before, 'nobody else asks')
    w.time += 1000
    assert.equal((await w.pods[5].get(at('a/kept'), { address: 'q', waitMs: 100 })).state, 'ready')
    w.time += said.retryAfter * 1000
  }
  assert.deepEqual(pauses.slice(0, 4), [120, 240, 480, 960])
  assert.equal(pauses.at(-1), 7200)
  // it answers again: after a quiet hour the next refusal starts short
  w.fail = null
  w.time += 2 * 60 * MIN
  assert.equal((await w.pods[1].get(at('a/again'), { address: 'n', waitMs: 500 })).state, 'ready')
  w.fail = new SourceError('busy', 'x', { retryAfter: 600 })
  assert.equal((await w.pods[2].get(at('a/later'), { address: 'n', waitMs: 500 })).retryAfter, 600, 'the time GitHub asks for is kept to')
})

test('connections turned away count as a refusal; a repository GitHub closed does not stop the others', async () => {
  const w = cluster()
  w.fail = new SourceError('closed')
  assert.equal((await w.pods[0].get(at('a/closed'), { address: 'v', waitMs: 500 })).code, 'closed')
  w.fail = null
  assert.equal((await w.pods[1].get(at('a/open'), { address: 'v', waitMs: 500 })).state, 'ready')
  w.fail = new SourceError('offline', 'refused', { refused: true })
  assert.equal((await w.pods[2].get(at('a/x'), { address: 'v', waitMs: 500 })).code, 'offline')
  assert.equal((await w.pods[3].get(at('a/y'), { address: 'v', waitMs: 500 })).code, 'busy')
})

test('a look for changes never takes a place from anyone, and gives most of what it took back', async () => {
  const w = cluster()
  const pace = createPace({ rows: w.rows, perHour: () => 60, now: () => w.time })
  await w.pods[0].get(at('a/kept'), { address: 'v', waitMs: 500 })
  for (let i = 0; i < 8; i++) await w.pods[0].get(at(`a/r${i}`), { address: `v${i}`, waitMs: 500 })
  const asked = w.asked.length
  // stale, while others are in the line: shown as it is, GitHub not asked
  await w.rows.updateOne({ _id: 'repo:a/kept' }, { $set: { checkedAt: w.time - KEEP.fresh - 1 } })
  assert.equal((await w.pods[4].get(at('a/kept'), { address: 'q', waitMs: 500 })).state, 'ready')
  assert.equal(w.asked.length, asked)
  w.time += 60 * MIN
  assert.equal((await w.pods[4].get(at('a/kept'), { address: 'q', waitMs: 500 })).state, 'ready')
  assert.equal(w.asked.length, asked + 1)
  const row = await w.rows.findOne({ _id: 'github:pace' })
  assert.equal(Math.round(row.due - w.time), 0.2 * MIN)
  assert.deepEqual(await pace.place(), { wait: 0 })
})

test('asked for by its visitor, a map is looked at again, but not over and over', async () => {
  const w = cluster()
  await w.pods[0].get(at('a/b'), { address: 'v', waitMs: 500 })
  w.sha = 'b'.repeat(40)
  w.time += 5 * MIN
  assert.equal((await w.pods[0].get(at('a/b'), { address: 'v', waitMs: 500, check: true })).value.map.sha[0], 'a')
  w.time += KEEP.again
  assert.equal((await w.pods[0].get(at('a/b'), { address: 'v', waitMs: 500, check: true })).value.map.sha[0], 'b')
})

test('maps made ahead: one at a time, only while nobody waits, and not over and over', async () => {
  const w = cluster()
  const list = ['a/one', 'a/two', 'not a repo', 'a/three']
  assert.equal(await w.pods[0].prepare(list), 'a/one')
  assert.equal(await w.pods[1].prepare(list), null, 'the one before has not been paid off yet')
  // a visitor still starts at once
  assert.equal((await w.pods[2].get(at('v/x'), { address: 'v', waitMs: 500 })).state, 'ready')
  const made = []
  for (let i = 0; i < 12; i++) { w.time += 3 * MIN; made.push(await w.pods[i].prepare(list)) }
  assert.deepEqual(made.filter(Boolean), ['a/two', 'a/three'])
  w.fail = new SourceError('busy')
  w.time += 3 * 24 * 60 * MIN
  await w.pods[0].prepare(list)
  const n = w.asked.length
  assert.equal(await w.pods[1].prepare(list), null)
  assert.equal(w.asked.length, n, 'nor while GitHub refuses')
  assert.deepEqual([preparedOf({}, { cloud: true }) === WELL_KNOWN, preparedOf({}, {}).length, preparedOf({ repoMap: { prepare: false } }, { cloud: true }).length, preparedOf({ repoMap: { prepare: ['a/b', 3] } }).length], [true, 0, 0, 1])
  assert.ok(WELL_KNOWN.every((r) => at(r)) && new Set(WELL_KNOWN.map((r) => r.toLowerCase())).size === WELL_KNOWN.length)
})

test('a server with no memory to spare keeps the place, and another takes it', async () => {
  let room = false
  const w = cluster({ servers: 2, room: () => room })
  const said = await w.pods[0].get(at('a/b'), { address: 'v', waitMs: 500 })
  assert.deepEqual([said.state, said.wait, w.asked.length], ['working', 8, 0])
  room = true
  w.time += 8001
  assert.equal((await w.pods[1].get(at('a/b'), { address: 'w', waitMs: 500 })).state, 'ready')
})

test('a reading that loses its memory keeps the place too, and the map there was stays up', async () => {
  const w = cluster({ servers: 2 })
  w.failScan = new SourceError('no_room')
  const said = await w.pods[0].get(at('a/b'), { address: 'v', waitMs: 500 })
  assert.deepEqual([said.state, said.wait], ['working', 8])
  w.failScan = null
  w.time += 8001
  assert.equal((await w.pods[1].get(at('a/b'), { address: 'w', waitMs: 500 })).state, 'ready')
  w.sha = 'b'.repeat(40)
  w.time += KEEP.fresh + 1
  w.failScan = new SourceError('no_room')
  const old = await w.pods[0].get(at('a/b'), { address: 'v', waitMs: 500 })
  assert.deepEqual([old.state, old.value.map.sha], ['ready', 'a'.repeat(40)])
  const row = w.rows.docs.get('repo:a/b')
  assert.deepEqual([row.queueAt ?? null, row.busyUntil, row.okAt], [null, null, w.time], 'it waits in no line')
  // never any: told after a while
  let last
  for (let i = 0; i < 40 && last?.state !== 'problem'; i++) { last = await w.pods[i % 2].get(at('c/d'), { address: 'v', waitMs: 500 }); w.time += (last.wait || 0) * 1000 + 1 }
  assert.equal(last.code, 'no_room')
})

test('no server ever has the memory: the visitor is told after a while, not kept in a line without end', async () => {
  let room = false
  const w = cluster({ servers: 2, room: () => room })
  let said
  let asked = 0
  for (said = { wait: 0 }; said.state !== 'problem' && asked < 100; asked++) {
    w.time += (said.wait || 0) * 1000 + 1
    said = await w.pods[asked % 2].get(at('a/b'), { address: 'v', waitMs: 500 })
  }
  assert.deepEqual([said.code, said.retryAfter, w.asked.length], ['no_room', 120, 0])
  assert.ok(asked > 10 && asked < 25, String(asked))
  // and it is read once there is room
  room = true
  w.time += 2 * MIN + 1
  assert.equal((await w.pods[1].get(at('a/b'), { address: 'v', waitMs: 500 })).state, 'ready')
})

test('a server that finds no pace yet never undoes what another has written meanwhile', async () => {
  const rows = collection()
  const time = 1_800_000_000_000
  const first = createPace({ rows, now: () => time, perHour: () => 60 })
  // the second looked before the first wrote, and writes after GitHub has refused the first
  let looks = 0
  const late = { ...rows, findOne: async (filter) => {
    if (looks++) return rows.findOne(filter)
    await first.refused()
    return null
  } }
  assert.ok((await createPace({ rows: late, now: () => time, perHour: () => 60 }).place()).paused > 0)
})

test('a database that does not answer: every address says so in time', async () => {
  const never = () => new Promise(() => {})
  const handler = createMapRoutes({ maps: { get: never, peek: never, prepare: never }, blocked: never, origin: () => 'https://box.test', contact: () => null, picture: never, slowMs: 30, waitMs: 1, readerMs: 1, stateMs: 1 })
  const open = (url) => new Promise((resolve) => { const res = { setHeader() {}, end: (body) => resolve([res.statusCode, String(body)]) }; handler({ method: 'GET', url, originalUrl: url, headers: {} }, res, () => {}) })
  for (const url of ['/map', '/map/a/b', '/map/a/b/embed', '/map/a/b/badge.svg', '/map/a/b/og.png', '/map/a/b/state', '/map/a/b/copy']) {
    const [status, body] = await open(url)
    assert.equal(status, 503, url)
    assert.match(body, /That did not work/)
  }
})

test('taken out while the servers run: from the next request on each of them, under both its names, and back again', async () => {
  const w = cluster({ servers: 3 })
  for (const p of w.pods) await p.get(at('acme/shop'), { address: 'v', waitMs: 500 })
  w.renamed = at('acme/shop')
  w.time += 10 * MIN
  await w.pods[0].get(at('old/shop'), { address: 'v', waitMs: 500 })
  w.renamed = null
  assert.equal(await w.pods[0].block('https://github.com/Old/Shop', { by: 'admin' }), 'old/shop')
  for (const p of w.pods) for (const name of ['acme/shop', 'ACME/Shop', 'old/shop']) {
    assert.equal((await p.get(at(name), { address: 'v', waitMs: 500 })).code, 'blocked')
    assert.equal(await p.peek(at(name)), null)
    assert.equal(await p.isOut(at(name)), true)
  }
  assert.ok(![...w.rows.docs.keys()].some((k) => k.startsWith('map:')), 'deleted')
  const counted = []
  const handler = createMapRoutes({ maps: w.pods[2], origin: () => 'https://box.test', contact: () => 'https://box.test/c', picture: async () => Buffer.from('png'), blocked: (a) => w.pods[2].isOut(a), count: (s) => counted.push(s) })
  const open = (url) => new Promise((resolve) => {
    const headers = {}
    const res = { setHeader: (k, v) => { headers[k.toLowerCase()] = v }, end: (body) => resolve({ status: res.statusCode, headers, body: String(body) }) }
    handler({ method: 'GET', url, originalUrl: url, headers: {} }, res, () => resolve({ next: true }))
  })
  for (const p of ['', '/embed', '/badge.svg', '/og.png', '/copy']) assert.equal((await open(`/map/acme/shop${p}`)).status, 404, p)
  assert.deepEqual(counted, [])
  assert.equal(await w.pods[1].block('acme', {}), 'acme', 'a whole owner')
  assert.equal((await w.pods[2].get(at('acme/other'), { address: 'v' })).code, 'blocked')
  assert.equal(await w.pods[1].block('no such thing!', {}), null)
  await w.pods[1].block('acme', { out: false })
  await w.pods[1].block('acme/shop', { out: false })
  w.time += 60 * MIN
  assert.equal((await w.pods[2].get(at('acme/shop'), { address: 'v', waitMs: 500 })).state, 'ready')
  // a cache in front of the servers keeps no picture and no badge
  const og = await open('/map/acme/shop/og.png')
  assert.deepEqual([og.headers['cdn-cache-control'], og.headers['cache-control']], ['no-store', 'public, max-age=300'])
  const badge = await open('/map/acme/shop/badge.svg')
  assert.deepEqual([badge.headers['cdn-cache-control'], badge.headers['cache-control']], ['no-store', 'public, max-age=3600'])
  assert.match((await open('/map/acme/shop')).headers['cache-control'], /no-cache/)
})

test('taken out while it is being read: what was read is not kept', async () => {
  const w = cluster({ servers: 1 })
  let go
  const gate = new Promise((r) => { go = r })
  const limits = { ...MAP_QUOTAS }
  const maps = createRepoMaps({ rows: w.rows, now: () => w.time, quotas: () => limits, quota: createWindowQuota({ collection: w.counts, now: () => w.time }), head: async (a) => ({ ...a, sha: w.sha, branch: 'main' }), scan: async (a) => { await gate; return mapFor(a) } })
  const reading = maps.get(at('a/b'), { address: 'v', waitMs: 2000 })
  await new Promise((r) => setTimeout(r, 10))
  await maps.block('a/b', {})
  go()
  assert.equal((await reading).code, 'blocked')
  assert.ok(![...w.rows.docs.keys()].some((k) => k.startsWith('map:')))
})

test('the wait is said as it is, on the page and to its script', async () => {
  const w = cluster({ servers: 1 })
  for (let i = 0; i < 8; i++) await w.pods[0].get(at(`a/r${i}`), { address: `v${i}`, waitMs: 500 })
  const handler = createMapRoutes({ maps: w.pods[0], origin: () => 'https://box.test', contact: () => null, picture: async () => Buffer.from('png') })
  const open = (url) => new Promise((resolve) => { const res = { setHeader() {}, end: (body) => resolve(String(body)) }; handler({ method: 'GET', url, originalUrl: url, headers: {} }, res, () => {}) })
  const page = await open('/map/a/new')
  assert.match(page, /Yours has a place in the line: about 4 minutes\./)
  assert.deepEqual(JSON.parse(await open('/map/a/new/state')), { state: 'working', wait: 240 })
  assert.deepEqual([waitWords(20), waitWords(61), waitWords(7000)], ['less than a minute', 'about 2 minutes', 'about 2 hours'])
})
