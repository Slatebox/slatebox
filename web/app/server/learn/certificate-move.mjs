// A student moves the certificates of their school account to their own (owner, 2026-12-23: "deleted after 30 days,
// unless moved to the student's own personal account before, where age allows"). Only where the school allows it (the
// roster's switch, off at first: classroom.moves on the student's account), only 13 and over, and only from the app.
//
// The order (design: scratchpad certificate-move-design.md): the student starts in their OWN account, which makes a
// request (a token of 32 random bytes; only its hash is kept, 15 minutes); signs in to the class account; and confirms
// there, where the page names the account the certificates go to. A token left behind on a shared computer can then
// only receive. One move record per class account fixes the target on the first confirm; a repeat finishes what is left.
//
// A move is a new link in the course's chain, never an edit: a new record for the personal account (issueKey
// moved:<old id>, movedFrom and movedAt in its hash, the same course, score, issue date and expiry), its own credential,
// then the old credential revoked and the old record marked moved away (outside its hash). The old one is erased on day
// 30 with the class account. Nothing the school sees leads to the personal account: no link on the old page, moved
// records are not in a course's list (store.forCourse), and the activity log holds the old id and the new record's
// place in the chain, never its id.
import { createHash, randomBytes } from 'node:crypto'
import { chainOf, recordHash, GENESIS } from '../attestations/core.mjs'
import { LearnError } from './keys.mjs'
import { ageBandOfAccount, isStudentAccount } from '../../imports/api/common/classroom.mjs'
import { namePart } from '../../imports/api/common/person-name.mjs'
import { authorNameOf } from '../common/slate-authors.mjs'

export const MOVE_REQUEST_MS = 15 * 60_000
const TRIES = 6
const TOKEN = /^[A-Za-z0-9_-]{43}$/
/** The old credential's reason, and the old page's words: never where the certificate went. */
export const MOVED_REASON = 'Moved to its holder\'s own account.'
export const MOVED_WORDS = Object.freeze({
  title: 'This certificate moved to its holder\'s own account',
  lead: 'Ask them for its new address.',
})
/** A school's revoke passed on to the moved certificate: a fixed reason, never the school's own text (it may name the student). */
export const SCHOOL_REVOKED_REASON = 'Revoked by the school that issued it.'
/** What the moved certificate says of itself (/verify and its credential): never the school account's name. */
export const movedNote = (at) => `Earned in a school account and moved to this account on ${new Date(at).toISOString().slice(0, 10)}. The name is this account's.`
/** The teacher's and the school's word for a class account's certificate that moved. */
export const MOVED_LABEL = 'Moved to the student\'s own account'

const hashOf = (token) => createHash('sha256').update(String(token)).digest('hex')
const isDuplicate = (error) => error?.code === 11000 || /duplicate key/i.test(error?.message || '')
const USER_FIELDS = { _id: 1, isAnonymous: 1, profile: 1, emails: 1, classroom: 1, 'services.google.id': 1, 'services.microsoft.id': 1, 'services.github.id': 1, 'services.sso.id': 1 }

/** A class account (a school's student) that may move its certificates: 13 and over, and its school allows it. */
export const mayMoveFrom = (user) => isStudentAccount(user) && ['13-17', 'adult'].includes(ageBandOfAccount(user)) && user.classroom.moves === true

const SIGN_INS = [['google', 'Google'], ['microsoft', 'Microsoft'], ['github', 'GitHub'], ['sso', 'your company sign-in']]
const signInOf = (user) => SIGN_INS.find(([service]) => user?.services?.[service]?.id)?.[1] ?? null
const verifiedEmail = (user) => (Array.isArray(user?.emails) ? user.emails : []).some((entry) => entry?.verified === true && typeof entry.address === 'string')

/** An account certificates may move to: one's own (not a student's, not a guest), with a verified address or a sign-in. */
export const mayReceive = (user) => Boolean(user) && !user.isAnonymous && !isStudentAccount(user) && (verifiedEmail(user) || Boolean(signInOf(user)))

/** How the class account's page names the target: "Jordan P., signed in with Google". */
export function targetLabel(user) {
  const first = namePart(user?.profile?.firstName) || namePart(String(user?.profile?.name || '').split(/\s+/)[0]) || 'This account'
  const lastName = namePart(user?.profile?.lastName) || namePart(String(user?.profile?.name || '').split(/\s+/).slice(1).join(' '))
  const name = lastName ? `${first} ${[...lastName][0].toUpperCase()}.` : first
  const signIn = signInOf(user)
  return { name, signIn: signIn ? `signed in with ${signIn}` : 'signed in with an email address' }
}

/**
 * Where requests and moves are kept (collection learnCertificateMoves). A request: { _id: request:<token hash>,
 * targetId, at, expiresAt }. A move: { _id: move:<class account id>, classId, targetId, at }, one per class account.
 * Both link two accounts: never in an answer or an export, and gone with either account.
 */
