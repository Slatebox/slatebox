// Every way a connected app's connection ends, through the server's own code over the in-memory database: what that app
// left goes, and what the same person's other app, the other person's apps and everybody's work left does not
// (web/app/server/connections). Two people in one team, two apps each. The switch settings.connections.forgetOnEnd is on
// here, except where a test turns it off; what nobody meant to end waits 7 days first.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/forget-app-doors.test.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'
import { agentIdOf, leave, naming, ownWork, SECRET } from './fakes/connected-app.mjs'

process.env.SLATEBOX_MULTI_TEAM = '1'
process.env.SLATEBOX_PRESENCE_SECRET = SECRET
const root = fileURLToPath(new URL('..', import.meta.url))
process.chdir(`${root}web/app`)
globalThis.Meteor = meteor.Meteor // (the server's code reads the switch from here, as in the app)
meteor.Meteor.settings.connections = { forgetOnEnd: true }

const wallet = await import('../web/app/server/methods/wallet.js')
meteor.mock('server/methods/wallet', { ...wallet, refundBalance: async () => {} })
const app = '../web/app/server'
const { connections } = await import(`${app}/connections/meteor.js`)
const { addForgetStep } = await import(`${app}/connections/steps.mjs`)
const { forgetAppInEnterprise } = await import('../enterprise/server/forget-app.mjs')
const { ENDED_COLLECTION, SETTLE_MS, WAIT_MS } = await import(`${app}/connections/ended.mjs`)
const { default: tokens } = await import(`${app}/api-token-auth.mjs`)
const { oauth, OAuthClients } = await import(`${app}/oauth/meteor.js`)
const { teamsCore } = await import(`${app}/teams/store.js`)
const { revokeCredentials, settleSession } = await import(`${app}/sso/accounts.mjs`)
const { removeAccountRows } = await import(`${app}/methods/account-rows.js`)
const { APILinks, LoginLinks, Passkeys, SlateApiTokens } = await import('../web/app/imports/api/common/models.js')
await import(`${app}/methods/team-member-slates.js`)
await import(`${app}/methods/users.js`)
await import(`${app}/methods/organizations.js`)
// learn/meteor.js says how in the app (learn-certificate-erase.test.mjs); nobody here has a certificate
;(await import(`${app}/learn/student-certificates.mjs`)).setCertificateEraser(async () => {})
addForgetStep(forgetAppInEnterprise)

const { db } = meteor
const named = { collection: (name) => db[name] }
const COLLECTIONS = ['slateOperationRuns', 'apiIdempotencyRecords', 'execRuns', 'execConfirmations', 'mcpSlateViews', 'exportFiles', 'oauthRefreshFamily', 'oauthRequests', 'pendingChatCards', 'agentPresence', 'agentSuggestions', 'agentTasks', 'slateEmailInvites', 'projectReorgs', 'courseDrafts', 'courseResources', 'placeHandoffs', 'slateEvents', 'recipeInstances']
const team = (orgId, more = {}) => ({ orgId, owner: false, via: 'invite', ...more })
const person = (_id, teams, more = {}) => ({ _id, orgId: teams[0]?.orgId, isOrgOwner: false, teams, profile: { firstName: _id }, emails: [{ address: `${_id}@example.com`, verified: true }], services: {}, ...more })
const connection = (_id, userId, more = {}) => ({ _id, userId, orgId: 'A', kind: 'oauth', clientId: `client-${_id}`, name: `App ${_id}`, scopes: ['slates:read'], tokenHash: `hash-${_id}`, refreshExpiresAt: Date.now() + 86400000, revokedAt: null, createdAt: Date.now(), ...more })
const APPS = { anaOne: 'ana', anaTwo: 'ana', benOne: 'ben', benTwo: 'ben' }

let left
beforeEach(async () => {
  meteor.Meteor.settings.connections = { forgetOnEnd: true }
  meteor.resetDb()
  await connections.run()
  await db.organizations.insertMany([{ _id: 'A', name: 'A' }, { _id: 'B', name: 'B' }])
  await db.users.insertMany([
    person('boss', [team('A', { owner: true })], { isOrgOwner: true }),
    person('ana', [team('A'), team('B')]),
    person('ben', [team('A')]),
  ])
  await db.permissions.insertOne({ _id: 'p1', userId: 'boss', orgId: 'A', claimId: 'admin' })
  assert.equal((await db[ENDED_COLLECTION].find({}).toArray()).length, 0)
  await ownWork(named, { userId: 'boss', slateId: 'slate1' })
  left = {}
  for (const [tokenId, userId] of Object.entries(APPS)) {
    await db.slateApiTokens.insertOne(connection(tokenId, userId))
    left[tokenId] = await leave(named, { tokenId, userId, slateId: 'slate1' })
  }
})

