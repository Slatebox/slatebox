// The account hooks of Continue with Google / GitHub / Microsoft, without Meteor (wired in ./meteor.js,
// unit-tested in scripts/social-signin.test.mjs against Meteor's own order of calls).
//
// Meteor's Accounts.updateOrCreateUserFromExternalService(service, serviceData):
//   1. the account linked to services.<service>.id, else findUser (setAdditionalFindUserOnExternalLogin)
//   2. beforeLogin(service, serviceData, account) (beforeExternalLogin): throwing stops everything
//   3. an account: $set services.<service>.*   none: insert a new account (onCreateUser, validateNewUser)
// So every refusal is decided in 1 and 2, before anything is linked or made.
import { decideSocialAccount, isSocialService, keepIdentityOnly, socialIdentity, socialIdentityOfNewUser, WORDS } from '../../imports/api/common/social-signin.mjs'
import { studentSignInRefusal } from '../../imports/api/common/classroom.mjs'

/**
 * deps: {
 *   findUserByEmail(email) → account or null (case-insensitive, Accounts.findUserByEmail)
 *   credentialCounts(userId) → { apiTokens, passkeys }
 *   signInRefusal(account) → message or null       (sso/index.js socialSignInRefusal)
 *   newAccountRefusal(email) → message or null     (sso/index.js socialNewAccountRefusal)
 *   vouched(userId, email)                         (confirm-address: ends the earlier ways in of an address nobody confirmed)
 *   refuse(message) → an error to throw            (Meteor.Error(403, message))
 *   log?(line)
 * }
 */
export function createSocialHooks({ findUserByEmail, credentialCounts, signInRefusal, newAccountRefusal, vouched = async () => {}, refuse, log = () => {} }) {
  async function findUser({ serviceName, serviceData }) {
    if (!isSocialService(serviceName)) return undefined
    const identity = socialIdentity(serviceName, serviceData)
    const byEmail = identity.email ? await findUserByEmail(identity.email) : null
    const decision = decideSocialAccount(identity, { byEmail, ...(byEmail ? await credentialCounts(byEmail._id) : {}) })
    if (decision.action === 'refuse') throw refuse(decision.reason)
    if (decision.action === 'link') {
      // single sign-on's rules for this account before it is linked (beforeLogin checks them again)
      const refusal = await signInRefusal(byEmail)
      if (refusal) throw refuse(refusal)
      let ended
      try {
        ended = await vouched(byEmail._id, identity.email)
      } catch (error) {
        throw error?.code === 'second-address' ? refuse(error.message) : error
      }
      if (ended) log(`the address of ${byEmail._id} was not confirmed: its earlier ways in ended`)
      log(`${serviceName} linked to account ${decision.userId}`)
      return (await findUserByEmail(identity.email)) || byEmail
    }
    return undefined
  }

  async function beforeLogin(serviceName, serviceData, user) {
    if (!isSocialService(serviceName)) return true
    keepIdentityOnly(serviceName, serviceData)
    if (user) {
      if (user.isAnonymous) throw refuse(WORDS.guest)
      if (user.isDisabled) throw refuse(WORDS.disabled)
      // a student signs in with a linked Google or Microsoft only while their school allows it (and 13 and over)
      const student = studentSignInRefusal(user, serviceName)
      if (student) throw refuse(student)
      const refusal = await signInRefusal(user)
      if (refusal) throw refuse(refusal)
      return true
    }
    const identity = socialIdentity(serviceName, serviceData)
    if (!identity.email || !identity.emailVerified) throw refuse(WORDS.noEmail(serviceName))
    const refusal = await newAccountRefusal(identity.email)
    if (refusal) throw refuse(refusal)
    return true
  }

  async function validateNewUser(user) {
    const identity = socialIdentityOfNewUser(user)
    if (!identity) return true
    if (!identity.email || !identity.emailVerified) throw refuse(WORDS.noEmail(identity.service))
    const refusal = await newAccountRefusal(identity.email)
    if (refusal) throw refuse(refusal)
    return true
  }

  return { findUser, beforeLogin, validateNewUser }
}
