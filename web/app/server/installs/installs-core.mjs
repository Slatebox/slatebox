// Admin › Installs: how self-hosted Slatebox is being picked up, from PUBLIC counts only. Nothing
// here asks an install anything and nothing names a person: it reads what npm and GitHub publish
// for anyone.
//
//   npm (api.npmjs.org): downloads of the `slatebox` command (npx slatebox install) and the
//     `slatebox-mcp` server, by day for 90 days, and by version for the last week.
//   GitHub releases (api.github.com, unauthenticated: 60 requests an hour, one per refresh here):
//     per release the download count of each asset. A server release's release-manifest.json is
//     read by every install and update to that version, so its count approximates the versions
//     in use; the update feed's channels.json is read by every update check.
//   GHCR image pulls: GitHub does not publish them through its API (not even with a token), so
//     the page says so instead of guessing.
//
// Refreshed at most every REFRESH_MS, by one process at a time (a lease), and stored one row per
// UTC day, so the history of the running totals builds up and the page can show the change over
// a week. Pure: the Meteor glue (meteor.js) hands in the collection and get(); the tests hand in
// fakes.

export const NPM_PACKAGES = Object.freeze(['slatebox', 'slatebox-mcp'])
export const REPO = 'Slatebox/slatebox'
export const ALLOW_HOSTS = Object.freeze(['api.npmjs.org', 'api.github.com'])
export const REFRESH_MS = 6 * 60 * 60 * 1000
export const LEASE_MS = 5 * 60 * 1000
export const RANGE_DAYS = 90
export const HISTORY_DAYS = 400
export const STATE_ID = 'state'
export const MANIFEST = 'release-manifest.json'
export const FEED_TAG = 'update-feed'
export const FEED_ASSET = 'channels.json'
export const GHCR_NOT_AVAILABLE = 'GitHub does not publish pull counts for container images through its API, so image pulls cannot be counted here.'
const DAY_MS = 86_400_000

export const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10)
const dayId = (day) => `day:${day}`
const count = (n) => (Number.isFinite(Number(n)) && Number(n) >= 0 ? Math.floor(Number(n)) : 0)
const sum = (list) => list.reduce((a, b) => a + b, 0)

/** npm's range reply → [{ day, downloads }] oldest first (bad rows dropped). */
export function parseNpmRange(json) {
  const rows = Array.isArray(json?.downloads) ? json.downloads : []
  return rows
    .filter((r) => r && /^\d{4}-\d{2}-\d{2}$/.test(String(r.day)))
    .map((r) => ({ day: String(r.day), downloads: count(r.downloads) }))
    .sort((a, b) => a.day.localeCompare(b.day))
}

/** npm's per-version reply ({ downloads: { '0.3.2': 158 } }) → [{ version, downloads }], most first. */
export function parseNpmVersions(json) {
  const map = json?.downloads && typeof json.downloads === 'object' && !Array.isArray(json.downloads) ? json.downloads : {}
  return Object.entries(map)
    .filter(([version]) => /^[0-9A-Za-z.+-]{1,40}$/.test(version))
    .map(([version, n]) => ({ version, downloads: count(n) }))
    .sort((a, b) => b.downloads - a.downloads || compareVersionsDesc(a.version, b.version))
}

function compareVersionsDesc(a, b) {
  const pa = String(a).split(/[.+-]/).map((x) => (/^\d+$/.test(x) ? Number(x) : x))
  const pb = String(b).split(/[.+-]/).map((x) => (/^\d+$/.test(x) ? Number(x) : x))
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? -1
    const y = pb[i] ?? -1
    if (x === y) continue
    if (typeof x === 'number' && typeof y === 'number') return y - x
    return String(y).localeCompare(String(x))
  }
  return 0
}

/** What kind of release a tag is: the server ('v2.1.4'), the update feed, a command or MCP package release. */
export function releaseKind(tag) {
  const t = String(tag || '')
  if (t === FEED_TAG) return 'feed'
  if (/^v\d+\.\d+\.\d+/.test(t)) return 'server'
  if (/^slatebox-mcp@/.test(t)) return 'mcp'
  if (/^slatebox@/.test(t)) return 'cli'
  return 'other'
}

/**
 * GitHub's releases reply → { releases: [{ tag, kind, publishedAt, manifest, installers, assets }],
 * feedChecks }. Drafts are left out; signatures (.sig) are not counted as downloads of their own.
 */
