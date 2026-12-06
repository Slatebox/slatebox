// Slatebox staff on the meter (owner, 2026-12-05; web/app/server/metering/staff.mjs): a verified primary email at
// exactly one of settings.metering.staffDomains is never refused for Pro credits, the allowances or the guest and
// network caps, never counts in them, is recorded as staff, and all staff together stop at the monthly safety cap
// (alerting at 80%). Customers' refusals are unchanged.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { meterWorld, NOW } from './fixtures/meter-world.mjs'
import { chargeProviderCall, installMeter, runAIAction } from '../web/app/server/metering/context.mjs'
import { DEFAULT_METERING, monthKey, dayKey, resolveMetering, route } from '../web/app/server/metering/policy.mjs'
import { DEFAULT_STAFF, STAFF_CAP_MESSAGE, emailDomain, isStaff, resolveStaff, staffAlertStage, staffCapCheck } from '../web/app/server/metering/staff.mjs'

const read = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')
const STAFF = ['slatebox.com']
const user = (over = {}) => ({ _id: 'u1', emails: [{ address: 'tim@slatebox.com', verified: true }], ...over })
const cloud = (over = {}) => ({ ...structuredClone(DEFAULT_METERING), free: { ...DEFAULT_METERING.free, proRequiredFrom: 'now' }, ownKeys: true, staffDomains: STAFF, ...over })
const person = (over = {}) => ({ id: 'u1', anonymous: false, emailVerified: true, included: true, pro: true, ...over })
// Pro credits for the agent used up this month, and today's day cap too
const usedUp = { aiActionsToday: 999, freeMicrosToday: 10_000_000, aiMicrosMonth: 10_000_000 }
const wallets = {}
test.afterEach(() => installMeter(null))

test('who is staff: the verified primary email\'s exact domain only', () => {
  assert.equal(isStaff(user(), STAFF), true)
  assert.equal(isStaff(user({ emails: [{ address: 'Tim@SLATEBOX.com', verified: true }] }), STAFF), true, 'case does not matter')
  assert.equal(isStaff(user({ emails: [{ address: 'tim@slatebox.com', verified: false }] }), STAFF), false, 'an unverified address is not')
  // primary only: a verified staff address in second place never counts
  assert.equal(isStaff(user({ emails: [{ address: 'tim@gmail.com', verified: true }, { address: 'tim@slatebox.com', verified: true }] }), STAFF), false)
  // no subdomains, no look-alikes
  // Unicode look-alikes too: a Cyrillic o, a fullwidth dot and letters, a dotless i, a long s, a trailing dot, a zero-width
  // joiner, a NUL, the punycode of a look-alike (none lowercases to slatebox.com)
  const alike = ['tim@slateb\u043ex.com', 'tim@slatebox\uff0ecom', 'tim@\uff53latebox.com', 'tim@\u017flatebox.com', 'tim@slatebox.com.', 'tim@slate\u200dbox.com', 'tim@slatebox.com\u0000', 'tim@xn--slatebx-2fg.com']
  for (const address of ['tim@mail.slatebox.com', 'tim@slatebox.com.evil.io', 'tim@evilslatebox.com', 'tim@slatebox.co', 'tim@slatebox.com@x.io', 'slatebox.com', '@slatebox.com', ...alike]) {
    assert.equal(isStaff(user({ emails: [{ address, verified: true }] }), STAFF), false, address)
  }
  assert.equal(emailDomain('a@b@slatebox.com'), null)
  // guests, disabled accounts and students never are
  assert.equal(isStaff(user({ isAnonymous: true }), STAFF), false)
  assert.equal(isStaff(user({ isDisabled: true }), STAFF), false)
  assert.equal(isStaff(user({ classroom: { student: true } }), STAFF), false)
  // no domains set (the default everywhere): nobody is
  assert.equal(isStaff(user(), []), false)
  assert.equal(isStaff(user(), resolveMetering({}).staffDomains), false)
  assert.equal(isStaff(null, STAFF), false)
})

test('staff is re-checked from the user document: an email lost, changed or unverified ends it at once', () => {
  const doc = user()
  assert.equal(isStaff(doc, STAFF), true)
  doc.emails = []
  assert.equal(isStaff(doc, STAFF), false, 'the address removed')
  doc.emails = [{ address: 'tim@gmail.com', verified: true }]
  assert.equal(isStaff(doc, STAFF), false, 'the primary address changed')
  doc.emails = [{ address: 'tim@slatebox.com', verified: false }]
  assert.equal(isStaff(doc, STAFF), false, 'no longer verified')
  // meteor.js reads it on every metered call from the user document it loads there, with the fields it needs
  const meteor = read('server/metering/meteor.js')
  assert.match(meteor, /isStaff\(user, settings\?\.staffDomains\) && user\.freeStopped !== true && \{ staff: true \}/)
  assert.match(meteor, /export const userFields = \{ fields: \{[^}]*emails: 1[^}]*isDisabled: 1, classroom: 1 \} \}/)
})

