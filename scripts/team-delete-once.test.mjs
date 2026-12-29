// One deletion of a team at a time, and only of the team the window named: a second press while the server is at it changes
// nothing and follows the first; one that lands after it never reaches another team of the same owner. A deletion that
// stopped part way is said to the owner wherever they come back, and the next press finishes it.
// Run: node --import ./scripts/one-engine.mjs --test scripts/team-delete-once.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { DELETING_FRESH_MS, isDeletionUnfinished, takeDeletion, whileDeleting } from '../web/app/server/teams/deleting-mark.mjs'
import { deleteTeam } from '../web/app/imports/ui/components/teams/delete-team.mjs'
import { createOutsideSearch } from '../web/app/server/classroom/outside-search.mjs'
import { deletingTeam, followBegun, markDeleting, takeDeleteOutcome } from '../web/app/imports/ui/components/teams/delete-outcome.mjs'
import { deleteTeamState } from '../web/app/imports/ui/components/teams/team-settings-model.mjs'

const refunds = [], cancelled = [], logged = []
let refundFails = false
let part = async () => {} // what happens in the middle of a deletion
const wallet = await import('../web/app/server/methods/wallet.js')
meteor.mock('server/methods/wallet', {
  ...wallet,
  refundBalance: async (id) => { if (refundFails) throw new Error('declined'); refunds.push(id); return { refundedCents: 0 } },
  stripeClient: () => ({ subscriptions: { cancel: async (id) => { cancelled.push(id); return { id, status: 'canceled' } } } }),
})
const recorder = await import('../web/app/server/audit/recorder.mjs')
meteor.mock('server/audit/recorder', { ...recorder, audit: { ...recorder.audit, record: async (entry) => { logged.push(entry.action) } } })
const uploads = await import('../web/app/server/upload-removal.js')
meteor.mock('server/upload-removal', { ...uploads, releaseUploadsOfSlates: async (...args) => { await part(); return uploads.releaseUploadsOfSlates(...args) } })
await import('../web/app/server/methods/organizations.js')
const { teamsCore } = await import('../web/app/server/teams/store.js')
const { createPictureSearchSwitch } = await import('../web/app/server/teams/picture-search.mjs')
const { db } = meteor

const olga = { userId: 'olga', connection: { id: 'c', clientAddress: '127.0.0.1', httpHeaders: {} } }
const press = (orgId) => meteor.call('organizations.deleteTeam', olga, orgId)
const older = () => meteor.call('organizations.delete', olga)
const RELOAD = { success: false, reason: 'Slatebox was updated while this page was open. Load the page again, then delete the team.' }
const team = (_id) => db.organizations.findOne({ _id })
const deletion = async () => (await meteor.call('organizations.getCancellationImplications', olga)).deletion
const mine = async () => (await teamsCore.mine('olga')).teams.find((one) => one.orgId === 'T')
// (one still held when a test ends goes on, so a red test ends too)
const waiting = []
afterEach(() => { for (const open of waiting.splice(0)) open() })
/** The first deletion waits in its middle until open() is called. */
function halfway() {
  let open, reached
  const there = new Promise((resolve) => { reached = resolve })
  const gate = new Promise((resolve) => { open = resolve })
  part = async () => { reached(); await gate }
  waiting.push(open)
  return { there, open }
}

beforeEach(async () => {
  meteor.resetDb()
  refunds.length = 0; cancelled.length = 0; logged.length = 0
  refundFails = false
  part = async () => {}
  await db.users.insertOne({ _id: 'olga', orgId: 'T', isOrgOwner: true, teams: [{ orgId: 'T', owner: true }, { orgId: 'U', owner: true }], emails: [{ address: 'olga@example.com', verified: true }], profile: { firstName: 'Olga' }, services: { password: { bcrypt: 'x' } } })
  await db.organizations.insertMany([{ _id: 'T', name: 'Printers Guild', business: { source: 'stripe', subscriptionId: 'sub_biz', stripeStatus: 'active' } }, { _id: 'U', name: 'Bakers' }])
  await db.slates.insertMany([{ _id: 'plan', shareId: 'plan', userId: 'olga', orgId: 'T', options: { name: 'Plan' } }, { _id: 'bread', shareId: 'bread', userId: 'olga', orgId: 'U', options: { name: 'Bread' } }])
})

