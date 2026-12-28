// The rule for apps outside Slatebox (outside-apps.mjs) over this server's collections, for the enterprise loader and the
// enterprise code: at an action, in a sign-in, and for what runs with nobody there.
import { MongoInternals } from 'meteor/mongo'
import { STUDENT_LOCKS } from '../../imports/api/common/classroom.mjs'
import { accountHeld } from '../account-review/hold'
import { classSlates, outsideApps } from './outside-search-meteor'

export { classSlates, outsideApps }

/** Why this account may connect or use no outside app at all (words for its person), or null. */
export const appsRefusal = (userId) => outsideApps.refusal({ userId })

/** Whether what this account has connected stands still: true while its person has yet to look at it (account-review), or the words of a student account's refusal. */
export const appsHeld = async (userId) => (await accountHeld(userId)) || ((await outsideApps.student(userId)) && STUDENT_LOCKS.mcp)

/** Why a recipe of this person reads one of these slates to nobody outside (words that say it), or null: asked for all of them at once. */
export const slatesRefused = (userId, slateIds) => outsideApps.refusal({ userId, where: { places: slateIds.map((slateId) => ({ slateId })) } })

/** Whether a save by this person starts nothing outside Slatebox: a student's, or one on a class slate by somebody in the class. */
export const savesQuietly = async ({ userId, shareId }) => Boolean(userId && await outsideApps.refusal({ userId, where: { shareId } }))

/** Whether a page shows what reaches an outside app; no, when it cannot be told: the slate opens all the same. */
export const outsideAppsOffered = ({ userId, shareId }) => outsideApps.refusal({ userId, where: { shareId } }).then((words) => !words, (error) => {
  console.error('[outside-apps]', error?.message)
  return false
})

/** One row of a collection by its id, the named fields only (enterprise/server/student-apps.mjs placeOfCall). */
export const findRow = (name, _id, projection) => MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection(name).findOne({ _id }, { projection })
