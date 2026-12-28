// The Meteor side of live-recheck.mjs: what is open on a slate (comments, chat, agent runs, transcripts, the names beside
// comments, the agents on it) stops when something changes so that this person may no longer read it, or when its link's
// end date passes. The Share window's rows (slateAccess) stop when its person may no longer manage the sharing, and what is
// open of a project when they have no role in it. What changes on a slate is heard through this server's one change stream
// (slate-marks-meteor.js); a change whose notice was lost is found by the regular pass.
import { Meteor } from 'meteor/meteor'
import { MongoInternals } from 'meteor/mongo'
import { Permissions, ProjectAccess, Projects, SlateAccess, Slates } from '../../imports/api/common/models'
import { canEditSlate, canReadSlate, findSlate } from '../common/slate-access'
import { onlyKnown } from '../common/known-answer.mjs'
import { readAll, readOne } from '../common/known-read'
import { projectAccess } from '../projects/access-meteor'
import { createProjectPrints } from '../projects/project-prints.mjs'
import { VIEWER_FIELDS } from '../common/slate-people.mjs'
import { PERSON_FIELDS } from '../sharing/named-access.mjs'
import { linkOwnerFor } from '../sharing/link-owner'
import { createLiveRecheck, nextLinkEnd, slateStillReadable } from './live-recheck.mjs'
import { regularPass } from './regular-pass-meteor'
import { followSlate } from './slate-marks-meteor'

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
  // Where the slate is, whose it is, and its sharing: one listener on this server's change stream, whoever has it open. The
  // core has its own entry in the regular pass (pass: false).
  slate: (slateId, tell) => followSlate({ _id: slateId }, ['sharingRevision', 'userId', 'projectId', 'options.isPublic', 'options.isUnlisted', 'options.isPrivate'], ({ gone, names }) => {
    tell({ when: gone ? 'now' : names?.length && names.every((name) => name === 'sharingRevision') ? 'mark' : 'soon' })
  }, { pass: false }),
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

const roster = (name) => MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection(name)
const prints = createProjectPrints({
  projects: Projects.rawCollection(),
  projectAccess: ProjectAccess.rawCollection(),
  users: Meteor.users.rawCollection(),
  permissions: Permissions.rawCollection(),
  get identities() { return roster('rosterIdentities') },
  get classes() { return roster('rosterClasses') },
  get connections() { return roster('rosterConnections') },
  get organizations() { return roster('organizations') },
})

const live = createLiveRecheck({
  open(key, tell) {
    const at = key.indexOf(':')
    return WATCHES[key.slice(0, at)](key.slice(at + 1), tell)
  },
  readSlate: (slateId) => onlyKnown(() => findSlate({ slateId })),
  driveIdOf: async (projectId) => (await projectAccess.driveOf(projectId))?._id ?? null,
  teamOf: (userId) => onlyKnown(async () => (await readOne(Meteor.users, { _id: userId }, { orgId: 1 }))?.orgId ?? null),
  nextEnd: (slateId) => onlyKnown(async () => nextLinkEnd(await readAll(SlateAccess, { slateId, userId: null }, { guard: 1, userId: 1 }))),
  regular: regularPass,
  prints,
  // none of what the prints read
  answers: () => Slates.rawCollection().findOne({}, { projection: { _id: 1 } }),
  setTimer: (fn, ms) => Meteor.setTimeout(fn, ms),
  clearTimer: (handle) => { if (handle) Meteor.clearTimeout(handle) },
})

/** What is asked again on this server now (tests). */
export const recheckSize = () => live.size()

/**
 * Keeps sub (or, with end, a part of it) open only while ask answers want (live-recheck.mjs keep). Over once it was asked
 * after everything the answer rests on was watched: what changed while it was opened is not missed. A read that fails in ask
 * is a failure to it, never a no (common/known-answer.mjs). → { leave() }
 */
export async function keepWhile(sub, { slateId, projectId, teamId, projectIds, name, ask, want, whole, end = () => sub.stop() }) {
  const kept = live.keep({ slateId, projectId, teamId, projectIds, userId: sub.userId || null, name, ask: (...given) => onlyKnown(() => ask(...given)), want, whole, end })
  sub.onStop(kept.leave)
  await kept.ready
  return kept
}

// Who owns a slate that waits in the trash (null: it is not there). One that was reported waits there too, and is closed to its
// owner as well until somebody has looked at it (slate-reports).
const ownerInTrash = async (slateId) =>
  (await SlateAccess.rawDatabase().collection('slateTrash').findOne({ _id: slateId, checking: { $exists: false } }, { projection: { userId: 1 } }))?.userId ?? null

// A slate in the trash cannot be asked about. Its present owner keeps what they have open there, so that Delete and Restore
// need no reload; for anyone else the answer is no longer the one it was opened with. (slateStillReadable says the same)
const throughTrash = (sub, slateId, ask, want = true) => async (fresh, unmarked) => {
  if (fresh) return ask(fresh, unmarked)
  return sub.userId && await ownerInTrash(slateId) === sub.userId ? want : !want
}

