// Free Slatebox Pro for teachers and staff (owner, 2026-12-03): the education plan source
// (imports/api/education/entitlement.mjs), its allowances on the meter (server/metering/education.mjs),
// and every place that checked Pro: the meter's person, Business seats, Live, checkout, refusals and
// the account answer. Paid Pro wins; the two are never added together; an educator never pays.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/education-entitlement.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  DAY_MS, educationActive, educationInGrace, educatorSummary, legacyEducationWord, planSource,
} from '../web/app/imports/api/education/entitlement.mjs'
import { DEFAULT_EDUCATION, creditsForEducation, educationOn, educatorFlags, resolveEducation } from '../web/app/server/metering/education.mjs'
import { DEFAULT_METERING, resolveMetering, route, sizeCredits } from '../web/app/server/metering/policy.mjs'
import { teamPool } from '../web/app/server/metering/pool.mjs'
import { billableMember, billableMembers } from '../web/app/server/business-billing.mjs'
import { proBuyRefusal } from '../web/app/imports/api/pro/buy-rule.mjs'
import { PRO_COPY, proActive } from '../web/app/server/pro-billing.mjs'
import { payRoute } from '../web/app/imports/api/billing/pay-route.mjs'
import { agentLimitOffers } from '../web/app/imports/api/billing/next-step.mjs'
import { usedUpDetails } from '../web/app/server/metering/refusal-pay.mjs'
import { createAccounts } from '../web/app/server/instance/account-summary.mjs'
import { LIVE_PLANS, liveAccess } from '../enterprise/server/live/entitlement.mjs'
import { allowanceFor } from '../enterprise/server/live/allowance.mjs'
import { LIVE_DEFAULTS, liveConfig } from '../enterprise/live/config.mjs'
import { liveMessage, liveWords } from '../enterprise/common/live/words.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const NOW = Date.UTC(2026, 11, 3, 12)
const verified = (over = {}) => ({ status: 'verified', track: 'k12', domain: 'dadeschools.net', emailHash: 'h', source: 'email-link', verifiedAt: NOW - 10 * DAY_MS, expiresAt: NOW + 355 * DAY_MS, ...over })
const livePro = { status: 'active', currentPeriodEnd: NOW + 20 * DAY_MS, subscriptionId: 'sub_1', created: NOW - 40 * DAY_MS }
const cloud = { public: { env: 'prod' }, enterprise: { edition: 'cloud' } }

test('education access is on while verified and until its renewal date plus the grace days', () => {
  assert.equal(educationActive(verified(), NOW), true)
  assert.equal(educationActive(verified({ expiresAt: new Date(NOW + DAY_MS) }), NOW), true, 'a Date works as well as ms')
  for (const status of ['pending', 'review', 'denied', 'revoked', 'lapsed']) assert.equal(educationActive(verified({ status }), NOW), false, status)
  assert.equal(educationActive(null, NOW), false)
  assert.equal(educationActive({ status: 'verified' }, NOW), false, 'no renewal date: not on')
  // past the renewal date: on through the grace days (14 by default), then off
  const past = verified({ expiresAt: NOW - 5 * DAY_MS })
  assert.equal(educationActive(past, NOW), true)
  assert.equal(educationInGrace(past, NOW), true)
  assert.equal(educationInGrace(verified(), NOW), false)
  assert.equal(educationActive(verified({ expiresAt: NOW - 15 * DAY_MS }), NOW), false)
  assert.equal(educationActive(past, NOW, { graceDays: 3 }), false, 'the administrator\'s grace days')
})

test('the plan source: paid Pro wins, then education; a guest, a disabled account or nobody has none', () => {
  assert.equal(planSource({ _id: 'a', education: verified() }, NOW, { proActive }), 'education')
  assert.equal(planSource({ _id: 'a', education: verified(), pro: livePro }, NOW, { proActive }), 'stripe', 'paid Pro wins')
  assert.equal(planSource({ _id: 'a', pro: livePro }, NOW, { proActive }), 'stripe')
  assert.equal(planSource({ _id: 'a' }, NOW, { proActive }), null)
  assert.equal(planSource({ _id: 'a', isAnonymous: true, education: verified() }, NOW, { proActive }), null)
  assert.equal(planSource({ _id: 'a', isDisabled: true, education: verified() }, NOW, { proActive }), null)
  assert.equal(planSource(null, NOW), null)
})

