// The growth readout's live numbers (admin.growth `live`, read by the launch watch): honest names for what is counted.
//
//   opensOfOthers  "opens of others' slates": guestViews admission receipts (methods/guest-admission.mjs), each a
//                  slate opened by someone who does not own it (a shared link, a public slate). No live presence is
//                  needed, so it is NOT people joining live. opens: receipts; slates: distinct slates; people: distinct
//                  viewers (an account, else the browser's guest id). Staff and probe viewers are left out, and so
//                  is a receipt marked automated or probe by its user agent (guest-admission.mjs admissionMarks): a
//                  crawler, a link preview, a headless browser such as the ship's own canvas checks.
//   joinedLive     "joined live": slates where a second, different person was on the slate live while the first one
//                  was (together-core.mjs, the funnel's 'together' step, once per slate), by who made it two.
//   joins          the old name for opensOfOthers.opens, kept for one release so readers move over (2026-12-10).
//
// Counts only: no slate id, account id, name or address leaves this function. Pure over injected reads: tested in
// scripts/growth-live-readout.test.mjs.

export const LIVE_READ_LIMIT = 20000
const DAY = 86_400_000

const startOfDay = (at) => Date.parse(`${new Date(at).toISOString().slice(0, 10)}T00:00:00Z`)

/**
 * views: the guestViews collection (find). togetherRows: growthDays rows (the admin read already has them: { day, step,
 * kind, n }). leftOut(userIds) -> Set of the viewer accounts that are staff or probes. → { today, week } each
 * { opensOfOthers: { opens, slates, people }, joinedLive: { slates, member, guest }, joins }
 */
export async function liveReadout({ views, togetherRows = [], leftOut = async () => new Set(), now = Date.now() }) {
  const today = startOfDay(now)
  const week = today - 6 * DAY
  // newest first, so a read cut at the limit drops the oldest receipts and today's numbers stay whole
  const rows = views ? await views.find({ timestamp: { $gte: week } }, { projection: { slateId: 1, userId: 1, guestCollaboratorId: 1, slateOwnerUserId: 1, timestamp: 1, automated: 1, probe: 1 }, sort: { timestamp: -1 }, limit: LIVE_READ_LIMIT }).toArray() : []
  const viewerIds = [...new Set(rows.map((row) => row.userId).filter((id) => typeof id === 'string' && id))]
  const skip = viewerIds.length ? await leftOut(viewerIds) : new Set()
  const opens = (since) => {
    const kept = rows.filter((row) => Number(row.timestamp) >= since && row.slateId && row.automated !== true && row.probe !== true &&
      !(row.userId && (skip.has(row.userId) || row.userId === row.slateOwnerUserId)))
    return {
      opens: kept.length,
      slates: new Set(kept.map((row) => row.slateId)).size,
      people: new Set(kept.map((row) => (row.userId ? `u:${row.userId}` : `g:${row.guestCollaboratorId}`))).size,
    }
  }
  const joined = (sinceDay) => {
    const out = { slates: 0, member: 0, guest: 0 }
    for (const row of togetherRows) {
      if (row?.step !== 'together' || typeof row.day !== 'string' || row.day < sinceDay) continue
      const n = Number(row.n) || 0
      out.slates += n
      if (row.kind === 'member') out.member += n
      else if (row.kind === 'guest') out.guest += n
    }
    return out
  }
  const window = (since) => {
    const opensOfOthers = opens(since)
    return { opensOfOthers, joinedLive: joined(new Date(since).toISOString().slice(0, 10)), joins: opensOfOthers.opens }
  }
  return { today: window(today), week: window(week), truncated: rows.length >= LIVE_READ_LIMIT }
}
