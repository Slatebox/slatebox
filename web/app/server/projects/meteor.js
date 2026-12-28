// The Meteor side of projects: the core on the real collections, bound into the interface enterprise
// code already holds (host.mjs), the claim of address invitations at sign-in, and the 'projects'
// publication the sidebar and the project page read. Everything else is in core.mjs, tested without
// Meteor (scripts/project-core.test.mjs).
import { goesWithEndedClass, ofEndedClass } from '../sharing/ended-class-meteor'
import { keepClassMark, keepClassMarksIn } from '../classroom/outside-search-meteor.js'
import { Meteor } from 'meteor/meteor'
import { check, Match } from 'meteor/check'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import { Accounts } from 'meteor/accounts-base'
import { MongoInternals } from 'meteor/mongo'
import { Random } from 'meteor/random'
import AuthManager from '../../imports/api/common/AuthManager'
import CONSTANTS from '../../imports/api/common/constants'
import { Organizations, ProjectAccess, ProjectArrivals, ProjectReorgs, Projects, ProjectViewPrefs, Slates } from '../../imports/api/common/models'
import req from '../methods/ai/req'
import { runAIAction } from '../metering/context.mjs'
import { actionCeilingMicros, actionEstimateMicros } from '../metering/prices.mjs'
import { ORGANIZE_FEATURE, createProjectOrganizer } from './organize.mjs'
import { problem } from '../actions/errors.mjs'
import { refusalDetails } from '../metering/refusal-pay.mjs'
import { audit } from '../audit/recorder.mjs'
import { slateSaveCore } from '../slate-save'
import { deleteOwnedSlate, generateSlateShareId } from '../methods/slates'
import { projectAccess } from './access-meteor'
import { createProjectsCore, starterSweepHours } from './core.mjs'
import { SLATE_CHANGES_PUBLICATION, WATCHED_SLATE_FIELDS, createSlateChangesPublisher } from './slate-changes.mjs'
import { PROJECT_ROLE_PUBLICATION } from '../../imports/api/common/projectSlateChanges.mjs'
import { createLiveRolePublisher } from './live-role.mjs'
import { projectsHost } from './host.mjs'
import { verificationMailAvailable } from '../instance/mail'
import { singleton } from '../singleton'
import { keepProjectList } from '../link-protection/live-recheck-meteor'

const appOrigin = () => Meteor.settings.public?.baseUrl || Meteor.absoluteUrl()
const CLAIMS = { admin: CONSTANTS.claims.admin._id, canAddSlates: CONSTANTS.claims.canAddSlates._id }

export const projectsCore = createProjectsCore({
  stores: {
    projects: Projects.rawCollection(),
    projectAccess: ProjectAccess.rawCollection(),
    slates: Slates.rawCollection(),
    users: Meteor.users.rawCollection(),
    viewPrefs: ProjectViewPrefs.rawCollection(),
    arrivals: ProjectArrivals.rawCollection(),
    slateTrash: MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection('slateTrash'),
  },
  access: projectAccess,
  saveCore: slateSaveCore,
  audit,
  deleteOwnedSlate,
  keepClassMark,
  keepClassMarksIn,
  goesWithEndedClass,
  ofEndedClass,
  hooks: projectsHost.hooks,
  withTransaction: (action) =>
    MongoInternals.defaultRemoteCollectionDriver().mongo.client.withSession((session) => session.withTransaction(() => action(session))),
  hasClaim: (userId, claim, orgId) => AuthManager.userHasClaim(userId, [CLAIMS[claim]], undefined, { inTeam: orgId }),
  newId: () => Random.id(),
  // a link's key: 24 characters a person cannot guess (/p/<key>)
  generateKey: () => Random.id(24),
  generateShareId: generateSlateShareId,
  now: () => new Date(),
  appOrigin,
  teamName: async (orgId) => (await Organizations.findOneAsync({ _id: orgId }, { fields: { name: 1 } }))?.name || '',
  confirmsAddresses: () => verificationMailAvailable(),
})