const present = async (rows) => { let n = 0; for (const [name, _id] of rows) if (await db[name].findOne({ _id })) n += 1; return n }
// The 7 days of what waits have passed.
async function daysLater() {
  for (const row of await db[ENDED_COLLECTION].find({ pass: 0 }).toArray()) await db[ENDED_COLLECTION].updateOne({ _id: row._id }, { $set: { dueAt: row.dueAt - WAIT_MS, goesAt: row.goesAt - WAIT_MS } })
}
// waits: those of them nobody meant to go: everything is there still, until the 7 days are over.
async function onlyTheseWent(gone, door, { waits = [] } = {}) {
  await connections.run()
  for (const tokenId of waits) {
    assert.ok((await db.slateApiTokens.findOne({ _id: tokenId })).revokedAt, `${door}: ${tokenId} has no access any more`)
    assert.equal(await present(left[tokenId].gone), left[tokenId].gone.length, `${door}: ${tokenId} waits`)
  }
  assert.deepEqual((await db[ENDED_COLLECTION].find({ pass: 0 }).toArray()).map((row) => row._id).sort(), [...waits].sort(), `${door}: what waits`)
  if (waits.length) {
    await daysLater()
    await connections.run()
  }
  for (const tokenId of Object.keys(APPS)) {
    const still = await naming(named, COLLECTIONS, tokenId)
    if (gone.includes(tokenId)) {
      assert.deepEqual(still, [], `${door}: nothing names ${tokenId}`)
      assert.equal(await present(left[tokenId].gone), 0, `${door}: what ${tokenId} left is gone`)
    } else {
      assert.equal(await present(left[tokenId].gone), left[tokenId].gone.length, `${door}: ${tokenId} keeps everything`)
      assert.equal(await present(left[tokenId].kept), left[tokenId].kept.length, door)
    }
  }
  assert.deepEqual((await db[ENDED_COLLECTION].find({}).toArray()).map((row) => row._id).sort(), [...gone].sort(), door)
  // the slate, its share link, the comment, the presentation, the published course, the team's activity log
  assert.equal(Boolean(await db.slates.findOne({ _id: 'slate1', 'options.isUnlisted': true })), true, door)
  for (const [name, _id] of [['comments', 'comment-boss'], ['slateAccess', 'share-boss'], ['slatePresentations', 'deck-boss'], ['libraryItems', 'course-boss'], ['auditEvents', 'audit-boss']]) assert.equal(Boolean(await db[name].findOne({ _id })), true, `${door}: ${name}`)
}

test('the ids of the app\'s agent are the ones the live presence store gives it', async () => {
  const { presence } = await import(`${app}/presence/meteor.js`)
  assert.equal(await presence.agentIdOf('anaOne', 'slate1'), await agentIdOf('anaOne', 'slate1'))
  assert.equal((await presence.identify({ kind: 'agent', tokenId: 'anaOne', userId: 'ana' }, { _id: 'slate1' })).agentId, await agentIdOf('anaOne', 'slate1'))
})

test('the person\'s Disconnect: that app only', async () => {
  assert.equal(await tokens.revokeApiToken('ana', 'anaOne'), true)
  await onlyTheseWent(['anaOne'], 'Disconnect')
})

test('the list of tokens never shows the cleanup\'s own times', async () => {
  await tokens.revokeApiToken('ana', 'anaOne')
  await connections.run()
  await db.slateApiTokens.updateOne({ _id: 'anaOne' }, { $set: { forgetQueuedAt: 1, forgottenAt: 2 } })
  const row = (await tokens.listApiTokens('ana')).find((one) => one._id === 'anaOne')
  assert.ok(row.revokedAt)
  assert.deepEqual(Object.keys(row).filter((key) => key.startsWith('forg')), [])
})

test('somebody else\'s app cannot be disconnected, and nothing of it goes', async () => {
  assert.equal(await tokens.revokeApiToken('ben', 'anaOne'), false)
  await onlyTheseWent([], 'refused')
})

