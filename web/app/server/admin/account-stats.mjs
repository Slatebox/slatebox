// Keep the rolling 7/30-day counters. The chart uses UTC calendar days including today,
// so its oldest bar starts at midnight rather than exactly 30 days ago.
const DAY = 86_400_000
const firstDay = (now) => Math.floor(now / DAY) * DAY - 29 * DAY

export function peoplePipeline(now) {
  const guest = { $eq: ['$isAnonymous', true] }
  const since = (start) => ({ $and: [
    { $ne: ['$isAnonymous', true] },
    { $eq: [{ $type: '$createdAt' }, 'date'] },
    { $gte: ['$createdAt', new Date(start)] },
    { $lte: ['$createdAt', new Date(now)] },
  ] })
  return [{ $group: {
    _id: { $cond: [since(firstDay(now)), { $dateToString: { date: '$createdAt', format: '%Y-%m-%d', timezone: 'UTC' } }, null] },
    total: { $sum: 1 },
    guests: { $sum: { $cond: [guest, 1, 0] } },
    signups7: { $sum: { $cond: [since(now - 7 * DAY), 1, 0] } },
    signups30: { $sum: { $cond: [since(now - 30 * DAY), 1, 0] } },
  } }]
}

export function foldPeople(rows, now) {
  const days = new Map()
  let members = 0, guests = 0, signups7 = 0, signups30 = 0
  for (const row of rows) {
    members += row.total - row.guests
    guests += row.guests
    signups7 += row.signups7
    signups30 += row.signups30
    if (row._id) days.set(row._id, row.total)
  }
  const daily = Array.from({ length: 30 }, (_, index) => {
    const day = new Date(firstDay(now) + index * DAY).toISOString().slice(0, 10)
    return { day, signups: days.get(day) || 0 }
  })
  return { members, guests, signups7, signups30, daily }
}

// Only counts leave Mongo. GitHub IDs can be numeric. One account can link multiple methods.
export function providerPipeline() {
  const counts = {}
  for (const service of ['google', 'github', 'microsoft']) {
    const id = `$services.${service}.id`
    counts[service] = { $sum: { $cond: [{ $in: [{ $ifNull: [id, null] }, [null, '']] }, 0, 1] } }
  }
  return [{ $match: { isAnonymous: { $ne: true } } }, { $group: { _id: null, ...counts } }, { $project: { _id: 0 } }]
}
