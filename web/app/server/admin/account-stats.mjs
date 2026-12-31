import { accountKind } from './account-kind.mjs'

// Keep the rolling 7/30-day counters. The chart uses UTC calendar days including today,
// so its oldest bar starts at midnight rather than exactly 30 days ago.
const DAY = 86_400_000
const firstDay = (now) => Math.floor(now / DAY) * DAY - 29 * DAY

const sumIf = (...conditions) => ({ $sum: { $cond: [{ $and: conditions }, 1, 0] } })

export function peoplePipeline(now, visibility = {}) {
  const guest = { $eq: ['$isAnonymous', true] }
  const since = (start) => ({ $and: [
    { $ne: ['$isAnonymous', true] },
    { $eq: [{ $type: '$createdAt' }, 'date'] },
    { $gte: ['$createdAt', new Date(start)] },
    { $lte: ['$createdAt', new Date(now)] },
  ] })
  const week = since(now - 7 * DAY)
  const month = since(now - 30 * DAY)
  const test = { $eq: ['$kind', 'test'] }
  const verified = { $eq: ['$kind', 'verified'] }
  return [
    // Apply the directory's whole visibility filter before counting. An empty filter needs no stage.
    ...(Object.keys(visibility).length ? [{ $match: visibility }] : []),
    // Classify each recent account once. Neither mail addresses nor identities leave this pass.
    { $project: { _id: 0, createdAt: 1, isAnonymous: 1, kind: { $cond: [month, accountKind, null] } } },
    { $group: {
      _id: { $cond: [since(firstDay(now)), { $dateToString: { date: '$createdAt', format: '%Y-%m-%d', timezone: 'UTC' } }, null] },
      total: { $sum: 1 },
      guests: sumIf(guest),
      throwaway: sumIf(test),
      verified: sumIf(verified),
      signups7: sumIf(week, { $not: [test] }),
      signups30: sumIf(month, { $not: [test] }),
      throwaway7: sumIf(week, test),
      throwaway30: sumIf(test),
      verified7: sumIf(week, verified),
      verified30: sumIf(verified),
    } },
  ]
}

export function foldPeople(rows, now) {
  const days = new Map()
  let members = 0
  let guests = 0
  let signups7 = 0
  let signups30 = 0
  let throwaway7 = 0
  let throwaway30 = 0
  let verified7 = 0
  let verified30 = 0
  rows.forEach(row => {
    const { _id: date } = row
    members += row.total - row.guests
    guests += row.guests
    signups7 += row.signups7
    signups30 += row.signups30
    throwaway7 += row.throwaway7 || 0
    throwaway30 += row.throwaway30 || 0
    verified7 += row.verified7 || 0
    verified30 += row.verified30 || 0
    if (date) days.set(date, { signups: row.total - (row.throwaway || 0), throwaway: row.throwaway || 0, verified: row.verified || 0 })
  })
  const daily = Array.from({ length: 30 }, (_, index) => {
    const day = new Date(firstDay(now) + index * DAY).toISOString().slice(0, 10)
    return { day, ...(days.get(day) || { signups: 0, throwaway: 0, verified: 0 }) }
  })
  return { members, guests, signups7, signups30, throwaway7, throwaway30, verified7, verified30, daily }
}

// Only counts leave Mongo. GitHub IDs can be numeric. One account can link multiple methods.
export function providerPipeline() {
  const counts = {}
  const providers = ['google', 'github', 'microsoft']
  providers.forEach(service => {
    const id = `$services.${service}.id`
    counts[service] = { $sum: { $cond: [{ $in: [{ $ifNull: [id, null] }, [null, '']] }, 0, 1] } }
  })
  return [{ $match: { isAnonymous: { $ne: true } } }, { $group: { _id: null, ...counts } }, { $project: { _id: 0 } }]
}
