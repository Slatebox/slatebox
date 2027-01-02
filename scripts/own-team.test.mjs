// A token's calls and its team (web/app/server/teams/own-team.mjs): the server's own registry, slate and project rules and
// token service on an in-memory database. dee is in A and B, and made a token in A and one before she was in any team.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/own-team.test.mjs
import './enterprise-resolve.mjs'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'
import { ownTeamWorld } from './own-team-world.mjs'

process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
const { Meteor, db } = meteor
Meteor.settings.public.baseUrl = 'https://slatebox.example'
Meteor.settings.teams = { multi: true }
Meteor.settings.slateboxAPI = { publicKey: 'pk', secretKey: 'sk' }
Meteor.settings.public.wsUrl = 'wss://relay.example'
const { deps, registry } = await import('../web/app/server/actions/mount.js')
await import('../web/app/server/oauth/meteor.js')
const { createRegistry } = await import('../web/app/server/actions/registry.mjs')
const { principalFromToken, principalFromUser, principalFromVisitor, tokenLike } = await import('../web/app/server/actions/principal.mjs')
const { API_TOKEN_SCOPES } = await import('../web/app/server/api-token-core.mjs')
const { NAMED_THINGS, NO_TEAM_ACTIONS, OTHER_TEAM, OTHER_TEAM_SLATE } = await import('../web/app/server/teams/own-team.mjs')
const { resolvePresentationSlate } = await import('../web/app/server/methods/creative-slates.js')
const { slateSaveCore } = await import('../web/app/server/slate-save.js')
const { projectAccess } = await import('../web/app/server/projects/access-meteor.js')
const { withAuditContext } = await import('../web/app/server/audit/recorder.mjs')
const { default: tokens } = await import('../web/app/server/api-token-auth.mjs')
const { readerOf } = await import('../web/app/server/mcp/slate-sight.mjs')
const { fullRegistry } = await import('./advertised-surface.mjs')
const { AGENT_WAITS, AGENT_NO_TEAM, flat } = await import('./named-team.table.mjs')

const { slate, token, world } = ownTeamWorld({ meteor, principalFromToken, scopes: API_TOKEN_SCOPES })
const page = principalFromUser({ _id: 'dee' }, API_TOKEN_SCOPES)
const everything = () => JSON.stringify(meteor.collections().filter((one) => !/rate|counter|days|audit/i.test(one.name)).map((one) => [...one.docs.values()]))
const free = createRegistry({ scopes: API_TOKEN_SCOPES, actions: registry.list(), deps, idempotency: { reserve: async () => ({ state: 'reserved' }), complete: async () => {}, release: async () => {} } })
const run = (principal, id, input = {}, options = {}) => free.run(principal, id, input, { idempotencyKey: free.get(id).idempotency === 'none' ? undefined : `k-${Math.random()}`, ...options })
const said = (promise) => promise.then((out) => (out?.status ? `${out.status}` : 'yes'), (error) => `${error.status} ${error.code}: ${error.message}`)
const WHERE = `403 other_team: ${OTHER_TEAM_SLATE}`
const NOWHERE = '404 not_found: Slate not found or unavailable.'
const NO_LINK = '404 not_found: There is no link like that of yours to turn off. It may be off already.'

const AWAY = [['inB', WHERE], ['named', WHERE], ['strange', NOWHERE], ['ofAinB', WHERE], ['ofBinA', WHERE], ['inFolder', WHERE]]
const plan = { message: 'x', operations: [{ kind: 'add_nodes', count: 1, ids: ['n9'], text: 'New', shape: 'rectangle' }] }

test('slates by their address: each as the list says, for a read, a change and a copy', async () => {
  await world()
  const before = everything()
  for (const [shareId, answer] of AWAY) for (const [id, more] of [
    ['slates.get'], ['slates.view'], ['comments.list'], ['exports.slate', { format: 'svg' }], ['versions.list'], ['links.get'], ['ideas.get'], ['agentTasks.list'],
    ['slates.applyOperations', { expectedRevision: 1, plan }], ['slates.copy'], ['slates.updateSettings', { showGrid: false }], ['slates.issueInvite', { role: 'edit' }], ['slates.delete'],
    ['comments.add', { noteId: 'n1', text: 'Hello' }], ['agentTasks.create', { text: 'Tidy it' }], ['links.share', {}], ['trail.setParent', { parent: null }],
    ['library.submit', { kind: 'slate', title: 'A plan', summary: 'How we plan the week', category: 'plan' }],
  ]) assert.equal(await said(run(token(), id, { shareId, ...more }, { confirm: true })), answer, `${id} ${shareId}`)
  assert.equal(everything(), before, 'nothing is written')
  for (const shareId of ['inA', 'own', 'openC']) assert.equal(await said(run(token(), 'slates.get', { shareId })), '200', shareId)
  for (const [shareId] of AWAY.filter(([name]) => name !== 'strange')) assert.equal(await said(deps.authorizeTokenForSlate({ _id: null, userId: 'dee' }, shareId).then((out) => ({ status: out.authorized ? 200 : 404 }))), '200', `the person: ${shareId}`)
})

