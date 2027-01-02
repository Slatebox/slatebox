// Password and end date on a slate's unlisted invitation link: the owner sets them (the Share
// dialog and invites.protect, for a person or their agent), and a visitor meets the gate
// (slateAccess.linkGate) and enters the password (slateAccess.unlockLink). Free for everyone.
// Meteor-free, with injected stores (raw MongoDB driver collections):
//   slates   the slates collection          grants   slateAccess (the link rows)
//   secrets  slateLinkSecrets (a protected link's password hash, by grant id)
//   unlocks  slateLinkUnlocks (who entered which password: { grantId, userId, stamp })
//   projectRoleOf(board, user, { token }) -> the person's role in the slate's project, or null
//   withTransaction(fn(session))
// The rule (server/link-protection/guard.mjs): a protected link gives nothing by itself; the doors of the slate
// rule open it per person (openGuardedRows), so nothing of the slate reaches someone at the gate.
import { createHash } from 'node:crypto'
import { projectCan } from '../../imports/api/common/project-roles.mjs'
import { generalGrantSelector, sharingVisibility } from '../methods/general-slate-link.mjs'
import {
  checkLinkPassword,
  hashLinkPassword,
  isGuarded,
  linkGate,
  linkRoleOf,
  nextGuard,
  protectionOf,
  readProtectInput,
} from './guard.mjs'

const problem = (status, code, message) => Object.assign(new Error(message), { status, code })
const KEY = /^[A-Za-z0-9_-]{1,80}$/

// Wrong passwords one link takes in an hour, from everyone together: past this every try is
// refused before any hashing, so new accounts and new connections do not start the count again.
export const LINK_TRIES_PER_HOUR = 20
const HOUR = 3600000

export const unlockId = (grantId, userId) =>
  createHash('sha256').update(JSON.stringify(['link-unlock', grantId, userId])).digest('hex')

