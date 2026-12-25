// Signing someone out everywhere waits until it is done.
//
// Meteor's accounts-base (3.4.1) starts the write that empties an account's list of sessions without returning its
// promise. resetPassword and enrollment say `await Accounts._clearAllLoginTokens(...)` and wait for nothing, then store
// the new session: when the empty list arrives second, it takes the new session with it, and the person is signed out
// the moment their new password is saved. If the write fails, nobody hears of it and the old sessions stay.
// logoutAllClients does not wait either, so someone who signs in again at once can lose that session.
//
// Both are replaced at server start (session-wipe-meteor.js, the first import that touches accounts) with the same
// write, waited for. A write that fails is an error: nobody is told "signed out everywhere" when they are not. A password
// reset has stored the new password and used its link by then, so the error has a code of its own (SESSIONS_OPEN) and the
// reset page says what is done and what is not (imports/api/common/reset-words.mjs).
// A session also says where it came from (a company's sign-on: ssoConnectionId, a school's portal: via). getNewToken, behind
// "sign out my other devices", trades a session for a new one that says nothing of it, and with removeOtherTokens two pages
// at once end each other's. Both are replaced as well (keepSessionMarks): the new one says what the old one did, is stored
// only while the old one still is, and one page of the two gets it.
//
// UPSTREAM is what these replace; scripts/session-wipe.test.mjs fails when a Meteor update changes any of it, so this
// file is read again, and removed once Meteor waits. Pure.

export const UPSTREAM = Object.freeze({
  'accounts-base': '3.4.1',
  'accounts-password': '3.3.3',
  // sha256 of each function's own text in accounts-base/os/accounts_server.js
  texts: Object.freeze({
    wipe: 'd006b8351046158ee744a5e3f1ca4535d95da6e45b497fce0ac4eec8665e7db2',
    logoutAll: '9d0d3dc73f5602d0f25d9f470790efc235e0104af5d433270bea14075686d0ea',
    newToken: 'c404a818bf1e0b3203da69fed7b732ab84e19b89319a2051780524d82628a73a',
    removeOthers: 'c46ea9fe77b78ba654a08f9f64072679a1b02e833da862f40e1d9e61ffcb5027',
  }),
})

/**
 * accounts: Meteor's Accounts (its users, its account data). handlers: Meteor.server.method_handlers.
 * refusal(error): what the browser is told when the sessions could not be ended, thrown in place of the database's error.
 */
export function waitForSessionWipes(accounts, handlers, { refusal = (error) => error } = {}) {
  accounts._clearAllLoginTokens = async function clearAllLoginTokens(userId) {
    try {
      await this.users.updateAsync(userId, { $set: { 'services.resume.loginTokens': [] } })
    } catch (error) {
      throw refusal(error)
    }
  }

  handlers.logoutAllClients = async function logoutAllClients() {
    const { userId, connection } = this
    const session = accounts._getLoginToken(connection.id)
    // this connection lets go of its session first: one whose session ends is closed, and this one still has to answer
    accounts._setLoginToken(userId, connection, null)
    try {
      await accounts._clearAllLoginTokens(userId)
    } catch (error) {
      accounts._setLoginToken(userId, connection, session)
      throw error
    }
    await accounts._successfulLogout(connection, userId)
    await this.setUserId(null)
  }
}

/** How long a session that was just traded waits before it may be traded again: its page may not have heard the answer. */
export const TRADE_MS = 10_000

/**
 * The same accounts and handlers: a session traded for a new one keeps what it said, its age too, and is traded once at a time.
 * refused(words): someone who is not signed in. tryAgain(error or null): nothing was traded or ended, and this session stands.
 */
export function keepSessionMarks(accounts, handlers, { refused = (words) => new Error(words), tryAgain = (error) => error || new Error('Try again.') } = {}) {
  const SESSIONS = 'services.resume.loginTokens'
  // the session this connection is signed in with, unless another page just traded it
  const standing = (userId, session) => ({ _id: userId, [SESSIONS]: { $elemMatch: { hashedToken: session, traded: { $not: { $gt: new Date(Date.now() - TRADE_MS) } } } } })
  const orAgain = (run) => async function traded() {
    if (!this.userId) throw refused('You are not logged in.')
    try {
      return await run(this, this.userId, accounts._getLoginToken(this.connection.id))
    } catch (error) {
      // (a refusal in words of its own stays; a database that is away is told as one)
      throw error?.errorType === 'Meteor.Error' ? error : tryAgain(error)
    }
  }

  handlers.getNewToken = orAgain(async (invocation, userId, session) => {
    const user = await accounts.users.findOneAsync(userId, { fields: { [SESSIONS]: 1 } })
    const now = user?.services?.resume?.loginTokens?.find((one) => one.hashedToken === session)
    if (!now || !(await accounts.users.updateAsync(standing(userId, session), { $set: { [`${SESSIONS}.$.traded`]: new Date() } }))) throw tryAgain(null)
    // (chooses: a password may be chosen in that session, once. That stays with it.)
    const { hashedToken, traded: _traded, chooses: _chooses, ...said } = now
    const stamped = { ...accounts._generateStampedLoginToken(), ...said }
    // stored only while the one before still stands, and handed out only when it is stored
    await accounts._insertLoginToken(userId, stamped, { [`${SESSIONS}.hashedToken`]: hashedToken })
    if (!(await accounts.users.findOneAsync({ _id: userId, [`${SESSIONS}.hashedToken`]: accounts._hashLoginToken(stamped.token) }, { fields: { _id: 1 } }))) throw tryAgain(null)
    return accounts._loginUser(invocation, userId, stamped)
  })

  // Meteor's ends the others even when this session is no longer one of them: two pages at once then end each other's
  handlers.removeOtherTokens = orAgain(async (_invocation, userId, session) => {
    if (!(await accounts.users.updateAsync(standing(userId, session), { $pull: { [SESSIONS]: { hashedToken: { $ne: session } } } }))) throw tryAgain(null)
  })
}
