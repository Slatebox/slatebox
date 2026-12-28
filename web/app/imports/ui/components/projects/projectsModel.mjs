// Projects in the browser (MIT core): what a person may do in a project, how the sidebar orders
// drives, the folder breadcrumb, the share dialog's rows and the delete dialog's words. Pure, so the
// rules the project page follows are tested in node (scripts/projects-ui.test.mjs). The server
// decides every one of these again (server/projects/project-role.mjs, core.mjs): the page only
// hides what would be refused, so it never shows a control that does nothing.
//
// A project is a drive (parentId null, rootId === _id) or a folder inside one (at most 6 deep).
// Folders carry no access of their own: they inherit the drive's.
import { searchFold } from '../../../api/common/search-fold.mjs'

export const ROLE_RANK = Object.freeze({ none: 0, viewer: 1, commenter: 2, editor: 3, manager: 4, owner: 5 })
/**
 * Whether a slate's menu offers Delete, as the server decides it (actions/slate-delete.mjs): its owner, or the owner of the
 * project it is in. projectRole: the person's own role there, null in a list that does not know it: there only their own
 * slates have it, and a project's owner deletes the others on the project's page.
 * linkOnly: they are there by the project's link alone, which deletes nothing.
 */
export function mayDeleteSlate({ userId, slate, projectRole = null, linkOnly = false }) {
  if (userId && userId === slate.userId) return true
  return Boolean(userId) && !linkOnly && projectRole === 'owner'
}

export const ROLE_WORDS = Object.freeze({
  owner: 'Owner', manager: 'Manager', editor: 'Editor', commenter: 'Commenter', viewer: 'Viewer', none: 'No access',
})
export const ROLE_HELP = Object.freeze({
  manager: 'Edits every slate, shares the project and tidies its folders',
  editor: 'Edits every slate and adds slates of their own',
  commenter: 'Comments on every slate',
  viewer: 'Views every slate',
})
export const LINK_WORDS = Object.freeze({
  none: 'Only people with access',
  viewer: 'Anyone with the link can view the slates in this project, but not their comments, with or without an account',
  commenter: 'Anyone with the link can read the comments on the slates in this project, and write them with an account',
  editor: 'Anyone with the link can edit the slates in this project and read their comments, with or without an account',
})
// said under an editor link: what it doesn't give (server/projects: a link changes slates, never the project)
export const LINK_EDITOR_NOTE = 'To add slates or folders, someone needs an invitation.'
export const NAME_MAX = 120
export const DESCRIPTION_MAX = 2000
export const MAX_FOLDER_DEPTH = 6
// The sidebar dot: palette indexes 0..7 (null shows the neutral dot).
export const PROJECT_COLORS = Object.freeze(['#2f6f4e', '#1f5f8b', '#8b4b9a', '#b3541e', '#a3842b', '#3d7d7a', '#b03a48', '#5b6470'])

const atLeast = (role, wanted) => (ROLE_RANK[role] ?? 0) >= ROLE_RANK[wanted]

/**
 * What the page offers someone with `role` on the drive. A phone views projects (phoneView.mjs):
 * everything but opening slates is off there.
 * @param {'owner'|'manager'|'editor'|'commenter'|'viewer'|null} role
 */
export function projectAbilities(role, { phone = false } = {}) {
  const view = atLeast(role, 'viewer')
  const edit = !phone && atLeast(role, 'editor')
  const manage = !phone && atLeast(role, 'manager')
  const own = !phone && role === 'owner'
  return Object.freeze({
    view,
    readOnly: !edit,
    addSlates: edit,
    moveOwnSlates: edit,
    moveAnySlate: manage,
    createFolder: edit,
    renameFolder: edit,
    moveFolder: manage,
    deleteFolder: manage,
    rename: manage,
    share: manage,
    deleteDrive: own,
    pauseRecipes: manage,
    addRecipes: edit,
  })
}

/** The roles someone may hand out: an owner and a manager share up to manager; nobody else shares. */
export function shareRoleOptions(role) {
  return atLeast(role, 'manager') ? ['viewer', 'commenter', 'editor', 'manager'] : []
}

/** A link never grants more than editor. */
export const LINK_ROLES = Object.freeze(['none', 'viewer', 'commenter', 'editor'])

export function validateProjectName(name) {
  const value = typeof name === 'string' ? name.trim() : ''
  if (!value) return { ok: false, value, error: 'Give it a name.' }
  if (value.length > NAME_MAX) return { ok: false, value, error: `Keep the name under ${NAME_MAX + 1} characters.` }
  return { ok: true, value, error: null }
}

export function validateDescription(text) {
  const value = typeof text === 'string' ? text.trim() : ''
  if (value.length > DESCRIPTION_MAX) return { ok: false, value, error: `Keep the description under ${DESCRIPTION_MAX + 1} characters.` }
  return { ok: true, value, error: null }
}

export const isDrive = (project) => Boolean(project) && !project.parentId
/** A folder may hold another folder until the cap: folders nest at most 6 below the drive. */
export const canNestUnder = (parent) => Boolean(parent) && (parent.depth ?? 0) < MAX_FOLDER_DEPTH

