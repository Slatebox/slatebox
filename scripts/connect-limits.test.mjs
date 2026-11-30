// Slatebox Cloud Connect's abuse limits (docs/cloud-connect.md §9): the numbers, and that each one
// refuses with rate_limited past its count in its window, per server and per person.
import test from 'node:test'
import assert from 'node:assert/strict'
import { CONNECT_LIMITS } from '../web/app/imports/api/common/connect-protocol.mjs'
import { LIMIT_RULES, createConnectLimits, grantFits, streamFits } from '../enterprise/server/connect-hub/limits.mjs'
import { memoryWindowCounter } from '../web/app/server/oauth/device.mjs'

test('the limits are the spec\'s', () => {
  assert.equal(CONNECT_LIMITS.installsPerTeam, 3)
  assert.equal(CONNECT_LIMITS.deviceStartsPerHourPerAddress, 5)
  assert.equal(LIMIT_RULES.oauthInstall.count, 30)
  assert.equal(LIMIT_RULES.oauthSubject.count, 5)
  assert.equal(LIMIT_RULES.refreshGrant.count, 12)
  assert.equal(LIMIT_RULES.modelsInstall.count, 60)
  assert.equal(LIMIT_RULES.modelsInstall.windowMs, 60_000)
  assert.equal(LIMIT_RULES.modelsSubject.count, 10)
  assert.equal(CONNECT_LIMITS.handoffMs, 120_000)
  assert.equal(CONNECT_LIMITS.assertionSeconds, 60)
  assert.equal(CONNECT_LIMITS.badSignaturesPerMinutePerAddress, 20)
  assert.equal(CONNECT_LIMITS.teamMicrosPerDayDefault, 10_000_000)
  assert.ok(CONNECT_LIMITS.teamMicrosPerDayDefault < CONNECT_LIMITS.cloudMicrosPerDayDefault, 'one team can\'t fill Cloud\'s day')
  assert.equal(CONNECT_LIMITS.maxRequestBytes, 2 * 1024 * 1024)
  assert.equal(CONNECT_LIMITS.streamsPerInstall, 2)
  assert.equal(CONNECT_LIMITS.streamsPerTeam, 4)
  assert.equal(CONNECT_LIMITS.expireAfterDays, 90)
})

test('each limit refuses past its count, and a new window starts again', async () => {
  let at = 1_000_000
  const limits = createConnectLimits({ counter: memoryWindowCounter({ now: () => at }) })
  for (let i = 0; i < 12; i += 1) await limits.refresh('cg_one')
  await assert.rejects(limits.refresh('cg_one'), { code: 'rate_limited', status: 429 })
  await limits.refresh('cg_two')
  at += 60 * 60_000
  await limits.refresh('cg_one')
  for (let i = 0; i < 30; i += 1) await limits.oauthStart('ci_a', `subject${i}`)
  await assert.rejects(limits.oauthStart('ci_a', 'subjectNew'), { code: 'rate_limited' }, '30 an hour per server')
  for (let i = 0; i < 60; i += 1) await limits.modelRequest('ci_b', null)
  await assert.rejects(limits.modelRequest('ci_b', null), { code: 'rate_limited' }, '60 a minute per server')
  for (let i = 0; i < 5; i += 1) await limits.deviceStart('addr')
  await assert.rejects(limits.deviceStart('addr'), { code: 'rate_limited' })
})

test('grants per vendor: at most twice the people seen this month; streams per server and per team', () => {
  assert.equal(grantFits({ activeGrants: 1, activeSubjects: 0 }), true, 'a first person')
  assert.equal(grantFits({ activeGrants: 2, activeSubjects: 1 }), false)
  assert.equal(grantFits({ activeGrants: 7, activeSubjects: 4 }), true)
  assert.equal(grantFits({ activeGrants: 8, activeSubjects: 4 }), false)
  assert.equal(streamFits({ install: 1, team: 3 }), true)
  assert.equal(streamFits({ install: 2, team: 2 }), false)
  assert.equal(streamFits({ install: 0, team: 4 }), false)
  assert.equal(streamFits({ install: 2, team: 2, limits: { streamsPerInstall: 3 } }), true, 'staff may raise it')
})

test('the vendor app cache stays bounded however many resources are asked for', async () => {
  const { createVendorApps } = await import('../enterprise/server/connect-hub/vendor-apps.mjs')
  let discovered = 0
  const vendorApp = createVendorApps({
    apps: async () => ({}),
    discover: async () => {
      discovered += 1
      return { issuer: 'https://i', server: {}, scopes: [] }
    },
    maxEntries: 4,
  })
  for (let i = 0; i < 20; i += 1) await vendorApp('hubspot', `https://mcp.hubspot.com/p${i}`).catch(() => {})
  await vendorApp('hubspot', 'https://mcp.hubspot.com/p19').catch(() => {})
  assert.equal(discovered, 20, 'the most recent is still cached')
  await vendorApp('hubspot', 'https://mcp.hubspot.com/p0').catch(() => {})
  assert.equal(discovered, 21, 'the oldest was dropped')
})
