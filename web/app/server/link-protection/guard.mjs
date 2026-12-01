// A password and an end date on a slate's unlisted invitation link (free for everyone). Pure: the
// link protection service (core.mjs) and every door of the slate rule read it.
//
// A protected link is stored fail-closed: its grant row keeps slateAccessPermissionId 'NONE' and
// the role it gives under guard.role, so any door that does not know about protection lets nobody
// in through the link. A door that does (openGuardedRows) gives the role back only while the link
// has not ended and, for a password, once this person has entered it (an unlock row that names the
// password's stamp: a new password, or none, makes every earlier unlock stale).
//
//   grant.guard = { role: 'READ'|'COMMENT'|'EDIT', password: boolean, expiresAt: Date|null, stamp: string|null }
//
// The password itself is never on the grant (which its owner's browser is sent): its scrypt hash
// is kept in slateLinkSecrets, keyed by the grant's id.
import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const scrypt = promisify(scryptCallback)

export const LINK_ROLES = Object.freeze(['READ', 'COMMENT', 'EDIT'])
export const PASSWORD_MIN = 6
export const PASSWORD_MAX = 128
// The furthest end date a link may be given: two years.
export const EXPIRY_MAX_MS = 2 * 366 * 86400000
const KEY_LENGTH = 32
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }

const problem = (status, code, message) => Object.assign(new Error(message), { status, code })

export const isGuarded = (grant) => Boolean(grant && !grant.userId && grant.guard && typeof grant.guard === 'object')

const endOf = (guard) => (guard?.expiresAt instanceof Date ? guard.expiresAt.getTime() : guard?.expiresAt ? new Date(guard.expiresAt).getTime() : null)

/**
 * Why a protected link does not let this person in now: 'expired', 'password', or null when it does
 * (or when the link is not protected). unlocked: this person entered the current password.
 */
export function linkGate(grant, { now = Date.now(), unlocked = false } = {}) {
  if (!isGuarded(grant)) return null
  const end = endOf(grant.guard)
  if (end !== null && !(end > now)) return 'expired'
  if (grant.guard.password && !unlocked) return 'password'
  return null
}

/** The role a protected link gives this person now, or null. An unprotected row answers its own role. */
export function guardedRole(grant, options = {}) {
  if (!isGuarded(grant)) return grant?.slateAccessPermissionId ?? null
  if (linkGate(grant, options)) return null
  return LINK_ROLES.includes(grant.guard.role) ? grant.guard.role : null
}

/**
 * The grant rows of a slate as the slate rule (methods/slate-role.mjs) should see them for this
 * person: a protected link row carries the role it gives now, or 'NONE'. isUnlocked(grant, user)
 * answers whether this person entered the link's current password.
 */
export async function openGuardedRows(rows, { user = null, now = Date.now(), isUnlocked = null } = {}) {
  if (!Array.isArray(rows) || !rows.some(isGuarded)) return rows
  const out = []
  for (const row of rows) {
    if (!isGuarded(row)) {
      out.push(row)
      continue
    }
    const unlocked = Boolean(row.guard.password && user?._id && isUnlocked && await isUnlocked(row, user))
    out.push({ ...row, slateAccessPermissionId: guardedRole(row, { now, unlocked }) || 'NONE' })
  }
  return out
}

/**
 * The fields a protect request sets: password (a string to set, null to remove, undefined to keep)
 * and expiresAt (a Date to set, null to remove, undefined to keep). Throws 400 invalid_request.
 */
export function readProtectInput({ password, expiresAt } = {}, now = Date.now()) {
  const out = {}
  if (password !== undefined) {
    if (password === null || password === '') out.password = null
    else if (typeof password !== 'string' || password.length < PASSWORD_MIN || password.length > PASSWORD_MAX)
      throw problem(400, 'invalid_request', `A link password is ${PASSWORD_MIN} to ${PASSWORD_MAX} characters.`)
    else out.password = password
  }
  if (expiresAt !== undefined) {
    if (expiresAt === null || expiresAt === '') out.expiresAt = null
    else {
      const at = typeof expiresAt === 'string' || expiresAt instanceof Date ? new Date(expiresAt) : null
      if (!at || Number.isNaN(at.getTime())) throw problem(400, 'invalid_request', 'Give the end date as a date and time (ISO 8601).')
      if (at.getTime() <= now) throw problem(400, 'invalid_request', 'The end date must be in the future.')
      if (at.getTime() - now > EXPIRY_MAX_MS) throw problem(400, 'invalid_request', 'A link can end at most two years from now.')
      out.expiresAt = at
    }
  }
  if (out.password === undefined && out.expiresAt === undefined)
    throw problem(400, 'invalid_request', 'Give a password, an end date, or null to remove one.')
  return out
}

/**
 * The guard a link has after a protect request, from the one it had (or null) and the link's role.
 * A new password gets a new stamp. Answers null when nothing protects the link any more.
 */
export function nextGuard(prior, { role, change, stamp = () => randomBytes(12).toString('hex') }) {
  const hadPassword = Boolean(prior?.password)
  const password = change.password === undefined ? hadPassword : Boolean(change.password)
  const expiresAt = change.expiresAt === undefined ? (prior?.expiresAt ? new Date(prior.expiresAt) : null) : change.expiresAt
  if (!password && !expiresAt) return null
  return {
    role,
    password,
    expiresAt,
    stamp: change.password ? stamp() : password ? prior?.stamp || stamp() : null,
  }
}

/** The stored form of a link password: a fresh salt and its scrypt hash, both hex. */
export async function hashLinkPassword(password) {
  const salt = randomBytes(16)
  const hash = await scrypt(String(password).normalize('NFKC'), salt, KEY_LENGTH, SCRYPT)
  return { salt: salt.toString('hex'), hash: Buffer.from(hash).toString('hex'), algorithm: 'scrypt' }
}

/** Whether password is the one secret was made from, compared in constant time. */
export async function checkLinkPassword(secret, password) {
  if (!secret?.salt || !secret?.hash || typeof password !== 'string' || !password.length || password.length > PASSWORD_MAX) return false
  const expected = Buffer.from(secret.hash, 'hex')
  const actual = Buffer.from(await scrypt(password.normalize('NFKC'), Buffer.from(secret.salt, 'hex'), expected.length || KEY_LENGTH, SCRYPT))
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}

/** What a link's protection looks like to its owner and an agent (never the password). */
export const protectionOf = (grant) => ({
  passwordProtected: Boolean(isGuarded(grant) && grant.guard.password),
  expiresAt: isGuarded(grant) && endOf(grant.guard) !== null ? new Date(endOf(grant.guard)).toISOString() : null,
})

/** The role a link gives as its owner chose it, protected or not. */
export const linkRoleOf = (grant) => (isGuarded(grant) ? grant.guard.role : grant?.slateAccessPermissionId) ?? null