test('a public slate: as somebody signed out reads it, and nothing more', async () => {
  await world()
  for (const shareId of ['openB', 'openBo']) {
    const visitor = (await run(principalFromVisitor('1.2.3.4'), 'slates.get', { shareId })).body
    assert.deepEqual((await run(token(), 'slates.get', { shareId })).body, visitor, shareId)
    assert.equal(visitor.access.canEdit, false)
    for (const answer of [await deps.authorizeTokenForSlate(tokenLike(token()), shareId, false)]) assert.deepEqual([answer.authorized, answer.access.isOwner, answer.access.canEdit], [true, false, false])
    assert.equal((await deps.authorizeTokenForSlate(tokenLike(token()), shareId, true)).authorized, false)
  }
  const owner = shareIdAnswer('openB', WHERE), other = shareIdAnswer('openBo', NOWHERE)
  for (const [shareId, answer] of [owner, other]) for (const [id, more] of [['slates.applyOperations', { expectedRevision: 1, plan }], ['slates.copy'], ['comments.list'], ['comments.add', { noteId: 'n1', text: 'Hello' }]])
    assert.equal(await said(run(token(), id, { shareId, ...more })), answer, `${id} ${shareId}`)
})
function shareIdAnswer(shareId, answer) { return [shareId, answer] }

test('things by their ids', async () => {
  await world()
  const elsewhere = `403 other_team: ${OTHER_TEAM}`, NO_DRAWING = '404 not_found: That shape is not in your library.'
  await db.libraryItems.insertOne({ _id: 'item', kind: 'component', origin: 'user', status: 'draft', slug: 'i', title: 'Item', summary: 'x', category: 'plan', authorId: 'dee', authorName: 'Dee', provenance: {}, versionCount: 1, counts: {}, team: { orgId: 'B', version: 1 } })
  await db.sharedLinks.insertOne({ _id: 'link1', slateId: '_inB', ownerId: 'dee', on: true, madeBy: { userId: 'dee' }, forms: ['view'], updatedAt: new Date(1), createdAt: new Date(1) })
  await db.rooms.insertOne({ _id: 'room0001', slateId: '_inB', shareId: 'inB', hostUserId: 'dee', orgId: 'B', live: true, status: 'open' })
  await db.slatePresentations.insertOne({ _id: 'deck1', slateShareId: 'inB', userId: 'dee' })
  await db.shapes.insertMany([['drawing1', 'dee', 'B'], ['drawing2', 'bo', 'B'], ['drawing3', 'dee', 'A'], ['drawing4', 'dee', null]].map(([_id, ownerId, teamId]) => ({ _id, ownerId, teamId, kind: 'drawing', visibility: 'private', name: _id, removedAt: null, usedAt: 1, createdAt: 1 })))
  await db.learnCertificates.insertOne({ _id: 'certOfTeamB0000000000000', orgId: 'B', learner: { userId: 'dee' }, issuedBy: 'bo' })
  for (const [id, input, answer] of [
    ['projects.get', { projectId: 'driveB' }, elsewhere], ['projects.get', { projectId: 'folderB' }, elsewhere], ['projects.get', { projectId: 'driveBo' }, '404 not_found: Project not found or unavailable.'],
    ['projects.slates', { projectId: 'driveB' }, elsewhere], ['projects.create', { name: 'New', parentId: 'driveB' }, elsewhere], ['projects.delete', { projectId: 'driveB' }, elsewhere],
    ['projects.moveSlate', { shareId: 'inA', projectId: 'driveB' }, elsewhere], ['slates.copy', { shareId: 'inA', projectId: 'driveB' }, elsewhere], ['slates.create', { brief: 'x', projectId: 'driveB' }, elsewhere],
    ['library.get', { itemId: 'item' }, elsewhere], ['library.withdraw', { itemId: 'item' }, elsewhere], ['library.fork', { itemId: 'none', targetShareId: 'inB' }, WHERE],
    ['links.turnOff', { linkId: 'link1' }, elsewhere], ['links.turnOff', { linkId: 'inB' }, WHERE], ['links.turnOff', { linkId: 'strange' }, NO_LINK], ['links.turnOff', { linkId: 'nowhere' }, NO_LINK], ['links.turnOff', { linkId: 'p_deck1' }, elsewhere],
    ['drawings.update', { id: 'lib:drawing1', title: 'Else' }, NO_DRAWING], ['drawings.remove', { id: 'lib:drawing1' }, NO_DRAWING], ['drawings.remove', { id: 'lib:drawing2' }, NO_DRAWING], ['rooms.end', { roomId: 'room0001' }, '404 room_not_found: That room is not here.'], ['learn.getCertificate', { certificateId: 'certOfTeamB0000000000000' }, '404 not_found: There is no certificate with this id.'],
  ]) {
    const got = await said(run(token(), id, input, { confirm: true }))
    assert.equal(got, answer, `${id} ${JSON.stringify(input)}`)
  }
  assert.equal(await said(run(token(), 'projects.get', { projectId: 'driveA' })), '200')
  assert.deepEqual((await run(token(), 'drawings.list')).body.drawings.map((one) => one.id).sort(), ['lib:drawing3', 'lib:drawing4'])
  assert.equal(await said(run(token('B'), 'projects.get', { projectId: 'driveB' })), '409 team_switched: This token works in Team B. Open Team B in Slatebox, then ask again.')
})

