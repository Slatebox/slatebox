import { Meteor } from 'meteor/meteor'
import { Random } from 'meteor/random'

// Projects from the browser: one thin wrapper per projects.* action (server/actions/projects-*.mjs),
// the same handlers and checks that tokens, exec, the MCP server and the CLI reach. A refusal rejects
// with a Meteor.Error whose `error` is the action's code and whose reason is the sentence to show
// (projectsModel.mjs projectErrorWords).

/**
 * @typedef {'owner'|'manager'|'editor'|'commenter'|'viewer'} ProjectRole
 * @typedef {{
 *   _id: string, ownerId: string, ownerName?: string, ownerEmail?: string, orgId: string|null, rootId: string,
 *   parentId: string|null, depth: number, name: string, description: string, color: number|null,
 *   created: string, lastSaved: string, recipesPaused: boolean, role?: ProjectRole
 * }} Project
 * @typedef {{
 *   _id: string, projectId: string, kind: 'link'|'user'|'team', userId: string|null, orgId: string|null,
 *   role: 'none'|'viewer'|'commenter'|'editor'|'manager', accessKey: string|null,
 *   userName?: string, email?: string, orgName?: string, pending?: boolean
 * }} ProjectAccess
 */

const call = (method, input = {}) => Meteor.callAsync(method, input)
// An action that needs an idempotency key (Auto-organize): one per press, so a method Meteor sends
// again after a reconnect is answered from the record and never charged or applied twice.
const once = (method, input = {}) => Meteor.callAsync(method, input, { idempotencyKey: Random.id(24) })

// The actions answer in the public API's words (projectId, driveId, kind; server/actions/project-schemas.mjs),
// the same answer a token or the CLI gets. The pages read the shapes above: these turn one into the other.
const toProject = (p) => (p ? {
  ...p,
  _id: p.projectId,
  rootId: p.driveId,
  parentId: p.parentId ?? null,
  depth: p.depth ?? (p.kind === 'drive' ? 0 : 1),
  description: p.description || '',
  color: p.color ?? null,
  recipesPaused: Boolean(p.recipesPaused),
} : null)
const keyOfUrl = (url) => (typeof url === 'string' ? decodeURIComponent(url.split('/p/')[1] || '') || null : null)
const toGrants = (answer) => {
  if (!answer) return []
  const link = { _id: `link_${answer.projectId}`, projectId: answer.projectId, kind: 'link', userId: null, orgId: null, role: answer.link?.role || 'none', accessKey: keyOfUrl(answer.link?.url) }
  const people = (answer.grants || []).map((g) => ({
    ...g,
    _id: g.kind === 'team' ? `team_${g.orgId}_${answer.projectId}` : g.userId ? `user_${g.userId}_${answer.projectId}` : `invite_${g.email}_${answer.projectId}`,
    projectId: answer.projectId,
    accessKey: null,
    ...(g.kind === 'team' ? { orgName: g.name } : { userName: g.name }),
  }))
  return [link, ...people]
}

async function getProject({ projectId, accessKey = null, linkKey = null } = {}) {
  let id = projectId
  let key = linkKey
  if (accessKey) {
    const opened = await Meteor.callAsync('projects.openLink', accessKey)
    if (!opened?.projectId) throw new Meteor.Error('not_found', 'This link no longer opens a project.')
    id = opened.projectId
    key = accessKey
  }
  const withKey = (pid) => ({ projectId: pid, ...(key && { linkKey: key }) })
  const here = await call('projects.get', withKey(id))
  const driveAnswer = here.kind === 'drive' ? here : await call('projects.get', withKey(here.driveId))
  const drive = { ...toProject(driveAnswer), slateCount: driveAnswer.slateCount, ownerName: driveAnswer.ownerName }
  const project = { ...toProject(here), slateCount: here.slateCount, totalCount: here.totalCount, ownerName: driveAnswer.ownerName }
  const folders = (driveAnswer.driveFolders || []).map((f) => ({
    _id: f.projectId, projectId: f.projectId, parentId: f.parentId, rootId: drive._id, driveId: drive._id, name: f.name, depth: f.depth,
    role: drive.role, kind: 'folder', slateCount: f.slateCount ?? 0, totalCount: f.totalCount ?? 0, managed: Boolean(f.managed),
  }))
  return { project, drive, folders, view: driveAnswer.view || here.view || null }
}

