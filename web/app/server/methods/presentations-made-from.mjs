// The presentations that go with slates deleted for good, for whoever is asked before the press. Runs without Meteor.

/**
 * Which presentations go when a slate goes: everybody's, except a course's tour, which is the course's own and goes with it
 * (learn/course-publish.mjs).
 */
export const madeFrom = (shareIds) => ({ slateShareId: { $in: shareIds }, 'learn.compiled': { $ne: true } })

/**
 * What a person is told of them: the titles of their own, and how many others made. A title somebody else gave theirs is not
 * said: { names, others }, or undefined when there is none.
 */
export function presentationsSaid(made, viewerId) {
  if (!made.length) return undefined
  const names = made.filter((one) => one.userId === viewerId).map((one) => one.name)
  return { names, others: made.length - names.length }
}

/**
 * The presentations made from these slates (by share id), one for each maker of each slate, under the name of its newest
 * version: [{ shareId, userId, name }], by name. notBy: accounts whose own are not told (they go with the account, as its work).
 */
export async function presentationsMadeFrom(presentations, shareIds, { notBy = [] } = {}) {
  const asked = [...new Set(shareIds.filter((id) => typeof id === 'string' && id))]
  if (!presentations || !asked.length) return []
  const rows = await presentations.find(madeFrom(asked), { projection: { slateShareId: 1, userId: 1, name: 1, version: 1 } }).toArray()
  const newest = new Map()
  for (const row of rows) {
    if (notBy.includes(row.userId)) continue
    const key = `${row.slateShareId}\n${row.userId}`
    if (!newest.has(key) || (row.version ?? 0) > (newest.get(key).version ?? 0)) newest.set(key, row)
  }
  return [...newest.values()]
    .map((row) => ({ shareId: row.slateShareId, userId: row.userId, name: row.name || 'Untitled presentation' }))
    .sort((a, b) => a.name.localeCompare(b.name) || String(a.shareId + a.userId).localeCompare(String(b.shareId + b.userId)))
}