test('lists: none of the others', async () => {
  await world()
  await db.sharedLinks.insertMany(['_inA', '_inB'].map((slateId, i) => ({ _id: `l${i}`, slateId, ownerId: 'dee', on: true, forms: ['view'], madeBy: { userId: 'dee', kind: 'person' }, version: 1, copy: false, createdAt: new Date(1), updatedAt: new Date(1), opens: 0 })))
  await db.slateTrash.insertMany(['A', 'B'].map((orgId) => ({ _id: `t${orgId}`, shareId: `gone${orgId}`, userId: 'dee', orgId, name: 'Gone', trashedAt: Date.now(), purgeAt: Date.now() + 1e9, slate: { options: {} } })))
  const names = async (who, id, input, key, field = 'shareId') => (await run(who, id, input)).body[key].map((row) => row[field]).sort()
  assert.deepEqual(await names(token(), 'slates.list', {}, 'slates'), ['inA', 'own'])
  await db.slates.updateMany({ shareId: { $nin: ['inA', 'own'] } }, { $set: { lastSaved: 9 } })
  assert.deepEqual(await names(token(), 'slates.list', { limit: 2 }, 'slates'), ['inA', 'own'], 'a short list is still full')
  assert.deepEqual(await names(token(), 'trash.list', {}, 'slates'), ['goneA'])
  assert.deepEqual(await names(token(), 'projects.list', {}, 'projects', 'projectId'), ['driveA', 'driveOwn'])
  assert.deepEqual(await names(token(), 'links.list', {}, 'links'), ['inA'])
  assert.equal(await said(run(token(), 'trash.restore', { shareId: 'goneB' })), WHERE)
})

