// Admin › Installs (server/installs/installs-core.mjs): npm's and GitHub's public counts parsed,
// fetched at most every 6 hours in one process, stored a row a day, a failed source carried
// forward, and the page's view with week-on-week changes. Plus the glue's guards.
import { adminSections } from '../web/app/imports/ui/pages/admin/admin-navigation.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  ALLOW_HOSTS, GHCR_NOT_AVAILABLE, LEASE_MS, NPM_PACKAGES, REFRESH_MS, STATE_ID, createInstallStats, dayOf, lastCountedDay, npmTotals, parseNpmRange, parseNpmVersions, parseReleases, releaseKind,
} from '../web/app/server/installs/installs-core.mjs'
import { INSTALLS_SECTION, installStatsOn } from '../web/app/imports/api/common/server-admin.mjs'

const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const DAY = 86_400_000
const T0 = Date.parse('2026-11-29T12:00:00Z')

// ---------- a small in-memory collection: the Mongo calls these modules make ----------
const get = (doc, path) => path.split('.').reduce((v, k) => (v == null ? undefined : v[k]), doc)
const set = (doc, path, value) => {
  const keys = path.split('.')
  let node = doc
  for (const k of keys.slice(0, -1)) node = node[k] ??= {}
  node[keys.at(-1)] = value
}
function matches(doc, filter) {
  return Object.entries(filter).every(([key, cond]) => {
    if (key === '$or') return cond.some((f) => matches(doc, f))
    if (key === '$and') return cond.every((f) => matches(doc, f))
    const value = get(doc, key)
    if (cond && typeof cond === 'object' && !(cond instanceof Date) && !Array.isArray(cond)) {
      return Object.entries(cond).every(([op, arg]) => {
        const v = value instanceof Date ? value.getTime() : value
        const a = arg instanceof Date ? arg.getTime() : arg
        if (op === '$exists') return (value !== undefined) === arg
        if (op === '$gte') return v !== undefined && v !== null && v >= a
        if (op === '$lte') return v !== undefined && v !== null && v <= a
        if (op === '$lt') return v !== undefined && v !== null && v < a
        if (op === '$in') return arg.includes(value)
        if (op === '$ne') return value !== arg
        throw new Error(`fake: ${op}`)
      })
    }
    return cond === null ? value === null || value === undefined : value === cond
  })
}
function fakeCollection(seed = []) {
  const docs = new Map(seed.map((d) => [d._id, structuredClone(d)]))
  const cursor = (list) => {
    let rows = list
    const c = {
      sort(spec) { const [[k, dir]] = Object.entries(spec); rows = [...rows].sort((a, b) => (get(a, k) > get(b, k) ? dir : get(a, k) < get(b, k) ? -dir : 0)); return c },
      skip(n) { rows = rows.slice(n); return c },
      limit(n) { rows = rows.slice(0, n); return c },
      toArray: async () => rows.map((d) => structuredClone(d)),
    }
    return c
  }
  return {
    docs,
    async findOne(filter) { return [...docs.values()].find((d) => matches(d, filter)) ?? null },
    find(filter = {}) { return cursor([...docs.values()].filter((d) => matches(d, filter))) },
    async insertOne(doc) { docs.set(doc._id, structuredClone(doc)) },
    async deleteMany(filter) { for (const d of [...docs.values()]) if (matches(d, filter)) docs.delete(d._id) },
    async updateOne(filter, update, { upsert = false } = {}) {
      let doc = [...docs.values()].find((d) => matches(d, filter))
      let inserted = false
      if (!doc) {
        if (!upsert) return { modifiedCount: 0, upsertedCount: 0 }
        if (filter._id !== undefined && docs.has(filter._id)) throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 })
        doc = { _id: filter._id }
        inserted = true
        for (const [k, v] of Object.entries(update.$setOnInsert || {})) set(doc, k, v)
      }
      for (const [k, v] of Object.entries(update.$set || {})) set(doc, k, v)
      for (const [k, v] of Object.entries(update.$inc || {})) set(doc, k, (get(doc, k) || 0) + v)
      for (const k of Object.keys(update.$unset || {})) delete doc[k]
      docs.set(doc._id, doc)
      return { modifiedCount: inserted ? 0 : 1, upsertedCount: inserted ? 1 : 0 }
    },
  }
}

