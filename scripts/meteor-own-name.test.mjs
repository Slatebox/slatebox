// A person's own name (users.update, users.nameKeptBy) and the one their published work credits (users.setCreditName),
// through the server's own methods (scripts/meteor-stubs.mjs): they change it themselves, unless a class list or a company's
// directory would write it over.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

process.chdir(join(fileURLToPath(new URL('..', import.meta.url)), 'web/app'))
meteor.mock('server/cloud-lock-meteor', { cloudOn: () => true, paymentsOn: () => false, requireCloudLicense() {} })
await import('../web/app/server/methods/users.js')
const models = await import('../web/app/imports/api/common/models.js')
const { KEPT_NAME_WORDS } = await import('../web/app/imports/api/common/kept-name-words.mjs')
const { db } = meteor
const call = (name, userId, ...args) => meteor.call(name, { userId, connection: { id: 'c' } }, ...args)
const person = (over = {}) => db.users.insertOne({ _id: 'ana', isAnonymous: false, profile: { firstName: 'Ana', lastName: 'Lima', transcribeOnStart: true }, emails: [{ address: 'ana@example.test', verified: true }], ...over })
const profile = async () => (await db.users.findOne({ _id: 'ana' })).profile
const rename = (more = {}) => call('users.update', 'ana', { userId: 'ana', firstName: ' Anna\nMaria ', lastName: 'W'.repeat(300), ...more })

// a team whose company directory writes: a token, and the domain of its people's addresses verified on its connection
async function directory(orgId, domain = 'example.test') {
  await models.ScimTokens.insertAsync({ _id: `tok-${orgId}`, orgId, revokedAt: null })
  await db.organizations.insertOne({ _id: orgId, name: orgId })
  await db.ssoConnections.insertOne({ orgId, enabled: true, domains: [{ domain, verifiedAt: 1 }] })
}
beforeEach(() => meteor.resetDb())

test("the library's question names someone who has no name, and never writes over one a class list or a directory keeps", async () => {
  const credit = (name) => call('users.setCreditName', 'ana', name)
  const none = { firstName: '', lastName: '' }
  await directory('team')
  for (const kept of [{ createdByRoster: true, classroom: { student: true } }, { orgId: 'team', scim: { orgId: 'team', userName: 'ana' } }]) {
    await db.users.deleteMany({})
    await person(kept)
    assert.deepEqual(await credit('Someone Else'), { name: 'Ana Lima' })
    assert.deepEqual(await profile(), { firstName: 'Ana', lastName: 'Lima', transcribeOnStart: true })
    // nothing to write over: what they typed is used, until the list or the directory brings a name
    await db.users.updateOne({ _id: 'ana' }, { $set: { profile: none } })
    assert.deepEqual(await credit('Ana L'), { name: 'Ana L' })
    assert.deepEqual(await profile(), { firstName: 'Ana', lastName: 'L' })
  }
  // in another team now: the directory of the one they left reaches them no more
  await db.users.updateOne({ _id: 'ana' }, { $set: { orgId: 'other' } })
  assert.deepEqual(await credit('Ana of Other'), { name: 'Ana of Other' })
  await db.users.updateOne({ _id: 'ana' }, { $set: { orgId: 'team', 'profile.firstName': 'Ana', 'profile.lastName': 'L' } })
  await models.ScimTokens.updateAsync('tok-team', { $set: { revokedAt: 1 } })
  assert.deepEqual(await credit('Anna Maria Lima'), { name: 'Anna Maria Lima' }, 'the directory no longer writes: their own again')
  assert.deepEqual(await profile(), { firstName: 'Anna', lastName: 'Maria Lima' })
})

test('the account page says whom to ask about removing an account in a team, and an account with no address does not stop it', async () => {
  const { accountRemovalWords } = await import('../web/app/imports/ui/components/profile/account-removal-words.mjs')
  assert.match(accountRemovalWords({ orgId: 't', classroom: { student: true } }), /ask them/)
  assert.match(accountRemovalWords({ orgId: 't', isOrgOwner: true }), /you own this team/)
  assert.match(accountRemovalWords({ orgId: 't' }), /ask the owner of your team/)
  assert.match(accountRemovalWords({ orgId: 't' }, { canLeave: true }), /first leave the team on the team page/)
  assert.match(accountRemovalWords({ orgId: 't', classroom: { student: true } }, { canLeave: true }), /ask them/)
  const page = readFileSync(new URL('../web/app/imports/ui/pages/Profile.jsx', import.meta.url), 'utf8')
  assert.match(page, /email === Meteor\.user\(\)\?\.emails\?\.\[0\]\?\.address/)
  assert.match(page, /\{accountRemovalWords\(user, \{ canLeave: canLeaveTeam\(\) \}\)\}/)
  assert.doesNotMatch(page, /userHasClaim/, 'a claim is read later: unread, it counted as yes for everyone')
})