test('both slate rules and the project rule, wherever a call comes to a thing', async () => {
  await world()
  const inCall = (who, fn) => withAuditContext({ principal: who }, fn)
  for (const [shareId] of AWAY) {
    assert.equal(await inCall(token(), () => resolvePresentationSlate(shareId, 'dee')), null, shareId)
    assert.equal((await deps.authorizeTokenForSlate({ _id: 'tokA', userId: 'dee' }, shareId)).authorized, false, `an id without its team is looked up: ${shareId}`)
    assert.equal((await inCall(token(), () => deps.authorizeTokenForSlate({ userId: 'dee' }, shareId))).authorized, false, `a person's id inside its call: ${shareId}`)
  }
  assert.equal((await deps.authorizeTokenForSlate({ _id: 'gone', userId: 'dee' }, 'inA')).authorized, false, 'a token that is not there')
  assert.equal((await inCall(token(), () => resolvePresentationSlate('inA', 'dee'))).canEdit, true)
  const open = await inCall(token(), () => resolvePresentationSlate('openB', 'dee'))
  assert.equal(open.canEdit, false)
  assert.equal((await inCall(page, () => resolvePresentationSlate('inB', 'dee'))).canEdit, true, 'the page')
  assert.equal(await inCall(token(), () => projectAccess.roleFor({ _id: 'dee' }, 'driveB')), null)
  assert.equal(await inCall(token(), () => projectAccess.roleFor({ _id: 'dee' }, 'driveA')), 'owner')
  assert.equal(await projectAccess.roleFor({ _id: 'dee' }, 'driveB'), 'owner')
  assert.equal(await deps.opensPlace(token(), { projectId: 'driveB' }), false)
  assert.equal(await deps.opensPlace(token(), { shareId: 'inB' }), false)
  assert.equal(await deps.opensPlace(token(), { projectId: 'driveA' }), true)
})

test('what is asked beside a call has the same answer: a large body, a change that waits for a yes, a picture of the answer', async () => {
  await world()
  for (const [shareId, answer] of AWAY) {
    const input = { shareId, expectedRevision: 1, plan }
    assert.equal(await said(free.mayStart(token(), 'slates.applyOperations', { shareId })), answer, `mayStart ${shareId}`)
    assert.equal(await said(free.reaches(token(), 'slates.applyOperations', input)), answer, `reaches ${shareId}`)
    assert.equal(await said(free.peek(token(), 'links.turnOff', { linkId: shareId })), answer === NOWHERE ? NO_LINK : answer, `peek ${shareId}`)
    assert.equal(await readerOf(deps)(token(), shareId), null, `picture ${shareId}`)
  }
  assert.equal(await said(free.mayStart(token(), 'slates.applyOperations', { shareId: 'inA' })), 'yes')
  assert.equal((await readerOf(deps)(token(), 'inA')).shareId, 'inA')
  let seen
  const action = { ...registry.get('slates.get'), precheck: () => { seen = deps.ownTeam.runningTeam('dee') } }
  await createRegistry({ scopes: API_TOKEN_SCOPES, actions: [action], deps }).admits(token(), 'slates.get', { shareId: 'inA' })
  assert.equal(seen, 'A')
})

test('what the person does themselves is as before: the page, the phone app, and what Slatebox runs after their click', async () => {
  await world()
  await db.slateApiTokens.insertOne({ _id: 'phone', tokenHash: 'phone', userId: 'dee', name: 'Phone', kind: 'oauth', resource: 'https://slatebox.example/api/v1/viewer', scopes: ['slates:read'], orgId: 'A', revokedAt: null, createdAt: 1 })
  const phone = { ...token(), tokenId: 'phone', firstParty: 'viewer', scopes: ['slates:read'] }
  const click = { ...token(), tokenId: 'chat:app', tokenName: 'Ask Slatebox', teamId: undefined }
  for (const who of [page, phone, click]) for (const shareId of ['inA', 'inB', 'named', 'ofAinB', 'own'])
    assert.equal(await said(run(who, 'slates.get', { shareId })), who === page ? await said(run(page, 'slates.get', { shareId })) : '200', `${who.tokenId} ${shareId}`)
  assert.equal((await deps.authorizeTokenForSlate({ _id: 'phone', userId: 'dee' }, 'inB')).authorized, true)
  assert.deepEqual((await run(click, 'slates.list')).body.slates.map((row) => row.shareId).filter((id) => ['inB', 'ofAinB'].includes(id)).sort(), ['inB', 'ofAinB'])
})

test('no answer comes sooner than another', async () => {
  await world()
  for (const [id, more] of [['slates.get'], ['slates.copy'], ['library.submit', { kind: 'slate', title: 'A plan', summary: 'How we plan the week', category: 'plan' }]])
    for (const shareId of ['inB', 'strange']) {
      const began = performance.now()
      await said(run(token(), id, { shareId, ...more }))
      assert.ok(performance.now() - began >= 150, `${id} ${shareId}`)
    }
})

