// Someone named on a teammate's private slate, and what that name opens once they are no longer in the team. Named with the
// real Share method, and out of the team by each real way out; then every door is tried as they would try it.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/named-access.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

process.env.SLATEBOX_MULTI_TEAM = '1'
meteor.Meteor.settings.slateboxAPI = { publicKey: 'pk-test', secretKey: 'sk-test-relay-secret' }
meteor.Meteor.settings.public = { ...meteor.Meteor.settings.public, wsUrl: 'ws://relay.invalid' }
// the script runner finds its worker in the built app; no script runs here
meteor.mock('server/exec/meteor', { createMeteorExec: () => ({}), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null })
// the Slates page's reader, on the in-memory database (which has find, sort and limit, and no count(query))
meteor.mock('server/common/rawMongoSearch', { default: async (collection, query, op, sort, skip, limit) => {
  const rows = await collection.rawCollection().find(query, { sort: typeof sort === 'string' ? { [sort]: -1 } : sort }).toArray()
  return op === 'count' ? rows.length : rows.slice(skip || 0, limit ? (skip || 0) + limit : undefined)
} })
const relaySent = []
const realFetch = globalThis.fetch
globalThis.fetch = async (url, options) => {
  if (!String(url).startsWith('http://relay.invalid')) return realFetch(url, options)
  relaySent.push(JSON.parse(Buffer.from(options.body.split('.')[0], 'base64url').toString('utf8')))
  return { status: 200, text: async () => '{"ok":true,"control":1}' }
}

await import('../web/app/server/methods/slateAccess.js')
await import('../web/app/server/methods/collaborators.js')
await import('../web/app/server/methods/team-member-slates.js')
await import('../web/app/server/methods/organizations.js')
await import('../web/app/server/methods/presentations.js')
const { projectsCore } = await import('../web/app/server/projects/meteor.js')
const { trash } = await import('../web/app/server/trash/meteor.js')
await import('../web/app/server/publications.js')
const { teamsCore } = await import('../web/app/server/teams/store.js')
const { scimService } = await import('../web/app/server/scim/meteor.js')
const { rosters } = await import('../web/app/server/roster/meteor.js')
const { relaySeats } = await import('../web/app/server/common/relay-seats-meteor.js')
const { canReadSlate, canEditSlate, canCommentSlate, deckAuthorMayKeep } = await import('../web/app/server/common/slate-access.js')
const { namedAccess } = await import('../web/app/server/sharing/named-access-meteor.js')
const { resolveSlateRole } = await import('../web/app/server/methods/slate-role.mjs')
const { membershipsOf } = await import('../web/app/server/teams/memberships.mjs')
const { deps } = await import('../web/app/server/actions/mount.js')
const { default: tokens } = await import('../web/app/server/api-token-auth.mjs')
relaySeats.stop()
const { db } = meteor

const team = (orgId, more = {}) => ({ orgId, owner: false, via: 'invite', ...more })
const session = { resume: { loginTokens: [{ hashedToken: 'hash-person' }] } }
meteor.loginToken('conn-person', 'hash-person')
const person = { userId: 'person', connection: { id: 'conn-person', clientAddress: '127.0.0.1' } }
const account = () => db.users.findOne({ _id: 'person' })

beforeEach(async () => {
  meteor.resetDb()
  relaySent.length = 0
  await db.organizations.insertMany([{ _id: 'A', name: 'Team A' }, { _id: 'B', name: 'Team B' }])
  await db.users.insertMany([
    { _id: 'owner', orgId: 'A', isOrgOwner: true, teams: [team('A', { owner: true })], emails: [{ address: 'owner@a.example', verified: true }], profile: {} },
    { _id: 'person', orgId: 'A', isOrgOwner: false, teams: [team('A'), team('B')], emails: [{ address: 'person@a.example', verified: true }], profile: {}, services: session },
  ])
  await db.permissions.insertOne({ _id: 'p1', userId: 'owner', orgId: 'A', claimId: 'admin' })
  await db.slates.insertOne({ _id: 's1', shareId: 'share1', userId: 'owner', orgId: 'A', nodes: [], options: { id: 'room1', name: 'Pay review', nameSearch: 'pay review', isPrivate: true } })
  await db.comments.insertOne({ _id: 'c1', slateId: 's1', nodeId: 'n1', text: 'private words', timestamp: 1 })
  await meteor.call('slateAccess.configureMember', { userId: 'owner' }, { slateId: 's1', memberId: 'person', permission: 'EDIT' })
})

const attempt = async (fn) => { try { return await fn() } catch (error) { return { error: error.error || error.message } } }
/** What the person gets at each door. token: one they made while in the team, and one they make now in the team they are in. */
async function doors(token) {
  const slate = await db.slates.findOne({ _id: 's1' })
  const user = await account()
  const signedIn = Boolean(user && !user.isDisabled && user.services?.resume?.loginTokens?.length)
  const callerOf = (secret) => secret && tokens.authenticateApiRequest({ headers: { authorization: `Bearer ${secret}` } })
  const asToken = async (secret) => {
    const found = await callerOf(secret)
    return Boolean(found && (await tokens.authorizeTokenForSlate(found.token, 'share1', true)).authorized)
  }
  const page = signedIn && await attempt(() => meteor.call('slates.open', person, { shareId: 'share1' }))
  const room = signedIn && await attempt(() => meteor.call('collaborators.init', person, { id: 'visitor-1', shareId: 'share1' }))
  const fresh = signedIn && !user.classroom?.student ? (await tokens.createApiToken({ userId: 'person', name: 'now', scopes: ['slates:read', 'slates:write'] })).token : null
  const list = signedIn && await attempt(() => meteor.call('slates.open', person, { type: 'team', private: true }))
  if (list?.error) throw new Error(`the list could not be read: ${list.error}`)
  const caller = await callerOf(token) || await callerOf(fresh)
  const asked = caller && await deps.listSlates({ userId: 'person', orgId: user.orgId, scope: 'team', q: 'Pay', limit: 25, sort: 'updated' })
  return {
    page: Boolean(page?.slateBase),
    room: Boolean(room?.wsParams?.token),
    read: signedIn && await canReadSlate('person', slate), save: signedIn && await canEditSlate('person', slate), comment: signedIn && await canCommentSlate('person', slate),
    comments: signedIn ? (await meteor.subscribe('comments', person, { slateId: 's1' })).docs.length > 0 : false,
    oldToken: await asToken(token), newToken: await asToken(fresh),
    listed: Boolean(list?.slates?.some((row) => row._id === 's1')),
    searched: Boolean(asked?.some((row) => row.shareId === 'share1')),
  }
}
const ALL = { page: true, room: true, read: true, save: true, comment: true, comments: true, oldToken: true, newToken: true, listed: true, searched: true }
const NONE = Object.fromEntries(Object.keys(ALL).map((door) => [door, false]))

