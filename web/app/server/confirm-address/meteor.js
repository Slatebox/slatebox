// Confirming an address on this server (./core.mjs): the page's methods, Meteor's own verifyEmail and
// resetPassword under the same rules, a change of address, and the refusal of every sign-in while an
// account's earlier ways in are being ended.
import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { check, Match } from 'meteor/check'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import { Email } from 'meteor/email'
import { MongoInternals } from 'meteor/mongo'
import { Random } from 'meteor/random'
import { APILinks, Audit, LoginLinks, SlateApiTokens } from '../../imports/api/common/models'
import { CONFIRM_METHODS, CONFIRM_REFUSALS, KINDS, PASSWORD_MIN, PASSWORD_TRIES } from '../../imports/api/common/confirm-address.mjs'
import { isCloudEdition } from '../../imports/api/common/edition.mjs'
import { SOCIAL_SERVICES } from '../../imports/api/common/social-signin.mjs'
import { createWindowQuota } from '../actions/rate-limit.mjs'
import { accountReview } from '../account-review/meteor'
import { addressChanging, addressDeclined, addressConfirmed as confirmedMail, firstNameOf, schoolOpens } from '../email/templates.mjs'
import { emailLogoUrl } from '../email/setup'
import { verificationMailAvailable } from '../instance/meteor'
import { learn } from '../learn/meteor'
import { mergePurchase } from '../methods/pro'
import { VIEWER_CLIENT_ID, viewerClient } from '../oauth/viewer.mjs'
import { OAuthCodes, OAuthDeviceGrants, OAuthRefreshFamily } from '../oauth/meteor'
import { Passkeys, passkeys } from '../passkeys/meteor'
import { mergeLinkLive } from '../pro-claim.mjs'
import { projectsCore } from '../projects/meteor'
import { connectCore, sessionOf } from '../social-signin/connect'
import { revokeCredentials } from '../sso/accounts.mjs'
import { teamSsoOnly, withLiveLink } from '../sso'
import { movedResults } from '../team-export/moved-results-meteor'
import { bindConfirmAddress } from './host.mjs'
import { ConfirmError, createAddressChange, createConfirmAddress, hasPassword, lower } from './core.mjs'

/* eslint-disable no-underscore-dangle */
const log = (line) => console.log(`[confirm-address] ${line}`) // eslint-disable-line no-console
const users = Meteor.users.rawCollection()
const raw = (name) => MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection(name)
const base = () => String(Meteor.settings.public?.baseUrl || Meteor.absoluteUrl()).replace(/\/+$/, '')
const tries = createWindowQuota({ collection: raw('apiRateWindows') })

const send = (to, mail) => Email.sendAsync({ from: Meteor.settings.mailFrom || 'no-reply@slatebox.com', to, subject: mail.subject, text: mail.text, html: mail.html })

// who takes a school's or a company's sign-in off an account: there is no button for it
const help = () => (isCloudEdition(Meteor.settings) ? 'write to info@slatebox.com' : 'ask whoever runs your Slatebox server')

/** The account's school opens it again (server/lti): its person hears at their confirmed address. */
async function tellSchoolOpens(userId, school) {
  const user = await users.findOne({ _id: userId })
  const known = (user?.emails || []).find((entry) => entry?.verified === true)
  if (known && verificationMailAvailable()) await send(known.address, schoolOpens({ firstName: firstNameOf(user), school, url: `${base()}/profile?tab=sign-in`, help: help(), logoUrl: emailLogoUrl() }))
}

async function endOtherWaysIn(userId, { address, keepLink }) {
  // API tokens, connected agents and phones, API links, passkeys, Zoom pairings; a purchase link to this mailbox stays
  await revokeCredentials({
    apiTokens: SlateApiTokens, apiLinks: APILinks, passkeys: Passkeys,
    loginLinks: { removeAsync: () => LoginLinks.removeAsync({ userId, mergeFrom: { $exists: false }, ...(keepLink && { _id: { $ne: keepLink } }) }) },
  }, userId)
  for (const collection of [OAuthCodes, OAuthRefreshFamily, OAuthDeviceGrants]) await collection.rawCollection().deleteMany({ userId })
  await raw('signInConnects').deleteMany({ userId })
  // a school's portal opens the account only through the address being confirmed
  const rows = await raw('rosterIdentities').find({ userId, role: { $ne: 'student' } }, { projection: { email: 1 } }).toArray()
  const others = rows.filter((row) => lower(row.email) !== lower(address)).map((row) => row._id)
  if (others.length) await raw('rosterIdentities').updateMany({ _id: { $in: others }, userId }, { $unset: { linkedAt: '' } })
}