const releasesReply = (manifest = 15, feed = 2) => [
  { tag_name: 'v2.1.4', published_at: '2026-11-27T02:19:01Z', draft: false, assets: [{ name: 'release-manifest.json', download_count: manifest }, { name: 'release-manifest.json.sig', download_count: 14 }] },
  { tag_name: 'slatebox@0.3.2', published_at: '2026-11-27T05:13:46Z', draft: false, assets: [] },
  { tag_name: 'v2.1.2', published_at: '2026-11-26T16:27:00Z', draft: false, assets: [{ name: 'release-manifest.json', download_count: 6 }, { name: 'install.sh', download_count: 3 }] },
  { tag_name: 'update-feed', published_at: '2026-11-26T06:01:11Z', prerelease: true, draft: false, assets: [{ name: 'channels.json', download_count: feed }, { name: 'channels.json.sig', download_count: 2 }] },
  { tag_name: 'v9.9.9', draft: true, assets: [{ name: 'release-manifest.json', download_count: 999 }] },
]
const rangeReply = (pkg, perDay = (i) => i) => ({ package: pkg, downloads: Array.from({ length: 90 }, (_, i) => ({ day: dayOf(Date.parse('2026-08-31T00:00:00Z') + i * DAY), downloads: perDay(i) })) })

function world({ fail = new Set(), manifest = () => 15, counted = '2026-11-28' } = {}) {
  const stats = fakeCollection()
  let now = T0
  const asked = []
  const get = async (url) => {
    asked.push(url)
    const { hostname, pathname } = new URL(url)
    assert.ok(ALLOW_HOSTS.includes(hostname), url)
    if (hostname === 'api.github.com') {
      if (fail.has('github')) throw new Error('api.github.com answered 403')
      return releasesReply(manifest(now))
    }
    if (fail.has('npm')) throw new Error('api.npmjs.org answered 503')
    const pkg = decodeURIComponent(pathname.split('/').at(-1) === 'last-week' ? pathname.split('/').at(-2) : pathname.split('/').at(-1))
    if (pathname.startsWith('/downloads/point/last-day/')) return { downloads: 28, start: counted, end: counted, package: pkg }
    if (pathname.startsWith('/versions/')) return { package: pkg, downloads: { '0.3.2': 158, '0.1.0': 221, 'bad version!': 5 } }
    return rangeReply(pkg)
  }
  const s = createInstallStats({ stats, get, now: () => now, log: { warn: () => {} } })
  return { s, stats, asked, advance: (ms) => { now += ms } }
}

test('parsing: npm days oldest first, versions most first, releases by kind; drafts and signatures not counted', () => {
  assert.deepEqual(parseNpmRange({ downloads: [{ day: '2026-11-02', downloads: 3 }, { day: '2026-11-01', downloads: '4' }, { day: 'x', downloads: 9 }, { day: '2026-11-03', downloads: -1 }] }),
    [{ day: '2026-11-01', downloads: 4 }, { day: '2026-11-02', downloads: 3 }, { day: '2026-11-03', downloads: 0 }])
  assert.deepEqual(parseNpmRange(null), [])
  assert.deepEqual(parseNpmVersions({ downloads: { '0.3.2': 158, '0.1.0': 221, '0.2.0': 158, '<script>': 4 } }).map((v) => v.version), ['0.1.0', '0.3.2', '0.2.0'])
  assert.equal(releaseKind('v2.1.4'), 'server')
  assert.equal(releaseKind('update-feed'), 'feed')
  assert.equal(releaseKind('slatebox@0.3.2'), 'cli')
  assert.equal(releaseKind('slatebox-mcp@0.4.1'), 'mcp')
  const { releases, feedChecks } = parseReleases(releasesReply())
  assert.equal(feedChecks, 2)
  assert.deepEqual(releases.map((r) => [r.tag, r.kind, r.manifest, r.installers]), [['slatebox@0.3.2', 'cli', 0, 0], ['v2.1.4', 'server', 15, 0], ['v2.1.2', 'server', 6, 3]])
  assert.deepEqual(parseReleases({ message: 'API rate limit exceeded' }), { releases: [], feedChecks: 0 })
})

test('npm totals: the last day, 7 and 30 days, and the periods before them (null when there is no such period)', () => {
  const daily = parseNpmRange(rangeReply('slatebox', () => 1))
  assert.deepEqual(npmTotals(daily), { lastDay: 1, lastWeek: 7, prevWeek: 7, lastMonth: 30, prevMonth: 30, rangeEnd: '2026-11-28' })
  assert.deepEqual(npmTotals(daily.slice(-10)), { lastDay: 1, lastWeek: 7, prevWeek: null, lastMonth: 10, prevMonth: null, rangeEnd: '2026-11-28' })
  assert.equal(npmTotals([]).lastDay, 0)
})

