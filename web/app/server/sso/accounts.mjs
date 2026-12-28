// Which Slatebox account an SSO identity signs in to. No Meteor import: unit-tested with node.
//
// 1. The account already linked to this issuer and subject.
// 2. Otherwise the account with the same email address, only when the identity provider says
//    the address is verified, and only if that account is not a guest and not linked to
//    another SSO identity. Slatebox must also have verified the address itself: anyone can type
//    any address into their own account, so an unverified address is no proof that the account
//    belongs to the person signing in. The one exception is an account nobody can use yet (a
//    team invitation not yet accepted: no password, no session, no API token, no passkey). Linking ends
//    every other way into the account (linkModifier, revokeCredentials).
// 3. Otherwise a new account (just-in-time provisioning). It joins the default team (the team
//    the setup link's first admin made) as a Member, unless the server is invite-first
//    (defaultRole 'none'). An invitation to a team is an account already: it is linked in step 2
//    and keeps its own team.
//
// When allowed email domains are set, an identity with an address outside them is refused at
// every step: it neither signs in, nor links, nor gets an account.
import { activeMemberships, isMemberOf, ownsTeam } from '../teams/memberships.mjs'
import { PUT_OUT, endedBecause } from '../connections/why.mjs'

export function ssoIdentity(claims, issuer) {
  const email = typeof claims.email === 'string' ? claims.email.trim().toLowerCase() : ''
  const text = (value) => (typeof value === 'string' ? value.trim().slice(0, 100) : '')
  return {
    issuer,
    subject: claims.sub,
    email,
    emailVerified: claims.email_verified === true,
    firstName: text(claims.given_name) || (text(claims.name).split(' ')[0] || ''),
    lastName: text(claims.family_name),
  }
}

const linkedTo = (user, identity) =>
  user?.services?.sso?.issuer === identity.issuer && user?.services?.sso?.subject === identity.subject

const ownsAddress = (user, email) =>
  (user?.emails || []).some(entry => entry?.verified === true && String(entry.address || '').toLowerCase() === email)

/** Can anyone get into this account today: a password, a saved session, an API token or a passkey? */
export function hasCredentials(user, { apiTokens = 0, passkeys = 0 } = {}) {
  const password = user?.services?.password
  return Boolean(password?.bcrypt || password?.argon2 || password?.srp) ||
    (user?.services?.resume?.loginTokens?.length || 0) > 0 ||
    apiTokens > 0 ||
    passkeys > 0
}

/** Whether the address is in one of the allowed domains; every address is when none are set. */
export function emailDomainAllowed(email, domains) {
  if (!Array.isArray(domains) || domains.length === 0) return true
  const at = String(email || '').lastIndexOf('@')
  if (at < 1) return false
  const domain = String(email).slice(at + 1).toLowerCase()
  return domains.includes(domain)
}

export const OUTSIDE_DOMAINS = 'the email address is not in a domain this Slatebox allows'

export function decideAccount(identity, { bySubject, byEmail, byEmailApiTokens = 0, byEmailPasskeys = 0, domains } = {}) {
  if (!emailDomainAllowed(identity.email, domains)) return { action: 'refuse', reason: OUTSIDE_DOMAINS }
  if (bySubject && linkedTo(bySubject, identity)) {
    if (bySubject.isDisabled) return { action: 'refuse', reason: 'this Slatebox account is disabled' }
    return { action: 'login', userId: bySubject._id }
  }
  if (!identity.email) return { action: 'refuse', reason: 'the identity provider sent no email address' }
  if (!identity.emailVerified) return { action: 'refuse', reason: 'the identity provider has not verified the email address' }
  if (byEmail) {
    if (byEmail.isAnonymous) return { action: 'refuse', reason: 'the address belongs to a guest' }
    if (byEmail.isDisabled) return { action: 'refuse', reason: 'this Slatebox account is disabled' }
    if (byEmail.services?.sso && !linkedTo(byEmail, identity)) {
      return { action: 'refuse', reason: 'the account is linked to another single sign-on identity' }
    }
    if (!ownsAddress(byEmail, identity.email) && hasCredentials(byEmail, { apiTokens: byEmailApiTokens, passkeys: byEmailPasskeys })) {
      return { action: 'refuse', reason: 'an account with this address exists, but Slatebox never verified the address' }
    }
    return { action: 'link', userId: byEmail._id }
  }
  return { action: 'create' }
}

