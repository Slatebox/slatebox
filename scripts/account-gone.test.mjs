// A browser whose session the server ended asks whether that account is gone (server/offline-device/account-gone.mjs),
// and the page forgets what it kept of a gone one (imports/api/client/offlineDevice.js askIfGone, signOut.js).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { accountGone } from '../web/app/server/offline-device/account-gone.mjs'

const usersOf = (rows) => ({ findOne: async ({ _id }) => rows.find(row => row._id === _id) ?? null })

test('gone: deleted, or being deleted by the school; an account that exists is not, archived or removed from a team included', async () => {
  const users = usersOf([
    { _id: 'deleting', classroom: { student: true, deletingAt: new Date() } },
    { _id: 'archived', classroom: { student: true, archivedAt: new Date() } },
    { _id: 'member' },
  ])
  assert.deepEqual(await accountGone({ users, userId: 'nobody' }), { gone: true })
  assert.deepEqual(await accountGone({ users, userId: 'deleting' }), { gone: true })
  assert.deepEqual(await accountGone({ users, userId: 'archived' }), { gone: false })
  assert.deepEqual(await accountGone({ users, userId: 'member' }), { gone: false })
})

test('only an account id is asked about; the answer says gone or not and nothing else', async () => {
  const users = usersOf([{ _id: 'member', emails: [{ address: 'a@b.c' }], profile: { firstName: 'A' } }])
  for (const userId of [undefined, null, '', 42, { $ne: null }, 'a'.repeat(65), 'has space', 'x/y']) {
    assert.equal(await accountGone({ users, userId }), null, JSON.stringify(userId)) // eslint-disable-line no-await-in-loop
  }
  assert.deepEqual(Object.keys(await accountGone({ users, userId: 'member' })), ['gone'])
})

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')

test('the server ending a session asks; Sign out does not need to; the next page finishes what a closed one left', () => {
  const signOut = read('../web/app/imports/api/client/signOut.js')
  assert.match(signOut, /if \(next\.clear\) \{ clearSession\(storage\(\)\); endSession\(\); askIfGone\(id\) \}/)
  const device = read('../web/app/imports/api/client/offlineDevice.js')
  // noted before anything waits, so a page that leaves at once still has it for the next
  assert.match(device, /export async function askIfGone\(userId\) \{\n {2}if \(!userId \|\| !hasIndexedDB\(\)\) return\n {2}noteAsk\(userId, 0\)\n/)
  // every page asks what is due (how: account-gone-asks.test.mjs)
  assert.match(device, /\n {2}atIdle\(\(\) => \{ settleGoneAsks\(\) \}\)\n {2}\/\/ Where offline use is off/)
  assert.match(device, /if \(answer\?\.gone\) \{\n\s+await forgetGoneAccount\(userId\)/)
  const method = read('../web/app/server/offline-device/meteor.js')
  assert.match(method, /clientAddress: \(\) => true/, 'counted per address')
  assert.match(read('../web/app/server/main.js'), /import '\.\/offline-device\/meteor'/)
})