/**
 * The sidebar's drives: the person's own first, then those shared with them, each by name.
 * @param {Array<{_id: string, name: string, ownerId: string, parentId?: string|null}>} drives
 */
export function sortDrives(drives, userId) {
  const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''), undefined, { sensitivity: 'base' })
  const list = (Array.isArray(drives) ? drives : []).filter(isDrive)
  return {
    owned: list.filter((d) => d.ownerId === userId).sort(byName),
    shared: list.filter((d) => d.ownerId !== userId).sort(byName),
  }
}

/** The folders directly inside `parentId`, by name. */
export function childFolders(folders, parentId) {
  return (Array.isArray(folders) ? folders : [])
    .filter((f) => f.parentId === parentId)
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), undefined, { sensitivity: 'base' }))
}

/**
 * The drive, then each folder down to `folderId`. A folder that is not in this drive, or a loop in
 * the data, ends the walk at the drive (the page then shows the drive itself).
 */
export function breadcrumb(drive, folders, folderId) {
  if (!drive) return []
  const head = { id: drive._id, name: drive.name }
  if (!folderId || folderId === drive._id) return [head]
  const byId = new Map((Array.isArray(folders) ? folders : []).map((f) => [f._id, f]))
  const chain = []
  const seen = new Set()
  let at = byId.get(folderId)
  while (at && !seen.has(at._id) && at.rootId === drive._id) {
    seen.add(at._id)
    chain.unshift({ id: at._id, name: at.name })
    if (at.parentId === drive._id) return [head, ...chain]
    at = byId.get(at.parentId)
  }
  return [head]
}

/**
 * A project's page, or a folder's in it. linkKey: for someone who came by the project's link (/p/<key>), its key, kept in
 * the address (?p=) wherever they go inside that project: the server gives them their role from the key alone, so a folder
 * opened without it was "not here" for them (2026-12-22). Never for a link to another project.
 */
export function projectPath(driveId, folderId = null, linkKey = null) {
  return `/projects/${encodeURIComponent(driveId)}${folderId && folderId !== driveId ? `/${encodeURIComponent(folderId)}` : ''}${linkKey ? `?p=${encodeURIComponent(linkKey)}` : ''}`
}

/** The invite link a drive's link grant gives (/p/<accessKey>). */
export function projectLinkUrl(origin, accessKey) {
  return accessKey ? new URL(`/p/${encodeURIComponent(accessKey)}`, origin).href : ''
}