test('the old flags give nothing: isEducationCertified and a team\'s isEducationInstitution are never read', () => {
  const old = { _id: 'a', isEducationCertified: true, requestingEducationCertification: true, orgId: 'school' }
  assert.equal(planSource(old, NOW, { proActive }), null)
  assert.equal(legacyEducationWord(old.education, NOW), 'none')
  for (const path of ['web/app/imports/api/education/entitlement.mjs', 'web/app/server/metering/education.mjs', 'web/app/server/metering/meteor.js', 'web/app/server/metering/pool.mjs', 'web/app/server/business-billing.mjs', 'web/app/server/instance/account-summary.mjs', 'enterprise/server/live/entitlement.mjs']) {
    assert.doesNotMatch(read(path), /isEducationCertified|isEducationInstitution/, path)
  }
})

test('the old API word stays for MCP 0.8.1 clients: certified while on, requested while pending or in review', () => {
  assert.equal(legacyEducationWord(verified(), NOW), 'certified')
  assert.equal(legacyEducationWord(verified({ status: 'pending' }), NOW), 'requested')
  assert.equal(legacyEducationWord(verified({ status: 'review' }), NOW), 'requested')
  assert.equal(legacyEducationWord(verified({ expiresAt: NOW - 30 * DAY_MS }), NOW), 'none', 'lapsed')
  assert.equal(legacyEducationWord(undefined, NOW), 'none')
})

test('what a person and their agent see: never the address or its hash', () => {
  const summary = educatorSummary(verified(), NOW)
  assert.deepEqual(summary, {
    status: 'verified', active: true, track: 'k12', domain: 'dadeschools.net', source: 'email-link',
    verifiedOn: new Date(NOW - 10 * DAY_MS).toISOString(), renewsBy: new Date(NOW + 355 * DAY_MS).toISOString(), inGrace: false,
  })
  assert.doesNotMatch(JSON.stringify(summary), /emailHash|"h"/)
  assert.equal(educatorSummary(verified({ expiresAt: NOW - 30 * DAY_MS }), NOW).status, 'lapsed', 'verified but past its grace reads lapsed')
  assert.equal(educatorSummary(null, NOW).status, 'none')
})

test('the education settings: Pro\'s amounts by default (null), the administrator\'s when set, checked', () => {
  assert.deepEqual({ ...resolveMetering().education }, { ...DEFAULT_EDUCATION })
  assert.equal(DEFAULT_METERING.education, DEFAULT_EDUCATION)
  assert.equal(DEFAULT_EDUCATION.creditCostMicrosPerMonth, null)
  assert.equal(DEFAULT_EDUCATION.perPersonMicrosPerDay, null)
  assert.equal(DEFAULT_EDUCATION.renewDays, 365)
  assert.equal(DEFAULT_EDUCATION.graceDays, 14)
  const settings = resolveMetering({ deploy: { proRequiredFrom: 'now' } })
  assert.equal(creditsForEducation(settings), settings, 'null: exactly Pro\'s settings, so a change to Pro carries over')
  const raisedPro = resolveMetering({ deploy: { proRequiredFrom: 'now', creditCostMicrosPerMonth: 5_000_000 } })
  assert.equal(creditsForEducation(raisedPro).free.aiMicrosPerMonth, sizeCredits(5_000_000).aiMicrosPerMonth)
  const own = resolveMetering({ deploy: { proRequiredFrom: 'now', education: { creditCostMicrosPerMonth: 2_000_000, perPersonMicrosPerDay: 250_000 } } })
  const theirs = creditsForEducation(own)
  assert.equal(theirs.free.aiMicrosPerMonth, sizeCredits(2_000_000).aiMicrosPerMonth)
  assert.equal(theirs.free.voiceMinutesPerMonth, sizeCredits(2_000_000).voiceMinutesPerMonth)
  assert.equal(theirs.free.perPersonMicrosPerDay, 250_000)
  assert.equal(own.free.perPersonMicrosPerDay, DEFAULT_METERING.free.perPersonMicrosPerDay, 'Pro\'s own day is untouched')
  // a wrong deploy value stops the start; a wrong stored value is left out
  for (const bad of [{ renewDays: 5 }, { on: 'yes' }, { graceDays: 1.5 }, { surprise: 1 }, 'on']) {
    assert.throws(() => resolveMetering({ deploy: { education: bad } }), /education/, JSON.stringify(bad))
  }
  assert.equal(resolveEducation({ stored: { renewDays: 5, perDomainPerDay: 40 } }).renewDays, 365)
  assert.equal(resolveEducation({ stored: { renewDays: 5, perDomainPerDay: 40 } }).perDomainPerDay, 40)
  assert.equal(educationOn(resolveMetering({ stored: { education: { on: false } } })), false)
  assert.equal(educationOn({}), true)
})