export function ssoService(identity, refreshToken, now = Date.now()) {
  return {
    issuer: identity.issuer,
    subject: identity.subject,
    ...(identity.connectionId && { connectionId: identity.connectionId }),
    ...(refreshToken ? { refreshToken } : {}),
    lastSignIn: new Date(now),
    checkedAt: new Date(now),
  }
}

/**
 * The update that links an existing account to its SSO identity. The account then signs in with
 * SSO only: its password and every saved session end here (API tokens, sign-in links and passkeys
 * end in revokeCredentials).
 */
export function linkModifier(user, identity, refreshToken, now = Date.now(), { keepPassword = false } = {}) {
  const $set = { 'services.sso': ssoService(identity, refreshToken, now), 'services.resume.loginTokens': [] }
  const index = (user.emails || []).findIndex(entry => String(entry.address || '').toLowerCase() === identity.email)
  if (index >= 0) $set[`emails.${index}.verified`] = true
  // A break-glass account (the team owner, or an admin the team named) keeps its password, so the
  // team is never locked out when its identity provider is down.
  return keepPassword ? { $set } : { $set, $unset: { 'services.password': '' } }
}

/** The update for an account whose identity provider refused its session: signed out everywhere. */
export function revokedModifier(now = Date.now()) {
  return {
    $set: { 'services.resume.loginTokens': [], 'services.sso.revokedAt': new Date(now), 'services.sso.checkedAt': new Date(now) },
    $unset: { 'services.sso.refreshToken': '' },
  }
}

// Other ways in that a revocation ends too, registered by code this file cannot import (enterprise
// Slatebox Live's Zoom sign-in pairings): fn(userId). A hook that fails never stops the revocation.
const revokedHooks = new Set()
/** → off() */
export function onCredentialsRevoked(fn) {
  revokedHooks.add(fn)
  return () => revokedHooks.delete(fn)
}

/**
 * Revoke the account's API tokens and remove its one-time sign-in links and its passkeys, and
 * whatever onCredentialsRevoked registered.
 * keepPasskeys: a break-glass account keeps its passkeys (its way in while the provider is down).
 * because: PUT_OUT when the person is turned off and may be let in again (connections/why.mjs).
 */
export async function revokeCredentials({ apiTokens, loginLinks, apiLinks, passkeys }, userId, now = Date.now(), { keepPasskeys = false, because = null } = {}) {
  await apiTokens.updateAsync({ userId, revokedAt: null }, { $set: { revokedAt: now, ...(because && endedBecause(because)) } }, { multi: true })
  await loginLinks.removeAsync({ userId })
  await apiLinks.removeAsync({ userId })
  if (passkeys && !keepPasskeys) await passkeys.removeAsync({ userId })
  for (const hook of revokedHooks) {
    try { await hook(userId) } catch { /* the revocation itself stands */ }
  }
}

/**
 * The SSO accounts due for a check at the identity provider. Every one of them, not only those
 * with an open session: an API token works without one.
 */
export function sessionCheckQuery(now, checkSeconds) {
  return { 'services.sso.refreshToken': { $exists: true }, 'services.sso.checkedAt': { $lt: new Date(now - checkSeconds * 1000) } }
}

/**
 * What the provider said of one of them (refreshSession), written on the account: only while it still has the session that was
 * asked about. The question takes a moment, and the link may end meanwhile (teams/leave-traces.mjs) or be made anew: then its
 * answer is about nothing any more, and a write would leave half a link that opens nothing and that nobody can end.
 * users: raw. → 'active', 'revoked' (its tokens, sign-in links and passkeys end too) or 'unknown'; null: nothing was written
 */
