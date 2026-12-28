// End dates for four records that have none today. MIT, runs without Meteor (scripts/end-dates.test.mjs).
//
// All of them are OFF: nothing here runs, and no index is made, until the server's owner sets a number of days in
// settings.connections.endDates. What each one does, once a day, a batch at a time:
//
//   saveLogDays      the save log (slateEvents) of a slate that was deleted for good goes this many days later. The log
//                    of a slate that is still there is never touched: a sign-off reads it to tell who changed the slate
//                    since the last one, and a board reads it for how long cards waited. Slates deleted for good are
//                    known from deletedSlates, so not the ones deleted before that record began.
//   firstActionDays  the row about an account's first agent action (agentFirstActions) loses the app's name after this
//                    many days, and goes once its account is gone. The row stays while the account does: without it the
//                    next action would be written down as the first.
//   usageDays        the usage record of each model request (aiAudit) goes after this many days. What a request cost
//                    (meterEvents, the wallet) is a money record and is not touched.
//   courseFileDays   a page or file kept because a published course cites it (courseResources) gets a date this many
//                    days ahead once no published course cites it any more; publishing again takes the date away.
import { DELETED_SLATE_DAYS } from '../deleted-slates/core.mjs'

const DAY = 86400000
/** The fewest days each may be set to; fewer (or anything that is not a whole number) leaves it off. */
export const FEWEST_DAYS = Object.freeze({ saveLogDays: 1, firstActionDays: 30, usageDays: 90, courseFileDays: 30 })

/** settings.connections.endDates as { name: days } with only what is on: {} by default. */
export function endDates(settings) {
  const given = settings?.connections?.endDates
  const days = {}
  for (const [name, fewest] of Object.entries(FEWEST_DAYS)) {
    const value = given?.[name]
    if (Number.isInteger(value) && value >= fewest) days[name] = value
  }
  // a deleted slate is remembered this long, so its log has to go before that
  if (days.saveLogDays) days.saveLogDays = Math.min(days.saveLogDays, DELETED_SLATE_DAYS - 30)
  return days
}

/** The indexes the dates that are on read by (server/indexes rows), made only then. */
export function endDateIndexes(days) {
  return [
    ...(days.courseFileDays ? [['courseResources', { cited: 1 }, { sparse: true }]] : []),
  ]
}

/** sourcePage(resourceId): the address a course cites a file by. → async () → what was done, as counts. */
export function createEndDates({ collection, days, sourcePage = (id) => id, now = Date.now, batch = 100, pause = async () => {} }) {
  const cutoff = (n) => now() - n * DAY

  async function pages(name, selector, projection, act) {
    let after = null
    for (;;) {
      const rows = await collection(name).find(after === null ? selector : { $and: [selector, { _id: { $gt: after } }] }, { projection, sort: { _id: 1 }, limit: batch }).toArray()
      if (rows.length) await act(rows)
      if (rows.length < batch) return
      after = rows.at(-1)._id
      await pause()
    }
  }

  const steps = {
    async saveLogDays(n) {
      let removed = 0
      await pages('deletedSlates', { deletedAt: { $lt: new Date(cutoff(n)) } }, { _id: 1 }, async (rows) => {
        for (const { _id } of rows) {
          // made again under the same id (a course's slates), or back from the trash: it is there, so its log stays
          const there = await collection('slates').findOne({ _id }, { projection: { _id: 1 } }) || await collection('slateTrash').findOne({ _id }, { projection: { _id: 1 } })
          if (!there) removed += (await collection('slateEvents').deleteMany({ slateId: _id })).deletedCount
        }
      })
      return removed
    },
    async firstActionDays(n) {
      let changed = 0
      const old = { at: { $lt: new Date(cutoff(n)) } }
      await pages('agentFirstActions', old, { _id: 1, client: 1 }, async (rows) => {
        const ids = rows.map((row) => row._id)
        const there = new Set((await collection('users').find({ _id: { $in: ids } }, { projection: { _id: 1 } }).toArray()).map((row) => row._id))
        changed += (await collection('agentFirstActions').deleteMany({ _id: { $in: ids.filter((id) => !there.has(id)) } })).deletedCount
        const named = rows.filter((row) => there.has(row._id) && row.client !== undefined && row.client !== null).map((row) => row._id)
        if (named.length) changed += (await collection('agentFirstActions').updateMany({ _id: { $in: named } }, { $unset: { client: '' } })).matchedCount
      })
      return changed
    },
    async usageDays(n) {
      let removed = 0
      for (;;) {
        // the oldest first, by the created index
        const rows = await collection('aiAudit').find({ created: { $lt: cutoff(n) } }, { projection: { _id: 1 }, sort: { created: 1 }, limit: batch }).toArray()
        if (rows.length) removed += (await collection('aiAudit').deleteMany({ _id: { $in: rows.map((row) => row._id) } })).deletedCount
        if (rows.length < batch) return removed
        await pause()
      }
    },
    async courseFileDays(n) {
      let dated = 0
      await pages('courseResources', { cited: true, expiresAt: null }, { _id: 1, userId: 1, sourceUrl: 1, canonicalUrl: 1 }, async (rows) => {
        for (const row of rows) {
          const cited = [sourcePage(row._id), row.canonicalUrl, row.sourceUrl].filter((url) => typeof url === 'string' && url)
          if (await collection('libraryItems').findOne({ kind: 'course', status: 'published', 'course.basedOn.url': { $in: cited } }, { projection: { _id: 1 } })) continue
          dated += (await collection('courseResources').updateOne({ _id: row._id, cited: true, expiresAt: null }, { $set: { expiresAt: new Date(now() + n * DAY) } })).matchedCount
        }
      })
      return dated
    },
  }

  return async function sweep() {
    const done = {}
    for (const [name, n] of Object.entries(days)) if (steps[name]) done[name] = await steps[name](n)
    return done
  }
}
