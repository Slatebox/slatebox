/* eslint-disable no-underscore-dangle */
// Request to join a team (owner 2026-12-02): a developer who opened a team's architecture from GitHub
// (imports/api/common/architecture-public.mjs) asks to join the team; its owner and admins see the
// request in Manage team and approve or deny it. Pure, with injected stores and io:
//   requests       the 'teamJoinRequests' collection: { _id, orgId, userId, name, email, via, note, status
//                  ('pending'|'approved'|'denied'|'withdrawn'), createdAt, decidedAt?, decidedBy? }
//   users          Meteor.users (raw): { _id, orgId, isAnonymous, emails, profile }
//   organizations  Organizations (raw): { _id, name, joinRequests? ('off' turns asking off) }
//   io: {
//     isManager(userId, orgId) -> boolean     the team's owner, an admin or someone who may add people
//     requiresSso(orgId) -> boolean            an enabled single sign-on connection of the team requires it
//     admit(user, orgId) -> boolean            the account joins the team (false: it is in another team now)
//     notify(managerIds, request, org)         one in-app notification each (no email)
//     managersOf(orgId) -> [userId]
//     audit(entry)
//   }
// Rules: a person with an account (never a guest); not already in the team; the team lets people ask
// (joinRequests not 'off') and does not require single sign-on (they join through it instead); one open
// request per person and team (asking again answers with it); at most PER_DAY requests a person per day,
// and a team holds at most MAX_PENDING open ones; a denied person may ask the same team again after
// DENIED_WAIT_DAYS. Approving makes them a member; denying tells nobody by email.

import { shownName } from '../../imports/api/common/person-name.mjs'

export const JOIN_LIMITS = Object.freeze({ perDay: 5, maxPending: 50, deniedWaitDays: 7, noteMax: 280 })
const DAY = 86_400_000

export class JoinRequestError extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}
const refuse = (code, message) => { throw new JoinRequestError(code, message) }
// a notification or an audit row that fails never fails the request
const quietly = async (fn) => { try { await fn() } catch { /* told nobody: the request stands */ } }

const isId = (value) => typeof value === 'string' && value.length > 0 && value.length <= 128
const nameOf = (user) => shownName(user).slice(0, 120)
const emailOf = (user) => (typeof user?.emails?.[0]?.address === 'string' ? user.emails[0].address.slice(0, 254) : '')
// whether the account proved its address: an unconfirmed one may be anyone's, so managers are told
const emailVerifiedOf = (user) => user?.emails?.[0]?.verified === true

/** What a person sees of their own request: { status, requestId, createdAt }. */
const ownView = (row) => (row ? { requestId: row._id, status: row.status, createdAt: row.createdAt } : null)

/** What a team's managers see of one request. */
export const managerView = (row) => ({ requestId: row._id, userId: row.userId, name: row.name || '', email: row.email || '', emailVerified: row.emailVerified === true, via: row.via || null, note: row.note || '', createdAt: row.createdAt })

/**
 * Whether this person may ask to join this team, and how it stands: 'sign-in' (no account, or a guest),
 * 'member', 'pending', 'closed' (the team does not take requests), 'sso' (it requires single sign-on),
 * 'denied' (asked recently and was told no), 'other-team' (in another team: leave it first), or 'open'.
 */
export async function joinState({ requests, organizations, io, now = Date.now }, user, orgId) {
  if (!isId(orgId)) return 'closed'
  const org = await organizations.findOne({ _id: orgId }, { projection: { _id: 1, joinRequests: 1 } })
  if (!org || org.joinRequests === 'off') return 'closed'
  if (!user?._id || user.isAnonymous) return 'sign-in'
  if (user.orgId === orgId) return 'member'
  if (await io.requiresSso(orgId)) return 'sso'
  const last = await requests.findOne({ orgId, userId: user._id }, { sort: { createdAt: -1 } })
  if (last?.status === 'pending') return 'pending'
  if (last?.status === 'denied' && now() - new Date(last.decidedAt || last.createdAt).getTime() < JOIN_LIMITS.deniedWaitDays * DAY) return 'denied'
  if (user.orgId) return 'other-team'
  return 'open'
}