/** The school systems (LMS) that open this account, by name (server/lti). */
async function launchedFrom(user) {
  const ids = [...new Set((user.services?.lti?.ids || []).map((id) => String(id).split('|')[0]))]
  if (!ids.length) return []
  const platforms = await raw('ltiPlatforms').find({ _id: { $in: ids } }, { projection: { name: 1 } }).toArray()
  return ids.map((id) => platforms.find((row) => row._id === id)?.name || 'your school')
}

/** The school portals (Clever, ClassLink) whose roster row opens this staff account and does not have this address. */
async function portalsOf(user, address) {
  const rows = (await raw('rosterIdentities').find({ userId: user._id, role: { $ne: 'student' } }, { projection: { email: 1, connectionId: 1 } }).toArray()).filter((row) => lower(row.email) !== lower(address))
  if (!rows.length) return []
  const named = await raw('rosterConnections').find({ _id: { $in: rows.map((row) => row.connectionId) } }, { projection: { name: 1 } }).toArray()
  return rows.map((row) => named.find((one) => one._id === row.connectionId)?.name || 'your school')
}

async function issueSession(userId, extra = {}) {
  const stamped = { ...Accounts._generateStampedLoginToken(), ...extra }
  await Accounts._insertLoginToken(userId, stamped)
  return stamped.token
}

// the phone app's sign-ins (server/mobile)
const phoneClient = () => viewerClient(Meteor.settings)?.clientId || VIEWER_CLIENT_ID

/** What can sign in to the account now, for the email after everything was kept. */
async function waysOf(account) {
  // a link to a deleted team's sign-on is no way in, so it is not named
  const user = await withLiveLink(account)
  const live = { userId: user._id, revokedAt: null }
  const [keys, tokens, phones, schools] = await Promise.all([
    Passkeys.find({ userId: user._id }).countAsync(), SlateApiTokens.find({ ...live, clientId: { $ne: phoneClient() } }).countAsync(),
    SlateApiTokens.find({ ...live, clientId: phoneClient() }).countAsync(), launchedFrom(user).then(async (lms) => [...new Set([...lms, ...await portalsOf(user, null)])]),
  ])
  const sessions = user.services?.resume?.loginTokens?.length || 0
  const names = { google: 'Google', github: 'GitHub', microsoft: 'Microsoft' }
  return [
    hasPassword(user) && 'A password',
    keys && `${keys} ${keys === 1 ? 'passkey' : 'passkeys'}`,
    ...SOCIAL_SERVICES.filter((service) => user.services?.[service]?.id).map((service) => names[service] || service),
    ...schools.map((name) => `${name} (your school)`.replace('your school (your school)', 'your school')),
    user.services?.sso && 'Your company\'s sign-on',
    sessions && `${sessions} ${sessions === 1 ? 'browser' : 'browsers'} already signed in`,
    tokens && `${tokens} API ${tokens === 1 ? 'token or connected agent' : 'tokens or connected agents'}`,
    phones && `${phones} ${phones === 1 ? 'phone' : 'phones'}`,
  ].filter(Boolean)
}

const core = createConfirmAddress({
  users,
  loginLinks: LoginLinks.rawCollection(),
  verificationMs: () => Accounts._getEmailVerificationTokenLifetimeMs?.() ?? 3 * 86_400_000,
  purchaseLive: mergeLinkLive,
  movePurchase: (row) => mergePurchase({ guestId: row.mergeFrom, targetId: row.userId }),
  checkPassword: async (user, password) => !(await Accounts._checkPasswordAsync(user, password))?.error,
  checkPasskey: (ctx, link, response) => passkeys.addressProof(ctx, link, response),
  checkProvider: (ctx, link, user, answer) => connectCore.proved({ link, user, ...answer }),
  passkeyCount: (userId) => Passkeys.find({ userId }).countAsync(),
  async takeTry(link, userId) {
    const byLink = await tries.take(`confirm-link:${link}`, PASSWORD_TRIES.link)
    if (!byLink.allowed) return byLink.retryAfter
    const byAccount = await tries.take(`confirm-account:${userId}`, PASSWORD_TRIES.account)
    return byAccount.allowed ? null : byAccount.retryAfter
  },
  endOtherWaysIn,
  // where nobody could confirm an address by email, directory sync leaves what runs running
  mayHold: verificationMailAvailable,
  findReview: (userId) => accountReview.actsAlone(userId),
  schoolsOf: launchedFrom,
  portalsOf,
  issueSession,
  async confirmed(userId) {
    const user = await Meteor.users.findOneAsync({ _id: userId }, { fields: { emails: 1, isAnonymous: 1 } })
    await projectsCore.claimInvites(user).catch((error) => log(`invitations of ${userId}: ${error?.message}`))
    // the courses assigned to the address too, now and not only at the next sign-in (learn/meteor.js)
    await learn.assignments.claim(user).catch((error) => log(`assignments of ${userId}: ${error?.message}`))
    await movedResults.addressConfirmed(userId).catch((error) => log(`moved quiz results of ${userId}: ${error?.message}`))
  },
  async tellKept(user, address) {
    if (!verificationMailAvailable()) return
    const fresh = await withLiveLink(await users.findOne({ _id: user._id }))
    const ways = await waysOf(fresh)
    const outside = fresh.services?.sso || (await launchedFrom(fresh)).length || (await portalsOf(fresh, null)).length
    await send(address, confirmedMail({ firstName: firstNameOf(fresh), ways, ...(outside && { help: help() }), base: base(), logoUrl: emailLogoUrl() }))
  },
  async tellDeclined(user, { to, address }) {
    if (!verificationMailAvailable()) return
    await send(to, addressDeclined({ firstName: firstNameOf(user), address, url: `${base()}/profile?tab=sign-in`, logoUrl: emailLogoUrl() }))
  },
  audit: ({ user, how }) => Audit.insertAsync({ type: 'address-confirmed', userId: user._id, how, created: Date.now() }).catch((error) => log(`audit: ${error?.message}`)),
  log,
})

