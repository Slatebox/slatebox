// The account review on this server's collections (./core.mjs). Enterprise code adds its own sources
// (recipes, webhooks, integrations) through addReviewSource.
import { Meteor } from 'meteor/meteor'
import { check } from 'meteor/check'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import CONSTANTS from '../../imports/api/common/constants'
import { Organizations, Permissions, ProviderKeys, SlateAccess, Slates } from '../../imports/api/common/models'
import { REVIEW_METHODS } from '../../imports/api/common/confirm-address.mjs'
import { projectsCore } from '../projects/meteor'
import { membershipsOf, withMembers } from '../teams/memberships.mjs'
import { multiTeam, teamInvitations, teamsCore } from '../teams/store'
import { endTeamRoles } from '../teams/end-roles-meteor'
import { makeSlatePrivate } from '../methods/slateAccess'
import { audit } from '../audit/recorder.mjs'
import { sharedLinks } from '../shared-links/meteor'
import { LINK_STAYS, sharedLinkSource, withLink } from '../shared-links/review.mjs'
import { createAccountReview } from './core.mjs'
import { shownName } from '../../imports/api/common/person-name.mjs'

const users = () => Meteor.users.rawCollection()
export const accountReview = createAccountReview({
  users: users(),
  log: (line) => console.log(`[account-review] ${line}`), // eslint-disable-line no-console
})
export const addReviewSource = (source) => accountReview.addSource(source)

const ADMIN = CONSTANTS.claims.admin._id
const accountOf = (userId) => users().findOne({ _id: userId }, { projection: { orgId: 1, isOrgOwner: 1, teams: 1 } })
const personOf = (user) => user?.emails?.[0]?.address || shownName(user) || 'Someone'
const teamNames = async (ids) => new Map((await Organizations.find({ _id: { $in: ids } }, { fields: { name: 1 } }).fetchAsync()).map((org) => [org._id, org.name || 'Your team']))
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

// A team the account is in. Its own team is listed when other people are in it.
addReviewSource({
  kind: 'team',
  async list(userId) {
    const mine = membershipsOf(await accountOf(userId))
    const names = await teamNames(mine.map((m) => m.orgId))
    const out = []
    for (const m of mine) {
      if (!m.owner) {
        const leave = multiTeam()
        out.push({ id: m.orgId, title: names.get(m.orgId), detail: leave ? 'You are in this team.' : 'You are in this team. Its owner can take you out of it.', removable: leave, href: leave ? null : '/team' })
        continue
      }
      const others = await users().countDocuments(withMembers(m.orgId, { _id: { $ne: userId } }))
      if (others) out.push({ id: m.orgId, title: names.get(m.orgId), detail: `Your team, with ${plural(others, 'other person', 'other people')} in it.`, removable: false, href: '/team' })
    }
    return out
  },
  remove: (userId, orgId) => teamsCore.leave(userId, orgId),
})

// Other people who run a team this account owns.
addReviewSource({
  kind: 'teamAdmin',
  async list(userId) {
    const owned = membershipsOf(await accountOf(userId)).filter((m) => m.owner).map((m) => m.orgId)
    if (!owned.length) return []
    const names = await teamNames(owned)
    const rows = await Permissions.find({ orgId: { $in: owned }, claimId: ADMIN, userId: { $ne: userId } }).fetchAsync()
    const people = new Map((await users().find({ _id: { $in: rows.map((row) => row.userId) } }, { projection: { emails: 1, profile: 1 } }).toArray()).map((user) => [user._id, user]))
    return rows.filter((row) => people.has(row.userId)).map((row) => ({ id: `${row.orgId}/${row.userId}`, title: personOf(people.get(row.userId)), detail: `An admin of your team ${names.get(row.orgId)}.` }))
  },
  async remove(userId, id) {
    const [orgId, person] = id.split('/')
    if (!membershipsOf(await accountOf(userId)).some((m) => m.owner && m.orgId === orgId)) return
    await endTeamRoles({ orgId, userId: person, claimId: ADMIN })
    await audit.record({ action: 'member.roleChanged', orgId, target: { type: 'person', id: person }, details: { role: 'no longer admin' } })
  },
})

addReviewSource({
  kind: 'teamInvitation',
  async list(userId) {
    const rows = await teamInvitations().find({ invitedBy: userId, status: 'pending', expiresAt: { $gt: new Date() } }).toArray()
    const names = await teamNames(rows.map((row) => row.orgId))
    return rows.map((row) => ({ id: row._id, title: row.email || 'An invitation', detail: `Invited to ${names.get(row.orgId) || 'a team'}.` }))
  },
  remove: (userId, id) => teamInvitations().updateOne({ _id: id, invitedBy: userId, status: 'pending' }, { $set: { status: 'declined', declinedAt: new Date() } }),
})