export function createMoveStore({ collection }) {
  if (!collection) throw new Error('createMoveStore needs a collection')
  // (its indexes: server/indexes/learn.mjs, made once per build)
  return {
    /** One open request per target: a new one replaces the one before. */
    async addRequest({ hash, targetId, at, expiresAt }) {
      await collection.deleteMany({ kind: 'request', targetId })
      await collection.insertOne({ _id: `request:${hash}`, kind: 'request', targetId, at, expiresAt })
    },
    request: (hash) => collection.findOne({ _id: `request:${hash}`, kind: 'request' }),
    moveOf: (classId) => collection.findOne({ _id: `move:${classId}`, kind: 'move' }),
    /** Sets the class account's target once (atomically); → the move as it stands, its target maybe another's. */
    async claim(classId, targetId, at) {
      const _id = `move:${classId}`
      try {
        await collection.insertOne({ _id, kind: 'move', classId, targetId, at })
      } catch (error) {
        if (!isDuplicate(error)) throw error
        // a target whose account was deleted meanwhile left it open
        await collection.updateOne({ _id, targetId: null }, { $set: { targetId, at } })
      }
      return collection.findOne({ _id })
    },
    /** The personal account was deleted: its requests go, and what has not moved yet may go to another account. */
    async forgetTarget(targetId) {
      await collection.deleteMany({ kind: 'request', targetId })
      await collection.updateMany({ kind: 'move', targetId }, { $set: { targetId: null } })
    },
    /** The class account was deleted: its move record goes with it. */
    forgetClass: (classId) => collection.deleteMany({ kind: 'move', classId }),
  }
}

/**
 * deps: store (createCertificateStore), moves (createMoveStore), users (Meteor.users raw), credentials, record
 * (audit.record), schoolOf(classId, targetId?) → { allows, same }: allows when the class account's own school roster
 * has the switch on (read from the roster itself, not only the account: a switch turned off half way through its
 * students counts at once; no roster identity: not allowed), same when the target is in that roster too;
 * attachCredential(row, user), eraseCopy(row) (a moved copy and its credentials erased: certificates.mjs eraseMovedCopy),
 * newId(), now(), log().
 */