projectsHost.bind(projectsCore)

const inTransaction = (action) =>
  MongoInternals.defaultRemoteCollectionDriver().mongo.client.withSession((session) => session.withTransaction(() => action(session)))

// Auto-organize with the agent (organize.mjs): one forced tool call on the feature project-organize,
// its model chosen in Admin → AI control (surface projects.organize), never named here; metered as an
// agent request. The person is named explicitly: agents, exec and HTTP calls run outside any method.
const organizeEstimateMicros = (units) => Math.min(actionCeilingMicros(ORGANIZE_FEATURE), actionEstimateMicros(ORGANIZE_FEATURE) * Math.max(1, Math.round(units) || 1))

export const projectOrganizer = createProjectOrganizer({
  core: projectsCore,
  stores: { reorgs: ProjectReorgs.rawCollection(), projects: Projects.rawCollection(), slates: Slates.rawCollection() },
  request: (options, principal) => req({ feature: ORGANIZE_FEATURE, ...options, allowPlainText: true, userId: principal?.userId, maxTokens: 12000 }),
  // The estimate grows with what the agent reads (organize.mjs fitBriefs: one unit per 24k characters of
  // slates, at most 4), within the feature's ceiling; self-host has no meter and shows no price.
  estimateMicros: (units) => (Meteor.settings.public?.metered === true ? organizeEstimateMicros(units) : null),
  // The meter's refusal (no free agent requests left, no credits) keeps its code and words, as a 402 every
  // surface shows as it is ("You've used today's 15 free agent requests. ...").
  run: async (fn, principal, { units = 1 } = {}) => {
    try {
      return await runAIAction({ feature: ORGANIZE_FEATURE, kind: 'ai', estimateMicros: organizeEstimateMicros(units), userId: principal.userId, allOrNothing: true }, fn)
    } catch (error) {
      if (error instanceof Meteor.Error && typeof error.error === 'string' && !Number.isInteger(error.status))
        throw problem(402, error.error, error.reason || 'The agent could not organize this project just now.', refusalDetails(error) ? { details: refusalDetails(error) } : undefined)
      throw error
    }
  },
  audit,
  withTransaction: inTransaction,
  newId: () => Random.id(),
  now: () => new Date(),
})

// Starter drives (core.mjs) still untouched past settings.projects.unusedStarterHours (24 by default) go, hourly.
// On one server (singleton): the others skip the hour.
Meteor.startup(() => {
  singleton('projects.starterSweep', 3600000, () => projectsCore.sweepStarters({ olderThanMs: starterSweepHours(Meteor.settings) * 3600000 })
    .then(({ deleted }) => { if (deleted) console.info(`[projects] ${deleted} unused starter project(s) removed`) }) // eslint-disable-line no-console
    .catch((error) => console.error('[projects] starter sweep', error?.message))) // eslint-disable-line no-console
})

// Someone invited to a project by address signs in with that address verified: the invitation
// becomes their grant. Never fails the sign-in.
Accounts.onLogin((attempt) => {
  const user = attempt?.user
  if (!user?._id || user.isAnonymous) return
  projectsCore.claimInvites(user).catch((error) => console.error('[projects] invitations', error?.message)) // eslint-disable-line no-console
})

// The sidebar's projects and the open project's folders: the drives the person has a role in, with
// every folder in them (a drive holds at most 500). Who has access is not published: managers read
// it through projects.access.
Meteor.publish(CONSTANTS.publications.projects, async function publishProjects() {
  if (!this.userId) return this.ready()
  const user = await Meteor.users.findOneAsync({ _id: this.userId }, { fields: { _id: 1, orgId: 1 } })
  if (!user) return this.ready()
  const ids = await projectAccess.readableDriveIds(user)
  await keepProjectList(this, 'all their projects', ids, async () => {
    const now = new Set(await projectAccess.readableDriveIds({ _id: this.userId }))
    return ids.every((id) => now.has(id))
  })
  return Projects.find({ rootId: { $in: ids } }, { fields: { name: 1, description: 1, color: 1, ownerId: 1, orgId: 1, rootId: 1, parentId: 1, depth: 1, lastSaved: 1, recipesPaused: 1 } })
})

