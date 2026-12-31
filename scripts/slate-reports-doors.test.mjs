// Every door of a slate that is being checked, and of a slate whose owner is kept apart from the person who asks
// (docs/slate-reports.md). A hidden slate has left the slates collection, so a door that reads that collection finds
// nothing; the first part proves it with the real rules, the second lists the doors and what in each goes through them.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createTrash } from '../web/app/server/trash/core.mjs'
import { createBlocks } from '../web/app/server/blocks/core.mjs'
import { openSlateRole } from '../web/app/server/common/slate-open-role.mjs'
import { canEditNativeSlate } from '../web/app/server/methods/native-slate-save.mjs'
import { createApiTokenService } from '../web/app/server/api-token-core.mjs'
import { mentionRecipients } from '../web/app/server/methods/mention-recipients.mjs'
import { slateListSelector } from '../web/app/server/actions/slate-list.mjs'
import { disabledLoginRefusal } from '../web/app/server/scim/deprovision.mjs'
import { reportStripHtml } from '../web/app/imports/api/common/made-with.mjs'
import { memoryCollection, runOnce } from './sharing-test-stores.mjs'
import { projectWorld } from './project-test-stores.mjs'

const app = fileURLToPath(new URL('../web/app/', import.meta.url))
const read = (file) => readFileSync(join(app, file), 'utf8')

function world() {
  const slates = memoryCollection([
    { _id: 's1', shareId: 'pub1', userId: 'owner', orgId: 'o1', options: { name: 'Public', isPublic: true, url_name: 'pub', everyoneCanEdit: true }, nodes: [] },
    { _id: 's2', shareId: 'priv1', userId: 'owner', options: { name: 'Shared', isPrivate: true }, nodes: [] },
  ])
  const grants = memoryCollection([
    { _id: 'g', slateId: 's2', type: 'private', userId: 'friend', accessKey: 'key1', owningUserId: 'owner', slateAccessPermissionId: 'EDIT' },
    { _id: 'l', slateId: 's1', type: 'public', accessKey: 'link1', slateAccessPermissionId: 'EDIT' },
  ])
  const users = memoryCollection([{ _id: 'owner', orgId: 'o1' }, { _id: 'friend' }, { _id: 'other' }])
  const store = memoryCollection()
  const trash = createTrash({ slates, trash: store, withTransaction: runOnce, projectRoleOf: async () => null, projectExists: async () => true, ownedProjectIds: async () => [], onTrashed: async () => {}, onRestored: async () => {}, onPurge: async () => {} })
  const blocks = createBlocks({ blocks: memoryCollection(), users, on: () => true })
  const stores = { findSlate: (q) => slates.findOne(q), findGrant: (q) => grants.findOne(q), listGrants: (q) => grants.find(q).toArray(), apart: blocks.apart }
  const tokens = createApiTokenService({
    apiTokens: { findOneAsync: async () => null, updateAsync: async () => 0 }, users: { findOneAsync: (q) => users.findOne(q) },
    slates: { findOneAsync: (query) => slates.findOne(query) },
    slateAccess: { find: (query) => ({ fetchAsync: () => grants.find({ slateId: query.slateId, type: query.type }).toArray() }), findOneAsync: (q) => grants.findOne(q) },
    apart: blocks.apart,
  })
  const token = (userId) => tokens.authorizeTokenForSlate({ _id: null, userId, name: null }, 'pub1', false)
  return { slates, grants, trash, blocks, stores, token }
}

test('a hidden slate: by its id, its name, an invitation or a token, for its owner too, there is no slate', async () => {
  const w = world()
  assert.ok((await openSlateRole(w.stores, 'pub1', { _id: 'other' })).slate)
  assert.ok((await w.token('other')).slate)
  await w.trash.put({ _id: 's1' }, { checking: { state: 'checking' } })
  await w.trash.put({ _id: 's2' }, { checking: { state: 'checking' } })
  for (const key of ['pub1', 'pub', 'link1', 'priv1', 'key1']) {
    for (const user of [null, { _id: 'owner', orgId: 'o1' }, { _id: 'friend' }]) {
      assert.equal((await openSlateRole(w.stores, key, user))?.slate, undefined, `${key} for ${user?._id}`)
    }
  }
  for (const id of ['owner', 'other']) assert.ok(!(await w.token(id)).slate)
  assert.equal(await w.trash.holds({ shareId: 'pub1' }), true, 'a new slate never takes its address meanwhile')
})

