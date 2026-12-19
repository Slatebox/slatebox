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
// UPSTREAM is what these replace; scripts/session-wipe.test.mjs fails when a Meteor update changes any of it, so this
// file is read again, and removed once Meteor waits. Pure.

export const UPSTREAM = Object.freeze({
  'accounts-base': '3.4.1',
  'accounts-password': '3.3.3',
  // sha256 of each function's own text in accounts-base/os/accounts_server.js
  texts: Object.freeze({
    wipe: 'd006b8351046158ee744a5e3f1ca4535d95da6e45b497fce0ac4eec8665e7db2',
    logoutAll: '9d0d3dc73f5602d0f25d9f470790efc235e0104af5d433270bea14075686d0ea',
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
