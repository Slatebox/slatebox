// While a server deletes a team the team says so (server/teams/deleting-mark.mjs), so a page loaded again meanwhile goes on
// saying "Deleting". It is written again every few seconds, never holds the deletion up, and never outlives it for long.
// Run: node --import ./scripts/one-engine.mjs --test scripts/team-deleting-mark.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { meteor } from './meteor-stubs.mjs'
import { DELETING_EVERY_MS, DELETING_FRESH_MS, isBeingDeleted, takeDeletion, whileDeleting } from '../web/app/server/teams/deleting-mark.mjs'
import { createTeamsCore } from '../web/app/server/teams/teams-core.mjs'

const settled = () => new Promise(setImmediate)
/** One team's row, the marks written to it, and a clock and timer the test moves. */
function team({ write = async () => {} } = {}) {
  const row = { _id: 'T', name: 'Printers Guild' }, writes = [], timers = new Set()
  let at = 1_000_000
  return {
    row, writes, timers,
    organizations: { updateOne: async ({ _id }, change) => { await write(); writes.push([_id, change]); const matched = { matchedCount: 1 }; if (change.$currentDate) row.deletingAt = new Date(at); if (change.$unset) delete row.deletingAt; return matched } },
    io: { every: (fn, ms) => { const one = { fn, ms }; timers.add(one); return one }, stop: (one) => timers.delete(one) },
    later: async (ms) => { at += ms; for (const one of timers) one.fn(); await settled() },
    now: () => at,
  }
}

test('it says so from the start, again every few seconds, and no more once it is over; the answer is the deletion\'s', async () => {
  const t = team()
  let done
  assert.ok(await takeDeletion(t.organizations, 'T'))
  const run = whileDeleting(t.organizations, 'T', 'me', () => new Promise((resolve) => { done = resolve }), t.io)
  await settled()
  assert.equal(isBeingDeleted(t.row, t.now()), true)
  for (let i = 0; i < 30; i += 1) { await t.later(DELETING_EVERY_MS); assert.equal(isBeingDeleted(t.row, t.now()), true, `after ${i + 1} times`) }
  done({ success: true })
  assert.deepEqual([await run, t.row.deletingAt, t.timers.size], [{ success: true }, undefined, 0])
})

test('refused or failed: the error is the deletion\'s, and the team says nothing any more', async () => {
  const t = team(), error = new Error('the refund failed')
  await assert.rejects(whileDeleting(t.organizations, 'T', 'me', async () => { throw error }, t.io), (e) => e === error)
  assert.deepEqual([t.row.deletingAt, t.timers.size], [undefined, 0])
})

test('its server went down: it stops saying so by itself, and one from before never said it', () => {
  const at = 5_000_000
  assert.ok(DELETING_FRESH_MS >= 3 * DELETING_EVERY_MS, 'a mark or two may be late')
  assert.deepEqual([DELETING_FRESH_MS - 1, DELETING_FRESH_MS].map((old) => isBeingDeleted({ deletingAt: new Date(at - old) }, at)), [true, false])
  assert.deepEqual([{}, null, { deletingAt: 'now' }].map((row) => isBeingDeleted(row, at)), [false, false, false])
})

test('a mark that waits, or cannot be written, holds the deletion up in nothing and changes nothing about its end', async () => {
  let open
  const waiting = team({ write: () => new Promise((resolve) => { open = resolve }) })
  let worked = false
  const run = whileDeleting(waiting.organizations, 'T', 'me', async () => { await waiting.later(DELETING_EVERY_MS); worked = true; return 'done' }, waiting.io)
  await settled()
  assert.equal(worked, true, 'the deletion goes on beside it')
  open(); await settled(); open()
  assert.equal(await run, 'done')
  assert.equal(waiting.row.deletingAt, undefined, 'taken away after it was written, never the other way round')
  const broken = team({ write: async () => { throw new Error('no database') } })
  assert.equal(await whileDeleting(broken.organizations, 'T', 'me', async () => 'done', broken.io), 'done')
})

test('teams.mine says it to the team\'s owner, for as long as it is true', async () => {
  meteor.resetDb()
  const { db } = meteor
  const now = Date.now()
  await db.users.insertMany([
    { _id: 'olga', orgId: 'T', isOrgOwner: true, teams: [{ orgId: 'T', owner: true }, { orgId: 'O', owner: false }] },
    { _id: 'mia', orgId: 'T', teams: [{ orgId: 'T', owner: false }] },
  ])
  await db.organizations.insertMany([{ _id: 'T', name: 'Printers Guild', deletingAt: new Date(now - 1000) }, { _id: 'O', name: 'Others', deletingAt: new Date(now - 1000) }])
  const core = createTeamsCore({ stores: { users: db.users, organizations: db.organizations, invitations: db.teamInvitations }, io: { multi: () => true, now: () => now } })
  const said = async (userId) => (await core.mine(userId)).teams.map((one) => [one.orgId, one.deleting])
  assert.deepEqual(await said('olga'), [['T', true], ['O', undefined]])
  assert.deepEqual(await said('mia'), [['T', undefined]])
  await db.organizations.updateOne({ _id: 'T' }, { $set: { deletingAt: new Date(now - DELETING_FRESH_MS) } })
  assert.deepEqual(await said('olga'), [['T', undefined], ['O', undefined]])
})