const WAYS = {
  'leaves the team': () => teamsCore.leave('person', 'A'),
  'removed by an admin, account kept': () => meteor.call('organizations.removeMember', { userId: 'owner' }, 'person', { teamId: 'A' }),
  // in no other team, the account stays too (1224)
  'removed by an admin, in no other team': async () => {
    await db.users.updateOne({ _id: 'person' }, { $set: { teams: [team('A')] } })
    await meteor.call('organizations.removeMember', { userId: 'owner' }, 'person', { teamId: 'A' })
  },
  // the one account a removal still deletes besides a student's: the one its invitation made, nobody ever used and that owns nothing
  'removed by an admin, an invitation never accepted (account deleted)': async () => {
    await db.users.updateOne({ _id: 'person' }, { $set: { teams: [team('A')], emails: [{ address: 'person@a.example', verified: false }], services: {}, neverUsed: { madeBy: 'invitation', orgId: 'A', at: new Date(0) } } })
    await db.slateApiTokens.deleteMany({ userId: 'person' }) // a token would be a trace of use
    await meteor.call('organizations.removeMember', { userId: 'owner' }, 'person', { teamId: 'A' })
  },
  'taken out by the company directory, in another team too': () => scimOff(),
  'taken out by the company directory, in no other team': async () => {
    await db.users.updateOne({ _id: 'person' }, { $set: { teams: [team('A')] } })
    await scimOff()
  },
  'turned off by the company directory, in another team too': () => scimOff('off'),
  'removed from their class by the school': async () => {
    await db.users.updateOne({ _id: 'person' }, { $set: { 'teams.0': team('A', { via: 'roster', role: 'coteacher' }) } })
    await db.projects.insertOne({ _id: 'class', rootId: 'class', parentId: null, ownerId: 'owner', orgId: 'A', name: 'Biology' })
    await db.rosterConnections.insertOne({ _id: 'conn', source: 'manual', ownerUserId: 'owner', createdBy: 'owner' })
    await db.rosterIdentities.insertOne({ _id: 'i1', connectionId: 'conn', externalId: 'x1', role: 'student', userId: 'person' })
    await db.rosterClasses.insertOne({ _id: 'k1', connectionId: 'conn', source: 'manual', orgId: 'A', projectId: 'class', teacherUserId: 'owner', name: 'Biology', studentIds: ['x1'], coTeacherIds: [], archivedAt: null })
    await rosters.removeStudent({ kind: 'person', userId: 'owner' }, 'k1', 'x1')
  },
}
// what becomes of the row: ended with this reason, gone with the account, or waiting (the company may turn the person on again)
const ENDS = {
  'leaves the team': 'left the team', 'removed by an admin, account kept': 'removed from the team', 'removed by an admin, in no other team': 'removed from the team',
  'removed by an admin, an invitation never accepted (account deleted)': null,
  'taken out by the company directory, in another team too': 'removed by the company directory', 'taken out by the company directory, in no other team': 'removed by the company directory',
  'turned off by the company directory, in another team too': 'waits', 'removed from their class by the school': 'removed by the school roster',
}
async function scimOff(how = 'deleteUser') {
  if (!await db.ssoConnections.findOne({ _id: 'sso-a' })) await db.ssoConnections.insertOne({ _id: 'sso-a', orgId: 'A', enabled: true, protocol: 'oidc', domains: [{ domain: 'a.example', verifiedAt: new Date() }] })
  if (how === 'deleteUser') await scimService.deleteUser('A', 'person')
  else await scimService.patchUser('A', 'person', { schemas: ['urn:ietf:params:scim:api:messages:2.0:PatchOp'], Operations: [{ op: 'replace', path: 'active', value: how === 'on' }] }, 'http://x')
}

test('before: the person named on the slate comes in at every door', async () => {
  const { token } = await tokens.createApiToken({ userId: 'person', name: 'old', scopes: ['slates:read', 'slates:write'] })
  assert.deepEqual(await doors(token), ALL)
})
for (const [way, happens] of Object.entries(WAYS)) {
  test(`${way}: nothing of the slate is theirs any more`, async (t) => {
    const { token } = await tokens.createApiToken({ userId: 'person', name: 'old', scopes: ['slates:read', 'slates:write'] })
    // a page of theirs is open in the slate's live room, and its comments are on the screen
    await meteor.call('collaborators.init', person, { id: 'visitor-1', shareId: 'share1' })
    await relaySeats.look()
    relaySent.length = 0
    const revision = (await db.slates.findOne({ _id: 's1' })).sharingRevision
    await happens()
    const recheck = (await db.slates.findOne({ _id: 's1' })).sharingRevision > revision
    await relaySeats.look()
    const closed = relaySent.some((message) => message.ends?.length)
    const [row] = await db.slateAccess.find({ slateId: 's1', userId: 'person' }).toArray()
    const now = await doors(token)
    t.diagnostic(`${way}: open doors [${Object.keys(now).filter((door) => now[door]).join(', ')}], the open page's room closed ${closed}, the row ${row ? row.endedWhy || 'waits' : 'gone'}, in team A ${JSON.stringify((await account())?.teams?.find((m) => m.orgId === 'A') ?? null)}`)
    assert.deepEqual(now, NONE)
    assert.equal(closed, true, 'the page that was open lost its live room')
    assert.equal(recheck, true, 'comments, chat and agent runs on the open page ask again')
    if (ENDS[way] === null) assert.equal(row, undefined)
    else if (ENDS[way] === 'waits') assert.equal(row.endedAt, undefined)
    else {
      assert.equal(row.endedWhy, ENDS[way])
      assert.ok(row.endedAt instanceof Date)
      assert.deepEqual([row.slateAccessPermissionId, row.endedRole], ['NONE', 'EDIT'], 'what it was is kept, so it can be put back')
    }
  })
}

// ---------- what is theirs, at the same ways out ----------
// (an invitation nobody ever accepted has neither a trash nor a presentation: that account was never used)
const USED = Object.entries(WAYS).filter(([way]) => ENDS[way] !== null)
const BY_ROSTER = 'removed from their class by the school'

for (const [way, happens] of USED) {
  const stays = way === BY_ROSTER
  test(`${way}: a slate of the team in their trash ${stays ? 'and the project they made stay theirs' : 'goes to the team\'s owner'}`, async () => {
    await db.slates.insertMany(['A', 'B'].map((orgId) => ({ _id: `mine-${orgId}`, shareId: `mine${orgId}`, userId: 'person', orgId, nodes: [], options: { id: `room-${orgId}`, name: 'Mine' } })))
    await db.projects.insertOne({ _id: 'their-drive', rootId: 'their-drive', parentId: null, ownerId: 'person', orgId: 'A', name: 'Their work' })
    for (const _id of ['mine-A', 'mine-B']) await trash.put({ _id }, { by: 'person' })
    const { purgeAt } = await db.slateTrash.findOne({ _id: 'mine-A' })
    await happens()
    const row = await db.slateTrash.findOne({ _id: 'mine-A' })
    assert.deepEqual([row?.userId, row?.slate.userId, row?.slate.formerOwnerId], stays ? ['person', 'person', undefined] : ['owner', 'owner', 'person'])
    assert.equal(row.purgeAt.getTime(), purgeAt.getTime(), 'with the days it had left')
    assert.equal((await db.slateTrash.findOne({ _id: 'mine-B' }))?.userId, 'person', 'another team\'s stays theirs')
    if (stays) return assert.equal((await db.projects.findOne({ _id: 'their-drive' }))?.ownerId, 'person')
    await trash.restore({ kind: 'person', userId: 'owner' }, 'mineA')
    assert.equal((await db.slates.findOne({ _id: 'mine-A' })).userId, 'owner', 'and the owner can bring it back')
  })
}