/** A slate opened from a project reached by its link carries the key, so the canvas resolves the drive's link role. */
export function slatePathInProject(shareId, linkKey = null) {
  return `/canvas/${encodeURIComponent(shareId)}${linkKey ? `?p=${encodeURIComponent(linkKey)}` : ''}`
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

/**
 * The delete-project dialog's sentence. Slates the drive's owner owns go to the trash; slates others own go back to them.
 * @param {Array<{userId: string}>} slates every slate in the drive and its folders
 */
export function deleteDriveCopy(slates, userId) {
  const list = Array.isArray(slates) ? slates : []
  const mine = list.filter((s) => s.userId === userId).length
  const others = list.length - mine
  const parts = []
  // the owner's slates go to the trash (the Slates page's delete, server/methods/slates.js deleteOwnedSlate), restorable
  // for 30 days: the dialog never says more is lost than is (posture 2026-12-11, edges B13)
  if (mine) parts.push(`${mine === 1 ? '1 of your slates moves' : `${mine} of your slates move`} to the trash, where you can restore ${mine === 1 ? 'it' : 'them'} for 30 days.`)
  if (others) parts.push(`${plural(others, 'slate owned by others goes', 'slates owned by others go')} back to ${others === 1 ? 'its owner' : 'them'}.`)
  if (!parts.length) parts.push('The project has no slates.')
  return {
    title: 'Delete this project?',
    body: `${parts.join(' ')} The project's folders and sharing are removed for good.`,
    confirm: 'Delete project',
    mine,
    others,
  }
}

/**
 * A folder is deleted when empty; otherwise its slates and folders move up a level first. `slates`
 * undefined: the count is not known here (a folder you are not in), so the words cover either case.
 */
export function deleteFolderCopy({ slates, folders = 0, parentName = 'the project' } = {}) {
  if (slates === undefined) {
    return { title: 'Delete this folder?', body: `Anything in it moves to ${parentName}. No slate is deleted.`, confirm: 'Delete folder', moveContents: true }
  }
  if (!slates && !folders) return { title: 'Delete this folder?', body: 'It is empty.', confirm: 'Delete folder', moveContents: false }
  const what = [slates && plural(slates, 'slate', 'slates'), folders && plural(folders, 'folder', 'folders')].filter(Boolean).join(' and ')
  return { title: 'Delete this folder?', body: `Its ${what} move to ${parentName}. No slate is deleted.`, confirm: 'Move and delete', moveContents: true }
}

/**
 * Whether someone may move a slate from where it is to `target` (a drive or folder, or null for
 * "not in a project"). The slate's owner moves it anywhere they edit; a manager moves any slate
 * within their drive, and takes others' slates out (back to their owner's My slates).
 */
export function canMoveSlate({ slate, userId, sourceRole = null, targetRole = null, sourceDriveId = null, targetDriveId = null, phone = false }) {
  if (phone || !slate) return false
  if (slate.userId === userId) {
    // Their own slate: out of a project any time; into one they edit; between drives only when they edit both.
    if (targetDriveId === null) return sourceDriveId !== null
    if (!atLeast(targetRole, 'editor')) return false
    return sourceDriveId === null || sourceDriveId === targetDriveId || atLeast(sourceRole, 'editor')
  }
  if (!sourceDriveId || !atLeast(sourceRole, 'manager')) return false
  return targetDriveId === null || targetDriveId === sourceDriveId
}

/**
 * The places a slate can go from the Move dialog: "Not in a project" (its owner's My slates) and
 * every drive the person may put it in, with folders listed under their drive.
 * @param {Array<{_id, name, rootId, parentId, depth, role}>} projects drives and folders the person sees (folders inherit the drive's role)
 */
export function moveTargets({ slate, userId, projects, currentProjectId = null, phone = false }) {
  const list = Array.isArray(projects) ? projects : []
  const byId = new Map(list.map((p) => [p._id, p]))
  const driveOf = (id) => { const p = byId.get(id); return p ? (p.rootId || p._id) : null }
  const roleOf = (id) => { const d = byId.get(driveOf(id)); return d?.role ?? null }
  const sourceDriveId = currentProjectId ? driveOf(currentProjectId) : null
  const sourceRole = sourceDriveId ? roleOf(sourceDriveId) : null
  const rows = []
  if (currentProjectId && canMoveSlate({ slate, userId, sourceRole, sourceDriveId, targetDriveId: null, phone })) {
    rows.push({ id: null, label: 'Not in a project', detail: slate?.userId === userId ? 'Back to My slates' : 'Back to its owner’s My slates', depth: 0 })
  }
  const drives = sortDrives(list.filter(isDrive), userId)
  for (const drive of [...drives.owned, ...drives.shared]) {
    const targetRole = drive.role ?? null
    if (!canMoveSlate({ slate, userId, sourceRole, targetRole, sourceDriveId, targetDriveId: drive._id, phone })) continue
    const walk = (parentId, depth) => {
      for (const f of childFolders(list.filter((p) => p.rootId === drive._id && p._id !== drive._id), parentId)) {
        rows.push({ id: f._id, label: f.name, depth, current: f._id === currentProjectId })
        walk(f._id, depth + 1)
      }
    }
    rows.push({ id: drive._id, label: drive.name, depth: 0, current: drive._id === currentProjectId, shared: drive.ownerId !== userId })
    walk(drive._id, 1)
  }
  return rows
}

/** The share dialog's rows: the owner first, then people and teams by role (highest first), then by name. */
export function accessRows({ drive, grants }) {
  const rows = [{ key: 'owner', kind: 'owner', name: drive?.ownerName || 'Owner', detail: drive?.ownerEmail || '', role: 'owner', removable: false }]
  for (const g of Array.isArray(grants) ? grants : []) {
    if (g.kind === 'link' || g.role === 'none') continue
    rows.push({
      key: g._id,
      kind: g.kind,
      name: g.kind === 'team' ? (g.orgName || 'A team') : (g.userName || g.email || 'Someone'),
      detail: g.kind === 'team' ? 'Everyone in this team' : (g.pending ? 'Invited, waiting until they confirm this address' : (g.addressConfirmed === false ? 'Address not confirmed' : (g.email || ''))),
      role: g.role,
      userId: g.userId || null,
      orgId: g.orgId || null,
      email: g.email || null,
      removable: true,
    })
  }
  const [owner, ...rest] = rows
  rest.sort((a, b) => (ROLE_RANK[b.role] - ROLE_RANK[a.role]) || a.name.localeCompare(b.name))
  return [owner, ...rest]
}

/** The drive's link grant: its role ('none' when there is none) and key. */
export function linkGrant(grants) {
  const link = (Array.isArray(grants) ? grants : []).find((g) => g.kind === 'link')
  return { role: link?.role && link.role !== 'none' ? link.role : 'none', accessKey: link?.accessKey || null }
}

export const looksLikeEmail = (text) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(text || '').trim())

/**
 * What an empty project offers, and only what works for this person: "Add a slate" for editors,
 * "Add a recipe" where recipes are on (enterprise code fills that one). Slates already made come in
 * by dragging them onto a folder or with a slate's Move to project… or Move to folder…, so there is no "Move slates here".
 */
export function projectEmptyState({ abilities, folder = false, filter = '' }) {
  const words = String(filter || '').trim()
  if (words) return { title: `No slates match “${words}”`, body: 'Try another word, or clear the search.', actions: [], clear: true }
  const where = folder ? 'this folder' : 'this project'
  if (!abilities?.addSlates) {
    return { title: `Nothing in ${where} yet`, body: 'Slates added here show up for everyone the project is shared with.', actions: [] }
  }
  return {
    title: `Nothing in ${where} yet`,
    body: 'Add a slate, or bring one in with Move to project… or Move to folder… on the slate. Everyone the project is shared with sees them.',
    actions: [{ id: 'add', label: 'Add a slate' }],
    recipes: Boolean(abilities.addRecipes),
  }
}

