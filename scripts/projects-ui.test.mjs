// Projects in the browser (design A.7): the sidebar's Projects, the project page (slates, folders,
// share like a drive, move slates in and out), /p/<accessKey>, "Add a slate" carrying the project
// into the first save, and a phone that views projects read only. The rules are pure
// (projectsModel.mjs, pendingProject.mjs); the wiring is checked in the source.
import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync, readFileSync } from 'node:fs'
import {
  LINK_ROLES, MAX_FOLDER_DEPTH, NAME_MAX, ROLE_RANK, accessRows, breadcrumb, canMoveSlate, canNestUnder, childFolders, deleteDriveCopy,
  githubReturnNote,
  deleteFolderCopy, linkGrant, looksLikeEmail, moveTargets, newSlatePath, projectAbilities, projectEmptyState, projectErrorWords,
  projectLinkUrl, projectPath, shareRoleOptions, slatePathInProject, sortDrives, validateDescription, validateProjectName,
} from '../web/app/imports/ui/components/projects/projectsModel.mjs'
import {
  folderTreeRows, ancestorsOf, canDropSlates, canDropFolder, moveToRows, mergeView, nextSort, sharedLabel, folderPath,
  selectSlates, movedWords, dragWords, organizeCostLine, organizePreview, reorganizedWords,
} from '../web/app/imports/ui/components/projects/projectsModel.mjs'
import {
  PENDING_PROJECT_KEY, PENDING_PROJECT_TTL_MS, claimProjectForSave, peekPendingProject, rememberProjectForNew,
} from '../web/app/imports/api/client/pendingProject.mjs'

const app = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')
const ui = (path) => app('imports/ui/' + path)
const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m } }
const broken = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') }, removeItem() { throw new Error('blocked') } }

test('what each project role may do matches the roles table (A.1)', () => {
  const o = projectAbilities('owner')
  assert.equal(o.deleteDrive, true)
  assert.equal(o.share, true)
  assert.equal(o.deleteFolder, true)
  const m = projectAbilities('manager')
  assert.deepEqual([m.share, m.rename, m.moveAnySlate, m.deleteFolder, m.moveFolder, m.deleteDrive], [true, true, true, true, true, false])
  const e = projectAbilities('editor')
  assert.deepEqual([e.addSlates, e.moveOwnSlates, e.createFolder, e.renameFolder], [true, true, true, true])
  assert.deepEqual([e.share, e.moveAnySlate, e.deleteFolder, e.deleteDrive], [false, false, false, false])
  for (const role of ['commenter', 'viewer']) {
    const a = projectAbilities(role)
    assert.equal(a.view, true)
    assert.equal(a.readOnly, true)
    assert.ok(Object.entries(a).filter(([k]) => !['view', 'readOnly'].includes(k)).every(([, v]) => v === false), role)
  }
  const none = projectAbilities(null)
  assert.equal(none.view, false)
})

test('a phone views a project: no control that changes it, whatever the role', () => {
  const a = projectAbilities('owner', { phone: true })
  assert.equal(a.view, true)
  assert.equal(a.readOnly, true)
  for (const [k, v] of Object.entries(a)) if (!['view', 'readOnly'].includes(k)) assert.equal(v, false, k)
  assert.equal(canMoveSlate({ slate: { userId: 'u' }, userId: 'u', targetDriveId: 'd', targetRole: 'owner', phone: true }), false)
})

test('owners and managers share up to manager; links stop at editor; nobody else shares', () => {
  assert.deepEqual(shareRoleOptions('owner'), ['viewer', 'commenter', 'editor', 'manager'])
  assert.deepEqual(shareRoleOptions('manager'), ['viewer', 'commenter', 'editor', 'manager'])
  assert.deepEqual(shareRoleOptions('editor'), [])
  assert.deepEqual(shareRoleOptions(null), [])
  assert.deepEqual([...LINK_ROLES], ['none', 'viewer', 'commenter', 'editor'])
  assert.ok(ROLE_RANK.owner > ROLE_RANK.manager && ROLE_RANK.manager > ROLE_RANK.editor && ROLE_RANK.editor > ROLE_RANK.commenter && ROLE_RANK.commenter > ROLE_RANK.viewer)
})

test('names are 1..120 characters and descriptions at most 2000', () => {
  assert.equal(validateProjectName('  Platform  ').value, 'Platform')
  assert.equal(validateProjectName('   ').ok, false)
  assert.equal(validateProjectName(undefined).ok, false)
  assert.equal(validateProjectName('x'.repeat(NAME_MAX)).ok, true)
  assert.equal(validateProjectName('x'.repeat(NAME_MAX + 1)).ok, false)
  assert.equal(validateDescription('').ok, true)
  assert.equal(validateDescription('x'.repeat(2001)).ok, false)
})

const drive = { _id: 'd1', rootId: 'd1', parentId: null, depth: 0, name: 'Platform', ownerId: 'ana', role: 'owner' }
const folders = [
  { _id: 'f1', rootId: 'd1', parentId: 'd1', depth: 1, name: 'Services', role: 'owner' },
  { _id: 'f2', rootId: 'd1', parentId: 'f1', depth: 2, name: 'Billing', role: 'owner' },
  { _id: 'f3', rootId: 'd1', parentId: 'f2', depth: 3, name: 'Old', role: 'owner' },
  { _id: 'f0', rootId: 'd1', parentId: 'd1', depth: 1, name: 'archive', role: 'owner' },
]

test('the breadcrumb walks a folder up to its drive, and stops at the drive on bad data', () => {
  assert.deepEqual(breadcrumb(drive, folders, null), [{ id: 'd1', name: 'Platform' }])
  assert.deepEqual(breadcrumb(drive, folders, 'f2').map((c) => c.name), ['Platform', 'Services', 'Billing'])
  assert.deepEqual(breadcrumb(drive, folders, 'f3').map((c) => c.id), ['d1', 'f1', 'f2', 'f3'])
  assert.deepEqual(breadcrumb(drive, folders, 'nope'), [{ id: 'd1', name: 'Platform' }])
  const loop = [{ _id: 'a', rootId: 'd1', parentId: 'b', name: 'A' }, { _id: 'b', rootId: 'd1', parentId: 'a', name: 'B' }]
  assert.deepEqual(breadcrumb(drive, loop, 'a'), [{ id: 'd1', name: 'Platform' }])
  const otherDrive = [{ _id: 'x', rootId: 'd9', parentId: 'd9', name: 'X' }]
  assert.deepEqual(breadcrumb(drive, otherDrive, 'x'), [{ id: 'd1', name: 'Platform' }])
})

// Restated (project folders, 2026-11-30): the cap is six (the server's, project-roles.mjs); the boundary
// is checked the same way: five deep takes a folder, six deep takes none.
test('folders list by name and nest at most 6 below the drive', () => {
  assert.deepEqual(childFolders(folders, 'd1').map((f) => f.name), ['archive', 'Services'])
  assert.equal(MAX_FOLDER_DEPTH, 6)
  assert.equal(canNestUnder(drive), true)
  assert.equal(canNestUnder(folders[1]), true)
  assert.equal(canNestUnder(folders[2]), true, 'a folder 3 deep takes another now')
  assert.equal(canNestUnder({ ...folders[2], depth: 5 }), true)
  assert.equal(canNestUnder({ ...folders[2], depth: 6 }), false, 'a folder 6 deep takes no folder')
})

test('the sidebar lists the person’s own drives first, then shared ones, never folders', () => {
  const list = [
    { _id: 's', parentId: null, ownerId: 'bo', name: 'Alpha' },
    { _id: 'b', parentId: null, ownerId: 'ana', name: 'zeta' },
    { _id: 'a', parentId: null, ownerId: 'ana', name: 'Beta' },
    { _id: 'f', parentId: 'a', ownerId: 'ana', name: 'A folder' },
  ]
  const { owned, shared } = sortDrives(list, 'ana')
  assert.deepEqual(owned.map((d) => d._id), ['a', 'b'])
  assert.deepEqual(shared.map((d) => d._id), ['s'])
  assert.deepEqual(sortDrives(null, 'ana'), { owned: [], shared: [] })
})

test('paths: the project page, its link, and a slate opened through a link carries the key', () => {
  assert.equal(projectPath('d1'), '/projects/d1')
  assert.equal(projectPath('d1', 'd1'), '/projects/d1')
  assert.equal(projectPath('d1', 'f2'), '/projects/d1/f2')
  // someone who came by the project's link keeps its key, in a folder too (2026-12-22: no folder opened for them)
  assert.equal(projectPath('d1', null, 'key1'), '/projects/d1?p=key1')
  assert.equal(projectPath('d1', 'f2', 'key1'), '/projects/d1/f2?p=key1')
  assert.equal(projectLinkUrl('https://app.slatebox.com', 'K'.repeat(24)), `https://app.slatebox.com/p/${'K'.repeat(24)}`)
  assert.equal(projectLinkUrl('https://app.slatebox.com', null), '')
  assert.equal(slatePathInProject('abc'), '/canvas/abc')
  assert.equal(slatePathInProject('abc', 'key1'), '/canvas/abc?p=key1')
  assert.equal(newSlatePath('f2'), '/new?empty=1&projectId=f2')
})

