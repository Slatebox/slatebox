/* eslint-disable no-underscore-dangle */
// Whether nobody ever used an account a team made (removing someone from a team: methods/team-member-slates.js).
// An account belongs to its person, so a removal keeps it, unless all three of these are certain:
//   1. this team's invitation, or its company directory (SCIM), made it;
//   2. nobody ever signed in to it, in any way;
//   3. it owns nothing.
// 1 and 2 are one mark, `neverUsed`, written in the same insert that makes the account (common/accounts.js onCreateUser:
// nothing else writes it) and taken off for good before the first session or token of it is stored
// (unused-account-meteor.js). No mark, or any trace of use beside it, is a doubt, and a doubt keeps the account: so does an
// account from before the mark. A school-made student account has a rule of its own (roster/student-removal.mjs).
// Pure: scripts/unused-account.test.mjs.
import { membershipsOf } from './memberships.mjs'

export const MADE_BY = Object.freeze(['invitation', 'directory'])

/** What a new account the team makes for someone starts with; null for any other new account. */
export function unusedMark({ madeBy, orgId } = {}, now = Date.now()) {
  if (!MADE_BY.includes(madeBy) || typeof orgId !== 'string' || !orgId) return null
  return { madeBy, orgId, at: new Date(now) }
}

/**
 * A removal has the account to itself while it runs (said again every GOING_MS / 3, unused-account-meteor.js): a first
 * sign-in is refused meanwhile. One that stopped holds nobody up for longer than this.
 */
export const GOING_MS = 60000
export const beingRemoved = (user, now = Date.now()) => new Date(user?.neverUsed?.goingAt || 0).getTime() > now - GOING_MS

/** The mark goes for good: nothing writes it again. */
export const usedUpdate = (userId) => ({ selector: { _id: userId, neverUsed: { $exists: true } }, modifier: { $unset: { neverUsed: '' } } })

/** What the rule reads of an account. */
export const UNUSED_FIELDS = Object.freeze({ neverUsed: 1, orgId: 1, isOrgOwner: 1, teams: 1, services: 1, emails: 1, pro: 1, checkoutClaim: 1, education: 1, isAnonymous: 1, isMasterUser: 1 })

// What Meteor and the directory write on an account before anyone uses it: an emailed link waiting, an emptied list of sessions.
const BEFORE_USE = ['password', 'email', 'resume']
function traceOfUse(user) {
  const services = user.services || {}
  if (Object.keys(services).some((name) => !BEFORE_USE.includes(name))) return true
  if (Object.keys(services.password || {}).some((name) => !['reset', 'enroll'].includes(name))) return true
  return (services.resume?.loginTokens || []).length > 0
}

/** 1 and 2: → 'invitation' or 'directory' (what made it for orgId, never used since), or null: keep it. */
export function neverUsedIn(user, orgId) {
  const mark = user?.neverUsed
  if (!mark || !MADE_BY.includes(mark.madeBy) || !orgId || mark.orgId !== orgId) return null
  // something bought for it, or granted to it, can arrive before anyone signs in
  if (user.isAnonymous || user.isMasterUser || user.isOrgOwner || user.pro || user.checkoutClaim || user.education) return null
  // an invited address is confirmed by its person only (the directory's own accounts start with it confirmed)
  if (mark.madeBy === 'invitation' && (user.emails || []).some((entry) => entry?.verified === true)) return null
  // in another team too, turned off there or not
  if (membershipsOf(user).some((m) => m.orgId !== orgId)) return null
  return traceOfUse(user) ? null : mark.madeBy
}

// what a sign-in writes on the account
export const SIGNED_IN = ['resume.loginTokens.0', 'password.bcrypt', 'password.argon2', 'google', 'github', 'microsoft', 'sso', 'lti', 'passkey']
/** Asked again in the writes themselves: before the first thing goes (goingUpdate) and as the account is deleted. */
export const stillUnused = (userId, orgId) => ({
  _id: userId, 'neverUsed.orgId': orgId, ...Object.fromEntries(SIGNED_IN.map((path) => [`services.${path}`, { $exists: false }])),
  pro: { $exists: false }, checkoutClaim: { $exists: false }, $nor: [{ 'neverUsed.madeBy': 'invitation', 'emails.verified': true }],
})
/**
 * From here nobody's first sign-in is let in, and the emailed link stops: no password is chosen on an account that is
 * going. No match: someone signed in since the account was looked at.
 */
export const goingUpdate = (userId, orgId, now = Date.now()) => ({ selector: stillUnused(userId, orgId), modifier: { $set: { 'neverUsed.goingAt': new Date(now) }, $unset: { 'services.password.enroll': '', 'services.password.reset': '' } } })

/**
 * 3: what an account can own, by collection and the field that names its owner (account-data/register.mjs lists them all;
 * the test checks these against it). What is only about the account (a notification to it, its name on someone's slate,
 * an invitation to it) is not its own. Money is, whatever is left of it.
 */
export const OWNED = Object.freeze({
  slates: 'userId', slateTrash: 'userId', projects: 'ownerId', slatePresentations: 'userId', slateWalkthroughs: 'userId',
  archivedSlates: 'userId', libraryItems: 'authorId', shapes: 'ownerId', iconPacks: 'userId', courseDrafts: 'userId', courseResources: 'userId',
  personalFacts: 'userId', providerKeys: 'ownerId', integrations: 'ownerId', mcpConnections: 'ownerId',
  learnEnrollments: 'userId', learnCertificates: 'learner.userId',
  // a way in is a trace of use too: a token (one ended long ago included) or a passkey
  slateApiTokens: 'userId', passkeys: 'userId',
  enterpriseLicenses: 'userId', wallets: '_id',
})

/** → whether the account owns anything. collection(name) → a MongoDB collection. */
export async function ownsAnything(collection, userId) {
  const found = await Promise.all(Object.entries(OWNED).map(([name, field]) =>
    collection(name).findOne({ [field]: name === 'wallets' ? `user:${userId}` : userId }, { projection: { _id: 1 } })))
  // a guest whose work was handed over to it
  return found.some(Boolean) || Boolean(await collection('users').findOne({ handedOverTo: userId }, { projection: { _id: 1 } }))
}