test('a second press while the first is at it changes nothing and follows it; everything happens once', async () => {
  const half = halfway()
  const first = press('T')
  await half.there
  assert.equal(await deletion(), 'running')
  part = async () => {}
  const second = await press('T')
  assert.deepEqual([second.success, second.follow], [false, true])
  assert.ok((await team('T')).deletingAt, 'the first still says that it is at it')
  half.open()
  assert.equal((await first).success, true)
  assert.deepEqual([await team('T'), refunds, cancelled, logged], [null, ['org:T'], ['sub_biz'], ['slate.deleted', 'team.deleted']])
  assert.ok(await team('U'))
})

test('two presses in the same moment: one deletion', async () => {
  const answers = await Promise.all([press('T'), press('T')])
  assert.deepEqual(answers.map((one) => one.success).sort(), [false, true])
  assert.deepEqual([refunds, cancelled, logged], [['org:T'], ['sub_biz'], ['slate.deleted', 'team.deleted']])
  assert.ok(await team('U'))
})

test('a press that lands after the team is gone never reaches the team they are in now', async () => {
  assert.equal((await press('T')).success, true)
  assert.equal((await db.users.findOne({ _id: 'olga' })).orgId, 'U')
  const late = await press('T')
  assert.deepEqual([late.success, late.follow], [false, true])
  assert.ok(await team('U'))
  assert.ok(await db.slates.findOne({ _id: 'bread' }))
})

test('what a team set about picture search goes with it: its owner searches again, and a change that comes late brings nothing back', async () => {
  const { refusal } = createOutsideSearch({ users: db.users, slates: db.slates, slateAccess: db.slateAccess, projects: db.projects, organizations: db.organizations })
  // (a press the server let through just before the team was gone)
  const change = createPictureSearchSwitch({ organizations: db.organizations, managesTeam: async () => true, audit: async (entry) => { logged.push(entry.action) }, offered: () => true })
  await change.set('olga', 'T', false)
  assert.ok(await refusal({ userId: 'olga', shareId: 'bread' }), 'off for everyone in the team, wherever they are')
  assert.equal((await press('T')).success, true)
  assert.deepEqual([await team('T'), await refusal({ userId: 'olga', shareId: 'bread' })], [null, null])
  logged.length = 0
  await change.set('olga', 'T', false)
  assert.deepEqual([await team('T'), await refusal({ userId: 'olga', shareId: 'bread' }), logged], [null, null, []])
  assert.equal((await team('U')).pictureSearch, undefined, 'and their other team never had it')
})

test('a window about a team that is not the current one any more: nothing is deleted, and it says so', async () => {
  await db.users.updateOne({ _id: 'olga' }, { $set: { orgId: 'U' } })
  const answer = await press('T')
  assert.deepEqual([answer.success, answer.follow, answer.reason], [false, undefined, 'This is not the team you are in now, so nothing was deleted. Load the page again.'])
  assert.deepEqual([Boolean(await team('T')), Boolean(await team('U'))], [true, true])
  await assert.rejects(meteor.call('organizations.deleteTeam', olga), /Match|Expected/, 'the page always names its team')
})

test('a call that names no team deletes none: before, while and after another deletion', async () => {
  const both = async () => [Boolean(await team('T')), Boolean(await team('U')), Boolean(await db.slates.findOne({ _id: 'bread' }))]
  assert.deepEqual([await older(), await both(), refunds], [RELOAD, [true, true, true], []])
  const half = halfway()
  const first = press('T')
  await half.there
  part = async () => {}
  // (they went to their other team meanwhile)
  await db.users.updateOne({ _id: 'olga' }, { $set: { orgId: 'U' } })
  assert.deepEqual([await older(), await both()], [RELOAD, [true, true, true]])
  half.open()
  assert.equal((await first).success, true)
  assert.deepEqual([await older(), await both()], [RELOAD, [false, true, true]])
})