test('a person changes their own name: one line, at most 100 letters a part', async () => {
  await person({ orgId: 'team', services: { sso: { issuer: 'sso:one', subject: 's' } } })
  assert.equal(await call('users.nameKeptBy', 'ana'), null, 'a company sign-in alone never writes the name again')
  assert.match(await rename(), /successfully/)
  assert.deepEqual(await profile(), { firstName: 'Anna Maria', lastName: 'W'.repeat(100), transcribeOnStart: true })
  assert.equal(await call('users.nameKeptBy', null), null)
})

test('a name a class list keeps stays, says where it comes from, and the other settings are saved', async () => {
  await person({ createdByRoster: true, classroom: { student: true } })
  assert.equal(await call('users.nameKeptBy', 'ana'), 'school')
  assert.equal(await rename({ transcribeOnStart: false }), KEPT_NAME_WORDS.school)
  assert.deepEqual(await profile(), { firstName: 'Ana', lastName: 'Lima', transcribeOnStart: false })
  assert.match(await call('users.update', 'ana', { userId: 'ana', transcribeOnStart: true }), /successfully/)
  await db.users.updateOne({ _id: 'ana' }, { $set: { classroom: {} } })
  assert.equal(await call('users.nameKeptBy', 'ana'), null, 'a teacher the roster made keeps their own')
})

test("a name a company's directory keeps stays for as long as the directory still writes", async () => {
  await person({ orgId: 'team', scim: { orgId: 'team', userName: 'ana' } })
  await directory('team')
  assert.equal(await call('users.nameKeptBy', 'ana'), 'company')
  assert.equal(await rename(), KEPT_NAME_WORDS.company)
  assert.equal((await profile()).firstName, 'Ana')
  await db.users.updateOne({ _id: 'ana' }, { $set: { orgId: 'elsewhere' } })
  assert.equal(await call('users.nameKeptBy', 'ana'), null, 'the directory of a team they left reaches them no more')
  await db.users.updateOne({ _id: 'ana' }, { $set: { orgId: 'team' } })
  await models.ScimTokens.updateAsync('tok-team', { $set: { revokedAt: 1 } })
  assert.equal(await call('users.nameKeptBy', 'ana'), null)
  assert.match(await rename(), /successfully/)
  assert.equal((await profile()).firstName, 'Anna Maria')
})

test('in two teams, either directory keeps the name; one that cannot reach the person keeps nothing', async () => {
  const kept = () => call('users.nameKeptBy', 'ana')
  const inTeams = (...teams) => db.users.updateOne({ _id: 'ana' }, { $set: { orgId: teams[0], teams: teams.map((orgId) => ({ orgId })) } })
  await person({ orgId: 'first', scim: { orgId: 'first', userName: 'ana' } })
  await directory('first')
  await directory('second')
  await inTeams('first', 'second')
  assert.equal(await kept(), 'company')
  // the first to write is left: the second still writes the name at each of its updates
  await inTeams('second')
  assert.equal(await kept(), 'company')
  // their address is outside what the team owns: its directory never sees them
  await db.ssoConnections.updateOne({ orgId: 'second' }, { $set: { 'domains.0.domain': 'elsewhere.test' } })
  assert.equal(await kept(), null)
  assert.match(await rename(), /successfully/)
  await db.ssoConnections.updateOne({ orgId: 'second' }, { $set: { 'domains.0': { domain: 'example.test' } } })
  assert.equal(await kept(), null, 'a domain nobody verified yet')
  // and nobody a directory never wrote
  await db.ssoConnections.updateOne({ orgId: 'second' }, { $set: { 'domains.0.verifiedAt': 1 } })
  assert.equal(await kept(), 'company')
  await db.users.updateOne({ _id: 'ana' }, { $unset: { scim: 1 } })
  assert.equal(await kept(), null)
})
