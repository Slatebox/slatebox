/* eslint-disable no-restricted-syntax */
/* eslint-disable no-await-in-loop */
/* eslint-disable default-case */
/* eslint-disable no-underscore-dangle */
// methods
import { slateAdmin } from '../common/slate-access'
import { Random } from 'meteor/random'
import { JoinedSlates } from './joined-slates'
import { deliverTeamInvitations } from './team-invitations.mjs'
import { invitationPath } from '../../imports/api/common/invitation-link.mjs'
import { connections } from '../connections/meteor'
import { forgetGrowthOf, growthStep } from '../growth/meteor'
import { adoptGuestLearning } from '../learn/adopt-guest'
import { automatedFromHeaders, stepSource } from '../../imports/api/common/growth.mjs'
import { Meteor } from 'meteor/meteor'
import { Email } from 'meteor/email'
import { removePresentations } from './presentation-removal'
import { refundBalance } from './wallet'
import { removeAccountAfterRefund } from '../wallet-stripe.mjs'
import { endProForRemoval, PRO_END_FAILED } from './pro'
import { Accounts } from 'meteor/accounts-base'
import { check, Match } from 'meteor/check'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import { createGuestAccount, createTrustedUser, guestLoginToken, isStartKey } from '../common/accounts'
import { resolveSlateRole, slateVisibility } from './slate-role.mjs'
import { slateProjectRoleOf } from '../projects/access-meteor'
import { projectsCore } from '../projects/meteor'
import { endTeamRoles } from '../teams/end-roles-meteor'
import { isSharedGuestPassword } from '../common/shared-guest-password.mjs'
import { setupRequired } from '../self-host-setup/state.js'
import { NOT_SET_UP_MESSAGE } from '../self-host-setup/core.mjs'
import CONSTANTS from '../../imports/api/common/constants'
import AuthManager from '../../imports/api/common/AuthManager'
// The server administrator check (the uberMensch claim alone; no team needed)
import { isInstanceAdmin } from '../permissions'
import { visibleTeams } from '../admin/account-kind.mjs'
import { accountPage, directoryPerson, readSearch } from '../admin/account-directory.mjs'
import { TURNED_OFF_FIELDS, turnOnAccount } from '../teams/turn-on-account-meteor'
import { teamPerson } from '../common/team-person'
import { audit } from '../audit/recorder.mjs'
import { personLabel } from '../audit/meteor'
import { roleChangeRefusal, clearedByAdmin } from '../team-guard.mjs'
import { readCreditName } from '../../imports/api/common/library-model.mjs'
import { removePersonalData } from '../profile/meteor'
import { removeIntegrationsOfAccount } from '../integrations/meteor'
import { removePasskeysOf } from '../passkeys/meteor'
import { releaseUploadsOfSlates, removeUploadsOfAccount } from '../upload-removal'
import { removeSuggestionsOfSlates } from '../agents/suggestions-removal'

import {
  Permissions,
  Claims,
  Organizations,
  Slates,
  Messages,
  SlateAccess,
  SlateApiTokens,
  SlateOperationRuns,
  SlatePresentationConversations,
  Audit,
  LoginLinks,
  APILinks,
  ProviderKeys,
  AIChoices,
  SlateSnapshots,
} from '../../imports/api/common/models'
import utils from '../../imports/api/common/utils'
import { accounts, enrollmentMailAvailable, verificationMailAvailable } from '../instance/meteor'
import { isCloudEdition } from '../../imports/api/common/edition.mjs'
import { membersChanged } from './business'
import { emailLogoUrl } from '../email/setup'
import { sendFailure } from '../email/send-failure.mjs'
import { firstNameOf, loginLink as loginLinkEmail } from '../email/templates.mjs'
import { removalHooks } from '../removal-hooks.mjs'
import { eraseCertificatesWithAccount } from '../learn/student-certificates.mjs'
import { namedAccess } from '../sharing/named-access-meteor'
import { GRANT_FIELDS, PERSON_FIELDS, standingGrants } from '../sharing/named-access.mjs'
import { purgeTrashOf } from '../trash/meteor'
import { markTouchedBy } from '../roster/student-marks-meteor'
import { isStudentAccount } from '../../imports/api/common/classroom.mjs'
import { deleteSlatesForGood } from '../deleted-slates/meteor'
import { CONFIRM_REFUSALS, isAddress, waitingChange } from '../../imports/api/common/confirm-address.mjs'
import { ADDRESS_TAKEN, ADDRESS_TAKEN_REASON, addressTaken } from '../common/address-taken.mjs'
import { activeMemberships, ownsTeam, withMembers } from '../teams/memberships.mjs'
import { apart } from '../blocks/meteor'
import { madeInTeam, multiTeam, teamInvitations, teamsCore } from '../teams/store'
import { createInvitedRows } from '../teams/invited-rows.mjs'
import { actsForTeam } from '../teams/named-team.mjs'
import { asPerson } from '../common/as-person'
import { problem } from '../actions/errors.mjs'
import { adminAddressRefusal, secondAddress } from '../confirm-address/core.mjs'
import { confirmAddress } from '../confirm-address/host.mjs'
import { UNVERIFIED_REFUSALS, teamAllows } from '../../imports/ui/components/teams/team-verify.mjs'
import { departedHolds } from '../roster/departed-meteor'
import { releaseHeldSlates } from '../roster/held-slates-meteor.js'
import { rosters } from '../roster/meteor'
import { namePart, shownName, shownProfile } from '../../imports/api/common/person-name.mjs'
import { nameInMail } from '../email/name-in-mail.mjs'
import { requireNamedTeam } from '../teams/named-team-meteor'
import { KEPT_NAME_FIELDS, nameKeptBy } from '../common/name-kept-by.mjs'
import { KEPT_NAME_WORDS } from '../../imports/api/common/kept-name-words.mjs'


async function sendVerification(userId) {
  if (!verificationMailAvailable()) return { verificationEmailSent: false }
  try {
    await confirmAddress.cancelLinks(userId)
    await Accounts.sendVerificationEmail(userId)
  } catch (error) {
    console.warn(`[mail] a confirmation was not sent: ${sendFailure(error)}`) // eslint-disable-line no-console
    throw new Meteor.Error('verification-delivery', 'Your account is saved. Email delivery failed. Request a new verification email from your profile.')
  }
  return true
}

