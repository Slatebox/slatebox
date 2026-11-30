// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Signing in to Slatebox inside Zoom. Zoom's panel is an embedded browser, where Google (and many
// single sign-on providers) refuse to sign anyone in. So the person pairs once, from a browser they
// are already signed in to:
//   1. In Slatebox inside Zoom, "Open Slatebox in my browser" (zoomSdk.openUrl) opens /zoom/panel in
//      their own browser. Signed in there, "Get a code" (live.zoom.signInCode) shows a short code,
//      kept hashed, for 10 minutes, used once.
//   2. They type it into Slatebox inside Zoom. The 'zoomPanel' login handler (meteor.js) opens Zoom's
//      app context with the app's client secret (app-context.mjs): who in Zoom is asking. Before the
//      code is used, the panel says which account it signs Zoom in as ("This signs Zoom in as
//      <email>. Continue?"): a code from someone else's account would tie this Zoom to theirs, and
//      everything heard here would land in their slates. Only on Continue is the code used.
//   3. The pairing is kept on the Zoom link (90 days) and logged as live.zoom.paired only once the
//      sign-in was allowed (Accounts.onLogin, after the team's single sign-on rules ran: meteor.js
//      calls paired()). Afterwards Slatebox inside Zoom signs them in by Zoom's app context alone,
//      while the pairing lasts and only where exactly one account was paired by that Zoom user. The
//      panel always says who is signed in, with "Not you? Sign out and forget this Zoom" (forgetZoom).
// Ending a pairing: the person (Profile › Signed in inside Zoom, or live.zoom.pairings and
// live.zoom.unpair from any surface: listing and removing, never making one), a password reset or
// change, single sign-on taking the account's sessions away (revokeCredentials), removing the app
// from Zoom, or signing out inside the panel (forgetZoom).
// Refused: ten wrong codes from one Zoom user within the code's lifetime (until it passes); a server
// that signs in with single sign-on only; an account its team's single sign-on covers (Require
// single sign-on, or linked to it and not break-glass: teamSso); a disabled, anonymous or removed
// account. Nothing here is logged but the outcome. Pure apart from the injected stores.
import { createHash, randomInt } from 'node:crypto'
import { LiveError } from '../open.mjs'
import { ZOOM_WORDS } from '../../../common/live/words.mjs'
import { openAppContext } from './app-context.mjs'

// no 0/O, 1/I/L: read aloud or copied by eye
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export const SIGN_IN_LIMITS = Object.freeze({ codeLength: 8, codeMs: 10 * 60_000, failures: 10 })

const hashOf = (code) => createHash('sha256').update(`zoom-sign-in:${code}`).digest('hex')
/** "abcd-efgh" or "ABCDEFGH" → "ABCDEFGH" | null */
export function normalCode(value) {
  const code = String(value ?? '').toUpperCase().replace(/[\s-]/g, '')
  if (code.length !== SIGN_IN_LIMITS.codeLength) return null
  for (const ch of code) if (!CODE_ALPHABET.includes(ch)) return null
  return code
}
/** "ABCDEFGH" → "ABCD-EFGH" (how it is shown) */
export const showCode = (code) => `${code.slice(0, 4)}-${code.slice(4)}`

/** liveZoomCodes: { _id: sha256 of the code, userId, expiresAt } and { _id: 'fail:<zoom user>', count, expiresAt }. */
export function createZoomCodes(collection, { now = Date.now } = {}) {
  return {
    async put(code, userId) {
      // one code at a time per account: a new one replaces the last
      await collection.deleteMany({ userId })
      await collection.insertOne({ _id: hashOf(code), userId, expiresAt: new Date(now() + SIGN_IN_LIMITS.codeMs) })
    },
    /** The code's account, without using it up (the panel asks "Continue?" first): → userId | null */
    async peek(code) {
      const row = await collection.findOne({ _id: hashOf(code) })
      return row && row.expiresAt > new Date(now()) ? row.userId : null
    },
    /** The code's account, once: → userId | null */
    async take(code) {
      const row = await collection.findOne({ _id: hashOf(code) })
      if (!row || !(row.expiresAt > new Date(now()))) return null
      // two tries with the same code at once: only the one that removed it signs in
      const { deletedCount } = await collection.deleteOne({ _id: row._id })
      return deletedCount === 1 ? row.userId : null
    },
    async failures(zoomUserId) {
      const row = await collection.findOne({ _id: `fail:${zoomUserId}` })
      return row && row.expiresAt > new Date(now()) ? row.count || 0 : 0
    },
    async failed(zoomUserId) {
      const _id = `fail:${zoomUserId}`
      const row = await collection.findOne({ _id })
      if (!row || !(row.expiresAt > new Date(now()))) {
        await collection.updateOne({ _id }, { $set: { count: 1, expiresAt: new Date(now() + SIGN_IN_LIMITS.codeMs) } }, { upsert: true })
        return
      }
      await collection.updateOne({ _id }, { $inc: { count: 1 } })
    },
    ensureIndexes: async () => {
      await collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
      await collection.createIndex({ userId: 1 })
    },
  }
}

