// The name a person's published work credits (users.setCreditName), through the server's own method (scripts/meteor-stubs.mjs):
// a name a class list or a company's directory keeps is never written over.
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
const { db } = meteor
const call = (name, userId, ...args) => meteor.call(name, { userId, connection: { id: 'c' } }, ...args)
const person = (over = {}) => db.users.insertOne({ _id: 'ana', isAnonymous: false, profile: { firstName: 'Ana', lastName: 'Lima', transcribeOnStart: true }, emails: [{ address: 'ana@example.test', verified: true }], ...over })
const profile = async () => (await db.users.findOne({ _id: 'ana' })).profile

beforeEach(() => meteor.resetDb())

test("the library's question names someone who has no name, and never writes over one a class list or a directory keeps", async () => {
  const credit = (name) => call('users.setCreditName', 'ana', name)
  const none = { firstName: '', lastName: '' }
  await models.ScimTokens.insertAsync({ _id: 'tok', orgId: 'team', revokedAt: null })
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
  await models.ScimTokens.updateAsync('tok', { $set: { revokedAt: 1 } })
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
