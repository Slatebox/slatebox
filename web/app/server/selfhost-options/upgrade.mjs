// The self-hosted server's side of the one-click upgrade and the paid move (owner, 2026-12-16). MIT,
// runs without Meteor (scripts/selfhost-upgrade.test.mjs); server/selfhost-options/meteor.js wires it.
//
// This server holds no payment keys. Every payment step is a request to Slatebox Cloud signed with
// this server's own key (Slatebox Cloud Connect, cloud-connect/client.mjs): Cloud makes the checkout,
// the browser pays in Stripe's own fields, and this server then asks Cloud whether it is paid (never
// the browser's word):
//   server  the answer carries an on-prem license (kind 'on-prem', bought: id onprem_*, seats, term,
//           bound to this server's host), checked here with the same offline verifier as any key
//           (enterprise-license.mjs verifyLicense) before it is kept; a key that does not check out
//           is refused and nothing changes. refresh() fetches renewals; syncPeople() tells Cloud when
//           the number of people here changed (Stripe prorates).
//   move    the answer says paid (or that the Cloud team already has Business); only then is the
//           move allowed to start (movePaid, read by service.mjs before a new move).
// The number of people is always counted here (serverSeats, or the team's members for a move), never
// taken from the browser.
import { MEMBER_FIELDS, acceptedMember } from '../business-billing.mjs'
import { MEMBERSHIP_FIELDS, membershipsOf } from '../teams/memberships.mjs'
import { LICENSE_KEYS, parseLicense, verifyLicense } from '../enterprise-license.mjs'
import { CONNECT_PATHS } from '../../imports/api/common/connect-protocol.mjs'

export class UpgradeError extends Error {
  constructor(code, message, status = 400) {
    super(message)
    this.code = code
    this.error = code
    this.status = status
  }
}

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const SESSION_ID = /^cs_(test|live)_[A-Za-z0-9]+$/

/**
 * The people this server's upgrade pays for: accounts that have joined (business-billing.mjs
 * acceptedMember: a confirmed address, a password or a sign-in), never a guest, a disabled account,
 * an invitation not yet accepted or a student account (Slatebox Classes). At least 1.
 * Someone who was in a team and is in none now (removed, or they left: their account stays) is no seat until they are in a
 * team again. An account that never had a team is one, as ever. inTeamProjects: the ids of those who still open a team's
 * project by name (teamProjectPeople): they are seats, so nobody uses a team's work without one.
 */
export function serverSeats(users, { inTeamProjects = new Set() } = {}) {
  const counted = (users || []).filter((user) => acceptedMember(user) && user.classroom?.student !== true && (!outOfTeams(user) || inTeamProjects.has(user._id)))
  return Math.max(1, counted.length)
}

/** The people a move brings and nobody pays for, as the page shows them: the first 20 by name, and how many in all. */
export const notChargedOf = (people = []) => ({ count: people.length, names: people.slice(0, 20).map(({ name, email }) => name || email || 'someone without a name') })

/** Whether this person was in a team (users.formerTeams, teams/leave-traces.mjs) and is in none now. */
export const outOfTeams = (user) => Array.isArray(user?.formerTeams) && user.formerTeams.length > 0 && !membershipsOf(user).length

/**
 * Of these people, the ids of those a team's project was shared with by name. It is the one thing of a team that a person
 * outside it can be given for themselves: a name on a team's slate counts only in the team (sharing/named-access.mjs), and a
 * link opens for a guest too.
 */
export async function teamProjectPeople({ projectAccess, projects }, userIds) {
  if (!userIds.length) return new Set()
  const grants = await projectAccess.find({ kind: 'user', userId: { $in: userIds } }, { projection: { userId: 1, projectId: 1 } }).toArray()
  if (!grants.length) return new Set()
  const ofTeams = await projects.find({ _id: { $in: [...new Set(grants.map((grant) => grant.projectId))] }, orgId: { $nin: [null, ''] } }, { projection: { _id: 1 } }).toArray()
  const ids = new Set(ofTeams.map((project) => project._id))
  return new Set(grants.filter((grant) => ids.has(grant.projectId)).map((grant) => grant.userId))
}