export async function settleSession({ users, credentials }, user, outcome, now = Date.now()) {
  const status = ['active', 'revoked'].includes(outcome?.status) ? outcome.status : 'unknown'
  const update = status === 'revoked' ? revokedModifier(now)
    // (unknown: asked again in a later pass, not at once)
    : { $set: { ...(status === 'active' && { 'services.sso.refreshToken': outcome.refreshToken }), 'services.sso.checkedAt': new Date(now) } }
  const { connectionId, refreshToken } = user.services.sso
  const written = await users.updateOne({ _id: user._id, 'services.sso.refreshToken': refreshToken, 'services.sso.connectionId': connectionId ?? null }, update)
  if (!written.matchedCount) return null
  if (status === 'revoked') await revokeCredentials(credentials, user._id, now, { because: PUT_OUT })
  return status
}

/**
 * The user document handed to Accounts.insertUserDoc for a new SSO account (no password). With
 * orgId it is a Member of that team: no people claims, not the owner.
 */
export function newUserDocument(identity, refreshToken, now = Date.now(), { orgId } = {}) {
  return {
    emails: [{ address: identity.email, verified: true }],
    profile: { firstName: identity.firstName, lastName: identity.lastName },
    services: { sso: ssoService(identity, refreshToken, now) },
    ...(typeof orgId === 'string' && orgId ? { orgId } : {}),
  }
}

/**
 * The team an SSO account joins as a Member, or null: only an account in no team yet (an
 * invitation, an owner or anyone already in a team keeps theirs, with every role they have), never
 * a guest, and never on an invite-first server (defaultRole 'none') or one without a default team.
 */
export function teamToJoin(user, { defaultRole, defaultTeamId } = {}) {
  if (defaultRole === 'none') return null
  if (typeof defaultTeamId !== 'string' || !defaultTeamId) return null
  if (!user || user.isAnonymous) return null
  if (typeof user.orgId === 'string' && user.orgId) return null
  return defaultTeamId
}

/** The update that makes an account a Member of orgId: it matches only while the account has no team. */
export function joinTeamUpdate(userId, orgId) {
  return {
    selector: { _id: userId, isAnonymous: { $ne: true }, orgId: { $in: [null, ''] } },
    modifier: { $set: { orgId } },
  }
}

// The session check refreshes at most SESSION_CHECK_CAP accounts per pass (every checkSeconds,
// at most every 30 s). The last pass is recorded for `slatebox status`, which warns when more
// accounts were due than one pass checks: removal at the identity provider then takes longer
// than checkSeconds to reach Slatebox.
export const SESSION_CHECK_CAP = 500
export const SESSION_CHECK_ID = 'ssoSessionCheck'

/** The update that records one session-check pass (no account, no token: counts only). */
export function sessionCheckRecord({ due, checked, revoked, checkSeconds, now = Date.now() }) {
  const $set = { at: new Date(now), due, checked, revoked, cap: SESSION_CHECK_CAP, checkSeconds }
  if (due > SESSION_CHECK_CAP) $set.overCapAt = new Date(now)
  return { $set }
}

// ---- A team's own connection (Team settings > Sign-in & security) ----
//
// The identity is scoped to the connection: services.sso.issuer is "sso:<connection id>", so a
// team that saves another team's provider details (or a SAML entity ID it does not own) still
// never reaches an account linked through the other team's connection.
//
// 1. The account linked to this connection and subject. It must be in the connection's team, or
//    in no team (it joins, unless the team admits people by invitation only).
// 2. Otherwise the account with the address (the provider vouched for it, and assertedEmail
//    checked it is in one of the team's verified domains), with the same guards as above (no
//    guest, not disabled, not linked elsewhere, an address Slatebox verified unless nobody can
//    use the account yet). In the team: linked. In no team: linked and joins (its personal
//    slates stay as they are), unless invitation only. In another team: refused.
// 3. Otherwise a new account, a Member of the team, unless invitation only.