const method = {}
method[CONSTANTS.methods.users.verificationMailAvailable] = verificationMailAvailable
// Profile → Credits: the confirmation email again, for an account that never confirmed
// (included AI and calls need a confirmed address). Rate limited in metering/limits.mjs.
method[CONSTANTS.methods.users.sendVerification] = async function resendVerification() {
  const user = await Meteor.userAsync()
  if (!user || user.isAnonymous) throw new Meteor.Error('sign-in', 'Sign in to confirm your email address.')
  if (waitingChange(user)) return confirmAddress.resendChange(user)
  if (user.emails?.[0]?.verified) return { alreadyConfirmed: true }
  const sent = await sendVerification(user._id)
  return sent === true ? { sent: true, address: user.emails?.[0]?.address ?? null } : { sent: false }
}
// A guest is never placed in a team: whoever asks gets a plain guest, signed in with the resume
// token returned (a guest has no password anyone knows).
method[CONSTANTS.methods.users.createAnonymous] = async function createAnonymous(opts) {
  // startKey: the page's own secret for this start, so a start asked again answers the same guest (common/guest-start.mjs)
  check(opts, Match.Maybe(Match.ObjectIncluding({ referralCode: Match.Maybe(String), startKey: Match.Maybe(Match.Where(isStartKey)) })))
  if (this.userId) throw new Meteor.Error('signed-in', 'You are already signed in.')
  const { userId, email } = await createGuestAccount({ referralCode: opts?.referralCode, startKey: opts?.startKey })
  // A crawler or headless browser that runs the page (growth tick 42) still gets its guest, so the page works for it,
  // but the account says so (server only), and reads of guests leave it out.
  if (automatedFromHeaders(this.connection?.httpHeaders)) await Meteor.users.updateAsync({ _id: userId }, { $set: { automated: true } })
  return { email, token: await guestLoginToken(userId) }
}

method[CONSTANTS.methods.users.allowedInPrivateBeta] = async () => {
  const user = await Meteor.userAsync()
  if (user) {
    return user.allowedInPrivateBeta
  }
  return false
}

method[CONSTANTS.methods.users.isMasterUser] = async () => {
  const user = await Meteor.userAsync()
  return Boolean(user?.isMasterUser)
}

// The link a message points to: the slate's own address, given only to someone the slate's
// sharing already lets in. A link key is never handed out here.
method[CONSTANTS.methods.users.getSlateAccessUrl] = async function getSlateAccessUrl(opts) {
  check(opts, Match.ObjectIncluding({ slateId: String, nodeId: Match.Maybe(String) }))
  const user = this.userId && await Meteor.users.findOneAsync(this.userId, { fields: { ...PERSON_FIELDS, isMasterUser: 1 } })
  if (!user) return null
  const slate = await Slates.findOneAsync({ _id: opts.slateId }, { fields: { _id: 1, userId: 1, orgId: 1, shareId: 1, options: 1, projectId: 1 } })
  if (!slate || await apart(user._id, slate.userId)) return null
  const isAdmin = await slateAdmin(user, slate)
  const grants = slate.userId === user._id ? [] : standingGrants(slate, await SlateAccess.find({ slateId: slate._id, type: slateVisibility(slate) }, {
    fields: GRANT_FIELDS,
  }).fetchAsync(), user)
  // The slate rule decides, with the person's role in the slate's project. The slate's id alone is
  // still not its link: an unlisted slate's general link role is not handed to whoever knows its id,
  // only to the owner, a team admin, a person the sharing names, the slate's project's people, or
  // anyone for a public slate.
  const projectRole = await slateProjectRoleOf(slate, user, { inPage: true })
  const named = grants.some((g) => g.userId === user._id)
  if (slate.userId !== user._id && !isAdmin && !named && !projectRole && !slate.options?.isPublic) return null
  if (!resolveSlateRole(slate, user, isAdmin, grants, undefined, projectRole)) return null
  return `/canvas/${slate.shareId}${opts.nodeId ? `/${opts.nodeId}` : ''}`
}

// Server-only: the name shown for an account.
export async function getUserName(userId) {
  const user = typeof userId === 'string' && await Meteor.users.findOneAsync({ _id: userId }, { fields: { isAnonymous: 1, profile: 1, emails: 1 } })
  if (!user) return ''
  let userName = user.isAnonymous
    ? 'Guest'
    : shownName(user)
  if (userName === '') userName = user.emails?.[0]?.address?.split('@')[0] || ''
  return userName
}

/**
 * The name a slate's sharer shows to the people who open it (shared-link sign-up, 2026-12-13): the profile's first and
 * last name only, never the email's local part (getUserName's fallback put "shared by <email local part>" in front of
 * anyone with the link), and nothing for a guest. '' when there is none.
 */
export async function getSharerName(userId) {
  const user = typeof userId === 'string' && await Meteor.users.findOneAsync({ _id: userId }, { fields: { isAnonymous: 1, profile: 1 } })
  if (!user || user.isAnonymous) return ''
  return shownName(user).slice(0, 80)
}

