import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ownerVisibility } from '../web/app/server/growth/visibility.mjs'

test('only the bound account with the verified address can read the daily report', async () => {
  const snapshot = { version: 1, date: '2026-12-21' }
  const reports = { async findOne(q, opts) {
    assert.deepEqual(opts.projection, { _id: 0, snapshot: 1 })
    assert.equal(q._id, 'daily')
    assert.equal(q['snapshot.version'], 1)
    return q.ownerId === 'owner' && q.ownerAddress.$in.includes('owner@example.org') ? { snapshot } : null
  } }
  const users = (address, verified = true) => ({ async findOne(q, opts) {
    assert.deepEqual(opts.projection, { emails: 1 })
    for (const field of ['isDisabled', 'isAnonymous', 'classroom.student']) assert.deepEqual(q[field], { $ne: true })
    return { emails: [{ address, verified }] }
  } })
  assert.equal(await ownerVisibility(null), null)
  assert.equal(await ownerVisibility('other', users('owner@example.org'), reports), null)
  assert.equal(await ownerVisibility('owner', users('other@example.org'), reports), null)
  assert.equal(await ownerVisibility('owner', users('owner@example.org', false), reports), null)
  assert.equal(await ownerVisibility('owner', users('Owner@EXAMPLE.org'), reports), snapshot)
})

test('the Cloud and admin checks precede the snapshot read, with the connected account', () => {
  const source = readFileSync(new URL('../web/app/server/growth/meteor.js', import.meta.url), 'utf8')
  const method = source.split('async [CONSTANTS.methods.admin.growth](options) {')[1].split('\n  },')[0]
  assert.match(method, /if \(!\(await isInstanceAdmin\(this.userId\)\)\) throw[^]*if \(!on\(\)\) return[^]*ownerVisibility\(this.userId, Meteor.users.rawCollection\(\)/)
})