// The open project page's slate list, kept live (slate-changes.mjs): a slate added, taken out, moved
// between folders or renamed by anyone re-lists the page. Only a counter is sent, never slates.
const publishSlateChanges = createSlateChangesPublisher({
  userOf: (userId) => Meteor.users.findOneAsync({ _id: userId }, { fields: { _id: 1, orgId: 1 } }),
  listableProjectIds: (user, projectId, options) => projectAccess.listableProjectIds(user, projectId, options),
  shutSlates: (user, projectIds, options) => projectAccess.shutSlates(user, projectIds, options),
  observe: (projectIds, callbacks) => Slates.find({ projectId: { $in: projectIds } }, { fields: WATCHED_SLATE_FIELDS }).observeChangesAsync(callbacks),
  setTimer: (fn, ms) => Meteor.setTimeout(fn, ms),
  clearTimer: (handle) => Meteor.clearTimeout(handle),
})
Meteor.publish(SLATE_CHANGES_PUBLICATION, function publishProjectSlateChanges(projectId, input) {
  return publishSlateChanges(this, projectId, input)
})

// The person's own role in the open project, kept live (live-role.mjs).
const publishLiveRole = createLiveRolePublisher({
  roleOf: async (userId, projectId, options) => {
    const user = await Meteor.users.findOneAsync({ _id: userId }, { fields: { _id: 1, orgId: 1, teams: 1 } })
    return user ? projectAccess.roleFor(user, projectId, options) : null
  },
  driveIdOf: async (projectId) => (await projectAccess.driveOf(projectId))?._id ?? null,
  observe: async ({ driveId, userId }, onChange) => {
    let started = false
    const heard = () => { if (started) onChange() }
    const each = { added: heard, changed: heard, removed: heard }
    const handles = await Promise.all([
      Projects.find({ _id: driveId }, { fields: { ownerId: 1, orgId: 1, lastTerm: 1 } }).observeChangesAsync(each),
      ProjectAccess.find({ projectId: driveId }, { fields: { role: 1, userId: 1, orgId: 1, accessKey: 1 } }).observeChangesAsync(each),
      Meteor.users.find({ _id: userId }, { fields: { orgId: 1, teams: 1 } }).observeChangesAsync(each),
    ])
    started = true
    return { stop: () => handles.forEach((one) => one.stop()) }
  },
})
Meteor.publish(PROJECT_ROLE_PUBLICATION, function publishProjectLiveRole(projectId, input) {
  return publishLiveRole(this, projectId, input)
})

// The link route (/p/<key>): which project the key opens, so the page can go there. A plain method:
// a person with no account may hold the link too.
Meteor.methods({
  async 'projects.openLink'(linkKey) {
    if (typeof linkKey !== 'string') return null
    return projectsCore.resolveLink(linkKey)
  },
  // Class projects that came to this person without the class, whose link is still open (core.mjs openLinks).
  async 'projects.openLinks'() {
    if (!this.userId) return []
    return projectsCore.openLinks({ kind: 'person', userId: this.userId })
  },
  // A project ({ projectId }) or a slate of one ({ shareId }) did not open for the caller: { address } when it opens once they
  // confirm theirs, else null (core.mjs waitsFor). Only ever about the caller.
  async 'projects.waitsFor'(what) {
    check(what, Match.OneOf({ projectId: String }, { shareId: String }))
    return this.userId ? projectsCore.waitsFor(this.userId, what) : null
  },
})
DDPRateLimiter.addRule({ type: 'method', name: 'projects.waitsFor', connectionId: () => true }, 30, 60000)