test('kept apart: a public slate, an invitation, a save and a token are closed, both ways', async () => {
  const w = world()
  await w.blocks.block('friend', 'owner')
  for (const key of ['pub1', 'link1', 'priv1', 'key1']) assert.equal(await openSlateRole(w.stores, key, { _id: 'friend' }), null)
  assert.ok((await openSlateRole(w.stores, 'pub1', { _id: 'other' })).slate, 'everyone else as before')
  assert.ok((await openSlateRole(w.stores, 'pub1', null)).slate, 'a visitor who is nobody as before')
  assert.ok(!(await w.token('friend')).slate)
  assert.ok((await w.token('other')).slate)
  const board = await w.slates.findOne({ _id: 's2' })
  const save = { access: w.grants, guestViews: memoryCollection(), apart: w.blocks.apart }
  assert.equal(await canEditNativeSlate(save, { _id: 'friend' }, board, null, 'priv1'), false)
  // the blocked person's side: the reporter's own slate
  const mine = { _id: 's9', shareId: 'mine9', userId: 'friend', options: { isPublic: true }, nodes: [] }
  await w.slates.insertOne(mine)
  assert.equal(await openSlateRole(w.stores, 'mine9', { _id: 'owner' }), null)
})

// Somebody who opened a project by its link before is in its slates from any page of theirs (projects/arrivals.mjs).
test('came by a project’s link: the slate they may report, what its address says when it is closed, and a block', async () => {
  let apart = null
  const w = projectWorld({ access: { apartFrom: async (userId) => (apart && userId === 'eve' ? apart : null) } })
  w.claims.add('ana:canAddSlates')
  const drive = (await w.core.create(w.person('ana'), { name: 'Plans' })).projectId
  await w.core.share(w.person('ana'), drive, { link: 'viewer' })
  await w.arrivals.arrived('eve', drive, (await w.projectAccess.findOne({ projectId: drive, kind: 'link' })).accessKey)
  const slate = await w.slate('one', 'ana', drive)
  const stores = { findSlate: async () => slate, findGrant: async () => null, listGrants: async () => [], projectRoleOf: (board, user, options) => w.access.slateProjectRole(board, user, options) }
  const open = (options) => openSlateRole(stores, slate.shareId, { _id: 'eve' }, options)
  assert.equal((await open({ inPage: true })).accessLevel, 'READ')
  assert.equal(await open({}), null, 'a door that does not say a page asks gives nothing')
  apart = new Set(['ana'])
  assert.equal(await open({ inPage: true }), null, 'kept apart from its owner: the link they came by gives nothing either')
  // the page of a closed slate asks as the canvas does: otherwise the one sends them to the other and back
  const service = read('server/slate-reports/meteor.js')
  assert.match(service, /openSlateRole\(stores, key, user, \{ projectKey: linkKey\(projectKey\), inPage: inPage === true \}\)/)
  assert.match(service, /opens\(checkedStores, principal, \{ key, projectKey, presenting, inPage \}\)/)
  assert.match(service, /const inPage = \(input\) => \(\{ \.\.\.input, inPage: true \}\)/)
  for (const call of ['may\\(who, inPage\\(input\\)\\)', 'report\\(who, inPage\\(input\\), ', 'closed\\(who, inPage\\(input\\)\\)']) assert.match(service, new RegExp(`slateReports\\.${call}`))
  assert.match(read('server/methods/slates.js'), /checkingAt\(user \? \{ userId: user\._id \} : null, \{ key: opts\.shareId, projectKey: opts\.projectKey \|\| null, inPage \}\)/)
})

test('kept apart: a mention reaches nobody, and a project’s list leaves the slates out', async () => {
  const tell = (apartFrom) => mentionRecipients({ authorId: 'owner', teams: [], named: ['friend', 'other'], slate: { userId: 'owner' }, membersOf: async () => [], commentersOf: async (ids) => ids, apartFrom })
  assert.deepEqual(await tell(async () => null), ['friend', 'other'])
  assert.deepEqual(await tell(async () => new Set(['friend'])), ['other'])
  const selector = JSON.stringify(slateListSelector({ scope: 'project', userId: 'friend', orgId: null, projectIds: ['p'], apartFrom: new Set(['owner']) }))
  assert.match(selector, /"\$nin":\["owner"\]/)
  assert.doesNotMatch(JSON.stringify(slateListSelector({ scope: 'project', userId: 'friend', orgId: null, projectIds: ['p'] })), /\$nin/)
})

