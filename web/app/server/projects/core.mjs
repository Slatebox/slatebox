/* eslint-disable no-underscore-dangle */
// Projects: drives of slates that people create, nest folders in and share. All the logic is here,
// Meteor-free; the actions (server/actions/projects-*.mjs), the enterprise interface (api.mjs) and
// the Meteor hooks (meteor.js) are thin.
//
// A drive is a project whose rootId is its own _id; a folder is a project under it (parentId), at
// most MAX_FOLDER_DEPTH below. A slate sits in at most one (slate.projectId). Access is set on the
// drive (projectAccess rows) and folders inherit it. Putting a slate in a drive never changes who
// owns it: its owner keeps it in My slates, and its own sharing still works on top.
//
// stores: raw MongoDB driver collections (findOne, find().toArray(), insertOne, updateOne,
// updateMany, deleteOne, deleteMany, countDocuments), each call taking { session }:
//   projects, projectAccess, slates, users, and viewPrefs (projectViewPrefs: how each person lists
//   a project's slates; optional, a core without it answers the defaults), and arrivals (projectArrivals: who came by a
//   project's link, arrivals.mjs; optional)
// deps:
//   access            createProjectAccess(...) (project-access.mjs)
//   saveCore          the slate save core (create) for createSlate
//   audit             { record(entry) } (server/audit/recorder.mjs)
//   deleteOwnedSlate  (slate) => Promise   the Slates page's delete (methods/slates.js)
//   hooks             { deleted: [fn(projectId)], accessLost: [fn({ projectId, userId, orgId })],
//                       holds: [fn(driveId, projectIds) → boolean] (something else keeps the drive: a recipe that is on) }
//
// A starter drive (create's starter, code only): one code made on the person's way somewhere (the recipe
// install wizard's preview), not theirs to keep until they finish. It is left out of projects.list, kept
// (its marker taken off) once it holds anything or the way is finished (settleStarter), deleted when the
// way is left (discardStarter), and swept when still untouched past STARTER_SWEEP_HOURS (sweepStarters).
// Untouched means: its name as made, no description, no slate anywhere in it, no folder a person made,
// nobody else given access, no course steps, and nothing the holds hooks keep. Anything else keeps it.
//   withTransaction   (fn(session)) => Promise
//   hasClaim          (userId, claimId, orgId) => Promise<boolean>   team claims (admin, canAddSlates), while they are in that team
//   newId, generateKey (24 characters), generateShareId, now, appOrigin, teamName(orgId)
//   confirmsAddresses() → whether this server mails confirmations of an address (confirm-address/given.mjs)
import { standingIn } from '../teams/memberships.mjs'
import { createHash } from 'node:crypto'
import { problem } from '../actions/errors.mjs'
import {
  GRANTABLE_ROLES,
  LINK_ROLES,
  MAX_FOLDER_DEPTH,
  PROJECT_COLORS,
  PROJECT_DESCRIPTION_MAX,
  PROJECT_NAME_MAX,
  atLeast,
  projectCan,
} from '../../imports/api/common/project-roles.mjs'
import { privateSlateDocument } from '../private-slate-document.mjs'
import { checkPlacement, PROJECT_ID } from './place.mjs'
import { PROJECT_ITEM_FIELDS, PROJECT_ITEM_KINDS, projectItemKind } from '../../imports/api/common/project-items.mjs'
import { ENDED_CLASS_FULL, ENDED_CLASS_SHARING, WENT_WITH_CLASS } from '../sharing/ended-class.mjs'
import { sharingRefusal } from '../sharing/sharing-refusal.mjs'
import { forgetLeft } from './left-shares.mjs'
import { everyTeam } from '../teams/named-team.mjs'
import { isMemberOf } from '../teams/memberships.mjs'
import { confirmedOn, noneConfirmed, ownToConfirm } from '../confirm-address/given.mjs'
import { shownName } from '../../imports/api/common/person-name.mjs'
import { authorNameOf } from '../common/slate-authors.mjs'
import { wordsPattern } from '../../imports/api/common/search-fold.mjs'

/** How long a drive that changed teachers remembers the team-wide role it had (handOver). */
export const TEAM_GRANT_DAYS = 30
/** How long an untouched starter drive waits before the sweep deletes it (settings.projects.unusedStarterHours). */
export const STARTER_SWEEP_HOURS = 24
/** The sweep's hours from the server settings: a positive number, else STARTER_SWEEP_HOURS. */
export function starterSweepHours(settings) {
  const hours = Number(settings?.projects?.unusedStarterHours)
  return Number.isFinite(hours) && hours > 0 ? hours : STARTER_SWEEP_HOURS
}

export const PROJECT_LIMITS = Object.freeze({ drivesPerOwner: 200, foldersPerDrive: 500, grantsPerDrive: 500, listMax: 200, movesPerCall: 100, viewDrives: 200 })

// How a person lists a project's slates (the project page's view, sort and folder tree). The server
// keeps it per person, per project, and the last one chosen is the default for projects not yet set.
// path: a course's path of steps (the Course tab), where the project is a course
export const PROJECT_VIEWS = Object.freeze(['grid', 'list', 'large', 'path'])
export const PROJECT_SORTS = Object.freeze(['updated', 'name', 'created', 'owner'])
export const DEFAULT_PROJECT_VIEW = Object.freeze({ view: 'grid', sort: 'updated', dir: 'desc', tree: true, nested: false })
// A sort's field on a slate, and its direction when none is given.
export const SLATE_SORT_FIELDS = Object.freeze({ updated: 'lastSaved', name: 'options.name', created: 'created', owner: 'userId' })
// A person's name as lists show it: first and last name, else the start of their address.
export const personName = (user) => shownName(user) || user?.emails?.[0]?.address?.split('@')[0] || ''

/**
 * Slates sorted by their owner's name (A to Z, or Z to A), each owner's newest first: the "Owner" sort.
 * Owner ids are not names, so the owners in the selection are ranked by name and the slates sorted by
 * that rank (one aggregation where the store has one, else in memory).
 *   stores  { slates, users }   raw collections
 * → the page of slates (skip, limit), with projection's fields
 */
export async function slatesByOwnerName({ slates, users }, selector, { dir = 'asc', skip = 0, limit = 50, projection } = {}) {
  const owners = typeof slates.distinct === 'function'
    ? await slates.distinct('userId', selector)
    : [...new Set((await slates.find(selector, { projection: { userId: 1 } }).toArray()).map((row) => row.userId))]
  const people = await users.find({ _id: { $in: owners } }, { projection: { profile: 1, emails: 1 } }).toArray()
  const nameOf = new Map(people.map((user) => [user._id, personName(user).toLowerCase()]))
  const ranked = [...owners].sort((a, b) => (nameOf.get(a) || '\uffff').localeCompare(nameOf.get(b) || '\uffff') || String(a).localeCompare(String(b)))
  if (dir === 'desc') ranked.reverse()
  if (typeof slates.aggregate === 'function') {
    return slates.aggregate([
      { $match: selector },
      { $addFields: { ownerRank: { $indexOfArray: [ranked, '$userId'] } } },
      { $sort: { ownerRank: 1, lastSaved: -1, _id: 1 } },
      { $skip: skip },
      { $limit: limit },
      { $project: projection ? { ...projection } : { ownerRank: 0 } },
    ]).toArray()
  }
  const rank = new Map(ranked.map((id, i) => [id, i]))
  const rows = await slates.find(selector, { projection }).toArray()
  rows.sort((a, b) => rank.get(a.userId) - rank.get(b.userId) || new Date(b.lastSaved || 0) - new Date(a.lastSaved || 0) || String(a._id).localeCompare(String(b._id)))
  return rows.slice(skip, skip + limit)
}

export function slateSort(sort = 'updated', dir) {
  const key = PROJECT_SORTS.includes(sort) ? sort : 'updated'
  const way = dir === 'asc' || dir === 'desc' ? dir : key === 'name' || key === 'owner' ? 'asc' : 'desc'
  const order = way === 'asc' ? 1 : -1
  // ties keep a stable order: the newest first
  return { key, dir: way, sort: key === 'updated' ? { lastSaved: order, _id: 1 } : { [SLATE_SORT_FIELDS[key]]: order, lastSaved: -1, _id: 1 } }
}
/** A stored or asked-for view, with every field known (anything else falls back to the default). */
export function cleanView(input = {}, base = DEFAULT_PROJECT_VIEW) {
  const out = { ...DEFAULT_PROJECT_VIEW, ...base }
  if (PROJECT_VIEWS.includes(input?.view)) out.view = input.view
  if (PROJECT_SORTS.includes(input?.sort)) out.sort = input.sort
  if (input?.dir === 'asc' || input?.dir === 'desc') out.dir = input.dir
  if (typeof input?.tree === 'boolean') out.tree = input.tree
  if (typeof input?.nested === 'boolean') out.nested = input.nested
  return out
}
const EMAIL = /^[^\s@<>()[\],;:"]{1,64}@[^\s@<>()[\],;:"]{1,255}\.[A-Za-z]{2,}$/

const notFound = () => problem(404, 'not_found', 'Project not found or unavailable.')
const forbidden = (message) => problem(403, 'forbidden', message)
const invalid = (message) => problem(400, 'invalid_request', message)
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const hashOf = (text) => createHash('sha256').update(text).digest('hex').slice(0, 24)

export const accessIds = Object.freeze({
  link: (projectId) => `link_${projectId}`,
  user: (userId, projectId) => `user_${userId}_${projectId}`,
  team: (orgId, projectId) => `team_${orgId}_${projectId}`,
  // A person invited by an address with no account yet: claimed when they sign in with it verified.
  invite: (email, projectId) => `invite_${hashOf(email)}_${projectId}`,
})

const cleanName = (value, what = 'name') => {
  const name = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''
  if (!name || name.length > PROJECT_NAME_MAX) throw invalid(`Give the ${what} a name of 1 to ${PROJECT_NAME_MAX} characters.`)
  return name
}
const cleanDescription = (value) => {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string' || value.length > PROJECT_DESCRIPTION_MAX) throw invalid(`A description is at most ${PROJECT_DESCRIPTION_MAX} characters.`)
  return value.trim()
}
const cleanColor = (value) => {
  if (value === undefined || value === null) return null
  if (!Number.isInteger(value) || value < 0 || value >= PROJECT_COLORS) throw invalid(`color is a palette index from 0 to ${PROJECT_COLORS - 1}.`)
  return value
}
export const normalizeEmail = (value) => (typeof value === 'string' ? value.trim().toLowerCase() : '')

const isDrive = (project) => Boolean(project) && project.rootId === project._id

