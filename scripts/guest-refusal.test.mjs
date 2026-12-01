import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { guestRefusal } from '../web/app/imports/api/common/guest-refusal.mjs'
import { guestLimitPerAddress, METER_RATE_LIMITS } from '../web/app/server/metering/limits.mjs'

// Train 37 e2e flake: the 31st guest from one address inside 10 minutes was refused with
// too-many-requests, and the new-slate page said only "Could not open this slate." for ever.
test('a refused guest session says why and when to try again', () => {
  const refused = (timeToReset) => ({ error: 'too-many-requests', details: { timeToReset } })
  assert.match(guestRefusal(refused(48_437)), /Too many new guests.*49 seconds/)
  assert.match(guestRefusal(refused(568_000)), /10 minutes/)
  assert.match(guestRefusal({ error: 'too-many-requests' }), /Wait a little/)
  assert.equal(guestRefusal({ error: 'invalid-model' }), null)
  assert.equal(guestRefusal(new Error('network')), null)
  assert.equal(guestRefusal(undefined), null)
})

test('the new-slate page shows that refusal instead of the generic failure', () => {
  const page = readFileSync(new URL('../web/app/imports/ui/pages/NewCreativeSlate.jsx', import.meta.url), 'utf8')
  assert.match(page, /setError\(guestRefusal\(failure\) \|\| 'Could not open this slate\.'\)/)
})

test('the per-address guest cap is 30 unless a deployment raises it with a sane number', () => {
  assert.equal(guestLimitPerAddress({}), 30)
  assert.equal(guestLimitPerAddress({ SLATEBOX_GUEST_LIMIT_PER_ADDRESS: '200' }), 200)
  for (const bad of ['0', '-5', '1001', 'abc', '30.5', '', '99999']) assert.equal(guestLimitPerAddress({ SLATEBOX_GUEST_LIMIT_PER_ADDRESS: bad }), 30, bad)
  const rule = METER_RATE_LIMITS.find(item => item.method === 'users.createAnonymous' && item.per === 'address')
  assert.equal(rule.count, guestLimitPerAddress(process.env))
})
