// Confirming an account's address, over injected stores (no Meteor import; wired in ./meteor.js).
//
// An emailed link proves one thing: whoever opened it reads that mailbox. It does not say who made the
// account. So a link that would confirm an address changes nothing when it is opened. Then:
//   - the browser is signed in to that account already: the address is confirmed, everything stays;
//   - the person proves the account is theirs (its password, a passkey or a provider that is on it):
//     the address is confirmed, everything stays, and an email lists what can sign in to the account;
//   - they did not make it, or cannot prove it: every way in ends first (clear), then the address is
//     confirmed, this browser is signed in and they choose a new password. Slates and projects stay.
//     What can act by itself waits until they have looked (server/account-review).
// A change of address, or a second address beside a confirmed one, always asks "Is this your account?", in every
// browser. Where the change was asked for, a plain yes is enough. In another browser that is signed in, an account with
// a password, a passkey or a provider needs one of them, and an account with none needs the plain yes. A browser that is
// not signed in needs proof. The old address still signs in, so nobody needs a way around it, and a mistyped address
// gives nobody the account. An email lists what can sign in after every one of them.
//
// An account a school opens (its LMS or its portal) has no address at first, and the browser one is typed in may be
// signed in to someone else's account. So its first address asks the same question, and names the school instead.
//
// An account that a school's LMS opens (services.lti) keeps the ids it had when its ways in end (launchesEnded): the
// next launch asks its person to sign in and join again (server/lti), and never makes an empty second account.
//
// Clearing is claimed on the account in the same write that ends its password, sessions and providers
// (addressClearing). While that is set no proof is accepted and nobody signs in; the address is confirmed
// only by the last write, so a clearing that stops halfway is finished by opening the link again.
import { createHash } from 'node:crypto'
import { CHANGE_DAYS, CONFIRM_REFUSALS, KINDS, PASSWORD_TRIES, waitingChange } from '../../imports/api/common/confirm-address.mjs'

export class ConfirmError extends Error {
  constructor(code, message) {
    super(message || CONFIRM_REFUSALS[code] || code)
    this.name = 'ConfirmError'
    this.code = code
  }
}
const fail = (code, message) => { throw new ConfirmError(code, message) }

export const lower = (value) => String(value ?? '').trim().toLowerCase()
export const linkHash = (kind, token) => createHash('sha256').update(`${kind}:${token}`).digest('base64url')
const SOCIAL = ['google', 'github', 'microsoft']
const has = (value) => value !== undefined && value !== null && value !== ''

export const hasPassword = (user) => Boolean(user?.services?.password?.bcrypt || user?.services?.password?.argon2)
export const providersOf = (user) => SOCIAL.filter((service) => has(user?.services?.[service]?.id))
/** Whether the account has something its person can prove it is theirs with, given how many passkeys it has. */
const canProve = (offers) => offers.password || offers.passkey || offers.providers.length > 0
export const addressConfirmed = (user) => user?.emails?.[0]?.verified === true
/** Whether the account has another address that its person confirmed: then this one alone never opens it. */
const otherConfirmed = (user, index) => (user?.emails || []).some((entry, i) => i !== index && entry?.verified === true)

/** Whether this is an unconfirmed address of an account whose person confirmed another one. */
export function secondAddress(user, value) {
  const index = (user?.emails || []).findIndex((entry) => lower(entry?.address) === lower(value))
  return index >= 0 && user.emails[index].verified !== true && otherConfirmed(user, index)
}

/**
 * Whether the running session proves the account is this person's: signed in to it, by a session that did
 * not come from an emailed link to the address being confirmed (emailedTo, kept on the login token).
 */
export function ownSession(ctx, user, address) {
  if (!ctx?.userId || ctx.userId !== user?._id || !ctx.tokenHash) return false
  const entry = (user.services?.resume?.loginTokens || []).find((row) => row?.hashedToken === ctx.tokenHash)
  return Boolean(entry) && lower(entry.emailedTo) !== lower(address)
}

/** Whether this browser is signed in to the account, however its session was made. */
const signedInTo = (ctx, user) => Boolean(ctx?.userId && ctx.userId === user?._id && ctx.tokenHash
  && (user.services?.resume?.loginTokens || []).some((row) => row?.hashedToken === ctx.tokenHash))