// One name for each right asked, so that all a person has open by the same right is asked once: the function itself says
// which it is. One made for a single feed is asked for that feed alone, unless it is given a name.
const rights = new WeakMap()
let named = 0
function nameOf(right, how) {
  if (typeof right === 'function' && !rights.has(right)) rights.set(right, `may ${named += 1}`)
  return JSON.stringify([typeof right === 'function' ? rights.get(right) : right, how])
}
const allKnown = (options) => {
  const strange = Object.keys(options)
  if (strange.length) throw new TypeError(`What keeps a slate's feed open knows no ${strange.join(', ')}`)
}

/** Call from a publication that has just let sub read slate (the record findSlate answers). */
// architectureLink: the publication let a Living architecture slate's link in (canReadSlate's option).
// may: the right the publication asked for when it is more than reading: (userId, slate, how) => whether they still have it.
// name: what may is called, for one made anew for each feed that asks the same for all of them.
// projectKey, inPage: how the person came, as the publication asked with it (the key of a project's link, or that a page
// asks, so the project link they came by before counts). Every question is asked the same way. A project's link that is
// switched off, lowered or made new marks the project's slates, and the link and the visit are both in the print
// (common/relay-seat-prints.mjs), so neither needs a watch of its own; a visit that ends by its date shows there too.
// end: what ends, when it is a part of sub. An option this does not know is an error, never left out.
export async function keepSlateReadable(sub, slate, { architectureLink = false, projectKey = null, inPage = false, may = null, name = null, end, ...strange } = {}) {
  allKnown(strange)
  if (!slate?._id) return
  const how = { projectKey, inPage }
  const slateId = slate._id
  const ownerWhileTrashed = () => ownerInTrash(slateId)
  await keepWhile(sub, {
    slateId,
    name: nameOf(name ? `named ${name}` : may || (architectureLink ? 'reads the drawing' : 'reads'), how),
    end,
    // In by a Living architecture slate's link alone rests on its recipe's own record, which marks no slate and shows in no
    // print, so every regular pass must ask (recipe).
    ask: (fresh, unmarked) => slateStillReadable({
      sub,
      fresh,
      may: may && ((userId, record) => may(userId, record, how)),
      architectureLink,
      read: (record, options) => canReadSlate(sub.userId, record, { ...how, ...options }),
      ownerWhileTrashed,
      recipe: unmarked,
    }),
  })
}

/**
 * For a feed that reads its rows anew at each change and sends none to whoever may not read the slate: changed() when its
 * person's reading ends, also by what marks nothing (a link's end date, a link its recipe opened). It rests after that,
 * until again(). how: { projectKey, inPage } as the feed itself asks. → { again(), open(): whether it watches now }
 */
export function followReading(sub, slate, changed, how = {}) {
  let open = false
  let over = false
  sub.onStop(() => { over = true })
  return {
    open: () => open,
    async again() {
      if (open || over) return
      open = true
      await keepSlateReadable(sub, slate, { architectureLink: true, ...how, end() { open = false; if (!over) changed() } })
    },
  }
}

/**
 * For what an editor is sent and a reader is not: sub stops when canEdit, as it was when it opened, is no longer so.
 * projectKey, inPage: how the person came (keepSlateReadable).
 */
export async function keepSlateEditing(sub, slate, canEdit, { projectKey = null, inPage = false, ...strange } = {}) {
  allKnown(strange)
  if (!slate?._id || !sub.userId) return
  const came = { projectKey, inPage }
  const ask = throughTrash(sub, slate._id, (now) => canEditSlate(sub.userId, now, { projectKey, inPage }), canEdit)
  // the same question as keepSlateReadable's may: canEditSlate; a reader's is their own, as the trash answers it otherwise
  await keepWhile(sub, { slateId: slate._id, name: canEdit ? nameOf(canEditSlate, came) : nameOf('edits not', came), ask, want: canEdit })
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
  await keepWhile(sub, { slateId, name: 'manages', whole: true, ask: throughTrash(sub, slateId, async () => Boolean(await linkOwnerFor(slateId, userId))) })
  return !ended
}

/** Keeps sub open while its person has a role in the project. roleFor(): the publication's own question. */
export async function keepProjectOpen(sub, projectId, roleFor) {
  await keepWhile(sub, { projectId, name: 'opens', ask: async () => Boolean(await roleFor()) })
}

/**
 * Keeps what a whole team is sent (its people, claims, settings) open while orgId is the team its person is in, and, with
 * right, while they have it there too: right(userId, orgId) => the publication's own question, called name. want false: for a
 * feed that was refused, which ends once they have it, so the page asks again and is sent the list.
 */
export async function keepTeamOpen(sub, orgId, { name = 'is in', right = null, want = true } = {}) {
  const { userId } = sub
  await keepWhile(sub, {
    teamId: orgId,
    name,
    want,
    async ask() {
      const person = await readOne(Meteor.users, { _id: userId }, { orgId: 1 })
      return person?.orgId === orgId && (!right || Boolean(await right(userId, orgId)))
    },
  })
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
      const viewer = await readOne(Meteor.users, { _id: userId }, VIEWER_FIELDS) ?? null
      // one read that comes back after a later one says how it was, not how it is
      if (mine === asked) tell(viewer)
      return true
    },
  })
  return { stop: leave }
}
