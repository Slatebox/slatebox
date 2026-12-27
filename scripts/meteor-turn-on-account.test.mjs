// "Turn on" over the real collections: Admin's people search says what can be done about a turned-off account, and the
// accounts.* actions do it, for this server's administrator on a self-hosted server only.
// Run: node --test scripts/meteor-turn-on-account.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

await import('../web/app/server/methods/users.js')
const { turnOnAccount } = await import('../web/app/server/teams/turn-on-account-meteor.js')
const { default: actions } = await import('../web/app/server/actions/turned-off-accounts.mjs')
const { configure } = await import('../web/app/server/audit/recorder.mjs').then(({ audit }) => audit)
const { db, Meteor } = meteor
const before = structuredClone(Meteor.settings)
const logged = []
configure?.(async (entry) => { logged.push(entry); return entry })

const off = { isDisabled: true, disabledBy: 'scim', disabledAt: new Date(0) }
const person = (_id, more = {}) => ({ _id, profile: { firstName: _id }, emails: [{ address: `${_id}@found.invalid`, verified: true }], ...more })
beforeEach(async () => {
  meteor.resetDb()
  logged.length = 0
  Meteor.settings.public.env = 'selfhost'
  delete Meteor.settings.public.edition
  await db.organizations.insertOne({ _id: 'crew', name: 'Printers Guild' })
  await db.permissions.insertOne({ _id: 'p', userId: 'root', claimId: 'uberMensch' })
  await db.users.insertMany([person('root'), person('mia', { orgId: 'crew' }), person('nia', off), person('ola', { ...off, orgId: 'crew' }), person('tom', { ...off, classroom: { student: true } })])
  await db.slates.insertOne({ _id: 's', userId: 'mia', formerOwnerId: 'ola', orgId: 'crew' })
})
after(() => { Meteor.settings = before })

const search = async (by = 'root') => Object.fromEntries((await meteor.call('users.search', { userId: by }, { search: 'found' }) || []).map((row) => [row._id, row]))
const action = (id) => actions.find((a) => a.id === id)
const run = (id, by, input = {}) => action(id).handler({ kind: 'person', userId: by }, input, { deps: { turnOnAccount, aiControlAdmin: async (userId) => userId === 'root' } })

test('the people search: turned-off accounts carry their sentence, everybody else reads as before', async () => {
  const rows = await search()
  assert.equal(rows.nia.turnedOff.words, 'They can sign in again. A paid seat counts only once they’re in a team.')
  assert.equal(rows.ola.turnedOff.words, 'They can sign in again and are back in Printers Guild. A paid seat counts for them again. Slates that were handed to somebody else stay with them.')
  assert.equal(rows.tom.turnedOff.canTurnOn, false)
  assert.deepEqual(Object.keys(rows.mia).filter((key) => rows.mia[key] !== undefined).sort(), ['_id', 'emails', 'orgId', 'profile'])
  assert.deepEqual(await search('mia'), {}, 'an administrator only')
})

test('turned on: only the three marks go, the log has its line, and pressing again changes nothing', async () => {
  assert.deepEqual(await run('accounts.turnOn', 'root', { userId: 'ola' }), { userId: 'ola', on: true, teams: 1 })
  assert.deepEqual(await db.users.findOne({ _id: 'ola' }), person('ola', { orgId: 'crew' }))
  assert.equal((await db.slates.findOne({ _id: 's' })).userId, 'mia', 'a handed-over slate stays')
  if (configure) assert.deepEqual(logged.map(({ action: a, orgId, target }) => [a, orgId, target.id]), [['account.turnedOn', 'crew', 'ola']])
  await assert.rejects(run('accounts.turnOn', 'root', { userId: 'ola' }), { code: 'not_off' })
})

test('while the team is being deleted nobody comes back into it; one the school or the directory took out of it stays out', async () => {
  await db.organizations.updateOne({ _id: 'crew' }, { $set: { deletingAt: new Date(), deletingBy: 'x' } })
  await assert.rejects(run('accounts.turnOn', 'root', { userId: 'ola' }), { code: 'team_deleting', status: 409 })
  assert.equal((await db.users.findOne({ _id: 'ola' })).isDisabled, true)
  await db.organizations.updateOne({ _id: 'crew' }, { $unset: { deletingAt: '', deletingBy: '' } })
  const out = [{ orgId: 'crew', via: 'roster', disabled: true }]
  await db.users.insertOne(person('eli', { ...off, orgId: null, teams: out }))
  assert.deepEqual(await run('accounts.turnOn', 'root', { userId: 'eli' }), { userId: 'eli', on: true, teams: 0 })
  assert.deepEqual(await db.users.findOne({ _id: 'eli' }), person('eli', { orgId: null, teams: out }))
})

test('while a team has a directory connected nothing is turned on here; a revoked token or one of a team that is gone holds nobody', async () => {
  await db.scimTokens.insertOne({ _id: 't', orgId: 'crew', revokedAt: null })
  assert.equal((await search()).ola.turnedOff.words, 'Turned off by the company directory of Printers Guild. Turn it on again there.')
  assert.equal((await search()).nia.turnedOff.words, 'Turned off by your company directory. Turn it on again there.')
  await assert.rejects(run('accounts.turnOn', 'root', { userId: 'nia' }), { code: 'not_allowed' })
  assert.equal((await db.users.findOne({ _id: 'nia' })).isDisabled, true)
  await db.scimTokens.updateOne({ _id: 't' }, { $set: { orgId: 'gone' } })
  assert.equal((await search()).nia.turnedOff.canTurnOn, true)
  await db.scimTokens.updateOne({ _id: 't' }, { $set: { orgId: 'crew', revokedAt: 1 } })
  assert.equal((await search()).nia.turnedOff.canTurnOn, true)
})

test('nobody else, and never on Slatebox Cloud', async () => {
  for (const by of ['mia', 'nia', 'nobody']) {
    await assert.rejects(run('accounts.turnOn', by, { userId: 'nia' }), { status: 403 })
    await assert.rejects(turnOnAccount.turnOn(by, { userId: 'nia' }), { status: 403 }, 'the core asks again')
    await assert.rejects(run('accounts.turnedOff', by), { status: 403 })
  }
  await assert.rejects(run('accounts.turnOn', 'root', { userId: 'tom' }), { code: 'not_allowed' })
  Meteor.settings.public.env = 'production'
  Meteor.settings.public.edition = 'cloud'
  assert.equal((await search()).nia.turnedOff, undefined)
  await assert.rejects(run('accounts.turnOn', 'root', { userId: 'nia' }), { code: 'not_available' })
  assert.equal(await db.users.countDocuments({ isDisabled: true }), 3)
})

test('an agent is held for the person to agree, and the Admin row asks first', () => {
  assert.deepEqual([action('accounts.turnOn').confirm, action('accounts.turnOn').kind, action('accounts.turnOn').toolset], [true, 'write', 'admin'])
  const row = readFileSync(new URL('../web/app/imports/ui/pages/admin/TurnedOffAccount.jsx', import.meta.url), 'utf8')
  assert.match(row, /turnedOff\.canTurnOn && <Button[^>]*onClick=\{\(\) => setOpen\(true\)\}/)
  assert.equal(row.split("'accounts.turnOn'").length, 2)
  assert.ok(row.indexOf('data-turn-on-confirm') > row.indexOf('<DialogActions'), 'the call is made from the window only')
})