/** A pairing as the person sees it: never the Zoom user's own id. */
export const pairIdOf = (zoomUserId) => createHash('sha256').update(`zoom-pair:${zoomUserId}`).digest('hex').slice(0, 24)
const emailOf = (who) => who?.emails?.[0]?.address || null
const iso = (at) => (at instanceof Date ? at.toISOString() : null)

/**
 * deps: {
 *   app()            → the Zoom app { clientId, clientSecret } | null
 *   zoomOn(principal) → { panel } for this person (config.mjs zoomFor)
 *   links            streams.mjs createZoomLinks
 *   codes            createZoomCodes
 *   user(userId)     → { _id, emails, isAnonymous, isDisabled, services: { sso: { revokedAt } } } | null
 *   ssoOnly()        → whether this server signs in with single sign-on only
 *   teamSso(user)    → whether the account's team single sign-on covers it (it signs in only that way)
 *   now(), randomInt(max)
 * }
 */
export function createZoomSignIn({ app, zoomOn, links, codes, user, ssoOnly = () => false, teamSso = async () => false, now = Date.now, random = randomInt }) {
  const refuse = (code, message, status = 403, details = null) => { throw Object.assign(new LiveError(code, message, status), details ? { details } : {}) }
  const usable = async (who) => {
    if (!who || who.isAnonymous || who.isDisabled) refuse('needs-account', ZOOM_WORDS.signInNeedsAccount)
    if (await teamSso(who)) refuse('team-sso', ZOOM_WORDS.signInTeamSso, 409)
  }
  async function contextOf(appContext) {
    const zoom = await Promise.resolve(app()).catch(() => null)
    if (!zoom?.clientSecret) refuse('not-set-up', ZOOM_WORDS.notSetUp, 503)
    const context = openAppContext(appContext, zoom.clientSecret, { now: now() })
    if (!context) refuse('not-in-zoom', ZOOM_WORDS.notThisMeeting)
    return context
  }

  /** live.zoom.signInCode: a person, signed in in their own browser. → { code, expiresAt } */
  async function signInCode(principal) {
    if (principal?.kind !== 'person' || !principal.userId) refuse('needs-account', ZOOM_WORDS.signInNeedsAccount)
    if (ssoOnly()) refuse('sso-only', ZOOM_WORDS.signInSsoOnly, 409)
    const on = await zoomOn(principal)
    if (!on?.panel) refuse('zoom-off', ZOOM_WORDS.zoomOff, 409)
    await usable(await user(principal.userId))
    let code = ''
    for (let i = 0; i < SIGN_IN_LIMITS.codeLength; i += 1) code += CODE_ALPHABET[random(CODE_ALPHABET.length)]
    await codes.put(code, principal.userId)
    return { code: showCode(code), expiresAt: new Date(now() + SIGN_IN_LIMITS.codeMs).toISOString() }
  }

  /**
   * The 'zoomPanel' login handler: { appContext, code?, confirm? }.
   * With a code and no confirm: nothing is used or saved; refused 'confirm-account' with
   * details.email, the account the code would sign Zoom in as (the panel asks "Continue?").
   * With a code and confirm: uses the code; → { userId, pair: { zoomUserId, accountId } }, which the
   * caller saves (paired) only once the sign-in is allowed.
   * Without a code: the one account this Zoom user paired. → { userId, pair: null }
   */
  async function signIn({ appContext, code = null, confirm = false } = {}) {
    if (ssoOnly()) refuse('sso-only', ZOOM_WORDS.signInSsoOnly, 409)
    const context = await contextOf(appContext)
    let userId = null
    let pairedAt = null
    const withCode = code !== null && code !== undefined && code !== ''
    if (withCode) {
      if ((await codes.failures(context.uid)) >= SIGN_IN_LIMITS.failures) refuse('too-many', ZOOM_WORDS.signInTooMany, 429)
      const normal = normalCode(code)
      userId = normal ? await (confirm ? codes.take(normal) : codes.peek(normal)) : null
      if (!userId) {
        await codes.failed(context.uid)
        refuse('bad-code', ZOOM_WORDS.signInBadCode)
      }
    } else {
      const paired = await links.signInPairs(context.uid)
      if (new Set(paired.map((row) => row.userId)).size !== 1) refuse('not-paired', ZOOM_WORDS.signInNotPaired, 401)
      userId = paired[0].userId
      pairedAt = paired[0].signInAt
    }
    const who = await user(userId)
    // single sign-on took the account's sessions away: revokeCredentials forgot every pairing then (a
    // later single sign-on clearing revokedAt brings none back). Belt and braces: a pairing older
    // than the revocation never signs in.
    const revokedAt = who?.services?.sso?.revokedAt
    if (!withCode && revokedAt instanceof Date && !(pairedAt && pairedAt > revokedAt)) refuse('not-paired', ZOOM_WORDS.signInNotPaired, 401)
    await usable(who)
    const on = await zoomOn({ kind: 'person', userId })
    if (!on?.panel) refuse('zoom-off', ZOOM_WORDS.zoomOff, 409)
    if (withCode && !confirm) {
      const email = emailOf(who)
      refuse('confirm-account', ZOOM_WORDS.signInConfirm(email), 409, { email })
    }
    return { userId, pair: withCode ? { zoomUserId: context.uid, accountId: context.aid ?? null } : null }
  }

  /** After the sign-in was allowed: the pairing kept (90 days). */
  async function paired({ userId, pair }) {
    if (!userId || !pair?.zoomUserId) return false
    await links.link(pair.zoomUserId, userId, pair.accountId ?? null, { signIn: true })
    return true
  }

  /** live.zoom.forget: "Not you? Sign out and forget this Zoom", in the panel. → { forgotten: true } */
  async function forgetZoom(principal, { appContext } = {}) {
    if (!principal?.userId) refuse('needs-account', ZOOM_WORDS.signInNeedsAccount)
    const context = await contextOf(appContext)
    await links.forgetZoomSignIn(context.uid)
    return { forgotten: true }
  }

  /** live.zoom.pairings: where this account signs in inside Zoom. → { pairings: [{ id, pairedAt, until }] } */
  async function pairings(principal) {
    if (!principal?.userId) refuse('needs-account', ZOOM_WORDS.signInNeedsAccount)
    const rows = await links.pairsOf(principal.userId)
    return { pairings: rows.map((row) => ({ id: pairIdOf(row.zoomUserId), pairedAt: iso(row.signInAt), until: iso(row.signInUntil) })) }
  }

  /** live.zoom.unpair: one pairing ({ id }) or every one ({ all: true }). → { removed } */
  async function unpair(principal, { id = null, all = false } = {}) {
    if (!principal?.userId) refuse('needs-account', ZOOM_WORDS.signInNeedsAccount)
    const rows = await links.pairsOf(principal.userId)
    if (all) {
      await links.forgetSignIn(principal.userId)
      return { removed: rows.length }
    }
    const row = rows.find((r) => pairIdOf(r.zoomUserId) === id)
    if (!row) refuse('not_found', ZOOM_WORDS.pairingGone, 404)
    await links.forgetPair(principal.userId, row.zoomUserId)
    return { removed: 1 }
  }

  return { signInCode, signIn, paired, forgetZoom, pairings, unpair }
}