/** serverSeats over this server's own accounts. The stores: raw collections. */
export async function countServerSeats({ users, projectAccess, projects }) {
  const people = await users.find({ isAnonymous: { $ne: true }, isDisabled: { $ne: true } }, { projection: { ...MEMBER_FIELDS, ...MEMBERSHIP_FIELDS, formerTeams: 1 } }).toArray()
  return serverSeats(people, { inTeamProjects: await teamProjectPeople({ projectAccess, projects }, people.filter(outOfTeams).map((user) => user._id)) })
}

/** What a kept license says, checked now: null when there is none or it no longer checks out. */
export function planOf(key, { host, keys = LICENSE_KEYS, now = Date.now() } = {}) {
  if (!key) return null
  const checked = verifyLicense(key, { host, keys, now })
  if (!checked.valid || checked.license.kind !== 'on-prem' || !checked.license.id.startsWith('onprem_')) return null
  const payload = parseLicense(key)?.payload || {}
  return {
    active: true,
    grace: checked.reason === 'grace',
    seats: Number.isInteger(payload.seats) ? payload.seats : null,
    term: payload.term === 'year' ? 'year' : 'month',
    expiresAt: checked.license.expiresAt,
    licenseId: checked.license.id,
  }
}

/**
 * @param {object} deps
 * @param {() => Promise<{ paired: boolean, client: { get, post } | null }>} deps.connection  Cloud Connect's pairing
 * @param {(userId: string) => Promise<boolean>} deps.isServerAdmin
 * @param {() => Promise<number>} deps.countSeats   serverSeats over this server's accounts
 * @param {(userId: string, teamId: string) => Promise<{ seats: number, turnedOff: object[] }>} deps.moveSeats   the team being moved (teamId, the one
 *   the panel shows): how many are paid for, and who is turned off here and isn't
 * @param {{ get: () => Promise<object|null>, set: (fields: object) => Promise<void> }} deps.store   one row
 * @param {string} deps.host   this server's host name (enterprise-license.mjs installHost)
 */
