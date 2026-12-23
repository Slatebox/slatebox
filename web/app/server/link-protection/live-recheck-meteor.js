// The Meteor side of live-recheck.mjs: what is open on a slate (comments, chat, agent runs, transcripts, the names beside
// comments, the agents on it) stops when something changes so that this person may no longer read it, or when its link's
// end date passes. The Share window's rows (slateAccess) stop when its person may no longer manage the sharing, and what is
// open of a project when they have no role in it.
import { Meteor } from 'meteor/meteor'
import { Permissions, ProjectAccess, Projects, SlateAccess, Slates } from '../../imports/api/common/models'
import { canEditSlate, canReadSlate, findSlate } from '../common/slate-access'
import { projectAccess } from '../projects/access-meteor'
import { VIEWER_FIELDS } from '../common/slate-people.mjs'
import { PERSON_FIELDS } from '../sharing/named-access.mjs'
import { linkOwnerFor } from '../sharing/link-owner'
import { createLiveRecheck, nextLinkEnd } from './live-recheck.mjs'
import { regularPass } from './regular-pass-meteor'

const only = (fields, name) => Object.keys(fields).every((key) => key === name)

/** Watches cursors together: said(event, id, fields) at each change after they are open. → { stop() } */
async function watchAll(cursors, said) {
  let open = false
  const on = (event) => (id, fields) => { if (open) said(event, id, fields) }
  const handles = await Promise.all(cursors.map((cursor) => cursor.observeChangesAsync({ added: on('added'), changed: on('changed'), removed: on('removed') })))
  open = true
  return { stop: () => handles.forEach((handle) => handle.stop()) }
}

/**
 * Sharing rows: one that names a person concerns only them, as it was and as it is now. One waiting for an address nobody
 * has signed in with yet (kind user, no userId) concerns nobody. Any other (a team's, a link's) may concern anyone.
 */
async function watchRows(cursor, tell) {
  const rows = new Map()
  let open = false
  const say = (row) => {
    if (!open || !row) return
    if (row.userId) tell({ when: 'now', who: row.userId })
    else if (row.kind !== 'user') tell({ when: 'soon' })
  }
  const handle = await cursor.observeChangesAsync({
    added(id, { userId, kind }) { rows.set(id, { userId, kind }); say(rows.get(id)) },
    changed(id, fields) {
      const was = rows.get(id)
      const is = { userId: 'userId' in fields ? fields.userId : was?.userId, kind: 'kind' in fields ? fields.kind : was?.kind }
      rows.set(id, is)
      say(was)
      if (is.userId !== was?.userId || is.kind !== was?.kind) say(is)
    },
    removed(id) { const was = rows.get(id); rows.delete(id); say(was) },
  })
  open = true
  return handle
}

const WATCHES = {
  // Each open canvas saves its slate often: only these fields are heard here.
  slate: (slateId, tell) => watchAll([Slates.find({ _id: slateId }, { fields: { sharingRevision: 1, userId: 1, projectId: 1, 'options.isPublic': 1, 'options.isUnlisted': 1, 'options.isPrivate': 1 } })], (event, id, fields) => {
    tell({ when: event === 'removed' ? 'now' : event === 'changed' && only(fields, 'sharingRevision') ? 'mark' : 'soon' })
  }),
  named: (slateId, tell) => watchRows(SlateAccess.find({ slateId }, { fields: { userId: 1, type: 1, orgId: 1, accessKey: 1, slateAccessPermissionId: 1, endedAt: 1 } }), tell), // bounded: one slate's sharing rows
  person: (userId, tell) => watchAll([
    Meteor.users.find({ _id: userId }, { fields: { ...PERSON_FIELDS, ...VIEWER_FIELDS, isMasterUser: 1 } }),
    Permissions.find({ userId }, { fields: { claimId: 1, orgId: 1 } }), // bounded: one person's claims
  ], () => tell({ when: 'now' })),
  project: (projectId, tell) => watchAll([Projects.find({ _id: projectId }, { fields: { ownerId: 1, orgId: 1, rootId: 1, lastTerm: 1, recipesPaused: 1, sharingRevision: 1 } })], (event, id, fields) => {
    tell({ when: event === 'changed' && only(fields, 'sharingRevision') ? 'later' : 'soon' })
  }),
  grants: (driveId, tell) => watchRows(ProjectAccess.find({ projectId: driveId }, { fields: { kind: 1, role: 1, userId: 1, orgId: 1, accessKey: 1 } }), tell), // bounded: a project's grants (projects/core.mjs grantsPerDrive)
  // What a person or a team has of projects: what is new there takes nothing away, unless it is a grant that says no.
  given: (userId, tell) => watchAll([
    ProjectAccess.find({ userId }, { fields: { role: 1, userId: 1 } }), // bounded: one person's grants
    Projects.find({ ownerId: userId, parentId: null }, { fields: { ownerId: 1 } }), // bounded: one person's projects
  ], (event, id, fields) => { if (event !== 'added' || fields.role === 'none') tell({ when: 'now' }) }),
  team: (orgId, tell) => watchAll([
    ProjectAccess.find({ kind: 'team', orgId }, { fields: { role: 1 } }), // bounded: one team's grants
    Projects.find({ orgId, parentId: null }, { fields: { ownerId: 1 } }), // bounded: one team's projects
  ], (event, id, fields) => { if (event !== 'added' || fields.role === 'none') tell({ when: 'soon' }) }),
}