export function createCertificateMove({ store, moves, users, credentials = null, record = async () => null, schoolOf, attachCredential = async () => null, eraseCopy = async () => false, newId, now = () => Date.now(), log = () => {} }) {
  if (!store || !moves || !users || typeof schoolOf !== 'function' || typeof newId !== 'function') throw new Error('createCertificateMove needs store, moves, users, schoolOf and newId')

  const userOf = (id) => (id ? users.findOne({ _id: id }, { projection: USER_FIELDS }) : null)
  // the app only: an agent, an API key or an MCP tool never asks for or confirms a move (the token never leaves the browser)
  const inApp = (principal, via) => {
    if (via !== 'app' || !principal?.userId || principal.kind === 'guest' || principal.kind === 'token' || principal.kind === 'agent') {
      throw new LearnError(403, 'app_only', 'Moving certificates works only in the Slatebox app, signed in yourself.')
    }
  }
  /** A class account's certificates that may move, oldest first (a renewal's earlier one moves before it). */
  const movable = async (classId) => (await store.forLearner(classId))
    .filter((row) => row.kind === 'certificate' && !row.movedFrom)
    .sort((a, b) => new Date(a.issuedAt) - new Date(b.issuedAt) || a.seq - b.seq)

  /** In the personal account: My learning › Bring certificates from a class account. → { token, expiresAt } */
  async function request(principal, { via } = {}) {
    inApp(principal, via)
    const target = await userOf(principal.userId)
    if (!mayReceive(target)) {
      throw new LearnError(403, 'not_own_account', isStudentAccount(target)
        ? 'Start from your own account, not your class account.'
        : 'Add and confirm an email address, or sign in with Google or Microsoft, before you bring certificates here.')
    }
    const token = randomBytes(32).toString('base64url')
    const at = new Date(now())
    await moves.addRequest({ hash: hashOf(token), targetId: target._id, at, expiresAt: new Date(at.getTime() + MOVE_REQUEST_MS) })
    return { token, expiresAt: new Date(at.getTime() + MOVE_REQUEST_MS).toISOString() }
  }

  /** Everything checked again on each step in the class account: → { classUser, target }. */
  async function checked(principal, token, via) {
    inApp(principal, via)
    const classUser = await userOf(principal.userId)
    if (!isStudentAccount(classUser)) throw new LearnError(403, 'not_class_account', 'Sign in to your class account to move its certificates.')
    const notAllowed = () => new LearnError(403, 'not_allowed', 'Your school doesn\'t let certificates move from this account.')
    if (!mayMoveFrom(classUser)) throw notAllowed()
    const req = TOKEN.test(String(token || '')) ? await moves.request(hashOf(token)) : null
    if (!req || new Date(req.expiresAt).getTime() <= now()) throw new LearnError(410, 'expired', 'This request has run out. Start again from your own account.')
    const target = await userOf(req.targetId)
    if (!mayReceive(target) || target._id === classUser._id) throw new LearnError(410, 'expired', 'This request has run out. Start again from your own account.')
    const school = await schoolOf(classUser._id, target._id)
    if (!school?.allows) throw notAllowed()
    if (school.same) throw new LearnError(403, 'same_school', 'That account belongs to your school too. Use an account of your own.')
    return { classUser, target }
  }

  /** In the class account, after a click in My learning: how many go, and to whom. Never opens by itself. */
  async function preview(principal, { token, via } = {}) {
    const { classUser, target } = await checked(principal, token, via)
    const move = await moves.moveOf(classUser._id)
    if (move?.targetId && move.targetId !== target._id) throw new LearnError(409, 'moved_elsewhere', 'This account\'s certificates are already moving to another account.')
    const count = (await movable(classUser._id)).filter((row) => !row.revokedAt && !row.movedAway).length
    return { count, to: targetLabel(target) }
  }

  /** The record the personal account holds for one class account's certificate: made once (moved:<old id>). */
  async function copyOf(old, target, renews, at) {
    const issueKey = `moved:${old._id}`
    const made = await store.byIssueKey(issueKey)
    if (made) return { row: made, made: false }
    for (let attempt = 0; attempt < TRIES; attempt += 1) { // eslint-disable-line no-restricted-syntax
      const head = await store.last(old.chainId) // eslint-disable-line no-await-in-loop
      const row = {
        _id: newId(),
        kind: 'certificate',
        recordVersion: old.recordVersion,
        chainId: old.chainId,
        seq: (head?.seq ?? 0) + 1,
        previous: head?.chain ?? GENESIS,
        ...(old.orgId && { orgId: old.orgId }),
        // the name /verify shows is this account's (its own profile; never an email address)
        learner: { userId: target._id, name: authorNameOf(target) },
        course: old.course,
        badge: old.badge,
        score: old.score,
        checks: old.checks,
        steps: old.steps,
        // the same dates: a move never extends anything
        issuedAt: old.issuedAt,
        ...(old.expiresAt && { expiresAt: old.expiresAt }),
        issuer: old.issuer,
        issuedBy: old.issuedBy,
        // the moved copy of the one it renews, never the old id (view shows renews to everyone)
        ...(renews && { renews }),
        movedFrom: old._id,
        movedAt: at,
        issueKey,
      }
      row.entryHash = recordHash(row)
      row.chain = chainOf(row.previous, row.entryHash)
      const kept = await store.insert(row) // eslint-disable-line no-await-in-loop
      if (kept === 'inserted') {
        // the school's log: the old id and the new record's place in the chain, never its id
        await record({ // eslint-disable-line no-await-in-loop
          action: 'learn.certificate_moved',
          target: { type: 'project', id: old.course.projectId, name: old.course.title },
          ...(old.orgId && { orgId: old.orgId }),
          details: { certificateId: old._id, projectId: old.course.projectId, seq: row.seq, chain: row.chain },
        })
        return { row, made: true }
      }
      if (kept === 'issued') {
        const found = await store.byIssueKey(issueKey) // eslint-disable-line no-await-in-loop
        if (found?.movedFrom !== old._id) throw new Error('A certificate under this move\'s key is another one.')
        return { row: found, made: false }
      }
    }
    throw new LearnError(409, 'busy', 'Several certificates were issued for this course at the same moment. Try again.')
  }

  /** The copy revoked with its credential (safe to repeat: a credential linked meanwhile is revoked too). */
  async function revokeCopy(copy) {
    if (copy.credential?.id && credentials) await credentials.revokeCredential(copy.credential.id, { reason: SCHOOL_REVOKED_REASON })
    if (!copy.revokedAt) await store.revoke(copy._id, { revokedAt: new Date(now()), revocationReason: SCHOOL_REVOKED_REASON })
    const marked = await store.byId(copy._id)
    if (marked?.credential?.id && marked.credential.id !== copy.credential?.id && credentials) await credentials.revokeCredential(marked.credential.id, { reason: SCHOOL_REVOKED_REASON })
  }

  /** Revoked by the school at any moment of the move: the copy (and a credential it got meanwhile) is revoked too. */
  async function settle(oldId, copyId) {
    if (!(await store.byId(oldId))?.revokedAt) return false
    const copy = await store.byId(copyId)
    if (copy?.kind === 'certificate') await revokeCopy(copy)
    return true
  }

  /** The old one's credentials (the one linked, and any issued under its ref) revoked: a downloaded badge then checks as revoked. */
  async function revokeOld(old) {
    if (!credentials) return
    const ids = new Set([old.credential?.id, ...((await credentials.findByRef?.(`learn-certificate:${old._id}`)) ?? []).filter((entry) => !entry.revokedAt).map((entry) => entry.id ?? entry._id)].filter(Boolean))
    for (const id of ids) await credentials.revokeCredential(id, { reason: MOVED_REASON }) // eslint-disable-line no-restricted-syntax, no-await-in-loop
  }

  /** Moves one certificate: insert, its credential, the old credential revoked, the old one marked. Safe to repeat. */
  async function moveOne(old, target, renewsOf, at) {
    if (old.revokedAt && !(await store.byIssueKey(`moved:${old._id}`))) return null
    const { row } = await copyOf(old, target, old.renews ? renewsOf.get(old.renews) : null, at)
    // made for another account meanwhile (an earlier target): never touched, never signed in this account's name
    if (row.learner?.userId !== target._id) return null
    // revoked while it moved, at any step: the copy is revoked too, and never becomes valid by moving (the school's
    // revoke passes on by itself once the copy exists, certificates.mjs revoke; settle covers a credential linked after)
    // the personal account deleted meanwhile (its moved certificates go with it): this one has not moved, so the old one
    // is neither revoked nor marked, and may move to another account later
    // A copy made for an account that is gone is erased here at once, with every credential under its ref (the account's
    // own erase may have run just before the insert, or between the credential's signing and its link)
    const stillThere = async () => (await store.byId(row._id))?.kind === 'certificate' && Boolean(await userOf(target._id))
    const gone = async () => {
      const current = await store.byId(row._id)
      await eraseCopy(current?.kind === 'certificate' ? current : row)
      return null
    }
    if (!(await stillThere())) return gone()
    if (!(await settle(old._id, row._id))) await attachCredential(row, await userOf(target._id))
    await settle(old._id, row._id)
    if (!(await stillThere())) return gone()
    await revokeOld((await store.byId(old._id)) || old)
    await settle(old._id, row._id)
    if (!(await stillThere())) return gone()
    await store.markMoved(old._id, at)
    await settle(old._id, row._id)
    return row
  }

  /** In the class account: Move them. → { moved, of } (a repeat finishes what is left and answers the same). */
  async function confirm(principal, { token, via } = {}) {
    const { classUser, target } = await checked(principal, token, via)
    const at = new Date(now())
    const move = await moves.claim(classUser._id, target._id, at)
    if (move?.targetId !== target._id) throw new LearnError(409, 'moved_elsewhere', 'This account\'s certificates are already moving to another account.')
    const renewsOf = new Map()
    let moved = 0
    const rows = await movable(classUser._id)
    for (const old of rows) { // eslint-disable-line no-restricted-syntax
      // moved before: never again. Only a repeat to the same account finishes it; one whose copy went with a deleted
      // account stays deleted, and a copy held by another account (an earlier target) is left alone and not counted.
      // A copy deleted before this one was marked had not moved fully: it may move to this account.
      const made = await store.byIssueKey(`moved:${old._id}`) // eslint-disable-line no-await-in-loop
      if (made && made.learner?.userId !== target._id) continue // eslint-disable-line no-continue
      if (!made && old.movedAway) continue // eslint-disable-line no-continue
      // this confirm's own time: a certificate moved weeks after the first says so
      const copy = await moveOne(old, target, renewsOf, at) // eslint-disable-line no-await-in-loop
      if (copy && copy.learner?.userId === target._id) {
        renewsOf.set(old._id, copy._id)
        moved += 1
      }
    }
    return { moved, of: rows.length }
  }

  /** A school's revoke of a moved-away certificate reaches its copy (even when the old one was revoked already). */
  async function passOnRevoke(oldId) {
    const copy = await store.byIssueKey(`moved:${oldId}`)
    if (copy?.kind === 'certificate') await revokeCopy(copy)
  }

  /** My learning in a class account: whether the quiet line and the Move button show. */
  async function status(principal) {
    if (!principal?.userId || principal.kind === 'guest') return { canMove: false, canReceive: false }
    const user = await userOf(principal.userId)
    // canReceive: one's own account, where Bring certificates from a class account starts
    if (!mayMoveFrom(user) || !(await schoolOf(user._id, null))?.allows) return { canMove: false, canReceive: mayReceive(user) }
    const rows = await movable(user._id)
    return { canMove: true, canReceive: false, waiting: rows.filter((row) => !row.revokedAt && !row.movedAway).length, moved: rows.some((row) => row.movedAway) }
  }

  return { request, preview, confirm, passOnRevoke, status, log }
}