/** What is left of `services` when every way in ends: no session, and the emailed token that is being used. */
export function clearedServices({ verification = null, password = null } = {}) {
  return {
    resume: { loginTokens: [] },
    ...(verification && { email: { verificationTokens: [verification] } }),
    ...(password && { password }),
  }
}

/**
 * deps: {
 *   users       the raw users collection (findOne, updateOne)
 *   loginLinks  the raw loginLinks collection (findOne, deleteOne, deleteMany)
 *   verificationMs()                     how long a confirmation email's link works
 *   purchaseLive(row, now) → bool        pro-claim.mjs mergeLinkLive
 *   movePurchase(row)                    moves the Pro of a purchase link (throws when it could not)
 *   checkPassword(user, password) → bool
 *   checkPasskey(ctx, link, response) → userId
 *   checkProvider(ctx, link, user, answer) → bool
 *   passkeyCount(userId) → number
 *   takeTry(link, userId) → null, or seconds to wait
 *   endOtherWaysIn(userId, { address, keepLink })  API tokens, agents, phones, passkeys, links, pairings; throws when it could not
 *   mayHold() → bool                     whether what acts by itself waits for a look (never where the server sends no mail)
 *   findReview(userId) → bool            whether anything on the account can act by itself
 *   schoolsOf(user) → [name]             the school systems (LMS) that open the account
 *   portalsOf(user, address) → [name]    the school portals that open it for another address than this one, or for none
 *   issueSession(userId, extra) → token
 *   confirmed(userId)                    after an address is confirmed (invitations to it, passkeys kept)
 *   tellKept(user, address)              the email of what can sign in, after everything was kept
 *   tellDeclined(user, address)          the email to the confirmed address after another mailbox said the account is not theirs
 *   audit({ user, how })  log(line)  now()
 * }
 */
