// Someone who reaches a project only through its link (/p/<key>) sees the slates the link grants.
// The bug: the project page's list (slates.get, DisplaySlates) sent the link's key as linkKey while
// the server read only projectKey, and projects.slates took no key at all, so a link holder opened
// the project (projects.get took the key) and saw an empty slate list. Now both lists take the key:
//   1 projectAccess.listableProjectIds  what slates.get lists for the project page
//   2 projects.slates                   the action (Meteor method, /api/v1, exec, MCP), linkKey input
// and each listed slate opens through the slate rule at the link's role, or higher when the slate's
// own sharing gives the person more.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { openSlateRole } from '../web/app/server/common/slate-open-role.mjs'
import { principalFromUser } from '../web/app/server/actions/principal.mjs'
import { canEditNativeSlate } from '../web/app/server/methods/native-slate-save.mjs'
import { checkPlacement } from '../web/app/server/projects/place.mjs'
import { fakeCollection, projectWorld } from './project-test-stores.mjs'

const source = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const between = (text, start, end) => {
  const from = text.indexOf(start)
  assert.ok(from >= 0, `${start} is in the source`)
  const to = text.indexOf(end, from + start.length)
  return text.slice(from, to < 0 ? undefined : to)
}

// ana's drive with a folder; ana's and ben's slates in it; one slate of ana's in another drive.
// fay is in no team and has no grant: she has only the link.
async function linkWorld(role = 'viewer') {
  const w = projectWorld()
  const drive = await w.core.create(w.person('ana'), { name: 'Platform' })
  const folder = await w.core.create(w.person('ana'), { name: 'Services', parentId: drive.projectId })
  const other = await w.core.create(w.person('ana'), { name: 'Elsewhere' })
  await w.core.share(w.person('ana'), drive.projectId, { userId: 'ben', role: 'editor' })
  await w.slate('top', 'ana', drive.projectId, { lastSaved: 3 })
  await w.slate('bens', 'ben', drive.projectId, { lastSaved: 2 })
  await w.slate('deep', 'ana', folder.projectId, { lastSaved: 1 })
  await w.slate('away', 'ana', other.projectId)
  await w.slate('loose', 'ana')
  const shared = await w.core.share(w.person('ana'), drive.projectId, { link: role })
  const key = shared.link.url.split('/p/')[1]
  return { w, drive, folder, other, key }
}

const fay = { _id: 'fay', orgId: null }
// fay in the app (DDP): a session acts with the account's own rights (actions/principal.mjs)
const session = (userId) => principalFromUser({ _id: userId }, ['projects:read', 'projects:write', 'projects:share'])

test('slates.get for the project page: a link holder gets the drive, and its folders when nested', async () => {
  const { w, drive, folder, key } = await linkWorld()
  assert.deepEqual(await w.access.listableProjectIds(fay, drive.projectId, { linkKey: key }), [drive.projectId])
  assert.deepEqual(await w.access.listableProjectIds(fay, drive.projectId, { linkKey: key, nested: true }), [drive.projectId, folder.projectId])
  // a folder opened from the link lists that folder
  assert.deepEqual(await w.access.listableProjectIds(fay, folder.projectId, { linkKey: key }), [folder.projectId])
  // the owner and a named person need no key
  assert.deepEqual(await w.access.listableProjectIds({ _id: 'ana' }, drive.projectId), [drive.projectId])
  assert.deepEqual(await w.access.listableProjectIds({ _id: 'ben' }, drive.projectId), [drive.projectId])
})

