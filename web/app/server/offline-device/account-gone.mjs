// A browser keeps changes that wait to be saved for the person who made them (imports/api/common/offline-slates.mjs).
// When the server ends a session, and again on later pages (at most once a day) while it keeps anything of that account,
// the browser asks here whether that account is gone: deleted, or being deleted by its school (classroom.deletingAt). Then it forgets everything it keeps of that account; an account that still exists keeps
// its waiting changes. The answer says only that: gone or not.
export const ACCOUNT_ID = /^[A-Za-z0-9_-]{1,64}$/

/** users: { findOne(selector, options) } over the accounts (Meteor.users' async find, or a test double). */
export async function accountGone({ users, userId }) {
  if (typeof userId !== 'string' || !ACCOUNT_ID.test(userId)) return null
  const user = await users.findOne({ _id: userId }, { projection: { 'classroom.deletingAt': 1 } })
  return { gone: !user || Boolean(user.classroom?.deletingAt) }
}