const change = createAddressChange({
  users,
  loginLinks: LoginLinks.rawCollection(),
  taken: async (address, userId) => { const other = await Accounts.findUserByEmail(address, { fields: { _id: 1 } }); return Boolean(other && other._id !== userId) },
  mailAvailable: verificationMailAvailable,
  newToken: () => Random.secret(),
  async sendConfirm(user, address, token) {
    const url = Accounts.urls.verifyEmail(token)
    const template = Accounts.emailTemplates.verifyEmail
    await Email.sendAsync({ from: Accounts.emailTemplates.from, to: address, subject: await template.subject(user, url), text: await template.text(user, url), html: await template.html(user, url) })
  },
  sendFirst: (userId) => Accounts.sendVerificationEmail(userId),
  notifyOld: (user, address) => send(user.emails[0].address, addressChanging({ firstName: firstNameOf(user), address, url: `${base()}/profile?tab=sign-in`, logoUrl: emailLogoUrl() })),
  requireRecent: (ctx) => connectCore.requireRecent(ctx),
  log,
})

const asMeteorError = (error) => {
  if (error instanceof Meteor.Error) return error
  if (typeof error?.code === 'string') return new Meteor.Error(error.code, error.message)
  log(`failed: ${error?.stack || error?.message}`)
  return new Meteor.Error('not-done', 'That did not finish. Press it again in a minute.')
}
const run = async (fn) => { try { return await fn() } catch (error) { throw asMeteorError(error) } }

bindConfirmAddress({
  vouched: (userId, address) => core.vouched(userId, address),
  endWaysIn: (userId) => core.endWaysIn(userId),
  signInWithLink: (token) => run(() => core.signInWithLink(token)),
  cancelLinks: (userId) => change.cancelLinks(userId),
  requestChange: (invocation, user, address) => run(async () => change.request(await sessionOf(invocation), user, address)),
  resendChange: (user) => run(() => change.resend(user)),
  signedInRecently: (ctx) => connectCore.requireRecent(ctx).then(() => true, () => false),
  tellSchoolOpens,
})

const link = { kind: Match.Where((value) => KINDS.includes(value)), token: String }
const service = Match.Where((value) => SOCIAL_SERVICES.includes(value))
const password = Match.OneOf(String, { digest: String, algorithm: String })
const passkey = Match.ObjectIncluding({ id: String, rawId: String, type: String, response: Object })
const proof = Match.OneOf({ session: true }, { mine: true }, { clear: true }, { decline: true }, { password }, { passkey }, { provider: { token: String, secret: String } })
const own = async (invocation) => {
  const user = invocation.userId && await users.findOne({ _id: invocation.userId })
  if (!user || user.isAnonymous) throw new Meteor.Error('sign-in', 'Sign in first.')
  return user
}
// The link while its page is asking: what a passkey or a provider is asked for belongs to it alone.
const asking = async (opts) => {
  const found = await core.open(opts.kind, opts.token)
  if (!found || found.confirmed || found.user.addressClearing) throw new ConfirmError('gone')
  return found
}