test('the app ends its own access at the address it was given for it (/oauth/revoke)', async () => {
  const { createHash } = await import('node:crypto')
  const secret = 'sbo_a-token-of-the-app'
  await OAuthClients.rawCollection().insertOne({ _id: 'client1', clientId: 'client1', name: 'Some App', redirectUris: ['https://app.example.com/cb'], tokenEndpointAuthMethod: 'none' })
  const hashes = [createHash('sha256').update(secret).digest('hex'), createHash('sha256').update(secret).digest('base64url')]
  let ended = 0
  for (const hash of hashes) {
    await db.slateApiTokens.updateOne({ _id: 'anaOne' }, { $set: { tokenHash: hash, clientId: 'client1' } })
    await oauth.provider.revokeToken({ client_id: 'client1' }, { token: secret }).catch(() => null)
    ended = (await db.slateApiTokens.findOne({ _id: 'anaOne' })).revokedAt
    if (ended) break
  }
  assert.ok(ended, 'the app\'s own call ended it')
  await onlyTheseWent(['anaOne'], '/oauth/revoke', { waits: ['anaOne'] })
})

test('the app signs itself out with its own token (apiTokens.revoke, current): only the deletion waits', async () => {
  const { default: revoke } = await import(`${app}/actions/api-tokens-revoke.mjs`)
  await revoke.handler({ kind: 'agent', userId: 'ana', tokenId: 'anaOne' }, { tokenId: 'current' }, { deps: { apiTokens: tokens } })
  assert.equal('forgetWhy' in await db.slateApiTokens.findOne({ _id: 'anaOne' }), false)
  await onlyTheseWent(['anaOne'], 'signed itself out', { waits: ['anaOne'] })
})

test('the same app is connected twice and one of them ends without a Disconnect: nothing goes while the other stands', async () => {
  await db.slateApiTokens.updateOne({ _id: 'anaTwo' }, { $set: { orgId: 'B', name: 'App anaOne', createdAt: Date.now() - 86400000 } })
  await teamsCore.leave('ana', 'A')
  await connections.run()
  await daysLater()
  await connections.run()
  assert.ok((await db.slateApiTokens.findOne({ _id: 'anaOne' })).revokedAt)
  assert.equal(await present(left.anaOne.gone), left.anaOne.gone.length, 'kept, with the other connection')
  assert.equal(await tokens.revokeApiToken('ana', 'anaTwo'), true)
  await onlyTheseWent(['anaOne', 'anaTwo'], 'Disconnect of the last one')
})

test('leaving a team, being removed from one with an account that stays: the apps connected in it', async () => {
  await db.slateApiTokens.updateOne({ _id: 'anaTwo' }, { $set: { orgId: 'B' } })
  await teamsCore.leave('ana', 'A')
  await onlyTheseWent(['anaOne'], 'leaving a team', { waits: ['anaOne'] })
})

test('an admin removes a member whose account stays: the apps connected in that team', async () => {
  await db.slateApiTokens.updateOne({ _id: 'anaTwo' }, { $set: { orgId: 'B' } })
  await meteor.call('organizations.removeMember', { userId: 'boss' }, 'ana', { teamId: 'A' })
  assert.ok(await db.users.findOne({ _id: 'ana' }), 'the account stays: another team has it')
  await onlyTheseWent(['anaOne'], 'removed from a team', { waits: ['anaOne'] })
})

test('an admin removes a member whose account goes with it (a school-made one): every app', async () => {
  await db.users.updateOne({ _id: 'ben' }, { $set: { classroom: { student: true } } })
  // the one who removes a student is staff on the same roster (roster/staff-reach.mjs)
  await db.rosterIdentities.insertMany([{ _id: 'r-ben', userId: 'ben', connectionId: 'school', role: 'student' }, { _id: 'r-boss', userId: 'boss', connectionId: 'school', role: 'teacher' }])
  await meteor.call('organizations.removeMember', { userId: 'boss' }, 'ben', { teamId: 'A' })
  assert.equal(Boolean(await db.users.findOne({ _id: 'ben' })), false)
  assert.equal(await db.slateApiTokens.countDocuments({ userId: 'ben' }), 0)
  await onlyTheseWent(['benOne', 'benTwo'], 'account removed by an admin')
})

