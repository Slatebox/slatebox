// working-on.mjs with the server's slates, projects and pages: the team of the slate a request is about, and the one the
// page that asks shows.
import { Meteor } from 'meteor/meteor'
import { DDP } from 'meteor/ddp-client'
import { MongoInternals } from 'meteor/mongo'
import { check, Match } from 'meteor/check'
import { Projects, Slates } from '../../imports/api/common/models'
import { auditContext } from '../audit/recorder.mjs'
import { pageTeamOf } from '../metering/paying-team.mjs'
import { MEMBERSHIP_FIELDS } from './memberships.mjs'
import { keptTeam } from './own-team.mjs'
import { workingOn } from './working-on.mjs'

// The team each open page shows, by its connection: a page keeps its team until it loads again, whichever is current by now.
const shown = new Map()
Meteor.methods({
  // teamId: the team the page shows (common/page-team.js), or null. Only what it may pay with is read from it, and only
  // while the person is a member.
  'teams.pageShows'(teamId) {
    check(teamId, Match.Maybe(Match.OneOf(String, null)))
    const connection = this.connection
    if (!connection?.id || !this.userId || (teamId || '').length > 128) return false
    if (!shown.has(connection.id)) connection.onClose?.(() => shown.delete(connection.id))
    shown.set(connection.id, { userId: this.userId, teamId: teamId || null })
    return true
  },
})

// eslint-disable-next-line no-underscore-dangle
const pageConnection = () => DDP._CurrentMethodInvocation?.get?.()?.connection?.id ?? null

/** The team the page that asks shows: what its call said, else what the page said when it opened. undefined: neither. */
function shownFor(user, principal) {
  if (principal?.userId === user._id && String(principal.tokenId || '').startsWith('session:') && principal.teamId !== undefined) return principal.teamId || null
  const page = shown.get(pageConnection())
  return page?.userId === user._id ? page.teamId : undefined
}

const trashed = () => MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection('slateTrash')
const FIELDS = { fields: { orgId: 1, userId: 1, projectId: 1 } }
// one request asks several times (may they start, who pays, which connection answers): read once in a few seconds
const read = new WeakMap()
function thingOf(about) {
  if (!about) return null
  const kept = read.get(about)
  if (kept && kept.until > Date.now()) return kept.thing
  const thing = readThing(about)
  read.set(about, { thing, until: Date.now() + 5000 })
  thing.catch(() => read.delete(about))
  return thing
}
/** What the request is about, with its team: { orgId, userId }, or null (it is not saved yet, or gone). */
async function readThing(about) {
  if (about.orgId) return { orgId: about.orgId }
  const named = about.slateId ? { _id: about.slateId } : { shareId: about.shareId }
  // (one in the trash is still its team's: restoring it is a change there)
  const slate = about.projectId ? { projectId: about.projectId } : await Slates.findOneAsync(named, FIELDS)
    ?? await trashed().findOne(named, { projection: FIELDS.fields })
  if (!slate) return null
  if (slate.orgId || !slate.projectId) return slate
  // a slate with no team of its own, in a team's project: the project's
  const project = await Projects.findOneAsync({ _id: slate.projectId }, { fields: { orgId: 1, ownerId: 1 } })
  return project?.orgId ? { orgId: project.orgId } : about.projectId ? project && { userId: project.ownerId } : slate
}

/** What the running request is about, with its team: { orgId, userId }, or null. */
export const workedOn = () => thingOf(workingOn())

/** Who asks: shown, the team the page shows (undefined: it did not say); pinned, the team a token was made in, or null. */
export function askedFrom(user) {
  const principal = auditContext()?.principal
  const pinned = principal?.tokenId && !String(principal.tokenId).includes(':') ? principal.teamId || null : keptTeam(principal) ?? null
  return { shown: shownFor(user, principal), pinned }
}

/**
 * The teams whose rules hold for the request that is running: the slate's, for everybody who asks there, and the one the
 * asker's page shows. A page that names no team of theirs is held by the one they are in now (current). → [orgId]
 */
export async function rulingTeams(userId, current = null) {
  const slate = (await workedOn())?.orgId || null
  const user = userId ? await Meteor.users.findOneAsync({ _id: userId }, { fields: MEMBERSHIP_FIELDS }) : null
  return [slate, (user && pageTeamOf({ user, ...askedFrom(user) })) || current].filter(Boolean)
}
