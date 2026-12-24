/* eslint-disable no-underscore-dangle */
// The mark of an account nobody has used yet (unused-account.mjs) on this server: taken off before anyone's first session or
// token of the account is stored, and read when its team removes it.
//
// Every way of signing in ends in Accounts._insertLoginToken, whichever file it lives in: a password, a password chosen from
// an emailed link, Google, GitHub, Microsoft, a passkey, a company's or a school's sign-on, a class code, an LMS launch, a
// sign-in link, a session for an app, Zoom (Meteor's own _loginUser calls it for a handler that only names the account).
// A saved session was stored there first. A token (API, agents, devices, phones) is asked for in a session, and one found
// on the account keeps it as well (unused-account.mjs OWNED).
import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { MongoInternals } from 'meteor/mongo'
import { GOING_MS, beingRemoved, goingUpdate, neverUsedIn, ownsAnything, usedUpdate } from './unused-account.mjs'

const collection = (name) => MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection(name)

const REMOVING = 'This account is just being removed from its team. If you can\'t sign in a minute from now, ask the team for a new invitation.'
async function accountUsed(userId, { refuse = false } = {}) {
  if (typeof userId !== 'string' || !userId) return
  if (refuse && beingRemoved(await Meteor.users.rawCollection().findOne({ _id: userId }, { projection: { neverUsed: 1 } }))) throw new Meteor.Error(403, REMOVING)
  const { selector, modifier } = usedUpdate(userId)
  await Meteor.users.rawCollection().updateOne(selector, modifier)
}

// first the mark, then the session: a sign-in that stops between the two only keeps the account
const insertLoginToken = Accounts._insertLoginToken.bind(Accounts)
Accounts._insertLoginToken = async (userId, stamped, query) => {
  await accountUsed(userId, { refuse: true })
  return insertLoginToken(userId, stamped, query)
}
// any sign-in that was let in, should one ever store its session another way
Accounts.onLogin(async ({ user }) => { if (user?.neverUsed) await accountUsed(user._id) })
// a password chosen from the emailed link, and the sign-in after it refused: the password is theirs all the same
Accounts.onLoginFailure(async ({ user, methodName }) => { if (methodName === 'resetPassword' && user?._id) await accountUsed(user._id) })

/**
 * Its removal starts, and has the account to itself until the function answered is called.
 * → that function, or null when someone signed in since the account was looked at (it stays).
 */
export async function startRemoving(userId, orgId) {
  const going = async () => {
    const { selector, modifier } = goingUpdate(userId, orgId)
    return (await Meteor.users.rawCollection().updateOne(selector, modifier)).matchedCount === 1
  }
  if (!(await going())) return null
  // per-pod: only the server doing this removal keeps it going, while it runs
  const again = setInterval(() => { going().catch(() => {}) }, GOING_MS / 3)
  again.unref?.()
  return () => clearInterval(again)
}

/** What made this account for orgId ('invitation' or 'directory') when nobody ever used it and it owns nothing; null: keep it. */
export async function unusedAccountOf(user, orgId) {
  const madeBy = neverUsedIn(user, orgId)
  return madeBy && !(await ownsAnything(collection, user._id)) ? madeBy : null
}