test('single sign-on or directory sync ends an account\'s access: every app of that person', async () => {
  await revokeCredentials({ apiTokens: SlateApiTokens, loginLinks: LoginLinks, apiLinks: APILinks, passkeys: Passkeys }, 'ben')
  await onlyTheseWent(['benOne', 'benTwo'], 'revokeCredentials', { waits: ['benOne', 'benTwo'] })
})

test('the person deletes their account: every app of theirs', async () => {
  await db.users.updateOne({ _id: 'ben' }, { $set: { teams: [] }, $unset: { orgId: '' } })
  assert.equal(await meteor.call('users.delete', { userId: 'ben', connection: { id: 'c', clientAddress: '127.0.0.1', httpHeaders: {} } }), true)
  assert.equal(await db.slateApiTokens.countDocuments({ userId: 'ben' }), 0)
  await onlyTheseWent(['benOne', 'benTwo'], 'users.delete')
})

test('any other removal of an account (a school roster, a merged sign-in) goes through removeAccountRows', async () => {
  await removeAccountRows('ben')
  await onlyTheseWent(['benOne', 'benTwo'], 'removeAccountRows')
})

test('a phone signed out, by its person or by the server\'s admin: that phone\'s connection', async () => {
  const { VIEWER_CLIENT_ID } = await import(`${app}/oauth/viewer.mjs`)
  const phone = (tokenId) => db.slateApiTokens.updateOne({ _id: tokenId }, { $set: { clientId: VIEWER_CLIENT_ID } })
  await phone('anaOne'); await phone('benOne')
  assert.deepEqual(await meteor.call('devices.revoke', { userId: 'ana' }, 'anaOne'), { revoked: 1 })
  await onlyTheseWent(['anaOne'], 'devices.revoke', { waits: ['anaOne'] })
  await meteor.call('devices.signOutAll', { userId: 'ben' })
  await onlyTheseWent(['anaOne', 'benOne'], 'devices.signOutAll', { waits: ['benOne'] })
})

test('directory sync turns off a member who is in another team too: the apps connected in that team', async () => {
  const { scimService } = await import(`${app}/scim/meteor.js`)
  await db.ssoConnections.insertOne({ _id: 'sso1', orgId: 'A', enabled: true, domains: [{ domain: 'example.com', verifiedAt: Date.now() }] })
  await db.slateApiTokens.updateOne({ _id: 'anaTwo' }, { $set: { orgId: 'B' } })
  await scimService.deleteUser('A', 'ana')
  await onlyTheseWent(['anaOne'], 'directory sync', { waits: ['anaOne'] })
})

test('a team deleted by its owner: the apps of that team after the 7 days; the account stays, and so do its apps in another team', async () => {
  const owner = { userId: 'own', connection: { id: 'c', clientAddress: '127.0.0.1', httpHeaders: {} } }
  const gone = async (tokenId) => { await connections.run(); return (await naming(named, COLLECTIONS, tokenId)).length === 0 }
  for (const teams of [[team('C', { owner: true })], [team('C', { owner: true }), team('B')]]) {
    await db.organizations.insertOne({ _id: 'C', name: 'C' })
    await db.users.insertOne(person('own', teams, { isOrgOwner: true }))
    for (const [tokenId, orgId] of [['ownInC', 'C'], ['ownInB', 'B']]) {
      await db.slateApiTokens.insertOne(connection(tokenId, 'own', { orgId }))
      await leave(named, { tokenId, userId: 'own', slateId: 'slate1' })
    }
    assert.equal((await meteor.call('organizations.deleteTeam', owner, 'C')).success, true)
    assert.ok(await db.users.findOne({ _id: 'own' }), 'deleting a team never deletes the account')
    assert.ok((await db.slateApiTokens.findOne({ _id: 'ownInC' })).revokedAt, 'it has no access any more')
    assert.deepEqual([await gone('ownInC'), await gone('ownInB')], [false, false], 'nobody pressed Disconnect: it waits')
    await daysLater()
    assert.deepEqual([await gone('ownInC'), await gone('ownInB')], [true, false])
    assert.equal((await db.slateApiTokens.findOne({ _id: 'ownInB' })).revokedAt, null)
    for (const name of [...COLLECTIONS, 'slateApiTokens', ENDED_COLLECTION]) await db[name].deleteMany({ _id: /own/ })
    await db.users.deleteMany({ _id: 'own' }); await db.organizations.deleteMany({ _id: 'C' })
  }
  for (const tokenId of Object.keys(APPS)) assert.equal(await gone(tokenId), false, `${tokenId} keeps everything`)
})