/** The address that opens a new slate in a project (/new carries it into the first save). */
export function newSlatePath(projectId) {
  return `/new?empty=1&projectId=${encodeURIComponent(projectId)}`
}

/** A refusal from a projects.* action, in words to show (the action's own reason when it gave one). */
/**
 * What Projects says of a class's project that came to this person without the class, while somebody can still get in by its
 * link (role) or by an invitation nobody has used ({ name, role, invites }).
 */
// button: what a screen reader says of the button; it begins with the words that stand on it
export function openLinkWords({ name, role, invites = 0 }) {
  const one = invites === 1
  const came = 'This class project came to you when its teacher left the team. It doesn\'t open for you, because you don\'t teach the class.'
  if (!role) return {
    open: `${invites} ${one ? 'invitation' : 'invitations'} to “${name}” ${one ? 'hasn\'t' : 'haven\'t'} been used`,
    why: came,
    press: one ? 'Cancel it' : 'Cancel them',
    button: `${one ? 'Cancel it: the unused invitation' : 'Cancel them: the unused invitations'} to “${name}”`,
    off: one ? `The invitation to “${name}” is canceled.` : `The ${invites} invitations to “${name}” are canceled.`,
  }
  const can = { viewer: 'open', commenter: 'comment on', editor: 'change' }[role] || 'open'
  return {
    open: `Anyone with the link can ${can} “${name}”`,
    why: `${came} You can turn its link off.${invites ? ` This also cancels ${invites} ${one ? 'invitation' : 'invitations'} nobody has used.` : ''}`,
    press: 'Turn off link',
    button: `Turn off link to “${name}”`,
    off: `The link to “${name}” is off${invites ? `, and ${invites} ${one ? 'invitation is' : 'invitations are'} canceled` : ''}.`,
  }
}

export function projectErrorWords(error) {
  const code = error?.error || error?.code
  const words = {
    not_found: 'This project isn’t here any more, or it was not shared with you.',
    forbidden: 'You don’t have permission to do that in this project.',
    depth: `Folders go at most ${MAX_FOLDER_DEPTH} deep.`,
    not_empty: 'Move what is in the folder out first.',
    exec_confirm: 'Confirm it in the app first.',
  }
  return words[code] || error?.reason || 'That didn’t work. Try again.'
}

/**
 * GitHub's return to a project page (?github=), for the note at the top. Only "updated" has words
 * here: an org admin who changed the Slatebox GitHub App's repository access in GitHub's own
 * settings comes back with it (enterprise/server/recipes/vendors/github/routes.mjs), and that change
 * worked. The install flow's own outcomes are the recipe setup's to show.
 */
export function githubReturnNote(search) {
  const status = new URLSearchParams(search || '').get('github')
  if (status === 'updated') return { severity: 'info', text: 'GitHub access updated. Slatebox has the repository list GitHub now allows.' }
  return null
}

// ---------- Folders, views, moves and Auto-organize (2026-11-30) ----------

/**
 * The project page's folder tree, flattened in the order it shows, the way a code host shows a
 * repository: folders by name, and a chain of folders that each hold only one folder (and no slates)
 * shown as one row ("web/app"), opening at its last folder.
 *   drive     { _id, name }
 *   folders   every folder in the drive: { _id, parentId, name, slateCount?, totalCount? }
 *   expanded  Set of folder ids that are open (the drive is always open)
 * → [{ id, ids (the chain, top first), name, level (1 = the drive's own folders), hasChildren, expanded, count, total }]
 */
export function folderTreeRows(drive, folders, expanded = new Set()) {
  const list = Array.isArray(folders) ? folders : []
  const rows = []
  const seen = new Set()
  const walk = (parentId, level) => {
    for (const folder of childFolders(list, parentId)) {
      if (seen.has(folder._id)) continue
      seen.add(folder._id)
      // follow a chain of only children that hold no slates of their own
      const ids = [folder._id]
      const names = [folder.name]
      let at = folder
      for (;;) {
        const kids = childFolders(list, at._id)
        if (kids.length !== 1 || (at.slateCount ?? 0) > 0) break
        at = kids[0]
        if (seen.has(at._id)) break
        seen.add(at._id)
        ids.push(at._id)
        names.push(at.name)
      }
      const hasChildren = childFolders(list, at._id).length > 0
      const open = hasChildren && expanded.has(at._id)
      rows.push({ id: at._id, ids, name: names.join('/'), level, hasChildren, expanded: open, count: at.slateCount ?? 0, total: folder.totalCount ?? at.totalCount ?? 0 })
      if (open) walk(at._id, level + 1)
    }
  }
  if (drive) walk(drive._id, 1)
  return rows
}

/**
 * The folder a tree row moves when it is dragged: the top of its chain. A row such as "web/app" is the
 * folder web with app inside it; dragging it moves web, and app with it (its height counts the whole
 * chain), never app alone out of an emptied web.
 */
