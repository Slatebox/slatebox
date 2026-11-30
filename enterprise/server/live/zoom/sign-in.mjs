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
//      app context with the app's client secret (app-context.mjs): who in Zoom is asking. The code
//      names the account; the pairing is kept on the Zoom link (streams.mjs signIn, 90 days).
//   3. Afterwards Slatebox inside Zoom signs them in by Zoom's app context alone, while the pairing
//      lasts and only where exactly one account was paired by that Zoom user.
// The code goes from the account's own browser to the person in Zoom: a code someone else shows
// you never pairs your Zoom with your account, only theirs. Ten wrong codes from one Zoom user within
// the code's lifetime and that Zoom user is refused until it passes. Never on a server that signs in
// with single sign-on only (that would be a way around it). A disabled, anonymous or removed
// account is never signed in; single sign-on taking the account's sessions away after it paired,
// or a password reset (meteor.js), ends the pairing too. Nothing here is logged but the outcome.
// Pure apart from the injected stores.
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

/**
 * deps: {
 *   app()            → the Zoom app { clientId, clientSecret } | null
 *   zoomOn(principal) → { panel } for this person (config.mjs zoomFor)
 *   links            streams.mjs createZoomLinks
 *   codes            createZoomCodes
 *   user(userId)     → { _id, isAnonymous, isDisabled, services: { sso: { revokedAt } } } | null
 *   ssoOnly()        → whether this server signs in with single sign-on only
 *   now(), randomInt(max)
 * }
 */
export function createZoomSignIn({ app, zoomOn, links, codes, user, ssoOnly = () => false, now = Date.now, random = randomInt }) {
  const refuse = (code, message, status = 403) => { throw new LiveError(code, message, status) }

  /** live.zoom.signInCode: a person, signed in in their own browser. → { code, expiresAt } */
  async function signInCode(principal) {
    if (principal?.kind !== 'person' || !principal.userId) refuse('needs-account', ZOOM_WORDS.signInNeedsAccount)
    if (ssoOnly()) refuse('sso-only', ZOOM_WORDS.signInSsoOnly, 409)
    const on = await zoomOn(principal)
    if (!on?.panel) refuse('zoom-off', ZOOM_WORDS.zoomOff, 409)
    const who = await user(principal.userId)
    if (!who || who.isAnonymous || who.isDisabled) refuse('needs-account', ZOOM_WORDS.signInNeedsAccount)
    let code = ''
    for (let i = 0; i < SIGN_IN_LIMITS.codeLength; i += 1) code += CODE_ALPHABET[random(CODE_ALPHABET.length)]
    await codes.put(code, principal.userId)
    return { code: showCode(code), expiresAt: new Date(now() + SIGN_IN_LIMITS.codeMs).toISOString() }
  }

  /**
   * The 'zoomPanel' login handler: { appContext, code? }. With a code: pairs and signs in that
   * account. Without: the one account this Zoom user paired. → { userId } or throws LiveError
   */
  async function signIn({ appContext, code = null } = {}) {
    if (ssoOnly()) refuse('sso-only', ZOOM_WORDS.signInSsoOnly, 409)
    const zoom = await Promise.resolve(app()).catch(() => null)
    if (!zoom?.clientSecret) refuse('not-set-up', ZOOM_WORDS.notSetUp, 503)
    const context = openAppContext(appContext, zoom.clientSecret, { now: now() })
    if (!context) refuse('not-in-zoom', ZOOM_WORDS.notThisMeeting)
    let userId = null
    if (code !== null && code !== undefined && code !== '') {
      if ((await codes.failures(context.uid)) >= SIGN_IN_LIMITS.failures) refuse('too-many', ZOOM_WORDS.signInTooMany, 429)
      const normal = normalCode(code)
      userId = normal ? await codes.take(normal) : null
      if (!userId) {
        await codes.failed(context.uid)
        refuse('bad-code', ZOOM_WORDS.signInBadCode)
      }
    } else {
      const paired = await links.signInPairs(context.uid)
      if (new Set(paired.map((row) => row.userId)).size !== 1) refuse('not-paired', ZOOM_WORDS.signInNotPaired, 401)
      userId = paired[0].userId
      // single sign-on took the account's sessions away after it paired: so is this one
      const revokedAt = (await user(userId))?.services?.sso?.revokedAt
      if (revokedAt instanceof Date && !(paired[0].signInAt && paired[0].signInAt > revokedAt)) refuse('not-paired', ZOOM_WORDS.signInNotPaired, 401)
    }
    const who = await user(userId)
    if (!who || who.isAnonymous || who.isDisabled) refuse('needs-account', ZOOM_WORDS.signInNeedsAccount)
    const on = await zoomOn({ kind: 'person', userId })
    if (!on?.panel) refuse('zoom-off', ZOOM_WORDS.zoomOff, 409)
    if (code) await links.link(context.uid, userId, context.aid ?? null, { signIn: true })
    return { userId, paired: Boolean(code) }
  }

  return { signInCode, signIn }
}