const refreshing = async () => {
  const { hashApiToken } = await import(`${app}/api-token-core.mjs`)
  await OAuthClients.rawCollection().insertOne({ _id: 'client1', clientId: 'client1', name: 'Some App', redirectUris: ['https://app.example.com/cb'], tokenEndpointAuthMethod: 'none' })
  const at = Date.now()
  await db.slateApiTokens.updateOne({ _id: 'anaOne' }, { $set: { clientId: 'client1', grantedScopes: ['slates:read'], resource: 'http://localhost:3000/mcp', tokenHash: hashApiToken('sbo_x'), refreshHash: hashApiToken('sbr_first'), refreshHashPrev: null, expiresAt: at - 1, refreshExpiresAt: at + 9e8 } })
  return () => oauth.provider.exchangeRefreshToken({ client_id: 'client1' }, 'sbr_first')
}

test('a refresh token that comes twice ends the whole sign-in, as OAuth asks; only the deletion waits', async () => {
  const refresh = await refreshing()
  const first = await refresh()
  assert.ok(first.access_token)
  await assert.rejects(refresh(), /refresh token is not valid/i)
  const row = await db.slateApiTokens.findOne({ _id: 'anaOne' })
  assert.ok(row.revokedAt, 'the new access token is dead too')
  await assert.rejects(oauth.provider.exchangeRefreshToken({ client_id: 'client1' }, first.refresh_token))
  assert.equal('forgetWhy' in row, false)
  await onlyTheseWent(['anaOne'], 'a refresh sent twice', { waits: ['anaOne'] })
})

test('… and when the same person connects that app again, nothing is deleted at all', async () => {
  const refresh = await refreshing()
  await refresh()
  await assert.rejects(refresh())
  await connections.run()
  await db.slateApiTokens.insertOne(connection('anaAgain', 'ana', { clientId: 'client1', createdAt: Date.now() + 1 }))
  await daysLater()
  await connections.run()
  assert.equal(await present(left.anaOne.gone), left.anaOne.gone.length)
  assert.deepEqual(await db[ENDED_COLLECTION].find({}).toArray(), [])
})

test('let back into the team, or the account turned on again: nothing is deleted', async () => {
  await db.slateApiTokens.updateOne({ _id: 'anaTwo' }, { $set: { orgId: 'B' } })
  await teamsCore.leave('ana', 'A')
  await connections.run()
  assert.equal((await db[ENDED_COLLECTION].findOne({ _id: 'anaOne' })).why, 'put-out')
  await db.users.updateOne({ _id: 'ana' }, { $set: { teams: [team('B'), team('A')] } })
  await daysLater()
  await connections.run()
  assert.equal(await present(left.anaOne.gone), left.anaOne.gone.length)
  assert.deepEqual(await db[ENDED_COLLECTION].find({}).toArray(), [])
})

test('the company\'s sign-in turns somebody off, and lets them in again within the days it waits: nothing is deleted', async () => {
  const sso = { connectionId: 'conn', subject: 's', refreshToken: 'held', checkedAt: new Date(0) }
  await db.users.updateOne({ _id: 'ana' }, { $set: { 'services.sso': sso } })
  const credentials = { apiTokens: SlateApiTokens, loginLinks: LoginLinks, apiLinks: APILinks, passkeys: Passkeys }
  assert.equal(await settleSession({ users: db.users, credentials }, await db.users.findOne({ _id: 'ana' }), { status: 'revoked' }), 'revoked')
  for (const _id of ['anaOne', 'anaTwo']) assert.equal((await db.slateApiTokens.findOne({ _id })).forgetWhy, 'put-out', _id)
  await connections.run()
  assert.deepEqual((await db[ENDED_COLLECTION].find({}).toArray()).map(({ _id, why }) => [_id, why]).sort(), [['anaOne', 'put-out'], ['anaTwo', 'put-out']])
  await db.users.updateOne({ _id: 'ana' }, { $set: { 'services.sso': { ...sso, refreshToken: 'new' } } })
  await daysLater()
  await connections.run()
  for (const _id of ['anaOne', 'anaTwo']) assert.equal(await present(left[_id].gone), left[_id].gone.length, _id)
  assert.deepEqual(await db[ENDED_COLLECTION].find({}).toArray(), [])
})