test('each call reads who asks again: gone from the team, token ended, another team open', async () => {
  await world()
  const caller = token()
  assert.equal(await said(run(caller, 'slates.get', { shareId: 'inA' })), '200')
  await db.users.updateOne({ _id: 'dee' }, { $set: { orgId: 'B' } })
  assert.match(await said(run(caller, 'slates.get', { shareId: 'inA' })), /^409 team_switched: This token works in Team A/)
  await db.users.updateOne({ _id: 'dee' }, { $set: { teams: [{ orgId: 'B', via: 'invite' }] } })
  for (const call of [() => run(caller, 'slates.get', { shareId: 'inA' }), () => free.reaches(caller, 'slates.get', { shareId: 'inA' }), () => free.mayStart(caller, 'slates.get', { shareId: 'inA' })]) assert.match(await said(call()), /^401 unauthorized/)
  await world()
  await db.slateApiTokens.updateOne({ _id: 'tokA' }, { $set: { revokedAt: 1 } })
  assert.match(await said(run(caller, 'slates.get', { shareId: 'inA' })), /^401 unauthorized/)
})

test('and once more right before a slate is written: refused when the token ended, its person left the team or may not change the slate now', async () => {
  const people = (change) => () => db.users.updateOne({ _id: 'dee' }, { $set: change })
  for (const [change, answer, shareId = 'inA'] of [
    [people({ teams: [{ orgId: 'B', via: 'invite' }], orgId: 'B' }), /^401 /], [() => db.slateApiTokens.updateOne({ _id: 'tokA' }, { $set: { revokedAt: 1 } }), /^401 /],
    [() => {}, /^201$/, 'boInA'], [() => db.projectAccess.updateOne({ _id: 'pa1' }, { $set: { role: 'viewer' } }), /^403 /, 'boInA'], [() => db.projectAccess.deleteMany({}), /^404 /, 'boInA'],
  ]) {
    await world()
    await db.projects.insertOne({ _id: 'driveBoA', rootId: 'driveBoA', parentId: null, ownerId: 'bo', orgId: 'A', name: 'Bo in A', depth: 0 })
    await db.projectAccess.insertOne({ _id: 'pa1', projectId: 'driveBoA', kind: 'team', orgId: 'A', userId: null, role: 'editor' })
    await db.slates.insertOne(slate('boInA', 'bo', { orgId: 'A', projectId: 'driveBoA' }))
    // the change comes after everything the action itself asks, right before the write
    const saveCore = { ...deps.saveCore, save: async (request) => { await change(); return deps.saveCore.save(request) } }
    const one = createRegistry({ scopes: API_TOKEN_SCOPES, actions: [registry.get('slates.applyOperations')], deps: { ...deps, saveCore, presence: null, suggestions: null } })
    const before = JSON.stringify(await db.slates.find({}).toArray())
    assert.match(await said(one.run(token(), 'slates.applyOperations', { shareId, expectedRevision: 1, plan })), answer)
    assert.equal(JSON.stringify(await db.slates.find({}).toArray()) === before, !answer.test('201'))
  }
  await world()
  const { suggestions } = await import('../web/app/server/agents/suggestions-meteor.js')
  for (const write of [() => slateSaveCore.create({ row: { shareId: 'x' } }), () => suggestions.suggest(token(), {}, {}), () => suggestions.suggestBoard(token(), {}, {})])
    await assert.rejects(withAuditContext({ principal: token(), stands: async () => { throw new Error('no') } }, write), /^Error: no$/)
})

test('made in no team: it works on what is in no team, and says where to allow it for the rest', async () => {
  await world({ open: null, teams: [] })
  assert.equal(await said(run(token('none'), 'slates.get', { shareId: 'own' })), '200')
  assert.equal(await said(run(token('none'), 'projects.list')), '200', 'in no team: everything as it was')
  const alone = Object.fromEntries(await Promise.all([['slates.get', { shareId: 'own' }], ['slates.exportMermaid', { shareId: 'own' }], ['comments.list', { shareId: 'own' }], ['instance.describe', {}]].map(async ([id, input]) => [id, (await run(token('none'), id, input)).body])))
  for (const open of ['A', 'B']) {
    await world({ open })
    const list = (await run(token('none'), 'slates.list')).body.slates.map((row) => row.shareId)
    assert.deepEqual(list, ['own'])
    for (const id of Object.keys(alone)) assert.deepEqual((await run(token('none'), id, id === 'instance.describe' ? {} : { shareId: 'own' })).body, alone[id], `${id}, ${open} open`)
    for (const shareId of ['inA', 'inB', 'named']) assert.equal(await said(run(token('none'), 'slates.get', { shareId })), WHERE)
    for (const action of free.list().filter((one) => one.principals.includes('agent') && !NO_TEAM_ACTIONS.has(one.id))) {
      const answer = await said(run(token('none'), action.id, { shareId: 'own' }))
      if (/^403 (insufficient_scope|person_required|token_not_for_this)|^404 not_available|^501 |^503 /.test(answer)) continue
      assert.equal(answer, `409 team_switched: This token was made before you joined Team ${open}, so it can't do this there. Make a new token in this team (Profile → Developer).`, action.id)
    }
  }
  const made = await run(token('none'), 'slates.applyOperations', { shareId: 'own', expectedRevision: 1, plan })
  assert.ok([200, 201, 202].includes(made.status))
})