export function treeRowFolder(folders, row) {
  const top = row?.ids?.[0] ?? row?.id
  return (Array.isArray(folders) ? folders : []).find((f) => f._id === top) || null
}

/** The folders above folderId (ids), so the tree can open the way to it. */
export function ancestorsOf(folders, folderId) {
  const byId = new Map((Array.isArray(folders) ? folders : []).map((f) => [f._id, f]))
  const out = []
  const seen = new Set()
  for (let at = byId.get(folderId); at && !seen.has(at._id); at = byId.get(at.parentId)) {
    seen.add(at._id)
    out.push(at._id)
  }
  return out
}

/** Where a folder sits below the drive (1 for the drive's own folders), from the list. */
export function depthOf(folders, folderId, driveId) {
  if (!folderId || folderId === driveId) return 0
  return ancestorsOf(folders, folderId).length
}

/** How many levels of folders sit under a folder (0 when none). */
export function heightOf(folders, folderId) {
  const kids = childFolders(folders, folderId)
  return kids.length ? 1 + Math.max(...kids.map((k) => heightOf(folders, k._id))) : 0
}

/**
 * Whether slates can go into a target (a folder or the drive) by drag and drop or Move to…: all of
 * them, each by the server's rule within one project (projects.organize.moveSlates): its owner as an
 * editor, anyone's as a manager. → { ok, reason }
 */
export function canDropSlates({ slates, userId, role, targetId, phone = false }) {
  const list = Array.isArray(slates) ? slates : []
  if (phone || !list.length || !targetId) return { ok: false, reason: 'Nothing to move.' }
  if (list.every((s) => s.projectId === targetId)) return { ok: false, reason: list.length === 1 ? 'It is here already.' : 'They are here already.' }
  const blocked = list.filter((slate) => !mayMoveSlate(slate, { userId, role }))
  if (blocked.length === list.length) return { ok: false, reason: list.length === 1 ? 'Only a slate’s owner (an editor here) or a manager can move it.' : 'Only their owners (editors here) or a manager can move them.' }
  if (blocked.length) return { ok: false, reason: `${blocked.length} of these ${list.length} slates are someone else’s: only a manager can move them. Leave them out of the selection to move the rest.` }
  return { ok: true, reason: null }
}

/** Whether this person may move this slate within its project: their own as an editor, anyone's as a manager. */
export function mayMoveSlate(slate, { userId, role }) {
  return slate?.userId === userId ? atLeast(role, 'editor') : atLeast(role, 'manager')
}

/**
 * Whether a folder can go into a target: a manager moves folders; never into itself or below it,
 * never past the depth cap. → { ok, reason }
 */
export function canDropFolder({ folder, targetId, folders, driveId, role, phone = false }) {
  if (phone || !folder || !targetId) return { ok: false, reason: 'Nothing to move.' }
  if (!atLeast(role, 'manager')) return { ok: false, reason: 'Only a manager of this project can move folders.' }
  if (folder.parentId === targetId) return { ok: false, reason: 'It is here already.' }
  if (targetId === folder._id || ancestorsOf(folders, targetId).includes(folder._id)) return { ok: false, reason: 'A folder cannot go inside itself.' }
  const depth = depthOf(folders, targetId, driveId) + 1
  if (depth + heightOf(folders, folder._id) > MAX_FOLDER_DEPTH) return { ok: false, reason: `Folders go at most ${MAX_FOLDER_DEPTH} levels deep.` }
  return { ok: true, reason: null }
}

/**
 * The Move to… dialog's rows: the drive and every folder, as a tree, each either a place to pick or
 * shown disabled with why. what: { kind: 'slates', slates } or { kind: 'folder', folder }.
 */
export function moveToRows({ drive, folders, what, userId, role, q = '' }) {
  const list = Array.isArray(folders) ? folders : []
  const words = searchFold(String(q || '').trim())
  const rows = []
  const judge = (targetId) => (what?.kind === 'folder'
    ? canDropFolder({ folder: what.folder, targetId, folders: list, driveId: drive?._id, role })
    : canDropSlates({ slates: what?.slates, userId, role, targetId }))
  if (!drive) return rows
  const top = judge(drive._id)
  rows.push({ id: drive._id, label: drive.name, depth: 0, disabled: !top.ok, reason: top.reason })
  const walk = (parentId, depth, path) => {
    for (const f of childFolders(list, parentId)) {
      const verdict = judge(f._id)
      const label = f.name
      const full = [...path, label]
      if (!words || searchFold(full.join('/')).includes(words)) rows.push({ id: f._id, label, path: full.join(' › '), depth, disabled: !verdict.ok, reason: verdict.reason })
      walk(f._id, depth + 1, full)
    }
  }
  walk(drive._id, 1, [])
  return rows
}