export function createConfirmAddress(deps) {
  const {
    users, loginLinks, verificationMs, purchaseLive, movePurchase, checkPassword, checkPasskey, checkProvider, passkeyCount,
    takeTry = async () => null, endOtherWaysIn, mayHold = () => true, findReview = async () => false, schoolsOf = async () => [], portalsOf = async () => [], issueSession,
    confirmed = async () => {}, tellKept = async () => {}, tellDeclined = async () => {}, audit = async () => {}, log = () => {}, now = Date.now,
  } = deps

  /** The link, read only: { kind, token, link, user, address, index, pending, confirmed, record | row } or null. */
  async function open(kind, token) {
    if (!KINDS.includes(kind) || typeof token !== 'string' || !token || token.length > 256) return null
    const link = linkHash(kind, token)
    if (kind === 'verify') {
      const user = await users.findOne({ 'services.email.verificationTokens.token': token })
      const record = (user?.services?.email?.verificationTokens || []).find((row) => row?.token === token)
      if (!record || user.isDisabled) return null
      const age = now() - new Date(record.when).getTime()
      if (!(age >= -60_000 && age <= verificationMs())) return null
      return place({ kind, token, link, user, record }, record.address)
    }
    const row = await loginLinks.findOne({ _id: token })
    if (!row?.email || (row.mergeFrom && !purchaseLive(row, now()))) return null
    const user = await users.findOne({ _id: row.userId })
    if (!user || user.isDisabled) return null
    return place({ kind, token, link, user, row }, row.email, { pendingToo: false })
  }

  // Where the link's address is on the account now; a link to an address that is no longer its own opens nothing.
  function place(found, value, { pendingToo = true } = {}) {
    const address = lower(value)
    const emails = found.user.emails || []
    const index = emails.findIndex((entry) => lower(entry?.address) === address)
    if (index >= 0) {
      const confirmedHere = emails[index].verified === true
      return { ...found, address, index, pending: false, confirmed: confirmedHere, extra: !confirmedHere && otherConfirmed(found.user, index) }
    }
    if (pendingToo && lower(waitingChange(found.user, now())?.address) === address) return { ...found, address, index: 0, pending: true, confirmed: false, extra: false }
    return null
  }

  // The account is still as the link found it: the address there and unconfirmed (or still the one asked for).
  const asOpened = (found) => ({
    _id: found.user._id,
    ...(found.pending
      ? { 'pendingEmail.address': found.user.pendingEmail.address, 'emails.0.address': found.user.emails?.[0]?.address ?? null }
      : { [`emails.${found.index}.address`]: found.user.emails[found.index].address, [`emails.${found.index}.verified`]: { $ne: true } }),
    ...(found.kind === 'verify' && { 'services.email.verificationTokens.token': found.token }),
  })

  const confirmedFields = (found) => ({
    [`emails.${found.index}.verified`]: true,
    ...(found.pending && { 'emails.0.address': found.user.pendingEmail.address, addressChangedAt: new Date(now()) }),
  })

  /** Whether "I didn't create it, or I forgot the password" is offered (see the head of this file). */
  const mayClear = (found) => !found.extra && !(found.pending && (addressConfirmed(found.user) || otherConfirmed(found.user, 0)))

  const isChange = (found) => found.pending || found.extra
  /** The schools that open an account whose first address is being confirmed: its question names them. */
  const openedBy = async (found) => (isChange(found) ? [] : [...new Set([...await schoolsOf(found.user), ...await portalsOf(found.user, found.address)])])
  /** This browser is where the change that is waiting was asked for. */
  const askedHere = (ctx, found) => found.pending && signedInTo(ctx, found.user) && found.user.pendingEmail.askedBy === ctx.tokenHash
  const offersOf = async (user) => ({ password: hasPassword(user), passkey: (await passkeyCount(user._id)) > 0, providers: providersOf(user) })
  // the address the account's person knows it by: the one they confirmed
  const currentAddress = (user) => ((user.emails || []).find((entry) => entry?.verified === true) || user.emails?.[0])?.address || null

  /** What the page shows. Changes nothing. */
  async function look(ctx, { kind, token } = {}) {
    const found = await open(kind, token)
    if (!found) return { state: 'gone' }
    const { user, address } = found
    const purchase = Boolean(found.row?.mergeFrom)
    if (found.confirmed) return found.kind === 'verify' ? { state: 'done', address } : { state: purchase ? 'purchase' : 'ready', address }
    if (user.addressClearing) return { state: 'finish', address, purchase }
    const change = isChange(found)
    const own = ownSession(ctx, user, address)
    const opened = await openedBy(found)
    if (!change && own && !opened.length) return { state: 'yours', address, purchase }
    const offers = await offersOf(user)
    if (opened.length && signedInTo(ctx, user)) return { state: 'question', address, purchase, replaces: false, current: null, schools: opened, offers, prove: !own && canProve(offers) }
    if (change && signedInTo(ctx, user)) {
      // signed in here: the page may say which account it is, which this browser shows already
      return { state: 'question', address, purchase, replaces: Boolean(found.pending), current: currentAddress(user), offers, prove: !askedHere(ctx, found) && canProve(offers) }
    }
    return {
      state: 'ask',
      address,
      purchase,
      change,
      clear: mayClear(found),
      // named before anything is pressed: ending the ways in ends the school's too
      schools: mayClear(found) ? await schoolsOf(user) : [],
      // whoever reads a mailbox that was only named by an account learns nothing about that account
      createdAt: mayClear(found) ? user.createdAt || null : null,
      changedAt: (found.pending ? user.pendingEmail.requestedAt : user.addressChangedAt) || null,
      offers,
    }
  }

  // The link did its work: it and every other emailed link of the account stop working. A purchase link
  // moves its Pro first (finishPurchase), and one to the account's own address keeps working.
  const dropLinks = (found) => loginLinks.deleteMany({
    userId: found.user._id,
    $or: [{ mergeFrom: { $exists: false } }, ...(found.pending ? [{ mergeFrom: { $exists: true } }] : [])],
  })

  // The Pro of a purchase link, once: { moved: true | false }. When it could not be moved the link stays.
  async function finishPurchase(found) {
    if (!found.row?.mergeFrom) return {}
    const taken = await loginLinks.deleteOne({ _id: found.row._id })
    if (taken.deletedCount !== 1) return { moved: true }
    try {
      await movePurchase(found.row)
      return { moved: true }
    } catch (error) {
      log(`the purchase of ${found.user._id} was not moved: ${error?.message}`)
      await loginLinks.insertOne(found.row).catch(() => {})
      return { moved: false }
    }
  }

  async function write(filter, modifier) {
    try {
      return (await users.updateOne(filter, modifier)).matchedCount === 1
    } catch (error) {
      if (error?.code === 11000) fail('taken')
      throw error
    }
  }

  async function keep(ctx, found, how) {
    const { user } = found
    const done = await write({ ...asOpened(found), addressClearing: { $exists: false } }, {
      $set: confirmedFields(found),
      $unset: { 'services.email.verificationTokens': '', pendingEmail: '', ...(found.pending && { 'services.password.reset': '' }) },
    })
    if (!done) fail('gone')
    await dropLinks(found)
    await confirmed(user._id, { kept: true })
    await audit({ user, how })
    const purchase = await finishPurchase(found)
    const change = isChange(found)
    // the first address, confirmed where its account was made: nothing to tell
    if (how !== 'session') await tellKept(user, found.address).catch((error) => log(`the summary for ${user._id} was not sent: ${error?.message}`))
    if (how === 'session' || how === 'answer') return { state: 'confirmed', kept: true, change, ...purchase }
    return { state: 'confirmed', kept: true, change, token: await issueSession(user._id), ...purchase }
  }

  /**
   * Ends every way in to the account, claimed on it. password: a reset's own record, kept so its link still works.
   * The address is not confirmed yet.
   */
  async function beginClearing(user, filter, { address, link, verification = null, password = null, keepLink = null }) {
    const at = new Date(now())
    const launches = [...new Set([...(user.launchesEnded || []), ...(user.services?.lti?.ids || [])])]
    const started = await write(filter, {
      $set: {
        services: clearedServices({ verification, password }),
        addressClearing: { address, link, at: user.addressClearing?.at || at },
        ...(mayHold() && { accountHold: user.accountHold || { since: at, kept: [] } }),
        ...(launches.length && { launchesEnded: launches }),
      },
      $unset: { signInMethods: '' },
    })
    if (!started) fail('gone')
    await endOtherWaysIn(user._id, { address, keepLink })
  }

  /** After the address is confirmed: a last pass over the ways in, and whether anything waits for a look. */
  async function settle(userId, address, keepLink = null) {
    await endOtherWaysIn(userId, { address, keepLink, last: true }).catch((error) => log(`the last pass over ${userId} failed: ${error?.message}`))
    let review = mayHold()
    if (review) try { review = await findReview(userId) } catch (error) { log(`what is on ${userId} was not read: ${error?.message}`) }
    if (!review) await users.updateOne({ _id: userId }, { $unset: { accountHold: '' } })
    return review
  }

  async function clear(found) {
    if (!mayClear(found)) fail('prove')
    const { user, address } = found
    await beginClearing(user, asOpened(found), { address, link: found.link, verification: found.record || null, keepLink: found.row?._id || null })
    const done = await write({ ...asOpened(found), addressClearing: { $exists: true } }, {
      // the one address its person confirmed is all that is left: another, confirmed by nobody, would open the account too
      $set: {
        emails: [{ address: found.pending ? user.pendingEmail.address : user.emails[found.index].address, verified: true }],
        ...(found.pending && { addressChangedAt: new Date(now()) }),
        services: clearedServices(),
      },
      $unset: { addressClearing: '', pendingEmail: '', signInMethods: '' },
    })
    if (!done) fail('gone')
    await dropLinks(found)
    const review = await settle(user._id, address)
    await confirmed(user._id, { kept: false })
    await audit({ user, how: 'cleared' })
    log(`account ${user._id}: address confirmed, every earlier way in ended`)
    const purchase = await finishPurchase(found)
    return { state: 'confirmed', kept: false, review, token: await issueSession(user._id, { emailedTo: address, chooses: 'password' }), ...purchase }
  }

  // The mailbox said the account is not theirs: its person is told on their profile and at their confirmed address.
  async function declined(found, modifier) {
    const { user } = found
    const address = found.pending ? user.pendingEmail.address : user.emails[found.index].address
    if (!(await write(asOpened(found), { ...modifier, $set: { addressNotice: { address, kind: found.pending ? 'change' : 'removed', at: new Date(now()) } } }))) fail('gone')
    const known = (user.emails || []).find((entry) => entry?.verified === true)
    if (known) await tellDeclined(user, { to: known.address, address }).catch((error) => log(`the notice to ${user._id} was not sent: ${error?.message}`))
  }

  /**
   * proof: { session: true } (a first address, in the browser its account was made in)
   *        | { mine: true } (the plain yes to a change of address or a school account's first one, in a browser that is signed in)
   *        | { password } | { passkey } | { provider: { token, secret } }
   *        | { clear: true } | { decline: true } (a change of address, or a second one: "This isn't my account")
   */
  async function confirm(ctx, { kind, token, proof = {} } = {}) {
    const found = await open(kind, token)
    if (!found) fail('gone')
    if (found.confirmed) fail('done')
    const { user, address } = found
    if (proof.clear === true) return clear(found)
    if (user.addressClearing) fail('clearing')
    if (proof.decline === true) {
      // a browser that is signed in to an account that is not its person's signs out of it
      const out = { state: 'declined', ...(signedInTo(ctx, user) && { signOut: true }) }
      if (found.extra || (!found.pending && signedInTo(ctx, user) && (await openedBy(found)).length)) {
        await declined(found, { $pull: { emails: { address: user.emails[found.index].address } }, $unset: { 'services.email.verificationTokens': '' } })
        await dropLinks(found)
        return out
      }
      if (!found.pending) fail('gone')
      await declined(found, { $unset: { pendingEmail: '', 'services.email.verificationTokens': '' } })
      return out
    }
    if (proof.session === true) {
      if (isChange(found) || !ownSession(ctx, user, address) || (await openedBy(found)).length) fail('prove')
      return keep(ctx, found, 'session')
    }
    if (proof.mine === true) {
      if (!signedInTo(ctx, user) || !(isChange(found) || (await openedBy(found)).length)) fail('prove')
      const here = isChange(found) ? askedHere(ctx, found) : ownSession(ctx, user, address)
      if (!here && canProve(await offersOf(user))) fail('prove')
      return keep(ctx, found, 'answer')
    }
    const wait = await takeTry(found.link, user._id)
    if (wait) fail('too-many')
    let ok = false
    let how = 'password'
    try {
      if (proof.password) ok = hasPassword(user) && await checkPassword(user, proof.password) === true
      else if (proof.passkey) {
        how = 'passkey'
        ok = await checkPasskey(ctx, found.link, proof.passkey) === user._id
      } else if (proof.provider) {
        how = 'provider'
        ok = await checkProvider(ctx, found.link, user, proof.provider) === true
      }
    } catch (error) {
      log(`a proof for ${user._id} was refused: ${error?.code || error?.message}`)
    }
    if (!ok) fail(how === 'password' ? 'wrong-password' : 'not-proven')
    return keep(ctx, found, how)
  }

  /** An emailed sign-in link to an address the account confirmed already: signs in. Anything else is not this. */
  async function signInWithLink(token) {
    const found = await open('link', token)
    if (!found) return null
    if (!found.confirmed) fail('confirm-first')
    if (found.user.addressClearing) await finishReset(found.user, found.row._id)
    if (found.row.mergeFrom) {
      const purchase = await finishPurchase(found)
      if (!purchase.moved) fail('merge-failed')
    } else if ((await loginLinks.deleteOne({ _id: found.row._id })).deletedCount !== 1) return null
    return { userId: found.user._id, token: await issueSession(found.user._id, { emailedTo: found.address }) }
  }

  /**
   * A sign-in provider (Google, GitHub, Microsoft, a company's or a team's single sign-on) vouches for an address
   * the account has: when it was not confirmed, every earlier way in ends, then it is. Refused for a second address
   * beside one its person confirmed: the emailed link to it asks whose account it is. → whether that happened
   */
  async function vouched(userId, value) {
    const user = await users.findOne({ _id: userId })
    const address = lower(value)
    const index = (user?.emails || []).findIndex((entry) => lower(entry?.address) === address)
    if (index < 0 || (user.emails[index].verified === true && !user.addressClearing)) return false
    if (otherConfirmed(user, index)) fail('second-address')
    const filter = { _id: userId, [`emails.${index}.address`]: user.emails[index].address }
    await beginClearing(user, filter, { address, link: 'provider' })
    await write({ ...filter, addressClearing: { $exists: true } }, {
      $set: { emails: [{ address: user.emails[index].address, verified: true }], services: clearedServices() }, $unset: { addressClearing: '', pendingEmail: '', signInMethods: '' },
    })
    await loginLinks.deleteMany({ userId, mergeFrom: { $exists: false } })
    await settle(userId, address)
    await confirmed(userId, { kept: false })
    await audit({ user, how: 'vouched' })
    return true
  }

  /** Every way in to an account whose address nobody confirmed ends; the address stays as it is (directory sync). */
  async function endWaysIn(userId) {
    const user = await users.findOne({ _id: userId })
    if (!user) return
    const address = lower(user.emails?.[0]?.address)
    await beginClearing(user, { _id: userId }, { address, link: 'directory' })
    await users.updateOne({ _id: userId }, { $set: { 'services.resume.loginTokens': [] }, $unset: { addressClearing: '', pendingEmail: '' } })
    await settle(userId, address)
  }

  // ---- a password reset or an invitation's first password (Meteor's resetPassword) ----

  /** Before Meteor's own handler: for an address that was not confirmed, every way in ends first. → what after() needs */
  async function beforeReset(token, { resetMs, enrollMs }) {
    if (typeof token !== 'string' || !token) return null
    const user = await users.findOne({ $or: [{ 'services.password.reset.token': token }, { 'services.password.enroll.token': token }] })
    if (!user) return null
    const field = user.services.password.reset?.token === token ? 'reset' : 'enroll'
    const record = user.services.password[field]
    const age = now() - new Date(record.when).getTime()
    if (!(age <= (field === 'reset' ? resetMs() : enrollMs()))) return null
    const index = (user.emails || []).findIndex((entry) => entry?.address === record.email)
    if (index < 0) return null
    const address = lower(record.email)
    if (user.emails[index].verified === true) return { userId: user._id, address, index, clearing: Boolean(user.addressClearing) }
    if (otherConfirmed(user, index)) fail('second-address')
    await beginClearing(user, { _id: user._id, [`emails.${index}.address`]: record.email, [`emails.${index}.verified`]: { $ne: true }, [`services.password.${field}.token`]: token },
      { address, link: linkHash('reset', token), password: { [field]: record } })
    return { userId: user._id, address, index, clearing: true }
  }

  /** After it, whether it signed in or was refused: once the address reads confirmed, the clearing is done. */
  async function afterReset(started) {
    if (!started) return
    const user = await users.findOne({ _id: started.userId })
    if (!user || user.emails?.[started.index]?.verified !== true) return
    // a new password from the account's own mailbox: a change that was waiting, and every other link, stop here
    await users.updateOne({ _id: user._id }, { $unset: { pendingEmail: '', 'services.email.verificationTokens': '' } })
    await loginLinks.deleteMany({ userId: user._id, mergeFrom: { $exists: false } })
    if (started.clearing) await finishReset(user)
  }

  /**
   * The last steps of a reset that ended the ways in. The address reads confirmed only once its new password is there and
   * everything before it has ended, so a reset that stopped after that is finished here: by the next sign-in, a sign-in
   * link or another reset. → whether there is nothing left to finish
   */
  async function finishReset(user, keepLink = null) {
    const entry = (user?.emails || []).find((row) => row?.verified === true && lower(row.address) === lower(user.addressClearing?.address))
    if (!entry) return !user?.addressClearing
    await settle(user._id, lower(entry.address), keepLink)
    await users.updateOne({ _id: user._id }, { $set: { emails: [entry] }, $unset: { pendingEmail: '', addressClearing: '' } })
    await confirmed(user._id, { kept: false })
    await audit({ user, how: 'reset' })
    return true
  }

  return { look, confirm, signInWithLink, open, beforeReset, afterReset, finishReset, vouched, endWaysIn }
}