// ---- the doors and the table ----
const root = new URL('../', import.meta.url)
const sources = (at) => readdirSync(new URL(at, root), { recursive: true }).filter((file) => /\.m?js$/.test(file) && !/node_modules|generated/.test(file)).map((file) => `${at}/${file}`)

test('every call of the token\'s slate rule says whose token it is', () => {
  const calls = [...sources('web/app/server'), ...sources('enterprise')].flatMap((file) => [...readFileSync(new URL(file, root), 'utf8').matchAll(/authorizeTokenForSlate\((\{[^}]*\}|[\w.]+(?:\([^)]*\))?)/g)].map(([, first]) => [file, first]))
  const right = (first) => /^tokenLike\(principal\)$|^\{ _id: tokenId \?\? null, userId/.test(first)
  // (its own declaration, its words in comments, and the visitor's reading inside it)
  assert.deepEqual(calls.filter(([file, first]) => !right(first) && !file.endsWith('api-token-core.mjs') && first !== 'token').map((call) => call.join(' ')), [])
  assert.ok(calls.filter(([, first]) => right(first)).length >= 8)
})

test('every action an agent has is in the table once', async () => {
  const actions = new Set()
  for (const edition of ['cloud', 'self-host']) for (const action of (await fullRegistry(edition, { solids: true })).list()) if (action.principals.includes('agent')) actions.add(action.id)
  const waits = flat(AGENT_WAITS)
  assert.deepEqual([...actions].filter((id) => !waits.includes(id)).sort(), [], 'in no line of scripts/named-team.table.mjs AGENT_WAITS: read there')
  assert.deepEqual(waits.filter((id) => !actions.has(id)), [], 'in the table and gone')
  assert.equal(new Set(waits).size, waits.length, 'twice')
  assert.deepEqual([...NO_TEAM_ACTIONS].sort(), flat(AGENT_NO_TEAM).sort())
})

test('every id an agent can name is asked whose it is, or says here why not', async () => {
  const ELSEWHERE = {
    'part of what the call names beside it': 'actionId activityId askId attemptId boardId coachId commentId componentId factId groupId hiddenId inviteId intoNoteId itemIds nodeId noteId noteIds pageId photoIds pictureId presentationId printId questionId roundId ideaRoundId seatId sectionId sectionIds stepId stopId studentId studentIds taskId versionId candidateId assignmentId citeIds folderId actionIds entryId',
    'found by the project it is in, whose role is asked (projects/project-access.mjs)': 'proposalId suggestionId',
    'the person\'s own, in no team': 'execId ideaId planId styleId tokenId draftId previewId courseId confirmationId installId meetingId uuid fileId connectionId schoolId integrationId',
    'a team or a person, compared with the token\'s team (teams/named-team.mjs)': 'orgId teamId userId importId invitationId reportId',
    'names nothing that is kept': 'recipeId promptId id ids welcomeAid',
  }
  const known = new Set([...Object.keys(NAMED_THINGS), ...Object.values(ELSEWHERE).join(' ').split(' ')])
  const missing = new Set()
  for (const edition of ['cloud', 'self-host']) for (const action of (await fullRegistry(edition, { solids: true })).list())
    if (action.principals.includes('agent')) for (const field of Object.keys(action.input.properties ?? {})) if (/(Id|Ids|^ids?)$/.test(field) && !known.has(field)) missing.add(`${field} (${action.id})`)
  assert.deepEqual([...missing], [])
})