/** What a caller sees of a project. */
export function projectView(project, role, { appOrigin } = {}) {
  return {
    projectId: project._id,
    kind: isDrive(project) ? 'drive' : 'folder',
    driveId: project.rootId,
    parentId: project.parentId ?? null,
    depth: project.depth ?? 0,
    name: project.name,
    description: project.description || '',
    color: project.color ?? null,
    ownerId: project.ownerId,
    orgId: project.orgId ?? null,
    role,
    recipesPaused: Boolean(project.recipesPaused),
    created: project.created ? new Date(project.created).toISOString() : null,
    updated: project.lastSaved ? new Date(project.lastSaved).toISOString() : null,
    ...(appOrigin && { url: new URL(isDrive(project) ? `/projects/${project._id}` : `/projects/${project.rootId}/${project._id}`, appOrigin).href }),
  }
}

export function createProjectsCore({
  stores,
  access,
  saveCore = null,
  audit = { record: async () => null },
  deleteOwnedSlate = async () => {},
  // a slate about to leave its project, or to come into another (to), keeps what only its class told (classroom/outside-search-meteor.js keepClassMark)
  keepClassMark = async () => {},
  // the same for all of a project about to be deleted (its folders' ids), what is in the trash included
  keepClassMarksIn = async () => {},
  // whether a slate goes with a class its teacher ended, and whether a project is such a class's (sharing/ended-class.mjs)
  goesWithEndedClass = async () => false,
  ofEndedClass = async () => false,
  hooks = { deleted: [], accessLost: [], holds: [] },
  withTransaction = (fn) => fn(undefined),
  hasClaim = async () => false,
  newId,
  generateKey,
  generateShareId = null,
  now = () => new Date(),
  appOrigin = () => 'http://localhost:3000',
  teamName = async () => '',
  confirmsAddresses = () => false,
}) {
  const { projects, projectAccess, slates, users, viewPrefs = null, slateTrash = null, arrivals = null } = stores
  const record = (entry) => Promise.resolve(audit.record(entry)).catch(() => null)
  const target = (project) => ({ type: 'project', id: project._id, name: project.name })
  const orgOf = (project) => (project.orgId ? { orgId: project.orgId } : {})

  async function fire(list, ...args) {
    for (const fn of list || []) {
      try {
        await fn(...args)
      } catch (error) {
        console.error('[projects] hook failed', error?.message || error) // eslint-disable-line no-console
      }
    }
  }

  // Who calls: the account, and whether it is a token (an API token, a connected app, an agent or
  // a recipe), whose project role never uses a link and never a team admin's rights.
  async function caller(principal) {
    if (!principal?.userId) throw problem(401, 'unauthorized', 'Sign in to Slatebox to do this.')
    const user = await users.findOne({ _id: principal.userId }, { projection: { _id: 1, orgId: 1, isAnonymous: 1, profile: 1, emails: 1, classroom: 1 } })
    if (!user) throw notFound()
    // work that goes on by itself in a team's project (api.mjs inItsTeam): the person in that team, whichever they have open
    if (principal.inTeam) return { user: standingIn({ ...user, teams: (await users.findOne({ _id: user._id }, { projection: { teams: 1 } }))?.teams }, principal.inTeam), token: principal.kind === 'agent' }
    return { user, token: principal.kind === 'agent' }
  }
  const registered = (who) => {
    if (who.user.isAnonymous) throw problem(403, 'registration_required', 'Create an account to use projects.')
  }

  async function loadProject(projectId) {
    if (typeof projectId !== 'string' || !PROJECT_ID.test(projectId)) throw notFound()
    const project = await projects.findOne({ _id: projectId })
    if (!project) throw notFound()
    return project
  }

  const ARCHIVE_REFUSAL = 'This class is from a past term and is read-only. Copy it forward from Classes to keep working on it.'
  // The project, its drive and the caller's role in it; refuses when the role is below `need`
  // (a capability from project-roles.mjs). No role at all answers as if it did not exist.
  async function withRole(who, projectId, need, linkKey = null) {
    const project = await loadProject(projectId)
    const drive = isDrive(project) ? project : await projects.findOne({ _id: project.rootId })
    if (!drive) throw notFound()
    const role = await access.roleFor(who.user, drive._id, { token: who.token, linkKey: who.token ? null : linkKey })
    if (!role) throw notFound()
    if (need && !projectCan(role, need)) {
      if (drive.lastTerm === true) {
        // last term's class is a read-only archive (access.roleFor answers viewer): its owner may still delete it,
        // in the app, as a person; nothing else changes it
        if (need === 'deleteProject' && !who.token && drive.ownerId === who.user._id) return { project, drive, role: 'owner' }
        throw forbidden(ARCHIVE_REFUSAL)
      }
      throw forbidden(refusalWords[need] || 'Your role in this project does not allow that.')
    }
    return { project, drive, role }
  }
  const refusalWords = {
    createFolder: 'Only an editor of this project can make folders.',
    renameFolder: 'Only an editor of this project can rename folders.',
    moveFolder: 'Only a manager of this project can move folders.',
    renameProject: 'Only a manager of this project can rename it.',
    share: 'Only a manager of this project can share it.',
    pauseRecipes: 'Only a manager of this project can pause its recipes.',
    deleteProject: 'Only the owner can delete this project.',
    deleteEmptyFolder: 'Only a manager of this project can delete folders.',
    deleteFolderWithContents: 'Only the owner can delete a folder that holds slates or folders. Empty it first.',
  }

  // Every project under a drive (or under each of a list of drives), with the descendants of one of them.
  async function driveTree(driveId, session) {
    return projects.find({ rootId: Array.isArray(driveId) ? { $in: driveId } : driveId }, { projection: { _id: 1, parentId: 1, depth: 1, name: 1, rootId: 1, managedBy: 1 }, session }).toArray()
  }

  // How many slates sit directly in each project of a tree, and in it with everything below it.
  // One $group over the tree's ids where the store has aggregate (MongoDB), else one count each.
  // who: the person the numbers are for (listed).
  async function countsOf(tree, who, linkKey) {
    const ids = tree.map((row) => row._id)
    const theirs = await listed(who, ids, linkKey)
    const own = new Map()
    if (typeof slates.aggregate === 'function') {
      const rows = await slates.aggregate([{ $match: theirs }, { $group: { _id: '$projectId', n: { $sum: 1 } } }]).toArray()
      for (const row of rows) own.set(row._id, row.n)
    } else {
      for (const id of ids) own.set(id, await slates.countDocuments({ ...theirs, projectId: id }))
    }
    const children = new Map()
    for (const row of tree) if (row.parentId) children.set(row.parentId, [...(children.get(row.parentId) || []), row._id])
    const total = new Map()
    const sum = (id, seen = new Set()) => {
      if (total.has(id)) return total.get(id)
      if (seen.has(id)) return 0
      seen.add(id)
      const n = (own.get(id) || 0) + (children.get(id) || []).reduce((acc, child) => acc + sum(child, seen), 0)
      total.set(id, n)
      return n
    }
    for (const id of ids) sum(id)
    return { own, total }
  }
  function descendantsOf(tree, id) {
    const children = new Map()
    for (const row of tree) {
      if (!row.parentId) continue
      if (!children.has(row.parentId)) children.set(row.parentId, [])
      children.get(row.parentId).push(row)
    }
    const out = [id]
    for (let i = 0; i < out.length; i += 1) for (const child of children.get(out[i]) || []) out.push(child._id)
    return out
  }
  const subtreeHeight = (tree, id) => {
    const byParent = new Map()
    for (const row of tree) if (row.parentId) byParent.set(row.parentId, [...(byParent.get(row.parentId) || []), row._id])
    const height = (node) => Math.max(0, ...(byParent.get(node) || []).map((child) => 1 + height(child)))
    return height(id)
  }

  const folderIds = (projectId, options) => access.folderIds(projectId, options)

  const personOf = async (userId) => userId && await users.findOne({ _id: userId }, { projection: { profile: 1, emails: 1, isAnonymous: 1 } })
  async function nameOf(userId) {
    const user = await personOf(userId)
    if (!user) return ''
    return personName(user)
  }

  // managedBy (code only, never an action's input): a folder a recipe keeps, marked as it is made.
  // starter (code only): { kind } marks a new drive as a starter (see the top of this file).
  // inTeam(current) (code only): throws unless the new drive is asked for in this team (teams/named-team.mjs).
  async function create(principal, input = {}, { managedBy = null, starter = null, inTeam = everyTeam } = {}) {
    const who = await caller(principal)
    registered(who)
    inTeam(who.user.orgId)
    const name = cleanName(input.name, input.parentId ? 'folder' : 'project')
    const description = cleanDescription(input.description)
    const color = cleanColor(input.color)
    const at = now()
    if (input.parentId) {
      const { project: parent, drive, role } = await withRole(who, input.parentId, 'createFolder')
      const depth = (parent.depth || 0) + 1
      if (depth > MAX_FOLDER_DEPTH) throw invalid(`Folders go at most ${MAX_FOLDER_DEPTH} levels deep.`)
      if (await projects.countDocuments({ rootId: drive._id }) > PROJECT_LIMITS.foldersPerDrive) throw invalid(`A project holds at most ${PROJECT_LIMITS.foldersPerDrive} folders.`)
      const folder = {
        _id: newId(), ownerId: drive.ownerId, orgId: drive.orgId ?? null, rootId: drive._id, parentId: parent._id, depth,
        name, description, color, created: at, lastSaved: at, sharingRevision: 0, recipesPaused: false,
        ...(managedBy && { managedBy }),
      }
      await projects.insertOne(folder)
      await record({ action: 'project.folder_created', target: target(folder), ...orgOf(drive), details: { projectId: drive._id } })
      return projectView(folder, role, { appOrigin: appOrigin() })
    }
    if (await projects.countDocuments({ ownerId: who.user._id, parentId: null }) >= PROJECT_LIMITS.drivesPerOwner) throw invalid(`You can own at most ${PROJECT_LIMITS.drivesPerOwner} projects.`)
    const id = newId()
    const drive = {
      _id: id, ownerId: who.user._id, orgId: who.user.orgId || null, rootId: id, parentId: null, depth: 0,
      name, description, color, created: at, lastSaved: at, sharingRevision: 0, recipesPaused: false,
      ...(starter && { starter: { kind: String(starter.kind || 'starter').slice(0, 40), at, name } }),
    }
    await projects.insertOne(drive)
    await record({ action: 'project.created', target: target(drive), ...orgOf(drive) })
    return projectView(drive, 'owner', { appOrigin: appOrigin() })
  }

  async function get(principal, projectId, { linkKey = null } = {}) {
    const who = await caller(principal)
    const { project, drive, role } = await withRole(who, projectId, 'open', linkKey)
    // the project's page, opened with its link's key (arrivals.mjs)
    if (linkKey && !who.token) await access.arrive(who.user, drive._id, linkKey)
    const tree = await driveTree(drive._id)
    const counts = await countsOf(tree, who, linkKey)
    const byId = new Map(tree.map((row) => [row._id, row]))
    const path = []
    for (let at = project; at && at.parentId; at = byId.get(at.parentId)) path.unshift(at.parentId)
    const folders = tree.filter((row) => row.parentId === project._id).sort((a, b) => a.name.localeCompare(b.name))
    const slateCount = counts.own.get(project._id) || 0
    // Whether the project's link lets anyone in (its slates then are not private): never the key or its role.
    const link = (await grantsOf(drive._id)).find((row) => row.kind === 'link')
    return {
      ...projectView(project, role, { appOrigin: appOrigin() }),
      path: path.map((id) => ({ projectId: id, name: (byId.get(id) || drive).name })),
      folders: folders.map((row) => ({ projectId: row._id, name: row.name, depth: row.depth })),
      // every folder in the drive, so a page can draw the whole tree from one answer
      // with the slates directly in each (slateCount) and in it and its folders (totalCount), and
      // whether a recipe made it (managed: Living architecture's repository tree)
      driveFolders: tree.filter((row) => row._id !== drive._id).map((row) => ({
        projectId: row._id, parentId: row.parentId, name: row.name, depth: row.depth,
        slateCount: counts.own.get(row._id) || 0, totalCount: counts.total.get(row._id) || 0, managed: Boolean(row.managedBy),
      })),
      slateCount,
      totalCount: counts.total.get(project._id) || slateCount,
      // how this person lists the project's slates (projects.view.set)
      view: who.user.isAnonymous ? { ...DEFAULT_PROJECT_VIEW } : await viewFor(who.user._id, drive._id),
      // to someone outside the project's team (a shared project, or its link), never the start of their email address
      ownerName: drive.orgId && who.user.orgId === drive.orgId ? await nameOf(drive.ownerId) : authorNameOf(await personOf(drive.ownerId), who.user._id),
      sharedByLink: Boolean(link?.role && link.role !== 'none'),
      // a course (Slatebox Learn): its title, version and how many steps; learn.progress reads the rest
      course: drive.course ? { title: drive.course.title, version: drive.course.version || 0, steps: (drive.course.path || []).length } : null,
    }
  }

  async function list(principal, { parentId = null } = {}) {
    const who = await caller(principal)
    if (parentId) {
      const { drive, role } = await withRole(who, parentId, 'open')
      const rows = await projects.find({ rootId: drive._id, parentId }).toArray()
      return rows.sort((a, b) => a.name.localeCompare(b.name)).map((row) => projectView(row, role, { appOrigin: appOrigin() }))
    }
    const ids = await access.readableDriveIds(who.user)
    if (!ids.length) return []
    const drives = await projects.find({ _id: { $in: ids }, parentId: null }).toArray()
    const out = []
    for (const drive of drives) {
      // a starter still untouched is not listed; one that holds something now is kept and listed
      if (drive.starter) {
        if (await untouchedStarter(drive)) continue
        await settleStarter(drive._id)
      }
      const role = await access.roleFor(who.user, drive._id, { token: who.token })
      if (role) out.push(projectView(drive, role, { appOrigin: appOrigin() }))
    }
    // Owned first, then shared, each by name.
    return out.sort((a, b) => Number(b.role === 'owner') - Number(a.role === 'owner') || a.name.localeCompare(b.name)).slice(0, PROJECT_LIMITS.listMax)
  }

  async function update(principal, projectId, patch = {}) {
    const who = await caller(principal)
    const { project } = await withRole(who, projectId, 'open')
    const drive = isDrive(project)
    const set = {}
    if (patch.name !== undefined) set.name = cleanName(patch.name, drive ? 'project' : 'folder')
    if (patch.description !== undefined) set.description = cleanDescription(patch.description)
    if (patch.color !== undefined) set.color = cleanColor(patch.color)
    const moving = patch.parentId !== undefined && patch.parentId !== project.parentId
    if (moving && drive) throw invalid('A project is not moved into another. Move its slates instead.')
    const pausing = patch.recipesPaused !== undefined && Boolean(patch.recipesPaused) !== Boolean(project.recipesPaused)
    if (patch.recipesPaused !== undefined && !drive) throw invalid('Recipes are paused for the whole project, not one folder.')
    const needs = []
    if (Object.keys(set).length) needs.push(drive ? 'renameProject' : 'renameFolder')
    if (moving) needs.push('moveFolder')
    if (pausing) needs.push('pauseRecipes')
    if (!needs.length && patch.recipesPaused === undefined) throw invalid('Say what to change: name, description, color, parentId or recipesPaused.')
    let role = null
    for (const need of needs.length ? needs : ['open']) ({ role } = await withRole(who, projectId, need))
    if (pausing) set.recipesPaused = Boolean(patch.recipesPaused)
    if (moving) {
      if (!patch.parentId) throw invalid('A folder stays in its project: give it a parent folder or the project.')
      const parent = await loadProject(patch.parentId)
      if (parent.rootId !== project.rootId) {
        await withRole(who, patch.parentId, 'open')
        throw invalid('A folder moves only within its own project.')
      }
      const tree = await driveTree(project.rootId)
      if (descendantsOf(tree, project._id).includes(parent._id)) throw invalid('A folder cannot go inside itself.')
      const depth = (parent.depth || 0) + 1
      const height = subtreeHeight(tree, project._id)
      if (depth + height > MAX_FOLDER_DEPTH) throw invalid(`Folders go at most ${MAX_FOLDER_DEPTH} levels deep.`)
      set.parentId = parent._id
      set.depth = depth
      // its folders move down or up with it
      const shift = depth - (project.depth || 0)
      if (shift) {
        const below = descendantsOf(tree, project._id).slice(1)
        for (const id of below) {
          const row = tree.find((item) => item._id === id)
          await projects.updateOne({ _id: id }, { $set: { depth: (row.depth || 0) + shift } })
        }
      }
    }
    set.lastSaved = now()
    await projects.updateOne({ _id: project._id }, { $set: set })
    const after = { ...project, ...set }
    if (set.name !== undefined && set.name !== project.name)
      await record({ action: 'project.renamed', target: target(after), ...orgOf(project), details: { from: project.name, to: set.name } })
    if (pausing) await record({ action: 'project.recipes_paused', target: target(after), ...orgOf(project), details: { mode: set.recipesPaused ? 'paused' : 'resumed' } })
    return projectView(after, role, { appOrigin: appOrigin() })
  }

  // What deleting a drive does: the slates its owner owns are deleted; everyone else's go back to them.
  async function driveDeletion(drive) {
    const ids = (await driveTree(drive._id)).map((row) => row._id)
    const inside = await slates.find({ projectId: { $in: ids } }, { projection: { _id: 1, shareId: 1, userId: 1, heldOwnerId: 1, orgId: 1, options: 1, 'creative.model.kind': 1 } }).toArray()
    // a slate held for the drive's owner while they are off a school's roster (roster/held-slates.mjs) is theirs: it goes
    // with the drive, as theirs does (to the trash, owned by whoever held it, where they have no door either)
    const ownersOf = (slate) => slate.userId === drive.ownerId || (Boolean(slate.heldOwnerId) && slate.heldOwnerId === drive.ownerId)
    const own = inside.filter(ownersOf)
    const others = inside.filter((slate) => !ownersOf(slate))
    return { ids, own, others }
  }

  async function deleteDrive(drive) {
    const { ids, own, others } = await driveDeletion(drive)
    await keepClassMarksIn(ids)
    // The owner's slates first, each by the Slates page's delete (its sharing, comments and log entry).
    for (const slate of own) await deleteOwnedSlate(slate)
    await withTransaction(async (session) => {
      if (others.length) await slates.updateMany({ projectId: { $in: ids } }, { $set: { projectId: null }, $inc: { sharingRevision: 1 } }, { session })
      await projectAccess.deleteMany({ projectId: drive._id }, { session })
      await arrivals?.deleteMany({ projectId: drive._id }, { session })
      await projects.deleteMany({ rootId: drive._id }, { session })
    })
    await fire(hooks.deleted, drive._id)
    return { deletedSlates: own.length, returnedSlates: others.length }
  }

  // Whether a starter drive is still as code made it (the top of this file): only such a drive is ever
  // discarded or swept. A hook that fails counts as holding it.
  async function untouchedStarter(drive) {
    if (!drive?.starter || !isDrive(drive)) return false
    if (drive.name !== drive.starter.name || drive.description) return false
    if (drive.course?.path?.length) return false
    const tree = await driveTree(drive._id)
    if (tree.some((row) => row._id !== drive._id && !row.managedBy)) return false
    const ids = tree.map((row) => row._id)
    if (await slates.countDocuments({ projectId: { $in: ids } })) return false
    if (await projectAccess.countDocuments({ projectId: drive._id })) return false
    for (const fn of hooks.holds || []) {
      const held = await Promise.resolve().then(() => fn(drive._id, ids)).catch(() => true)
      if (held) return false
    }
    return true
  }

  // A starter drive goes (discarded or swept), never by deleteDrive: no slate is ever deleted here. The drive goes
  // only while it is still a starter (two pods' sweeps, Turn on's settle and Cancel can race for it: one wins, the
  // hooks fire once); a slate that landed in it after untouchedStarter looked goes back to its person's slates.
  // → whether it went
  async function dropStarter(drive) {
    const gone = await projects.deleteOne({ _id: drive._id, rootId: drive._id, starter: { $exists: true } })
    if (!gone?.deletedCount) return false
    const ids = [drive._id, ...(await driveTree(drive._id)).map((row) => row._id)]
    await withTransaction(async (session) => {
      await projects.deleteMany({ rootId: drive._id }, { session })
      await projectAccess.deleteMany({ projectId: drive._id }, { session })
      await slates.updateMany({ projectId: { $in: ids } }, { $set: { projectId: null }, $inc: { sharingRevision: 1 } }, { session })
    })
    await fire(hooks.deleted, drive._id)
    return true
  }

  /** A starter drive is the person's now (its way finished, or something put in it): its marker goes. */
  async function settleStarter(projectId) {
    if (typeof projectId !== 'string') return false
    const out = await projects.updateOne({ _id: projectId, rootId: projectId, starter: { $exists: true } }, { $unset: { starter: '' } })
    return Boolean(out?.modifiedCount ?? out?.matchedCount)
  }

  /**
   * The way a starter was made for is left (the wizard cancelled): the drive goes now, only while it is
   * its caller's own, still a starter and untouched. → { deleted } (false: it was kept, or not there).
   */
  async function discardStarter(principal, projectId) {
    const who = await caller(principal)
    const drive = typeof projectId === 'string' && PROJECT_ID.test(projectId) ? await projects.findOne({ _id: projectId }) : null
    if (!drive || drive.ownerId !== who.user._id || !(await untouchedStarter(drive))) return { deleted: false }
    if (!(await dropStarter(drive))) return { deleted: false }
    await record({ action: 'project.deleted', target: target(drive), ...orgOf(drive), details: { count: 0, reason: `unused ${drive.starter.kind}` } })
    return { deleted: true }
  }

  /**
   * Every starter drive made more than olderThanMs ago: deleted when still untouched, else kept (settled).
   * Runs hourly (meteor.js). → { deleted, kept }
   */
  async function sweepStarters({ olderThanMs = STARTER_SWEEP_HOURS * 3600000, limit = 200 } = {}) {
    const cutoff = new Date(now().getTime() - olderThanMs)
    const rows = await projects.find({ parentId: null, starter: { $exists: true }, 'starter.at': { $lt: cutoff } }, { limit }).toArray()
    let deleted = 0
    let kept = 0
    for (const drive of rows) {
      if (!isDrive(drive)) continue
      if (await untouchedStarter(drive)) {
        if (!(await dropStarter(drive))) continue
        await record({ action: 'project.deleted', target: target(drive), ...orgOf(drive), actor: { kind: 'system' }, details: { count: 0, reason: `unused ${drive.starter.kind}` } })
        deleted += 1
      } else {
        await settleStarter(drive._id)
        kept += 1
      }
    }
    return { deleted, kept }
  }

  // onlyIfEmpty: delete a folder only while it is empty, else refuse (never move its contents).
  async function remove(principal, projectId, { moveContentsTo = null, preview = false, onlyIfEmpty = false } = {}) {
    const who = await caller(principal)
    const project = await loadProject(projectId)
    if (isDrive(project)) {
      const { drive } = await withRole(who, projectId, 'deleteProject')
      if (preview) {
        const { ids, own, others } = await driveDeletion(drive)
        return { projectId, deleted: false, folders: ids.length - 1, deletedSlates: own.length, returnedSlates: others.length }
      }
      const counts = await deleteDrive(drive)
      await record({ action: 'project.deleted', target: target(drive), ...orgOf(drive), details: { count: counts.deletedSlates } })
      return { projectId, deleted: true, folders: 0, ...counts }
    }
    // A folder: empty, or its contents move to moveContentsTo (its parent by default).
    const tree = await driveTree(project.rootId)
    const childFolders = tree.filter((row) => row.parentId === project._id)
    const childSlates = await slates.countDocuments({ projectId: project._id })
    const empty = !childFolders.length && !childSlates
    if (onlyIfEmpty && !empty) throw problem(409, 'folder_not_empty', 'That folder holds slates or folders now.')
    await withRole(who, projectId, empty ? 'deleteEmptyFolder' : 'deleteFolderWithContents')
    let destination = project.parentId
    if (!empty && moveContentsTo) {
      const into = await loadProject(moveContentsTo)
      if (into.rootId !== project.rootId) throw invalid('Contents move only within the same project.')
      if (descendantsOf(tree, project._id).includes(into._id)) throw invalid('Contents cannot move into the folder being deleted.')
      destination = into._id
    }
    if (preview) return { projectId, deleted: false, folders: childFolders.length, deletedSlates: 0, returnedSlates: 0, movedSlates: childSlates }
    if (!empty) {
      const into = tree.find((row) => row._id === destination) || (await projects.findOne({ _id: destination }))
      const depth = (into?.depth || 0) + 1
      for (const child of childFolders) {
        if (depth + subtreeHeight(tree, child._id) > MAX_FOLDER_DEPTH) throw invalid(`Moving these folders would nest them more than ${MAX_FOLDER_DEPTH} levels deep.`)
      }
      await withTransaction(async (session) => {
        await slates.updateMany({ projectId: project._id }, { $set: { projectId: destination } }, { session })
        for (const child of childFolders) {
          const shift = depth - (child.depth || 0)
          await projects.updateOne({ _id: child._id }, { $set: { parentId: destination, depth } }, { session })
          for (const id of descendantsOf(tree, child._id).slice(1)) {
            const row = tree.find((item) => item._id === id)
            await projects.updateOne({ _id: id }, { $set: { depth: (row.depth || 0) + shift } }, { session })
          }
        }
        await projects.deleteOne({ _id: project._id }, { session })
      })
    } else {
      await projects.deleteOne({ _id: project._id })
      // Something put into it between the count and the delete goes to its parent, never nowhere: a
      // slate whose folder is gone would drop out of every list.
      await slates.updateMany({ projectId: project._id }, { $set: { projectId: project.parentId } })
      const late = await projects.find({ parentId: project._id }, { projection: { _id: 1 } }).toArray()
      for (const child of late) {
        for (const id of descendantsOf(await driveTree(project.rootId), child._id)) await projects.updateOne({ _id: id }, { $inc: { depth: -1 } })
        await projects.updateOne({ _id: child._id }, { $set: { parentId: project.parentId } })
      }
    }
    await record({ action: 'project.folder_deleted', target: target(project), ...orgOf(project), details: { projectId: project.rootId, count: childSlates } })
    return { projectId, deleted: true, folders: childFolders.length, deletedSlates: 0, returnedSlates: 0, movedSlates: childSlates }
  }

  // The slates of these projects that who may open: the ones they may not are in no list of theirs (project-access.mjs shutSlates).
  async function listed(who, ids, linkKey = null) {
    const shut = await access.shutSlates(who.user, ids, { token: who.token, linkKey: who.token ? null : linkKey, inPage: !who.token })
    return { projectId: { $in: ids }, ...(shut.length && { _id: { $nin: shut } }) }
  }

  // linkKey: a drive link's key (/p/<key>): its holder lists the drive's slates at the link's role,
  // as projects.get opens the drive for them (never for a token).
  // sort: updated (the default, newest first), name, created or owner; dir asc or desc.
  async function listSlates(principal, projectId, { nested = true, limit = 50, q, linkKey = null, sort = 'updated', dir } = {}) {
    const who = await caller(principal)
    await withRole(who, projectId, 'open', linkKey)
    const ids = await folderIds(projectId, { nested })
    const selector = await listed(who, ids, linkKey)
    if (q) selector['options.name'] = wordsPattern(q)
    const order = slateSort(sort, dir)
    const projection = { _id: 1, shareId: 1, userId: 1, lastSaved: 1, created: 1, projectId: 1, 'options.name': 1, 'options.description': 1, 'options.isPublic': 1, 'options.isUnlisted': 1 }
    if (order.key === 'owner') return slatesByOwnerName({ slates, users }, selector, { dir: order.dir, limit: Math.min(Math.max(limit, 1), 100), projection })
    const rows = await slates.find(selector, {
      projection,
      sort: order.sort,
      ...(order.key === 'name' && { collation: { locale: 'en', strength: 2 } }),
      limit: Math.min(Math.max(limit, 1), 100),
    }).toArray()
    return rows
  }

  // What a project holds, newest first, each with its kind (project-items.mjs: a slate, an infographic, a smart
  // component or a presentation): for anyone with a role in it, as listSlates. kind: that kind only, among the
  // newest ITEMS_SCANNED slates.
  const ITEMS_SCANNED = 500
  async function listItems(principal, projectId, { kind = null, nested = true, limit = 50, linkKey = null } = {}) {
    const who = await caller(principal)
    await withRole(who, projectId, 'open', linkKey)
    if (kind !== null && !PROJECT_ITEM_KINDS.includes(kind)) throw invalid(`kind is one of ${PROJECT_ITEM_KINDS.join(', ')}.`)
    const ids = await folderIds(projectId, { nested })
    const most = Math.min(Math.max(limit, 1), 100)
    const rows = await slates.find(await listed(who, ids, linkKey), {
      projection: { _id: 1, shareId: 1, userId: 1, lastSaved: 1, projectId: 1, 'options.name': 1, ...PROJECT_ITEM_FIELDS },
      sort: { lastSaved: -1 },
      limit: kind ? ITEMS_SCANNED : most,
    }).toArray()
    return rows.map((row) => ({ ...row, kind: projectItemKind(row) })).filter((row) => !kind || row.kind === kind).slice(0, most)
  }

  const movedEntry = (slate, from, to, fromDrive, toDrive) => ({
    action: 'project.slate_moved',
    target: { type: 'slate', id: slate.shareId, name: slate.options?.name || 'Untitled slate' },
    slateId: slate.shareId,
    ...((toDrive || fromDrive)?.orgId && { orgId: (toDrive || fromDrive).orgId }),
    details: {
      projectId: from || 'none',
      targetProjectId: to || 'none',
      mode: !to ? 'out of its project' : !from ? 'into a project' : fromDrive && toDrive && fromDrive._id === toDrive._id ? 'to another folder' : 'to another project',
    },
  })

  // Tidy a project: move up to 100 slates between its folders (and the project itself) in one go.
  // Every slate and every place it goes are in the project `projectId` belongs to: putting a slate in
  // a project, or taking one out, changes who can open it and goes through moveSlate. Each move
  // follows moveSlate's rule within a project (an editor moves their own slates, a manager anyone's).
  // All or nothing: one refused move refuses them all, with each refused slate's code
  // (details.refused). A move naming `from` (the Undo of a move) is made only if the slate is still
  // there. A slate already where it goes is not moved (moved false).
  async function moveSlates(principal, projectId, moves) {
    const who = await caller(principal)
    registered(who)
    const { drive, role } = await withRole(who, projectId, 'open')
    if (!Array.isArray(moves) || !moves.length || moves.length > PROJECT_LIMITS.movesPerCall)
      throw invalid(`Move 1 to ${PROJECT_LIMITS.movesPerCall} slates at a time.`)
    const tree = await driveTree(drive._id)
    const inDrive = new Set(tree.map((row) => row._id))
    const shareIds = moves.map((move) => move?.shareId)
    if (shareIds.some((id) => typeof id !== 'string' || !id)) throw invalid('Each move names a slate (shareId).')
    if (new Set(shareIds).size !== shareIds.length) throw invalid('Each slate is moved once.')
    const found = await slates.find({ shareId: { $in: shareIds } }, { projection: { _id: 1, shareId: 1, userId: 1, orgId: 1, projectId: 1, 'options.name': 1 } }).toArray()
    const byShare = new Map(found.map((slate) => [slate.shareId, slate]))
    const plan = []
    const refused = []
    for (const move of moves) {
      const slate = byShare.get(move.shareId)
      const to = move.projectId
      const isOwner = slate?.userId === who.user._id
      // a slate outside this project, or one the caller cannot see: not here
      if (!slate || !inDrive.has(slate.projectId)) { refused.push({ shareId: move.shareId, code: 'not_found' }); continue }
      if (typeof to !== 'string' || !inDrive.has(to)) { refused.push({ shareId: move.shareId, code: 'outside_project' }); continue }
      if (move.from !== undefined && (move.from || null) !== (slate.projectId || null)) { refused.push({ shareId: move.shareId, code: 'slate_changed' }); continue }
      const allowed = isOwner ? projectCan(role, 'moveOwnSlates') : projectCan(role, 'moveAnySlateWithin')
      if (!allowed) { refused.push({ shareId: move.shareId, code: 'forbidden' }); continue }
      plan.push({ slate, from: slate.projectId, to })
    }
    if (refused.length) {
      const codes = new Set(refused.map((item) => item.code))
      const [status, code, words] = codes.has('forbidden')
        ? [403, 'forbidden', 'Only a slate\'s owner (an editor of the project), or a manager of the project, can move it. Nothing was moved.']
        : codes.has('slate_changed')
          ? [409, 'slate_changed', 'Some slates moved while this was asked. Nothing was moved; read the project again.']
          : codes.has('outside_project')
            ? [400, 'invalid_request', 'Each slate goes to a folder of this project, or the project itself. Nothing was moved.']
            : [404, 'not_found', 'Some slates are not in this project. Nothing was moved.']
      throw problem(status, code, words, { details: { refused } })
    }
    const moving = plan.filter((item) => item.from !== item.to)
    if (moving.length) {
      await withTransaction(async (session) => {
        for (const item of moving) {
          const result = await slates.updateOne({ _id: item.slate._id, projectId: item.from }, { $set: { projectId: item.to }, $inc: { sharingRevision: 1 } }, { session })
          if (result && result.matchedCount === 0)
            throw problem(409, 'slate_changed', 'Some slates moved while this was asked. Nothing was moved; read the project again.', { details: { refused: [{ shareId: item.slate.shareId, code: 'slate_changed' }] } })
        }
      })
      for (const item of moving) await record(movedEntry(item.slate, item.from, item.to, drive, drive))
    }
    return {
      projectId: drive._id,
      moved: moving.length,
      slates: plan.map((item) => ({ shareId: item.slate.shareId, from: item.from, projectId: item.to, moved: item.from !== item.to })),
    }
  }

  // A slate its owner deletes from a project (a recipe's, as the account it runs for: a slate it no
  // longer keeps): the Slates page's delete (to the trash, restorable for 30 days). Only the slate's
  // owner, while an editor of its drive; anyone else does not learn it exists.
  async function deleteOwnSlate(principal, shareId) {
    const who = await caller(principal)
    registered(who)
    const slate = typeof shareId === 'string' && shareId ? await slates.findOne({ shareId }, { projection: { _id: 1, shareId: 1, userId: 1, orgId: 1, projectId: 1, options: 1, 'creative.model.kind': 1 } }) : null
    if (!slate || slate.userId !== who.user._id) throw problem(404, 'not_found', 'Slate not found or unavailable.')
    const drive = slate.projectId ? await access.driveOf(slate.projectId) : null
    const role = drive ? await access.roleFor(who.user, drive._id, { token: who.token }) : null
    if (slate.projectId && !atLeast(role, 'editor')) throw problem(404, 'not_found', 'Slate not found or unavailable.')
    const out = await deleteOwnedSlate(slate)
    return { deleted: Boolean(out?.deleted ?? true) }
  }

  // The steps of the drive's course (Slatebox Learn) a slate is: a slate leaving the drive leaves the course.
  async function courseStepsOf(drive, slateId) {
    if (!drive) return { course: null, steps: [] }
    const course = (await projects.findOne({ _id: drive._id }, { projection: { course: 1 } }))?.course || null
    return { course, steps: (course?.path || []).filter((step) => step.slateId === slateId) }
  }
  // Take a slate's steps out of the drive's course (and any drill-in under them comes up a level), on its revision.
  async function removeCourseSteps(driveId, slateId) {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const course = (await projects.findOne({ _id: driveId }, { projection: { course: 1 } }))?.course
      if (!course?.path?.some((step) => step.slateId === slateId)) return 0
      const gone = new Set(course.path.filter((step) => step.slateId === slateId).map((step) => step.stepId))
      const path = course.path.filter((step) => !gone.has(step.stepId)).map((step) => {
        if (!gone.has(step.parentStepId)) return step
        const { parentStepId: _up, ...rest } = step
        return rest
      })
      const result = await projects.updateOne({ _id: driveId, 'course.rev': course.rev ?? 0 }, { $set: { 'course.path': path, 'course.rev': (course.rev ?? 0) + 1 } })
      if (result.matchedCount) return gone.size
    }
    return 0
  }

  async function moveSlate(principal, shareId, toProjectId, { removeCourseStep = false } = {}) {
    const who = await caller(principal)
    registered(who)
    if (typeof shareId !== 'string' || !shareId) throw problem(404, 'not_found', 'Slate not found or unavailable.')
    const slate = await slates.findOne({ shareId }, { projection: { _id: 1, shareId: 1, userId: 1, orgId: 1, projectId: 1, 'options.name': 1 } })
    if (!slate) throw problem(404, 'not_found', 'Slate not found or unavailable.')
    const from = slate.projectId || null
    const to = toProjectId || null
    const isOwner = slate.userId === who.user._id
    const fromDrive = from ? await access.driveOf(from) : null
    const fromRole = fromDrive ? await access.roleFor(who.user, fromDrive._id, { token: who.token }) : null
    // Someone who neither owns the slate nor holds a role in its drive does not learn it exists.
    if (!isOwner && !fromRole) throw problem(404, 'not_found', 'Slate not found or unavailable.')
    if (from === to) return { shareId, projectId: to, moved: false }
    let toDrive = null
    let toRole = null
    if (to) {
      await loadProject(to)
      toDrive = await access.driveOf(to)
      toRole = toDrive ? await access.roleFor(who.user, toDrive._id, { token: who.token }) : null
      if (!toRole) throw notFound()
    }
    const sameDrive = Boolean(fromDrive && toDrive && fromDrive._id === toDrive._id)
    let allowed
    if (isOwner) {
      // The owner takes their slate out of any drive; into one they need to be an editor of it, and
      // from one drive to another an editor of both.
      allowed = !to || (atLeast(toRole, 'editor') && (!fromDrive || sameDrive || atLeast(fromRole, 'editor')))
    } else {
      // A manager tidies their drive: moves any slate within it, or gives it back to its owner.
      allowed = projectCan(fromRole, 'moveAnySlateWithin') && (!to || sameDrive)
    }
    if (!allowed) {
      throw forbidden(isOwner
        ? 'You need to be an editor of that project to put a slate in it.'
        : 'Only the slate\'s owner, or a manager of its project moving it within that project, can move it.')
    }
    // A step of the project's course: moving it out of the project takes it out of the course, so it is asked first.
    const leaving = Boolean(fromDrive) && !sameDrive
    const { course, steps } = leaving ? await courseStepsOf(fromDrive, slate._id) : { course: null, steps: [] }
    if (steps.length && !removeCourseStep) {
      throw problem(409, 'course_step', `This slate is ${steps.length === 1 ? 'a step' : steps.length + ' steps'} of the course "${course.title}". Moving it out of the project takes ${steps.length === 1 ? 'that step' : 'those steps'} out of the course. Move it with removeCourseStep to go ahead.`,
        { details: { course: course.title, steps: steps.map((step) => ({ stepId: step.stepId, kind: step.kind, title: step.title || '' })) } })
    }
    // (another project's people, and its link, would open it)
    if (to && !sameDrive && (await goesWithEndedClass(slate._id))) throw problem(409, 'class_ended', ENDED_CLASS_SHARING)
    if (to && !sameDrive && (await ofEndedClass(to))) throw problem(409, 'class_ended', ENDED_CLASS_FULL)
    if (!sameDrive) await keepClassMark(slate._id, to)
    const result = await slates.updateOne({ _id: slate._id, projectId: from }, { $set: { projectId: to }, $inc: { sharingRevision: 1 } })
    if (result && result.matchedCount === 0) throw problem(409, 'slate_changed', 'The slate moved while this was asked. Retry.')
    // the class was ended meanwhile, and the end may have looked before this one lay there: back where it was, unless the end has shut it
    if (to && !sameDrive && (await ofEndedClass(to))) {
      const undone = await slates.updateOne({ _id: slate._id, projectId: to, [WENT_WITH_CLASS]: { $exists: false } }, { $set: { projectId: from }, $inc: { sharingRevision: 1 } })
      if (undone?.matchedCount !== 0) throw problem(409, 'class_ended', ENDED_CLASS_FULL)
    }
    await record(movedEntry(slate, from, to, fromDrive, toDrive))
    const removedSteps = steps.length ? await removeCourseSteps(fromDrive._id, slate._id) : 0
    return { shareId, projectId: to, moved: true, ...(removedSteps && { removedSteps }) }
  }

  async function grantsOf(driveId) {
    return projectAccess.find({ projectId: driveId }).toArray()
  }

  async function accessView(drive) {
    const rows = await grantsOf(drive._id)
    const link = rows.find((row) => row.kind === 'link')
    const people = []
    for (const row of rows) {
      if (row.kind === 'link') continue
      const person = row.kind === 'user' && row.userId ? await users.findOne({ _id: row.userId }, { projection: { profile: 1, emails: 1, isAnonymous: 1, orgId: 1, teams: 1 } }) : null
      people.push({
        kind: row.kind,
        role: row.role,
        userId: row.userId ?? null,
        orgId: row.orgId ?? null,
        email: row.kind === 'user' && !row.userId ? row.email : null,
        pending: row.kind === 'user' && !row.userId,
        name: row.kind === 'user' && row.userId ? (person ? personName(person) : '') : row.kind === 'team' ? await teamName(row.orgId) : '',
        granted: row.granted ? new Date(row.granted).toISOString() : null,
        ...(confirmsAddresses() && noneConfirmed(person) && !(drive.orgId && isMemberOf(person, drive.orgId)) && { addressConfirmed: false }),
      })
    }
    return {
      projectId: drive._id,
      owner: { userId: drive.ownerId, name: await nameOf(drive.ownerId) },
      link: link ? { role: link.role, url: new URL(`/p/${link.accessKey}`, appOrigin()).href } : { role: 'none', url: null },
      grants: people,
      sharingRevision: drive.sharingRevision || 0,
    }
  }

  // A class's project whose owner does not teach the class (project-access.mjs ownsWithoutClass): only whether its link is
  // open and how many invitations nobody has used yet, never its address, which would open the project to them, nor who is in it.
  async function openLinkOf(drive) {
    const link = await projectAccess.findOne({ projectId: drive._id, kind: 'link', role: { $ne: 'none' } }, { projection: { role: 1 } })
    return link?.role || null
  }
  const waysIn = async (drive) => ({ role: await openLinkOf(drive), invites: await projectAccess.countDocuments(unusedInvites(drive)) })
  const someWayIn = ({ role, invites }) => Boolean(role) || invites > 0
  const unusedInvites = (drive) => ({ projectId: drive._id, kind: 'user', userId: null })
  const linkOnlyView = (view) => ({ ...view, link: { role: view.link.role, url: null }, grants: [] })
  // The project for a call about its sharing. linkOff: the call only looks ('look', while there is a way in to see), or only turns
  // the link off ('off', which is as good when it is off already: another tab was first).
  async function sharedBy(who, projectId, { linkOff }) {
    try {
      return { ...(await withRole(who, projectId, 'share')), linkOnly: false }
    } catch (error) {
      const drive = linkOff && error?.code !== undefined ? await access.driveOf(projectId) : null
      if (drive && (await access.ownsWithoutClass(who.user, drive)) && (linkOff === 'off' || someWayIn(await waysIn(drive)))) return { drive: await projects.findOne({ _id: drive._id }), linkOnly: true }
      throw error
    }
  }

  async function getAccess(principal, projectId) {
    const who = await caller(principal)
    const { drive, linkOnly } = await sharedBy(who, projectId, { linkOff: 'look' })
    const view = await accessView(drive)
    return linkOnly ? linkOnlyView(view) : view
  }

  /** The class projects this person owns without teaching the class, that somebody can still get into by its link (role) or an unused invitation: [{ projectId, name, role, invites }]. */
  async function openLinks(principal) {
    const who = await caller(principal)
    if (!who.user?._id) return []
    const out = []
    for (const drive of await projects.find({ ownerId: who.user._id, parentId: null, 'roster.classId': { $exists: true } }).toArray()) {
      const ways = (await access.ownsWithoutClass(who.user, drive)) ? await waysIn(drive) : null
      if (ways && someWayIn(ways)) out.push({ projectId: drive._id, name: drive.name, ...ways })
    }
    return out.sort((a, b) => a.name.localeCompare(b.name)).slice(0, PROJECT_LIMITS.listMax)
  }

  // Whoever has one of these drives' slates open is asked again whether they still may: their comments, chat, transcripts
  // and what agents do there watch the slate's own sharingRevision (link-protection/live-recheck.mjs), never the project's.
  async function askAgainIn(driveIds, options) {
    if (!driveIds.length) return
    const tree = (await projects.find({ rootId: { $in: driveIds } }, { projection: { _id: 1 }, ...options }).toArray()).map((one) => one._id)
    if (tree.length) await slates.updateMany({ projectId: { $in: tree } }, { $inc: { sharingRevision: 1 } }, options)
  }

  /** Someone left this team: whoever has a slate open of a drive shared with the whole team is asked again. */
  async function teamAskedAgain(orgId) {
    if (typeof orgId !== 'string' || !orgId) return
    await askAgainIn((await projectAccess.find({ kind: 'team', orgId }).toArray()).map((grant) => grant.projectId))
  }

  /** Someone is no longer an admin of this team: whoever has one of its slates, or a slate of its projects, open is asked again. */
  async function adminAskedAgain(orgId) {
    if (typeof orgId !== 'string' || !orgId) return
    const tree = (await projects.find({ orgId }, { projection: { _id: 1 } }).toArray()).map((one) => one._id)
    await slates.updateMany({ $or: [{ orgId }, { projectId: { $in: tree } }] }, { $inc: { sharingRevision: 1 } })
  }

  /**
   * The account a share by address goes to, or null: then the address gets an invitation (claimInvites). It goes to the
   * account that confirmed the address, or is in the project's own team (whichever the sharer has open); and to the grant
   * the account has here when that ends or is not raised (role; assignments.mjs asks with 'viewer').
   */
  async function accountAt(who, drive, email, role) {
    const found = await users.findOne({ 'emails.address': { $regex: `^${escapeRegex(email)}$`, $options: 'i' } }, { projection: { _id: 1, isAnonymous: 1, emails: 1, orgId: 1, teams: 1 } })
    if (!found || found.isAnonymous) return null
    if (!confirmsAddresses() || confirmedOn(found, email) || found._id === drive.ownerId || (drive.orgId && isMemberOf(found, drive.orgId))) return found._id
    const grant = await projectAccess.findOne({ _id: accessIds.user(found._id, drive._id) })
    return grant && atLeast(grant.role, role) ? found._id : null // ('none' is below every role)
  }

  /**
   * What waits for this account behind a project or a slate it may not open, for itself only: { address } to confirm, or
   * null (nothing waits, nothing is there: alike).
   */
  async function waitsFor(userId, { projectId, shareId } = {}) {
    const user = typeof userId === 'string' && userId && confirmsAddresses() ? await users.findOne({ _id: userId }, { projection: { isAnonymous: 1, emails: 1 } }) : null
    const address = user && !user.isAnonymous ? ownToConfirm(user) : ''
    if (!address) return null
    const id = typeof shareId === 'string' && shareId ? (await slates.findOne({ shareId }, { projection: { projectId: 1 } }))?.projectId : projectId
    const project = typeof id === 'string' && PROJECT_ID.test(id) ? await projects.findOne({ _id: id }, { projection: { rootId: 1 } }) : null
    const invite = project && await projectAccess.findOne({ _id: accessIds.invite(address, project.rootId || project._id) })
    return invite ? { address } : null
  }

  async function share(principal, projectId, input = {}) {
    const who = await caller(principal)
    registered(who)
    const { drive, linkOnly } = await sharedBy(who, projectId, { linkOff: input.link === 'none' && Object.keys(input).every((key) => key === 'link' || input[key] === undefined) ? 'off' : null })
    // the one sharing rule (sharing/sharing-refusal.mjs): a student account (Slatebox Classes) makes no links and
    // invites nobody; taking access away stays open. Last term's class is refused by withRole above.
    const refusal = input.link === 'none' || input.role === 'none' ? null
      : sharingRefusal({ user: who.user, endedClass: await ofEndedClass(drive._id), kind: input.link !== undefined ? 'publicLink' : 'outsideInvite' })
    if (refusal) throw problem(refusal.status, refusal.code, refusal.message)
    const forms = ['userId', 'email', 'orgId', 'link'].filter((key) => input[key] !== undefined)
    if (forms.length !== 1) throw invalid('Share with one of: userId, email, orgId (a team), or link.')
    const at = now()
    let row = null
    let removeId = null
    let lost = null
    let action = 'project.access_changed'
    let details
    if (input.link !== undefined) {
      if (!LINK_ROLES.includes(input.link)) throw invalid(`link is one of ${LINK_ROLES.join(', ')}.`)
      action = 'project.link_changed'
      details = { role: input.link, mode: 'link' }
      const id = accessIds.link(drive._id)
      if (input.link === 'none') removeId = id
      else {
        const prior = await projectAccess.findOne({ _id: id })
        row = {
          _id: id, projectId: drive._id, kind: 'link', userId: null, orgId: null, role: input.link,
          accessKey: prior && !input.rotate ? prior.accessKey : generateKey(), grantedBy: who.user._id, granted: at,
        }
      }
    } else {
      const role = input.role
      if (!GRANTABLE_ROLES.includes(role)) throw invalid(`role is one of ${GRANTABLE_ROLES.join(', ')}.`)
      details = { role }
      if (input.orgId !== undefined) {
        if (typeof input.orgId !== 'string' || input.orgId !== who.user.orgId)
          throw forbidden('You can share a project only with your own team.')
        if (!(await hasClaim(who.user._id, 'admin', input.orgId)) && !(await hasClaim(who.user._id, 'canAddSlates', input.orgId)))
          throw forbidden('Only a team admin, or a member who may create team slates, can share with the whole team.')
        details.mode = 'team'
        const id = accessIds.team(input.orgId, drive._id)
        if (role === 'none') {
          removeId = id
          lost = { projectId: drive._id, userId: null, orgId: input.orgId }
        } else row = { _id: id, projectId: drive._id, kind: 'team', userId: null, orgId: input.orgId, role, accessKey: null, grantedBy: who.user._id, granted: at }
      } else {
        let userId = input.userId
        let email = null
        if (input.email !== undefined) {
          email = normalizeEmail(input.email)
          if (!EMAIL.test(email)) throw invalid('Give a valid email address.')
          userId = await accountAt(who, drive, email, role)
        } else if (typeof userId !== 'string' || !userId) throw invalid('userId names a person.')
        if (userId) {
          const person = await users.findOne({ _id: userId }, { projection: { _id: 1, isAnonymous: 1 } })
          if (!person || person.isAnonymous) throw problem(404, 'not_found', 'There is no such person.')
          if (userId === drive.ownerId) throw invalid('The owner already has every right in their project.')
          details.mode = 'person'
          const id = accessIds.user(userId, drive._id)
          if (role === 'none') {
            removeId = id
            lost = { projectId: drive._id, userId, orgId: null }
          } else row = { _id: id, projectId: drive._id, kind: 'user', userId, orgId: null, role, accessKey: null, grantedBy: who.user._id, granted: at }
          // A pending invitation for the same address is replaced by the person's grant.
          if (email) await projectAccess.deleteOne({ _id: accessIds.invite(email, drive._id) })
        } else {
          details.mode = 'invite'
          const id = accessIds.invite(email, drive._id)
          if (role === 'none') removeId = id
          else row = { _id: id, projectId: drive._id, kind: 'user', userId: null, email, orgId: null, role, accessKey: null, grantedBy: who.user._id, granted: at }
        }
      }
    }
    if (row && await projectAccess.countDocuments({ projectId: drive._id }) >= PROJECT_LIMITS.grantsPerDrive && !(await projectAccess.findOne({ _id: row._id })))
      throw invalid(`A project is shared with at most ${PROJECT_LIMITS.grantsPerDrive} people and teams.`)
    if (row && ((row.kind === 'user' && row.userId) || row.kind === 'team')) {
      // Lowering someone's (or a team's) role is a loss of access too (recipes they own check it again).
      const prior = await projectAccess.findOne({ _id: row._id })
      if (prior && atLeast(prior.role, 'editor') && !atLeast(row.role, 'editor')) lost = { projectId: drive._id, userId: row.userId || null, orgId: row.orgId || null }
    }
    // access that ends, or gets less: a person, a team or the link taken off or lowered, or the link made new
    const prior = await projectAccess.findOne({ _id: removeId || row._id })
    const narrowed = Boolean(prior) && (Boolean(removeId) || (atLeast(prior.role, row.role) && prior.role !== row.role) || prior.accessKey !== row.accessKey)
    await withTransaction(async (session) => {
      if (removeId) await projectAccess.deleteOne({ _id: removeId }, { session })
      // they cannot see or take back an invitation, so the ones nobody has used end with the link
      if (linkOnly) await projectAccess.deleteMany(unusedInvites(drive), { session })
      if (row) {
        const { _id, ...fields } = row
        await projectAccess.updateOne({ _id }, { $set: fields }, { upsert: true, session })
      }
      // what someone decides about a person here now is what counts, not what a roster ended (left-shares.mjs)
      const about = row?.kind === 'user' ? row.userId : lost?.userId
      await projects.updateOne({ _id: drive._id }, { $inc: { sharingRevision: 1 }, $set: { lastSaved: at }, ...(about && drive.leftShares && { $pull: { leftShares: { userId: about } } }) }, { session })
      if (narrowed) await askAgainIn([drive._id], { session })
    })
    // the class was ended meanwhile: its end may have looked for links before this one stood
    if (row && !row.userId && !row.orgId && (await ofEndedClass(drive._id))) {
      await projectAccess.deleteOne({ _id: row._id })
      throw problem(409, 'class_ended', ENDED_CLASS_SHARING)
    }
    await record({ action, target: target(drive), ...orgOf(drive), details: { ...details, projectId: drive._id } })
    if (lost) await fire(hooks.accessLost, lost)
    const view = await accessView({ ...drive, sharingRevision: (drive.sharingRevision || 0) + 1 })
    return linkOnly ? linkOnlyView(view) : view
  }

  // A drive link (/p/<key>): which drive it opens, for the link route's redirect.
  async function resolveLink(linkKey) {
    if (typeof linkKey !== 'string' || !/^[A-Za-z0-9_-]{16,64}$/.test(linkKey)) return null
    const grant = await projectAccess.findOne({ kind: 'link', accessKey: linkKey })
    if (!grant || grant.role === 'none') return null
    const drive = await projects.findOne({ _id: grant.projectId }, { projection: { _id: 1, name: 1 } })
    return drive ? { projectId: drive._id, role: grant.role } : null
  }

  async function setRecipesPaused(principal, projectId, paused) {
    const who = await caller(principal)
    const { drive } = await withRole(who, projectId, 'pauseRecipes')
    await projects.updateOne({ _id: drive._id }, { $set: { recipesPaused: Boolean(paused), lastSaved: now() } })
    await record({ action: 'project.recipes_paused', target: target(drive), ...orgOf(drive), details: { mode: paused ? 'paused' : 'resumed' } })
    return { projectId: drive._id, recipesPaused: Boolean(paused) }
  }

  async function ensureFolder(principal, parentId, name) {
    const clean = cleanName(name, 'folder')
    const parent = await loadProject(parentId)
    const existing = await projects.findOne({ rootId: parent.rootId, parentId: parent._id, name: clean })
    if (existing) {
      const who = await caller(principal)
      await withRole(who, existing._id, 'open')
      return existing
    }
    const made = await create(principal, { name: clean, parentId })
    return projects.findOne({ _id: made.projectId })
  }

  // A folder a recipe keeps (Living architecture's repository tree), found by its stable key and
  // never by its name: a person may rename it and the recipe still finds it. known: the folder id the
  // recipe last had for the key (its own map), tried first. Made under parentId when there is none
  // (an editor of the project may). The name is only used to make it.
  async function ensureManagedFolder(principal, parentId, { key, name, instanceId = null, known = null } = {}) {
    if (typeof key !== 'string' || !key || key.length > 300) throw invalid('A managed folder has a key.')
    const parent = await loadProject(parentId)
    const who = await caller(principal)
    const mine = (row) => row && row.rootId === parent.rootId && row.managedBy?.key === key
    let existing = known && PROJECT_ID.test(known) ? await projects.findOne({ _id: known }) : null
    if (!mine(existing)) existing = await projects.findOne({ rootId: parent.rootId, 'managedBy.key': key })
    if (existing) {
      await withRole(who, existing._id, 'open')
      return existing
    }
    // Marked as it is made (no moment without its key), and the index on { rootId, managedBy.key } is
    // unique: two runs at once make one folder, and the second finds the first's.
    try {
      const made = await create(principal, { name, parentId }, { managedBy: { key, instanceId } })
      return projects.findOne({ _id: made.projectId })
    } catch (error) {
      if (error?.code !== 11000) throw error
      const first = await projects.findOne({ rootId: parent.rootId, 'managedBy.key': key })
      if (!first) throw error
      await withRole(who, first._id, 'open')
      return first
    }
  }

  // How this person lists a drive's slates: its own setting, else the last one they chose anywhere.
  async function viewFor(userId, driveId) {
    if (!viewPrefs) return { ...DEFAULT_PROJECT_VIEW }
    const row = await viewPrefs.findOne({ _id: userId })
    return cleanView(row?.byDrive?.[driveId] || row?.default || {})
  }

  async function setView(principal, projectId, input = {}) {
    const who = await caller(principal)
    registered(who)
    const { drive } = await withRole(who, projectId, 'open')
    const current = await viewFor(who.user._id, drive._id)
    const view = cleanView(input, current)
    if (viewPrefs) {
      const row = (await viewPrefs.findOne({ _id: who.user._id })) || {}
      const byDrive = { ...(row.byDrive || {}) }
      delete byDrive[drive._id]
      byDrive[drive._id] = { ...view, at: now() }
      // the least recently set go first past the limit
      const keys = Object.keys(byDrive).sort((a, b) => new Date(byDrive[a].at || 0) - new Date(byDrive[b].at || 0))
      for (const id of keys.slice(0, Math.max(0, keys.length - PROJECT_LIMITS.viewDrives))) delete byDrive[id]
      await viewPrefs.updateOne({ _id: who.user._id }, { $set: { default: view, byDrive } }, { upsert: true })
    }
    return { projectId: drive._id, ...view }
  }

  async function createSlate(principal, projectId, { name, source = 'create', content = null, classChecked = false } = {}) {
    const who = await caller(principal)
    registered(who)
    if (!saveCore || !generateShareId) throw new Error('projects: createSlate needs the save core')
    const placed = await checkPlacement({ access }, who.user, projectId, { token: who.token })
    const shareId = await generateShareId()
    const id = newId()
    const row = privateSlateDocument({
      content: { options: { name: cleanName(name || 'Untitled slate', 'slate'), description: '' }, nodes: [], ...(content || {}) },
      id,
      user: { _id: who.user._id, orgId: placed.orgId },
      shareId,
      now: Date.now(),
    })
    row.projectId = placed.projectId
    const made = await saveCore.create({ row, actor: principal, source, classChecked })
    return { slateId: id, shareId, revision: made?.revision ?? 1 }
  }

  // A person invited by address signs in with it verified: their invitations become grants.
  async function claimInvites(user) {
    const verified = (user?.emails || []).filter((item) => item?.verified && typeof item.address === 'string').map((item) => normalizeEmail(item.address))
    if (!user?._id || user.isAnonymous || !verified.length) return 0
    const pending = await projectAccess.find({ kind: 'user', userId: null, email: { $in: verified } }).toArray()
    for (const invite of pending) {
      const id = accessIds.user(user._id, invite.projectId)
      const drive = await projects.findOne({ _id: invite.projectId }, { projection: { ownerId: 1 } })
      await withTransaction(async (session) => {
        // one canceled since it was read above gives nothing
        const { deletedCount } = await projectAccess.deleteOne({ _id: invite._id }, { session })
        if (!deletedCount || !drive || drive.ownerId === user._id) return
        const prior = await projectAccess.findOne({ _id: id }, { session })
        const role = prior && atLeast(prior.role, invite.role) ? prior.role : invite.role
        await projectAccess.updateOne({ _id: id }, { $set: { projectId: invite.projectId, kind: 'user', userId: user._id, orgId: null, role, accessKey: null, grantedBy: invite.grantedBy, granted: invite.granted } }, { upsert: true, session })
        await projects.updateOne({ _id: invite.projectId }, { $inc: { sharingRevision: 1 } }, { session })
      })
    }
    return pending.length
  }

  // A person leaves (account deleted, removed from their team): the drives they own go by the drive
  // rule, their grants go, and whatever ran on their behalf in other drives is told.
  async function personGone(userId) {
    if (typeof userId !== 'string' || !userId) return { drives: 0 }
    const owned = await projects.find({ ownerId: userId, parentId: null }).toArray()
    for (const drive of owned) {
      await deleteDrive(drive)
      await record({ action: 'project.deleted', target: target(drive), ...orgOf(drive), actor: { kind: 'system' }, details: { reason: 'owner left' } })
    }
    const grants = await projectAccess.find({ kind: 'user', userId }).toArray()
    await projectAccess.deleteMany({ kind: 'user', userId })
    await arrivals?.deleteMany({ userId })
    await forgetLeft(projects, userId)
    for (const grant of grants) await fire(hooks.accessLost, { projectId: grant.projectId, userId, orgId: null })
    return { drives: owned.length }
  }

  // A person leaves one team and keeps their account (server/teams: they are in other teams too;
  // removed, left, turned off over SCIM, or the team deleted). A drive owner's role never depends on
  // their team, so the team's drives they own must not stay theirs: with handOverTo (the team's
  // owner, who stays) each goes to that person, as their slates in it do; without, by the drive
  // rule (their slates deleted, everyone else's given back). Their own grants on the team's drives
  // go too, and the hooks hear it (recipes stop). Their other teams' drives stay as they are.
  // keepDrives: with nobody to take them over, the drives stay as they are and nothing in them is deleted (kept: how many).
  // keepOutside: a slate of theirs that is not the team's (made before they joined it, or in another team) and sits in a
  // drive that is deleted or handed over comes out of it first, and stays theirs.
  // keepShares: the account is off, not out of the team: what others shared with it waits for it.
  // keepUntil: a roster ended it. What goes is written on each drive first (left-shares.mjs), for returnedToTeam until then;
  // otherwise nothing is kept, of before either.
  async function personLeftTeam(userId, orgId, { handOverTo = null, keepDrives = false, keepOutside = false, keepShares = false, keepUntil = null } = {}) {
    if (typeof userId !== 'string' || !userId || typeof orgId !== 'string' || !orgId) return { drives: 0, handedOver: 0 }
    if (!keepUntil) await forgetLeft(projects, userId, orgId)
    // (whoever still has it now has nothing older waiting there)
    const keep = async (projectId, entry) => {
      if (!keepUntil) return
      await projects.updateOne({ _id: projectId, 'leftShares.userId': userId }, { $pull: { leftShares: { userId } } })
      await projects.updateOne({ _id: projectId }, { $push: { leftShares: { userId, orgId, until: keepUntil, ...entry } } })
    }
    const takeOutside = async (drive) => {
      const ids = (await driveTree(drive._id)).map((row) => row._id)
      const theirs = { projectId: { $in: ids }, userId, orgId: { $ne: orgId } }
      for (const slate of await slates.find(theirs, { projection: { _id: 1 } }).toArray()) await keepClassMark(slate._id)
      await slates.updateMany(theirs, { $set: { projectId: null }, $inc: { sharingRevision: 1 } })
    }
    const owned = await projects.find({ ownerId: userId, parentId: null, orgId }).toArray()
    let handedOver = 0
    for (const drive of owned) {
      if (typeof handOverTo === 'string' && handOverTo && handOverTo !== userId) {
        if (keepOutside) await takeOutside(drive)
        await projects.updateMany({ rootId: drive._id, parentId: { $ne: null } }, { $set: { ownerId: handOverTo, formerOwnerId: userId } })
        // the new owner owns it: a grant of theirs on it says nothing more
        await projectAccess.deleteMany({ projectId: drive._id, kind: 'user', userId: handOverTo })
        // the drive itself last: one that stops before that is found, and done again
        await projects.updateOne({ _id: drive._id }, { $set: { ownerId: handOverTo, formerOwnerId: userId } })
        await record({ action: 'project.access_changed', target: target(drive), orgId, actor: { kind: 'system' }, details: { mode: 'its owner left the team', role: 'now the team owner\'s' } })
        await fire(hooks.accessLost, { projectId: drive._id, userId, orgId })
        handedOver += 1
      } else if (!keepDrives) {
        if (keepOutside) await takeOutside(drive)
        await deleteDrive(drive)
        await record({ action: 'project.deleted', target: target(drive), orgId, actor: { kind: 'system' }, details: { reason: 'owner left the team' } })
      }
    }
    const grants = keepShares ? [] : await projectAccess.find({ kind: 'user', userId }).toArray()
    for (const grant of grants) {
      const drive = await projects.findOne({ _id: grant.projectId }, { projection: { _id: 1, orgId: 1 } })
      if (drive?.orgId !== orgId) continue
      await keep(grant.projectId, { grant })
      await projectAccess.deleteMany({ _id: grant._id })
      // what is open of it asks its access again (askAgainIn, and a live seat by the project's)
      await projects.updateMany({ rootId: grant.projectId }, { $inc: { sharingRevision: 1 } })
      await askAgainIn([grant.projectId])
      await fire(hooks.accessLost, { projectId: grant.projectId, userId, orgId })
    }
    if (handedOver) await askAgainIn(owned.map((drive) => drive._id))
    // (a roster ends the membership after this, and asks then, once for everyone who left: roster/service.mjs)
    if (!keepUntil) await teamAskedAgain(orgId)
    return { drives: owned.length, handedOver, ...(keepDrives && { kept: owned.length - handedOver }) }
  }

  // A roster lists someone in a team again: what it ended there comes back, while its time runs. A project they owned is theirs
  // again if it is still with the person it went to; otherwise they edit it. Someone who has a role in it now keeps that one,
  // and a project in another team stays as it is. An entry goes last, so one that stops half way is done again.
  async function returnedToTeam(userId, orgId) {
    if (typeof userId !== 'string' || !userId || typeof orgId !== 'string' || !orgId) return 0
    let back = 0
    for (const drive of await projects.find({ 'leftShares.userId': userId }).toArray()) {
      const entry = drive.leftShares.find((one) => one.userId === userId && one.orgId === orgId)
      if (!entry) continue
      if (drive.orgId === orgId && new Date(entry.until).valueOf() > now().getTime()) {
        const { handedTo, theirGrant, grant } = entry
        // (handedTo: on entries written before 2026-12-21 only; nothing writes it now, and this branch can go once those
        // entries' 30 days have run)
        if (handedTo && [handedTo, userId].includes(drive.ownerId)) {
          await projects.updateMany({ rootId: drive._id, parentId: { $ne: null } }, { $set: { ownerId: userId, formerOwnerId: handedTo } })
          await projects.updateOne({ _id: drive._id }, { $set: { ownerId: userId, formerOwnerId: handedTo } })
          await projectAccess.deleteMany({ projectId: drive._id, kind: 'user', userId })
          if (theirGrant) await giveGrant(drive, theirGrant)
        } else if (drive.ownerId !== userId) {
          const { grantedBy = null, granted = now() } = grant || {}
          await giveGrant(drive, grant || { _id: accessIds.user(userId, drive._id), projectId: drive._id, kind: 'user', userId, orgId: null, role: 'editor', accessKey: null, grantedBy, granted })
        }
        back += 1
      }
      await projects.updateOne({ _id: drive._id }, { $pull: { leftShares: { userId, orgId } }, $inc: { sharingRevision: 1 } })
    }
    return back
  }
  /** A person's grant as it was, where they have none now; in last term's class, which nobody changes, their role waits. */
  async function giveGrant(drive, { _id, ...fields }) {
    const lowered = drive.lastTerm === true && atLeast(fields.role, 'editor')
    await projectAccess.updateOne({ _id }, { $setOnInsert: { ...fields, ...(lowered && { role: 'commenter', roleBefore: fields.role }) } }, { upsert: true })
  }

  // A drive goes to another person and their team (server/roster: a class whose teacher changed). Its folders and its
  // slates' team go with it, the slates the owner before made too: those stay theirs (their owner), in the drive's new team,
  // so the class's people named on them, who move to that team, keep their names (the new owner opens them through the
  // drive already). keepOwn: the same person under another account (a take-over): the slates the account before made stay
  // in its team, with it. The team
  // before loses its team-wide role here, kept on the drive (teamGrantsBefore) and given back if the drive returns to that
  // person and team within TEAM_GRANT_DAYS; people shared with by name keep theirs. The hooks hear that the owner before
  // lost their role (recipes stop). Running it again changes nothing.
  async function handOver(projectId, { to, orgId, keepOwn = false }) {
    if (typeof to !== 'string' || !to || typeof orgId !== 'string' || !orgId) return false
    let drive = null
    const moved = await withTransaction(async (session) => {
      // read in here: an account deleted meanwhile takes its id out of teamGrantsBefore (account-data/private-rows.mjs), and
      // what is written back below must not bring it back
      drive = await projects.findOne({ _id: projectId, parentId: null }, { session })
      if (!drive || (drive.ownerId === to && drive.orgId === orgId)) return false
      const before = drive.ownerId
      const ids = (await projects.find({ rootId: drive._id }, { session }).toArray()).map((row) => row._id)
      const whose = keepOwn ? { userId: { $ne: before } } : {}
      await slates.updateMany({ projectId: { $in: ids }, orgId: drive.orgId, ...whose }, { $set: { orgId }, $inc: { sharingRevision: 1 } }, { session })
      // and so does what of theirs waits in the trash: the team before no longer manages it (trash/core.mjs mayManage)
      // (a restore reads the slate as it was kept, trash/core.mjs: its team goes with the row)
      if (slateTrash) await slateTrash.updateMany({ projectId: { $in: ids }, orgId: drive.orgId, ...whose }, { $set: { orgId, 'slate.orgId': orgId } }, { session })
      await projectAccess.deleteMany({ projectId: drive._id, kind: 'user', userId: to }, { session })
      const kept = (drive.teamGrantsBefore || []).filter((row) => new Date(row.until).valueOf() > now().getTime())
      const mine = drive.orgId ? await projectAccess.find({ projectId: drive._id, kind: 'team', orgId: drive.orgId }, { session }).toArray() : []
      const back = kept.filter((row) => row.ownerId === to && row.grant.orgId === orgId)
      const until = new Date(now().getTime() + TEAM_GRANT_DAYS * 86_400_000)
      const teamGrantsBefore = [...kept.filter((row) => !back.includes(row) && row.grant.orgId !== drive.orgId), ...mine.map((grant) => ({ ownerId: before, until, grant }))]
      if (mine.length) await projectAccess.deleteMany({ projectId: drive._id, kind: 'team', orgId: drive.orgId }, { session })
      for (const { grant } of back) {
        const { _id, ...row } = grant
        await projectAccess.updateOne({ _id }, { $set: row }, { upsert: true, session })
      }
      if (teamGrantsBefore.length || drive.teamGrantsBefore) await projects.updateOne({ _id: drive._id }, { $set: { teamGrantsBefore } }, { session })
      await projects.updateMany({ rootId: drive._id }, { $set: { ownerId: to, formerOwnerId: before, orgId }, $inc: { sharingRevision: 1 } }, { session })
      return true
    })
    if (!moved) return false
    const before = drive.ownerId
    await record({ action: 'project.access_changed', target: target(drive), orgId, actor: { kind: 'system' }, details: { mode: 'its teacher changed', role: 'now the new teacher\'s' } })
    await fire(hooks.accessLost, { projectId: drive._id, userId: before, orgId: null })
    if (drive.orgId) await fire(hooks.accessLost, { projectId: drive._id, userId: null, orgId: drive.orgId })
    return true
  }

  // A class's project at the end of its days (server/roster sweep): deleted by the server, whoever owns it now, as its
  // owner's Delete does. Throws when it cannot, so the steps after it wait.
  async function removeClassDrive(projectId) {
    const drive = await projects.findOne({ _id: projectId, parentId: null })
    if (!drive) return { projectId, deleted: false }
    const counts = await deleteDrive(drive)
    await record({ action: 'project.deleted', actor: { kind: 'system' }, target: target(drive), ...orgOf(drive), details: { count: counts.deletedSlates, reason: 'class ended' } })
    return { projectId, deleted: true, ...counts }
  }

  // A team is made for someone (organizations.create): their drives move into it with their slates.
  async function ownerJoinedTeam(userId, orgId) {
    await projects.updateMany({ ownerId: userId, orgId: null }, { $set: { orgId } })
  }

  return Object.freeze({
    stores,
    access,
    create,
    get,
    list,
    update,
    remove,
    removeClassDrive,
    listed,
    listSlates,
    listItems,
    moveSlate,
    moveSlates,
    deleteOwnSlate,
    getAccess,
    openLinks,
    share,
    resolveLink,
    setRecipesPaused,
    ensureFolder,
    ensureManagedFolder,
    setView,
    viewFor,
    driveTree,
    caller,
    withRole,
    createSlate,
    claimInvites,
    accountAt,
    waitsFor,
    personGone,
    personLeftTeam,
    teamAskedAgain,
    adminAskedAgain,
    returnedToTeam,
    handOver,
    ownerJoinedTeam,
    folderIds,
    untouchedStarter,
    settleStarter,
    discardStarter,
    sweepStarters,
    hooks,
  })
}