test('stopped part way: the owner reads it in Team settings and on any page, and the next press finishes it', async () => {
  await db.wallets.insertOne({ _id: 'org:T', balanceMicros: 5_000_000 })
  const window = async () => deleteTeamState({ implications: await meteor.call('organizations.getCancellationImplications', olga), owner: true, teamName: 'Printers Guild' })
  assert.equal((await window()).safety, 'If any of this fails, nothing is removed.')
  part = async () => { throw new Error('stopped') }
  await assert.rejects(press('T'), /stopped/)
  assert.deepEqual([await deletion(), (await mine()).unfinished, (await mine()).deleting], ['unfinished', true, undefined])
  const plan = await window()
  assert.deepEqual([plan.first.length > 0, plan.safety], [true, null], 'no word that nothing is removed when it fails')
  assert.deepEqual([plan.state, plan.lines], ['ready', ['Deleting Printers Guild was not finished, and part of it may be gone already. Delete it again to finish.']])
  part = async () => {}
  assert.equal((await press('T')).success, true)
  assert.deepEqual([await team('T'), refunds.length, cancelled], [null, 2, ['sub_biz']], 'Business ends once (what is left of the balance is asked for again)')
})

test('a refund that fails takes nothing away: not called unfinished', async () => {
  refundFails = true
  await assert.rejects(press('T'), (error) => error.error === 'refund-failed')
  assert.deepEqual([await deletion(), (await mine()).unfinished, (await team('T')).deletionBegunAt], [null, undefined, undefined])
})

test('a server that went down holds the next press up for a moment only', async () => {
  const now = Date.now()
  const markedAgo = (ms) => db.organizations.updateOne({ _id: 'T' }, { $set: { deletingAt: new Date(Date.now() - ms) } })
  await markedAgo(DELETING_FRESH_MS - 5000)
  assert.equal(await takeDeletion(db.organizations, 'T'), null)
  await markedAgo(DELETING_FRESH_MS)
  assert.ok(await takeDeletion(db.organizations, 'T'))
  assert.equal(await takeDeletion(db.organizations, 'none'), null)
  assert.equal(isDeletionUnfinished({ deletingAt: new Date(now - DELETING_FRESH_MS) }, now), true)
  assert.deepEqual([{}, null, { deletingAt: new Date(now), deletionBegunAt: new Date(now) }].map((row) => isDeletionUnfinished(row, now)), [false, false, false])
})

test('whose turn it is goes by the database\'s clock: a server a minute behind or ahead takes nothing early, and nobody takes it from one', async (t) => {
  const real = Date.now
  t.after(() => { Date.now = real })
  for (const off of [-60_000, 60_000]) {
    await db.organizations.updateOne({ _id: 'T' }, { $unset: { deletingAt: '' } })
    Date.now = () => real() + off
    assert.ok(await takeDeletion(db.organizations, 'T'))
    assert.equal(await takeDeletion(db.organizations, 'T'), null, `${off}: the same server`)
    Date.now = real
    assert.equal(await takeDeletion(db.organizations, 'T'), null, `${off}: another one`)
    assert.ok(Math.abs((await team('T')).deletingAt - real()) < 5000)
  }
})

test('one that stalled until another took over neither renews nor removes the other\'s mark', async () => {
  let tick
  const io = { every: (fn) => { tick = fn; return 1 }, stop() {} }
  const first = await takeDeletion(db.organizations, 'T')
  let end
  const run = whileDeleting(db.organizations, 'T', first, () => new Promise((resolve) => { end = resolve }), io)
  await db.organizations.updateOne({ _id: 'T' }, { $set: { deletingAt: new Date(Date.now() - DELETING_FRESH_MS) } })
  const second = await takeDeletion(db.organizations, 'T')
  assert.ok(second && second !== first)
  const marked = new Date(Date.now() - 3000)
  await db.organizations.updateOne({ _id: 'T' }, { $set: { deletingAt: marked } })
  tick()
  end('done')
  assert.equal(await run, 'done')
  assert.deepEqual([(await team('T')).deletingBy, (await team('T')).deletingAt], [second, marked])
  assert.equal(await takeDeletion(db.organizations, 'T'), null, 'nobody else starts')
})

// ---- the page ----

const memory = () => { const rows = new Map(); return { setItem: (k, v) => rows.set(k, String(v)), getItem: (k) => rows.get(k) ?? null, removeItem: (k) => rows.delete(k) } }

