// Admin › Overview's cards of what this server counts for itself, read from the day totals (growthDays rows). Counts only. Pure.
import { BROKE_KINDS, BROKE_STEP, COPY_DOORS, COPY_STEP, REFUSED_STEP, VIDEO_LENGTHS, VIDEO_SHAPES, VIDEO_SIZES, ownKind } from '../../imports/api/common/own-counts.mjs'
import { NEW_PEOPLE_STEPS, newPeopleKind } from '../../imports/api/common/new-people.mjs'

const DAY = 86_400_000
const dayOf = (at) => new Date(at).toISOString().slice(0, 10)
export const OWN_DAYS = 30
/** The first UTC day the cards read. */
export const ownSince = (now, days = OWN_DAYS) => dayOf(now - (days - 1) * DAY)

const zeros = (names) => Object.fromEntries(names.map((name) => [name, 0]))
const add = (bag, key, n) => { bag[key] = (bag[key] || 0) + n }
const most = (bag, name) => Object.entries(bag).map(([key, n]) => ({ [name]: key, n })).sort((a, b) => b.n - a.n || a[name].localeCompare(b[name]))

/**
 * rows: { day, source, step, kind, n } → { on, week, month }, each { videos: { started, finished, failed, stopped, shapes, lengths, sizes,
 * reasons }, copies: { n, doors, sources }, chat: { kept, discarded, refused, reasons }, broke: { n, kinds }, people?: { accounts, guests } each
 * { n, devices, sources } }. people: only where the funnel runs (Slatebox Cloud). Lists by count, the most first.
 */
export function ownReadout(rows = [], { now = Date.now(), people = false } = {}) {
  const over = (days) => {
    const since = ownSince(now, days), today = dayOf(now)
    const videos = { started: 0, finished: 0, failed: 0, stopped: 0, shapes: zeros(VIDEO_SHAPES), lengths: zeros(VIDEO_LENGTHS.map(([name]) => name)), sizes: zeros(VIDEO_SIZES.map(([name]) => name)) }
    const copies = { n: 0, doors: zeros(COPY_DOORS) }, chat = { kept: 0, discarded: 0, refused: 0 }, broke = { n: 0, kinds: zeros(Object.keys(BROKE_KINDS)) }
    const failed = {}, refused = {}, from = {}, who = { 'new-account': { n: 0, devices: {}, sources: {} }, 'new-guest': { n: 0, devices: {}, sources: {} } }
    for (const row of rows) {
      const n = Number(row?.n)
      if (!(n > 0) || typeof row.day !== 'string' || row.day < since || row.day > today) continue
      const source = row.source || 'direct'
      if (NEW_PEOPLE_STEPS.includes(row.step)) {
        const side = who[row.step]
        side.n += n; add(side.devices, newPeopleKind(row.kind), n); add(side.sources, source, n)
        continue
      }
      const kind = ownKind(row.step, row.kind)
      if (!kind) continue
      if (row.step === 'video-started') videos.started += n
      else if (row.step === 'video-failed') {
        if (kind === 'stopped') videos.stopped += n
        else { videos.failed += n; add(failed, kind, n) }
      } else if (row.step === 'video-finished') {
        const [shape, length, size] = kind.split('-')
        videos.finished += n; videos.shapes[shape] += n; videos.lengths[length] += n; videos.sizes[size] += n
      } else if (row.step === COPY_STEP) { copies.n += n; copies.doors[kind] += n; add(from, source, n) }
      else if (row.step === 'agent-kept') chat.kept += n
      else if (row.step === 'agent-discarded') chat.discarded += n
      else if (row.step === REFUSED_STEP) { chat.refused += n; add(refused, kind, n) }
      else if (row.step === BROKE_STEP) { broke.n += n; broke.kinds[kind] += n }
    }
    const side = ({ n, devices, sources }) => ({ n, devices: most(devices, 'device'), sources: most(sources, 'source') })
    return {
      videos: { ...videos, reasons: most(failed, 'reason') }, copies: { ...copies, sources: most(from, 'source') },
      chat: { ...chat, reasons: most(refused, 'reason') }, broke, ...(people && { people: { accounts: side(who['new-account']), guests: side(who['new-guest']) } }),
    }
  }
  return { on: true, week: over(7), month: over(OWN_DAYS) }
}