export function createJoinRequests({ requests, users, organizations, io, newId, now = Date.now }) {
  const deps = { requests, organizations, io, now }

  async function load(userId) {
    if (!isId(userId)) return null
    return users.findOne({ _id: userId }, { projection: { orgId: 1, isAnonymous: 1, emails: 1, profile: 1 } })
  }

  /** Ask to join orgId. → { status: 'pending', requestId } (the same one when asked again). */
  async function request(userId, orgId, { note = '', via = null } = {}) {
    const user = await load(userId)
    const state = await joinState(deps, user, orgId)
    if (state === 'pending') return ownView(await requests.findOne({ orgId, userId, status: 'pending' }))
    if (state === 'sign-in') refuse('sign-in', 'Sign in or make a free account to ask to join this team.')
    if (state === 'member') refuse('member', 'You are already in this team.')
    if (state === 'closed') refuse('closed', 'This team does not take requests to join. Ask someone on it to invite you.')
    if (state === 'sso') refuse('sso', 'This team signs in with its company single sign-on. Sign in that way to join it.')
    if (state === 'denied') refuse('denied', 'This team said no to your request recently. You can ask again in a few days.')
    if (state === 'other-team') refuse('other-team', 'You are in another team. Leave it first, then ask to join this one.')
    const since = new Date(now() - DAY)
    if ((await requests.countDocuments({ userId, createdAt: { $gte: since } })) >= JOIN_LIMITS.perDay) refuse('limit', 'You have asked to join several teams today. Try again tomorrow.')
    if ((await requests.countDocuments({ orgId, status: 'pending' })) >= JOIN_LIMITS.maxPending) refuse('busy', 'This team has many requests waiting. Try again later.')
    const org = await organizations.findOne({ _id: orgId }, { projection: { _id: 1, name: 1 } })
    const row = {
      _id: newId(),
      orgId,
      userId,
      name: nameOf(user),
      email: emailOf(user),
      emailVerified: emailVerifiedOf(user),
      via: typeof via === 'string' && /^[A-Za-z0-9_.\/-]{1,120}$/.test(via) ? via : null,
      note: typeof note === 'string' ? note.replace(/\s+/g, ' ').trim().slice(0, JOIN_LIMITS.noteMax) : '',
      status: 'pending',
      createdAt: new Date(now()),
    }
    await requests.insertOne(row)
    await quietly(async () => io.notify(await io.managersOf(orgId), row, org))
    await quietly(() => io.audit({ action: 'member.joinRequested', orgId, actor: { kind: 'person', userId }, target: { type: 'team', id: orgId, name: org?.name } }))
    return ownView(row)
  }

  /** The open requests of a team, for its managers. */
  async function list(userId, orgId) {
    if (!isId(userId) || !isId(orgId) || !(await io.isManager(userId, orgId))) refuse('forbidden', 'Only the team’s owner and admins see requests to join.')
    const rows = await requests.find({ orgId, status: 'pending' }, { sort: { createdAt: 1 }, limit: JOIN_LIMITS.maxPending }).toArray()
    const org = await organizations.findOne({ _id: orgId }, { projection: { joinRequests: 1 } })
    return { open: org?.joinRequests !== 'off', requests: rows.map(managerView) }
  }

  /** Approve or deny one request. → { status } */
  async function decide(userId, requestId, decision) {
    if (!['approve', 'deny'].includes(decision)) refuse('invalid', 'Approve or deny.')
    if (!isId(requestId)) refuse('not-found', 'That request is gone.')
    const row = await requests.findOne({ _id: requestId })
    if (!row) refuse('not-found', 'That request is gone.')
    if (!(await io.isManager(userId, row.orgId))) refuse('forbidden', 'Only the team’s owner and admins answer requests to join.')
    if (row.status !== 'pending') return { status: row.status }
    let joining = null
    if (decision === 'approve') {
      const person = await load(row.userId)
      if (!person || person.isAnonymous) {
        await requests.updateOne({ _id: row._id, status: 'pending' }, { $set: { status: 'withdrawn', decidedAt: new Date(now()), decidedBy: userId } })
        refuse('gone', 'That account no longer exists.')
      }
      joining = person.orgId === row.orgId ? null : person
    }
    const status = decision === 'approve' ? 'approved' : 'denied'
    // the answer is written first, so that of two answers given at once only one counts; then the person joins
    const done = await requests.updateOne({ _id: row._id, status: 'pending' }, { $set: { status, decidedAt: new Date(now()), decidedBy: userId } })
    if ((done?.modifiedCount ?? 1) === 0) return { status: (await requests.findOne({ _id: row._id }))?.status || status }
    if (joining) {
      // nobody joined: the request waits again
      const waitAgain = () => requests.updateOne({ _id: row._id, status: 'approved' }, { $set: { status: 'pending' }, $unset: { decidedAt: '', decidedBy: '' } })
      let joined
      try { joined = await io.admit(joining, row.orgId) } catch (error) { await quietly(waitAgain); throw error }
      if (!joined) {
        await waitAgain()
        refuse('other-team', `${row.name || 'This person'} is in another team now. They need to leave it first.`)
      }
    }
    const entry = { orgId: row.orgId, actor: { kind: 'person', userId }, target: { type: 'person', id: row.userId, name: row.name }, details: { via: 'request' } }
    await quietly(() => io.audit(decision === 'approve' ? { action: 'member.joinApproved', ...entry } : { action: 'member.joinDenied', ...entry }))
    return { status }
  }

  /** Whether the team takes requests (its managers' switch in Manage team). */
  async function setOpen(userId, orgId, open) {
    if (!isId(userId) || !isId(orgId) || !(await io.isManager(userId, orgId))) refuse('forbidden', 'Only the team’s owner and admins change this.')
    await organizations.updateOne({ _id: orgId }, open ? { $unset: { joinRequests: '' } } : { $set: { joinRequests: 'off' } })
    return { open: Boolean(open) }
  }

  return { request, list, decide, setOpen, state: (user, orgId) => joinState(deps, user, orgId) }
}