test('a first class of one\'s own: what was connected before goes on in its team, by whomever it was added', async () => {
  const teams = async () => Object.fromEntries((await db.slateApiTokens.find({}).toArray()).map((row) => [row._id, row.orgId]))
  await world({ open: null, teams: [] })
  const made = (await run(token('none'), 'classes.create', { name: 'Art', ages: '13+' })).body
  const { orgId, projectId } = await db.rosterClasses.findOne({ _id: made.classId })
  assert.deepEqual(await teams(), { tokA: 'A', tokB: 'B', tokNone: orgId })
  await db.slates.insertOne(slate('inClass', 'dee', { orgId, projectId }))
  assert.equal(await said(run(token('none'), 'classes.get', { classId: made.classId })), '200')
  for (const shareId of ['inClass', 'own']) assert.equal(await said(run(token('none'), 'slates.get', { shareId })), '200', shareId)
  // the next classes lie in the same team: nothing to connect again
  const next = (await run(token('none'), 'classes.create', { name: 'Music', ages: '13+' })).body
  assert.equal((await db.rosterClasses.findOne({ _id: next.classId })).orgId, orgId)
  assert.equal(await said(run(token('none'), 'classes.get', { classId: next.classId })), '200')
  // somebody in a team already: a class of theirs moves nothing
  await world()
  await run(token('A'), 'classes.create', { name: 'Art', ages: '13+' })
  assert.deepEqual(await teams(), { tokA: 'A', tokB: 'B', tokNone: null })
})

test('another team opened while a call runs: what it began lands in the token\'s team', async () => {
  const opens = (id) => ({ ...registry.get(id), handler: async (...args) => { await db.users.updateOne({ _id: 'dee' }, { $set: { orgId: 'B' } }); return registry.get(id).handler(...args) } })
  const some = () => createRegistry({ scopes: API_TOKEN_SCOPES, actions: [opens('slates.applyOperations'), opens('slates.create'), registry.get('slates.get'), registry.get('projects.create')], deps: { ...deps, presence: null, suggestions: null }, idempotency: { reserve: async () => ({ state: 'reserved' }), complete: async () => {}, release: async () => {} } })
  await world()
  assert.equal(await said(some().run(token(), 'slates.applyOperations', { shareId: 'inA', expectedRevision: 1, plan })), '201')
  assert.ok((await db.slates.findOne({ shareId: 'inA' })).nodes.some((one) => one.options.id === 'n9'))
  await world()
  const made = (await some().run(token(), 'slates.create', { brief: 'New' }, { idempotencyKey: 'k-new' })).body
  assert.equal((await db.slates.findOne({ shareId: made.shareId })).orgId, 'A')
  // the next call waits, but for one of a script that began before (exec/gate.mjs); and that one too ends with the membership
  assert.match(await said(some().run(token(), 'slates.get', { shareId: 'inA' })), /^409 team_switched/)
  assert.equal(await said(some().run(token(), 'slates.get', { shareId: made.shareId }, { begun: true })), '200')
  assert.equal(await said(some().run(token(), 'slates.get', { shareId: 'inB' }, { begun: true })), WHERE)
  assert.match(await said(some().run(token(), 'projects.create', { name: 'New' }, { begun: true, idempotencyKey: 'k-p' })), /^409 team_switched/, 'what goes by the open team waits')
  await db.users.updateOne({ _id: 'dee' }, { $set: { teams: [{ orgId: 'B', via: 'invite' }] } })
  assert.match(await said(some().run(token(), 'slates.get', { shareId: made.shareId }, { begun: true })), /^401 /)
})

test('a role in a project, asked at the same moment by a token and by the page of its person: each has its own', async () => {
  await world()
  const { projectsHost } = await import('../web/app/server/projects/host.mjs')
  const asks = { token: () => withAuditContext({ principal: token() }, () => projectsHost.api.roleFor('dee', 'driveB')), page: () => withAuditContext({ principal: page }, () => projectsHost.api.roleFor('dee', 'driveB')) }
  for (const order of [['token', 'page'], ['page', 'token']])
    assert.deepEqual(Object.fromEntries(await Promise.all(order.map(async (who) => [who, await asks[who]()]))), Object.fromEntries(order.map((who) => [who, who === 'page' ? 'owner' : null])), order.join())
  // made in no team is not the page either
  const none = withAuditContext({ principal: token('none') }, () => projectsHost.api.roleFor('dee', 'driveB'))
  assert.deepEqual(await Promise.all([none, asks.page()]), [null, 'owner'])
})