const live = createLiveRecheck({
  open(key, tell) {
    const at = key.indexOf(':')
    return WATCHES[key.slice(0, at)](key.slice(at + 1), tell)
  },
  readSlate: (slateId) => findSlate({ slateId }),
  driveIdOf: async (projectId) => (await projectAccess.driveOf(projectId))?._id ?? null,
  teamOf: async (userId) => (await Meteor.users.findOneAsync({ _id: userId }, { fields: { orgId: 1 } }))?.orgId ?? null,
  nextEnd: async (slateId) => nextLinkEnd(await SlateAccess.find({ slateId, userId: null }, { fields: { guard: 1, userId: 1 } }).fetchAsync()),
  regular: regularPass,
  setTimer: (fn, ms) => Meteor.setTimeout(fn, ms),
  clearTimer: (handle) => { if (handle) Meteor.clearTimeout(handle) },
})

/** What is asked again on this server now (tests). */
export const recheckSize = () => live.size()

/**
 * Keeps sub (or, with end, a part of it) open only while ask answers want (live-recheck.mjs keep). Over once it was asked
 * after everything the answer rests on was watched: what changed while it was opened is not missed. → { leave() }
 */
export async function keepWhile(sub, { slateId, projectId, projectIds, name, ask, want, whole, end = () => sub.stop() }) {
  const kept = live.keep({ slateId, projectId, projectIds, userId: sub.userId || null, name, ask, want, whole, end })
  sub.onStop(kept.leave)
  await kept.ready
  return kept
}

/** Call from a publication that has just let sub read slate (the record findSlate answers). */
// architectureLink: the publication let a Living architecture slate's link in (canReadSlate's option).
export async function keepSlateReadable(sub, slate, { architectureLink = false } = {}) {
  if (!slate?._id) return
  const userId = sub.userId || null
  if (!architectureLink) { await keepWhile(sub, { slateId: slate._id, name: 'reads', ask: (now) => canReadSlate(userId, now) }); return }
  // in by its recipe's link alone: that rests on the recipe's own record, which marks no slate when it ends
  await keepWhile(sub, {
    slateId: slate._id,
    name: 'reads the drawing',
    async ask(now, unmarked) {
      const without = await canReadSlate(userId, now)
      const reads = without || await canReadSlate(userId, now, { architectureLink: true })
      unmarked(reads && !without)
      return reads
    },
  })
}

/** For what an editor is sent and a reader is not: sub stops when canEdit, as it was when it opened, is no longer so. */
export async function keepSlateEditing(sub, slate, canEdit) {
  if (!slate?._id || !sub.userId) return
  await keepWhile(sub, { slateId: slate._id, name: 'edits', ask: (now) => canEditSlate(sub.userId, now), want: canEdit })
}

/**
 * Whether sub's person may manage this slate's sharing (sharing/link-owner.js) and, while they may, a watch on it: sub
 * stops once they may not. The page asks again then, and is sent what it may have.
 */
export async function keepSlateManaged(sub, slateId) {
  const { userId } = sub
  if (!await linkOwnerFor(slateId, userId)) return false
  let ended = false
  sub.onStop(() => { ended = true })
  await keepWhile(sub, { slateId, name: 'manages', whole: true, ask: async () => Boolean(await linkOwnerFor(slateId, userId)) })
  return !ended
}

/** Keeps sub open while its person has a role in the project. roleFor(): the publication's own question. */
export async function keepProjectOpen(sub, projectId, roleFor) {
  await keepWhile(sub, { projectId, name: 'opens', ask: async () => Boolean(await roleFor()) })
}

/**
 * Keeps a list of projects open while its person may see every one of them. driveIds: the projects in it (a list with others
 * is another question). mayStill(): the publication's own question.
 */
export async function keepProjectList(sub, name, driveIds, mayStill) {
  await keepWhile(sub, { name: `${name} ${JSON.stringify(driveIds)}`, projectIds: driveIds, ask: async () => Boolean(await mayStill()) })
}

let followed = 0
/**
 * Follows sub's person on this slate: tell(account with VIEWER_FIELDS, or null) at once, and again whenever something is heard
 * of them or of the slate's sharing, and in the regular pass. → { stop() }, or null for someone with no account
 */
export async function followViewer(sub, slate, tell) {
  const { userId } = sub
  if (!userId) return null
  // each has its own question: every one of them is told
  const name = `follows ${followed += 1}`
  let asked = 0
  const { leave } = await keepWhile(sub, {
    slateId: slate._id, name, whole: true,
    async ask() {
      const mine = asked += 1
      const viewer = await Meteor.users.findOneAsync({ _id: userId }, { fields: VIEWER_FIELDS }) ?? null
      // one read that comes back after a later one says how it was, not how it is
      if (mine === asked) tell(viewer)
      return true
    },
  })
  return { stop: leave }
}