export const PROJECT_VIEWS = Object.freeze([
  { id: 'grid', label: 'Grid' },
  { id: 'list', label: 'List' },
  { id: 'large', label: 'Large' },
])
export const PROJECT_SORTS = Object.freeze([
  { id: 'updated', label: 'Updated', dir: 'desc' },
  { id: 'name', label: 'Name', dir: 'asc' },
  { id: 'created', label: 'Created', dir: 'desc' },
  { id: 'owner', label: 'Owner', dir: 'asc' },
])
export const DEFAULT_VIEW = Object.freeze({ view: 'grid', sort: 'updated', dir: 'desc', tree: true, nested: false })

/**
 * The view the page uses: what the server keeps for this person (projects.get view), with the
 * address's ?view= and ?sort= (and ?dir=) on top, every value checked.
 */
export function mergeView(saved, search = '') {
  const out = { ...DEFAULT_VIEW }
  const take = (from) => {
    if (!from) return
    if (PROJECT_VIEWS.some((v) => v.id === from.view)) out.view = from.view
    if (PROJECT_SORTS.some((s) => s.id === from.sort)) out.sort = from.sort
    if (from.dir === 'asc' || from.dir === 'desc') out.dir = from.dir
    if (typeof from.tree === 'boolean') out.tree = from.tree
    if (typeof from.nested === 'boolean') out.nested = from.nested
  }
  take(saved)
  const params = new URLSearchParams(search || '')
  take({ view: params.get('view'), sort: params.get('sort'), dir: params.get('dir') })
  return out
}

/** A sort chosen anew starts in its natural order: names A to Z, dates newest first. */
export function nextSort(current, sortId) {
  if (current.sort === sortId) return { ...current, dir: current.dir === 'asc' ? 'desc' : 'asc' }
  return { ...current, sort: sortId, dir: PROJECT_SORTS.find((s) => s.id === sortId)?.dir || 'desc' }
}

/** The list view's Shared column: who can open a slate in a project, in a word. */
export function sharedLabel(options, { projectSharedByLink = false } = {}) {
  if (options?.isPublic) return 'Public'
  if (options?.isUnlisted) return 'Link'
  if (projectSharedByLink) return 'Project link'
  return 'Project'
}

/** The list view's Folder column (when subfolders are listed too): the folder's path below the drive. */
export function folderPath(drive, folders, projectId) {
  if (!drive || !projectId || projectId === drive._id) return drive?.name || ''
  const crumbs = breadcrumb(drive, folders, projectId)
  return crumbs.slice(1).map((c) => c.name).join(' › ') || drive.name
}

/** A short date for list rows: today's time, this year's day and month, else the year too. */
export function shortDate(value, now = new Date()) {
  if (!value) return ''
  const at = new Date(typeof value === 'number' && value < 1e12 ? value * 1000 : value)
  if (Number.isNaN(at.getTime())) return ''
  const sameDay = at.toDateString() === now.toDateString()
  if (sameDay) return at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  const opts = at.getFullYear() === now.getFullYear() ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' }
  return at.toLocaleDateString('en-US', opts)
}

/**
 * Selecting slates on a page: a click toggles one; a shift-click selects the run from the last one
 * clicked; Ctrl/Cmd+A selects the page. → the new selection (an array of share ids, in page order).
 */
export function selectSlates({ order, selected, shareId, shift = false, anchor = null, all = false }) {
  const page = Array.isArray(order) ? order : []
  const now = new Set(Array.isArray(selected) ? selected : [])
  if (all) return [...page]
  if (shift && anchor && page.includes(anchor) && page.includes(shareId)) {
    const [a, b] = [page.indexOf(anchor), page.indexOf(shareId)].sort((x, y) => x - y)
    for (const id of page.slice(a, b + 1)) now.add(id)
  } else if (now.has(shareId)) now.delete(shareId)
  else now.add(shareId)
  return page.filter((id) => now.has(id))
}

const slatesWord = (n) => `${n} ${n === 1 ? 'slate' : 'slates'}`
/** What a move says (the snackbar and the screen-reader line). */
export function movedWords(count, folderName, slateName = '') {
  if (count === 1 && slateName) return `Moved “${slateName}” to ${folderName}.`
  return `Moved ${slatesWord(count)} to ${folderName}.`
}
/** The drag picture's words. */
export const dragWords = (count) => slatesWord(count)

/**
 * Auto-organize's cost line, before anything runs, from the meter's answer (meter.agentAllowance):
 * the free agent requests left today, Pro credits or an own key, or nothing to pay where there is no
 * meter (self-host: never a price).
 *   metered   whether this server meters agent use (Meteor.settings.public.metered)
 *   allowance meter.agentAllowance's answer: { left, perDay, words, paused? } or null (Pro credits, or no meter)
 */
/**
 * What the agent reads of a large project (projects.organize.get estimate): '' when it reads every
 * slate in full.
 */
export function organizeReadWords(estimate) {
  if (!estimate || !(estimate.slates > 0)) return ''
  const which = estimate.considered < estimate.slates
    ? `the ${estimate.considered} most recently saved of its ${estimate.slates} slates`
    : `its ${estimate.slates} slates`
  if (estimate.detail === 'short') return `This is a large project, so the agent reads ${which} with a short description and 3 note titles each.`
  if (estimate.detail === 'names') return `This is a large project, so the agent reads only the names of ${which}.`
  if (estimate.considered < estimate.slates) return `This is a large project, so the agent reads ${which}.`
  return ''
}