export const OTHER_TEAM = 'This address already belongs to another Slatebox team. Ask that team\'s admin to remove you first, or sign in with another address.'
export const INVITE_ONLY = 'Your team adds people by invitation. Ask a team admin to invite you.'

export const connectionIssuer = (connection) => `sso:${connection._id}`

/** The identity a team connection's sign-in stands for. email: from connections.assertedEmail. */
export function teamIdentity(claims, connection, email) {
  const base = ssoIdentity({ ...claims, email, email_verified: true }, connectionIssuer(connection))
  return { ...base, connectionId: connection._id }
}

// In another team and not in this one (an account may be in several teams: server/teams), or in none.
const inOtherTeam = (user, orgId) => !isMemberOf(user, orgId) && activeMemberships(user).length > 0
const inNoTeam = (user) => activeMemberships(user).length === 0

export function decideTeamAccount(identity, { connection, bySubject, byEmail, byEmailApiTokens = 0, byEmailPasskeys = 0 } = {}) {
  const orgId = connection.orgId
  const inviteOnly = connection.policy?.joinRule === 'invited-only'
  if (bySubject && linkedTo(bySubject, identity)) {
    if (bySubject.isDisabled) return { action: 'refuse', reason: 'this Slatebox account is disabled' }
    if (inOtherTeam(bySubject, orgId)) return { action: 'refuse', reason: OTHER_TEAM }
    if (inNoTeam(bySubject) && inviteOnly) return { action: 'refuse', reason: INVITE_ONLY }
    return { action: 'login', userId: bySubject._id, join: inNoTeam(bySubject) }
  }
  if (!identity.email) return { action: 'refuse', reason: 'the identity provider sent no email address' }
  if (byEmail) {
    if (byEmail.isAnonymous) return { action: 'refuse', reason: 'the address belongs to a guest' }
    if (byEmail.isDisabled) return { action: 'refuse', reason: 'this Slatebox account is disabled' }
    if (byEmail.services?.sso && !linkedTo(byEmail, identity)) {
      return { action: 'refuse', reason: 'the account is linked to another single sign-on identity' }
    }
    if (!ownsAddress(byEmail, identity.email) && hasCredentials(byEmail, { apiTokens: byEmailApiTokens, passkeys: byEmailPasskeys })) {
      return { action: 'refuse', reason: 'an account with this address exists, but Slatebox never verified the address' }
    }
    if (inOtherTeam(byEmail, orgId)) return { action: 'refuse', reason: OTHER_TEAM }
    if (inNoTeam(byEmail) && inviteOnly) return { action: 'refuse', reason: INVITE_ONLY }
    return { action: 'link', userId: byEmail._id, join: inNoTeam(byEmail) }
  }
  if (inviteOnly) return { action: 'refuse', reason: INVITE_ONLY }
  return { action: 'create' }
}

/** Whether an account keeps its password and passkeys when linked: the team owner, or a named break-glass admin. */
export const isBreakGlass = (user, connection) =>
  Boolean(user) && (ownsTeam(user, connection.orgId) || (connection.policy?.breakGlass || []).includes(user._id))

/**
 * Where people may be in more than one team (server/teams): an account in another team that this
 * team invited signs in and joins it as a second team (its current team stays). Any other refusal
 * stands. invited: an open invitation of this team for the account the decision names.
 */
export function admitInvited(decision, { invited, bySubject, byEmail } = {}) {
  if (!invited || decision?.action !== 'refuse' || decision.reason !== OTHER_TEAM) return decision
  if (bySubject) return { action: 'login', userId: bySubject._id, join: true, second: true }
  if (byEmail) return { action: 'link', userId: byEmail._id, join: true, second: true }
  return decision
}