test('settings: staffDomains default [] and a $200 cap; deploy then stored; a wrong deploy value stops the start', () => {
  assert.deepEqual(DEFAULT_STAFF.staffDomains, [])
  const base = resolveMetering({})
  assert.deepEqual(base.staffDomains, [])
  assert.equal(base.staffMonthlyCapMicros, 200_000_000)
  const deployed = resolveMetering({ deploy: { staffDomains: ['Slatebox.com'], staffMonthlyCapMicros: 50_000_000 } })
  assert.deepEqual(deployed.staffDomains, ['slatebox.com'])
  assert.equal(deployed.staffMonthlyCapMicros, 50_000_000)
  const stored = resolveMetering({ deploy: { staffDomains: ['example.org'] }, stored: { staffDomains: ['slatebox.com'], staffMonthlyCapMicros: 75_000_000 } })
  assert.deepEqual(stored.staffDomains, ['slatebox.com'], 'an administrator\'s stored value wins')
  assert.equal(stored.staffMonthlyCapMicros, 75_000_000)
  assert.throws(() => resolveMetering({ deploy: { staffDomains: ['*.slatebox.com'] } }), /plain domain/)
  assert.throws(() => resolveMetering({ deploy: { staffDomains: 'slatebox.com' } }), /list of up to 20 domains/)
  assert.throws(() => resolveMetering({ deploy: { staffMonthlyCapMicros: -1 } }), /staffMonthlyCapMicros/)
  // a stored value that does not check out is left out, never a start failure
  assert.deepEqual(resolveStaff({ deploy: { staffDomains: ['slatebox.com'] }, stored: { staffDomains: ['not a domain'] } }).staffDomains, ['slatebox.com'])
})

test('staff requests skip Pro credits, the allowances, the shared budget and guest caps; customers\' refusals are unchanged', () => {
  const settings = cloud()
  const paused = { monthFreeMicros: settings.budget.monthlyMicros * 2, todayFreeMicros: 0 }
  // the same person on the same day: staff runs, a customer is refused as before
  const staff = route({ kind: 'ai', feature: 'architecture', person: person({ staff: true }), usage: usedUp, global: paused, wallets, settings, now: NOW, estimateMicros: 20_000 })
  assert.deepEqual(staff, { ok: true, route: 'staff', payer: { type: 'user', id: 'u1' }, kind: 'ai', staff: true })
  const customer = route({ kind: 'ai', feature: 'architecture', person: person(), usage: usedUp, wallets, settings, now: NOW, estimateMicros: 20_000 })
  assert.equal(customer.ok, false)
  assert.equal(customer.code, 'ai-today')
  const monthOnly = route({ kind: 'ai', feature: 'architecture', person: person(), usage: { aiMicrosMonth: 10_000_000 }, wallets, settings, now: NOW, estimateMicros: 20_000 })
  assert.equal(monthOnly.code, 'ai-month')
  assert.equal(monthOnly.message, "You have used this month's Pro credits for the agent. Add your own key or top up in your profile.")
  // without Pro where Pro is needed: staff runs, a customer is offered Pro as before
  assert.equal(route({ kind: 'ai', feature: 'chat', person: person({ staff: true, included: false, pro: false }), usage: {}, wallets, settings, now: NOW }).route, 'staff')
  assert.equal(route({ kind: 'ai', feature: 'chat', person: person({ included: false, pro: false }), usage: {}, wallets, settings, now: NOW }).code, 'pro')
  // image search and generation too; calls stay on the meter's own route
  assert.equal(route({ kind: 'imageSearch', feature: 'image-search', person: person({ staff: true }), usage: usedUp, wallets, settings, now: NOW }).route, 'staff')
  assert.notEqual(route({ kind: 'voice', feature: 'call', person: person({ staff: true }), usage: {}, wallets, settings, now: NOW, minutes: 10 }).route, 'staff')
  // their own key still pays first (no Slatebox spend at all)
  assert.equal(route({ kind: 'ai', feature: 'chat', person: person({ staff: true }), keys: { personal: { ai: true } }, usage: usedUp, wallets, settings, now: NOW }).route, 'byok')
  // the free agent allowance and the personalization allowance are never taken by staff
  assert.equal(route({ kind: 'ai', feature: 'canvas', person: person({ staff: true, included: false, pro: false }), usage: {}, wallets, settings, now: NOW }).route, 'staff')
})

test('the staff cap: alerts at 80%, stops at 100% with a clear message', () => {
  const settings = cloud({ staffMonthlyCapMicros: 100_000_000 })
  assert.equal(staffAlertStage(79_999_999, 100_000_000), 0)
  assert.equal(staffAlertStage(80_000_000, 100_000_000), 80)
  assert.equal(staffAlertStage(99_000_000, 100_000_000), 80)
  assert.equal(staffAlertStage(100_000_000, 100_000_000), 100)
  assert.equal(staffCapCheck({ usage: { staffMonthMicros: 99_000_000 }, estimateMicros: 50_000, settings }), null)
  assert.equal(staffCapCheck({ usage: { staffMonthMicros: 100_000_000 }, estimateMicros: 50_000, settings }), 'staff-cap')
  const refused = route({ kind: 'ai', feature: 'architecture', person: person({ staff: true }), usage: { staffMonthMicros: 100_000_000 }, wallets, settings, now: NOW, estimateMicros: 20_000 })
  assert.deepEqual(refused, { ok: false, code: 'staff-cap', message: STAFF_CAP_MESSAGE })
  assert.match(STAFF_CAP_MESSAGE, /safety cap/)
  // meteor.js alerts once a month at each stage, with a line the launch watch greps for
  const meteor = read('server/metering/meteor.js')
  assert.match(meteor, /\[meter\] staff cap \$\{at\}%/)
  assert.match(meteor, /if \(spentOn === 'staff'\) checkStaffAlerts\(now\)/)
  assert.match(meteor, /if \(code === 'staff-cap'\) checkStaffAlerts\(Date\.now\(\), \{ reached: true \}\)/)
})