// Names an account. A guest becomes a registered account here, and only by choosing its own
// password in the same call (sent over the app's TLS connection like any sign-up form).
method[CONSTANTS.methods.users.identify] = async function identify(opts) {
  check(opts, Match.ObjectIncluding({
    firstName: Match.Maybe(String), lastName: Match.Maybe(String), email: Match.Maybe(String),
    password: Match.Maybe(String),
  }))
  const user = await Meteor.userAsync()
  if (user) {
    // A guest from before a self-hosted server had setup links saves itself only after setup.
    if (user.isAnonymous && await setupRequired()) throw new Meteor.Error('not-set-up', NOT_SET_UP_MESSAGE)
    if (user.isAnonymous && !(opts.password?.length >= 6)) {
      throw new Meteor.Error('password-required', 'Choose a password to save your account.')
    }
    if (user.isAnonymous && isSharedGuestPassword(opts.password)) {
      throw new Meteor.Error('password-required', 'Choose another password to save your account.')
    }
    if (user.isAnonymous && opts.email && opts.email !== user.emails?.[0]?.address && !isAddress(opts.email)) throw new Meteor.Error('email-invalid', CONFIRM_REFUSALS['email-invalid'])
    const updateUser = {
      isAnonymous: false,
      profile: {
        firstName: namePart(user.profile?.firstName),
        lastName: namePart(user.profile?.lastName),
        transcribeOnStart: true,
        audioMutedOnStart: false,
        // The first run's answer (methods/first-slate.js) comes with the guest into the account.
        ...(user.profile?.start && { start: user.profile.start }),
        // and what they made last ("What should we make?")
        ...(user.profile?.made && { made: user.profile.made }),
        // So does how many start page tiles they keep (server/start): the tiles are the account's own (its id does not
        // change), and /new keeps showing them under "Yours".
        ...(Number.isInteger(user.profile?.startTiles) && user.profile.startTiles > 0 && { startTiles: user.profile.startTiles }),
      },
    }
    if (opts.firstName) {
      updateUser.profile.firstName = namePart(opts.firstName)
    }
    if (opts.lastName) {
      updateUser.profile.lastName = namePart(opts.lastName)
    }
    if (!user.isAnonymous) {
      // a member's own names; a different address is a change of address (server/confirm-address)
      const names = Object.fromEntries(['firstName', 'lastName'].filter((key) => opts[key]).map((key) => [`profile.${key}`, namePart(opts[key])]))
      if (Object.keys(names).length) await Meteor.users.updateAsync({ _id: user._id }, { $set: names })
      const current = user.emails?.[0]?.address
      if (opts.email && opts.email.trim().toLowerCase() !== String(current || '').toLowerCase()) return changeAddress(this, user, opts.email)
      return user.emails?.[0]?.verified === true ? true : sendVerification(user._id)
    }
    if (opts.email) {
      updateUser['emails.0.address'] = opts.email
      if (opts.email !== user.emails?.[0]?.address) updateUser['emails.0.verified'] = false
    }
    if (user.isAnonymous) await Accounts.setPasswordAsync(user._id, opts.password, { logout: false })
    try {
      await Meteor.users.updateAsync(
        { _id: Meteor.userId() },
        { $set: updateUser }
      )
    } catch (error) {
      // pressed before the form's own check of the address answered (users.get): the same answer, and the guest stays one
      if (addressTaken(error)) throw new Meteor.Error(ADDRESS_TAKEN, ADDRESS_TAKEN_REASON)
      throw error
    }
    // A guest just became a member: the funnel's signup step (counted once per account).
    if (user.isAnonymous) growthStep(user._id, 'signup')
    // and what they did in courses as the guest is the member's now (same id)
    if (user.isAnonymous) adoptGuestLearning(user._id)
    return sendVerification(user._id)
  }
  return false
}

// (loaded when asked, so its place in the server's start-up order stays as it was)
const directoryReaches = async (...args) => (await import('../scim/meteor')).directoryReaches(...args)

// The name what someone publishes credits ("How should we credit you?", asked as they submit to the
// library when their account has no name): saved to their profile. A guest has no profile to name.
// The library asks this of someone with no name. A name a class list or a company's directory keeps is never written
// over: it is the one the item credits.
method[CONSTANTS.methods.users.setCreditName] = async function setCreditName(text) {
  check(text, String)
  const user = this.userId && await Meteor.users.findOneAsync(this.userId, { fields: { isAnonymous: 1, 'profile.firstName': 1, 'profile.lastName': 1, ...KEPT_NAME_FIELDS } })
  if (!user) throw new Meteor.Error('sign-in', 'Sign in first.')
  if (user.isAnonymous) throw new Meteor.Error('sign_in_to_publish', 'Sign up to publish to the library. Your slates come with you.')
  const read = readCreditName(text)
  if (read.problem) throw new Meteor.Error('invalid-name', read.problem)
  const own = shownName(user)
  if (own && await nameKeptBy(user, directoryReaches)) return { name: own }
  await Meteor.users.updateAsync({ _id: user._id }, { $set: { 'profile.firstName': read.firstName, 'profile.lastName': read.lastName } })
  return { name: read.name }
}

method[CONSTANTS.methods.users.resetPassword] = async (opts) => {
  check(opts, Match.ObjectIncluding({ email: String }))
  if (opts.email) {
    const user = await Meteor.users.findOneAsync({
      'emails.0.address': opts.email,
    }, { fields: { _id: 1 } })
    if (user) {
      await confirmAddress.cancelLinks(user._id)
      await Accounts.sendResetPasswordEmail(user._id, opts.email)
      return true
    }
    return false
  }
  return false
}

// The paged directory has its own request shape and response. Only the gated
// users.search handler below may call it, with the explicit directory flag.
async function searchDirectory(opts) {
  check(opts, { search: String, directory: Boolean, day: Match.Optional(String),
    kind: Match.Optional(String), page: Match.Optional(Match.Integer) })
  const search = readSearch(opts, await visibleTeams(Organizations))
  if (!search) throw new Meteor.Error('invalid-search', 'Check the search and the date, then try again.')
  const { query } = search
  const { kinds, ...page } = await accountPage(Meteor.users.rawCollection(), search)
  if (!kinds.size) return { ...page, rows: [] }
  const users = await Meteor.users.find({ ...query, _id: { $in: [...kinds.keys()] } }, {
    fields: { ...TURNED_OFF_FIELDS, 'profile.firstName': 1, 'profile.lastName': 1,
      'emails.address': 1, 'emails.verified': 1, username: 1, createdAt: 1, createdByRoster: 1, neverUsed: 1, teamEnrollmentSentAt: 1 },
    sort: { createdAt: -1, _id: 1 }, limit: page.pageSize,
  }).fetchAsync()
  const off = await turnOnAccount.shown(users)
  return { ...page, rows: users.map(user => directoryPerson(user, kinds.get(user._id), off.get(user._id))) }
}