test('deleting a drive says how many of your slates go to the trash and how many go back to their owners', () => {
  const slates = [{ userId: 'ana' }, { userId: 'ana' }, { userId: 'bo' }, { userId: 'cy' }, { userId: 'cy' }, { userId: 'cy' }]
  const copy = deleteDriveCopy(slates, 'ana')
  // posture 2026-12-11, edges B13: the owner's slates go to the 30-day trash (deleteOwnedSlate), so the dialog says so
  assert.match(copy.body, /^2 of your slates move to the trash, where you can restore them for 30 days\. 4 slates owned by others go back to them\./)
  assert.match(deleteDriveCopy([{ userId: 'ana' }], 'ana').body, /^1 of your slates moves to the trash, where you can restore it for 30 days\./)
  assert.doesNotMatch(copy.body, /will be deleted|cannot be undone/, 'never more lost than is')
  assert.equal(copy.mine, 2)
  assert.equal(copy.others, 4)
  assert.match(deleteDriveCopy([{ userId: 'bo' }], 'ana').body, /^1 slate owned by others goes back to its owner\./)
  assert.match(deleteDriveCopy([], 'ana').body, /^The project has no slates\./)
  assert.match(copy.body, /The project's folders and sharing are removed for good\.$/, 'what does not come back is said plainly')
})

test('deleting a folder moves what is in it up a level; an empty one just goes', () => {
  assert.equal(deleteFolderCopy({ slates: 0 }).moveContents, false)
  assert.equal(deleteFolderCopy({ slates: 0 }).body, 'It is empty.')
  assert.deepEqual([deleteFolderCopy({}).moveContents, deleteFolderCopy({}).body], [true, 'Anything in it moves to the project. No slate is deleted.'], 'unknown counts never claim it is empty')
  const c = deleteFolderCopy({ slates: 3, folders: 1, parentName: '“Platform”' })
  assert.equal(c.moveContents, true)
  assert.equal(c.body, 'Its 3 slates and 1 folder move to “Platform”. No slate is deleted.')
})

test('moving slates: owners move their own; managers tidy within their drive; others cannot', () => {
  const mine = { userId: 'ana' }
  const theirs = { userId: 'bo' }
  // into a drive the owner edits, from My slates
  assert.equal(canMoveSlate({ slate: mine, userId: 'ana', targetDriveId: 'd1', targetRole: 'editor' }), true)
  assert.equal(canMoveSlate({ slate: mine, userId: 'ana', targetDriveId: 'd1', targetRole: 'commenter' }), false)
  // out, any time, for the owner
  assert.equal(canMoveSlate({ slate: mine, userId: 'ana', sourceDriveId: 'd1', sourceRole: 'viewer', targetDriveId: null }), true)
  // between drives needs editor on both
  assert.equal(canMoveSlate({ slate: mine, userId: 'ana', sourceDriveId: 'd1', sourceRole: 'viewer', targetDriveId: 'd2', targetRole: 'editor' }), false)
  assert.equal(canMoveSlate({ slate: mine, userId: 'ana', sourceDriveId: 'd1', sourceRole: 'editor', targetDriveId: 'd2', targetRole: 'editor' }), true)
  // a manager moves someone else's slate within the drive, or out (back to its owner)
  assert.equal(canMoveSlate({ slate: theirs, userId: 'ana', sourceDriveId: 'd1', sourceRole: 'manager', targetDriveId: 'd1', targetRole: 'manager' }), true)
  assert.equal(canMoveSlate({ slate: theirs, userId: 'ana', sourceDriveId: 'd1', sourceRole: 'manager', targetDriveId: null }), true)
  assert.equal(canMoveSlate({ slate: theirs, userId: 'ana', sourceDriveId: 'd1', sourceRole: 'manager', targetDriveId: 'd2', targetRole: 'owner' }), false)
  assert.equal(canMoveSlate({ slate: theirs, userId: 'ana', sourceDriveId: 'd1', sourceRole: 'editor', targetDriveId: 'd1', targetRole: 'editor' }), false)
  assert.equal(canMoveSlate({ slate: theirs, userId: 'ana', targetDriveId: 'd1', targetRole: 'owner' }), false)
})

test('the Move dialog lists only places the slate can go, folders under their drive', () => {
  const projects = [
    drive, ...folders,
    { _id: 'd2', rootId: 'd2', parentId: null, depth: 0, name: 'Shared', ownerId: 'bo', role: 'viewer' },
    { _id: 'd3', rootId: 'd3', parentId: null, depth: 0, name: 'Design', ownerId: 'bo', role: 'editor' },
  ]
  const rows = moveTargets({ slate: { userId: 'ana' }, userId: 'ana', projects })
  assert.deepEqual(rows.map((r) => r.id), ['d1', 'f0', 'f1', 'f2', 'f3', 'd3'])
  assert.deepEqual(rows.map((r) => r.depth), [0, 1, 1, 2, 3, 0])
  assert.equal(rows.find((r) => r.id === 'd3').shared, true)
  const inside = moveTargets({ slate: { userId: 'ana', projectId: 'f1' }, userId: 'ana', projects, currentProjectId: 'f1' })
  assert.equal(inside[0].id, null)
  assert.equal(inside[0].label, 'Not in a project')
  assert.equal(inside.find((r) => r.id === 'f1').current, true)
  // a manager with someone else's slate sees only their own drive (and out)
  const managed = moveTargets({ slate: { userId: 'bo' }, userId: 'ana', projects, currentProjectId: 'f1' })
  assert.deepEqual(managed.map((r) => r.id), [null, 'd1', 'f0', 'f1', 'f2', 'f3'])
  assert.equal(managed[0].detail, 'Back to its owner’s My slates')
})

test('the share dialog lists the owner first, then by role; link and none grants are not people', () => {
  const grants = [
    { _id: 'link_d1', kind: 'link', role: 'viewer', accessKey: 'K' },
    { _id: 'user_bo_d1', kind: 'user', userId: 'bo', userName: 'Bo', role: 'viewer' },
    { _id: 'user_cy_d1', kind: 'user', userId: 'cy', userName: 'Cy', role: 'manager' },
    { _id: 'team_t_d1', kind: 'team', orgId: 't', orgName: 'Acme', role: 'editor' },
    { _id: 'user_x_d1', kind: 'user', email: 'new@acme.com', pending: true, role: 'commenter' },
    { _id: 'user_gone_d1', kind: 'user', userId: 'gone', role: 'none' },
  ]
  const rows = accessRows({ drive: { ownerName: 'Ana' }, grants })
  assert.deepEqual(rows.map((r) => r.name), ['Ana', 'Cy', 'Acme', 'new@acme.com', 'Bo'])
  assert.equal(rows[0].removable, false)
  assert.equal(rows[2].detail, 'Everyone in this team')
  assert.equal(rows[3].detail, 'Invited, waiting until they confirm this address')
  assert.deepEqual(accessRows({ drive: {}, grants: [{ _id: 'u', kind: 'user', userId: 'dan', name: 'Dan', addressConfirmed: false, role: 'viewer' }] })[1].detail, 'Address not confirmed')
  assert.deepEqual(linkGrant(grants), { role: 'viewer', accessKey: 'K' })
  assert.deepEqual(linkGrant([]), { role: 'none', accessKey: null })
  assert.equal(looksLikeEmail('a@b.co'), true)
  assert.equal(looksLikeEmail('nope'), false)
})

test('an empty project offers only what works for this person', () => {
  const editor = projectEmptyState({ abilities: projectAbilities('editor') })
  // Restated (owner, 2026-11-30): "Move slates here" is gone; slates come in by drag and drop or a slate's Move to…
  assert.deepEqual(editor.actions.map((a) => a.label), ['Add a slate'])
  assert.match(editor.body, /Move to project… or Move to folder…/)
  assert.equal(editor.recipes, true)
  const viewer = projectEmptyState({ abilities: projectAbilities('viewer') })
  assert.deepEqual(viewer.actions, [])
  assert.equal(viewer.recipes, undefined)
  const phone = projectEmptyState({ abilities: projectAbilities('owner', { phone: true }) })
  assert.deepEqual(phone.actions, [])
  assert.match(projectEmptyState({ abilities: projectAbilities('owner'), folder: true }).title, /this folder/)
  assert.equal(projectEmptyState({ abilities: projectAbilities('owner'), filter: 'api' }).clear, true)
})

test('refusals read as sentences', () => {
  assert.match(projectErrorWords({ error: 'forbidden' }), /permission/)
  assert.equal(projectErrorWords({ error: 'odd', reason: 'Because.' }), 'Because.')
  assert.equal(projectErrorWords(null), 'That didn’t work. Try again.')
})

test('"Add a slate" waits for the new slate’s first save, once, and lapses after 15 minutes', () => {
  const s = memory()
  rememberProjectForNew(s, 'd1', 1000)
  assert.equal(peekPendingProject(s, 2000), 'd1')
  assert.equal(claimProjectForSave(s, 2000), 'd1')
  assert.equal(claimProjectForSave(s, 3000), null, 'claimed once')
  rememberProjectForNew(s, 'd1', 0)
  assert.equal(claimProjectForSave(s, PENDING_PROJECT_TTL_MS + 1), null, 'stale')
  assert.equal(s.m.has(PENDING_PROJECT_KEY), false, 'a stale choice is cleared too')
  rememberProjectForNew(s, 'd1', 0)
  rememberProjectForNew(s, null, 10)
  assert.equal(claimProjectForSave(s, 20), null, '/new without a project forgets it')
  rememberProjectForNew(s, '<script>', 0)
  assert.equal(claimProjectForSave(s, 1), null, 'only an id')
  assert.doesNotThrow(() => rememberProjectForNew(broken, 'd1'))
  assert.equal(claimProjectForSave(broken), null)
  assert.equal(claimProjectForSave(null), null)
})

test('the first save of a new slate carries the project; /new remembers it', () => {
  const create = app('imports/api/client/createSlate.js')
  assert.match(create, /claimProjectForSave\(sessionStore\(\)\)/)
  assert.match(create, /\.\.\.\(projectId && \{ projectId \}\)/)
  // A new slate is made by Canvas.jsx's first save (saveSlateLite.js), which reaches the server before
  // createSlate's queued one (saveSlate.js): it must carry the project too (test.slatebox.com,
  // 2026-11-27: it did not, so "Add a slate" made the slate in My slates instead of the project).
  assert.match(create, /slate\.newSlateProjectId = projectId \|\| null/)
  const canvas = ui('pages/Canvas.jsx')
  assert.match(canvas, /firstSave\.current = async \(\) => \{\n\s*const projectId = slate\.current\.newSlateProjectId\n\s*try \{\n\s*await saveSlateLite\(\{ \.\.\.made, \.\.\.\(projectId && \{ projectId \}\) \}\)/)
  // a project that takes no slates from this person: made in My slates, and they are told where it is
  assert.match(canvas, /if \(!projectId \|\| !refusalOf\(error\)\) throw error\n\s*slate\.current\.newSlateProjectId = null\n\s*await saveSlateLite\(made\)\n\s*setGlobalMessage\(placedHereNotice\(\)\)/)
  assert.match(canvas, /await firstSave\.current\(\)\.catch\(\(error\) => unsavedFailed\(id, error\)\)/)
  const lite = app('imports/api/client/saveSlateLite.js')
  assert.match(lite, /^function saveRequest\(\{[\s\S]*?^\s+projectId,\n\}\) \{/m)
  assert.match(lite, /const request = \{[\s\S]*?\.\.\.\(projectId && \{ projectId \}\),\n\s+\}/)
  assert.match(lite, /const \{ exportedSlate, request \} = saveRequest\(options\)\n\s+const stoodOn = .*\n\s+const result = await Meteor\.callAsync\(CONSTANTS\.methods\.slates\.update, request\)/)
  assert.match(app('imports/api/client/saveSlate.js'), /\.\.\.\(uopts\.projectId && \{ projectId: uopts\.projectId \}\)/)
  assert.match(app('client/main.jsx'), /rememberProjectForNew\(window\.sessionStorage, new URLSearchParams\(search\)\.get\('projectId'\)\)/)
})

test('routes: /projects, /projects/:projectId/:folderId? (signed in) and /p/:accessKey (anyone)', () => {
  const routes = ui('SBRoutes.jsx')
  assert.match(routes, /<Route path="\/projects" element=\{<PrivateRoute><Projects \/><\/PrivateRoute>\} \/>/)
  assert.match(routes, /<Route path="\/projects\/:projectId\/:folderId\?" element=\{<ProjectRoute \/>\} \/>/)
  assert.match(routes, /const page = <PrivateRoute><ProjectFor \/><\/PrivateRoute>/) // a guest first where the address has a link's key: project-link-route.test.mjs
  assert.match(routes, /<Route path="\/p\/:accessKey" element=\{<ProjectLink \/>\} \/>/)
  assert.match(routes, /lazy\(\(\) => import\('\.\/pages\/Project'\)\)/)
  const link = ui('pages/ProjectLink.jsx')
  assert.match(link, /createAnonymousUser\(\)/)
  assert.match(link, /projectsApi\.get\(\{ accessKey \}\)/)
  assert.match(link, /projectPath\(answer\.drive\._id, null, accessKey\)/)
})

test('the sidebar has Projects, expanding to the person’s drives and New project', () => {
  const main = ui('Main.jsx')
  assert.match(main, /title: 'Projects',\s*path: '\/projects'/)
  assert.match(main, /nested: \(onNavigate\) => <ProjectsNav/)
  assert.match(main, /item\.nested && !collapsed \? \[link, item\.nested\(onNavigate\)\] : link/)
  const nav = ui('components/projects/ProjectsNav.jsx')
  assert.match(nav, /sortDrives\(/)
  assert.match(nav, /\{!phone && \(/, 'no New project on a phone')
  assert.match(nav, /New project/)
})

test('the project page lists slates with the same cards, and its own header, folders, Share and Recipes slot', () => {
  const page = ui('pages/Project.jsx')
  assert.match(page, /<DisplaySlates [^>]*type="project" projectId=\{listId\} linkKey=\{linkKey\} projectRole=\{ownRole\} linkOnly=\{Boolean\(linkKey\) && !ownRole\}/)
  assert.match(page, /projectAbilities\(ownRole, \{ phone \}\)/)
  assert.match(page, /<EnterpriseSlot name="project\.recipes"/)
  assert.match(page, /<EnterpriseSlot name="project\.addRecipe"/)
  assert.match(page, /\{abilities\.share && <ProjectShareDialog/)
  // the Share window on a phone: its column and its list of people are never wider than the window (a long address wraps)
  const share = ui('components/projects/ProjectShareDialog.jsx')
  assert.match(share, /<DialogContent dividers sx=\{\{ display: 'grid', gridTemplateColumns: 'minmax\(0, 1fr\)'/)
  assert.match(share, /aria-label="People with access" sx=\{\{[^}]*gridTemplateColumns: 'minmax\(0, 1fr\)'/)
  const header = ui('components/projects/ProjectHeader.jsx')
  assert.match(header, /<EnterpriseSlot name="project\.recipesTab"/)
  assert.match(header, /\{abilities\.share && <Button[\s\S]{0,200}?>Share<\/Button>\}/)
  assert.match(header, /\{abilities\.addSlates && <Button/)
  assert.match(header, /role="tablist"/)
  const list = ui('components/DisplaySlates.jsx')
  // Restated (project folders): the project's list also sends the person's sort and whether subfolders are listed.
  assert.match(list, /\.\.\.\(type === 'project' && \{\s*projectId,\s*\.\.\.\(linkKey && \{ linkKey \}\),\s*\.\.\.\(projectView && \{ sort: projectView\.sort, dir: projectView\.dir, nested: projectView\.nested === true \}\),\s*\}\)/)
  // (a phone adds to My slates too since 2026-12-03; a project draws its own Add a slate, never on a phone)
  assert.match(list, /showAdd=\{type !== 'project'\}/)
  assert.match(list, /slatePathInProject\(slate\.shareId, linkKey\)/)
  assert.match(list, /type === 'mine' && !phoneView && \(/, 'no select-and-delete on someone else’s project slates')
  assert.match(ui('components/Title.jsx'), /\{headerMessage && <Typography variant="h5" component="h1"/, 'no empty heading on a project page')
})

test('a slate’s menu moves it to a project; the library’s Add to a slate looks in projects too', () => {
  const menu = ui('components/SlateMenu.jsx')
  assert.match(menu, /Move to project…/)
  assert.match(menu, /<MoveToProjectDialog /)
  assert.match(menu, /ROLE_RANK\[projectRole\] \?\? 0\) >= ROLE_RANK\.manager/)
  const add = ui('components/library/gallery/AddToSlateDialog.jsx')
  assert.match(add, /type: 'project', projectId/)
  assert.match(add, />My slates</)
})

test('a slate’s menu offers Delete to its owner and the project’s owner, as the server allows, and to nobody by a link', async () => {
  const { mayDeleteSlate } = await import('../web/app/imports/ui/components/projects/projectsModel.mjs')
  const slate = { userId: 'ana', projectId: 'p' }
  for (const [role, may] of [['owner', true], ['manager', false], ['editor', false], ['viewer', false]]) {
    assert.equal(mayDeleteSlate({ userId: 'ben', slate, projectRole: role }), may, role)
    assert.equal(mayDeleteSlate({ userId: 'ana', slate, projectRole: role }), true, `${role}, their own`)
  }
  assert.equal(mayDeleteSlate({ userId: 'ben', slate, linkOnly: true }), false)
  assert.equal(mayDeleteSlate({ userId: 'ana', slate, linkOnly: true }), true)
  // a list that does not know the role (Team slates), and a slate in no project: its owner's alone
  assert.equal(mayDeleteSlate({ userId: 'ben', slate }), false)
  assert.equal(mayDeleteSlate({ userId: 'ana', slate }), true)
  assert.equal(mayDeleteSlate({ userId: 'ben', slate: { userId: 'ana' } }), false)
  assert.equal(mayDeleteSlate({ userId: null, slate: {} }), false)
  assert.match(ui('components/SlateMenu.jsx'), /\{mayDeleteSlate\(\{ userId: Meteor\.userId\(\), slate, projectRole, linkOnly \}\) && \(/)
})

test('the projects client calls the projects.* actions by id', () => {
  const api = app('imports/api/client/projects.js')
  for (const id of ['list', 'get', 'create', 'update', 'delete', 'slates', 'moveSlate', 'access', 'share', 'organize.moveSlates', 'view.set', 'organize.get']) {
    assert.match(api, new RegExp(`call\\('projects\\.${id.replace('.', '\\.')}'`), id)
  }
  // what costs an agent request or moves many slates carries a key per press, so a resend is never applied twice
  for (const id of ['propose', 'apply', 'undo']) assert.match(api, new RegExp(`once\\('projects\\.organize\\.${id}'`), id)
  assert.match(api, /idempotencyKey: Random\.id\(24\)/)
})

test('project copy is sentence case, says agent not AI, and uses US spelling', () => {
  const files = ['pages/Project.jsx', 'pages/Projects.jsx', 'pages/ProjectLink.jsx', 'components/projects/ProjectHeader.jsx',
    'components/projects/ProjectFolders.jsx', 'components/projects/ProjectShareDialog.jsx', 'components/projects/MoveToProjectDialog.jsx',
    'components/projects/NewProjectDialog.jsx', 'components/projects/ProjectsNav.jsx',
    'components/projects/projectsModel.mjs', 'components/projects/ProjectTree.jsx', 'components/projects/ProjectViewBar.jsx',
    'components/projects/MoveToFolderDialog.jsx', 'components/projects/OrganizeDialog.jsx', 'components/projects/ProjectSlateTable.jsx',
    'components/projects/ClassLinksLeftOpen.jsx']
  for (const f of files) {
    const src = ui(f)
    assert.doesNotMatch(src, /\bAI\b/, f)
    assert.doesNotMatch(src, /colour|organis|behaviour|cancell?ed by|favourite/i, f)
    assert.doesNotMatch(src, />(New Project|Add A Slate|Move Slates Here|Make A New Link|Copy Link|Delete Project|New Folder)</, f)
  }
})

// test.slatebox.com, 2026-11-27: New project sent orgId, which projects.create does not take
// (additionalProperties: false), so every project made from the dialog was refused. Each field the
// browser sends to projects.create is one the action accepts.
test('New project and New folder send projects.create only the fields it takes', async () => {
  const { default: action } = await import('../web/app/server/actions/projects-create.mjs').then((m) => ({ default: Object.values(m).find((v) => v?.id === 'projects.create') }))
  const accepted = new Set(Object.keys(action.input.properties))
  for (const [file, pattern] of [['components/projects/NewProjectDialog.jsx', /projectsApi\.create\(\{([\s\S]*?)\}\)/], ['components/projects/ProjectFolders.jsx', /projectsApi\.create\(\{([^}]*)\}\)/]]) {
    const body = ui(file).match(pattern)?.[1]
    assert.ok(body, `${file} calls projectsApi.create with an object`)
    const keys = [...body.matchAll(/(?:^|[,{\s])([A-Za-z]+)\s*(?=:|,|$)/gm)].map((m) => m[1]).filter((k) => !/^(nameCheck|descriptionCheck|value|hereId)$/.test(k))
    assert.ok(keys.length > 0, file)
    for (const key of keys) assert.ok(accepted.has(key), `${file} sends ${key}, which projects.create does not take`)
  }
})

test('GitHub\'s settings return (?github=updated) is a neutral note on Projects and a project, dismissed by dropping the param', () => {
  assert.deepEqual(githubReturnNote('?github=updated'), { severity: 'info', text: 'GitHub access updated. Slatebox has the repository list GitHub now allows.' })
  assert.equal(githubReturnNote('github=updated&tab=recipes').severity, 'info')
  for (const search of ['', '?github=', '?github=refused', '?github=<b>', null, undefined]) assert.equal(githubReturnNote(search), null, String(search))
  for (const page of ['pages/Projects.jsx', 'pages/Project.jsx']) {
    const src = ui(page)
    assert.match(src, /githubReturnNote\(params\.toString\(\)\)/, page)
    assert.match(src, /data-github-returned=""/, page)
    assert.match(src, /params\.delete\('github'\)/, page)
  }
})

// ---------- Folders, views, moves and Auto-organize (2026-11-30) ----------

const repo = { _id: 'd1', name: 'Architecture' }
const tree = [
  { _id: 'sb', parentId: 'd1', name: 'slatebox', slateCount: 2, totalCount: 42 },
  { _id: 'web', parentId: 'sb', name: 'web', slateCount: 0, totalCount: 31 },
  { _id: 'app', parentId: 'web', name: 'app', slateCount: 0, totalCount: 31 },
  { _id: 'srv', parentId: 'app', name: 'server', slateCount: 14, totalCount: 14 },
  { _id: 'imp', parentId: 'app', name: 'imports', slateCount: 11, totalCount: 11 },
  { _id: 'ent', parentId: 'sb', name: 'enterprise', slateCount: 9, totalCount: 9 },
  { _id: 'mod', parentId: 'd1', name: 'Modules', slateCount: 0, totalCount: 0 },
]

test('the folder tree reads like a repository: by name, one-child chains in one row, open folders show theirs', () => {
  assert.deepEqual(folderTreeRows(repo, tree).map((r) => [r.name, r.level, r.hasChildren]), [['Modules', 1, false], ['slatebox', 1, true]])
  const open = folderTreeRows(repo, tree, new Set(['sb', 'app']))
  assert.deepEqual(open.map((r) => [r.name, r.level]), [['Modules', 1], ['slatebox', 1], ['enterprise', 2], ['web/app', 2], ['imports', 3], ['server', 3]])
  const chain = open.find((r) => r.name === 'web/app')
  assert.deepEqual([chain.id, chain.ids, chain.total], ['app', ['web', 'app'], 31])
  assert.deepEqual(ancestorsOf(tree, 'srv'), ['srv', 'app', 'web', 'sb'])
  // a loop in the data ends the walk
  assert.deepEqual(folderTreeRows(repo, [{ _id: 'a', parentId: 'b', name: 'a' }, { _id: 'b', parentId: 'a', name: 'b' }]), [])
})

test('drop targets follow the server: own slates as an editor, anyone\'s as a manager; folders by managers within the cap', () => {
  const mine = { shareId: 's1', userId: 'ana', projectId: 'd1' }
  const theirs = { shareId: 's2', userId: 'bo', projectId: 'd1' }
  assert.equal(canDropSlates({ slates: [mine], userId: 'ana', role: 'editor', targetId: 'srv' }).ok, true)
  assert.equal(canDropSlates({ slates: [mine, theirs], userId: 'ana', role: 'editor', targetId: 'srv' }).ok, false)
  assert.equal(canDropSlates({ slates: [mine, theirs], userId: 'ana', role: 'manager', targetId: 'srv' }).ok, true)
  assert.equal(canDropSlates({ slates: [mine], userId: 'ana', role: 'viewer', targetId: 'srv' }).ok, false)
  assert.equal(canDropSlates({ slates: [mine], userId: 'ana', role: 'owner', targetId: 'd1' }).reason, 'It is here already.')
  assert.equal(canDropSlates({ slates: [mine], userId: 'ana', role: 'owner', targetId: 'srv', phone: true }).ok, false)
  const sb = tree[0]
  assert.equal(canDropFolder({ folder: sb, targetId: 'srv', folders: tree, driveId: 'd1', role: 'owner' }).reason, 'A folder cannot go inside itself.')
  assert.equal(canDropFolder({ folder: tree[5], targetId: 'srv', folders: tree, driveId: 'd1', role: 'editor' }).ok, false)
  assert.equal(canDropFolder({ folder: tree[5], targetId: 'srv', folders: tree, driveId: 'd1', role: 'manager' }).ok, true)
  // slatebox (3 levels under it) cannot go below depth 2 any more: 3 + 1 + 3 > 6
  const deep = [...tree, { _id: 'x1', parentId: 'mod', name: 'x1' }, { _id: 'x2', parentId: 'x1', name: 'x2' }]
  assert.equal(canDropFolder({ folder: sb, targetId: 'x2', folders: deep, driveId: 'd1', role: 'owner' }).ok, false)
  assert.equal(canDropFolder({ folder: sb, targetId: 'x1', folders: deep, driveId: 'd1', role: 'owner' }).ok, true)
})

test('Move to… lists the drive and every folder as a tree, with the places it cannot go disabled and why', () => {
  const rows = moveToRows({ drive: repo, folders: tree, what: { kind: 'slates', slates: [{ shareId: 's1', userId: 'ana', projectId: 'srv' }] }, userId: 'ana', role: 'editor' })
  assert.deepEqual(rows.slice(0, 3).map((r) => [r.label, r.depth]), [['Architecture', 0], ['Modules', 1], ['slatebox', 1]])
  assert.equal(rows.find((r) => r.id === 'srv').disabled, true)
  assert.equal(rows.find((r) => r.id === 'srv').reason, 'It is here already.')
  assert.equal(rows.find((r) => r.id === 'imp').disabled, false)
  const found = moveToRows({ drive: repo, folders: tree, what: { kind: 'slates', slates: [{ shareId: 's1', userId: 'ana', projectId: 'srv' }] }, userId: 'ana', role: 'editor', q: 'app/imp' })
  assert.deepEqual(found.map((r) => r.label), ['Architecture', 'imports'])
  assert.equal(found[1].path, 'slatebox › web › app › imports')
  const folderRows = moveToRows({ drive: repo, folders: tree, what: { kind: 'folder', folder: tree[1] }, userId: 'ana', role: 'manager' })
  assert.equal(folderRows.find((r) => r.id === 'app').reason, 'A folder cannot go inside itself.')
})

test('views: the saved one, then the address; sorts start in their natural order; list columns', () => {
  assert.deepEqual(mergeView(null), { view: 'grid', sort: 'updated', dir: 'desc', tree: true, nested: false })
  assert.deepEqual(mergeView({ view: 'list', sort: 'name', dir: 'asc', tree: false }, '?view=large&sort=bogus'), { view: 'large', sort: 'name', dir: 'asc', tree: false, nested: false })
  assert.deepEqual(nextSort({ sort: 'updated', dir: 'desc' }, 'name'), { sort: 'name', dir: 'asc' })
  assert.deepEqual(nextSort({ sort: 'name', dir: 'asc' }, 'name'), { sort: 'name', dir: 'desc' })
  assert.equal(sharedLabel({ isPublic: true }), 'Public')
  assert.equal(sharedLabel({ isUnlisted: true }), 'Link')
  assert.equal(sharedLabel({}, { projectSharedByLink: true }), 'Project link')
  assert.equal(sharedLabel({}), 'Project')
  assert.equal(folderPath(repo, tree.map((f) => ({ ...f, rootId: 'd1' })), 'srv'), 'slatebox › web › app › server')
  assert.equal(folderPath(repo, tree, 'd1'), 'Architecture')
})

test('selection: click toggles, shift-click takes the run, select all takes the page; the words', () => {
  const order = ['a', 'b', 'c', 'd']
  assert.deepEqual(selectSlates({ order, selected: [], shareId: 'b' }), ['b'])
  assert.deepEqual(selectSlates({ order, selected: ['b'], shareId: 'd', shift: true, anchor: 'b' }), ['b', 'c', 'd'])
  assert.deepEqual(selectSlates({ order, selected: ['b', 'c'], shareId: 'c' }), ['b'])
  assert.deepEqual(selectSlates({ order, selected: ['b'], all: true }), order)
  assert.equal(movedWords(3, 'server'), 'Moved 3 slates to server.')
  assert.equal(movedWords(1, 'server'), 'Moved 1 slate to server.')
  assert.equal(dragWords(3), '3 slates')
})

test('Auto-organize: the cost line before it runs, the preview of what keeping does, the banner after', () => {
  assert.deepEqual(organizeCostLine({ metered: false }), { text: 'Uses one agent request.', blocked: false })
  assert.match(organizeCostLine({ metered: true, allowance: { left: 15, perDay: 15 } }).text, /Uses 1 of the 15 free agent requests you have left today/)
  assert.equal(organizeCostLine({ metered: true, allowance: { left: 0, words: 'You\'ve used today\'s 15 free agent requests.' } }).usedUp, true)
  assert.match(organizeCostLine({ metered: true, allowance: null }).text, /Pro credits/)
  for (const line of [organizeCostLine({ metered: false }), organizeCostLine({ metered: true, allowance: { left: 3 } })]) assert.doesNotMatch(line.text, /\bAI\b/)
  const proposal = {
    folders: [{ ref: 'new:pay', name: 'Payments', parentRef: 'd1', depth: 1 }, { ref: 'new:ref', name: 'Refunds', parentRef: 'new:pay', depth: 2 }],
    moves: [
      { moveId: 'm1', shareId: 's1', name: 'Payments map', from: 'd1', to: 'new:pay', movable: true },
      { moveId: 'm2', shareId: 's2', name: 'Refunds flow', from: 'd1', to: 'new:ref', movable: true },
      { moveId: 'm3', shareId: 's3', name: 'Auth', from: 'd1', to: 'mod', movable: false, why: 'Only its owner or a manager can move it.' },
    ],
  }
  const all = organizePreview({ drive: repo, folders: tree, proposal })
  assert.deepEqual([all.kept, all.newFolders, all.unmovable], [2, 2, 1])
  assert.deepEqual(all.groups.map((g) => [g.name, g.isNew]), [['Payments', true], ['Refunds', true], ['Modules', false]])
  assert.equal(all.after.find((f) => f._id === 'new:ref').isNew, true)
  const some = organizePreview({ drive: repo, folders: tree, proposal, kept: new Set(['m1']) })
  assert.deepEqual([some.kept, some.newFolders], [1, 1], 'Refunds is not made when its move is not kept')
  assert.equal(reorganizedWords({ moved: 14, foldersMade: 4, skipped: [] }), 'Reorganized: 14 slates moved, 4 folders made.')
  assert.equal(reorganizedWords({ moved: 1, foldersMade: 0, skipped: [{ shareId: 'x' }] }), 'Reorganized: 1 slate moved. 1 slate had moved since and stayed where they are.')
})

test('the project page: tree, crumbs, tiles and rows take drops; every drag has a keyboard way; moves are said aloud', () => {
  const page = ui('pages/Project.jsx')
  assert.match(page, /<ProjectTree /)
  assert.match(page, /<MoveToFolderDialog /)
  assert.match(page, /<OrganizeDialog /)
  assert.match(page, /aria-live="polite"/)
  assert.match(page, /projectsApi\.setView\(/)
  assert.match(page, /event\.key !== 'm' && event\.key !== 'M'/, 'M opens Move to… for the selection')
  // test.slatebox.com, 2026-11-30: Space on a slate's checkbox then M did nothing (the checkbox counted as a text field)
  assert.match(page, /input:not\(\[type="checkbox"\]\):not\(\[type="radio"\]\)/)
  const tree = ui('components/projects/ProjectTree.jsx')
  for (const bit of ['role="tree"', 'role="treeitem"', 'aria-level=', 'aria-expanded=', 'ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft', 'Home', 'End', 'Enter']) assert.ok(tree.includes(bit), bit)
  const folders = ui('components/projects/ProjectFolders.jsx')
  assert.match(folders, /<Breadcrumbs aria-label="Where you are in the project">/)
  assert.doesNotMatch(folders, /crumbs\.length > 1 &&/, 'the crumbs show at the project too')
  assert.match(folders, />Move to…<\/MenuItem>/)
  for (const f of ['ProjectTree.jsx', 'ProjectFolders.jsx']) assert.match(ui(`components/projects/${f}`), /useDropTarget\(/, f)
  const menu = ui('components/SlateMenu.jsx')
  assert.match(menu, /Move to folder…/)
  const dialog = ui('components/projects/MoveToFolderDialog.jsx')
  assert.match(dialog, /aria-label': 'Find a folder by name or path'/)
  assert.match(dialog, /New folder here/)
  const organize = ui('components/projects/OrganizeDialog.jsx')
  for (const words of ['Auto-organize with the agent', 'Keep all', 'Keep selected', 'Discard', 'Propose']) assert.ok(organize.includes(words), words)
  assert.match(ui('components/projects/ProjectViewBar.jsx'), /Auto-organize with the agent/)
})

test('review of train 25: dragging a combined tree row moves the top of its chain, with the whole chain\'s height', async () => {
  const { treeRowFolder, heightOf } = await import('../web/app/imports/ui/components/projects/projectsModel.mjs')
  const drive = { _id: 'd1', name: 'Arch' }
  const folders = [
    { _id: 'web', parentId: 'd1', name: 'web', slateCount: 0 },
    { _id: 'app', parentId: 'web', name: 'app', slateCount: 3 },
    { _id: 'docs', parentId: 'd1', name: 'docs', slateCount: 1 },
  ]
  const row = folderTreeRows(drive, folders).find((r) => r.name === 'web/app')
  assert.deepEqual([row.id, row.ids], ['app', ['web', 'app']])
  // before: the row's id (app) was dragged, leaving an empty web behind
  assert.equal(treeRowFolder(folders, row)._id, 'web')
  assert.equal(heightOf(folders, treeRowFolder(folders, row)._id), 1, 'the chain below it counts toward the depth cap')
  assert.equal(treeRowFolder(folders, folderTreeRows(drive, folders).find((r) => r.name === 'docs'))._id, 'docs')
  // a deep chain is refused by its whole height: web/app is 2 levels, so it fits under a folder at depth 4, not 5
  const deep = [...folders]
  for (let i = 1; i <= 5; i += 1) deep.push({ _id: `L${i}`, parentId: i === 1 ? 'd1' : `L${i - 1}`, name: `L${i}`, slateCount: 1 })
  assert.equal(canDropFolder({ folder: treeRowFolder(deep, row), targetId: 'L4', folders: deep, driveId: 'd1', role: 'manager' }).ok, true)
  assert.equal(canDropFolder({ folder: treeRowFolder(deep, row), targetId: 'L5', folders: deep, driveId: 'd1', role: 'manager' }).ok, false)
  const tree = ui('components/projects/ProjectTree.jsx')
  assert.match(tree, /folder: treeRowFolder\(folders, row\)/)
  assert.doesNotMatch(tree, /folders\.find\(\(f\) => f\._id === id\)/)
})

test('review of train 25: the cost line says how much of a large project the agent reads, and its sized price', async () => {
  const { organizeReadWords } = await import('../web/app/imports/ui/components/projects/projectsModel.mjs')
  assert.equal(organizeReadWords({ slates: 40, considered: 40, detail: 'full', estimateMicros: 6000 }), '')
  assert.deepEqual(organizeCostLine({ metered: false, estimate: { slates: 40, considered: 40, detail: 'full' } }), { text: 'Uses one agent request.', blocked: false })
  const short = organizeCostLine({ metered: true, allowance: { left: 15 }, estimate: { slates: 300, considered: 300, detail: 'short', estimateMicros: 18000 } })
  assert.match(short.text, /^Uses 1 of the 15 free agent requests you have left today\. This is a large project, so the agent reads its 300 slates with a short description and 3 note titles each\.$/)
  const names = organizeCostLine({ metered: true, allowance: null, estimate: { slates: 900, considered: 500, detail: 'names', estimateMicros: 24000 } })
  assert.match(names.text, /^About \$0\.02 of Pro credits, or nothing on your own key\. This is a large project, so the agent reads only the names of the 500 most recently saved of its 900 slates\.$/)
  // self-host: no price, ever
  assert.doesNotMatch(organizeCostLine({ metered: false, estimate: { slates: 900, considered: 500, detail: 'names' } }).text, /\$|credits/)
  const organize = ui('components/projects/OrganizeDialog.jsx')
  assert.match(organize, /projectsApi\.organize\.get\(\{ projectId: scopeId, estimate: true \}\)/)
  assert.match(organize, /organizeCostLine\(\{ metered, allowance: allowance\.value, estimate: estimate\.value \}\)/)
  assert.match(organize, /disabled=\{busy \|\| !cost \|\| cost\.usedUp\}/, 'Propose waits for the cost line')
})

test('review of train 25: undo words, select-all of what this person may move, and no second selection on a project page', async () => {
  const { undoneWords, mayMoveSlate } = await import('../web/app/imports/ui/components/projects/projectsModel.mjs')
  assert.equal(undoneWords({ restored: 6, foldersRemoved: 2, foldersLeft: 0 }), 'Undone: 6 slates put back.')
  assert.equal(undoneWords({ restored: 1, foldersRemoved: 0, foldersLeft: 2 }), 'Undone: 1 slate put back. 2 empty folders stay: only a manager can delete folders, and a renamed one is kept.')
  const mine = { shareId: 's1', userId: 'ana', projectId: 'd1' }
  const theirs = { shareId: 's2', userId: 'bo', projectId: 'd1' }
  assert.deepEqual([mayMoveSlate(mine, { userId: 'ana', role: 'editor' }), mayMoveSlate(theirs, { userId: 'ana', role: 'editor' }), mayMoveSlate(theirs, { userId: 'ana', role: 'manager' })], [true, false, true])
  assert.equal(canDropSlates({ slates: [mine, theirs], userId: 'ana', role: 'editor', targetId: 'srv' }).reason, '1 of these 2 slates are someone else’s: only a manager can move them. Leave them out of the selection to move the rest.')
  const page = ui('pages/Project.jsx')
  assert.match(page, /onSelectAll=\{canTidy \? \(order\) => setSelected\(order\.filter\(\(id\) => mayMoveSlate\(/)
  assert.match(page, /onUndone=\{\(answer\) => \{ say\(undoneWords\(answer\?\.undone\)\)/)
  const list = ui('components/DisplaySlates.jsx')
  // the old Title bar's Select all (a global set shared with My slates), its bulk Delete and a Private filter a project ignores
  // (restated 2026-12-28: selecting for Delete is in the line over My slates, which a project page does not draw; Private is a tag)
  assert.match(list, /const select = type === 'mine' && !phoneView\n/)
  assert.match(list, /const listHead = projectLayout \? null : \([\s\S]{0,400}<SlateListBar /)
  assert.equal(list.match(/<SlateListBar /g).length, 1)
  // Ctrl/Cmd+A works from the list itself
  assert.match(list, /tabIndex=\{onSelectAll \? 0 : undefined\}/)
})

// Owner, 2026-11-30: "there is a 'move slates here' button that seems like it should go away if we have
// drag and drop? but also drag and drop in some views won't work because some slates won't be droppable
// because they're too far down the page". The button goes; Move to… stays the keyboard and screen
// reader way; every folder is reachable while dragging, however far down the slate is.
test('drag reach: no "Move slates here" anywhere; Move to… stays on a slate and on a selection', () => {
  assert.equal(existsSync(new URL('../web/app/imports/ui/components/projects/MoveSlatesHereDialog.jsx', import.meta.url)), false, 'the dialog is gone')
  const header = ui('components/projects/ProjectHeader.jsx')
  assert.doesNotMatch(header, /Move slates here|onMoveHere/)
  const page = ui('pages/Project.jsx')
  assert.doesNotMatch(page, /MoveSlatesHereDialog|movingHere|onMoveHere/)
  for (const role of ['owner', 'manager', 'editor']) {
    assert.doesNotMatch(JSON.stringify(projectEmptyState({ abilities: projectAbilities(role) }).actions), /move/i, role)
  }
  // the keyboard and accessibility path: a slate's menu, the selection's button and M
  const menu = ui('components/SlateMenu.jsx')
  assert.match(menu, /Move to folder…/)
  assert.match(menu, /Move to project…/)
  assert.match(page, /onMoveToFolder=\{canTidy \? \(slate\) => openMove\(\[slate\]\) : null\}/)
  assert.match(page, /onMoveSelected=\{\(\) => openMove\(selected\.map/)
  assert.match(page, /event\.key !== 'm' && event\.key !== 'M'/)
  assert.match(page, /<MoveToFolderDialog /)
})

test('drag reach: the edge scroll speeds up toward an edge, stops in the middle and outside the list', async () => {
  const { edgeScrollSpeed } = await import('../web/app/imports/ui/components/projects/projectsModel.mjs')
  const box = { top: 100, bottom: 900 }
  assert.equal(edgeScrollSpeed({ ...box, y: 500 }), 0, 'the middle does not scroll')
  assert.ok(edgeScrollSpeed({ ...box, y: 895 }) > 0, 'near the bottom scrolls down')
  assert.ok(edgeScrollSpeed({ ...box, y: 105 }) < 0, 'near the top scrolls up')
  assert.ok(edgeScrollSpeed({ ...box, y: 899 }) > edgeScrollSpeed({ ...box, y: 840 }), 'faster nearer the edge')
  assert.equal(edgeScrollSpeed({ ...box, y: 899 }), 22, 'at most max a frame')
  assert.equal(edgeScrollSpeed({ ...box, y: 829 }), 1, 'just inside the zone is a crawl, never 0')
  assert.equal(edgeScrollSpeed({ ...box, y: 827 }), 0, 'just outside the zone is still')
  assert.equal(edgeScrollSpeed({ ...box, y: 50 }), 0, 'above the list (the app bar) does not scroll it')
  assert.equal(edgeScrollSpeed({ ...box, y: 950 }), 0)
  // a short list: the zones never meet (each a third at most)
  assert.equal(edgeScrollSpeed({ top: 0, bottom: 90, y: 45 }), 0)
  assert.ok(edgeScrollSpeed({ top: 0, bottom: 90, y: 85 }) > 0)
  for (const bad of [{ y: NaN, top: 0, bottom: 10 }, { y: 5, top: 10, bottom: 10 }, {}]) assert.equal(edgeScrollSpeed(bad), 0)
  // the top under the pinned crumbs: resting on a crumb (above `top`) to drop does not scroll
  assert.equal(edgeScrollSpeed({ top: 160, bottom: 900, y: 140 }), 0)
})

test('drag reach: the page scrolls as one column with the crumbs pinned in it and the tree pinned beside it', () => {
  const list = ui('components/DisplaySlates.jsx')
  // a project page: no fixed header over a short scrolling strip; header, crumbs, toolbar and slates in one column
  assert.match(list, /const projectLayout = type === 'project'/)
  assert.match(list, /header=\{projectLayout \? null : \(/)
  assert.match(list, /data-slates-scroll=""\s*ref=\{scrollRef\}/)
  assert.match(list, /\{projectLayout && \(\s*<>\s*\{header\}/)
  assert.match(list, /data-slates-body="" sx=\{projectLayout \? \{ flexGrow: 1, minHeight: 0, display: 'flex' \}/)
  // My slates and the other pages keep their sticky title row
  assert.match(list, /data-slates-header=""\s*sx=\{\{\s*position: 'sticky',/)
  const folders = ui('components/projects/ProjectFolders.jsx')
  assert.match(folders, /export function ProjectCrumbs\(/)
  assert.match(folders, /data-project-pinned="" data-project-crumbs=""\s*sx=\{\{ position: 'sticky', top: 0, zIndex: 3,/)
  assert.match(folders, /<Breadcrumbs aria-label="Where you are in the project">/)
  // sticky only works as a direct child of the scrolling column: the page puts it there, outside any wrapper
  const page = ui('pages/Project.jsx')
  assert.match(page, /\{header\}\s*\{\/\*[^*]*\*\/\}\s*\{\(!narrow \|\| folderPanel\) && \(\s*<ProjectCrumbs drive=\{drive\} folders=\{folders\} folderId=\{folderId\} linkKey=\{linkKey\} judge=\{judge\} onDropItem=\{onDropItem\}/)
  const tree = ui('components/projects/ProjectTree.jsx')
  assert.match(tree, /data-project-tree="" sx=\{\{ width: 248, flex: 'none', alignSelf: 'stretch', minHeight: 0,[^}]*overflowY: 'auto'/)
})

test('drag reach: the list and the tree scroll by themselves near their edges while dragging', () => {
  const drag = ui('components/projects/projectDrag.js')
  assert.match(drag, /export function useEdgeAutoScroll\(ref, \{ pinned = null, enabled = true \} = \{\}\)/)
  // only while one of our drags is on, from the browser's drag events (mouse and touchpad alike)
  assert.match(drag, /document\.addEventListener\('dragover', onOver, true\)/)
  assert.match(drag, /if \(!current\) return/)
  for (const end of ['drop', 'dragend']) assert.match(drag, new RegExp(`document\\.addEventListener\\('${end}', stop, true\\)`), end)
  assert.match(drag, /edgeScrollSpeed\(\{ y, top, bottom: box\.bottom \}\)/)
  // what is pinned (the crumbs, then the drop strip under them) pushes the top edge down, in turn
  assert.match(drag, /for \(const stuck of pinned \? document\.querySelectorAll\(pinned\) : \[\]\)/)
  assert.match(drag, /if \(p\.height && p\.top <= top \+ 1 && p\.bottom > top\) top = p\.bottom/)
  const list = ui('components/DisplaySlates.jsx')
  assert.match(list, /useEdgeAutoScroll\(scrollRef, \{ pinned: '\[data-project-pinned\], \[data-drop-strip\]', enabled: projectLayout && Boolean\(onDragSlates\) \}\)/)
  const tree = ui('components/projects/ProjectTree.jsx')
  assert.match(tree, /useEdgeAutoScroll\(navRef\)/)
  assert.match(tree, /ref=\{navRef\}/)
  // a phone never drags: the page gives it no drag (canTidy is false on a phone) and no tree
  const page = ui('pages/Project.jsx')
  assert.match(page, /const canTidy = Boolean\(drive\) && !phone && !linkKey && abilities\.moveOwnSlates/)
  assert.match(page, /onDragSlates=\{canTidy \? onDragSlates : null\}/)
  assert.match(page, /const showTree = view\.tree && !narrow/)
})

test('drag reach: resting 600 ms on a closed folder in the tree opens it', () => {
  const tree = ui('components/projects/ProjectTree.jsx')
  assert.match(tree, /export const TREE_HOLD_MS = 600/)
  assert.match(tree, /onHold: row\.hasChildren && !row\.expanded \? \(\) => onToggle\(row, true\) : null, holdMs: TREE_HOLD_MS/)
  assert.match(ui('components/projects/projectDrag.js'), /timer\.current = setTimeout\(\(\) => onHold\(\), holdMs\)/)
})

// Owner, 2026-11-30: "no where do i know that i can drag and drop these until i start, and once i start i
// don't know where to drop it?"
test('drag clarity: cards and rows show a grab cursor and a handle; Move to folder… says you can drag', () => {
  const list = ui('components/DisplaySlates.jsx')
  assert.match(list, /cursor: 'grab', '&:active': \{ cursor: 'grabbing' \}, '&:hover \[data-drag-handle\], &:focus-within \[data-drag-handle\]': \{ opacity: 1 \}/)
  assert.match(list, /<Box data-drag-handle="" aria-hidden="true"[^>]*opacity: 0/)
  assert.match(list, /<DragIndicatorIcon fontSize="small" \/>/)
  const table = ui('components/projects/ProjectSlateTable.jsx')
  assert.match(table, /cursor: 'grab'/)
  assert.match(table, /data-drag-handle=""/)
  const menu = ui('components/SlateMenu.jsx')
  assert.match(menu, /<Typography>Move to folder…<\/Typography>\s*\{dragNote && <Typography[^>]*data-move-drag-note="">or drag it onto a folder<\/Typography>/)
})

test('drag clarity: the hint shows until the person has moved a slate once, kept on them', async () => {
  const { DRAG_HINT, DRAG_LEARNED_FIELD } = await import('../web/app/imports/ui/components/projects/projectsModel.mjs')
  assert.equal(DRAG_HINT, 'Drag slates onto a folder to move them')
  assert.equal(DRAG_LEARNED_FIELD, 'profile.projectsDragLearned')
  const page = ui('pages/Project.jsx')
  assert.match(page, /const learned = useTracker\(\(\) => Boolean\(Meteor\.user\(\)\?\.profile\?\.projectsDragLearned\), \[\]\)/)
  assert.match(page, /hint=\{canTidy && !learned\}/)
  // set on the first move that moved something (the browser may write its own profile: server/permissions.js)
  assert.match(page, /if \(!learned\) Meteor\.users\.updateAsync\(\{ _id: userId \}, \{ \$set: \{ \[DRAG_LEARNED_FIELD\]: true \} \}\)/)
  assert.match(app('server/permissions.js'), /fields\.every\(field => field === 'profile'\)/)
  const folders = ui('components/projects/ProjectFolders.jsx')
  assert.match(folders, /\{hint && \(\s*<Typography[^>]*data-drag-hint=""/)
})

test('drag clarity: while dragging every target says if it takes the drop; a Move to… strip is pinned at the top', async () => {
  const { stripTargets, pushRecent, ghostWords, dragStartWords, movedWords } = await import('../web/app/imports/ui/components/projects/projectsModel.mjs')
  const drive = { _id: 'd', name: 'Slatebox architecture' }
  const folders = [
    { _id: 'sb', name: 'slatebox', parentId: 'd' }, { _id: 'js', name: 'slateboxjs', parentId: 'd' }, { _id: 't', name: 'test', parentId: 'd' },
    { _id: 'ent', name: 'enterprise', parentId: 'sb' }, { _id: 'web', name: 'web', parentId: 'sb' }, { _id: 'app', name: 'app', parentId: 'web' },
  ]
  const strip = stripTargets({ drive, folders, recent: ['app', 'sb', 'gone', 'ent'] })
  assert.deepEqual(strip.map((t) => t.id), ['d', 'sb', 'js', 't', 'app', 'ent'], 'root, top-level by name, then recent deeper ones that still exist')
  assert.equal(strip[0].root, true)
  assert.equal(strip.find((t) => t.id === 'app').path, 'slatebox/web/app')
  assert.equal(stripTargets({ drive, folders, recent: ['app', 'ent'], max: 3 }).length, 3)
  assert.deepEqual(stripTargets({ drive: null, folders }), [])
  assert.deepEqual(pushRecent(['a', 'b', 'c'], 'b'), ['b', 'a', 'c'])
  assert.deepEqual(pushRecent(['a', 'b', 'c', 'd', 'e'], 'f'), ['f', 'a', 'b', 'c', 'd'])
  // the drag picture: the slate's name, or how many
  assert.equal(ghostWords({ kind: 'slates', slates: [{ name: 'Service map' }] }), 'Service map')
  assert.equal(ghostWords({ kind: 'slates', slates: [{ name: 'A' }, { name: 'B' }, { name: 'C' }] }), '3 slates: A and 2 more')
  assert.equal(ghostWords({ kind: 'folder', folder: { name: 'web' } }), 'web')
  assert.match(dragStartWords({ kind: 'slates', slates: [{ name: 'Service map' }] }), /^Dragging “Service map”\. Drop it on a folder/)
  assert.match(dragStartWords({ kind: 'slates', slates: [{ name: 'A' }] }), /Move to… does the same from the keyboard\./)
  // after a drop: Moved 'X' to Folder (the snackbar has Undo)
  assert.equal(movedWords(1, 'enterprise', 'Diagrams as code'), 'Moved “Diagrams as code” to enterprise.')
  assert.equal(movedWords(3, 'enterprise', ''), 'Moved 3 slates to enterprise.')
  const drag = ui('components/projects/projectDrag.js')
  assert.match(drag, /export const useCurrentDrag = \(\) => useSyncExternalStore\(subscribeDrag, \(\) => current, \(\) => null\)/)
  assert.match(drag, /const armed = dragging \? \(judge\(dragging\)\.ok \? 'ok' : 'no'\) : null/)
  assert.match(drag, /if \(drop\.armed === 'ok'\) return \{ \.\.\.rest, outline: '1\.5px dashed', outlineColor: 'primary\.main'/)
  assert.match(drag, /if \(drop\.armed === 'no'\) return \{ outline: 'none', \.\.\.rest, opacity: 0\.4 \}/)
  assert.match(drag, /if \(drop\.over\) return \{ outline: 'none', \.\.\.rest, cursor: 'not-allowed', opacity: 0\.45 \}/)
  assert.match(drag, /outline: '2px solid',\s*outlineColor: 'primary\.main'/)
  assert.match(drag, /ghost\.textContent = ghostWords\(what\)/)
  // the current folder is refused (it is here already), so it dims
  assert.equal(canDropSlates({ slates: [{ shareId: 's', userId: 'ana', projectId: 'd' }], userId: 'ana', role: 'editor', targetId: 'd' }).ok, false)
  assert.match(ui('components/projects/DropHere.jsx'), /Drop here/)
  for (const f of ['ProjectTree.jsx', 'ProjectFolders.jsx']) {
    const src = ui(`components/projects/${f}`)
    assert.match(src, /sx=\{dropSx\(/, f)
    assert.match(src, /data-drop-armed=\{[a-zA-Z]+\.armed \|\| undefined\}/, f)
    assert.match(src, /<DropHere drop=\{/, f)
  }
  const folders2 = ui('components/projects/ProjectFolders.jsx')
  assert.match(folders2, /export function DropStrip\(/)
  assert.match(folders2, /if \(!dragging\) return null/)
  assert.match(folders2, /<Box data-drop-strip="" role="region" aria-label="Move to"/)
  assert.match(folders2, /'Project root'/)
  assert.match(folders2, /<DropStrip drive=\{drive\} folders=\{folders\} recent=\{recent\}/)
  // the strip sits under the pinned crumbs, so it is at the top however far down the page is
  assert.match(folders2, /sx=\{\{ position: 'absolute', left: 0, right: 0, top: '100%', zIndex: 4,/)
  const page = ui('pages/Project.jsx')
  // drag start and drop said to screen readers; recent folders kept per person per project
  assert.match(page, /useEffect\(\(\) => subscribeDrag\(\(\) => \{ const what = currentDrag\(\); if \(what\) say\(dragStartWords\(what\)\) \}\), \[\]\)/)
  assert.match(page, /`sb-project-recent:\$\{userId\}:\$\{drive\._id\}`/)
  assert.match(page, /rememberPlace\(targetId\)/)
  assert.match(page, /aria-live="polite"/)
})

test('one way to see folders and one toolbar row: the tree (with New folder), no tiles beside it', () => {
  const page = ui('pages/Project.jsx')
  assert.match(page, /\{showFolders && <ProjectFolders/, 'tiles only where the tree is not shown (hidden by choice)')
  assert.match(page, /const showFolders = !showTree && !folderPanel && \(!narrow \|\| abilities\.createFolder\)/)
  assert.match(page, /onNewFolder: abilities\.createFolder && canNestUnder\(here\)/)
  assert.match(page, /<ProjectViewBar view=\{view\} onView=\{chooseView\} phone=\{phone\} inline/)
  assert.match(page, /tiles=\{false\}/)
  const tree = ui('components/projects/ProjectTree.jsx')
  assert.match(tree, /aria-label="New folder" data-tree-new-folder=""/)
  const folders = ui('components/projects/ProjectFolders.jsx')
  assert.match(folders, /\{tiles && inside\.length > 0 && \(/)
  const list = ui('components/DisplaySlates.jsx')
  assert.match(list, /data-slates-header="" data-project-toolbar="" sx=\{\{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap'/)
  assert.match(list, /compact=\{projectLayout\}/)
  assert.match(list, /<Box data-project-pager=""/, 'page numbers under the slates')
  const title = ui('components/Title.jsx')
  assert.match(title, /if \(compact\) \{/)
  assert.match(ui('components/slates/PerPage.jsx'), /inputProps=\{\{ 'aria-label': 'Slates per page' \}\}/)
  assert.match(ui('components/projects/ProjectViewBar.jsx'), /inputProps=\{\{ 'aria-label': 'Include subfolders' \}\}/)
})

// 2026-12-22: on a 390px screen the tree beside the slates cut off the title, the buttons and the cards.
// The page itself is measured in scripts/project-phone.spec.mjs.
test('a narrow screen: one button names the folder and opens the tree over the page; the wide choice is not touched', async () => {
  const page = ui('pages/Project.jsx')
  assert.match(page, /const narrow = phone \|\| narrowWindow/)
  assert.match(page, /useMediaQuery\(useTheme\(\)\.breakpoints\.down\('md'\), \{ noSsr: true \}\)/)
  assert.match(page, /const folderPanel = narrow && folders\.length > 0/)
  assert.match(page, /showTreeToggle=\{!view\.tree && !narrow\}/)
  assert.match(page, /<ProjectFolderPanel \{\.\.\.treeProps\} open=\{foldersOpen\} onClose=\{closeFolders\}/)
  assert.equal(page.match(/tree: (true|false)/g).length, 2, 'only Hide and Show on a wide screen save the choice')
  const { MOVE_HINT, stripHelp } = await import('../web/app/imports/ui/components/projects/projectsModel.mjs')
  assert.equal(stripHelp(true), 'Every folder is in the tree. Escape cancels.')
  assert.doesNotMatch(stripHelp(false), /tree/, 'no tree is named where none shows')
  assert.equal(MOVE_HINT, 'To move a slate, open its menu and choose Move to folder.')
  assert.match(page, /\{folderPanel && canTidy && !learned && here\.slateCount > 0 && <MoveHint \/>\}/)
})