test('the window that pressed second keeps its note and loads again, so that load follows the first', async () => {
  const storage = memory(), steps = []
  const out = await deleteTeam({
    remove: async () => ({ success: false, follow: true, reason: 'This team is already being deleted.' }),
    hold: () => () => false, say: (words) => steps.push(words), signOut: async () => {}, go: () => steps.push('go'),
    mark: () => markDeleting(storage, { orgId: 'T', name: 'Printers Guild', userId: 'olga' }), forget: () => steps.push('forgot'),
    show: (words) => steps.push(words), reload: () => steps.push('reload'), connected: async () => {},
  })
  assert.deepEqual([out, steps, deletingTeam(storage)?.orgId], [{ unknown: true }, ['reload'], 'T'])
})

test('a load follows a deletion begun elsewhere, and says at once when it was not finished; once in a tab, and again another day', async () => {
  const user = { _id: 'olga', orgId: 'T', isOrgOwner: true }, row = { _id: 'T', name: 'Printers Guild', deletionBegunAt: new Date() }
  for (let day = 0; day < 2; day += 1) {
    const storage = memory()
    assert.equal(followBegun(storage, { user, team: row }), true)
    assert.equal(followBegun(storage, { user, team: row }), false, 'one follows it already')
    let asked = 0
    const words = await takeDeleteOutcome({ storage, signedInAs: () => 'olga', mine: async () => { asked += 1; return { teams: [{ orgId: 'T', unfinished: true }] } } })
    assert.deepEqual([words, asked, deletingTeam(storage)], ['Deleting Printers Guild was not finished, and part of it may be gone already. To finish, open Team settings and delete it again.', 1, null])
    assert.equal(followBegun(storage, { user, team: row }), false, 'said in this tab')
  }
  for (const [who, which] of [[{ ...user, isOrgOwner: false }, row], [user, { _id: 'T', name: 'x' }], [{ ...user, orgId: 'U' }, row], [null, row], [user, null]]) assert.equal(followBegun(memory(), { user: who, team: which }), false)
})

test('Team settings while a deletion runs: nothing to press, and it asks again', () => {
  const plan = deleteTeamState({ implications: { otherUsers: 0, otherSlates: 0, deletion: 'running' }, owner: true, teamName: 'Printers Guild' })
  assert.deepEqual([plan.state, plan.lines], ['deleting', ['Deleting Printers Guild…']])
  const page = readFileSync(new URL('../web/app/imports/ui/pages/TeamSettings.jsx', import.meta.url), 'utf8')
  assert.match(page, /if \(implications\?\.deletion !== 'running'\) return undefined\n\s+const again = setTimeout\(\(\) => setImplicationsTry\(\(n\) => n \+ 1\), 5000\)/)
  assert.match(page, /applyAsync\(CONSTANTS\.methods\.organizations\.deleteTeam, \[org\?\._id\], /)
})

test('Team settings counts the people the team page counts: whoever is invited and never got in is not one of them', async () => {
  const { memberStatus, teamCounts } = await import('../web/app/imports/ui/components/teams/team-roles.mjs')
  const mail = (address, verified) => [{ address, verified }]
  await db.users.insertMany([
    { _id: 'joined', orgId: 'T', emails: mail('joined@example.com', true) },
    { _id: 'unconfirmed', orgId: 'T', emails: mail('unconfirmed@example.com', false), services: { password: { bcrypt: 'x' } } },
    { _id: 'elsewhere', orgId: 'U', teams: [{ orgId: 'U' }, { orgId: 'T' }], emails: mail('elsewhere@example.com', true) },
    { _id: 'off', orgId: 'T', isDisabled: true, emails: mail('off@example.com', true) },
    { _id: 'invited', orgId: 'T', emails: mail('invited@example.com', false), services: { password: { enroll: { token: 't' } } } },
    { _id: 'another', orgId: 'U', emails: mail('another@example.com', true) },
  ])
  const implications = await meteor.call('organizations.getCancellationImplications', olga)
  assert.equal(implications.inTeam, 5)
  assert.ok(implications.otherUsers >= 4, 'to delete the team, an invited person is still in the way')
  assert.equal(memberStatus({ emails: mail('invited@example.com', false), isIn: false }).id, 'invited')
  assert.equal(teamCounts([{ emails: mail('a@example.com', true) }, { emails: mail('b@example.com', false) }]).inTeam, 1)
  const page = await (await import('node:fs/promises')).readFile(new URL('../web/app/imports/ui/pages/TeamSettings.jsx', import.meta.url), 'utf8')
  assert.match(page, /const memberCount = implications\?\.inTeam \?\? null/)
})