const ADDRESS = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * Changing an account's own address: the current one stays in use until the new one is confirmed.
 * deps: { users, loginLinks, taken(address, userId) → bool, mailAvailable() → bool, newToken() → string,
 *         sendConfirm(user, address, token), sendFirst(userId), notifyOld(user, address), requireRecent(ctx, user), now() }
 */
export function createAddressChange(deps) {
  const { users, loginLinks, taken, mailAvailable, newToken, sendConfirm, sendFirst, notifyOld = async () => {}, requireRecent, log = () => {}, now = Date.now } = deps

  /**
   * Every emailed link of the account stops working: a change of address (all), or a new link asked for (kinds of its own).
   * Anyone can type an address and ask for a link, so that leaves the link of a waiting change alone.
   */
  async function cancelLinks(userId, { purchases = false } = {}) {
    const waiting = purchases ? null : waitingChange(await users.findOne({ _id: userId }, { projection: { pendingEmail: 1 } }), now())
    await users.updateOne({ _id: userId }, waiting
      ? { $pull: { 'services.email.verificationTokens': { address: { $ne: waiting.address } } } }
      : { $unset: { 'services.email.verificationTokens': '', ...(purchases && { 'services.password.reset': '' }) } })
    await loginLinks.deleteMany({ userId, ...(!purchases && { mergeFrom: { $exists: false } }) })
  }

  const endsAt = () => new Date(now() + CHANGE_DAYS * 86_400_000)

  async function sendPending(user, address) {
    const token = newToken()
    await users.updateOne({ _id: user._id, 'pendingEmail.address': address }, { $set: { 'services.email.verificationTokens': [{ token, address, when: new Date(now()) }] } })
    await sendConfirm(user, address, token)
  }

  /** → { state: 'sent' | 'saved' | 'unchanged', address } */
  async function request(ctx, user, value) {
    const address = typeof value === 'string' ? value.trim() : ''
    if (!ADDRESS.test(address) || address.length > 254) fail('email-invalid')
    if (user.addressClearing) fail('clearing')
    const current = user.emails?.[0]?.address
    if (lower(current) === lower(address)) {
      if (user.pendingEmail) await cancel(user)
      return { state: 'unchanged', address: current }
    }
    await requireRecent(ctx, user)
    if (await taken(address, user._id)) fail('taken')
    // the first address of an account that has none (an LMS made it), or a server that sends no mail: it is the
    // account's at once, unconfirmed
    if (!current || !mailAvailable()) {
      await cancelLinks(user._id, { purchases: true })
      try {
        await users.updateOne({ _id: user._id }, {
          $set: { emails: [{ address, verified: false }], ...(current && { addressChangedAt: new Date(now()) }) }, $unset: { pendingEmail: '' },
        })
      } catch (error) {
        if (error?.code === 11000) fail('taken')
        throw error
      }
      if (!mailAvailable()) return { state: 'saved', address }
      await sendFirst(user._id)
      return { state: 'sent', address }
    }
    await cancelLinks(user._id, { purchases: true })
    await users.updateOne({ _id: user._id }, { $set: { pendingEmail: { address, requestedAt: new Date(now()), endsAt: endsAt(), ...(ctx?.tokenHash && { askedBy: ctx.tokenHash }) } }, $unset: { addressNotice: '' } })
    await sendPending(user, address)
    if (addressConfirmed(user)) await notifyOld(user, address).catch((error) => log(`the notice to ${user._id} was not sent: ${error?.message}`))
    return { state: 'sent', address, current }
  }

  async function cancel(user) {
    if (!user.pendingEmail) return { state: 'unchanged' }
    await users.updateOne({ _id: user._id }, { $unset: { pendingEmail: '', 'services.email.verificationTokens': '' } })
    return { state: 'cancelled', address: user.emails?.[0]?.address || null }
  }

  /** The confirmation email of a waiting change again; its earlier links stop working. */
  async function resend(user) {
    if (!user.pendingEmail) return null
    if (!waitingChange(user, now())) {
      await cancel(user)
      fail('change-ended')
    }
    await users.updateOne({ _id: user._id, 'pendingEmail.address': user.pendingEmail.address }, { $set: { 'pendingEmail.endsAt': endsAt() } })
    await sendPending(user, user.pendingEmail.address)
    return { sent: true, address: user.pendingEmail.address }
  }

  return { request, cancel, resend, cancelLinks }
}

/**
 * Whether a team's admin may change a member's address: never the owner's, and never one the member confirmed.
 * → the words of the refusal, or null
 */
export function adminAddressRefusal(user, { owner = false } = {}) {
  if (owner) return CONFIRM_REFUSALS['admin-owner']
  if ((user?.emails || []).some((entry) => entry?.verified === true)) return CONFIRM_REFUSALS['admin-confirmed']
  return null
}

export { PASSWORD_TRIES }
