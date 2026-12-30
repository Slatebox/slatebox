// Accounts are made in two ways: by the server for a guest or an invited teammate, and by
// accounts-password's createUser method, whose options come from whoever calls it. Only a
// server call may set the team or the guest flag; onCreateUser reads them from here.
import { Meteor } from 'meteor/meteor'
import { Random } from 'meteor/random'
import { Accounts } from 'meteor/accounts-base'
import { attemptedPassword, isSharedGuestPassword } from './shared-guest-password.mjs'
import { guestStart, START_KEY } from './guest-start.mjs'
import { socialAccountFields } from '../../imports/api/common/social-signin.mjs'
import { namePart } from '../../imports/api/common/person-name.mjs'
import { CONFIRM_REFUSALS, isAddress } from '../../imports/api/common/confirm-address.mjs'
import { unusedMark } from '../teams/unused-account.mjs'

const trusted = new Meteor.EnvironmentVariable()

export function createTrustedUser(options, fields = {}) {
  return trusted.withValue(fields, () => Accounts.createUserAsync(options))
}

/** Whether the account being made right now is one the server makes itself (an invitation), not a guest. */
export function createdByServer() {
  const fields = trusted.get()
  return Boolean(fields) && fields.isAnonymous !== true
}

/** Run make() with the fields only the server may set (the team), e.g. around Accounts.insertUserDoc. */
export function withTrustedFields(fields, make) {
  return trusted.withValue(fields, make)
}

export function onCreateUser(suggested, user) {
  if (isSharedGuestPassword(suggested.password)) throw new Meteor.Error(403, 'Choose another password.')
  // every new account that names an address comes by here, whoever calls createUser (an account without one has none to check)
  if (suggested.email && !isAddress(suggested.email)) throw new Meteor.Error('email-invalid', CONFIRM_REFUSALS['email-invalid'])
  // a name to sign in with in place of an address is the server's to give (a student's account), never the browser's
  if (suggested.username && !trusted.get()) throw new Meteor.Error('email-invalid', CONFIRM_REFUSALS['email-invalid'])
  const fields = trusted.get() || {}
  const muser = user
  muser.isAnonymous = fields.isAnonymous === true
  muser.clientId = Random.hexString(12)
  muser.referredBy = typeof suggested.referredBy === 'string' ? suggested.referredBy.slice(0, 64) : 'slatebox'
  muser.whiteListedIPs = ['*']
  if (typeof fields.orgId === 'string' && fields.orgId) muser.orgId = fields.orgId
  // made for someone by a team (fields.madeBy: its invitation, its directory): nobody has used it yet (teams/unused-account.mjs)
  const unused = unusedMark(fields)
  if (unused) muser.neverUsed = unused
  // a guest named by the page's start key (guest-start.mjs)
  if (fields.isAnonymous === true && typeof fields.userId === 'string') muser._id = fields.userId
  // a roster person's account, under the id their roster row holds for it (roster/service.mjs accountOf)
  else if (typeof fields.accountId === 'string' && fields.accountId) muser._id = fields.accountId
  const profile = suggested.profile && typeof suggested.profile === 'object' ? suggested.profile : {}
  muser.profile = {
    firstName: namePart(profile.firstName),
    lastName: namePart(profile.lastName),
    ...(typeof profile.transcribeOnStart === 'boolean' ? { transcribeOnStart: profile.transcribeOnStart } : {}),
    ...(typeof profile.audioMutedOnStart === 'boolean' ? { audioMutedOnStart: profile.audioMutedOnStart } : {}),
  }
  // Made by Continue with Google / GitHub / Microsoft (server/social-signin): the provider's verified
  // address and the person's name. Meteor's oauth packages give the account neither.
  const social = socialAccountFields(user)
  if (social) {
    muser.emails = social.emails
    muser.profile = { ...muser.profile, firstName: namePart(social.profile.firstName), lastName: namePart(social.profile.lastName), transcribeOnStart: true, audioMutedOnStart: false }
    muser.signedUpWith = social.signedUpWith
  }
  return muser
}

// A guest has no password anyone knows: the caller signs in with the resume token returned.
// `startKey`: the page's secret name for this start; asked again with it, the same guest is answered (guest-start.mjs).
const makeGuest = async (id, { referralCode } = {}) => {
  const email = `guest-${id}@anonymous.slatebox.invalid`
  const userId = await createTrustedUser({
    email,
    password: Random.secret(),
    profile: { firstName: '', lastName: '', transcribeOnStart: true, audioMutedOnStart: false },
    referredBy: typeof referralCode === 'string' ? referralCode : undefined,
  }, { isAnonymous: true, userId: id })
  return { userId, email }
}
const startGuest = guestStart({
  find: (id) => Meteor.users.findOneAsync(id, { fields: { isAnonymous: 1, orgId: 1, createdAt: 1, emails: 1, handedOverTo: 1 } }),
  make: makeGuest,
  freshId: () => Random.id(),
})
export const isStartKey = (value) => typeof value === 'string' && START_KEY.test(value)
export const createGuestAccount = ({ referralCode, startKey } = {}) => startGuest(isStartKey(startKey) ? startKey : null, { referralCode })

export async function guestLoginToken(userId) {
  const stamped = Accounts._generateStampedLoginToken()
  await Accounts._insertLoginToken(userId, stamped)
  return stamped.token
}

// Guests made before guests had their own passwords share one known password, so a
// password sign-in is never accepted for a guest; a guest signs in with its resume token.
Accounts.validateLoginAttempt((attempt) => {
  if (attempt.type === 'password' && attempt.user?.isAnonymous) {
    throw new Meteor.Error(403, 'Guests sign in with their saved session.')
  }
  // An account saved from such a guest may still have that password: it is refused for everyone.
  if (attempt.type === 'password' && isSharedGuestPassword(attemptedPassword(attempt))) {
    throw new Meteor.Error(403, 'That password is no longer accepted. Reset your password to sign in.')
  }
  return attempt.allowed
})