export function parseReleases(json) {
  const list = Array.isArray(json) ? json : []
  const releases = []
  let feedChecks = 0
  for (const r of list) {
    if (!r || r.draft) continue
    const tag = String(r.tag_name || '').slice(0, 80)
    if (!tag) continue
    const kind = releaseKind(tag)
    const assets = (Array.isArray(r.assets) ? r.assets : [])
      .filter((a) => a && typeof a.name === 'string')
      .map((a) => ({ name: a.name.slice(0, 120), downloads: count(a.download_count) }))
    if (kind === 'feed') {
      feedChecks = assets.find((a) => a.name === FEED_ASSET)?.downloads ?? 0
      continue
    }
    const manifest = assets.find((a) => a.name === MANIFEST)?.downloads ?? 0
    const installers = sum(assets.filter((a) => a.name !== MANIFEST && !a.name.endsWith('.sig')).map((a) => a.downloads))
    releases.push({ tag, kind, publishedAt: r.published_at ? String(r.published_at) : null, manifest, installers, assets })
  }
  releases.sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt)))
  return { releases, feedChecks }
}

/**
 * The last day npm has counted: its last-day point's end, when that is a day no later than
 * yesterday; else (no answer) the day before yesterday, which npm has always counted.
 */
export function lastCountedDay(point, nowMs) {
  const end = String(point?.end ?? '')
  const yesterday = dayOf(nowMs - DAY_MS)
  if (/^\d{4}-\d{2}-\d{2}$/.test(end) && end <= yesterday) return end
  return dayOf(nowMs - 2 * DAY_MS)
}

/** Totals from a daily series: the last day, 7 and 30 days, and the 7 and 30 before them. */
export function npmTotals(daily) {
  const n = (from, to) => sum(daily.slice(Math.max(0, daily.length - to), daily.length - from).map((r) => r.downloads))
  return {
    lastDay: daily.length ? daily[daily.length - 1].downloads : 0,
    lastWeek: n(0, 7), prevWeek: daily.length >= 14 ? n(7, 14) : null,
    lastMonth: n(0, 30), prevMonth: daily.length >= 60 ? n(30, 60) : null,
    rangeEnd: daily.length ? daily[daily.length - 1].day : null,
  }
}

/**
 * The job. deps:
 *   stats: raw collection (rows 'day:YYYY-MM-DD' and the STATE_ID row { nextRefreshAt, leaseUntil })
 *   get(url) -> parsed JSON (throws on failure); only ALLOW_HOSTS are asked
 *   enabled() -> boolean (Slatebox Cloud, or the operator's switch)
 */