// Presentations published before the link kept who published it: they play while their author may edit the slate, so each way
// out marks them first (methods/published-deck.mjs). Here that right comes from a project of the team, and ends with it.
const STEPS = [{ nodeIds: ['a'], narrative: 'First' }]
const LAYOUT = JSON.stringify({ nodes: [{ id: 'a', text: 'First', x: 0, y: 0, width: 100, height: 40 }] })
async function publishedIn(projectId, author, slateOwner = 'owner', orgId = 'A') {
  const shareId = `share-${projectId}`
  await db.slates.insertOne({ _id: `slate-${projectId}`, shareId, userId: slateOwner, orgId, projectId, nodes: [], options: { id: `room-${projectId}`, name: 'Plan', isPrivate: true } })
  await db.slatePresentations.insertOne({ _id: `deck-${projectId}`, slateShareId: shareId, userId: author, orgId: 'A', author, version: 1, updated: 10, timestamp: 10, isPublished: true, viewpoints: STEPS, presentationData: LAYOUT })
}
const plays = async (projectId) => (await meteor.call('presentations.forPlayer', {}, { slateShareId: `share-${projectId}`, asPublished: true }))?.presentation?._id ?? null
const editorOf = (projectId, more = {}) => db.projectAccess.insertOne({ _id: `user_person_${projectId}`, projectId, kind: 'user', userId: 'person', role: 'editor', ...more })