/**
 * The line Auto-organize shows before it runs: what it uses (a free agent request, Pro credits, or one
 * request where nothing is metered) and, for a large project, how much of it the agent reads.
 *   estimate  projects.organize.get's estimate: { slates, considered, detail, estimateMicros? }
 */
export function organizeCostLine({ metered, allowance, estimateMicros = 6000, estimate = null }) {
  const note = organizeReadWords(estimate)
  const line = (text, extra = {}) => ({ text: note ? `${text} ${note}` : text, blocked: false, ...extra })
  if (!metered) return line('Uses one agent request.')
  if (allowance) {
    if (allowance.left > 0) return line(`Uses 1 of the ${allowance.left} free agent ${allowance.left === 1 ? 'request' : 'requests'} you have left today.`)
    return { text: allowance.words || 'You have no free agent requests left today.', blocked: false, usedUp: true }
  }
  const micros = Number.isFinite(estimate?.estimateMicros) ? estimate.estimateMicros : estimateMicros
  const cents = Math.max(1, Math.round(micros / 10000))
  return line(`About $${(cents / 100).toFixed(2)} of Pro credits, or nothing on your own key.`)
}

/**
 * Auto-organize's preview: the tree after the kept moves (the folders it would make marked new, the
 * count each would hold), and the moves grouped by where they go.
 *   proposal  projects.organize.propose's answer
 *   kept      Set of moveIds kept (all movable ones by default)
 */
export function organizePreview({ drive, folders, proposal, kept }) {
  const list = Array.isArray(folders) ? folders : []
  const moves = Array.isArray(proposal?.moves) ? proposal.moves : []
  const keep = kept || new Set(moves.filter((m) => m.movable).map((m) => m.moveId))
  const fresh = new Map((proposal?.folders || []).map((f) => [f.ref, f]))
  const nameOf = (id) => (id === drive?._id ? drive?.name : fresh.get(id)?.name || list.find((f) => f._id === id)?.name || 'a folder')
  const groups = new Map()
  for (const move of moves) {
    if (!groups.has(move.to)) groups.set(move.to, { to: move.to, name: nameOf(move.to), isNew: fresh.has(move.to), moves: [] })
    groups.get(move.to).moves.push({ ...move, kept: keep.has(move.moveId) && move.movable })
  }
  // the new folders a kept move needs (with their new parents)
  const needed = new Set()
  for (const move of moves) {
    if (!keep.has(move.moveId) || !move.movable) continue
    for (let ref = move.to; fresh.has(ref) && !needed.has(ref); ref = fresh.get(ref).parentRef) needed.add(ref)
  }
  const after = [
    ...list.map((f) => ({ _id: f._id, parentId: f.parentId, name: f.name, isNew: false })),
    ...[...fresh.values()].filter((f) => needed.has(f.ref)).map((f) => ({ _id: f.ref, parentId: f.parentRef, name: f.name, isNew: true })),
  ]
  const counts = new Map()
  for (const move of moves) if (keep.has(move.moveId) && move.movable) counts.set(move.to, (counts.get(move.to) || 0) + 1)
  const keptCount = moves.filter((m) => keep.has(m.moveId) && m.movable).length
  return {
    groups: [...groups.values()].sort((a, b) => Number(b.isNew) - Number(a.isNew) || a.name.localeCompare(b.name)),
    after: after.map((f) => ({ ...f, incoming: counts.get(f._id) || 0 })),
    kept: keptCount,
    newFolders: needed.size,
    unmovable: moves.filter((m) => !m.movable).length,
  }
}

/** The banner after keeping a proposal. */
export function reorganizedWords(applied) {
  if (!applied) return ''
  const folders = applied.foldersMade ? `, ${applied.foldersMade} ${applied.foldersMade === 1 ? 'folder' : 'folders'} made` : ''
  const skipped = applied.skipped?.length ? ` ${slatesWord(applied.skipped.length)} had moved since and stayed where they are.` : ''
  return `Reorganized: ${slatesWord(applied.moved)} moved${folders}.${skipped}`
}

/** The line after undoing a reorganize, and its row in History. */
export function undoneWords(undone) {
  if (!undone) return 'Undone.'
  const back = `Undone: ${slatesWord(undone.restored ?? 0)} put back.`
  const left = undone.foldersLeft > 0 ? ` ${undone.foldersLeft} empty ${undone.foldersLeft === 1 ? 'folder stays' : 'folders stay'}: only a manager can delete folders, and a renamed one is kept.` : ''
  return `${back}${left}`
}

/**
 * How far to scroll a list in one frame while something is dragged (owner, 2026-11-30: every folder
 * reachable however far down the slate is). Within `zone` px of the list's top or bottom edge the
 * list scrolls toward that edge, faster the closer the pointer is, at most `max` px a frame; anywhere
 * else, or outside the list, 0. `top` is where the list's visible part starts under anything pinned
 * over it (the breadcrumbs), so resting on a crumb to drop there does not scroll.
 */