/**
 * A code's pairing between the 'zoomPanel' login handler and Accounts.onLogin: held on the DDP
 * connection, kept only when the sign-in was allowed (every validateLoginAttempt ran, the team's
 * single sign-on rules among them), dropped when it was not.
 *   hold(connection, { userId, pair })
 *   allowed(attempt) → { userId, pair } | null   (attempt: Accounts.onLogin's)
 *   refused(attempt)
 */
export function createPendingPairs() {
  const waiting = new WeakMap()
  return {
    hold(connection, entry) {
      if (connection && typeof connection === 'object' && entry?.userId && entry.pair) waiting.set(connection, entry)
    },
    allowed(attempt) {
      if (attempt?.type !== 'zoomPanel' || !attempt.connection) return null
      const entry = waiting.get(attempt.connection) ?? null
      waiting.delete(attempt.connection)
      return entry && entry.userId === attempt.user?._id ? entry : null
    },
    refused(attempt) {
      if (attempt?.connection) waiting.delete(attempt.connection)
    },
  }
}

/**
 * Meteor's changePassword (accounts-password) has no hook: its handler in handlers (Meteor.server
 * .method_handlers) is wrapped, and once it changed the password onChanged(userId) runs. The password
 * is changed either way. → whether it was wrapped
 */
export function wrapChangePassword(handlers, onChanged) {
  const original = handlers?.changePassword
  if (typeof original !== 'function' || original.forgetsZoom) return false
  const wrapped = async function changePasswordThenForgetZoom(...args) {
    const out = await original.apply(this, args)
    if (out?.passwordChanged && this?.userId) {
      try { await onChanged(this.userId) } catch { /* the password changed; the pairing lapses in 90 days */ }
    }
    return out
  }
  wrapped.forgetsZoom = true
  handlers.changePassword = wrapped
  return true
}