// A tab still running the preceding version sends { search } and expects an
// array. Keep its literal search (including spaces) and limit the read in Mongo.
method[CONSTANTS.methods.users.search] = async (opts) => {
  if (
    await isInstanceAdmin(Meteor.userId())
  ) {
    check(opts.search, String)
    if (opts.directory === true) return searchDirectory(opts)
    const re = { $regex: opts.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' }
    const query = {
      ...await visibleTeams(Organizations),
      $or: [{ 'profile.firstName': re }, { 'profile.lastName': re }, { 'emails.address': re }],
    }
    const first = await Meteor.users.find(query, {
      fields: { profile: 1, emails: 1, createdAt: 1, ...TURNED_OFF_FIELDS }, limit: 100,
    }).fetchAsync()
    const off = await turnOnAccount.shown(first)
    return first.map(({ _id, profile, emails, orgId, createdAt }) => ({
      _id, emails, orgId, createdAt, ...(profile && { profile: shownProfile(profile) }), ...(off.has(_id) && { turnedOff: off.get(_id) }),
    }))
  }
  return null
}

// Admin tools: an address nobody confirmed, on an account whose person confirmed another one, taken off it. Where only the
// company's sign-on works, that is how the address's own person can use it (confirm-address second-address-admin).
method[CONSTANTS.methods.users.removeUnconfirmedAddress] = async function removeUnconfirmedAddress(opts) {
  check(opts, { userId: String, address: String })
  if (!await isInstanceAdmin(this.userId)) throw new Meteor.Error('forbidden', 'Only a server administrator can do that.')
  const user = await Meteor.users.findOneAsync({ _id: opts.userId }, { fields: { emails: 1 } })
  if (!secondAddress(user, opts.address)) throw new Meteor.Error('not-removed', 'Only an unconfirmed address beside a confirmed one can be taken off here.')
  const { address } = user.emails.find((entry) => entry.address.toLowerCase() === opts.address.trim().toLowerCase())
  const done = await Meteor.users.rawCollection().updateOne(
    { _id: user._id, emails: { $elemMatch: { address, verified: { $ne: true } } } },
    { $pull: { emails: { address }, 'services.email.verificationTokens': { address } }, $set: { addressNotice: { address, kind: 'admin', at: new Date() } } },
  )
  if (done.modifiedCount !== 1) throw new Meteor.Error('not-removed', 'That address changed meanwhile. Search again.')
  await LoginLinks.removeAsync({ userId: user._id, email: address })
  await Audit.insertAsync({ type: 'address-removed', userId: user._id, by: this.userId, created: Date.now() })
  return true
}

// Two questions only. Whether an address is taken (the registration and team email checks,
// which anyone may ask), and, for a team member, the member's slate count (which only a team
// admin of the same team may ask). An account document is never returned.
method[CONSTANTS.methods.users.get] = async function getUsers(opts) {
  check(opts, Match.OneOf(
    { email: String, count: true },
    { _id: String, includeSlateCounts: true },
  ))
  // another account's: the caller's own address (a guest who just saved it) is not "taken"
  if (opts.email) return Meteor.users.find({ 'emails.0.address': opts.email, ...(this.userId && { _id: { $ne: this.userId } }) }).countAsync()
  const actor = this.userId && await Meteor.users.findOneAsync(this.userId, { fields: { orgId: 1 } })
  if (!actor?.orgId || !await AuthManager.userHasClaim(actor._id, [CONSTANTS.claims.canRemoveUsers._id, CONSTANTS.claims.canViewUsers._id], undefined, { inTeam: actor.orgId })) return null
  // a member of the caller's team, whichever team is their current one; only their slates in this team
  const member = await Meteor.users.findOneAsync(withMembers(actor.orgId, { _id: opts._id }), { fields: { profile: 1, emails: 1 } })
  if (!member) return null
  return [{ user: { ...member, ...(member.profile && { profile: shownProfile(member.profile) }) }, slateCount: await Slates.find({ userId: member._id, orgId: actor.orgId }).countAsync() }]
}

// An emailed one-time login link is the only thing a browser may ask for, and only for an
// address: the link goes to that mailbox, never back to the caller.
method[CONSTANTS.methods.users.generateSpecialUseLoginToken] = async function (opts = {}) {
  if (typeof opts.email !== 'string' || !opts.email.includes('@')) return null
  return issueLoginToken({ email: opts.email.trim(), asEmail: true })
}

// Server-only: a login link for the signed embed and API hooks.
export async function createApiLoginLink({ userId, promptHash, prompt } = {}) {
  if (typeof userId !== 'string' || !userId) return null
  return issueLoginToken({ userId, promptHash, prompt })
}

async function issueLoginToken(opts) {
  if (!opts.email && !opts.userId) return null
  const user = await Meteor.users.findOneAsync(opts.userId ? { _id: opts.userId } : { 'emails.address': opts.email })
  if (!user) return null
  const llId = opts.asEmail ? Random.secret(32) : Random.id()
  if (opts.asEmail) {
    // The newest link is the one that works. It holds no session: one is made when it is used (server/confirm-address).
    await confirmAddress.cancelLinks(user._id)
    await LoginLinks.insertAsync({ _id: llId, userId: user._id, email: opts.email, createdAt: new Date() })
    const mail = loginLinkEmail({ firstName: firstNameOf(user), url: `${Meteor.settings.public.baseUrl}/login-link/${llId}`, logoUrl: emailLogoUrl() })
    await Email.sendAsync({
      from: Meteor.settings.mailFrom || 'no-reply@slatebox.com',
      to: opts.email,
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
    })
    return true
  }
  // everything else is an embed or API
  const loginToken = Accounts._generateStampedLoginToken()
  await Accounts._insertLoginToken(user._id, loginToken)
  await APILinks.insertAsync({
    _id: llId,
    userId: user._id,
    created: Date.now(),
    token: loginToken.token,
    promptHash: opts.promptHash,
    prompt: opts.prompt,
    imageUrl: null,
  })
  return llId
}

// An emailed sign-in link, or a guest's Pro purchase with an address that already had an account (pro-claim.mjs):
// signs in to an address its account confirmed. For any other the page asks first (confirmAddress.look / .confirm),
// and this answers 'confirm-first'. null: the link is used, too old, or not to the account's address any more.
method[CONSTANTS.methods.users.attemptLoginWithLink] = async (opts) => {
  if (typeof opts?.token !== 'string' || !opts.token) return null
  return (await confirmAddress.signInWithLink(opts.token))?.token ?? null
}

method[CONSTANTS.methods.users.extractUserAndOrgNamesByResetToken] = async (
  token
) => {
  if (typeof token !== 'string' || !token) return null
  const user = await Meteor.users.findOneAsync({
    $or: [
      { 'services.password.reset.token': token },
      { 'services.password.enroll.token': token },
    ],
  }, { fields: { 'profile.firstName': 1, 'profile.lastName': 1, orgId: 1 } })
  const orgName =
    user && user.orgId
      ? (await Organizations.findOneAsync({ _id: user.orgId }))?.name ?? null
      : null
  return user
    ? {
        name: shownName(user),
        orgName,
      }
    : null
}

// Who keeps the caller's name when they do not (common/name-kept-by.mjs): 'school', 'company' or null.
method[CONSTANTS.methods.users.nameKeptBy] = async function ownNameKeptBy() {
  return this.userId ? nameKeptBy(await Meteor.users.findOneAsync(this.userId, { fields: KEPT_NAME_FIELDS }), directoryReaches) : null
}

// A person updates their own names and call settings. A team member with canEditUsers may also
// update another member of the same team, including the address. The team is never changed
// here: organizations.create puts its creator in the new team.
method[CONSTANTS.methods.users.update] = async function updateUser(opts) {
  check(opts, Match.ObjectIncluding({
    userId: String, firstName: Match.Maybe(String), lastName: Match.Maybe(String), email: Match.Maybe(String),
    audioMutedOnStart: Match.Maybe(Boolean), transcribeOnStart: Match.Maybe(Boolean), orgId: Match.Maybe(String),
  }))
  const actor = this.userId && await Meteor.users.findOneAsync(this.userId, { fields: { orgId: 1 } })
  if (!actor) return 'You do not have permission to update this user'
  const self = opts.userId === actor._id
  if (!self && !(actor.orgId && await AuthManager.userHasClaim(actor._id, [CONSTANTS.claims.canEditUsers._id], undefined, { inTeam: actor.orgId }))) {
    return 'You do not have permission to update this user'
  }
  const user = await Meteor.users.findOneAsync(self ? { _id: actor._id } : withMembers(actor.orgId, { _id: opts.userId }))
  if (!user) return 'You do not have permission to update this user'
  // a person in other teams too (server/teams): their name and address are theirs, not one team's
  if (!self && activeMemberships(user).some((m) => m.orgId !== actor.orgId)) return 'This person is in other teams too, so only they can change their details.'
  if (opts.email && !self) {
    // A person a team import brought has no address until the import invites them
    // (server/team-export/invite.mjs, which checks the address against every account here).
    if (!user.emails?.[0]?.address) return 'This person has not been invited yet. Invite them from the team import.'
    if (user.emails[0].address === opts.email) return "The user's email is unchanged."
    if (!isAddress(opts.email)) return CONFIRM_REFUSALS['email-invalid']
    const refusal = adminAddressRefusal(user, { owner: ownsTeam(user, actor.orgId) })
    if (refusal) return refusal
    await Accounts.addEmailAsync(user._id, opts.email, false)
    if (user.emails[0].address.toLowerCase() !== opts.email.toLowerCase()) await Accounts.removeEmail(user._id, user.emails[0].address)
    const sent = await sendVerification(user._id)
    if (sent !== true) return "The user's email is updated. Email delivery is disabled on this instance."
    return `The user's email is updated - a verification email was sent to ${opts.email}.`
  }
  // a name a class list or a company's directory keeps would be written over: it stays, and the person hears where to change it
  const kept = self && (opts.firstName != null || opts.lastName != null) ? await nameKeptBy(user, directoryReaches) : null
  const set = {}
  for (const key of [...(kept ? [] : ['firstName', 'lastName']), 'audioMutedOnStart', 'transcribeOnStart']) {
    if (opts[key] !== undefined && opts[key] !== null) set[`profile.${key}`] = typeof opts[key] === 'string' ? namePart(opts[key]) : opts[key]
  }
  if (Object.keys(set).length > 0) await Meteor.users.updateAsync({ _id: user._id }, { $set: set })
  return kept ? KEPT_NAME_WORDS[kept] : `The user was successfully updated`
}

// The mail for an invitation to a team, to the address the inviter typed. Its link opens the invitation (pages/TeamInvitation.jsx):
// Join or Decline there, after signing in if need be.
async function sendTeamInvitation({ to, teamId, inviter, invitationId }) {
  if (!to) return
  const team = await Organizations.findOneAsync(teamId, { fields: { name: 1 } })
  const who = nameInMail(shownName(inviter)) || 'A teammate'
  const origin = (Meteor.settings.public?.baseUrl || Meteor.absoluteUrl()).replace(/\/$/, '')
  const name = nameInMail(team?.name) || 'a team'
  const key = await teamsCore.mailKey(teamId, invitationId, to)
  await Email.sendAsync({
    from: Meteor.settings.mailFrom || 'no-reply@slatebox.com',
    to,
    subject: `${who} invited you to ${name} on Slatebox`,
    text: `${who} invited you to join ${name} on Slatebox.\n\n${multiTeam() ? 'Your other teams stay as they are. ' : ''}Open the invitation to join or decline it:\n\n${origin}${invitationPath(key)}\n\nIf you have no password, or forgot it, choose "Forgot password?" on the sign-in page to set a new one.\n\nIf you did not expect this, you can decline it there or ignore this email.\n`,
  })
}

async function inviteTeam(opts = {}, resend) {
  const actor = await Meteor.userAsync()
  // the team the page shows, by id: never whichever team is current by the time this runs (teams/named-team.mjs)
  const orgId = actor ? requireNamedTeam(actor.orgId, opts.orgId) : null
  const claimIds = [CONSTANTS.claims.canAddUsers._id, CONSTANTS.claims.admin._id]
  if (!orgId ||
      !await Permissions.findOneAsync({ userId: actor._id, orgId, claimId: { $in: claimIds } }) ||
      await departedHolds.heldTeam(actor._id, orgId)) {
    throw new Meteor.Error('invite-denied', 'Only a team inviter can send enrollment email for this team.')
  }
  const org = await Organizations.findOneAsync(orgId, { fields: { _id: 1 } })
  if (!org) throw new Meteor.Error('team-unavailable', 'The team is unavailable.')
  // On Slatebox Cloud, Slatebox emails invitations only for an account whose own address is confirmed: an unconfirmed
  // one may be anyone's (teams/team-verify.mjs). Making the team and sharing slates by link need no confirmation.
  const cloud = Meteor.settings.public?.payments?.cloud === true
  if (!teamAllows(actor.emails?.[0]?.verified === true ? 'member' : 'unverified', { cloud }).emailInvites) {
    throw new Meteor.Error('unverified', UNVERIFIED_REFUSALS.invite)
  }
  // Serialize email-token rotation across app replicas.
  // A stopped process releases its claim automatically after the lease expires.
  const lock = Random.id()
  const lease = () => ({ id: lock, until: Date.now() + 5 * 60 * 1000 })
  const acquired = await Organizations.updateAsync({ _id: orgId, $or: [
    { invitationLease: { $exists: false } }, { 'invitationLease.until': { $lte: Date.now() } },
  ] }, { $set: { invitationLease: lease() } })
  if (!acquired) throw new Meteor.Error('invite-busy', 'Team invitations are being processed. Try again shortly.')
  const refresh = async () => {
    if (!await Organizations.updateAsync({ _id: orgId, 'invitationLease.id': lock }, { $set: { invitationLease: lease() } })) {
      throw new Meteor.Error('invite-busy', 'The invitation request expired. Try again.')
    }
  }
  const fields = { orgId: 1, teams: 1, emails: 1, isAnonymous: 1, 'services.password.bcrypt': 1, 'services.password.argon2': 1, teamEnrollmentSentAt: 1, isDisabled: 1, disabledBy: 1, classroom: 1, rosterHolder: 1, handedOverTo: 1 }
  try {
    const delivered = await deliverTeamInvitations({
      org, invites: opts.invites, memberIds: resend ? opts.users?.map(u => u?._id) || [] : undefined,
      io: {
        error: (code, message) => new Meteor.Error(code, message),
        mailAvailable: enrollmentMailAvailable,
        byTeamId: (teamId, id) => Meteor.users.findOneAsync({ _id: id, orgId: teamId }, { fields }),
        byEmail: email => Accounts.findUserByEmail(email, { fields }),
        create: async (teamId, { email, firstName, lastName }) => {
          await refresh()
          const id = await createTrustedUser({ email, profile: { firstName, lastName } }, { orgId: teamId, madeBy: 'invitation' })
          if (!(await madeInTeam(id, teamId))) throw new Meteor.Error('team-unavailable', 'The team is unavailable.')
          return id
        },
        send: async (id, email) => {
          await refresh()
          await Accounts.sendEnrollmentEmail(id, email)
        },
        markSent: (teamId, id) => Meteor.users.updateAsync({ _id: id, orgId: teamId }, { $set: { teamEnrollmentSentAt: new Date() } }),
        // an account that exists already, outside this team: an invitation it accepts in the app (server/teams). Where
        // people are in one team only, that is an account in no team (deliverTeamInvitations inNoTeam)
        multi: multiTeam(),
        selfHosted: !isCloudEdition(Meteor.settings),
        inviteExisting: async (teamId, user, typed) => {
          await refresh()
          const { state, invitationId } = await teamsCore.invite({ orgId: teamId, user, invitedBy: actor._id, typed })
          // invited by this address already: extended, and nothing sent, as for a new address (Resend invite sends it again)
          if (state === 'member' || state === 'again') return false
          // the invitation waits in the app (account menu, Teams) either way; the mail's link opens it
          // (not to someone kept apart from the inviter: server/blocks; the inviter is answered the same)
          if (enrollmentMailAvailable() && !await apart(actor._id, user._id)) await sendTeamInvitation({ to: typed.email, teamId, inviter: actor, invitationId }).catch((error) => console.warn('[teams] invitation mail', error?.message)) // eslint-disable-line no-console
          return true
        },
      },
    })
    // a team billed for Slatebox Business pays for a member once they accept (business-billing.mjs
    // acceptedMember; their sign-in updates the count): an invitation alone changes nothing, so
    // this only catches a count that had drifted
    if (!resend) membersChanged(orgId, { recordedFirst: true })
    // the first team invitation counts in the growth funnel (Slatebox Cloud only)
    // with where it was sent from (growth.mjs INVITE_SOURCES; anything else is ignored)
    if (!resend) growthStep(actor._id, 'invite', stepSource('invite', opts.source))
    if (delivered?.sent) await audit.record({ action: 'member.invited', orgId, target: { type: 'team', id: orgId }, details: { count: delivered.sent, ...(resend && { reason: 'resent' }) } })
    return delivered
  } finally {
    await Organizations.updateAsync({ _id: orgId, 'invitationLease.id': lock }, { $unset: { invitationLease: 1 } })
  }
}

method[CONSTANTS.methods.users.invite] = opts => inviteTeam(opts, false)
method[CONSTANTS.methods.users.resendEnrollment] = opts => inviteTeam(opts, true)

// A token made in another team of the person has no part in this one's invitations.
const ownTeamOnly = (principal, orgId) => {
  if (orgId && !actsForTeam(principal, orgId)) throw problem(403, 'other_team', 'This access was given in another team. Connect the app again while you are in this one.')
}

// The team page's invited rows (teams/invited-rows.mjs): a new address and an account invited to the team are one kind of
// row, with one Resend invite and one Take back for both, the same answers, errors and pace. Only for the team the caller
// is in now: resending with the rights inviting needs, taking back with the rights removing needs (a new address's
// account, which nobody got into, goes with the team's ordinary removal).
async function invitationActor(principal, claimIds) {
  const actor = await Meteor.userAsync()
  const orgId = actor?.orgId
  ownTeamOnly(principal, orgId)
  if (!orgId || !await Permissions.findOneAsync({ userId: actor._id, orgId, claimId: { $in: claimIds } }) ||
      await departedHolds.heldTeam(actor._id, orgId)) {
    throw problem(403, 'invite_denied', 'Only a team inviter can do that for this team.')
  }
  return { actor, orgId }
}
function invitedRowsFor(invocation, actor) {
  return createInvitedRows({
    stores: { users: Meteor.users.rawCollection(), invitations: teamInvitations() },
    io: {
      multi: multiTeam,
      renewInvitation: (orgId, id, actorId) => teamsCore.renew(orgId, id, actorId),
      // the same activity entry as a new address's resend (inviteTeam): one per row, of the same shape
      mailInvitation: async ({ to, orgId, invitationId }) => {
        // (not to someone kept apart from the inviter, as the first time; the inviter is answered the same)
        const invited = await teamInvitations().findOne({ _id: invitationId, orgId }, { projection: { userId: 1 } })
        if (!invited?.userId || !await apart(actor._id, invited.userId)) await sendTeamInvitation({ to, teamId: orgId, inviter: actor, invitationId })
        await audit.record({ action: 'member.invited', orgId, target: { type: 'team', id: orgId }, details: { count: 1, reason: 'resent' } })
      },
      // the same activity entry as a new address's removal (team-member-slates.js): the typed name and address, no slates
      withdrawInvitation: async (orgId, id) => {
        const row = await teamInvitations().findOne({ _id: id, orgId }, { projection: { email: 1, typedName: 1 } })
        await teamsCore.withdraw(orgId, id)
        const typed = { profile: { firstName: row?.typedName?.firstName || '', lastName: row?.typedName?.lastName || '' }, emails: [{ address: row?.email || '' }] }
        await audit.record({ action: 'member.removed', orgId, target: { type: 'person', id, name: personLabel(typed) }, details: { count: 0 } })
      },
      resendEnrollment: (orgId, userId) => inviteTeam({ orgId, users: [{ _id: userId }] }, true),
      removeEnrollment: (orgId, userId) => Meteor.server.method_handlers['organizations.removeMember'].call(invocation, userId, { teamId: orgId, slateCount: 0, account: 'deleted' }),
      haveSlates: (orgId, ids) => Slates.rawCollection().distinct('userId', { orgId, userId: { $in: ids } }),
      now: () => Date.now(),
      wait: (ms) => new Promise((resolve) => { setTimeout(resolve, ms) }),
    },
  })
}
// an id nobody has, one of another team and one answered meanwhile are the same: no longer open
const rowErrors = (run) => run().catch((error) => { throw error?.code === 'invitation-gone' ? problem(404, 'invitation_gone', error.message) : error })

/** The team's open invitations, for the team page and for agents (actions/team-invitations.mjs): as the principal's person, in the team they are in now. */
export const teamInvitationService = {
  // for whoever may see the team's people (as teamPeople, publications.js)
  list: (principal) => asPerson(principal.userId, async (invocation) => {
    const actor = await Meteor.userAsync()
    ownTeamOnly(principal, actor?.orgId)
    if (!actor?.orgId || !await AuthManager.userHasClaim(actor._id, [CONSTANTS.claims.canViewUsers._id], undefined, { inTeam: actor.orgId })) {
      throw problem(403, 'team_people_denied', 'Only somebody who may see the people of this team can see whom it invited.')
    }
    const rows = await invitedRowsFor(invocation, actor).rows(actor.orgId)
    return { invitations: rows.map(({ _id, ...row }) => ({ invitationId: _id, ...row })) }
  }),
  resend: (principal, invitationId) => asPerson(principal.userId, async (invocation) => {
    const { actor, orgId } = await invitationActor(principal, [CONSTANTS.claims.canAddUsers._id, CONSTANTS.claims.admin._id])
    // what holds for every row alike is said first, before any row is looked at
    const cloud = Meteor.settings.public?.payments?.cloud === true
    if (!teamAllows(actor.emails?.[0]?.verified === true ? 'member' : 'unverified', { cloud }).emailInvites) throw problem(403, 'unverified', UNVERIFIED_REFUSALS.invite)
    if (!enrollmentMailAvailable()) throw problem(409, 'mail_disabled', 'Enrollment email is disabled on this instance. Configure email and try again.')
    await rowErrors(() => invitedRowsFor(invocation, actor).resend(orgId, invitationId, actor._id))
    return { invitationId, sent: true }
  }),
  takeBack: (principal, invitationId) => asPerson(principal.userId, async (invocation) => {
    const { actor, orgId } = await invitationActor(principal, [CONSTANTS.claims.canRemoveUsers._id, CONSTANTS.claims.admin._id])
    await rowErrors(() => invitedRowsFor(invocation, actor).withdraw(orgId, invitationId))
    return { invitationId, takenBack: true }
  }),
}

// → true: a confirmation email went to the new address, and the current one stays in use until it is opened.
async function changeAddress(invocation, user, address) {
  const result = await confirmAddress.requestChange(invocation, user, address)
  return result.state === 'saved' ? { verificationEmailSent: false } : true
}
method[CONSTANTS.methods.users.changeEmail] = async function changeEmail(opts) {
  check(opts, Match.ObjectIncluding({ email: String }))
  const user = await Meteor.userAsync()
  if (!user || user.isAnonymous) return undefined
  return changeAddress(this, user, opts.email)
}

// How many of a teacher's own classes end with their account, for the account's delete dialog (roster/service.mjs teacherGone)
method[CONSTANTS.methods.users.classesEndWithAccount] = async function classesEndWithAccount() {
  const user = await Meteor.userAsync()
  if (!user || user.isAnonymous) return 0
  return rosters.classesEndingWith(user._id)
}

method[CONSTANTS.methods.users.delete] = async function removeOwnAccount() {
  const user = await Meteor.userAsync()
  // never while the account is in any team (server/teams): the team's owner deletes the team first
  if (!user || user.orgId || activeMemberships(user).length) return false
  // The balance is refunded to the card first, then Slatebox Pro ends at once (no refund of the
  // current period), then the account is removed. A failed refund leaves Pro on and removes
  // nothing; a failure to end Pro removes nothing.
  await removeAccountAfterRefund({
    refund: () => refundBalance('user:' + user._id),
    endPro: () => endProForRemoval(user).catch(() => { throw new Meteor.Error('pro-end-failed', PRO_END_FAILED) }),
    remove: async () => true,
  }).catch(error => { throw error instanceof Meteor.Error ? error : new Meteor.Error('refund-failed', error.message) })
  // a student's account: what they touched of others' says so first, with no name (roster/student-marks.mjs)
  if (isStudentAccount(user)) await markTouchedBy(user._id)
  // a student's certificates and badges go with the account, and any account's moved ones, while it is still there
  // (learn/student-certificates.mjs)
  await eraseCertificatesWithAccount(user)
  // the class slates it only holds for someone who left a school's roster are not its own: never deleted with it
  await releaseHeldSlates(user._id)
  const owner = { userId: user._id }
  // their integrations: each sign-in revoked at its vendor (best effort), then every row they own
  // removed (only theirs), while their slates still exist so their agents' suggestions are withdrawn
  await removeIntegrationsOfAccount(user._id)
  await JoinedSlates.removeAsync(user._id)
  // what their connected apps left goes too, in the background: queued while their rows still say which they are
  await connections.accountEnding(user._id)
  await SlateApiTokens.removeAsync(owner)
  await SlateOperationRuns.removeAsync(owner)
  // other people's pictures on these slates are released (removed later when nothing else shows them)
  await releaseUploadsOfSlates(owner)
  // every agent's suggestions on these slates, the person's own token's included (a kept photo's
  // action stays for undo otherwise, and its photo's address holds the file in the store)
  await removeSuggestionsOfSlates(owner)
  // each recorded as deleted for good first: a page still open never makes one again
  await deleteSlatesForGood(owner)
  await SlateSnapshots.removeAsync(owner)
  await SlateSnapshots.removeAsync({ ownerId: user._id })
  // every presentation they made (a deck keeps a copy of the slate and its pictures) with its preview picture, and its chat
  await removePresentations(owner)
  await SlatePresentationConversations.removeAsync(owner)
  // their projects by the project rule (others' slates go back to them), and their shares in others
  await projectsCore.personGone(user._id)
  // what they left in the trash goes for good now, not in 30 days (server/trash)
  await purgeTrashOf(user._id)
  await Messages.removeAsync(owner)
  // the person's own AI connections, keys and choices
  await ProviderKeys.removeAsync({ ownerType: 'user', ownerId: user._id })
  await AIChoices.removeAsync({ _id: 'user:' + user._id })
  // About you: every fact they kept and their personalization switches
  await removePersonalData(user._id)
  // their passkeys (the devices keep theirs until the browser is told the account is gone)
  await removePasskeysOf(user._id)
  // their names on other people's slates
  await namedAccess.accountGone(user._id)
  // what enterprise code keeps of the account (Slatebox Live's calls) and the feedback they sent with its
  // pictures (feedback/meteor.js listens), as removeAccountRows does
  await removalHooks.accountRemoved(user._id)
  // what the growth funnel kept for the account (its source and steps)
  await forgetGrowthOf(user._id)
  // Meteor Accounts normally closes every connection watching a removed login token.
  // Release only this connection's observer so it can receive the deletion result.
  const connection = this.connection
  const token = connection && Accounts._getLoginToken(connection.id)
  if (token) Accounts._setLoginToken(user._id, connection, null)
  try {
    await Meteor.users.removeAsync({ _id: user._id })
  } catch (error) {
    if (token) Accounts._setLoginToken(user._id, connection, token)
    throw error
  }
  if (connection) await this.setUserId(null)
  // A person outside any team: this server's own log (a self-hosted server's administrator reads it).
  await audit.record({ action: 'account.deleted', actor: { kind: 'person', userId: user._id, label: personLabel(user) }, target: { type: 'person', id: user._id, name: personLabel(user) } })
  // their uploaded files (photos from the phone, the editor's uploads): removed in the background,
  // retried by the hourly sweep, never holding up the removal (upload-removal.js)
  await removeUploadsOfAccount(user)
  return true
}

// The activity log's words for a team claim.
const CLAIM_WORDS = { admin: 'an admin', canViewUsers: 'sees the team', canEditUsers: 'changes roles', canAddUsers: 'invites people', canRemoveUsers: 'removes people' }

// A team member with canEditUsers changes the team roles of members of the same team. The
// target is read from the database, never from the request, and uberMensch is never granted.
method[CONSTANTS.methods.users.changeRoles] = async function changeRoles(opts) {
  check(opts, Match.ObjectIncluding({ users: [Match.ObjectIncluding({ userId: String, claimIds: [String], action: Match.OneOf('add', 'delete') })] }))
  const user = this.userId && await Meteor.users.findOneAsync(this.userId, { fields: { orgId: 1 } })
  if (!user) return false
  // the team the page shows, by id (teams/named-team.mjs), and the caller's right in that same team
  if (!requireNamedTeam(user.orgId, opts.orgId)) return false
  if (!await AuthManager.userHasClaim(user._id, [CONSTANTS.claims.canEditUsers._id], undefined, { inTeam: user.orgId })) return false
  const caller = await teamPerson(user._id, user.orgId)
  if (!caller) return false
  for (const u of opts.users) {
    if (u.claimIds.includes(CONSTANTS.claims.uberMensch._id)) throw new Meteor.Error('roles-denied', 'That role cannot be given.')
    // the member as this team sees them, whichever team is their current one (server/teams)
    const member = await teamPerson(u.userId, user.orgId)
    // never the owner, never yourself, the admin claim only by an admin, never uberMensch (server/team-guard.mjs)
    const refusal = roleChangeRefusal(caller, member, u)
    if (refusal) throw new Meteor.Error('roles-denied', refusal)
    const claims = await Claims.find({ _id: { $in: u.claimIds } }).fetchAsync()
    if (claims.length !== u.claimIds.length) {
      throw new Meteor.Error(`You've tried to add or remove role(s) that do not exist: ${JSON.stringify(
        u.claimIds.filter((r) => !claims.some((c) => c._id === r)))}`)
    }
    const team = { orgId: user.orgId, userId: member._id }
    if (u.action === 'add') {
      // the admin claim includes the people claims, so it replaces them; slate claims and the
      // server administrator claim stay
      if (u.claimIds[0] === CONSTANTS.claims.admin._id) await Permissions.removeAsync({ ...team, claimId: { $in: clearedByAdmin() } })
      for (const c of claims) {
        const q = { ...team, claimId: c._id }
        if ((await Permissions.find(q).countAsync()) === 0) await Permissions.insertAsync(q)
      }
    } else {
      await endTeamRoles({ ...team, claimId: { $in: claims.map((c) => c._id) } })
    }
    await Meteor.users.updateAsync({ _id: member._id }, { $set: { roles: u.claimIds } })
    const changed = await Meteor.users.findOneAsync(member._id, { fields: { profile: 1, emails: 1 } })
    await audit.record({ action: 'member.roleChanged', orgId: user.orgId, target: { type: 'person', id: member._id, name: personLabel(changed) }, details: { role: `${u.action === 'add' ? 'now' : 'no longer'} ${claims.map((c) => CLAIM_WORDS[c._id] || c._id).join(', ')}` } })
  }
  return true
}

// Who may ask how often: the methods that send mail or make accounts, per connection.
const limited = [
  [CONSTANTS.methods.users.search, 60, 60000],
  [CONSTANTS.methods.users.resetPassword, 5, 60000],
  [CONSTANTS.methods.users.generateSpecialUseLoginToken, 5, 60000],
  [CONSTANTS.methods.users.identify, 10, 60000],
  [CONSTANTS.methods.users.setCreditName, 10, 60000],
  [CONSTANTS.methods.users.changeEmail, 5, 60000],
  [CONSTANTS.methods.users.createAnonymous, 10, 60000],
  [CONSTANTS.methods.users.get, 30, 60000],
  ['teamInvitations.list', 60, 60000],
  ['teamInvitations.resend', 10, 60000],
  ['teamInvitations.takeBack', 20, 60000],
]
for (const [name, count, interval] of limited) {
  DDPRateLimiter.addRule({ type: 'method', name, connectionId: () => true }, count, interval)
}
// Guests per address too: a script opening fresh connections cannot fill the users collection. 60 a
// minute per address is far above what a classroom or an office behind one address makes at once
// (the address is the visitor's own behind the proxies, HTTP_FORWARDED_COUNT; checked 2026-12-03).
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.users.createAnonymous, clientAddress: () => true }, 60, 60000)

Meteor.methods(method)
