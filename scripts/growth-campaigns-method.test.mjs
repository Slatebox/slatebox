// Exercise the registered Meteor read as a server admin. The day counters and current
// account records use different windows, even when the campaign label is the same.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { meteor } from './meteor-stubs.mjs'
import * as vault from '../web/app/server/metering/vault.mjs'

let cloud = true
meteor.mock('server/cloud-lock-meteor', { cloudOn: () => cloud, paymentsOn: () => false, requireCloudLicense() {} })
meteor.mock('server/tips/meteor', { installTips: () => ({ summary: async () => null }) })
meteor.mock('server/metering/vault.mjs', { ...vault, loadMasterKey: () => null })
meteor.Meteor.settings.public.payments = { cloud: true }
await import('../web/app/server/growth/meteor.js')

const { db } = meteor
const read = (userId, weeks = 4) => meteor.call('admin.growth', { userId }, { weeks })
const daysAgo = n => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10)

test('the campaign report requires a server admin and stays off on self-hosted installs', async () => {
  meteor.resetDb()
  await db.permissions.insertOne({ _id: 'permission', userId: 'operator', claimId: 'uberMensch' })
  await assert.rejects(read('member'), { error: 'denied' })
  await assert.rejects(read(null), { error: 'denied' })
  cloud = false
  try {
    assert.deepEqual(await read('operator'), { on: false })
  } finally {
    cloud = true
  }
})

test('admin.growth combines day counts, signup accounts and active Pro starts without returning identities', async () => {
  meteor.resetDb()
  const recent = daysAgo(2)
  const earlier = daysAgo(50)
  const link = { source: 'facebook', campaign: 'fb-week-01' }
  const pro = { source: 'stripe', status: 'active', created: Date.now() - 86_400_000, subscriptionId: 'sub-example' }
  await db.users.insertMany([
    { _id: 'operator', isAnonymous: false },
    { _id: 'recent-private', emails: [{ address: 'sample@example.test' }], pro },
    { _id: 'older-private', pro: { ...pro, status: 'trialing' } },
    { _id: 'probe-private', pro },
  ])
  await db.permissions.insertOne({ _id: 'permission', userId: 'operator', claimId: 'uberMensch' })
  await db.growthPeople.insertMany([
    { _id: 'recent-private', ...link, steps: { signup: recent, activated: earlier } },
    { _id: 'older-private', ...link, steps: { signup: earlier, share: recent } },
    { _id: 'probe-private', ...link, probe: true, steps: { signup: recent, share: recent } },
  ])
  await db.growthDays.insertMany([
    { _id: 'arrivals', ...link, day: recent, step: 'landing', n: 8 },
    { _id: 'signup', ...link, day: recent, step: 'signup', n: 1 },
    { _id: 'previous', ...link, day: earlier, step: 'signup', n: 1 },
    { _id: 'edits', ...link, day: earlier, step: 'activated', n: 1 },
    { _id: 'shared', ...link, day: recent, step: 'share', n: 1 },
  ])
  const short = await read('operator')
  assert.equal(short.on, true)
  assert.deepEqual(short.subscriptions, [{ source: 'facebook', count: 1 }])
  const { facebook, all } = short.campaignActivity
  assert.deepEqual(facebook, all)
  assert.equal(facebook.total, 1)
  const [item] = facebook.rows
  assert.equal(item.campaign, link.campaign)
  assert.equal(item.landing, 8)
  assert.equal(item.signup, 1)
  assert.equal(item.pro, 1)
  assert.equal(item.activated, 0)
  assert.equal(item.share, 1)
  assert.deepEqual(item.cohort, { accounts: 1, edited: 1, shared: 0 })
  const long = await read('operator', 12)
  const [expanded] = long.campaignActivity.facebook.rows
  assert.equal(expanded.signup, 2)
  assert.equal(expanded.pro, 1)
  assert.equal(expanded.activated, 1)
  assert.deepEqual(expanded.cohort, { accounts: 2, edited: 1, shared: 1 })
  for (const result of [short, long]) {
    assert.doesNotMatch(JSON.stringify(result.campaignActivity), /-private|@example|sub-example|subscriptionId|_id/)
  }
})
