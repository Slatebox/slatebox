/* eslint-disable no-underscore-dangle */
// The Meteor side of Team from a shared slate (from-slate-core.mjs): who is live on a slate (slateLive, written by the
// room token calls in server/methods/collaborators.js), the owner's one-time card (togetherCards), and the service the
// team.togetherCard and team.fromSlate actions call (server/actions/team-from-slate.mjs). Owner-only, rate-limited.
// The growth funnel's growthTogether rows are never read or widened here: they hold no identities.
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import CONSTANTS from '../../imports/api/common/constants'
import { Organizations, Permissions, Slates } from '../../imports/api/common/models'
import { createSlateLive, createTeamFromSlate, ensureFromSlateIndexes, FromSlateProblem, TEAMS_OFF } from './from-slate-core.mjs'
import { namedTeam } from './named-team.mjs'
import { isStaff } from '../metering/staff.mjs'
import { growthStep } from '../growth/meteor'
import { audit } from '../audit/recorder.mjs'
import { departedHolds } from '../roster/departed-meteor.js'

const SlateLive = new Mongo.Collection('slateLive')
const TogetherCards = new Mongo.Collection('togetherCards')
const live = SlateLive.rawCollection()
const cards = TogetherCards.rawCollection()

/** collaborators.init and .refresh tell it who took a slate's room token (never a picture's read-only token). */
export const slateLive = createSlateLive({ live })

const ACCOUNT = { profile: 1, isAnonymous: 1, isDisabled: 1, emails: 1, firstTouch: 1, orgId: 1, isOrgOwner: 1, teams: 1 }
const users = () => Meteor.users.rawCollection()
const STAFF_CACHE_MS = 60_000
let staffDomains = { at: 0, value: [] }

// Loaded when first used: the teams store, the projects core and team making import much of the server.
const teamsStore = () => import('./store')
const organizations = () => import('../methods/organizations')

export { TEAMS_OFF }

export const teamFromSlate = createTeamFromSlate({
  stores: { cards },
  io: {
    async slate(shareId) {
      return Slates.rawCollection().findOne({ shareId }, { projection: { _id: 1, shareId: 1, userId: 1, orgId: 1, projectId: 1, 'options.name': 1 } })
    },
    account: (userId) => (typeof userId === 'string' && userId ? users().findOne({ _id: userId }, { projection: ACCOUNT }) : null),
    async accounts(ids) {
      const rows = ids.length ? await users().find({ _id: { $in: ids } }, { projection: ACCOUNT }).toArray() : []
      return new Map(rows.map((row) => [row._id, row]))
    },
    async staffCheck() {
      if (Date.now() - staffDomains.at > STAFF_CACHE_MS) {
        const { meterSettings } = await import('../metering/meteor')
        const settings = await meterSettings().catch(() => null)
        staffDomains = { at: Date.now(), value: Array.isArray(settings?.staffDomains) ? settings.staffDomains : (Meteor.settings.metering?.staffDomains || []) }
      }
      const domains = staffDomains.value
      return (account) => isStaff(account, domains)
    },
    rows: (slateId) => slateLive.rows(slateId),
    async team(owner) {
      if (!owner?.orgId) return null
      const org = await Organizations.rawCollection().findOne({ _id: owner.orgId, hidden: { $ne: true } }, { projection: { _id: 1, name: 1 } })
      if (!org) return null
      const claimIds = [CONSTANTS.claims.canAddUsers._id, CONSTANTS.claims.admin._id]
      const allowed = await Permissions.rawCollection().findOne({ userId: owner._id, orgId: org._id, claimId: { $in: claimIds } }, { projection: { _id: 1 } })
      return { orgId: org._id, name: org.name || 'Your team', canInvite: Boolean(allowed) && !(await departedHolds.heldTeam(owner._id, org._id)) }
    },
    async multi() {
      const { multiTeam } = await teamsStore()
      return multiTeam()
    },
    async makeTeam(owner, name) {
      const { createTeamFor } = await organizations()
      return createTeamFor(owner, name)
    },
    async invite({ orgId, user, invitedBy, slateId }) {
      const { multiTeam, teamsCore, teamInvitations } = await teamsStore()
      if (!multiTeam()) throw new FromSlateProblem(409, 'teams_off', TEAMS_OFF)
      const { invitationId, state } = await teamsCore.invite({ orgId, user, invitedBy })
      // the invitation is the token: bound to this account, accepted only by it, in the app (teams-core accept)
      if (invitationId) await teamInvitations().updateOne({ _id: invitationId, status: 'pending' }, { $set: { via: 'together', slateId } })
      if (state !== 'member') await audit.record({ action: 'member.invited', orgId, target: { type: 'team', id: orgId }, details: { count: 1, reason: 'together' } })
      return state
    },
    async openInvitation({ userId, invitedBy, slateId }) {
      const { multiTeam, teamInvitations } = await teamsStore()
      if (!multiTeam()) return null
      return teamInvitations().findOne({ userId, invitedBy, slateId, via: 'together', status: 'pending', expiresAt: { $gt: new Date() } }, { projection: { _id: 1, orgId: 1 } })
    },
    async teamName(orgId) {
      return (await Organizations.rawCollection().findOne({ _id: orgId }, { projection: { name: 1 } }))?.name || ''
    },
    async createProject(principal, { name }, orgId) {
      const { projectsCore } = await import('../projects/meteor')
      const made = await projectsCore.create(principal, { name }, { inTeam: (current) => namedTeam(current, orgId, { here: true }) })
      return { projectId: made.projectId, name: made.name }
    },
    async moveSlate(principal, shareId, projectId) {
      const { projectsCore } = await import('../projects/meteor')
      return projectsCore.moveSlate(principal, shareId, projectId)
    },
    opens: async (principal, shareId) => (await import('./opens-meteor')).opensPlace(principal, { shareId }),
    funnel: (ownerId, step) => growthStep(ownerId, step),
  },
})

Meteor.startup(() => {
  ensureFromSlateIndexes({ live, cards }).catch((error) => console.warn('[team-from-slate] indexes', error?.message)) // eslint-disable-line no-console
})

// The canvas asks while someone else is on the slate (about once a minute at most); the card's buttons and Ask
// Slatebox's run team.fromSlate. Tokens are counted by the registry's own limiter.
const { togetherCard, fromSlate } = CONSTANTS.methods.team
DDPRateLimiter.addRule({ type: 'method', name: togetherCard, connectionId: () => true }, 12, 60000)
DDPRateLimiter.addRule({ type: 'method', name: togetherCard, userId: () => true }, 30, 60000)
DDPRateLimiter.addRule({ type: 'method', name: fromSlate, connectionId: () => true }, 10, 60000)
DDPRateLimiter.addRule({ type: 'method', name: fromSlate, userId: () => true }, 20, 60000)