/** Whether the deck was marked before the first write that ends any access: a share, a name on a slate, a place in a team. */
function markedFirst(t, id) {
  const seen = { first: null }
  // (a name that had ended before, put away by the daily check, ends nothing)
  const watch = (name, method, ends = (_change, which) => !which.endedUntil && !which.endedAt) => {
    const real = db[name][method]
    db[name][method] = async function write(...args) {
      const setUp = new Error('who writes').stack.split('\n')[2].includes('named-access.test.mjs') // (a way's own preparation, above)
      if (seen.first === null && !setUp && ends(args[1], args[0])) seen.first = Boolean((await db.slatePresentations.findOne({ _id: id }))?.publishedFor)
      return real.apply(this, args)
    }
    t.after(() => { db[name][method] = real })
  }
  for (const name of ['projectAccess', 'slateAccess']) for (const method of ['deleteOne', 'deleteMany']) watch(name, method)
  for (const method of ['updateOne', 'updateMany']) watch('slateAccess', method, (change) => Boolean(change?.$set?.endedAt))
  watch('users', 'updateOne', (change) => /"(teams|orgId|isDisabled)/.test(JSON.stringify(change)))
  return seen
}

for (const [way, happens] of USED)
  test(`${way}: what they published stays up`, async (t) => {
    await db.projects.insertOne({ _id: 'drive', rootId: 'drive', parentId: null, ownerId: 'owner', orgId: 'A', name: 'Plans' })
    await editorOf('drive')
    await publishedIn('drive', 'person')
    const places = ['drive']
    if (way === BY_ROSTER) {
      // and one in the class itself (the class is made as they are taken out of it, above)
      places.push('class')
      await editorOf('class', { grantedBy: 'roster' })
      await publishedIn('class', 'person')
    }
    assert.equal(await plays('drive'), 'deck-drive')
    // a slate of their own in the team, named to someone: a removal deletes it, with its sharing
    await db.slates.insertOne({ _id: 'own', shareId: 'own', userId: 'person', orgId: 'A', nodes: [], options: { id: 'room-own', name: 'Own' } })
    await db.slateAccess.insertOne({ _id: 'own-1', slateId: 'own', userId: 'owner', owningUserId: 'person', slateAccessPermissionId: 'READ' })
    const marked = markedFirst(t, 'deck-drive')
    await happens()
    assert.equal(marked.first, true, 'kept before any access ends')
    // (a whole account turned off opens nothing, and keeps its shares until the team lets them go: they go here)
    if ((await account())?.isDisabled) await db.projectAccess.deleteMany({ userId: 'person' })
    for (const place of places) {
      assert.equal(await canEditSlate('person', await slateNow(`slate-${place}`)), false, `${place}: they edit it no more`)
      assert.equal(await plays(place), `deck-${place}`, place)
    }
  })

// off the school's roster (nobody took them out by hand): the daily check ends their place in the team
test('no longer on the school\'s roster: their own project and what they published stay, and what was shared with them waits for them', async (t) => {
  await db.users.updateOne({ _id: 'person' }, { $set: { 'teams.0': team('A', { via: 'roster', role: 'coteacher' }) } })
  await db.projects.insertMany([['drive', 'owner'], ['class', 'owner'], ['their-drive', 'person']].map(([_id, ownerId]) => ({ _id, rootId: _id, parentId: null, ownerId, orgId: 'A', name: _id })))
  await editorOf('drive')
  await publishedIn('drive', 'person')
  await db.rosterConnections.insertOne({ _id: 'conn', source: 'manual', ownerUserId: 'owner', createdBy: 'owner' })
  await db.rosterIdentities.insertOne({ _id: 'i1', connectionId: 'conn', externalId: 'x1', role: 'student', userId: 'person' })
  await db.rosterClasses.insertOne({ _id: 'k1', connectionId: 'conn', source: 'manual', orgId: 'A', projectId: 'class', teacherUserId: 'owner', name: 'Biology', studentIds: [], coTeacherIds: [], archivedAt: null })
  const marked = markedFirst(t, 'deck-drive')
  const { failed } = await rosters.sweep()
  assert.deepEqual([failed, (await account()).teams.find((m) => m.orgId === 'A').disabled, marked.first], [0, true, true])
  assert.equal((await db.projects.findOne({ _id: 'their-drive' }))?.ownerId, 'person')
  assert.equal(await canEditSlate('person', await slateNow('slate-drive')), false)
  assert.equal(await plays('drive'), 'deck-drive')
  // listed again, they have what they had
  await projectsCore.returnedToTeam('person', 'A')
  assert.equal((await db.projectAccess.findOne({ _id: 'user_person_drive' }))?.role, 'editor')
})

test('a team deleted by its owner, who is in another team too: what they published on a teammate\'s slate stays up', async (t) => {
  await db.users.updateOne({ _id: 'person' }, { $set: { orgId: 'B', teams: [team('B')] } })
  await db.users.updateOne({ _id: 'owner' }, { $set: { teams: [team('A', { owner: true }), team('B')] } })
  await db.projects.insertOne({ _id: 'drive', rootId: 'drive', parentId: null, ownerId: 'owner', orgId: 'A', name: 'Plans' })
  // a slate of the other team, kept in this team's project, which its owner edits
  await publishedIn('drive', 'owner', 'person', 'B')
  assert.equal(await plays('drive'), 'deck-drive')
  const marked = markedFirst(t, 'deck-drive')
  const answer = await meteor.call('organizations.deleteTeam', { userId: 'owner' }, 'A')
  assert.deepEqual([answer.success, answer.teamOnly], [true, true], answer.reason)
  assert.equal(await db.organizations.findOne({ _id: 'A' }), null)
  assert.equal(marked.first, true, 'kept before any access ends')
  assert.equal(await canEditSlate('owner', await slateNow('slate-drive')), false, 'they edit it no more')
  assert.equal(await plays('drive'), 'deck-drive')
})

// (1224) On Slatebox Cloud, an account this team's directory turned off, in no other team, is turned on again when an admin removes it:
// it is theirs again, as one that never had a team, and nothing of the team opens for it, whatever it signs in with.
test('Slatebox Cloud: turned off by the company directory, then removed by an admin, in no other team: on again, and nothing of the team opens', async (t) => {
  meteor.Meteor.settings.public.edition = 'cloud'
  t.after(() => { delete meteor.Meteor.settings.public.edition })
  // (there a company's directory comes with Slatebox Business)
  await db.organizations.updateOne({ _id: 'A' }, { $set: { business: { status: 'active' } } })
  await db.users.updateOne({ _id: 'person' }, { $set: { teams: [team('A')] } })
  // a drive of the team they were given, with a slate in it nobody named them on
  await db.projects.insertOne({ _id: 'drive', rootId: 'drive', parentId: null, ownerId: 'owner', orgId: 'A', name: 'Plans' })
  await db.projectAccess.insertOne({ _id: 'pa-person', projectId: 'drive', kind: 'user', userId: 'person', role: 'editor' })
  await db.slates.insertOne({ _id: 's2', shareId: 'share2', userId: 'owner', orgId: 'A', projectId: 'drive', nodes: [], options: { id: 'room2', name: 'Plans', isPrivate: true } })
  const { token } = await tokens.createApiToken({ userId: 'person', name: 'old', scopes: ['slates:read', 'slates:write'] })
  assert.equal((await meteor.call('slates.open', person, { shareId: 'share2' })).accessLevel, 'EDIT', 'before: the drive opens its slate')
  await scimOff('off')
  assert.equal((await account()).isDisabled, true, 'the directory turned the whole account off')
  await meteor.call('organizations.removeMember', { userId: 'owner' }, 'person', { teamId: 'A' })
  const left = await account()
  assert.deepEqual([left.isDisabled, left.disabledBy, left.orgId, (left.teams || []).some((m) => m.orgId === 'A')], [undefined, undefined, undefined, false], 'on again, in no team')
  // they sign in again, as they now may
  await db.users.updateOne({ _id: 'person' }, { $set: { services: { ...left.services, ...session } } })
  assert.deepEqual(await doors(token), NONE, 'the slate named to them: no door opens, the old token included')
  const drive = await attempt(() => meteor.call('slates.open', person, { shareId: 'share2' }))
  assert.ok(!drive || drive.error || !drive.accessLevel, `the drive's slate does not open: ${JSON.stringify(drive)}`)
  assert.equal(await canReadSlate('person', await db.slates.findOne({ _id: 's2' })), false)
  assert.deepEqual(await db.projectAccess.find({ userId: 'person' }).toArray(), [], 'their grant on the team\'s drive ended')
  assert.equal(await db.slateApiTokens.countDocuments({ userId: 'person', orgId: 'A', revokedAt: null }), 0, 'no token of theirs acts for the team')
  // the team's model keys are reached through the team someone is in now (their orgId): they are in none
  assert.equal(left.orgId, undefined)
})

const slateNow = (id = 's1') => db.slates.findOne({ _id: id })
const reads = async (id = 's1', userId = 'person') => canReadSlate(userId, await slateNow(id))
const name = (memberId, slateId = 's1', by = 'owner') => meteor.call('slateAccess.configureMember', { userId: by }, { slateId, memberId, permission: 'READ' })
const stands = async () => (await db.slateAccess.find({ userId: { $gt: '' }, endedAt: null }).toArray()).map((row) => `${row.userId} on ${row.slateId}`).sort()
const invited = () => db.teamInvitations.insertOne({ _id: 'inv', orgId: 'A', userId: 'person', email: 'person@a.example', status: 'pending', expiresAt: new Date(Date.now() + 1e6) })
/** As it was for someone who left before names ended with the membership: out of the team, the row untouched. */
const leftBefore = () => db.users.updateOne({ _id: 'person' }, { $set: { orgId: 'B', teams: [team('B')] } })

test('someone who left before this: closed at every door with their row untouched, and not sent to their browser', async () => {
  const { token } = await tokens.createApiToken({ userId: 'person', name: 'old', scopes: ['slates:read', 'slates:write'] })
  await leftBefore()
  assert.deepEqual(await stands(), ['person on s1'])
  assert.deepEqual(await doors(token), NONE)
  assert.deepEqual((await meteor.subscribe('slateAccess', person)).docs, [])
  assert.equal(await meteor.call('users.getSlateAccessUrl', person, { slateId: 's1' }), null)
})

for (const [how, before] of Object.entries({ 'after leaving': () => teamsCore.leave('person', 'A'), 'having left before this': leftBefore })) {
  test(`joining again ${how} brings nothing back; the owner names them again`, async () => {
    await before()
    await invited()
    await teamsCore.accept('person', 'inv')
    await db.users.updateOne({ _id: 'person' }, { $set: { orgId: 'A' } })
    assert.deepEqual(await doors(null), NONE)
    assert.deepEqual(await stands(), [])
    await name('person')
    assert.equal(await reads(), true)
    assert.equal(await canEditSlate('person', await slateNow()), false)
    const [row] = await db.slateAccess.find({ slateId: 's1', userId: 'person' }).toArray()
    assert.deepEqual([row.slateAccessPermissionId, row.endedAt, row.endedWhy, row.endedRole], ['READ', undefined, undefined, undefined])
  })
}

test('joining again by an approved request, or by the team\'s default sign-in, brings nothing back', async () => {
  const { joinRequests } = await import('../web/app/server/join-requests/meteor.js')
  await db.users.updateOne({ _id: 'person' }, { $set: { orgId: null, teams: [] } }) // left before this: the row stands
  await db.teamJoinRequests.insertOne({ _id: 'req', orgId: 'A', userId: 'person', status: 'pending', name: 'Pat' })
  assert.deepEqual(await joinRequests.decide('owner', 'req', 'approve'), { status: 'approved' })
  assert.equal((await account()).orgId, 'A')
  assert.equal(await reads(), false)
  assert.deepEqual(await stands(), [])
})

test('a join that stops after the old names ended: still out, and trying again brings nothing back', async () => {
  await leftBefore()
  await invited()
  const write = db.users.updateOne
  db.users.updateOne = async () => { throw new Error('the server stopped') }
  try { await assert.rejects(teamsCore.accept('person', 'inv'), /the server stopped/) } finally { db.users.updateOne = write }
  assert.deepEqual([await stands(), await reads()], [[], false])
  assert.equal((await db.teamInvitations.findOne({ _id: 'inv' })).status, 'pending')
  await teamsCore.accept('person', 'inv')
  assert.deepEqual([await stands(), await reads()], [[], false])
  await name('person')
  assert.equal(await reads(), true)
})

test('a join whose old names could not be ended does not happen', async () => {
  await leftBefore()
  await invited()
  const write = db.slateAccess.bulkWrite
  db.slateAccess.bulkWrite = async () => { throw new Error('no database') }
  try { await assert.rejects(teamsCore.accept('person', 'inv'), /no database/) } finally { db.slateAccess.bulkWrite = write }
  assert.equal((await account()).teams.some((one) => one.orgId === 'A'), false)
  assert.equal(await reads(), false)
})

test('two joins at once: in the team once, with nothing from before; a name given after stays', async () => {
  const { joinRequests } = await import('../web/app/server/join-requests/meteor.js')
  for (const second of [() => teamsCore.accept('person', 'inv'), () => joinRequests.decide('owner', 'req', 'approve')]) {
    await db.users.updateOne({ _id: 'person' }, { $set: { orgId: null, teams: [] } })
    await db.slateAccess.updateMany({ userId: 'person' }, { $set: { slateAccessPermissionId: 'EDIT' }, $unset: { endedAt: '', endedWhy: '', endedRole: '' } })
    await db.teamInvitations.deleteMany({})
    await invited()
    await db.teamJoinRequests.deleteMany({})
    await db.teamJoinRequests.insertOne({ _id: 'req', orgId: 'A', userId: 'person', status: 'pending', name: 'Pat' })
    const done = await Promise.allSettled([teamsCore.accept('person', 'inv'), second()])
    assert.ok(done.some((one) => one.status === 'fulfilled'))
    assert.equal(membershipsOf(await account()).filter((one) => one.orgId === 'A' && !one.disabled).length, 1)
    assert.deepEqual([await stands(), await reads()], [[], false])
    await name('person')
    assert.equal(await reads(), true)
  }
})

test('nobody is named before they join, so a first join ends nothing they were given', async () => {
  await db.users.insertOne({ _id: 'soon', orgId: 'B', teams: [team('B')], profile: {}, emails: [{ address: 's@a.example', verified: true }] })
  await db.teamInvitations.insertOne({ _id: 'inv2', orgId: 'A', userId: 'soon', email: 's@a.example', status: 'pending', expiresAt: new Date(Date.now() + 1e6) })
  await assert.rejects(name('soon'), { error: 'unavailable' })
  await teamsCore.accept('soon', 'inv2')
  await name('soon')
  assert.equal(await reads('s1', 'soon'), true)
})

test('added by this team\'s directory while a member, after another team\'s directory removed them: they keep their names', async () => {
  await db.users.updateOne({ _id: 'person' }, { $set: { scimRemovedAt: new Date() } })
  await db.ssoConnections.insertOne({ _id: 'sso-a', orgId: 'A', enabled: true, protocol: 'oidc', domains: [{ domain: 'a.example', verifiedAt: new Date() }] })
  await scimService.createUser('A', { schemas: ['urn:ietf:params:scim:schemas:core:2.0:User'], userName: 'person@a.example', emails: [{ value: 'person@a.example', primary: true }], active: true }, 'http://x')
  assert.ok((await account()).scim)
  assert.equal(await reads(), true)
})

test('turned off and on again by the company directory: what they had is theirs again, as the company decided', async () => {
  await scimOff('off')
  assert.equal(await reads(), false)
  await scimOff('on')
  assert.equal(await reads(), true)
})

test('their only team turned off by the company directory: the account is off, so nobody comes in as them, and on again it is as before', async () => {
  await db.users.updateOne({ _id: 'person' }, { $set: { teams: [team('A')] } })
  const { token } = await tokens.createApiToken({ userId: 'person', name: 'old', scopes: ['slates:read', 'slates:write'] })
  await scimOff('off')
  const off = await account()
  assert.deepEqual([off.isDisabled, off.services.resume.loginTokens], [true, []])
  const now = await doors(token)
  assert.deepEqual([now.page, now.room, now.comments, now.oldToken, now.newToken], [false, false, false, false, false])
  await scimOff('on')
  assert.notEqual((await account()).isDisabled, true)
  assert.equal(await reads(), true)
})

test('taken out by the directory and provisioned again: nothing comes back, before this change included', async () => {
  await db.users.updateOne({ _id: 'person' }, { $set: { teams: [team('A')], scimRemovedAt: new Date(), isDisabled: true, disabledBy: 'scim' } })
  await db.ssoConnections.insertOne({ _id: 'sso-a', orgId: 'A', enabled: true, protocol: 'oidc', domains: [{ domain: 'a.example', verifiedAt: new Date() }] })
  await scimService.createUser('A', { schemas: ['urn:ietf:params:scim:schemas:core:2.0:User'], userName: 'person@a.example', emails: [{ value: 'person@a.example', primary: true }], active: true }, 'http://x')
  assert.notEqual((await account()).isDisabled, true)
  assert.equal(await reads(), false)
})

test('a member switched to another of their teams keeps every door that asks the slate, and an account with no list of teams works', async () => {
  const { token } = await tokens.createApiToken({ userId: 'person', name: 'old', scopes: ['slates:read', 'slates:write'] })
  const before = await tokens.authenticateApiRequest({ headers: { authorization: `Bearer ${token}` } })
  await db.users.updateOne({ _id: 'person' }, { $set: { orgId: 'B' } })
  const now = await doors(null)
  // lists are of the team they are switched to, and a token made there works there; one made in the slate's team still opens it
  assert.deepEqual(now, { ...ALL, oldToken: false, newToken: false, listed: false, searched: false })
  assert.equal((await tokens.authorizeTokenForSlate(before.token, 'share1', true)).authorized, true)
  await db.users.updateOne({ _id: 'person' }, { $set: { orgId: 'A' }, $unset: { teams: '' } })
  assert.equal(await reads(), true)
  await db.users.updateOne({ _id: 'person' }, { $set: { orgId: 'B' }, $unset: { teams: '' } })
  assert.equal(await reads(), false)
})

test('only their own name ends: other people, their other team and links stay', async () => {
  await db.users.insertMany([{ _id: 'mate', orgId: 'A', teams: [team('A')], profile: {} }, { _id: 'bee', orgId: 'B', isOrgOwner: true, teams: [team('B', { owner: true })], profile: {} }])
  await db.slates.insertMany([
    { _id: 'b1', shareId: 'share-b1', userId: 'bee', orgId: 'B', options: { isPrivate: true } },
    { _id: 'l1', shareId: 'share-l1', userId: 'owner', orgId: 'A', options: { isPrivate: true } },
  ])
  await name('mate'); await name('person', 'b1', 'bee')
  await meteor.call('slateAccess.configureLink', { userId: 'owner' }, { slateId: 'l1', type: 'unlisted', permission: 'READ' })
  await teamsCore.leave('person', 'A')
  assert.deepEqual(await stands(), ['mate on s1', 'person on b1'])
  assert.deepEqual([await reads('s1', 'mate'), await reads('b1'), await reads('l1')], [true, true, true], 'a link still opens for anyone who has it')
})

test('older rows kept with the link\'s kind: once ended, the person is anyone with the link, not shut out', async () => {
  await db.slates.updateOne({ _id: 's1' }, { $set: { 'options.isPrivate': false, 'options.isUnlisted': true } })
  await db.slateAccess.deleteMany({})
  await db.slateAccess.insertMany([{ _id: 'g', slateId: 's1', type: 'unlisted', userId: null, slateAccessPermissionId: 'READ', accessKey: 'k-link' },
    { _id: 'n', slateId: 's1', type: 'unlisted', userId: 'person', orgId: 'A', slateAccessPermissionId: 'EDIT', accessKey: 'k-name' }])
  await teamsCore.leave('person', 'A')
  assert.equal(await canEditSlate('person', await slateNow()), false)
  assert.ok((await meteor.call('slates.open', person, { shareId: 'k-link' }))?.slateBase)
  assert.equal((await meteor.call('slates.open', person, { shareId: 'k-name' }))?.slateBase, undefined)
  // the address of a slate they hold no link to is not handed out for the old name
  assert.equal(await meteor.call('users.getSlateAccessUrl', person, { slateId: 's1' }), null)
  // back in the team: the ended name does not hold them below what the link gives everyone
  await invited(); await teamsCore.accept('person', 'inv')
  assert.equal((await meteor.call('slates.open', person, { shareId: 'k-link' }))?.accessLevel, 'READ')
})

test('a slate deleted while they were named does not come back with their name, even if they join again', async () => {
  const { trash } = await import('../web/app/server/trash/meteor.js')
  await trash.put(await slateNow(), { by: 'owner' })
  await db.slateAccess.updateOne({ slateId: 's1', userId: 'person' }, { $unset: { orgId: '' } }) // the slate in the trash says the team
  await teamsCore.leave('person', 'A')
  await invited(); await teamsCore.accept('person', 'inv')
  await trash.restore({ kind: 'person', userId: 'owner' }, 'share1')
  assert.equal(await reads(), false)
})

test('a slate in no team: the name lasts with the team it was made through, and an unknown one stays as it was', async () => {
  await db.slates.insertMany([{ _id: 'own', shareId: 'share-own', userId: 'owner', options: { isPrivate: true } }, { _id: 'old', shareId: 'share-old', userId: 'owner', options: { isPrivate: true } }])
  await name('person', 'own')
  await db.slateAccess.insertOne({ _id: 'o', type: 'private', slateId: 'old', userId: 'person', slateAccessPermissionId: 'READ', accessKey: 'k-old' })
  assert.deepEqual([await reads('own'), await reads('old')], [true, true])
  await teamsCore.leave('person', 'A')
  assert.deepEqual([await reads('own'), await reads('old')], [false, true])
})

test('the Share dialog and the team export do not list an ended name', async () => {
  await teamsCore.leave('person', 'A')
  assert.deepEqual((await meteor.call('slateAccess.get', { userId: 'owner' }, { id: 's1' })).filter((row) => row.userId), [])
  assert.deepEqual((await meteor.subscribe('slateAccess', { userId: 'owner' })).docs.filter((row) => row.userId), [])
})

test('a deck its author published may stay: named to edit now or until they left the team, whichever way, and never a name taken away or one below', async () => {
  const asked = async (userId = 'person') => deckAuthorMayKeep(userId, await slateNow())
  assert.equal(await asked(), true)
  await leftBefore() // left before names ended: the row untouched
  assert.deepEqual([await asked(), await canEditSlate('person', await slateNow())], [true, false])
  await namedAccess.membershipEnded('person', 'A', 'left the team')
  assert.deepEqual([await asked(), await canEditSlate('person', await slateNow())], [true, false])
  for (const who of ['nobody', '', null]) assert.equal(await asked(who), false)
  await db.slateAccess.updateOne({ userId: 'person' }, { $set: { endedRole: 'COMMENT' } })
  assert.equal(await asked(), false)
  // the owner took the name away, then they left
  await db.users.updateOne({ _id: 'person' }, { $set: { orgId: 'A', teams: [team('A')] } })
  await meteor.call('slateAccess.configureMember', { userId: 'owner' }, { slateId: 's1', memberId: 'person', permission: 'EDIT' })
  await meteor.call('slateAccess.configureMember', { userId: 'owner' }, { slateId: 's1', memberId: 'person', permission: 'NONE' })
  assert.equal(await asked(), false)
  await teamsCore.leave('person', 'A')
  assert.equal(await asked(), false)
})

test('who they are cannot be read: no', async () => {
  const row = { slateId: 's1', type: 'private', userId: 'person', orgId: 'A', slateAccessPermissionId: 'EDIT' }
  for (const user of [null, {}, { _id: 'person' }]) assert.equal(resolveSlateRole(await slateNow(), user, false, [row], undefined), null)
  await db.users.deleteOne({ _id: 'person' })
  assert.equal((await tokens.authorizeTokenForSlate({ userId: 'person' }, 'share1', true)).authorized, false)
})

test('no person, or no team, ends nothing', async () => {
  for (const [userId, orgId] of [[undefined, 'A'], [null, 'A'], ['', 'A'], ['person', undefined], ['person', '']]) {
    assert.equal(await namedAccess.membershipEnded(userId, orgId, 'x'), 0)
    assert.equal(await namedAccess.membershipStarting(userId, orgId), 0)
  }
  for (const userId of [undefined, null, '', {}]) assert.equal(await namedAccess.accountGone(userId), 0)
  assert.deepEqual(await stands(), ['person on s1'])
})

test('every other way of joining a team ends the old names first, and the Leave dialog says what they lose', () => {
  const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
  const sso = read('server/sso/index.js')
  assert.equal(sso.split('} = joinTeamUpdate(').length, sso.split('await namedAccess.membershipStarting(').length)
  assert.match(read('server/roster/service.mjs'), /await io\.membershipStarting\(userId, orgId\)/)
  assert.match(read('imports/ui/components/teams/ManageOrganization.jsx'), /You lose access to the slates people in \{org\?\.name\} shared with you\./)
})

test('a removal by an admin that stops part way: nothing a school\'s roster ended comes back', async () => {
  const until = new Date(Date.now() + 30 * 86400000)
  await db.projects.insertOne({ _id: 'plan', rootId: 'plan', parentId: null, ownerId: 'owner', orgId: 'A', name: 'Plan', leftShares: [{ userId: 'person', orgId: 'A', until, grant: { role: 'editor' } }] })
  await namedAccess.membershipEnded('person', 'A', 'the roster', { until })
  const kept = async () => [(await db.projects.findOne({ _id: 'plan' })).leftShares?.length || 0, await db.slateAccess.countDocuments({ endedUntil: { $exists: true } })]
  assert.deepEqual(await kept(), [1, 1])
  // a step after the names end, before anything moves (the removal's record)
  const real = db.teamRemovals.insertOne
  db.teamRemovals.insertOne = async () => { throw new Error('server stopped') }
  try {
    await assert.rejects(meteor.call('organizations.removeMember', { userId: 'owner' }, 'person', { teamId: 'A' }), /server stopped/)
  } finally { db.teamRemovals.insertOne = real }
  assert.deepEqual(await kept(), [0, 0])
})

test('a classmate kept on a student\'s slate through a class move: when the slate\'s owner leaves the roster, that name ends and open pages ask again', async () => {
  const until = new Date(Date.now() + 30 * 86400000)
  // moved out of team A by a class, still on the roster: their name on the owner's slate stays theirs (keptNames)
  await db.users.updateOne({ _id: 'person' }, { $set: { teams: [team('A', { via: 'roster', disabled: true, keptNames: true }), team('B')], orgId: 'B' } })
  // a present member of team A, named too: theirs is no business of this
  await db.users.insertOne({ _id: 'mate', orgId: 'A', isOrgOwner: false, teams: [team('A')], emails: [{ address: 'mate@a.example', verified: true }], profile: {} })
  await meteor.call('slateAccess.configureMember', { userId: 'owner' }, { slateId: 's1', memberId: 'mate', permission: 'READ' })
  assert.equal(await canEditSlate('person', await db.slates.findOne({ _id: 's1' })), true, 'the kept name opens it')
  const revision = (await db.slates.findOne({ _id: 's1' })).sharingRevision ?? 0
  assert.equal(await namedAccess.ownerLeft('owner', 'A', 'the roster', { until }), 1)
  const slate = await db.slates.findOne({ _id: 's1' })
  assert.ok((slate.sharingRevision ?? 0) > revision, 'comments, chat and agent runs on an open page ask again')
  const [theirs] = await db.slateAccess.find({ slateId: 's1', userId: 'person' }).toArray()
  assert.equal(theirs.slateAccessPermissionId, 'NONE')
  assert.ok(theirs.endedAt)
  assert.equal(await canEditSlate('person', slate), false)
  assert.equal(await canReadSlate('person', slate), false)
  const [mates] = await db.slateAccess.find({ slateId: 's1', userId: 'mate' }).toArray()
  assert.deepEqual([mates.slateAccessPermissionId, mates.endedAt ?? null], ['READ', null])
  // nothing more to end: no second recheck
  assert.equal(await namedAccess.ownerLeft('owner', 'A', 'the roster', { until }), 0)
  assert.equal((await db.slates.findOne({ _id: 's1' })).sharingRevision, slate.sharingRevision)
})

test('a classmate\'s kept name survives their next class move, and goes once the membership is on again', async () => {
  const { membershipDisabledUpdate } = await import('../web/app/server/teams/memberships.mjs')
  // moved out of A by a class (their name on the owner's slate kept), and a member of B and C
  await db.users.updateOne({ _id: 'person' }, { $set: { teams: [team('A', { via: 'roster', disabled: true, keptNames: true }), team('B', { via: 'roster' }), team('C', { via: 'roster' })], orgId: 'B' } })
  assert.equal(await canEditSlate('person', await db.slates.findOne({ _id: 's1' })), true)
  // the next class move: out of B, the whole list written again
  const write = async (orgId, disabled) => {
    const update = membershipDisabledUpdate(await account(), orgId, disabled)
    assert.ok(update)
    assert.equal((await db.users.updateOne(update.selector, update.modifier)).matchedCount, 1)
  }
  await write('B', true)
  assert.equal((await account()).teams.find((m) => m.orgId === 'A').keptNames, true)
  assert.equal(await canEditSlate('person', await db.slates.findOne({ _id: 's1' })), true, 'the kept name still opens it')
  // in A again: a member, so the mark is gone (and their name counts as any member's)
  await write('A', false)
  assert.equal('keptNames' in (await account()).teams.find((m) => m.orgId === 'A'), false)
  // out of A again, by any other way: the name ends as any leave's would, no mark left over to keep it
  await write('A', true)
  assert.equal('keptNames' in (await account()).teams.find((m) => m.orgId === 'A'), false)
})

// A public slate with no general link row is read by everyone but its owner (methods/slate-role.mjs). Whom the owner named
// on it keeps the name's role, at every door: each loads the person's own name (a 'private' row) as well as the slate's
// public rows (ownNameQuery). An ended or removed name, or NONE, gives what everyone gets. With a general row, as before.
async function rolesOnPublic() {
  const opened = await attempt(() => meteor.call('slates.open', person, { shareId: 'share1' }))
  const room = await attempt(() => meteor.call('collaborators.init', person, { id: 'visitor-1', shareId: 'share1' }))
  const minted = (await tokens.createApiToken({ userId: 'person', name: 'now', scopes: ['slates:read', 'slates:write'] })).token
  const found = await tokens.authenticateApiRequest({ headers: { authorization: `Bearer ${minted}` } })
  const api = await tokens.authorizeTokenForSlate(found.token, 'share1', true)
  const slate = await db.slates.findOne({ _id: 's1' })
  return {
    page: opened?.accessLevel ?? null,
    room: room?.wsParams?.token ? JSON.parse(Buffer.from(room.wsParams.token.split('.')[0], 'base64url').toString('utf8')).role : null,
    save: await canEditSlate('person', slate), comment: await canCommentSlate('person', slate),
    api: api.access?.role ?? null, apiWrite: api.authorized,
  }
}
const makePublic = () => db.slates.updateOne({ _id: 's1' }, { $set: { 'options.isPrivate': false, 'options.isPublic': true } })
const nameAs = (role) => db.slateAccess.updateOne({ slateId: 's1', userId: 'person' }, { $set: { slateAccessPermissionId: role } })
const READS = { page: 'READ', room: 'read', save: false, comment: false, api: 'READ', apiWrite: false }

test('a public slate with no link row: a named editor, commenter and viewer keep their role at every door, the relay included', async () => {
  await makePublic()
  assert.equal(await db.slateAccess.countDocuments({ slateId: 's1', userId: null }), 0, 'no general row')
  assert.deepEqual(await rolesOnPublic(), { page: 'EDIT', room: 'write', save: true, comment: true, api: 'EDIT', apiWrite: true })
  await nameAs('COMMENT')
  assert.deepEqual(await rolesOnPublic(), { page: 'COMMENT', room: 'read', save: false, comment: true, api: 'COMMENT', apiWrite: false })
  await nameAs('READ')
  assert.deepEqual(await rolesOnPublic(), READS)
  await nameAs('NONE')
  assert.deepEqual(await rolesOnPublic(), READS, 'NONE: what everyone gets')
})

test('a public slate with no link row: an ended or removed name gives what everyone gets', async () => {
  await makePublic()
  await teamsCore.leave('person', 'A')
  assert.ok(await db.slateAccess.findOne({ slateId: 's1', userId: 'person', endedAt: { $ne: null } }), 'the name ended')
  assert.deepEqual(await rolesOnPublic(), READS)
  // removed from the team with the row left standing (a name only a membership check stops)
  await db.slateAccess.updateOne({ slateId: 's1', userId: 'person' }, { $set: { endedAt: null } })
  await db.users.updateOne({ _id: 'person' }, { $set: { orgId: 'B', teams: [team('B')] } })
  assert.deepEqual(await rolesOnPublic(), READS)
})

test('a public slate with a general link row stays as it was: a named editor on a view link reads', async () => {
  await makePublic()
  await db.slateAccess.insertOne({ _id: 's1', slateId: 's1', type: 'public', userId: null, owningUserId: 'owner', accessKey: 'view-link', slateAccessPermissionId: 'READ', endedAt: null })
  assert.deepEqual(await rolesOnPublic(), READS)
})

test('a public slate with no link row: another person\'s name never works as a link, and is never theirs', async () => {
  await makePublic()
  const key = (await db.slateAccess.findOne({ slateId: 's1', userId: 'person' })).accessKey
  assert.ok(key)
  await db.users.insertOne({ _id: 'third', orgId: 'A', teams: [team('A')], profile: {} })
  assert.equal(await meteor.call('slates.open', { userId: 'third' }, { shareId: key }), null, 'the named key opens nothing on a public slate')
  const slate = await db.slates.findOne({ _id: 's1' })
  assert.equal(await canEditSlate('third', slate), false)
  assert.equal(await canCommentSlate('third', slate), false)
  assert.equal((await meteor.call('slates.open', { userId: 'third' }, { shareId: 'share1' })).accessLevel, 'READ')
})

test('the Share window after a handover: the new owner is sent the slate\'s rows, and sees the named editor as an editor', async () => {
  await makePublic()
  await db.slateAccess.insertOne({ _id: 's1', slateId: 's1', type: 'public', userId: null, owningUserId: 'owner', accessKey: 'edit-link', slateAccessPermissionId: 'EDIT', endedAt: null })
  // a slate handed over before handovers moved its rows: they still carry the former owner's id, or none
  await db.users.insertOne({ _id: 'boss', orgId: 'A', teams: [team('A')], profile: {} })
  await db.slates.updateOne({ _id: 's1' }, { $set: { userId: 'boss', formerOwnerId: 'owner' } })
  await db.slateAccess.updateOne({ slateId: 's1', userId: 'person' }, { $unset: { owningUserId: '' } })
  const sent = (await meteor.subscribe('slateAccess', { userId: 'boss' }, { slateId: 's1' })).docs
  assert.deepEqual(sent.map((row) => [row.userId ?? null, row.slateAccessPermissionId]).sort(), [[null, 'EDIT'], ['person', 'EDIT']])
  assert.deepEqual((await meteor.subscribe('slateAccess', { userId: 'boss' }, {})).docs, [], 'without the slate, only its own rows')
})

test('the Share window for a project\'s manager, and right after a change made in it: the slate\'s true rows', async () => {
  await makePublic()
  await db.users.insertMany([{ _id: 'lead', orgId: 'A', teams: [team('A')], profile: {} }, { _id: 'helper', orgId: 'A', teams: [team('A')], profile: {} }])
  await db.projects.insertOne({ _id: 'drive', rootId: 'drive', parentId: null, ownerId: 'owner', orgId: 'A', name: 'Plans' })
  await db.projectAccess.insertMany([
    { _id: 'pa1', projectId: 'drive', kind: 'user', userId: 'lead', role: 'manager' },
    { _id: 'pa2', projectId: 'drive', kind: 'user', userId: 'helper', role: 'editor' },
  ])
  await db.slates.updateOne({ _id: 's1' }, { $set: { projectId: 'drive' } })
  const rows = async (userId) => (await meteor.subscribe('slateAccess', { userId }, { slateId: 's1' })).docs.map((row) => [row.userId ?? null, row.slateAccessPermissionId]).sort()
  assert.deepEqual(await rows('lead'), [['person', 'EDIT']], 'a manager may change its sharing, and is sent its rows')
  assert.deepEqual(await rows('helper'), [], 'an editor of the project may not, and is sent nothing of it')
  // the manager makes a view link in the window: what it is sent next is that link, and what a visitor gets
  await meteor.call('slateAccess.configureLink', { userId: 'lead' }, { slateId: 's1', type: 'public', permission: 'READ' })
  assert.deepEqual(await rows('lead'), [[null, 'READ'], ['person', 'EDIT']])
  assert.equal((await meteor.call('slates.open', { userId: 'helper' }, { shareId: 'share1' })).accessLevel, 'EDIT', 'the project editor edits through the project')
  await db.users.insertOne({ _id: 'third', orgId: 'B', teams: [team('B')], profile: {} })
  assert.equal((await meteor.call('slates.open', { userId: 'third' }, { shareId: 'share1' })).accessLevel, 'READ')
})

test('a public workshop slate through the API: a name counts only where there is no general link row', async () => {
  await makePublic()
  await db.slates.updateOne({ _id: 's1' }, { $set: { creative: { model: { kind: 'workshop' } } } })
  const write = async () => {
    const minted = (await tokens.createApiToken({ userId: 'person', name: 'now', scopes: ['slates:read', 'slates:write'] })).token
    const found = await tokens.authenticateApiRequest({ headers: { authorization: `Bearer ${minted}` } })
    return (await tokens.authorizeTokenForSlate(found.token, 'share1', true)).authorized
  }
  assert.equal(await write(), true, 'named EDIT, no general row: writes')
  await db.slateAccess.insertOne({ _id: 's1', slateId: 's1', type: 'public', userId: null, owningUserId: 'owner', accessKey: 'edit-link', slateAccessPermissionId: 'EDIT', endedAt: null })
  for (const role of ['NONE', 'READ']) {
    await nameAs(role)
    assert.equal(await write(), false, `named ${role}, general EDIT link: a workshop is written by its collaborators only`)
  }
})

test('comments read through the API and by an agent name people as the reader may see them', async () => {
  await db.users.insertMany([{ _id: 'hush', orgId: 'A', emails: [{ address: 'hush.hush@a.example' }], profile: {} }, { _id: 'far', orgId: 'B', emails: [{ address: 'far@b.example' }], profile: {} }])
  await db.comments.insertOne({ _id: 'c2', slateId: 's1', nodeId: 'n1', createdByUserId: 'hush', createdByUserName: 'hush.hush', text: 'Hi', timestamp: 2 })
  const slate = await db.slates.findOne({ _id: 's1' })
  const read = async (readerId) => (await deps.comments.list({ slateId: 's1', slate, readerId })).map((row) => row.createdByUserName).at(-1)
  assert.deepEqual([await read('owner'), await read('far'), await read(null)], ['hush.hush', 'Teammate', 'Teammate'])
})