test('slates.get for the project page: no key, a wrong key, another drive, a rotated or switched-off link, a token: nothing', async () => {
  const { w, drive, other, key } = await linkWorld()
  assert.deepEqual(await w.access.listableProjectIds(fay, drive.projectId), [])
  assert.deepEqual(await w.access.listableProjectIds(fay, drive.projectId, { linkKey: 'x'.repeat(24) }), [])
  assert.deepEqual(await w.access.listableProjectIds(fay, other.projectId, { linkKey: key }), [], 'a link opens its own drive only')
  assert.deepEqual(await w.access.listableProjectIds(fay, drive.projectId, { linkKey: key, token: true }), [], 'a token never uses a link')
  assert.deepEqual(await w.access.listableProjectIds(null, drive.projectId, { linkKey: key }), [], 'the list is for an account')
  assert.deepEqual(await w.access.listableProjectIds(fay, 'nope', { linkKey: key }), [])
  await w.core.share(w.person('ana'), drive.projectId, { link: 'viewer', rotate: true })
  assert.deepEqual(await w.access.listableProjectIds(fay, drive.projectId, { linkKey: key }), [], 'the old key stops listing')
  const fresh = (await w.core.getAccess(w.person('ana'), drive.projectId)).link.url.split('/p/')[1]
  assert.deepEqual(await w.access.listableProjectIds(fay, drive.projectId, { linkKey: fresh }), [drive.projectId])
  await w.core.share(w.person('ana'), drive.projectId, { link: 'none' })
  assert.deepEqual(await w.access.listableProjectIds(fay, drive.projectId, { linkKey: fresh }), [])
})