test('the last day npm has counted: its last-day point, never today or later; the day before yesterday without an answer', () => {
  assert.equal(lastCountedDay({ end: '2026-11-28' }, T0), '2026-11-28')
  assert.equal(lastCountedDay({ end: '2026-11-27' }, T0), '2026-11-27', 'npm has not counted yesterday yet: no padded 0 shown as a day')
  assert.equal(lastCountedDay({ end: '2026-11-29' }, T0), '2026-11-27', 'today is never a counted day')
  assert.equal(lastCountedDay(null, T0), '2026-11-27')
  assert.equal(lastCountedDay({ end: 'soon' }, T0), '2026-11-27')
})

test('a refresh asks npm (both packages) and GitHub once each, ends the npm range on the last counted day, and stores today\'s row', async () => {
  const w = world()
  assert.deepEqual(await w.s.refresh(), { refreshed: true, day: '2026-11-29' })
  const github = w.asked.filter((u) => u.includes('api.github.com'))
  assert.deepEqual(github, ['https://api.github.com/repos/Slatebox/slatebox/releases?per_page=100'], 'one GitHub request a refresh: far inside 60 an hour')
  for (const pkg of NPM_PACKAGES) {
    assert.ok(w.asked.includes(`https://api.npmjs.org/downloads/point/last-day/${pkg}`), pkg)
    assert.ok(w.asked.includes(`https://api.npmjs.org/downloads/range/2026-08-31:2026-11-28/${pkg}`), pkg)
    assert.ok(w.asked.includes(`https://api.npmjs.org/versions/${pkg}/last-week`), pkg)
  }
  const row = w.stats.docs.get('day:2026-11-29')
  assert.equal(row.kind, 'day')
  assert.equal(row.npm.slatebox.daily.length, 90)
  assert.equal(row.github.feedChecks, 2)
  assert.ok(w.stats.docs.get(STATE_ID).nextRefreshAt.getTime() === T0 + REFRESH_MS)
  // just after midnight, before npm has counted yesterday: the range ends the day before
  const early = world({ counted: '2026-11-27' })
  await early.s.refresh()
  assert.ok(early.asked.includes('https://api.npmjs.org/downloads/range/2026-08-30:2026-11-27/slatebox'))
})

test('at most every 6 hours, one process at a time; off means no request at all', async () => {
  const w = world()
  await w.s.refresh()
  const n = w.asked.length
  assert.deepEqual(await w.s.refresh(), { refreshed: false, why: 'not due' })
  w.advance(REFRESH_MS - 1000)
  assert.deepEqual(await w.s.refresh(), { refreshed: false, why: 'not due' })
  assert.equal(w.asked.length, n)
  w.advance(2000)
  assert.equal((await w.s.refresh()).refreshed, true)
  // another process holds the lease
  w.advance(REFRESH_MS + 1)
  await w.stats.updateOne({ _id: STATE_ID }, { $set: { leaseUntil: new Date(T0 + 3 * REFRESH_MS) } })
  assert.deepEqual(await w.s.refresh(), { refreshed: false, why: 'not due' })
  w.advance(LEASE_MS * 100)
  assert.equal((await w.s.refresh()).refreshed, true, 'a lease left behind runs out')

  const off = createInstallStats({ stats: fakeCollection(), get: async () => { throw new Error('asked while off') }, enabled: () => false })
  assert.deepEqual(await off.refresh(), { refreshed: false, why: 'off' })
  assert.equal((await off.view()).on, false)
})

test('a source that fails keeps its last counts, marked, and the refresh is tried again within the hour', async () => {
  const fail = new Set()
  const w = world({ fail })
  await w.s.refresh()
  fail.add('github')
  w.advance(DAY)
  assert.equal((await w.s.refresh()).refreshed, true)
  const view = await w.s.view()
  assert.equal(view.github.stale, true)
  assert.match(view.github.error, /403/)
  assert.equal(view.github.manifestTotal, 21, 'the last counts GitHub gave')
  assert.equal(view.npm[0].error, null)
  // a refresh that throws (the store failed) tries again in an hour, not six
  const broken = world()
  broken.stats.updateOne = (orig => async (filter, update, opts) => { if (String(filter._id).startsWith('day:')) throw new Error('disk full'); return orig(filter, update, opts) })(broken.stats.updateOne)
  assert.deepEqual(await broken.s.refresh(), { refreshed: false, why: 'failed' })
  assert.equal(broken.stats.docs.get(STATE_ID).nextRefreshAt.getTime(), T0 + REFRESH_MS / 6)
  assert.equal(broken.stats.docs.get(STATE_ID).leaseUntil, null)
  // a first refresh that fails everywhere stores empty, honest rows
  const fresh = world({ fail: new Set(['github', 'npm']) })
  await fresh.s.refresh()
  const v = await fresh.s.view()
  assert.equal(v.github.stale, false)
  assert.deepEqual(v.github.releases, [])
  assert.equal(v.npm[0].lastWeek, 0)
})