test('the meter: an educator is included and exempt, the whole month, and the hold knows', () => {
  const settings = resolveMetering({ deploy: { proRequiredFrom: 'now' } })
  const person = { id: 'teacher', anonymous: false, emailVerified: true, freeStopped: false, included: true, pro: true, proPastDue: false, creditShare: 1, education: true }
  const decision = route({ kind: 'ai', person, usage: {}, wallets: {}, global: {}, estimateMicros: 1000, settings, now: NOW })
  assert.equal(decision.ok, true)
  assert.equal(decision.route, 'free')
  assert.equal(decision.pro, true, 'not paused by the shared budget, like Pro')
  assert.equal(decision.education, true, 'the hold sizes the month from the education settings (meter-core.mjs)')
  const someone = route({ kind: 'ai', person: { ...person, education: undefined, included: false, pro: false }, usage: {}, wallets: {}, global: {}, estimateMicros: 1000, settings, now: NOW })
  assert.equal(someone.ok, false)
  // the wiring
  const meter = read('web/app/server/metering/meteor.js')
  assert.match(meter, /export const educatorNow = \(user, settings, now = Date\.now\(\)\) => Boolean\(user\) && educationOn\(settings\)/)
  assert.match(meter, /planSource\(user, now, \{ proActive, graceDays: settings\?\.education\?\.graceDays \}\) === 'education'/)
  assert.match(meter, /included: educator \|\| proIncluded\(user\.pro, now, settings\)/)
  assert.match(meter, /pro: educator \|\| proExempt\(user\.pro, now, settings\)/)
  assert.match(meter, /creditShare: educator \? 1 : proCreditShare/)
  assert.match(meter, /educatorNow\(user, settings, now\) \? creditsForEducation\(settings\) : settings/)
  assert.match(meter, /userFields = \{ fields: \{[^}]*education: 1/)
  assert.doesNotMatch(meter, /settings: pool \? creditsForPool\(settings, pool\) : settings/, 'every summary uses the person\'s own settings')
  assert.match(read('web/app/server/metering/meter-core.mjs'), /decision\.education \? creditsForEducation\(settings\)/)
})

test('an educator is never a Business seat and never draws on the team pool', () => {
  const org = { _id: 'school', business: { status: 'active', members: 5, currentPeriodEnd: NOW + 30 * DAY_MS } }
  const teacher = { _id: 't', orgId: 'school', emails: [{ address: 't@x.edu', verified: true }], services: { password: { bcrypt: 'x' } }, education: verified() }
  assert.equal(teamPool({ user: teacher, org, now: NOW }), null)
  assert.equal(billableMember(teacher, { orgId: 'school', now: NOW }), false)
  const lapsed = { ...teacher, education: verified({ expiresAt: NOW - 30 * DAY_MS }) }
  assert.equal(billableMember(lapsed, { orgId: 'school', now: NOW }), true, 'lapsed: a seat again')
  assert.equal(billableMembers([teacher, lapsed], { orgId: 'school', now: NOW }), 1)
  assert.match(read('web/app/server/business-billing.mjs'), /'education\.status': 1, 'education\.expiresAt': 1/)
})

test('Live: an educator listens on their own month, Pro\'s unless set; paid Pro wins; a lapse asks to renew', () => {
  assert.ok(LIVE_PLANS.includes('education'))
  const user = { _id: 't', emails: [{ address: 't@x.edu', verified: true }], education: verified() }
  assert.deepEqual(liveAccess({ settings: cloud, user, now: NOW, cloud: true }), { on: true, plan: 'education', pool: null })
  assert.equal(liveAccess({ settings: cloud, user: { ...user, pro: livePro }, now: NOW, cloud: true }).plan, 'pro')
  assert.equal(liveAccess({ settings: cloud, user, now: NOW, cloud: true, educationOn: false }).on, false)
  const lapsed = liveAccess({ settings: cloud, user: { ...user, education: verified({ expiresAt: NOW - 30 * DAY_MS }) }, now: NOW, cloud: true })
  assert.deepEqual(lapsed, { on: false, code: 'needs-plan', educationLapsed: true })
  assert.match(liveMessage('needs-plan', { cloud: true, educationLapsed: true }), /renew/i)
  assert.doesNotMatch(liveMessage('needs-plan', { cloud: true, educationLapsed: true }), /upgrade/i)
  assert.equal(liveMessage('allowance-used', { cloud: true, plan: 'education' }), liveWords({ cloud: true }).educationUsed)
  const config = liveConfig({})
  assert.equal(config.allowances.educationMinutesPerMonth, null)
  assert.equal(LIVE_DEFAULTS.allowances.educationMinutesPerMonth, null)
  const access = { on: true, plan: 'education', pool: null }
  assert.deepEqual(allowanceFor({ access, userId: 't', config, now: NOW }), { metered: true, plan: 'education', key: 'live:user:t:2026-12', cap: config.allowances.proMinutesPerMonth, personKey: null })
  const own = liveConfig({ live: { allowances: { educationMinutesPerMonth: 120 } } })
  assert.equal(allowanceFor({ access, userId: 't', config: own, now: NOW }).cap, 120)
})

test('checkout refuses an educator with its own words; refusals offer their own key only, never a payment', () => {
  assert.match(PRO_COPY.education, /nothing to pay/)
  const pro = read('web/app/server/methods/pro.js')
  // the rule the Credits page and the checkout share (pro/buy-rule.mjs), given the server's own answer on who is an educator
  assert.equal(proBuyRefusal({ onSale: true, educator: true }), 'pro-education')
  assert.equal(proBuyRefusal({ onSale: true, educator: false }), null)
  assert.match(pro, /proBuyRefusal\(\{[^\n]*educator: Boolean\(educatorNow\(user, settings, Date\.now\(\)\)\) \}\)/)
  assert.match(pro, /'pro-education': PRO_COPY\.education/)
  const base = { proState: null, proAvailable: true, topUpsAvailable: true, ownKeysAvailable: true }
  const flags = educatorFlags(base)
  assert.deepEqual(flags, { ...base, proAvailable: false, topUpsAvailable: false, educator: true })
  const summary = { emailVerified: true, ...flags }
  for (const code of ['ai-today', 'ai-month', 'calls-month', 'pro', 'pro-calls']) {
    assert.equal(payRoute({ code, summary }).action, 'own-key', code)
  }
  assert.equal(payRoute({ code: 'ai-today', summary: { ...summary, ownKeysAvailable: false } }).action, 'help', 'no own keys here: the contact form, never a card')
  assert.deepEqual(agentLimitOffers({ pay: { action: 'own-key' }, flags }), ['own-key'])
  const details = usedUpDetails({ pay: { action: 'own-key' }, flags, origin: 'https://app.slatebox.com' })
  assert.deepEqual(details.next.map((step) => step.offer), ['own-key'])
  assert.match(read('web/app/server/metering/meteor.js'), /return educatorNow\(user, settings, Date\.now\(\)\) \? educatorFlags\(flags\) : flags/)
})

test('the account: an educator object, and no pay or top-up link for an educator', async () => {
  const people = {
    teacher: { _id: 'teacher', emails: [{ address: 'ms.lee@example.org', verified: true }], education: verified() },
    payer: { _id: 'payer', emails: [{ address: 'p@example.org', verified: true }] },
  }
  const accounts = createAccounts({
    settings: { public: { env: 'prod' }, metering: { enabled: true } },
    origin: 'https://app.slatebox.com',
    findUser: async (id) => people[id],
    findOrganization: async () => null,
    listClaims: async () => [],
    canGenerate: async () => true,
    educator: async (user) => user._id === 'teacher',
    now: () => NOW,
  })
  const teacher = await accounts.summary({ kind: 'agent', userId: 'teacher', tokenId: 't1', tokenName: 'Agent', scopes: new Set() })
  assert.equal(teacher.education, 'certified')
  assert.equal(teacher.educator.active, true)
  assert.equal(teacher.educator.allowance, 'pro')
  assert.equal(teacher.educator.track, 'k12')
  assert.equal(teacher.links.pay, undefined)
  assert.equal(teacher.links.topUp, undefined)
  assert.equal(teacher.links.credits, 'https://app.slatebox.com/profile?tab=credits', 'their own key is set there')
  assert.equal(teacher.links.education, 'https://app.slatebox.com/profile?tab=education')
  assert.doesNotMatch(JSON.stringify(teacher), /emailHash/)
  const payer = await accounts.summary({ kind: 'person', userId: 'payer' })
  assert.equal(payer.educator.active, false)
  assert.ok(payer.links.pay)
  assert.ok(payer.links.topUp)
})