export function createLinkProtection({ slates, grants, secrets, unlocks, projectRoleOf = null, mayOpen = async () => true, withTransaction, now = Date.now }) {
  // The slate's one active unlisted link, or null; several old links: refused, as the invite API does.
  async function unlistedLinkOf(board, session) {
    const rows = await grants.find({ ...generalGrantSelector(board._id), type: 'unlisted' }, { session }).limit(2).toArray()
    if (rows.length > 1)
      throw problem(409, 'multiple_invites', 'Use Share on the slate to withdraw its older links first.')
    return rows[0] || null
  }

  // Who may protect a slate's link: whoever may change its sharing (slateAccess.configureLink): its
  // owner, or the owner or a manager of the project it is in. An agent's token acts as its person.
  async function mayShare(principal, board) {
    if (!principal?.userId) return false
    if (board.userId === principal.userId) return true
    if (!board.projectId || !projectRoleOf) return false
    const role = await projectRoleOf(board, { _id: principal.userId }, { token: principal.kind === 'agent' })
    return projectCan(role, 'share')
  }

  async function protect(principal, { shareId, password, expiresAt }) {
    if (typeof shareId !== 'string' || !KEY.test(shareId)) throw problem(404, 'not_found', 'Slate not found or unavailable.')
    const change = readProtectInput({ password, expiresAt }, now())
    const board = await slates.findOne({ shareId }, { projection: { _id: 1, userId: 1, orgId: 1, projectId: 1, options: 1 } })
    if (!board) throw problem(404, 'not_found', 'Slate not found or unavailable.')
    if (!await mayShare(principal, board)) {
      if (!await mayOpen(principal, shareId)) throw problem(404, 'not_found', 'Slate not found or unavailable.')
      throw problem(403, 'forbidden', 'Only the slate\'s owner, or the owner or a manager of its project, can protect its link.')
    }
    // Hashing is slow on purpose: do it before the transaction.
    const secret = change.password ? await hashLinkPassword(change.password) : null
    let result
    await withTransaction(async (session) => {
      const lock = await slates.updateOne({ _id: board._id }, { $inc: { sharingRevision: 1 } }, { session })
      if (!lock.matchedCount) throw problem(404, 'not_found', 'Slate not found or unavailable.')
      const current = await slates.findOne({ _id: board._id }, { projection: { options: 1 }, session })
      if (sharingVisibility(current) !== 'unlisted')
        throw problem(409, 'no_invite', 'Only an unlisted invitation link can have a password or an end date. Turn one on first (create_slate_invite).')
      const link = await unlistedLinkOf(board, session)
      if (!link?.accessKey) throw problem(409, 'no_invite', 'This slate has no invitation link. Turn one on first (create_slate_invite).')
      const role = linkRoleOf(link)
      // The password the link has already (a retry of the same request): its stamp stays, so no
      // one who entered it is asked again.
      let effective = change
      if (change.password && link.guard?.password) {
        const stored = await secrets.findOne({ _id: link._id }, { session })
        if (stored && stored.stamp === link.guard.stamp && await checkLinkPassword(stored, change.password)) {
          const { password: _same, ...rest } = change
          effective = rest
        }
      }
      const guard = nextGuard(link.guard || null, { role, change: effective })
      if (guard) {
        await grants.updateOne({ _id: link._id }, { $set: { guard, slateAccessPermissionId: 'NONE' } }, { session })
        if (secret && effective.password) await secrets.replaceOne({ _id: link._id }, { _id: link._id, slateId: board._id, ...secret, stamp: guard.stamp, at: new Date(now()) }, { upsert: true, session })
        else if (!guard.password) await secrets.deleteMany({ _id: link._id }, { session })
      } else {
        await grants.updateOne({ _id: link._id }, { $set: { slateAccessPermissionId: role }, $unset: { guard: '' } }, { session })
        await secrets.deleteMany({ _id: link._id }, { session })
      }
      // A new password, or none: whoever entered the old one enters again.
      if (effective.password !== undefined) await unlocks.deleteMany({ grantId: link._id }, { session })
      result = { shareId, inviteId: link.inviteId || null, ...protectionOf({ ...link, guard }) }
    })
    return result
  }

  // The link an address names: an invitation key, or an unlisted slate's own id or url name (which
  // opens its one general link). Only a protected link matters here.
  async function guardedLinkFor(key) {
    if (typeof key !== 'string' || !KEY.test(key)) return null
    const byKey = await grants.findOne({ accessKey: key, userId: null, type: 'unlisted' })
    if (byKey) {
      const board = await slates.findOne({ _id: byKey.slateId }, { projection: { _id: 1, options: 1 } })
      return board && sharingVisibility(board) === 'unlisted' && isGuarded(byKey) ? byKey : null
    }
    const board = await slates.findOne({ $or: [{ shareId: key }, { 'options.url_name': key }] }, { projection: { _id: 1, options: 1 } })
    if (!board || sharingVisibility(board) !== 'unlisted') return null
    const rows = await grants.find({ ...generalGrantSelector(board._id), type: 'unlisted' }).limit(2).toArray()
    return rows.length === 1 && isGuarded(rows[0]) ? rows[0] : null
  }

  // Takes one of this hour's tries on the link's secret row; false when none are left.
  async function countTry(grantId, hour) {
    const same = await secrets.updateOne({ _id: grantId, triesHour: hour, tries: { $lt: LINK_TRIES_PER_HOUR } }, { $inc: { tries: 1 } })
    if (same?.matchedCount) return true
    // A new hour starts the count again (a row with no count yet, or one from an earlier hour).
    const fresh = await secrets.updateOne({ _id: grantId, $or: [{ triesHour: { $exists: false } }, { triesHour: { $lt: hour } }] }, { $set: { triesHour: hour, tries: 1 } })
    return Boolean(fresh?.matchedCount)
  }

  async function isUnlocked(grant, user) {
    if (!user?._id || !grant?.guard?.password || !grant.guard.stamp) return false
    return Boolean(await unlocks.findOne({ _id: unlockId(grant._id, user._id), stamp: grant.guard.stamp }, { projection: { _id: 1 } }))
  }

  /** What stands between this person and the link: { gate: 'password' | 'expired' | null }. Nothing else of the slate. */
  async function gate(key, user) {
    const link = await guardedLinkFor(key)
    if (!link) return { gate: null }
    return { gate: linkGate(link, { now: now(), unlocked: await isUnlocked(link, user) }) }
  }

  /** A signed-in person (a guest account too) enters the link's password. */
  async function unlock(key, user, password) {
    if (!user?._id) throw problem(401, 'sign_in_required', 'Continue as a guest first.')
    const link = await guardedLinkFor(key)
    if (!link) throw problem(404, 'not_found', 'This link is not available.')
    const why = linkGate(link, { now: now(), unlocked: false })
    if (why === 'expired') throw problem(410, 'link_expired', 'This link has ended. Ask whoever shared it for a new one.')
    if (!link.guard.password) return { unlocked: true }
    // A try is counted before the hash is checked (a hash costs the server time), and given back
    // when the password is right: only wrong ones use up the link's hour.
    const hour = Math.floor(now() / HOUR)
    const counted = await countTry(link._id, hour)
    if (!counted) throw problem(429, 'too_many_tries', 'Too many wrong passwords on this link. Try again in an hour.')
    const secret = await secrets.findOne({ _id: link._id })
    if (!secret || secret.stamp !== link.guard.stamp || !await checkLinkPassword(secret, password))
      throw problem(403, 'wrong_password', 'That password is not right.')
    await secrets.updateOne({ _id: link._id, triesHour: hour }, { $inc: { tries: -1 } })
    await unlocks.replaceOne(
      { _id: unlockId(link._id, user._id) },
      { _id: unlockId(link._id, user._id), grantId: link._id, slateId: link.slateId, userId: user._id, stamp: link.guard.stamp, at: new Date(now()) },
      { upsert: true }
    )
    return { unlocked: true }
  }

  return { protect, gate, unlock, isUnlocked, guardedLinkFor }
}