export function edgeScrollSpeed({ y, top, bottom, zone = 72, max = 22 }) {
  if (![y, top, bottom].every(Number.isFinite) || bottom <= top || y < top || y > bottom) return 0
  const edge = Math.min(zone, (bottom - top) / 3)
  if (edge <= 0) return 0
  const step = (depth) => Math.max(1, Math.round(max * Math.min(1, depth / edge)))
  if (y < top + edge) return -step(top + edge - y)
  if (y > bottom - edge) return step(y - (bottom - edge))
  return 0
}

/** The hint shown until a person has moved a slate once (kept on them: profile.projectsDragLearned). */
export const DRAG_HINT = 'Drag slates onto a folder to move them'
export const MOVE_HINT = 'To move a slate, open its menu and choose Move to folder.'
/** What the drop strip's Move to… says about the folders it does not show. */
export const stripHelp = (tree) => `${tree ? 'Every folder is in the tree.' : 'Every other folder is in the item’s menu, under Move to.'} Escape cancels.`
export const DRAG_LEARNED_FIELD = 'profile.projectsDragLearned'

/** The picture under the pointer while dragging: the slate's name, or how many and the first name. */
export function ghostWords(what) {
  if (what?.kind === 'folder') return what.folder?.name || 'Folder'
  const list = Array.isArray(what?.slates) ? what.slates : []
  if (list.length === 1) return list[0].name || 'Untitled slate'
  if (!list.length) return ''
  return `${slatesWord(list.length)}: ${list[0].name || 'Untitled slate'} and ${list.length - 1} more`
}

/** What screen readers hear when a drag starts. */
export function dragStartWords(what) {
  const subject = what?.kind === 'folder' ? `the folder ${what.folder?.name || ''}`.trim() : ghostWords(what)
  return `Dragging ${what?.kind === 'folder' ? subject : `“${subject}”`}. Drop it on a folder in the tree, the breadcrumbs or the Move to bar at the top. Escape cancels. Move to… does the same from the keyboard.`
}

/** Folders a person dropped into lately, newest first, at most `max` (kept per person per project). */
export function pushRecent(list, id, max = 5) {
  const had = Array.isArray(list) ? list.filter((x) => typeof x === 'string' && x !== id) : []
  return id ? [id, ...had].slice(0, max) : had.slice(0, max)
}

/**
 * The drop strip's places while dragging (pinned at the top of the page, so a slate far down has a
 * target right there): the project root, its top-level folders by name, then recently used deeper
 * folders that still exist, at most `max` in all. → [{ id, name, path, root?, recent? }]
 */
export function stripTargets({ drive, folders, recent = [], max = 8 }) {
  if (!drive) return []
  const byId = new Map((folders || []).map((f) => [f._id, f]))
  const out = [{ id: drive._id, name: drive.name, path: drive.name, root: true }]
  const top = (folders || []).filter((f) => f.parentId === drive._id).sort((a, b) => String(a.name).localeCompare(String(b.name)))
  for (const f of top) out.push({ id: f._id, name: f.name, path: f.name })
  for (const id of recent || []) {
    if (out.some((t) => t.id === id) || !byId.has(id)) continue
    const path = ancestorsOf(folders, id).slice(1).reverse().map((a) => byId.get(a)?.name).filter(Boolean).concat(byId.get(id).name).join('/')
    out.push({ id, name: byId.get(id).name, path, recent: true })
  }
  return out.slice(0, max)
}

// The live dot (owner 2026-12-07): a project whose recipes keep it up to date by themselves (on a schedule
// or on events) pulses beside its name; one whose recipes are paused never does. live is the enterprise
// slot's answer for the drive ({ running, lastRunAt }), absent where no recipe runs by itself.
const LIVE_MINUTE = 60e3
const LIVE_HOUR = 60 * LIVE_MINUTE
const LIVE_DAY = 24 * LIVE_HOUR

export function liveAgo(at, now = Date.now()) {
  const t = typeof at === 'string' || typeof at === 'number' ? new Date(at).getTime() : at instanceof Date ? at.getTime() : NaN
  if (!Number.isFinite(t)) return ''
  const d = Math.max(0, now - t)
  if (d < LIVE_MINUTE) return 'just now'
  if (d < LIVE_HOUR) return `${Math.floor(d / LIVE_MINUTE)} min ago`
  if (d < LIVE_DAY) return `${Math.floor(d / LIVE_HOUR)} h ago`
  if (d < 2 * LIVE_DAY) return 'yesterday'
  return `${Math.floor(d / LIVE_DAY)} days ago`
}

/** Whether a drive shows the live dot, and how: null (static color dot), 'live' or 'running'. */
export function liveState(drive, live) {
  if (!drive || drive.recipesPaused || !live) return null
  return live.running ? 'running' : 'live'
}

/** The dot's tooltip and screen-reader words: "Updates automatically · last run 5 min ago". */
export function liveDotLabel(live, now = Date.now()) {
  if (!live) return ''
  if (live.running) return 'Updates automatically · updating now'
  const when = liveAgo(live.lastRunAt, now)
  return when ? `Updates automatically · last run ${when}` : 'Updates automatically'
}