test('an account turned off by a decision is told so, and SCIM does not turn it on', () => {
  assert.match(disabledLoginRefusal({ user: { isDisabled: true, disabledBy: 'moderation' } }), /after a reported slate/)
  assert.match(disabledLoginRefusal({ user: { isDisabled: true, disabledBy: 'scim' } }), /team admin/)
  assert.equal(disabledLoginRefusal({ user: {} }), null)
  assert.match(read('server/scim/service.mjs'), /if \(user\.disabledBy !== DISABLED_BY_SCIM\) throw/)
})

// ---------- the doors ----------
// [what, file, what in it asks whether the two are kept apart]
const APART = [
  ['the page and the live room', 'server/methods/slates.js', /inArchive: slateInArchive,\s*\n\s*isLinkUnlocked,\s*\n\s*apart,|apart,/],
  ['the rule itself', 'server/common/slate-open-role.mjs', /await apart\(user\._id, slate\.userId\)/],
  ['pictures, downloads, comments, embeds', 'server/common/slate-access.js', /await apart\(userId, slate\.userId\)/],
  ['a save', 'server/methods/native-slate-save.mjs', /await apart\(user\._id, board\.userId\)/],
  ['the API, MCP, exec and the CLI', 'server/api-token-core.mjs', /await apart\(token\.userId, slate\.userId\)/],
  ['the API: the real one is given it', 'server/api-token-auth.mjs', /\bapart,/],
  ['workshops', 'server/methods/creative-slates.js', /\bapart,/],
  ['an access link', 'server/methods/users.js', /await apart\(/],
  ['a project', 'server/projects/access-meteor.js', /\bapartFrom,/],
  ['mentions', 'server/methods/messages.js', /\bapartFrom,/],
  ['invitations to a slate by email', 'server/sharing/email-invites.mjs', /if \(await keptApart\(ownerId, address\)\) return \{ status: 'sent'/],
  ['invitations to a team', 'server/teams/teams-core.mjs', /!apart\?\.has\(row\.invitedBy\)/],
  ['a published presentation', 'server/methods/presentations.js', /await apart\(/],
  ['lists: the page', 'server/methods/slates.js', /apartFrom: opts\.type === 'project'/],
  ['lists: an agent', 'server/actions/mount.js', /apartFrom: scope === 'project'/],
]
for (const [what, file, pattern] of APART) test(`kept apart: ${what} asks`, () => assert.match(read(file), pattern, file))

function filesUnder(dir) {
  const out = []
  for (const name of readdirSync(join(app, dir))) {
    if (name === 'node_modules' || name.startsWith('.')) continue
    const path = join(dir, name)
    if (statSync(join(app, path)).isDirectory()) out.push(...filesUnder(path))
    else if (/\.(m?js|jsx)$/.test(name)) out.push(path)
  }
  return out
}

test('only the trash, the reports and what is kept of the trash read a kept slate: no other door opens one', () => {
  const files = [...filesUnder('server'), ...filesUnder('../../enterprise/server')].map((file) => relative(app, join(app, file)))
  const reading = files.filter((file) => /SlateTrash\b|collection\('slateTrash'\)/.test(read(file))).sort()
  assert.deepEqual(reading, READS_THE_TRASH)
})
// (each asks only whether an id is taken, counts a person's own, moves or ends what is theirs, or restores a class's held
// slates, except the reports (files.mjs deletes a removed slate's own files, and opens none): read these again before adding one. end-dates.mjs asks whether the id is still there, so that the
// save log of a slate that is being checked stays; account-data asks whether an id is still there, and so does team-export (slateless-rows.mjs, by ids alone).
// edit-receipts-meteor.js asks whether an id is still there, and upload-removal.js counts presentations without a slate.
// outside-search-meteor.js marks what came from a class, on the row, and shows nothing (class-leaving.mjs). live-recheck-meteor.js
// keeps an owner's own page open through the trash, never through a check: the test below. working-on-meteor.js asks whose team a slate
// there is in, by its id, and reads nothing else of it: the test below. touches-meteor.js tidies what a slate remembers of its last
// saves, and hands nothing on: the test below. slate-own-picture-meteor.js looks after its stored picture: the address is all it reads.
// start/meteor.js asks how far a start conversation's build came, for its count: the test below)
const READS_THE_TRASH = [
  'server/account-data/meteor.js', 'server/account-data/private-rows.mjs', 'server/classroom/outside-search-meteor.js',
  'server/connections/end-dates.mjs', 'server/edit-receipts-meteor.js', 'server/link-protection/live-recheck-meteor.js',
  'server/methods/draw-link.js', 'server/methods/guest-handover.js', 'server/methods/slates.js', 'server/projects/meteor.js',
  'server/roster/held-slates-meteor.js', 'server/roster/meteor.js', 'server/sharing/named-access-meteor.js',
  'server/slate-own-picture-meteor.js', 'server/slate-reports/files.mjs', 'server/slate-reports/meteor.js', 'server/social-signin/connect.js',
  'server/start/meteor.js',
  'server/team-export/meteor.js', 'server/teams/working-on-meteor.js', 'server/touches-meteor.js', 'server/trash/meteor.js',
  'server/upload-removal.js',
]

test('whose team a slate in the trash is in: that is all that is read of it', () => {
  const file = read('server/teams/working-on-meteor.js')
  assert.match(file, /\nconst FIELDS = \{ fields: \{ orgId: 1, userId: 1, projectId: 1 \} \}\n/)
  assert.deepEqual(file.match(/trashed\(\)\..*/g), ['trashed().findOne(named, { projection: FIELDS.fields })'])
})

test('how a start conversation left its slate: where the build stands and how many boards, and nothing of it goes on', () => {
  const file = read('server/start/meteor.js')
  assert.match(file, /\nconst LEFT = \['options\.startTalk\.v', \.\.\.\['state', 'added', 'placing', 'fallback', 'workedAt'\]\.map\(\(part\) => `options\.startTalk\.\$\{part\}`\), 'creative\.model', 'boards'\]\n/)
  assert.deepEqual(file.match(/SlateTrash.*/g), ["SlateTrash } from '../trash/meteor'", "SlateTrash.findOneAsync(mine, leftIn('slate.')))?.slate"])
  // a person's own only, and what comes out is a number beside the build's own state
  assert.match(file, /async function leftOf\(user, shareId\) \{\n  const mine = \{ shareId, userId: user\._id \}\n/)
  assert.match(file, /return talk\?\.v === 1 \? \{ talk, boards: Number\(/)
  assert.deepEqual(file.match(/\bleftOf\b.*/g), ['leftOf(user, shareId) {', 'leftOf,'])
})

test('what a slate in the trash remembers of its last saves is tidied, and nothing else of it is read', () => {
  assert.deepEqual(read('server/touches-meteor.js').match(/SlateTrash.*/g), ["SlateTrash } from './trash/meteor'", 'SlateTrash.rawCollection() })'])
  const tidy = read('server/common/touches-tidy.mjs')
  assert.deepEqual(tidy.match(/projection: \{[^}]*\}/g), ['projection: { [field]: 1, [revision]: 1 }'])
  assert.match(tidy, /return all\.reduce\(\(sum, \{ value \}\) => sum \+ value, 0\)/)
})

test('an owner keeps their own page through the trash, and not while the slate is being checked', () => {
  assert.match(read('server/link-protection/live-recheck-meteor.js'), /collection\('slateTrash'\)\.findOne\(\{ _id: slateId, checking: \{ \$exists: false \} \}, /)
})

test('a published presentation outlives its slate: every place that looks one up by the slate’s address asks for the slate first', () => {
  // [file, how many times it reads presentations by a slate's address, how it asks]
  // (Slack's preview is worked out from the slate itself: with no slate there is no presentation to name)
  assert.match(read('../../enterprise/server/meteor.js'), /const publicPreview = createPublicPreview\(\{\n\s+openSlate: \(shareId\) => Slates\.findOneAsync\(\{ shareId \}, deckSlateFields\),/)
  assert.match(read('../../enterprise/server/slack/preview.mjs'), /const slate = await openSlate\(id\), deck = slate \? await deckGivenOut\(await publishedDeckOf\(slate\)\) : null\n/)
  const player = read('server/methods/presentations.js')
  assert.match(player, /forPlayback && Meteor\.userId\(\) && \(slateDetails \|\| !await slateIsGone\(slateShareId\)\)/)
  assert.match(player, /const stored = await slateIsGone\(slateShareId\) \? \[\] : await asStored\(await SlatePresentations\.find\([\s\S]{0,140}?\.fetchAsync\(\)\), presentations = await decksAsHiddenNow\(stored, \{ marked: true \}\)\n/)
  assert.match(player, /if \(!user \|\| await slateIsGone\(slate\?\.shareId\)\) return null\n\s+return loadPresentation/)
  // a shared link opens the slate first, and is handed it; the agent's preview only asks whether there is a presentation at all
  assert.match(read('server/shared-links/meteor.js'), /const slate = await Slates\.findOneAsync\(\{ shareId \}, [^\n]*\n\s+return slate \? publishedDeckOf\(slate, options\) : null\n/)
  assert.match(read('server/methods/canvas-conversation.js'), /\{ fields: \{ _id: 1 \} \}\) \? \{ presented: true \} : null\n/)
  // (a held class slate's presentation is only taken back; the Slates page's kinds ask it of rows it read from the slates)
  // what goes with a student or a class is said before the press: the presser's own titles and how many others made, and it opens none
  const made = read('server/methods/presentations-made-from.mjs')
  assert.match(made, /projection: \{ slateShareId: 1, userId: 1, name: 1, version: 1 \}/)
  assert.match(made, /const names = made\.filter\(\(one\) => one\.userId === viewerId\)\.map\(\(one\) => one\.name\)\n\s+return \{ names, others: made\.length - names\.length \}/)
  // whose look a slate wears: handed the slate as it was read, it reads the team's id of its presentation and nothing else
  assert.match(read('server/teams/look-team.js'), /export async function lookTeamOf\(slate\) \{\n\s+if \(slate\.orgId\) return slate\.orgId\n/)
  assert.deepEqual(read('server/teams/look-team.js').match(/SlatePresentations\.\w+\([^\n]*/g).map((line) => /fields: \{ orgId: 1 \} \}\)$/.test(line)), [true])
  assert.match(read('server/methods/organizationSettings.js'), /const slate = await findSlate\(\{ shareId \}\)\n\s+if \(!slate \|\| !await canReadSlate\(userId, slate, \{ inPage: true \}\)\) return undefined\n\s+const orgId = await lookTeamOf\(slate\)/)
  assert.match(player, /if \(!slateDetails\?\.userId\) return none\n\s+const orgId = await lookTeamOf\(slateDetails\)/)
  assert.match(player, /const barOf = slateDetails && await canReadSlate\(user\._id, slateDetails, \{ inPage: true \}\) \? await lookTeamOf\(slateDetails\) : user\.orgId/)
  assert.deepEqual([...filesUnder('server'), ...filesUnder('../../enterprise/server')].flatMap((file) => read(file).match(/(?<!function )lookTeamOf\(.*?\)/g) ?? []).sort(), ['lookTeamOf(saved ?? { userId })', 'lookTeamOf(slate)', 'lookTeamOf(slateDetails)', 'lookTeamOf(slateDetails)'])
  // a new place that finds a published presentation by itself joins docs/slate-reports.md and this list
  const files = [...filesUnder('server'), ...filesUnder('../../enterprise/server')].filter((file) => /(SlatePresentations|presentations)(\.rawCollection\(\))?\.(find|findOne|findOneAsync)\([^;]{0,60}?slateShareId/s.test(read(file)) && !/^server\/(migrations|learn)\//.test(file))
  assert.deepEqual(files.map((file) => relative(app, join(app, file))).sort(), ['server/actions/mount.js', 'server/lti/meteor.js', 'server/methods/canvas-conversation.js', 'server/methods/presentations-made-from.mjs', 'server/methods/presentations.js', 'server/roster/held-slates.mjs', 'server/shared-links/meteor.js', 'server/slate-kinds/core.mjs', 'server/team-export/export-core.mjs', 'server/teams/look-team.js'])
})

test('no tool, action or API path reports, blocks or decides: the served lists stay as they are', () => {
  for (const dir of ['server/actions', 'server/mcp', 'server/exec', 'server/api']) {
    let files = []
    try { files = filesUnder(dir) } catch { continue }
    for (const file of files) assert.doesNotMatch(read(file), /slateReports|slate-reports|personBlocks/, file)
  }
})

test('what the switch guards in the page: the menu line, the small Report, the lists', () => {
  assert.match(read('imports/ui/components/CanvasToolbar.jsx'), /offersReport\(\{ on: slateReportsHere\(\), slate, user \}\) && \{ key: 'report', label: 'Report this slate'/)
  assert.match(read('imports/ui/pages/Canvas.jsx'), /on: slateReportsHere\(\)/)
  assert.match(read('imports/ui/components/PresentPublishedSlate.jsx'), /slateReportsHere\(\) \? \{ key: slateShareId, presenting: true \} : null/)
  assert.match(read('imports/ui/pages/Profile.jsx'), /\{slateReportsHere\(\) && /)
  assert.match(read('imports/ui/pages/Classes.jsx'), /slateReportsHere\(\) && /)
  assert.match(read('imports/ui/pages/LibraryReview.jsx'), /slates\?\.on \|\| slates\?\.any/)
  const example = JSON.parse(read('settings.example.json'))
  assert.equal(example.public.slateReports.on, false)
})

test('an open page of somebody who only reads the slate leaves it when it is closed, while reporting is on', () => {
  const canvas = read('imports/ui/pages/Canvas.jsx')
  // the page asks the server what opens for them now once their seat is over (offlineCanvas.js noSeat): the answer is this one
  assert.match(canvas, /function leaveForChecking\(\) \{\s*settleName\(id, null\)\s*if \(waitsForReport\(leaveForChecking\)\) return\s*if \(leaves\.current\(id\)\) history\(checkingPath\)\s*\}/)
  assert.match(canvas, /onGone: \(now\) => \{[\s\S]{0,300}?if \(now\?\.checking\) \{ leaveForChecking\(\); return \}\s*if \(now\?\.inTrash\) \{/)
  // somebody who could edit, a class's board and the first opening go to the same place
  assert.match(canvas, /if \(now === null \|\| now\?\.inTrash \|\| now\?\.checking\) \{[\s\S]{0,500}?history\(now\.checking \? checkingPath : '\/trash'\)/)
  assert.match(canvas, /if \(found\?\.checking\) \{\s*await wordsKept\(id\)\s*if \(active\) leaveForChecking\(\)\s*return/)
  assert.match(canvas, /if \(getSlate\?\.checking\) \{[\s\S]{0,160}?history\(checkingPath, \{ replace: true \}\)/)
  // and none of the ways out takes the answer of a report away (report-hold.mjs)
  assert.match(canvas, /async function leaveWithoutAccess\(\) \{\s*settleName\(id, null\)\s*if \(waitsForReport\(leaveWithoutAccess\)\) return/)
  assert.match(canvas, /if \(!waitsForReport\(leave\)\) leave\(\)/)
  const kept = read('imports/api/client/offlineCanvas.js')
  assert.match(kept, /if \(!answer\?\.slateBase \|\| answer\.inTrash\) \{ away = true; onGone\(answer \?\? null\) \}/)
  assert.match(kept, /away = away \|\| now === null \|\| Boolean\(now\?\.inTrash \|\| now\?\.checking\)/)
})

test('the embed page a self-hosted server draws has Report only while reporting is on, in a tab of its own', () => {
  const hooks = read('server/apiHooks.js')
  assert.match(hooks, /const report = slateReportsHere\(\) && Boolean\(slate\.userId\)/)
  assert.match(hooks, /\$\{report \? reportStripHtml\(shareId, \{ alone: !mark \}\) : ''\}/)
  const html = reportStripHtml('a"b')
  assert.match(html, /href="\/present\/a%22b\?report=1" target="_blank" rel="noopener" aria-label="Report this slate">Report</)
  assert.match(reportStripHtml('x', { alone: true }), /justify-content:flex-end/)
})