test('a staff request is recorded as staff, on the staff counter only: no Pro credits, no shared budget, no customer counters', async () => {
  const w = await meterWorld({ person: { included: true, pro: true, staff: true }, settings: cloud() })
  // Pro credits used up already
  w.stores.counters.set(`user:u1:${monthKey(NOW)}`, { aiMicros: 10_000_000 })
  const routeTaken = await runAIAction({ feature: 'architecture', countsAsDraft: false, estimateMicros: 20_000 }, async (action) => {
    assert.equal(action.hold.route, 'staff')
    assert.equal(w.stores.counters.get(`staff:${monthKey(NOW)}`).heldStaffMicros, action.hold.holdMicros)
    await chargeProviderCall({ ref: 'staff-1', provider: 'meta', model: 'muse-ember-1.0', usage: { inputTokens: 1000, outputTokens: 200, totalTokens: 1200 }, costMicros: 3000 })
    return action.route
  })
  assert.equal(routeTaken, 'staff')
  const event = w.events.get('staff-1')
  assert.equal(event.route, 'staff')
  assert.equal(event.plan, 'staff')
  assert.equal(event.chargeMicros, 0, 'nobody is charged')
  const staffRow = w.stores.counters.get(`staff:${monthKey(NOW)}`)
  assert.equal(staffRow.staffMicros, 3000)
  assert.equal(staffRow['staffByFeature.architecture'], 3000)
  assert.equal(staffRow['staffByUser.u1'], 3000)
  assert.equal(staffRow.heldStaffMicros, 0, 'what was not spent went back')
  const month = w.stores.counters.get(`global:${monthKey(NOW)}`)
  assert.equal(month.staffMicros, 3000)
  assert.equal(month.freeMicros || 0, 0, 'never in the shared free budget')
  assert.equal(month.proMicros || 0, 0, 'never as Pro credits')
  assert.equal(w.stores.counters.get(`user:u1:${monthKey(NOW)}`).aiMicros, 10_000_000, 'the person\'s month is untouched')
  assert.equal(w.stores.counters.get(`user:u1:${dayKey(NOW)}`), undefined, 'the person\'s day is untouched')
  assert.equal(w.stores.counters.get(`global:${dayKey(NOW)}`), undefined, 'not in Cloud\'s free day or the free agent allowance')
})

test('the staff cap holds across requests running at once: past it, staff-cap', async () => {
  const w = await meterWorld({ person: { included: true, pro: true, staff: true }, settings: cloud({ staffMonthlyCapMicros: 60_000 }) })
  const start = () => runAIAction({ feature: 'architecture', countsAsDraft: false, estimateMicros: 40_000 }, async () => {
    await new Promise((resolve) => setImmediate(resolve))
    await chargeProviderCall({ ref: `r${Math.random()}`, provider: 'meta', model: 'muse-ember-1.0', usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 }, costMicros: 40_000 })
  })
  const outcomes = await Promise.allSettled([start(), start()])
  assert.equal(outcomes.filter((o) => o.status === 'fulfilled').length, 1)
  const refused = outcomes.find((o) => o.status === 'rejected').reason
  assert.equal(refused.error, 'staff-cap')
  assert.equal(refused.reason, STAFF_CAP_MESSAGE)
  const row = w.stores.counters.get(`staff:${monthKey(NOW)}`)
  assert.ok(row.staffMicros <= 60_000, 'never past the cap')
})

test('admin: staff domains and cap are set in AI control, audited, and staff are left out of customer top spenders', () => {
  const meteor = read('server/metering/meteor.js')
  assert.match(meteor, /async 'meter\.setStaff'\(input\)/)
  assert.match(meteor, /type: 'staff-metering-changed'/)
  assert.match(meteor, /isUberMensch\(userId\)\) throw new Meteor\.Error\('denied', 'Only an administrator can change Slatebox staff metering\.'\)/)
  assert.match(read('imports/ui/pages/admin/ai/AIControl.jsx'), /\{ id: 'staff', label: 'Slatebox staff', Panel: StaffMetering, metered: true \}/)
  assert.match(read('server/admin/usage-core.mjs'), /route: \{ \$nin: \['absorbed', 'staff'\] \}/)
  // the free agent allowance's funnel steps come from its own hold, which staff never take
  assert.match(read('server/metering/meter-core.mjs'), /decision\.route === 'staff'/)
})