test('switched off, no door queues, marks or deletes anything, and turning it on later leaves those apps alone', async () => {
  meteor.Meteor.settings.connections = { forgetOnEnd: false }
  const before = JSON.stringify(await Promise.all(COLLECTIONS.map((name) => db[name].find({}).toArray())))
  await tokens.revokeApiToken('ana', 'anaOne')
  await teamsCore.leave('ana', 'A')
  await revokeCredentials({ apiTokens: SlateApiTokens, loginLinks: LoginLinks, apiLinks: APILinks, passkeys: Passkeys }, 'ben')
  await connections.accountEnding('ben')
  await connections.run()
  assert.equal(JSON.stringify(await Promise.all(COLLECTIONS.map((name) => db[name].find({}).toArray()))), before)
  assert.deepEqual(await db[ENDED_COLLECTION].find({}).toArray(), [])
  for (const row of await db.slateApiTokens.find({ revokedAt: { $gt: 0 } }).toArray()) assert.deepEqual(Object.keys(row).filter((key) => key.startsWith('forg')), [])
  const source = readFileSync(`${root}web/app/server/connections/meteor.js`, 'utf8')
  assert.match(source, /\} else \{\n\s+\/\/ turned off again[^\n]*\n\s+await collection\('systemSettings'\)\.deleteOne\(\{ _id: SINCE \}\)/)
})

test('a door this code does not know: a row that says revokedAt is found within the minute', async () => {
  await db.slateApiTokens.updateOne({ _id: 'benTwo' }, { $set: { revokedAt: Date.now() } })
  await onlyTheseWent(['benTwo'], 'the sweep', { waits: ['benTwo'] })
  assert.ok(SETTLE_MS > 60_000)
})

// ---------------------------------------------------------------- no door goes round it

const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '--', 'web/app/server', 'enterprise'], { cwd: root, encoding: 'utf8' }).split('\n').filter((path) => /\.m?js$/.test(path))
const source = Object.fromEntries(files.map((path) => [path, readFileSync(root + path, 'utf8')]))

test('the rows of connections are removed in two places only, and both queue them first', () => {
  // (account-data/register.mjs names in words where each collection's rows go; it removes none itself)
  const removing = Object.entries(source).filter(([path]) => path !== 'web/app/server/account-data/register.mjs').filter(([, text]) => /(SlateApiTokens|apiTokens)(\.rawCollection\(\))?\.(removeAsync|deleteOne|deleteMany|findOneAndDelete)\(/.test(text)).map(([path]) => path).sort()
  assert.deepEqual(removing, ['web/app/server/methods/account-rows.js', 'web/app/server/methods/users.js'], 'a new place that removes connections calls connections.accountEnding first, then joins this list')
  assert.match(source['web/app/server/account-data/register.mjs'], /slateApiTokens: row\([^\n]*goes\(LISTENER\.accountRows, 'SlateApiTokens\.removeAsync\(owner\)'\)/)
  for (const path of removing) assert.match(source[path], /await connections\.accountEnding\((userId|user\._id)\)\n\s+await SlateApiTokens\.removeAsync\(owner\)/, path)
})

test('every door writes revokedAt as a number: the sweep reads it as one', () => {
  const doors = []
  for (const [path, text] of Object.entries(source)) {
    for (const line of text.split('\n')) {
      if (!/(SlateApiTokens|apiTokens)\b/.test(line) || !/\$set: \{ revokedAt:/.test(line)) continue
      doors.push(path)
      // (why it ended may stand beside it: connections/why.mjs)
      assert.match(line, /revokedAt: (Date\.now\(\)|now\(\)|now)(, \.\.\.(endedBecause\((MEANT|PUT_OUT)\)|because|\(because && endedBecause\(because\)\)))? \}/, path)
    }
  }
  assert.ok(doors.length >= 7, doors.join(', '))
  // only a person's own Disconnect says that somebody meant it
  assert.deepEqual(Object.entries(source).filter(([path, text]) => !path.includes('/connections/') && /endedBecause\(MEANT\)/.test(text)).map(([path]) => path), ['web/app/server/api-token-core.mjs'])
  assert.match(source['web/app/server/sso/accounts.mjs'], /userId, now = Date\.now\(\), \{ keepPasskeys/)
})