const projectsApi = {
  /** @returns {Promise<{projects: Project[]}>} the caller's drives (each with its role) */
  list: async (input = {}) => ({ projects: ((await call('projects.list', input))?.projects || []).map(toProject) }),
  /** @param {{projectId?: string, accessKey?: string, linkKey?: string}} input  accessKey: a drive's link (/p/<accessKey>)
   *  @returns {Promise<{project: Project, drive: Project, folders: Project[]}>} */
  get: getProject,
  /**
   * The person's role in a project of their own accord (owner, named, their team's), without the link they came by, or
   * null. Every change to a project asks for this role: the server takes a link's key for looking and for the slates only.
   * Only "not found" says that they have none; when the server cannot answer (busy, a fault), this rejects.
   */
  ownRole: ({ projectId }) => call('projects.get', { projectId }).then((answer) => answer?.role || null, (error) => {
    if (error?.error === 'not_found') return null
    throw error
  }),
  /** @param {{name: string, description?: string, color?: number|null, parentId?: string|null}} input  (no owner: the team's when the person is in one)
   *  @returns {Promise<Project>} a drive, or a folder when parentId is given */
  create: async (input) => toProject(await call('projects.create', input)),
  /** @param {{projectId: string, name?: string, description?: string, color?: number|null, parentId?: string}} input */
  update: async (input) => toProject(await call('projects.update', input)),
  /** @param {{projectId: string, moveContentsTo?: string}} input */
  remove: (input) => call('projects.delete', input),
  /** @param {{projectId: string, folders?: boolean, linkKey?: string}} input  linkKey: a drive link's key (/p/<key>)
   *  @returns {Promise<{slates: Array<{shareId: string, name: string, userId: string|null, lastSaved: string|null, projectId: string, url: string}>}>} */
  slates: async ({ projectId, folders = true, linkKey = null } = {}) => {
    const answer = await call('projects.slates', { projectId, nested: folders !== false, limit: 100, ...(linkKey && { linkKey }) })
    const me = Meteor.userId()
    return { slates: (answer?.slates || []).map((s) => ({ ...s, _id: s.shareId, userId: s.owner === 'you' ? me : null, lastSaved: s.updated })) }
  },
  /** @param {{shareId: string, projectId: string|null}} input  null: out of any project */
  moveSlate: (input) => call('projects.moveSlate', input),
  /**
   * A copy of a library item (a slate, infographic, smart component or presentation) in the project or one of its folders.
   * @param {{projectId: string, itemId: string, folderId?: string, name?: string}} input
   * @returns {Promise<{shareId: string, itemId: string, version: number, kind: string, name: string, projectId: string, url: string}>}
   */
  addLibraryItem: (input) => once('projects.items.add', input),
  /** What a project holds by kind. @param {{projectId: string, kind?: string, linkKey?: string}} input */
  items: (input) => call('projects.items.list', input),
  /**
   * Move slates between the folders of one project, all or none (drag and drop, Move to…, Undo).
   * @param {{projectId: string, moves: Array<{shareId: string, projectId: string, from?: string}>}} input
   * @returns {Promise<{projectId: string, moved: number, slates: Array<{shareId, from, projectId, moved}>}>}
   */
  moveSlates: (input) => call('projects.organize.moveSlates', input),
  /** How this person lists a project's slates. @param {{projectId: string, view?, sort?, dir?, tree?, nested?}} input */
  setView: (input) => call('projects.view.set', input),
  /** Auto-organize with the agent: propose (one agent request), read, keep (all or { moveIds }), undo. */
  organize: {
    propose: (input) => once('projects.organize.propose', input),
    get: (input) => call('projects.organize.get', input),
    apply: (input) => once('projects.organize.apply', input),
    undo: (input) => once('projects.organize.undo', input),
  },
  /** @param {{projectId: string}} input @returns {Promise<{grants: ProjectAccess[]}>} the link first, then people and teams */
  access: async (input) => ({ grants: toGrants(await call('projects.access', input)) }),
  /** Class projects that came to this person without the class, with a link still open or invitations nobody has used. @returns {Promise<Array<{projectId: string, name: string, role: string|null, invites: number}>>} */
  openLinks: async () => (await Meteor.callAsync('projects.openLinks')) || [],
  /**
   * One change to who may open the drive. role 'none' removes a person's or team's grant.
   * @param {{projectId: string} & ({userId: string, role: string} | {email: string, role: string} | {orgId: string, role: string} | {link: 'none'|'viewer'|'commenter'|'editor', rotate?: boolean})} input
   * @returns {Promise<{grants: ProjectAccess[]}>}
   */
  share: async (input) => ({ grants: toGrants(await call('projects.share', input)) }),
}

export default projectsApi