// Not in the action registry, the API, MCP or the CLI: only a person, in a browser.
Meteor.methods({
  async [CONFIRM_METHODS.look](opts) {
    check(opts, link)
    return run(async () => core.look(await sessionOf(this), opts))
  },
  async [CONFIRM_METHODS.confirm](opts) {
    check(opts, { ...link, proof })
    return run(async () => core.confirm(await sessionOf(this), opts))
  },
  async [CONFIRM_METHODS.passkeyOptions](opts) {
    check(opts, link)
    return run(async () => passkeys.addressOptions(await sessionOf(this), (await asking(opts)).link))
  },
  async [CONFIRM_METHODS.startProvider](opts) {
    check(opts, { ...link, service, style: Match.Maybe(Match.OneOf('popup', 'redirect')) })
    return run(async () => { const found = await asking(opts); return connectCore.startProof({ link: found.link, user: found.user, service: opts.service, style: opts.style }) })
  },
  // The new password right after the account was set up again for its address: that session only, once.
  async [CONFIRM_METHODS.setPassword](opts) {
    check(opts, { password: String })
    return run(async () => {
      const user = await own(this)
      const { tokenHash } = await sessionOf(this)
      const entry = (user.services?.resume?.loginTokens || []).find((row) => row.hashedToken === tokenHash)
      if (!tokenHash || entry?.chooses !== 'password' || hasPassword(user) || await teamSsoOnly(user)) throw new ConfirmError('not-now')
      if (opts.password.length < PASSWORD_MIN || opts.password.length > 256) throw new ConfirmError('weak-password')
      const taken = await users.updateOne({ _id: user._id, 'services.password.bcrypt': { $exists: false }, 'services.password.argon2': { $exists: false }, 'services.resume.loginTokens': { $elemMatch: { hashedToken: tokenHash, chooses: 'password' } } },
        { $unset: { 'services.resume.loginTokens.$[row].chooses': '' } }, { arrayFilters: [{ 'row.hashedToken': tokenHash }] })
      if (taken.modifiedCount !== 1) throw new ConfirmError('not-now')
      await Accounts.setPasswordAsync(user._id, opts.password, { logout: false })
      return true
    })
  },
  async [CONFIRM_METHODS.resendChange]() {
    return run(async () => change.resend(await own(this)))
  },
  async [CONFIRM_METHODS.cancelChange]() {
    return run(async () => change.cancel(await own(this)))
  },
  async [CONFIRM_METHODS.closeNotice]() {
    return run(async () => { await users.updateOne({ _id: (await own(this))._id }, { $unset: { addressNotice: '' } }); return true })
  },
})
for (const [name, count] of [[CONFIRM_METHODS.look, 30], [CONFIRM_METHODS.confirm, 15], [CONFIRM_METHODS.passkeyOptions, 15], [CONFIRM_METHODS.startProvider, 15], [CONFIRM_METHODS.setPassword, 10], [CONFIRM_METHODS.resendChange, 5], [CONFIRM_METHODS.cancelChange, 10], [CONFIRM_METHODS.closeNotice, 10]])
  DDPRateLimiter.addRule({ type: 'method', name, connectionId: () => true }, count, 60_000)

// Meteor's own two methods that confirm an address, called by the page or by anything else.
const handlers = Meteor.server.method_handlers
handlers.verifyEmail = async function verifyEmail(token) {
  check(token, String)
  return run(async () => {
    const opts = { kind: 'verify', token }
    const ctx = await sessionOf(this)
    const page = await core.look(ctx, opts)
    if (page.state === 'gone' || page.state === 'done') throw new ConfirmError(page.state)
    if (page.state !== 'yours') throw new Meteor.Error('confirm-first', CONFIRM_REFUSALS['confirm-first'])
    await core.confirm(ctx, { ...opts, proof: { session: true } })
    return { userId: ctx.userId }
  })
}
const meteorResetPassword = handlers.resetPassword
handlers.resetPassword = async function resetPassword(...args) {
  const [token, newPassword] = args
  // a password Meteor would refuse never starts anything
  const usable = Match.test(newPassword, { digest: Match.Where((value) => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value)), algorithm: 'sha-256' })
    || (typeof newPassword === 'string' && newPassword.length > 0 && newPassword.length <= 256)
  const started = usable ? await run(() => core.beforeReset(token, {
    resetMs: () => Accounts._getPasswordResetTokenLifetimeMs(), enrollMs: () => Accounts._getPasswordEnrollTokenLifetimeMs(),
  })) : null
  try {
    return await meteorResetPassword.apply(this, args)
  } finally {
    await core.afterReset(started).catch((error) => log(`after a reset: ${error?.message}`))
  }
}

// While an account's earlier ways in are being ended nobody signs in to it; the reset that ends them is let through.
// A reset that stopped after its new password was saved is finished by the sign-in itself.
Accounts.validateLoginAttempt(async (attempt) => {
  if (attempt.user?.addressClearing && attempt.methodName !== 'resetPassword'
    && !(attempt.allowed && await core.finishReset(await users.findOne({ _id: attempt.user._id })).catch(() => false))) throw new Meteor.Error('clearing', CONFIRM_REFUSALS.clearing)
  return true
})