export function createInstallStats({ stats, get, enabled = () => true, now = () => Date.now(), log = console }) {
  async function fetchNpm(pkg) {
    // npm counts a day some hours after it ends (UTC), and pads a range with 0 for days it has not
    // counted yet: the range ends on the last day npm says it has counted (its last-day point).
    const name = encodeURIComponent(pkg)
    const point = await get(`https://api.npmjs.org/downloads/point/last-day/${name}`).catch(() => null)
    const end = lastCountedDay(point, now())
    const start = dayOf(new Date(`${end}T00:00:00Z`).getTime() - (RANGE_DAYS - 1) * DAY_MS)
    const [range, versions] = await Promise.all([
      get(`https://api.npmjs.org/downloads/range/${start}:${end}/${name}`),
      get(`https://api.npmjs.org/versions/${name}/last-week`).catch(() => null),
    ])
    const daily = parseNpmRange(range)
    return { daily, versions: versions ? parseNpmVersions(versions) : [], ...npmTotals(daily) }
  }

  async function fetchGithub() {
    return parseReleases(await get(`https://api.github.com/repos/${REPO}/releases?per_page=100`))
  }

  async function claim({ force }) {
    const at = now()
    const free = { $or: [{ leaseUntil: { $exists: false } }, { leaseUntil: null }, { leaseUntil: { $lt: new Date(at) } }] }
    const due = { $or: [{ nextRefreshAt: { $exists: false } }, { nextRefreshAt: null }, { nextRefreshAt: { $lte: new Date(at) } }] }
    try {
      const result = await stats.updateOne({ _id: STATE_ID, $and: force ? [free] : [free, due] }, { $set: { leaseUntil: new Date(at + LEASE_MS) } }, { upsert: true })
      return result.modifiedCount === 1 || result.upsertedCount === 1
    } catch (error) {
      if (error?.code === 11000) return false // another process holds it, or it is not due
      throw error
    }
  }

  // The latest row before today, for carrying a source forward when it failed this time.
  async function previous() {
    const rows = await stats.find({ kind: 'day' }).sort({ day: -1 }).limit(1).toArray()
    return rows[0] ?? null
  }

  async function collect() {
    const before = await previous()
    const npm = {}
    await Promise.all(NPM_PACKAGES.map(async (pkg) => {
      try {
        npm[pkg] = await fetchNpm(pkg)
      } catch (error) {
        const kept = before?.npm?.[pkg]
        npm[pkg] = { ...(kept || { daily: [], versions: [], ...npmTotals([]) }), error: String(error?.message || 'failed').slice(0, 200), stale: Boolean(kept) }
      }
    }))
    let github
    try {
      github = await fetchGithub()
    } catch (error) {
      const kept = before?.github
      github = { ...(kept || { releases: [], feedChecks: 0 }), error: String(error?.message || 'failed').slice(0, 200), stale: Boolean(kept) }
    }
    return { npm, github }
  }

  /** Fetches and stores today's row when 6 hours have passed (or force), in one process. */
  async function refresh({ force = false } = {}) {
    if (!enabled()) return { refreshed: false, why: 'off' }
    if (!(await claim({ force }))) return { refreshed: false, why: 'not due' }
    let ok = false
    try {
      const { npm, github } = await collect()
      const day = dayOf(now())
      await stats.updateOne({ _id: dayId(day) }, { $set: { kind: 'day', day, fetchedAt: new Date(now()), npm, github } }, { upsert: true })
      await stats.deleteMany({ kind: 'day', day: { $lt: dayOf(now() - HISTORY_DAYS * DAY_MS) } })
      ok = true
      return { refreshed: true, day }
    } catch (error) {
      log.warn?.(`install-stats: the refresh failed (${error?.message})`)
      return { refreshed: false, why: 'failed' }
    } finally {
      // a failed refresh tries again in an hour, not six
      await stats.updateOne({ _id: STATE_ID }, { $set: { leaseUntil: null, nextRefreshAt: new Date(now() + (ok ? REFRESH_MS : REFRESH_MS / 6)) } }).catch(() => {})
    }
  }

  /** What the admin page shows: the latest counts, changes over a week, and the history (oldest first). */
  async function view({ days = RANGE_DAYS } = {}) {
    const [state, rows] = await Promise.all([
      stats.findOne({ _id: STATE_ID }),
      stats.find({ kind: 'day' }).sort({ day: -1 }).limit(Math.max(8, Math.min(HISTORY_DAYS, days))).toArray(),
    ])
    const history = rows.reverse()
    const latest = history[history.length - 1] ?? null
    const base = { on: enabled(), fetchedAt: latest?.fetchedAt ?? null, nextRefreshAt: state?.nextRefreshAt ?? null, ghcr: { available: false, reason: GHCR_NOT_AVAILABLE } }
    if (!latest) return { ...base, npm: [], github: null, history: [] }
    // the row from 7 days before the latest (or the oldest one there is, if history is shorter)
    const weekAgoDay = dayOf(new Date(`${latest.day}T00:00:00Z`).getTime() - 7 * DAY_MS)
    const weekAgo = [...history].reverse().find((r) => r.day <= weekAgoDay) ?? null
    const thenRelease = new Map((weekAgo?.github?.releases || []).map((r) => [r.tag, r]))
    const delta = (nowN, thenN) => (weekAgo ? Math.max(0, count(nowN) - count(thenN)) : null)
    const gh = latest.github || { releases: [], feedChecks: 0 }
    const servers = (gh.releases || []).filter((r) => r.kind === 'server')
    const manifestTotal = sum(servers.map((r) => r.manifest))
    return {
      ...base,
      npm: NPM_PACKAGES.filter((pkg) => latest.npm?.[pkg]).map((pkg) => {
        const p = latest.npm[pkg]
        return { package: pkg, lastDay: p.lastDay, lastWeek: p.lastWeek, prevWeek: p.prevWeek, lastMonth: p.lastMonth, prevMonth: p.prevMonth, rangeEnd: p.rangeEnd, daily: p.daily || [], versions: (p.versions || []).slice(0, 15), error: p.error ?? null, stale: Boolean(p.stale) }
      }),
      github: {
        feedChecks: gh.feedChecks ?? 0,
        feedChecksWeek: delta(gh.feedChecks, weekAgo?.github?.feedChecks),
        manifestTotal,
        manifestWeek: delta(manifestTotal, sum((weekAgo?.github?.releases || []).filter((r) => r.kind === 'server').map((r) => r.manifest))),
        installers: sum(servers.map((r) => r.installers)),
        releases: servers.map((r) => ({ tag: r.tag, publishedAt: r.publishedAt, manifest: r.manifest, installers: r.installers, manifestWeek: delta(r.manifest, thenRelease.get(r.tag)?.manifest ?? 0) })),
        packageReleases: (gh.releases || []).filter((r) => r.kind === 'cli' || r.kind === 'mcp').length,
        error: gh.error ?? null,
        stale: Boolean(gh.stale),
      },
      weekAgoDay: weekAgo?.day ?? null,
      history: history.map((r) => ({
        day: r.day,
        npmWeek: Object.fromEntries(NPM_PACKAGES.map((pkg) => [pkg, r.npm?.[pkg]?.lastWeek ?? null])),
        feedChecks: r.github?.feedChecks ?? null,
        manifestTotal: sum((r.github?.releases || []).filter((x) => x.kind === 'server').map((x) => x.manifest)),
      })),
    }
  }

  return { refresh, view, claim, collect }
}