test('slates.get reads the key the project page sends (linkKey), and a canvas address\'s (projectKey)', () => {
  const slates = source('server/methods/slates.js')
  assert.match(slates, /for \(const key of \['projectKey', 'linkKey', 'projectId'\]\)/, 'linkKey is checked to be a string')
  const list = between(slates, "if (opts.type === 'project') {", 'const sFilter')
  assert.match(list, /projectAccess\.listableProjectIds\(user, opts\.projectId, \{/)
  assert.match(list, /linkKey: opts\.linkKey \|\| opts\.projectKey \|\| null/)
  // (restated 2026-12-28: the list, its count and its tags start from one query, listQuery, and none of them is an empty list)
  assert.match(list, /if \(!projectIds\.length\) return null/)
  assert.match(slates, /if \(!queryable\) return \{ slates: \[\], counts: \{ total: 0 \} \}/)
  assert.match(slates, /const none = \{ tags: \[\], total: 0, left: 0 \}[\s\S]{0,300}if \(!query\) return none/)
  // the tags are counted over the list this key opens, and no other
  assert.match(slates, /async function slatesKinds\(asked\)[\s\S]{0,900}await listQuery\(\{ \.\.\.asked, courseSlates: null \}, user, \{ inPage: true \}\)[\s\S]{0,120}slateKinds\.tags\(\{ query: \{ \$and: query \}/)
  // what the page sends (restated, project folders: the person's sort and subfolders ride along)
  assert.match(source('imports/ui/components/DisplaySlates.jsx'), /\.\.\.\(type === 'project' && \{\s*projectId,\s*\.\.\.\(linkKey && \{ linkKey \}\),/)
})

function registryWorld(w) {
  const deps = {
    projects: w.core,
    appOrigin: () => 'https://app.example',
    loadUser: (userId) => w.users.findOne({ _id: userId }),
    placeSlate: (user, projectId, options) => checkPlacement({ access: w.access }, user, projectId, options),
  }
  const built = createAppRegistry({ deps })
  return { run: async (...args) => (await built.run(...args)).body, registry: built }
}

test('projects.slates: a link holder lists the drive\'s slates, whoever owns them, and nothing outside it', async () => {
  const { w, drive, folder, key } = await linkWorld()
  const { run, registry } = registryWorld(w)
  assert.ok(registry.get('projects.slates').input.properties.linkKey, 'projects.slates takes linkKey')
  const listed = await run(session('fay'), 'projects.slates', { projectId: drive.projectId, linkKey: key })
  assert.deepEqual(listed.slates.map((s) => [s.shareId, s.owner]), [['s-top', 'someone'], ['s-bens', 'someone'], ['s-deep', 'someone']])
  const flat = await run(session('fay'), 'projects.slates', { projectId: drive.projectId, linkKey: key, nested: false })
  assert.deepEqual(flat.slates.map((s) => s.shareId), ['s-top', 's-bens'])
  const inFolder = await run(session('fay'), 'projects.slates', { projectId: folder.projectId, linkKey: key })
  assert.deepEqual(inFolder.slates.map((s) => s.shareId), ['s-deep'])
  // projects.get opens the same drive with the same key
  assert.equal((await run(session('fay'), 'projects.get', { projectId: drive.projectId, linkKey: key })).role, 'viewer')
})

// 2026-12-22: the page dropped the key when a folder was opened. The server's side of it: a folder opens with the key at
// the link's role, and with nothing else.
test('projects.get: a folder opens with the link\'s key at the link\'s role; not without it, by another project\'s, or once it changed', async () => {
  for (const role of ['viewer', 'editor']) {
    const { w, drive, folder, other, key } = await linkWorld(role)
    const { run } = registryWorld(w)
    const get = (projectId, linkKey) => run(session('fay'), 'projects.get', { projectId, ...(linkKey && { linkKey }) })
    assert.equal((await get(folder.projectId, key)).role, role)
    await assert.rejects(get(folder.projectId), { status: 404 })
    const there = (await w.core.share(w.person('ana'), other.projectId, { link: 'editor' })).link.url.split('/p/')[1]
    await assert.rejects(get(folder.projectId, there), { status: 404 })
    await assert.rejects(get(other.projectId, key), { status: 404 })
    await w.core.share(w.person('ana'), drive.projectId, { link: 'none' })
    await assert.rejects(get(folder.projectId, key), { status: 404 }, 'the link turned off')
  }
})

// On purpose (decided 2026-12-22): a link can be passed on to anyone, and new slates in a project count against its owner. So
// an editor link edits the slates in the project and adds none, nor folders: that needs a person's or a team's grant. The
// project's page offers no such button (project-link-offers.test.mjs), and Share and docs/projects.md say so.
test('on purpose, an editor link edits the project\'s slates and adds no slates or folders', async () => {
  const { w, drive, folder, key } = await linkWorld('editor')
  const { run } = registryWorld(w)
  const changes = {
    'projects.create': { name: 'New', parentId: drive.projectId },
    'projects.update': { projectId: folder.projectId, name: 'Other' },
  }
  for (const [action, input] of Object.entries(changes)) {
    await assert.rejects(run(session('fay'), action, input), { status: 404 }, action)
    await assert.rejects(run(session('fay'), action, { ...input, linkKey: key }), (error) => error.status >= 400 && error.status < 500, `${action} with the key`)
  }
  await assert.rejects(w.core.createSlate(w.person('fay'), drive.projectId, { name: 'Mine' }), { status: 404 }, 'a new slate in it')
  // the check every way of making a slate goes through (the first canvas save, slates.create, a copy, an import)
  await assert.rejects(checkPlacement({ access: w.access }, fay, drive.projectId), { status: 404 })
  // a slate already there is theirs to edit
  assert.equal(await w.access.slateProjectRole(await w.slates.findOne({ _id: 'deep' }), fay, { linkKey: key }), 'editor')
  await w.core.share(w.person('ana'), drive.projectId, { userId: 'fay', role: 'editor' })
  for (const [action, input] of Object.entries(changes)) assert.ok(await run(session('fay'), action, input), action)
})

// Share and docs/projects.md say "with or without an account": /p/ gives a visitor with none a guest account (ProjectLink.jsx).
test('a guest account views by a view link and edits by an editor link, as anyone signed in does', async () => {
  for (const [role, may] of [['viewer', false], ['editor', true]]) {
    const { w, key } = await linkWorld(role)
    const board = await w.slates.findOne({ _id: 'deep' })
    const stores = { access: fakeCollection(), guestViews: fakeCollection(), projectRoleOf: (slate, user, { projectKey = null } = {}) => w.access.slateProjectRole(slate, user, { linkKey: projectKey }) }
    for (const user of [fay, { _id: 'gina', isAnonymous: true }]) {
      assert.equal(await w.access.slateProjectRole(board, user, { linkKey: key }), role)
      assert.equal(await canEditNativeSlate(stores, user, board, undefined, board.shareId, { projectKey: key }), may, `${role} ${user._id}`)
      assert.equal(await canEditNativeSlate(stores, user, board, undefined, board.shareId), false, 'not without the key')
    }
  }
})

test('no action that changes a project takes a link\'s key', async () => {
  const { registry } = registryWorld((await linkWorld()).w)
  const writes = registry.list().filter((action) => action.id.startsWith('projects.') && action.kind !== 'read')
  assert.ok(writes.some((action) => action.id === 'projects.create') && writes.some((action) => action.id === 'projects.update'), 'the ones that matter are looked at')
  assert.deepEqual(writes.filter((action) => action.input?.properties?.linkKey).map((action) => action.id), [])
})

test('projects.slates: without the key, with a wrong one or as a token, a link holder gets 404', async () => {
  const { w, drive, other, key } = await linkWorld()
  const { run } = registryWorld(w)
  await assert.rejects(run(session('fay'), 'projects.slates', { projectId: drive.projectId }), { status: 404 })
  await assert.rejects(run(session('fay'), 'projects.slates', { projectId: drive.projectId, linkKey: 'x'.repeat(24) }), { status: 404 })
  await assert.rejects(run(session('fay'), 'projects.slates', { projectId: other.projectId, linkKey: key }), { status: 404 })
  await assert.rejects(run(w.token('fay'), 'projects.slates', { projectId: drive.projectId, linkKey: key }), { status: 404 })
})

test('each listed slate opens with the link at the link\'s role, or the slate\'s own higher role', async () => {
  for (const [role, level] of [['viewer', 'READ'], ['commenter', 'COMMENT'], ['editor', 'EDIT']]) {
    const { w, drive, key } = await linkWorld(role)
    const slateAccess = fakeCollection()
    const stores = {
      findSlate: (query) => w.slates.findOne(query),
      findGrant: (query) => slateAccess.findOne(query),
      listGrants: (query) => slateAccess.find(query).toArray(),
      isTeamAdmin: async (userId) => w.claims.has(`${userId}:admin`),
      projectRoleOf: (board, user, { projectKey = null } = {}) => w.access.slateProjectRole(board, user, { linkKey: projectKey }),
    }
    // the slate's own sharing gives fay edit on one slate, as a member of its team
    const member = { ...fay, teams: [{ orgId: (await w.slates.findOne({ _id: 'bens' })).orgId }] }
    await slateAccess.insertOne({ _id: 'g1', slateId: 'bens', type: 'private', userId: 'fay', slateAccessPermissionId: 'EDIT' })
    const listed = await w.core.listSlates(w.person('fay'), drive.projectId, { linkKey: key })
    assert.equal(listed.length, 3, role)
    for (const row of listed) {
      const opened = await openSlateRole(stores, row.shareId, row._id === 'bens' ? member : fay, { projectKey: key })
      assert.ok(opened, `${row.shareId} opens for the link holder (${role})`)
      assert.equal(opened.accessLevel, row._id === 'bens' ? 'EDIT' : level, `${row.shareId} as ${role}`)
    }
    // a slate outside the drive is neither listed nor opened by this link
    assert.equal(await openSlateRole(stores, 's-away', fay, { projectKey: key }), null)
  }
})

test('the browser passes the link\'s key to projects.slates too', () => {
  const client = source('imports/api/client/projects.js')
  assert.match(client, /slates: async \(\{ projectId, folders = true, linkKey = null \} = \{\}\)/)
  assert.match(client, /call\('projects\.slates', \{ projectId, nested: folders !== false, limit: 100, \.\.\.\(linkKey && \{ linkKey \}\) \}\)/)
})

// Dogfood 2026-11-30: a project shared by its link listed every slate as "Private". projects.get now says
// whether the link lets anyone in (sharedByLink, never the key), and the card says "Shared by link".
test('a project shared by its link: projects.get says so, and its slates do not say Private', async () => {
  const { slateVisibility, SLATE_VISIBILITY_WORDS } = await import('../web/app/imports/ui/common/slateVisibility.mjs')
  const w = projectWorld()
  const drive = await w.core.create(w.person('ana'), { name: 'Platform' })
  assert.equal((await w.core.get(w.person('ana'), drive.projectId)).sharedByLink, false)
  await w.core.share(w.person('ana'), drive.projectId, { link: 'viewer' })
  const got = await w.core.get(w.person('ana'), drive.projectId)
  assert.equal(got.sharedByLink, true)
  assert.ok(!JSON.stringify(got).includes('accessKey'), 'never the link key')
  await w.core.share(w.person('ana'), drive.projectId, { link: 'none' })
  assert.equal((await w.core.get(w.person('ana'), drive.projectId)).sharedByLink, false)

  assert.equal(SLATE_VISIBILITY_WORDS[slateVisibility({}, { projectSharedByLink: true })], 'Shared by link')
  assert.equal(SLATE_VISIBILITY_WORDS[slateVisibility({}, { projectSharedByLink: false })], 'Private')
  assert.equal(SLATE_VISIBILITY_WORDS[slateVisibility({ isPublic: true }, { projectSharedByLink: true })], 'Public')
  assert.equal(SLATE_VISIBILITY_WORDS[slateVisibility({ isUnlisted: true }, { projectSharedByLink: true })], 'Unlisted')
  // wired: the project page passes the drive's answer to its list, and the list only uses it there
  assert.match(source('imports/ui/pages/Project.jsx'), /projectSharedByLink=\{Boolean\(drive\.sharedByLink\)\}/)
  assert.match(source('imports/ui/components/DisplaySlates.jsx'), /projectSharedByLink: type === 'project' && projectSharedByLink/)
})

// Catalog walk 2026-12-05: someone who reached a course through its project's link got "This slate is not
// accessible" on the course's tabletop exercise. The server opens a drive's slates at the link's role when
// the canvas names the link (projectKey), but the canvas never sent it: slates.open, the relay's room token
// and saves went out with the share id alone, so every private slate of the drive turned the holder away.
test('the canvas reads the link\'s key from its address, or from the shared course this tab is taking', async () => {
  const { canvasProjectKey, cleanProjectKey } = await import('../web/app/imports/ui/common/canvasProjectKey.mjs')
  const at = (query) => new URLSearchParams(query)
  const key = 'link'.repeat(5)
  assert.equal(canvasProjectKey(at(`p=${key}`)), key)
  assert.equal(canvasProjectKey(at(`learn=proj1&p=${key}`), { projectId: 'other', linkKey: 'Zz'.repeat(10) }), key, 'the address wins')
  // a course step opened without ?p= (a drill-in, an older address): the course kept for this tab, same project only
  assert.equal(canvasProjectKey(at('learn=proj1'), { projectId: 'proj1', linkKey: key }), key)
  assert.equal(canvasProjectKey(at('learn=proj2'), { projectId: 'proj1', linkKey: key }), null)
  assert.equal(canvasProjectKey(at(''), { projectId: 'proj1', linkKey: key }), null, 'not in learn mode: no remembered key')
  // never anything that is not a link key's shape
  for (const bad of ['short', 'has space in it here', '../../etc/passwd/xx', 'x'.repeat(65), '{"$ne":null}']) {
    assert.equal(cleanProjectKey(bad), null, bad)
    assert.equal(canvasProjectKey(at(`p=${encodeURIComponent(bad)}`)), null, bad)
  }
  assert.equal(cleanProjectKey({ $ne: null }), null)
})

test('the canvas sends the link\'s key to every door: slates.open, the room token and saves', () => {
  const canvas = source('imports/ui/pages/Canvas.jsx')
  assert.match(canvas, /projectKeyRef\.current = canvasProjectKey\(searchparams, recalledLearning\(\)\)/)
  // (fromHere: the link's key, and the course the slate was opened from)
  assert.match(canvas, /const fromHere = \(input\) => \{\s*const learn = [^\n]+\s*return withProjectKey\(learn \? \{ \.\.\.input, learn \} : input\)\s*\}/)
  assert.match(canvas, /Meteor\.callAsync\(CONSTANTS\.methods\.slates\.open, fromHere\(\{\s*shareId: id, page: pageName\.current(?:,[^\n]*)?\s*\}\)\)/)
  assert.doesNotMatch(canvas, /methods\.slates\.open, (?!fromHere\(\{)/)
  assert.doesNotMatch(canvas, /slates\.open, (?:\[)?\{/)
  assert.match(between(canvas, 'CONSTANTS.methods.collaborators.init,', 'catch (error)'), /fromHere\(\{/)
  assert.match(canvas, /CONSTANTS\.methods\.collaborators\.refresh, fromHere\(\{/)
  // the four saves of an open slate (an edit, its picture, the sizes of notes grown to fit their words, what could not be
  // saved before: saveUnsaved) name the link too,
  // and so does the save sent as the page is hidden (leave-save.mjs)
  // and the comment drawer, for its own calls
  assert.equal((canvas.match(/projectKey: projectKeyRef\.current,/g) || []).length, 6)
  // the slate's comments, and a deleted comment note's
  assert.match(canvas, /Meteor\.subscribe\(CONSTANTS\.publications\.comments, withProjectKey\(\{/)
  assert.match(canvas, /comments\.removeForDeletedNote, \{\s*nodeId: pkg\.data\.id,\s*\.\.\.withProjectKey\(\{ slateId: slate\.current\.options\.id \}\)/)
  assert.match(canvas, /watchLeave\(leaveKeyOf\(sBase\), \(\) => slate\.current && [^\n]*leaveSaveOf\(\{\n\s+projectKey: projectKeyRef\.current,/)
  const save = source('imports/api/client/saveSlateLite.js')
  assert.match(save, /\.\.\.\(projectKey && \{ projectKey \}\)/)
})

test('a course\'s exercise slate opens for the project link\'s holder with the key, and not without it', async () => {
  const { w, drive, key } = await linkWorld('viewer')
  await w.slate('tabletop', 'ana', drive.projectId)
  const stores = {
    findSlate: (query) => w.slates.findOne(query),
    findGrant: async () => null,
    listGrants: async () => [],
    isTeamAdmin: async () => false,
    projectRoleOf: (board, user, { projectKey = null } = {}) => w.access.slateProjectRole(board, user, { linkKey: projectKey }),
  }
  assert.equal(await openSlateRole(stores, 's-tabletop', fay), null, 'the share id alone: turned away (the bug)')
  assert.equal((await openSlateRole(stores, 's-tabletop', fay, { projectKey: key }))?.accessLevel, 'READ')
})

test('a board on a project link\'s slate (a course check, an exercise board) is read with the link\'s key too', () => {
  const server = source('server/methods/creative-slates.js')
  assert.match(server, /resolvePresentationSlate\(shareId, userId, includeNative = true, projectKey = null, \{ inPage = false, inItsTeam = false \} = \{\}\)/)
  assert.match(server, /getSlatesForUser\(\{ shareId, \.\.\.\(key && \{ projectKey: key \}\) \}, user, \{ inPage \}\)/)
  assert.match(server, /undefined, shareId, \{ projectKey: key, inPage \}\)\)/)
  assert.match(server, /Meteor\.publish\('creativeSlates\.state', function \(shareId, opts\) \{ return publishPresentationState\.call\(this, shareId, false, opts\) \}\)/)
  const hook = source('imports/ui/components/workshop/useWorkshopOnCanvas.js')
  assert.match(hook, /Meteor\.subscribe\('creativeSlates\.state', shareId, \.\.\.\(projectKey \? \[\{ projectKey \}\] : \[\]\)\)/)
})