export function createUpgradeService({ connection, isServerAdmin, countSeats, moveSeats, store, host, keys = LICENSE_KEYS, now = Date.now, log = () => {} }) {
  async function admin(userId) {
    if (!userId || !(await isServerAdmin(userId))) throw new UpgradeError('admin_required', 'Only an administrator of this server can do this. Ask your admin.', 403)
  }
  async function client() {
    const linked = await connection()
    if (!linked?.paired || !linked.client) throw new UpgradeError('not_paired', 'Approve this server on Slatebox Cloud first.', 409)
    return linked.client
  }
  // Cloud's refusals keep their code and words; an unreachable Cloud says so.
  const cloudCall = async (fn) => {
    try {
      return await fn(await client())
    } catch (error) {
      if (error instanceof UpgradeError) throw error
      throw new UpgradeError(error?.code || 'cloud_refused', error?.message || 'Slatebox Cloud did not answer. Try again.', error?.status && error.status < 500 ? error.status : 502)
    }
  }

  const plan = async () => planOf((await store.get())?.key, { host, keys, now: now() })

  /** Keeps a license key only when it checks out here as this server's bought on-prem license. */
  async function activate(key) {
    const checked = planOf(key, { host, keys, now: now() })
    if (!checked) {
      log('upgrade license refused', { reason: verifyLicense(key, { host, keys, now: now() }).reason })
      throw new UpgradeError('bad_license', 'Slatebox Cloud sent a license this server could not check. Nothing changed; write to us.', 502)
    }
    await store.set({ key, activatedAt: now() })
    return checked
  }

  /** What the sheet shows: whether this server is paired, its people, its plan, a paid move. */
  async function status(userId) {
    await admin(userId)
    const linked = await connection().catch(() => null)
    const row = await store.get()
    return {
      paired: Boolean(linked?.paired),
      connect: Boolean(linked),
      seats: await countSeats(),
      plan: await plan(),
      movePaid: Boolean(row?.move?.paidAt),
    }
  }

  /** Stripe's amounts per person (from Cloud). */
  async function prices(userId) {
    await admin(userId)
    return cloudCall((c) => c.get(CONNECT_PATHS.upgradePrices))
  }

  /** A checkout for the sheet: the people are counted here. → { clientSecret, sessionId, publishableKey, offer } | { covered } */
  async function checkout(userId, { kind, teamId, interval, attemptId } = {}) {
    await admin(userId)
    if (!['server', 'move'].includes(kind)) throw new UpgradeError('invalid_request', 'Ask for a server upgrade or a team move.')
    if (!['month', 'year'].includes(interval)) throw new UpgradeError('invalid_request', 'Pick monthly or yearly.')
    if (typeof attemptId !== 'string' || !UUID_V4.test(attemptId)) throw new UpgradeError('invalid_request', 'This payment cannot be started. Close it and try again.')
    const { seats, turnedOff = [] } = kind === 'server' ? { seats: await countSeats() } : await moveSeats(userId, teamId)
    const answer = await cloudCall((c) => c.post(CONNECT_PATHS.upgradeCheckout, { kind, interval, seats, attemptId }))
    // The Cloud team already has Business: nothing to pay, and the move may start.
    if (kind === 'move' && answer?.covered) await store.set({ move: { paidAt: now(), covered: true, seats } })
    // The number priced is the number shown, and what Stripe charges for: a checkout keeps the one it was made with.
    return { ...answer, seats, ...(kind === 'move' && { notCharged: notChargedOf(turnedOff) }) }
  }

  /**
   * After the payment fields said done: Cloud is asked whether it is paid. A paid upgrade keeps its
   * license (checked); a paid move is remembered so the move may start. Anything else changes nothing.
   */
  async function confirm(userId, { kind, sessionId } = {}) {
    await admin(userId)
    if (typeof sessionId !== 'string' || !SESSION_ID.test(sessionId)) throw new UpgradeError('invalid_request', 'This payment is not one this server started.')
    const answer = await cloudCall((c) => c.post(CONNECT_PATHS.upgradeConfirm, { sessionId }))
    if (!answer?.paid) return { paid: false, status: answer?.status || 'open' }
    if (answer.kind !== kind) throw new UpgradeError('not_yours', 'This payment was for something else.', 409)
    if (kind === 'server') {
      if (!answer.license?.key) throw new UpgradeError('bad_license', 'Slatebox Cloud did not send the license yet. Try again in a moment.', 502)
      return { paid: true, kind, plan: await activate(answer.license.key) }
    }
    await store.set({ move: { paidAt: now(), sessionId, seats: answer.seats ?? null } })
    return { paid: true, kind }
  }

  /** Whether a move may start: only after its payment (or a Cloud team that already has Business). */
  async function movePaid() {
    return Boolean((await store.get())?.move?.paidAt)
  }

  /** A move went live: its payment is used up, so the next move (another team here) pays for its own people. */
  async function moveSpent() {
    await store.set({ move: null })
  }

  /** The current license from Cloud (a renewal, a seat change): kept when it checks out. */
  async function refresh() {
    const linked = await connection().catch(() => null)
    if (!linked?.paired || !linked.client) return plan()
    const answer = await linked.client.get(CONNECT_PATHS.upgradeLicense)
    const key = answer?.license?.key
    if (key && key !== (await store.get())?.key) await activate(key)
    return plan()
  }

  /** People added or removed here: Cloud changes the seats (Stripe prorates) and sends the new license. */
  async function syncPeople() {
    const current = await plan()
    if (!current?.active || !Number.isInteger(current.seats)) return { changed: false }
    const seats = await countSeats()
    if (seats === current.seats) return { changed: false }
    const linked = await connection().catch(() => null)
    if (!linked?.paired || !linked.client) return { changed: false }
    const answer = await linked.client.post(CONNECT_PATHS.upgradeSeats, { seats })
    if (answer?.license?.key) await activate(answer.license.key)
    return { changed: true, from: current.seats, to: seats }
  }

  return { status, prices, checkout, confirm, movePaid, moveSpent, refresh, syncPeople, plan, activate }
}