test('the view: npm totals and versions, server releases with the change over a week, history oldest first, GHCR honestly not available', async () => {
  const w = world({ manifest: (now) => 15 + Math.round((now - T0) / DAY) * 2 })
  for (let i = 0; i < 9; i++) {
    await w.s.refresh({ force: true })
    w.advance(DAY)
  }
  const view = await w.s.view()
  assert.equal(view.on, true)
  assert.deepEqual(view.npm.map((p) => p.package), ['slatebox', 'slatebox-mcp'])
  assert.equal(view.npm[0].lastDay, 89)
  assert.deepEqual(view.npm[0].versions.map((v) => v.version), ['0.1.0', '0.3.2'])
  assert.deepEqual(view.github.releases.map((r) => r.tag), ['v2.1.4', 'v2.1.2'], 'server releases only')
  assert.equal(view.github.packageReleases, 1)
  assert.equal(view.github.releases[0].manifest, 31)
  assert.equal(view.weekAgoDay, '2026-11-30')
  assert.equal(view.github.releases[0].manifestWeek, 14, '7 days at 2 a day')
  assert.equal(view.github.manifestWeek, 14)
  assert.equal(view.github.feedChecksWeek, 0)
  assert.equal(view.history.length, 9)
  assert.ok(view.history[0].day < view.history[8].day)
  assert.deepEqual(view.ghcr, { available: false, reason: GHCR_NOT_AVAILABLE })
  // a short history: no change shown rather than a wrong one
  const short = world()
  await short.s.refresh()
  const sv = await short.s.view()
  assert.equal(sv.weekAgoDay, null)
  assert.equal(sv.github.manifestWeek, null)
  // nothing yet
  assert.deepEqual((await world().s.view()).history, [])
})

test('old rows are dropped after 400 days', async () => {
  const w = world()
  await w.stats.insertOne({ _id: 'day:2025-01-01', kind: 'day', day: '2025-01-01', npm: {}, github: { releases: [], feedChecks: 0 } })
  await w.s.refresh()
  assert.equal(w.stats.docs.has('day:2025-01-01'), false)
  assert.equal(w.stats.docs.has('day:2026-11-29'), true)
})

test('the glue: administrators only, Cloud or the operator\'s switch, the safe fetch to npm and GitHub only, the page on Cloud only', () => {
  const glue = read('server/installs/meteor.js')
  assert.match(glue, /cloudOn\(\) \|\| \/\^on\$\/i\.test\(String\(process\.env\.SLATEBOX_INSTALL_STATS/)
  assert.match(glue, /isInstanceAdmin\(this\.userId\)\) !== true\) throw new Meteor\.Error\('denied'/)
  assert.match(glue, /safeFetch\(url, \{ allowHosts: ALLOW_HOSTS/)
  assert.doesNotMatch(glue, /process\.env\.[A-Z_]*(KEY|TOKEN)/, 'no credentials: public counts only')
  assert.deepEqual([...ALLOW_HOSTS], ['api.npmjs.org', 'api.github.com'])
  assert.match(read('server/main.js'), /import '\.\/installs\/meteor'/)
  assert.match(read('imports/ui/SBRoutes.jsx'), /installStatsOn\(Meteor\.settings\) && <Route path="\/admin\/installs"/)
  assert.ok(adminSections({ public: { installStats: { on: true } } }).includes(INSTALLS_SECTION))
  assert.ok(!adminSections({ public: {} }).includes(INSTALLS_SECTION))
  assert.equal(INSTALLS_SECTION.to, '/admin/installs')
  assert.equal(installStatsOn({ public: { installStats: { on: true } } }), true)
  assert.equal(installStatsOn({ public: {} }), false)
  const page = read('imports/ui/pages/admin/Installs.jsx')
  assert.match(page, /CONSTANTS\.methods\.admin\.installs/)
  assert.match(page, /Not available\./)
  assert.doesNotMatch(page, /\$\d|price|payment/i, 'no prices on a self-host page')
})