const ROLES = { viewer: 'can view', commenter: 'can comment', editor: 'can edit', manager: 'can manage it' }
addReviewSource({
  kind: 'projectShare',
  async list(userId) {
    const { projects, projectAccess } = projectsCore.stores
    const mine = await projects.find({ ownerId: userId, parentId: null }, { projection: { name: 1 } }).toArray()
    if (!mine.length) return []
    const names = new Map(mine.map((project) => [project._id, project.name || 'Untitled project']))
    const rows = await projectAccess.find({ projectId: { $in: mine.map((project) => project._id) } }).toArray()
    const people = new Map((await users().find({ _id: { $in: rows.map((row) => row.userId).filter(Boolean) } }, { projection: { emails: 1, profile: 1 } }).toArray()).map((user) => [user._id, user]))
    const who = (row) => (row.kind === 'link' ? 'Anyone with the link' : row.kind === 'team' ? 'Everyone in your team' : row.userId ? personOf(people.get(row.userId)) : row.email)
    return rows.map((row) => ({ id: row._id, title: names.get(row.projectId), detail: `${who(row)} ${ROLES[row.role] || 'can open it'}.` }))
  },
  async remove(userId, id) {
    const row = await projectsCore.stores.projectAccess.findOne({ _id: id })
    if (!row) return
    const input = row.kind === 'link' ? { link: 'none' } : { role: 'none', ...(row.kind === 'team' ? { orgId: row.orgId } : row.userId ? { userId: row.userId } : { email: row.email }) }
    await projectsCore.share({ userId }, row.projectId, input)
  },
})

addReviewSource({
  kind: 'slateShare',
  async list(userId) {
    const boards = await Slates.find({ userId, $or: [{ 'options.isPublic': true }, { 'options.isUnlisted': true }] }, { fields: { 'options.name': 1, 'options.isPublic': 1 } }).fetchAsync()
    const named = await SlateAccess.find({ owningUserId: userId, type: 'private', userId: { $nin: [null, userId] }, slateAccessPermissionId: { $ne: 'NONE' } }, { fields: { slateId: 1 } }).fetchAsync()
    const open = new Set(boards.map((board) => board._id))
    const rest = await Slates.find({ _id: { $in: [...new Set(named.map((row) => row.slateId))].filter((id) => !open.has(id)) }, userId }, { fields: { 'options.name': 1 } }).fetchAsync()
    const people = (id) => named.filter((row) => row.slateId === id).length
    // a link for anyone is a thing of its own (below): making the slate private leaves it on, as in the Share window
    const linked = await withLink(sharedLinks, userId)
    const and = (id) => (linked.has(id) ? ` ${LINK_STAYS}` : '')
    return [
      ...boards.map((board) => ({ id: board._id, title: board.options?.name || 'Untitled slate', detail: `${board.options?.isPublic ? 'Anyone can open it.' : 'Anyone with the link can open it.'}${and(board._id)}` })),
      ...rest.map((board) => ({ id: board._id, title: board.options?.name || 'Untitled slate', detail: `Shared with ${plural(people(board._id), 'person', 'people')} in your team.${and(board._id)}` })),
    ]
  },
  remove: (userId, slateId) => makeSlatePrivate(slateId, userId),
})

addReviewSource(sharedLinkSource(sharedLinks, {
  async turnedOff(shareId) {
    const board = await Slates.findOneAsync({ shareId }, { fields: { orgId: 1, 'options.name': 1 } })
    await audit.record({ action: 'sharing.linkTurnedOff', target: { type: 'slate', id: shareId, name: board?.options?.name || 'Untitled slate' }, slateId: shareId, ...(board?.orgId && { orgId: board.orgId }) })
  },
}))

// the account's own, and those of a team it owns
const keyOwners = async (userId) => [
  { ownerType: 'user', ownerId: userId },
  ...membershipsOf(await accountOf(userId)).filter((m) => m.owner).map((m) => ({ ownerType: 'org', ownerId: m.orgId })),
]
addReviewSource({
  kind: 'ownAI',
  async list(userId) {
    const rows = await ProviderKeys.find({ $or: await keyOwners(userId) }, { fields: { provider: 1, name: 1, baseUrl: 1 } }).fetchAsync()
    return rows.map((row) => ({ id: row._id, title: row.name || row.provider, detail: row.baseUrl ? `Your own connection, at ${row.baseUrl}` : 'Your own key.', waits: true }))
  },
  remove: async (userId, id) => ProviderKeys.removeAsync({ _id: id, $or: await keyOwners(userId) }),
})

const asMeteorError = (error) => (error instanceof Meteor.Error ? error : new Meteor.Error(error?.code || 'not-removed', error?.reason || error?.message || 'Not removed. Try again.'))
const signedIn = (invocation) => {
  if (!invocation.userId) throw new Meteor.Error('sign-in', 'Sign in first.')
  return invocation.userId
}

// For the person in their own browser only: not in the action registry, the API, MCP or the CLI.
Meteor.methods({
  async [REVIEW_METHODS.list]() {
    return accountReview.list(signedIn(this))
  },
  async [REVIEW_METHODS.decide](opts) {
    check(opts, { kind: String, id: String, keep: Boolean })
    try { return await accountReview.decide(signedIn(this), opts) } catch (error) { throw asMeteorError(error) }
  },
  async [REVIEW_METHODS.keepAll]() {
    return accountReview.keepAll(signedIn(this))
  },
})
for (const name of Object.values(REVIEW_METHODS)) DDPRateLimiter.addRule({ type: 'method', name, connectionId: () => true }, 60, 60_000)
