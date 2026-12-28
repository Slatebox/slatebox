/* eslint-disable no-underscore-dangle, no-await-in-loop, no-restricted-syntax, no-continue */
// What happens to a person their company turns off over SCIM (active=false, or DELETE). Pure: a
// plan, and an executor that runs it through an injected store. Nothing here deletes the account
// or a slate: deleting a person stays a deliberate owner action (organizations.removeMember).
//
// 1. Signed out everywhere: every saved session ends (open tabs close), and their API tokens,
//    one-time sign-in links and passkeys end (server/sso/accounts.mjs revokeCredentials).
// 2. The account is disabled (isDisabled, disabledBy 'scim'): sign-in, API tokens and passkeys
//    already refuse a disabled account.
// 3. Their roles in the team end (the team's Permissions rows for them).
// 4. The slates and projects they own in the team move to the team's recipient for departing members (the
//    owner unless a team admin chose someone else), with formerOwnerId kept, and their sharing,
//    comments and messages as they are. Slates outside the team (no orgId) stay on the account.
// 5. A team billed for Slatebox Business pays for one member fewer (membersChanged).
//
// Turned on again (active=true), the account signs in again with SSO; slates do not move back.
import { activeMemberships } from '../teams/memberships.mjs'

export const DISABLED_BY_SCIM = 'scim'
export const DISABLED_MESSAGE = 'This Slatebox account is turned off. Ask your team admin.'

export const REMOVED_MESSAGE = 'This Slatebox account was turned off after a reported slate. Reply to the email we sent you if you think this is a mistake.'

/** What the sign-in page tells this refusal by (Meteor.Error details). */
export const DISABLED_DETAIL = 'account-off'

/**
 * For Accounts.validateLoginAttempt: no sign-in of any kind, a saved session included, for a disabled account. An
 * attempt that already failed (a wrong password) stays refused with the answer it has.
 */
export function disabledLoginRefusal(attempt) {
  if (attempt?.user?.isDisabled !== true || attempt.allowed === false) return null
  // (server/slate-reports: turned off by a decision on a report, not by a company)
  return attempt.user.disabledBy === 'moderation' ? REMOVED_MESSAGE : DISABLED_MESSAGE
}

/**
 * The steps for turning a person off, in order, or [] when there is nothing to do (they are off
 * already). user: { _id, orgId, isOrgOwner, isDisabled }; recipientId: who receives their slates.
 */
export function deprovisionPlan(user, { orgId, recipientId }) {
  if (!user || user.orgId !== orgId) return []
  if (user.isOrgOwner) return []
  const steps = []
  // In other teams too (server/teams; user as this team sees it, memberships.mjs asMemberOf): only
  // this team's membership goes off. The account, its sessions and its other teams stay; its
  // tokens made in this team end.
  if (activeMemberships(user).some((m) => m.orgId !== orgId)) {
    // they still sign in, for their other teams: their work moves and their roles end before the membership goes off, so a
    // stop never leaves either with someone outside, and once more after, for what they made or were given meanwhile
    const move = recipientId && recipientId !== user._id ? [{ step: 'moveSlates', from: user._id, to: recipientId, orgId }] : []
    // (off already: every step again, so a run that stopped after the membership went off is finished)
    const roles = { step: 'removeRoles', userId: user._id, orgId }
    steps.push(...move, roles, { step: 'disableMembership', userId: user._id, orgId }, roles, ...move)
    if (user.isDisabled !== true) steps.push({ step: 'membersChanged', orgId })
    return steps
  }
  if (user.isDisabled !== true) steps.push({ step: 'signOut', userId: user._id }, { step: 'disable', userId: user._id })
  steps.push({ step: 'removeRoles', userId: user._id, orgId })
  if (recipientId && recipientId !== user._id) steps.push({ step: 'moveSlates', from: user._id, to: recipientId, orgId, accountOff: true })
  if (user.isDisabled !== true) steps.push({ step: 'membersChanged', orgId })
  return steps
}

/** The account's update when it is turned off. */
export const disableModifier = (now = Date.now()) => ({
  $set: { isDisabled: true, disabledBy: DISABLED_BY_SCIM, disabledAt: new Date(now), 'services.resume.loginTokens': [] },
})

/** The account's update when it is turned on again: only an account SCIM turned off. */
export const enableModifier = () => ({ $unset: { isDisabled: '', disabledBy: '', disabledAt: '' } })

/**
 * Runs a plan. store: { signOut(userId), disable(userId), disableMembership(userId, orgId), removeRoles(orgId, userId),
 * moveSlates(orgId, from, to, { accountOff }) → moved, membersChanged(orgId) }. Answers { moved }.
 */
export async function runDeprovision(plan, store) {
  let moved = 0
  for (const step of plan) {
    if (step.step === 'signOut') await store.signOut(step.userId)
    else if (step.step === 'disable') await store.disable(step.userId)
    else if (step.step === 'disableMembership') await store.disableMembership(step.userId, step.orgId)
    else if (step.step === 'removeRoles') await store.removeRoles(step.orgId, step.userId)
    else if (step.step === 'moveSlates') moved += (await store.moveSlates(step.orgId, step.from, step.to, { accountOff: step.accountOff === true })) || 0
    else if (step.step === 'membersChanged') await store.membersChanged(step.orgId)
  }
  return { moved }
}
