// Meteor glue for the meter: settings, counters, own keys, the call tick, alerts and the
// methods people and admins use. The rules live in the pure modules next to this file.
import { Meteor } from 'meteor/meteor'
import { Random } from 'meteor/random'
import { Email } from 'meteor/email'
import { check, Match } from 'meteor/check'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import { DDP } from 'meteor/ddp-client'
import fetch from 'node-fetch'
import CONSTANTS from '../../imports/api/common/constants'
import {
  AIAudit, Audit, HuddleCalls, MeterEvents, MeterHolds, MeterTotals, Messages, Organizations, Permissions, ProviderKeys, SystemSettings, WalletLedger, Wallets,
} from '../../imports/api/common/models'
import { currentAIAction, installMeter } from './context.mjs'
import { auditContext, viaOf } from '../audit/recorder.mjs'
import { COPY, HOLDS, allowanceSummary, budgetLevel, creditsForShare, dayKey, fullUseMicros, meteringEnabled, monthKey, proCreditsInWords, proNeeded, proSwitchValue, refundableCents, resolveMetering, route } from './policy.mjs'
import { WAITING_WORDS, routeWithPlans } from './waiting-plans.mjs'
import { proPaused } from '../../imports/api/pro/buy-rule.mjs'
import { proActive, proCreditShare, proExempt, proIncluded, proOnSale, proPastDue, proSummary } from '../pro-billing.mjs'
import { creditsForEducation, educationOn, educatorFlags } from './education.mjs'
import { planSource } from '../../imports/api/education/entitlement.mjs'
import { staffModeLapsed } from '../../imports/api/education/staff-mode.mjs'
import { ESTIMATES, callCostMicros, configurePrices } from './prices.mjs'
import { recordUsage } from './record.mjs'
import { absorbedAlerts, givenBackAlert } from './absorbed.mjs'
import { emptyWallet, spendableMicros } from './ledger.mjs'
import { createMeter } from './meter-core.mjs'
import { guardFilter } from './holds.mjs'
import { METER_RATE_LIMITS, ddpRule } from './limits.mjs'
import { noteDdpRefusals } from '../limit-refusals.mjs'
import { addressBucket, bucketDdpLimits, connectionAddress, isProxyAddress } from './client-address.mjs'
import { placeOf, sweepAddressCounters } from './address-store-meteor'
import { assertPublicHost, checkOwnEndpoint, ownEndpointAgent } from './own-endpoint.mjs'
import { NOT_AVAILABLE, describeKey, keyDocument, loadMasterKey, open as openKey, PROVIDERS } from './vault.mjs'
import { minutesLeftFor, roomRequest, takeOut, tick, transcriptionAllowed } from './calls.mjs'
import { runM1, runM2, runM4 } from './migrations.mjs'
import { GUEST_FEATURES, allowanceTried, allowanceUsage } from './allowance.mjs'
import { AGENT_FEATURES, AGENT_FIELD, agentAddressKey, agentAllowanceSummary, agentPaidOnWords, agentTier, agentUsage, checkAgentAllowance, giveBackAgentHold } from './agent-allowance.mjs'
import { BEAT_MS, createHoldLeases, sweepDeadHolds } from './hold-leases.mjs'
import { createRefundRows, finishRefunds } from './refunds.mjs'
import { giveBackOpen } from './open-charges.mjs'
import { createBills } from './when-made.mjs'
import { growthPrompt, growthStep } from '../growth/meteor.js'
import { aiSettings, auxCredential } from '../methods/ai/ai-settings'
import { dailyClient } from '../methods/huddle-provider.mjs'
import { canReadComments, findSlate } from '../common/slate-access'
import { TOP_UP_AMOUNTS, cardFeeMode } from '../../imports/api/billing/top-up.mjs'
import { countsAgentLimit, payAlso, refusalPay, usedUpDetails } from './refusal-pay.mjs'
import { isInstanceAdmin } from '../permissions'
import { cloudOn, paymentsOn } from '../cloud-lock-meteor'
import { creditsForPool, inPool, poolMonthKey, teamPool } from './pool.mjs'
import { MEMBER_FIELDS, billableMembers } from '../business-billing.mjs'
import { emailLogoUrl } from '../email/setup'
import { meterAlert } from '../email/templates.mjs'
import { alertMessageId, deliverAlert } from '../admin-alerts.mjs'
import { asMemberOf, memberSelector, ownsTeam } from '../teams/memberships.mjs'
import { seatTeams, slateTeamWords, tokenWords } from './paying-team.mjs'
import { payerOf } from './paying-team-meteor.js'
import { CANVAS_ASK_METER } from './canvas-ask.mjs'
import { onSlates } from '../teams/working-on.mjs'
import { requireNamedTeam } from '../teams/named-team-meteor'
import { STAFF_ALERT_STAGES, STAFF_ALERT_TEXT, isStaff, staffAlertStage, staffCapValue, staffDomainsValue, staffMonthKey } from './staff.mjs'
import { emailsOfUser, noKeyProblem, ownAddressProblem, pastedSecretProblem } from '/imports/api/common/pasted-secret.mjs'
import { keyBoxProblem } from './key-box-meteor.js'
import { isProbe, probeAllowanceState } from './probe.mjs'
import { departedHolds } from '../roster/departed-meteor.js'

// Decided once at startup: a Cloud server without metering.enabled stops here (policy.mjs), and
// the meter runs only on Slatebox Cloud by its signed Cloud key (cloud-lock.mjs): a self-hosted
// server has none, whatever metering.enabled says.
const METERED = meteringEnabled(Meteor.settings, { cloud: cloudOn() })
// Own AI and call keys work on every server (own-keys.mjs): a request one of them serves is the
// person's or team's to pay, never Slatebox's credits, and needs no Pro. They are offered where the
// vault has its master key (vault.mjs: without it no key can be sealed) and no administrator turned
// own AI off (the server's ownProviders, ai-settings-core.mjs), read with the meter's settings.
const master = loadMasterKey(process.env)
const VAULT = Boolean(master)
async function ownKeysOn() {
  if (!VAULT) return false
  const server = await aiSettings.serverState().catch(() => null)
  return server?.ownProviders === true
}
// The operator's prices (settings.metering.prices) join the table once; a wrong entry stops the start.
configurePrices(Meteor.settings)
// The deploy settings' Pro switch and credit size (metering.proRequiredFrom: 'now' on Slatebox
// Cloud, left out on self-host; metering.creditCostMicrosPerMonth): a wrong value stops the start.
resolveMetering({ deploy: Meteor.settings.metering, ownKeys: VAULT })
export const meterOn = () => METERED
// The browser shows included amounts, Slatebox Pro, balances and own keys only where a meter runs.
Meteor.settings.public.metered = meterOn()
// whether keys can be saved here at all; whether they are on now is the meter summary's ownKeysAvailable
Meteor.settings.public.ownKeys = VAULT

// The card Manage shows, read by methods/pro.js (registered there, so this file does not import it).
let proCardReader = null
export const setProCardReader = reader => { proCardReader = reader }

// ---------- settings ----------
let cached = null
export async function meterSettings() {
  if (cached && cached.until > Date.now()) return cached.value
  const stored = await SystemSettings.findOneAsync({ _id: 'metering' }) || {}
  const value = resolveMetering({ stored, deploy: Meteor.settings.metering, ownKeys: await ownKeysOn() })
  cached = { value, until: Date.now() + 15000 }
  return value
}
const forgetSettings = () => { cached = null }
const ownKeysAvailable = async () => (await meterSettings()).ownKeys

// ---------- reads ----------
// pool: a Business team's pool (pool.mjs): the month is the team's counter, the day stays the person's.
// same: { feature, of }, an allowance's use taken for the thing asked for now (allowance.mjs allowanceUsage)
export async function usageFor(userId, now, pool = null, same = null) {
  const monthId = pool?.id ? poolMonthKey(pool.id, now) : `user:${userId}:${monthKey(now)}`
  const dayId = `user:${userId}:${dayKey(now)}`
  const rows = await MeterTotals.find({ _id: { $in: [monthId, dayId] } }).fetchAsync()
  const month = rows.find(r => r._id === monthId) || {}
  const day = rows.find(r => r._id === dayId) || {}
  // amounts set aside by requests still running count as used
  return {
    aiActionsToday: day.aiActions || 0, freeMicrosToday: (day.freeMicros || 0) + (day.heldMicros || 0),
    aiMicrosMonth: (month.aiMicros || 0) + (month.heldAiMicros || 0), voiceMinutesMonth: month.voiceMinutes || 0, videoMinutesMonth: month.videoMinutes || 0,
    // the personalization allowance's uses today (UTC), by feature (allowance.mjs)
    allowanceToday: allowanceUsage(day, same), allowanceTried: allowanceTried(day, same),
    // the free agent allowance today: uses and spend (agent-allowance.mjs)
    agentToday: agentUsage(day),
  }
}

export async function globalTotals(now) {
  const rows = await MeterTotals.find({ _id: { $in: [`global:${monthKey(now)}`, `global:${dayKey(now)}`] } }).fetchAsync()
  return {
    monthFreeMicros: rows.find(r => r._id === `global:${monthKey(now)}`)?.freeMicros || 0,
    todayFreeMicros: rows.find(r => r._id === `global:${dayKey(now)}`)?.freeMicros || 0,
  }
}

/** All Slatebox staff's agent spend this month, with what running requests set aside (staff.mjs). */
export async function staffMonthMicros(now) {
  const row = await MeterTotals.findOneAsync({ _id: staffMonthKey(monthKey(now)) }, { fields: { staffMicros: 1, heldStaffMicros: 1 } })
  return (row?.staffMicros || 0) + (row?.heldStaffMicros || 0)
}

export async function walletState(walletId, now, settings) {
  const wallet = await Wallets.findOneAsync({ _id: walletId }) || { ...emptyWallet(), _id: walletId }
  const since = now - settings.topUp.holdHours * 3600_000
  const topups = await WalletLedger.find({ walletId, type: 'topup', created: { $gt: since } }, { fields: { amountMicros: 1, created: 1 } }).fetchAsync()
  return { ...wallet, recentTopUpMicros: topups.reduce((s, t) => s + t.amountMicros, 0), topups }
}

// Daily keys by owner; for AI, the person's own choice for this feature (ai-settings-core.mjs): a
// connection of theirs or their team's is paid by them, anything else by Slatebox's meter.
async function keyAvailability(ownerType, ownerId, aiScope, on) {
  if (!ownerId || !on) return {}
  const ai = aiScope === (ownerType === 'user' ? 'me' : 'team')
  const docs = await ProviderKeys.find({ ownerType, ownerId, provider: 'daily' }, { fields: { cipher: 0 } }).fetchAsync()
  return { ai, daily: docs.some(d => !d.lastError) }
}

async function ownAIScope(user, kind, feature) {
  if (!user || user.isAnonymous || kind !== 'ai') return null
  const choice = await aiSettings.resolveFor({ userId: user._id, feature }).catch(() => null)
  return choice?.own && !choice.error ? choice.scope : null
}

// The platform administrator claim, which belongs to no team.
function isUberMensch(userId) {
  return isInstanceAdmin(userId)
}

// Slatebox Pro for the admin page: people by status and interval.
async function proCounts() {
  const rows = await Meteor.users.rawCollection().aggregate([
    { $match: { 'pro.subscriptionId': { $type: 'string' } } },
    { $group: { _id: { status: '$pro.status', interval: '$pro.interval' }, count: { $sum: 1 } } },
  ]).toArray()
  const sum = test => rows.filter(r => test(r._id)).reduce((s, r) => s + r.count, 0)
  return {
    activeMonthly: sum(k => k.status === 'active' && k.interval === 'month'),
    activeYearly: sum(k => k.status === 'active' && k.interval === 'year'),
    pastDue: sum(k => k.status === 'past_due' || k.status === 'unpaid'),
  }
}

async function isTeamAdmin(user) {
  if (!user?.orgId) return false
  return Boolean(await Permissions.findOneAsync({ userId: user._id, orgId: user.orgId, claimId: CONSTANTS.claims.admin._id })) && !(await departedHolds.heldTeam(user._id, user.orgId))
}

// ---------- refusals carry the pay sheet's action (design §3.4) ----------
// What pay-route reads about this person, from the same facts meter.summary uses. teamAdmin is read
// only when a team balance was the payer.
async function refusalFlags(user, details = {}) {
  // payments run only on Slatebox Cloud by its Cloud key, with a Stripe key (cloud-lock.mjs)
  const sold = paymentsOn()
  const settings = await meterSettings()
  const flags = {
    proState: user && !user.isAnonymous ? proSummary(user.pro, Date.now()) : null,
    proAvailable: sold && proOnSale(settings),
    topUpsAvailable: sold,
    ownKeysAvailable: settings.ownKeys,
    // the pay sheet tops up the team they are in now, so it is offered only where that team is the one that pays here
    ...(details.wallet === 'team' && { teamAdmin: (await payerOf(user)).orgId === (user?.orgId || null) && await isTeamAdmin(user) }),
  }
  // a verified teacher or staff member is offered their own key past the allowance, never a payment (education.mjs)
  return educatorNow(user, settings, Date.now()) ? educatorFlags(flags) : flags
}

// The pay sheet's action for a refusal of this person, and the flags it was worked out from (read once).
async function payAndFlags(user, code, details = {}) {
  const flags = await refusalFlags(user, details).catch(() => ({}))
  const pay = refusalPay({ code, details, user, flags })
  // A guest signs in first: nothing is offered beside it.
  const also = user && !user.isAnonymous ? payAlso(pay, flags) : null
  return { pay: also ? { ...pay, also } : pay, flags }
}

/** The pay sheet's action for a refusal of this person: { action, wallet } (refusal-pay.mjs). */
export async function payFor(user, code, details = {}) {
  return (await payAndFlags(user, code, details)).pay
}

// Through which door the refused call came: the page ('app'), or an agent's (a token over the API, exec, MCP).
function refusedVia() {
  const context = auditContext()
  return viaOf(context?.principal, context) === 'app' ? 'app' : 'agent'
}

/**
 * A meter refusal as the error a method throws: Meteor.Error(code, message, { pay }). When a free allowance is used up
 * (details.allowance 'used-up'), it also says so (allowance, and which: limit 'agent' or 'personal') and carries the next
 * step as links (next, refusal-pay.mjs usedUpDetails), so an agent that called over the API, exec or MCP can give its
 * person the same way on the chat shows. The free agent requests used up are the paid funnel's agent-limit moment,
 * counted shown here, by door: the page, or an agent (growth-funnel prompt-agent-shown).
 */
export async function refusalError(user, code, message, details = {}) {
  const { pay, flags } = await payAndFlags(user, code, details)
  if (details.allowance !== 'used-up') return new Meteor.Error(code, message, { pay })
  const out = usedUpDetails({ pay, guest: !user || user.isAnonymous === true, flags, limit: details.limit, origin: Meteor.absoluteUrl('') })
  if (countsAgentLimit(out) && user?._id) growthPrompt(user._id, 'agent-limit', 'shown', null, refusedVia())
  return new Meteor.Error(code, message, out)
}

/** When a verified educator's free Pro needs renewing (ISO date), or null. */
export const educationRenewsBy = (user) => {
  const at = user?.education?.expiresAt
  const ms = at instanceof Date ? at.getTime() : Number(at)
  return Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : null
}
// A verified teacher or staff member, now, with no paid Pro (paid Pro wins; the two never add up):
// free Slatebox Pro for education (entitlement.mjs planSource), where the education plan is on.
// Staff educator mode counts only while the account still has its verified @slatebox.com primary address
// (staff-mode.mjs staffModeLapsed; checked here, at use, as well as turned off by server/education/meteor.js).
export const educatorNow = (user, settings, now = Date.now()) => Boolean(user) && educationOn(settings)
  && !staffModeLapsed(user)
  && planSource(user, now, { proActive, graceDays: settings?.education?.graceDays }) === 'education'

// included: the month's amount is theirs (Slatebox Pro where Pro is needed, everyone where it is
// not: self-host); pro: live Pro, so the shared budget's stages do not apply (policy.mjs route).
// A verified educator is included and exempt the same way, with the whole month (creditShare 1).
// The TEST probe allowance (probe.mjs): on only with settings.metering.testProbeAllowance on the TEST
// deployment (public.env 'test'); never on PROD or self-host, whatever the flag says.
const PROBES = probeAllowanceState(Meteor.settings, process.env.ROOT_URL)
if (PROBES.refused) console.warn(`[meter] settings metering.testProbeAllowance is ignored here (${PROBES.refused}): it applies only on TEST`)
else if (PROBES.on) console.log(`[meter] TEST probe allowance on: probe.invalid accounts count as confirmed members`)

const personOf = (user, settings, now = Date.now(), pool = null) => {
  if (!user) return null
  const educator = educatorNow(user, settings, now)
  // a TEST probe counts as a member who confirmed their email (no mail reaches probe.invalid)
  const probe = isProbe(user, PROBES.on)
  return inPool({
    id: user._id, anonymous: Boolean(user.isAnonymous), emailVerified: probe || Boolean(user.emails?.[0]?.verified),
    ...(probe && { probe: true }),
    freeStopped: user.freeStopped === true,
    included: educator || proIncluded(user.pro, now, settings),
    pro: educator || proExempt(user.pro, now, settings),
    proPastDue: !educator && proPastDue(user.pro),
    ...(!educator && proPaused(proSummary(user.pro, now)) && { proPaused: true }),
    // the month Pro starts in (or ends in, once it will not renew) gives only its share of credits
    creditShare: educator ? 1 : proCreditShare(user.pro, now, settings),
    ...(educator && { education: true }),
    // Slatebox staff (staff.mjs): read from this user document on every metered call, so a primary email
    // that is changed, removed or no longer verified ends it at once. An administrator's stop still holds.
    ...(isStaff(user, settings?.staffDomains) && user.freeStopped !== true && { staff: true }),
  }, pool)
}
/**
 * Who a person is to the public course caps (imports/api/common/learn/public-course-caps.mjs publicCourseTier):
 * { anonymous, emailVerified, pro (live Pro, a Business team's pool or education), ownKey (their own agent connection
 * answers the public course builder, where own keys are on) }, or null with no person.
 */
export async function courseCapsPersonFor(user, feature = 'course-public-build', now = Date.now()) {
  if (!user) return null
  const settings = await meterSettings()
  const pool = await seatFor(user, now)
  const person = personOf(user, settings, now, pool)
  const scope = settings.ownKeys === true ? await ownAIScope(user, 'ai', feature) : null
  return { anonymous: person.anonymous, emailVerified: person.emailVerified, pro: person.pro === true || Boolean(pool), ownKey: Boolean(scope), ...(person.proPaused && { proPaused: true }) }
}

/** Whether free Slatebox Pro for education is this person's now, by the meter's own settings (account.get, checkout). */
export async function educatorFor(user) {
  if (!user || user.isAnonymous || !meterOn()) return false
  return educatorNow(user, await meterSettings(), Date.now())
}

// The meter's settings for this person's month: their team's pool, or an educator's (education.mjs), else as they are.
const meterSettingsFor = (user, settings, now, pool) => {
  if (pool) return creditsForPool(settings, pool)
  return educatorNow(user, settings, now) ? creditsForEducation(settings) : settings
}
/** The meter's settings with this person's allowances for this month (their creditShare, their team's pool, or an educator's). */
export const settingsForUser = (user, settings, now = Date.now(), pool = null) => {
  if (pool || educatorNow(user, settings, now)) return meterSettingsFor(user, settings, now, pool)
  return creditsForShare(settings, user ? proCreditShare(user.pro, now, settings) : 1)
}
export const userFields = { fields: { isAnonymous: 1, emails: 1, orgId: 1, profile: 1, freeStopped: 1, pro: 1, education: 1, accountHold: 1, isOrgOwner: 1, teams: 1, isDisabled: 1, classroom: 1 } }

// Slatebox Business's shared pool (pool.mjs): the team and how many members it pays for, read
// per request (one document); the joined members of a staff-written contract are counted at most
// once a minute per team.
const memberCounts = new Map()
async function joinedMembers(orgId, now) {
  const hit = memberCounts.get(orgId)
  if (hit && hit.until > now) return hit.count
  // by membership (server/teams): a member's switch between their teams never changes the count
  const users = await Meteor.users.rawCollection().find(memberSelector(orgId), { projection: MEMBER_FIELDS }).toArray()
  const count = billableMembers(users)
  memberCounts.set(orgId, { count, until: now + 60_000 })
  return count
}
/** The Business pool of the team in user.orgId, or null (pool.mjs teamPool). */
export async function poolFor(user, now = Date.now()) {
  if (!user || user.isAnonymous || !user.orgId) return null
  return poolIn(user, await Organizations.findOneAsync({ _id: user.orgId }, { fields: { business: 1 } }), now)
}
async function poolIn(user, org, now) {
  if (!teamPool({ user, org, members: 1, now })) return null
  const paid = Number.isInteger(org.business.members) && org.business.members > 0
  return teamPool({ user, org, members: paid ? 1 : await joinedMembers(org._id, now), now })
}
/**
 * The Business pools this person has a seat in, the one to draw on first (paying-team.mjs seatTeams): the team that pays
 * here, the one the page shows, then as they joined them. A seat is theirs whichever team they are looking at.
 */
export async function seatPools(account, { orgId = null, here = null } = {}, now = Date.now()) {
  if (!account || account.isAnonymous) return []
  const teams = seatTeams(account, { orgId, here })
  if (!teams.length) return []
  const orgs = await Organizations.find({ _id: { $in: teams } }, { fields: { business: 1 } }).fetchAsync()
  const pools = []
  for (const team of teams) {
    const pool = await poolIn(asMemberOf(account, team), orgs.find((org) => org._id === team), now)
    if (pool) pools.push(pool)
  }
  return pools
}
/** The first of them for the request that is running, or null. */
export async function seatFor(user, now = Date.now()) {
  if (!user || user.isAnonymous) return null
  const paid = await payerOf(user)
  return (await seatPools(paid.account, paid, now))[0] ?? null
}

// Everything route() needs for one person and one kind of use.
// allowanceTaken: the personalization allowance's hold was refused (meter-core.mjs), so it is not offered again.
// planPaid: a paid plan's own feature (policy.mjs PLAN_PAID_FEATURES), set only by the server code that checked the plan.
// The team that may pay is the one the request is for (paying-team.mjs), never simply the current one.
// call: a call that is running asks only what it began on, until it ends: its pool, or the balance that pays for its minutes
// (recordCallMinutes charges that one, whatever has become of its slate or of its starter's teams since).
export async function routeFor({ user: account, kind, feature, estimateMicros, minutes, running, countsAsDraft, allowanceTaken = null, shortMicros, planPaid = false, inside = false, joined = false, sameUse = null, call = null, now = Date.now() }) {
  const settings = await meterSettings()
  const paid = await payerOf(account)
  // the account as the paying team sees it: every read of user.orgId below is that team
  const { user } = paid
  const aiScope = await ownAIScope(user, kind, feature)
  const seats = call ? [] : await seatPools(paid.account, paid, now)
  const onBalance = call?.route === 'balance' ? call.payer : null
  const payTeam = onBalance?.type === 'org' ? onBalance.id : user?.orgId || null
  const pools = call ? [call.pool ?? null] : [...seats]
  // where the team they are looking at gives them no seat, a used-up pool elsewhere leaves them what everybody has free
  if (!call && pools.length && !seats.some((one) => one.id === paid.here)) pools.push(null)
  const [global, personalKeys, teamKeys, personal, team] = await Promise.all([
    globalTotals(now),
    user && !user.accountHold ? keyAvailability('user', user._id, aiScope, settings.ownKeys) : {},
    // a team's connection waits only for the owner who set it up, never for a member
    user?.orgId && !(user.accountHold && ownsTeam(user, user.orgId)) ? keyAvailability('org', user.orgId, aiScope, settings.ownKeys) : {},
    user ? walletState('user:' + user._id, now, settings) : null,
    payTeam ? walletState('org:' + payTeam, now, settings) : null,
  ])
  const usageOn = async (pool) => ({
    ...(user ? await usageFor(user._id, now, pool, sameUse && { feature, of: sameUse }) : {}),
    // a staff account's requests are bounded by all staff's spend this month (staff.mjs)
    ...(user && isStaff(user, settings.staffDomains) && { staffMonthMicros: await staffMonthMicros(now) }),
  })
  // (nobody stays null, whatever is added: a person is somebody with an account)
  const personOn = (pool, only) => { const person = personOf(user, settings, now, pool); return person && { ...person, ...only } }
  const asked = (pool, usage, wallets, only = {}) => ({
    kind, person: personOn(pool, only), teamId: payTeam, keys: call ? {} : { personal: personalKeys, team: teamKeys },
    usage, wallets, global, estimateMicros, minutes, running, countsAsDraft, feature, settings: meterSettingsFor(user, settings, now, pool), now,
    allowanceTaken, planPaid: planPaid === true, inside, joined,
  })
  const decideOn = (...on) => route(asked(...on))
  let pool = pools[0] ?? null
  let usage = await usageOn(pool)
  // a seat in more than one Business team: what is used up in one passes on to the next, before any balance is asked
  for (const one of pools.length > 1 ? pools : []) {
    const used = one === pool ? usage : await usageOn(one)
    const alone = decideOn(one, used, {})
    if (!alone.ok || alone.fellBackToVoice) continue
    pool = one
    usage = used
    break
  }
  const wallets = { personal: onBalance?.type === 'org' ? null : personal, team: onBalance?.type === 'user' ? null : team }
  // (a call on a balance: that balance or nothing, though its starter has something included left; refused, it reads as ever)
  const onIt = onBalance ? decideOn(pool, usage, wallets, { included: false }) : null
  // refused only because the person's infographics planned and not used hold what is left: said so (waiting-plans.mjs)
  const decision = onIt?.ok ? onIt : await routeWithPlans(asked(pool, usage, wallets), () => bills.waitingOf(user._id).catch(() => []), { day: dayKey(now), month: monthKey(now), shortMicros })
  if (!call && !decision.ok && paid.slateTeam && PAID_BY_BALANCE.has(decision.code) && decision.message !== WAITING_WORDS) decision.message = `${decision.message} ${await whyNotTheirs(user, paid, team)}`
  const { orgId, here, slateTeam, why } = paid
  return { decision, settings, usage, global, wallets, paid: { orgId, here, ...(slateTeam && { slateTeam, why }) } }
}
// The refusals a balance would have paid for: on a slate of another team of theirs than the open one, they read whose.
const PAID_BY_BALANCE = new Set(['pro', 'pro-calls', 'pro-images', 'pro-voice', 'pro-past-due', 'ai-today', 'ai-month', 'ai-paused', 'calls-today', 'calls-month', 'calls-paused', 'video-stage', 'balance', 'frozen'])
async function whyNotTheirs(user, { slateTeam, why }, wallet) {
  const name = (await Organizations.findOneAsync({ _id: slateTeam }, { fields: { name: 1 } }))?.name || 'another team of yours'
  return why === 'token' ? tokenWords(name) : slateTeamWords(name, wallet, await isTeamAdmin(user))
}

// The decrypted key for a byok action. Kept in memory for the request only. For AI it is the
// person's chosen connection for the feature (req.js resolves it again per request, per feature).
export async function credentialsFor(keyOwner, family, feature, userId) {
  if (family === 'ai') {
    const choice = await aiSettings.resolveFor({ userId, feature })
    if (choice?.own && !choice.error) return { provider: 'connection', ref: choice.ref }
    throw new Meteor.Error('own-key', choice?.error || 'Your own AI could not be used. Check your AI settings.')
  }
  for (const provider of ['daily']) {
    // the cipher is needed here and never leaves the server
    const doc = await ProviderKeys.findOneAsync({ /* vault-read */ ownerType: keyOwner.type, ownerId: keyOwner.id, provider })
    if (!doc) continue
    try {
      const secret = openKey({ master, owner: { ownerType: doc.ownerType, ownerId: doc.ownerId, provider }, cipher: doc.cipher })
      ProviderKeys.updateAsync({ _id: doc._id }, { $set: { lastUsedAt: Date.now() } }).catch(() => {})
      return { provider, apiKey: secret }
    } catch (error) {
      await ProviderKeys.updateAsync({ _id: doc._id }, { $set: { lastError: 'This key could not be read. Add it again.' } })
    }
  }
  throw new Meteor.Error('own-key', 'Your own key could not be used. Add it again in your profile.')
}

// ---------- writes ----------
// what each running free agent request holds, by request (hold-leases.mjs): a few short-lived documents
const holdLeases = createHoldLeases({ coll: () => MeterHolds.rawCollection(), newId: () => Random.id() })
// infographics are charged only when one was made (when-made.mjs): their bills, in the same collection
let billMadeCheck = async () => false
/** What says whether a slate holds what was being put there when its server stopped (infographics/kept.mjs onSlate). */
export const checkMadeWith = check => { billMadeCheck = check }
const BILL_ROWS = { holds: MeterHolds, counters: MeterTotals, wallets: Wallets, events: MeterEvents, ledger: WalletLedger }
export const bills = createBills({
  coll: name => BILL_ROWS[name].rawCollection(), newId: () => Random.id(), insertEvent: event => usageIo.insertEvent(event),
  madeCheck: landing => billMadeCheck(landing), onSettled: () => { checkAlerts(Date.now()).catch(error => console.error('meter alert check failed', error.message)) },
})
const usageIo = {
  leases: holdLeases,
  async insertEvent(event) {
    try {
      await MeterEvents.rawCollection().insertOne({ _id: Random.id(), ...event })
      return true
    } catch (error) {
      if (error?.code === 11000) return false
      throw error
    }
  },
  async inc(key, fields) {
    await MeterTotals.rawCollection().updateOne({ _id: key }, { $inc: fields, $set: { updated: Date.now() } }, { upsert: true })
  },
  // holds.mjs: counters are created on first use; wallets never are
  async get(store, key) {
    return (store === 'wallets' ? Wallets : MeterTotals).rawCollection().findOne({ _id: key })
  },
  async incIf(store, key, inc, guards, now = Date.now()) {
    const raw = (store === 'wallets' ? Wallets : MeterTotals).rawCollection()
    if (store === 'counters') {
      await raw.updateOne({ _id: key }, { $setOnInsert: { created: now } }, { upsert: true }).catch(error => { if (error?.code !== 11000) throw error })
    }
    const result = await raw.updateOne({ _id: key, ...guardFilter(guards) }, { $inc: inc, $set: { updated: now, heldAt: now } })
    return result.modifiedCount === 1
  },
  async add(store, key, fields, now = Date.now()) {
    await (store === 'wallets' ? Wallets : MeterTotals).rawCollection().updateOne({ _id: key }, { $inc: fields, $set: { updated: now } }, { upsert: store === 'counters' })
  },
  // the balance's own writes, and a charge taken back, once, and finished whatever stops half way (refunds.mjs)
  ...createRefundRows({ coll: name => BILL_ROWS[name].rawCollection() }),
  later: (fn, ms) => { setTimeout(() => { fn().catch(error => console.error('[meter] a refund could not be tried again', error.message)) }, ms).unref() },
}

// The meter's writes for Slatebox Cloud Connect's 'connect' route (enterprise/server/connect-hub/meter.mjs):
// the same counters, wallets and events every other route uses.
export const meterIo = usageIo

export async function recordCallMinutes(call, charge, now) {
  const settings = await meterSettings()
  const out = await recordUsage(usageIo, {
    ref: charge.ref, payer: call.payer, actorId: call.starterId, kind: charge.kind, route: call.route, feature: 'call',
    model: null, units: charge.participantMinutes, costMicros: callCostMicros(charge.kind, charge.participantMinutes), now, settings,
    pro: call.pro === true, pool: call.pool ?? null,
  })
  if (call.route === 'free' && call.pro !== true) checkAlerts(now).catch(error => console.error('meter alert check failed', error.message))
  return out
}

// ---------- alerts ----------
// admin-alerts.mjs: a notification for each administrator; a keyed alert (the same key within a day)
// bumps the one it raised instead of adding another, and is emailed only the first time.
// Through the Meteor collection, so an open bell updates at once.
const messagesIo = {
  async updateOne(filter, modifier, { upsert = false } = {}) {
    if (upsert) {
      const out = await Messages.upsertAsync(filter, modifier)
      // Meteor names insertedId when the upsert made the document; where a driver leaves it out, the
      // document made by this call is the one with a count of 1 since this moment
      let made = Boolean(out?.insertedId)
      if (!made) {
        const doc = await Messages.findOneAsync({ _id: filter._id }, { fields: { repeats: 1, firstAt: 1 } })
        made = doc?.repeats === 1 && doc?.firstAt === modifier.$setOnInsert?.firstAt
      }
      return { modifiedCount: made ? 0 : (out?.numberAffected || 0), upsertedCount: made ? 1 : 0 }
    }
    return { modifiedCount: await Messages.updateAsync(filter, modifier) }
  },
  insertOne: doc => Messages.insertAsync(doc),
}
const alertIo = {
  async admins() {
    const rows = await Permissions.find({ claimId: CONSTANTS.claims.uberMensch._id }, { fields: { userId: 1 } }).fetchAsync()
    return rows.map(row => row.userId)
  },
  messages: messagesIo,
  insertId: () => Random.id(),
  kinds: { system: CONSTANTS.messageTypes.system, link: CONSTANTS.messageActionTypes.link },
  // no administrator to hold the notification: the email itself is kept to once a window per key
  async firstInWindow(key, now, windowMs) {
    const _id = 'alert-mail:' + alertMessageId(key, 'none')
    const raw = SystemSettings.rawCollection()
    const restarted = await raw.updateOne({ _id, at: { $lt: now - windowMs } }, { $set: { at: now } })
    if (restarted.modifiedCount) return true
    const made = await raw.updateOne({ _id }, { $setOnInsert: { at: now } }, { upsert: true }).catch(error => (error?.code === 11000 ? {} : Promise.reject(error)))
    return Boolean(made.upsertedCount)
  },
}

// mail({ text, details, adminUrl, logoUrl }): its email's words (templates.mjs meterAlert); to: an address of its own
async function sendAlert(input, now, { mail: words = meterAlert, to: own = null } = {}) {
  const { alert, fresh } = await deliverAlert(alertIo, input, now)
  if (!fresh) return
  const settings = await meterSettings()
  const to = own || Meteor.settings.metering?.alertEmail || settings.alertEmail
  if (to && (process.env.MAIL_URL || Meteor.settings.packages?.email?.service)) {
    const origin = String(Meteor.settings.public?.baseUrl || Meteor.absoluteUrl()).replace(/\/+$/, '')
    const mail = words({ text: alert.text, details: alert.details, adminUrl: `${origin}${alert.url || '/admin'}`, logoUrl: emailLogoUrl() })
    await Email.sendAsync({ from: Meteor.settings.mailFrom || 'no-reply@slatebox.com', to, subject: mail.subject, text: mail.text, html: mail.html }).catch(() => {})
  }
}
// input: text, or { key, text, details, url } (admin-alerts.mjs alertOf)
export const alert = input => sendAlert(input, Date.now())
/** An alert whose email has words, and may have an address, of its own (slate-reports/meteor.js). */
export const alertAs = (input, options) => sendAlert(input, Date.now(), options)
/** The bell alone, for these people (a class's teachers): the same key within a day bumps the one it raised. */
export const tellPeople = (userIds, input) => deliverAlert({ ...alertIo, admins: async () => userIds }, input, Date.now())

async function once(key) {
  const result = await SystemSettings.rawCollection().updateOne({ _id: key }, { $setOnInsert: { created: Date.now() } }, { upsert: true })
  return Boolean(result.upsertedCount)
}

let lastAlertCheck = 0
const STAGE_TEXT = {
  50: 'Half of this month\'s shared budget is spent.',
  70: 'Shared budget at 70%: new free video calls now start as voice.',
  90: 'Shared budget at 90%: free AI is down to 10 drafts a day.',
  100: 'Shared budget at 100%: new free calls are paused. Pro credits are not paused.',
  110: 'Shared budget at 110%: free AI is paused. This is the hard ceiling for free use; Pro credits are not paused.',
}
export async function checkAlerts(now) {
  if (now - lastAlertCheck < 60_000) return
  lastAlertCheck = now
  const settings = await meterSettings()
  // failed provider attempts absorbed today: at half their ceiling and at it (absorbed.mjs), once each a day
  const absorbedToday = await MeterTotals.findOneAsync({ _id: `global:${dayKey(now)}` }, { fields: { absorbedMicros: 1, givenBackMicros: 1, unmadeMicros: 1, picturesUnmadeMicros: 1 } })
  await absorbedAlerts({ absorbedMicros: absorbedToday?.absorbedMicros || 0, dailyMicros: settings.absorbed?.dailyMicros, day: dayKey(now), once, send: (text) => sendAlert(text, now) })
  await givenBackAlert({ givenBackMicros: absorbedToday?.givenBackMicros || 0, unmadeMicros: absorbedToday?.unmadeMicros || 0, picturesUnmadeMicros: absorbedToday?.picturesUnmadeMicros || 0, dailyMicros: settings.absorbed?.dailyMicros, day: dayKey(now), once, send: (text) => sendAlert(text, now) })
  // give-backs of yesterday that a stopping server left unfinished: counted in the log, once
  const yesterday = dayKey(now - 86_400_000)
  const left = await MeterTotals.findOneAsync({ _id: `global:${yesterday}`, givenBackOpen: { $gt: 0 } }, { fields: { givenBackOpen: 1 } })
  if (left && await once(`log:given-back-open:${yesterday}`)) console.warn('[meter] give-backs left unfinished', JSON.stringify({ day: yesterday, count: left.givenBackOpen }))
  const global = await globalTotals(now)
  const { percent, dailyCeilingHit } = budgetLevel({ ...global, budget: { ...settings.budget, hold: null } })
  for (const stage of [50, 70, 90, 100, 110]) {
    if (percent >= stage && await once(`alert:${stage}:${monthKey(now)}`)) await sendAlert(STAGE_TEXT[stage], now)
  }
  if (dailyCeilingHit && await once(`alert:daily:${dayKey(now)}`)) {
    await sendAlert('Today\'s free spend reached the daily ceiling. Free calls pause until midnight UTC.', now)
  }
  const days = []
  for (let i = 1; i <= 7; i++) days.push(`global:${dayKey(now - i * 86_400_000)}`)
  const past = await MeterTotals.find({ _id: { $in: days } }).fetchAsync()
  if (past.length >= 3) {
    const average = past.reduce((s, r) => s + (r.freeMicros || 0), 0) / 7
    if (average > 0 && global.todayFreeMicros > settings.budget.spikeFactor * average && await once(`alert:spike:${dayKey(now)}`)) {
      await sendAlert('Today\'s free spend is more than twice the 7-day average.', now)
    }
  }
}

// Slatebox staff's monthly safety cap (staff.mjs): a log line and an administrator's alert at 80% and at 100%,
// once each a month. The log line is what the launch watch greps for ('[meter] staff cap').
// reached: a staff request was just refused at the cap (what is left is less than one request), so 100% is said
// even when the spend itself stopped just under it.
let lastStaffCheck = 0
export async function checkStaffAlerts(now, { reached = false } = {}) {
  if (!reached && now - lastStaffCheck < 60_000) return
  if (!reached) lastStaffCheck = now
  const settings = await meterSettings()
  const row = await MeterTotals.findOneAsync({ _id: staffMonthKey(monthKey(now)) }, { fields: { staffMicros: 1 } })
  const spent = row?.staffMicros || 0
  const stage = reached ? 100 : staffAlertStage(spent, settings.staffMonthlyCapMicros)
  for (const at of STAFF_ALERT_STAGES) {
    if (stage >= at && await once(`alert:staff:${at}:${monthKey(now)}`)) {
      console.warn(`[meter] staff cap ${at}% ${monthKey(now)} spent ${spent} of ${settings.staffMonthlyCapMicros} micros`)
      await sendAlert({ key: `staff-cap:${at}:${monthKey(now)}`, text: STAFF_ALERT_TEXT[at], url: '/admin/ai?tab=staff' }, now)
    }
  }
}

// The calling connection's real address (set by onConnection below), for the guest route's
// count per address. The cluster's own address (the ingress, when no forwarded address is read) stands
// for everyone, so it is not counted (limits.mjs).
// The caller's network address (a method's connection), or null when not known, a proxy's or an agent's.
// Exported for the public course caps (server/learn/public-caps-meteor.js): guests are counted per address.
export function callerAddress() {
  // eslint-disable-next-line no-underscore-dangle
  const connection = DDP._CurrentMethodInvocation.get()?.connection?.clientAddress
  // A call with a token (over /api/v1, exec or MCP) often comes from an agent vendor's servers, the same few for all
  // of its customers: counted as one place, they would share one household's allowance. It has no address here.
  const context = auditContext()
  const address = connection || (context?.via === 'app' && context.address) || null
  return address && !isProxyAddress(address) ? address : null
}

// ---------- the AI meter ----------
// The rules are in meter-core.mjs and holds.mjs; this supplies Mongo and the route lookup.
installMeter(createMeter({
  enabled: meterOn,
  io: usageIo,
  bills,
  settings: meterSettings,
  placeOf: (address, at) => placeOf(addressBucket(address), at),
  newId: () => Random.id(),
  // who was refused is read again here, so the refusal carries the pay sheet's action for them
  makeError: (code, message, { userId, wallet, allowance, limit, paused } = {}) => (async () => {
    if (code === 'staff-cap') checkStaffAlerts(Date.now(), { reached: true }).catch(error => console.error('meter staff alert check failed', error.message))
    const user = userId ? await Meteor.users.findOneAsync(userId, userFields) : null
    const error = await refusalError(user, code, message, { ...(wallet && { wallet }), ...(allowance === 'used-up' && { allowance, limit }) })
    // (new designs paused for today: the page offers its ready-made ones, design/ready-for.mjs designsPaused)
    return paused ? new Meteor.Error(code, message, { ...error.details, paused }) : error
  })(),
  async decide(opts) {
    const userId = opts.userId ?? Meteor.userId()
    const user = userId && await Meteor.users.findOneAsync(userId, userFields)
    const { decision, paid } = await routeFor({ user, kind: opts.kind, feature: opts.feature, estimateMicros: opts.estimateMicros, countsAsDraft: opts.countsAsDraft, allowanceTaken: opts.allowanceTaken ?? null, shortMicros: opts.shortMicros, planPaid: opts.planPaid === true, inside: opts.inside === true, joined: opts.joined === true, sameUse: opts.sameUse ?? null })
    return { decision, userId: user?._id ?? null, address: callerAddress(), paidTeam: paid }
  },
  credentials: (keyOwner, feature, userId) => credentialsFor(keyOwner, 'ai', feature, userId),
  // a free agent request was taken (agent-allowance.mjs): the growth funnel's side steps, once per account
  onAgentAllowance({ userId, left }) {
    if (!userId) return
    growthStep(userId, 'agent')
    if (left <= 0) growthStep(userId, 'agent-limit')
  },
  onSpend({ route: spentOn, now }) {
    // the personalization allowance and the paid plans' own features count in the shared budget too (record.mjs)
    // and failed attempts Slatebox absorbs (absorbed.mjs): their own day's ceiling alerts
    if (spentOn === 'free' || spentOn === 'allowance' || spentOn === 'plan' || spentOn === 'absorbed') checkAlerts(now).catch(error => console.error('meter alert check failed', error.message))
    // Slatebox staff: their own monthly safety cap's alerts (staff.mjs)
    if (spentOn === 'staff') checkStaffAlerts(now).catch(error => console.error('meter staff alert check failed', error.message))
  },
}))

// The features a guest may ask for at all, each within its own allowance (the meter decides how many).
const guestMayAsk = feature => GUEST_FEATURES.includes(feature) || AGENT_FEATURES.includes(feature)

// Whether this person can start an AI request now (used to offer AI drafting at all).
export async function canStartAI(user, feature = 'workshop', { sameUse = null } = {}) {
  if (!user) return false
  // A guest uses the agent only through the guest allowance (the start page's interview and its build) and the
  // free agent allowance (agent-allowance.mjs AGENT_FEATURES), and only where the meter runs: with no meter there
  // is no allowance to bound it, so a guest saves the account first.
  if (user.isAnonymous && (!guestMayAsk(feature) || !meterOn())) return false
  if (!meterOn()) {
    // A server with no meter uses its operator's provider. Self-hosted operators opt in to workshop AI;
    // a person (or team) who connected their own AI may use it there too.
    if (Meteor.settings.public.env !== 'selfhost' || Meteor.settings.selfHosted?.workshopAI === true) return true
    const choice = await aiSettings.resolveFor({ userId: user._id, feature }).catch(() => null)
    return Boolean(choice?.connection && !choice.error)
  }
  // inside a running action the route is already decided
  if (currentAIAction()) return true
  const { decision } = await precheck(user, feature, sameUse)
  return decision.ok
}

// The route before a request starts, as the meter will take it: the free agent allowance is not given to a
// guest or an unconfirmed member whose network address is not known (meter-core.mjs), so it is not offered.
async function precheck(user, feature, sameUse = null) {
  const estimateMicros = ESTIMATES[feature] ?? ESTIMATES.workshop
  const first = await routeFor({ user, kind: 'ai', feature, estimateMicros, sameUse })
  const agent = first.decision.ok && first.decision.route === 'allowance' && first.decision.allowance?.agent === true
  if (agent && first.decision.allowance.tier !== 'member' && !callerAddress()) return routeFor({ user, kind: 'ai', feature, estimateMicros, allowanceTaken: 'no-address' })
  return first
}

// Why this person cannot start an AI request now, in the meter's own words ({ code, message }),
// or null when they can. A conversation shows this message as it is.
// sameUse: what it is for, where a use of today may have been taken for it already (context.mjs runAIAction).
export async function aiRefusal(user, feature = 'workshop', { sameUse = null } = {}) {
  if (await canStartAI(user, feature, { sameUse })) return null
  if (!user || (user.isAnonymous && (!guestMayAsk(feature) || !meterOn()))) return { code: 'guest', message: COPY.guestAI }
  if (!meterOn()) return null
  const { decision } = await precheck(user, feature, sameUse)
  // a free allowance used up: the same next step the thrown refusal carries (refusalError); every caller passes all of
  // it on (refusal-pay.mjs aiRefusalErrorArgs, aiRefusalDetails)
  if (!decision.ok && decision.allowance === 'used-up') {
    const { details } = await refusalError(user, decision.code, decision.message, { allowance: 'used-up', limit: decision.limit })
    return { code: decision.code, message: decision.message, ...details }
  }
  return decision.ok ? null : { code: decision.code, message: decision.message, pay: await payFor(user, decision.code) }
}

// What is included this month for this person (Pro credits, or the amount everyone has where
// Pro is not needed), in the meter's plain numbers (no key labels, no wallet internals):
// GET /api/v1/me reads it as `ai.included`. Null with no meter or for a guest.
export async function includedThisMonth(user) {
  if (!user || user.isAnonymous || !meterOn()) return null
  const now = Date.now()
  const settings = await meterSettings()
  const pool = await seatFor(user, now)
  const [usage, global] = await Promise.all([usageFor(user._id, now, pool), globalTotals(now)])
  const personal = await walletState('user:' + user._id, now, settings)
  const team = user.orgId ? await walletState('org:' + user.orgId, now, settings) : null
  const { keys: _keys, ...included } = allowanceSummary({ person: personOf(user, settings, now, pool), usage, wallets: { personal, team }, global, settings: meterSettingsFor(user, settings, now, pool), now, teamId: user.orgId })
  return included
}

// The free agent allowance for this person today, as the meter will serve it (meter.agentAllowance, and GET
// /api/v1/me `ai.agentAllowance` for their agent): { tier, perDay, left, low, words, ... }, or null with no meter or
// for anyone with the included amount. A token's call counts the address it calls from, as its requests would.
export async function agentAllowanceFor(user) {
  if (!user || !meterOn()) return null
  const now = Date.now()
  const settings = await meterSettings()
  const [usage, global] = await Promise.all([usageFor(user._id, now), globalTotals(now)])
  return agentAllowanceToday({ person: personOf(user, settings, now), usage, global, settings, now })
}

// This person's Slatebox Pro (GET /api/v1/me `ai.pro`), or null without one or with no meter.
export function proSummaryFor(user, now = Date.now()) {
  if (!user || user.isAnonymous || !meterOn()) return null
  return proSummary(user.pro, now)
}

// ---------- own keys ----------
const OWN_KEYS_OFF = 'This server uses the AI its administrator set up. Own keys are turned off.'
// teamId: for a team's keys, the team the page shows (teams/named-team.mjs)
async function keyOwnerFor(user, owner, write, teamId) {
  if (!user || user.isAnonymous) throw new Meteor.Error('sign-in', 'Sign in to manage your own keys.')
  if (owner === 'team') {
    if (write) requireNamedTeam(user.orgId, teamId, { here: true })
    if (!user.orgId) throw new Meteor.Error('team', 'You are not in a team.')
    if (write && !await isTeamAdmin(user)) throw new Meteor.Error('team-admin', 'Only a team admin can change team keys.')
    return { ownerType: 'org', ownerId: user.orgId }
  }
  return { ownerType: 'user', ownerId: user._id }
}

async function validateKey(provider, secret, baseUrl) {
  // One cheap read, in production only. Tests and local runs use stubs.
  if (Meteor.settings.public.env !== 'prod') return null
  try {
    const res = provider === 'daily'
      ? await fetch('https://api.daily.co/v1/rooms?limit=1', { headers: { Authorization: 'Bearer ' + secret } })
      : provider === 'deepinfra'
        ? await fetch('https://api.deepinfra.com/v1/openai/models', { headers: { Authorization: 'Bearer ' + secret } })
        : await fetch(baseUrl.replace(/\/+$/, '') + '/models', { redirect: 'error', agent: ownEndpointAgent(), headers: secret ? { Authorization: 'Bearer ' + secret } : {} })
    if (res.status === 401 || res.status === 403) return 'The provider did not accept this key.'
    if (!res.ok) return 'The provider could not be reached to check this key. It is saved; try a request.'
    return null
  } catch {
    return 'The provider could not be reached to check this key. It is saved; try a request.'
  }
}

async function listKeys(ownerType, ownerId) {
  if (!ownerId) return []
  // the keys saved here; named AI connections belong to the AI settings (ai.get)
  return (await ProviderKeys.find({ ownerType, ownerId, name: { $exists: false } }, { fields: { cipher: 0 } }).fetchAsync()).map(describeKey)
}

Meteor.methods(onSlates({
  // The free agent allowance for this person (a guest too), today: { tier, perDay, left, words }, or null
  // with no meter, or for anyone with the included amount (Pro credits). Its first argument, if any, is the slate
  // they are on, whose team may pay for what comes past it.
  async 'meter.agentAllowance'() {
    return agentAllowanceFor(await Meteor.userAsync())
  },
}))

Meteor.methods({
  async 'keys.list'() {
    const user = await Meteor.userAsync()
    const on = await ownKeysAvailable()
    if (!user || user.isAnonymous || !on) return { available: on, personal: [], team: [], canEditTeam: false }
    return {
      available: true,
      personal: await listKeys('user', user._id),
      team: await listKeys('org', user.orgId),
      canEditTeam: await isTeamAdmin(user),
    }
  },
  async 'keys.save'(input) {
    check(input, { owner: Match.OneOf('me', 'team'), teamId: Match.Maybe(String), provider: String, key: Match.Maybe(String), baseUrl: Match.Maybe(String), model: Match.Maybe(String) })
    if (!VAULT) throw new Meteor.Error('unavailable', NOT_AVAILABLE)
    if (!await ownKeysAvailable()) throw new Meteor.Error('own-keys-off', OWN_KEYS_OFF)
    if (!PROVIDERS.includes(input.provider)) throw new Meteor.Error('invalid-key', 'Choose DeepInfra, your own model or Daily.')
    const user = await Meteor.userAsync()
    const owner = await keyOwnerFor(user, input.owner, true, input.teamId)
    const secret = (input.key || '').trim()
    if (/[\r\n]/.test(secret) || secret.length > 400) throw new Meteor.Error('invalid-key', 'Paste the key on one line.')
    // never a sign-in a browser filled in (2026-12-06), checked before the key is tried with the provider
    const pasted = pastedSecretProblem(secret, { label: 'key', emails: emailsOfUser(user) })
    if (pasted) throw new Meteor.Error('invalid-key', pasted)
    const noKey = noKeyProblem(secret, input.provider)
    if (noKey) throw new Meteor.Error('invalid-key', noKey)
    let baseUrl, model
    if (input.provider === 'openai-compatible') {
      // a person's endpoint: public https only, and its name must not resolve to a private address
      try {
        baseUrl = checkOwnEndpoint(input.baseUrl || '')
        await assertPublicHost(baseUrl)
      } catch (error) {
        throw new Meteor.Error('invalid-key', error.reason || 'Enter the public address of your model, starting with https://')
      }
      model = (input.model || '').trim()
      if (!model || model.length > 200) throw new Meteor.Error('invalid-key', 'Enter the model name your endpoint serves.')
      const noModel = ownAddressProblem(model, { label: 'model name', emails: emailsOfUser(user) })
      if (noModel) throw new Meteor.Error('invalid-key', noModel)
    } else if (!secret) {
      throw new Meteor.Error('invalid-key', 'Paste the whole key.')
    }
    // the last look before the key is kept or tried: not this person's own password (key-box.mjs)
    const signIn = await keyBoxProblem(await Meteor.users.findOneAsync({ _id: user._id }, { fields: { 'services.password': 1 } }), input.key)
    if (signIn) throw new Meteor.Error('invalid-key', signIn)
    const now = Date.now()
    const doc = keyDocument({ master, owner: { ...owner, provider: input.provider }, plaintext: secret, baseUrl, model, now })
    doc.lastError = await validateKey(input.provider, secret, baseUrl)
    // one unnamed key per provider: a second save replaces the first in place (a replacement with
    // a new _id is refused by MongoDB, so the id is set only when the key is new)
    await ProviderKeys.rawCollection().updateOne({ ownerType: owner.ownerType, ownerId: owner.ownerId, provider: input.provider, name: { $exists: false } }, { $set: doc, $setOnInsert: { _id: Random.id() } }, { upsert: true })
    await Audit.insertAsync({ type: 'own-key-saved', userId: user._id, ownerType: owner.ownerType, ownerId: owner.ownerId, provider: input.provider, created: now })
    return describeKey(doc)
  },
  async 'keys.remove'(input) {
    check(input, { owner: Match.OneOf('me', 'team'), teamId: Match.Maybe(String), provider: String })
    const user = await Meteor.userAsync()
    const owner = await keyOwnerFor(user, input.owner, true, input.teamId)
    await ProviderKeys.removeAsync({ ownerType: owner.ownerType, ownerId: owner.ownerId, provider: input.provider, name: { $exists: false } })
    await Audit.insertAsync({ type: 'own-key-removed', userId: user._id, ownerType: owner.ownerType, ownerId: owner.ownerId, provider: input.provider, created: Date.now() })
    return true
  },

  // What the person has left this month, in plain numbers.
  async 'meter.summary'() {
    // a read: the pay sheet asks for it as it opens, and the payment session asked for just after
    // must not wait behind it (this connection's methods run one at a time otherwise)
    this.unblock()
    const user = await Meteor.userAsync()
    if (!user || user.isAnonymous) return null
    if (!meterOn()) return { metered: false }
    const now = Date.now()
    const settings = await meterSettings()
    const pool = await seatFor(user, now)
    const [usage, global] = await Promise.all([usageFor(user._id, now, pool), globalTotals(now)])
    const personal = await walletState('user:' + user._id, now, settings)
    const team = user.orgId ? await walletState('org:' + user.orgId, now, settings) : null
    const keys = settings.ownKeys ? await listKeys('user', user._id) : []
    const label = family => keys.find(k => family === 'daily' ? k.provider === 'daily' : k.provider !== 'daily')?.label ?? null
    const educator = educatorNow(user, settings, now)
    return {
      metered: true,
      // the team the team's figures are about (null: none): what the page sends back with a top-up or a refund
      teamId: user.orgId || null,
      // a verified teacher or staff member: Pro's amounts free, their own key past them, never a payment
      ...(educator && { education: true }),
      // Slatebox staff: agent use is not metered like a customer's (staff.mjs)
      ...(personOf(user, settings, now, pool)?.staff && { staff: true }),
      ...allowanceSummary({ person: personOf(user, settings, now, pool), usage, wallets: { personal, team }, global, settings: meterSettingsFor(user, settings, now, pool), now, teamId: user.orgId, keys: { ai: label('ai'), daily: label('daily') } }),
      // the free agent allowance today (agent-allowance.mjs): null for anyone with the included amount
      agentAllowance: await agentAllowanceToday({ person: personOf(user, settings, now, pool), usage, global, settings, now }),
      firstTopUp: !personal.firstTopUpAt,
      refundableCents: refundableCents(personal),
      ...(team && { teamFirstTopUp: !team.firstTopUpAt, teamAdmin: await isTeamAdmin(user), teamRefundableCents: refundableCents(team) }),
      frozen: Boolean(personal.frozen),
      // own AI and call keys: optional, free to use, and they spend no Slatebox credits (own-keys.mjs)
      ownKeysAvailable: settings.ownKeys,
      // a verified educator has Pro free and pays for nothing (education.mjs educatorFlags): no top-ups, no Get Pro
      topUpsAvailable: paymentsOn() && !educator,
      marginPercent: settings.marginPercent,
      emailVerified: Boolean(user.emails?.[0]?.verified),
      // Slatebox Pro: what the person holds, and whether it can be bought here
      proState: proSummary(user.pro, now),
      // on sale where Pro is needed (pro-billing.mjs proOnSale: 'now' on Cloud), where payments are configured
      proAvailable: paymentsOn() && proOnSale(settings) && !educator,
      // Slatebox Business (a team plan) stays on offer to an educator: their team may want seats
      businessAvailable: paymentsOn() && proOnSale(settings),
      ...(educator && { educationRenewsBy: educationRenewsBy(user) }),
      // the subscription looks out of date (a missed webhook): the profile asks pro.refresh
      proStale: Boolean(user.pro?.subscriptionId && ['active', 'trialing'].includes(user.pro.status) && now > (user.pro.currentPeriodEnd || 0)),
      // the pay sheet (design §3.2): whether it takes payments here (public.stripe.inApp, computed at
      // startup), the top-up amounts and card-fee setting, and Manage's state. users.pro stays unpublished.
      inApp: Meteor.settings.public.stripe?.inApp === true,
      topUpAmounts: TOP_UP_AMOUNTS,
      topUpCardFee: cardFeeMode(settings.topUp),
      proRenews: Boolean(user.pro?.subscriptionId && proSummary(user.pro, now)?.renewsOn),
      // a payment that waits for the person (3DS): Manage shows "Confirm your card"
      proActionNeeded: Boolean(user.pro?.actionNeeded?.invoiceId),
      // a switch to monthly waiting for the renewal (a schedule): "Monthly from … · Keep yearly"
      proPending: user.pro?.scheduleId && user.pro.currentPeriodEnd ? { interval: 'month', from: new Date(user.pro.currentPeriodEnd).toISOString() } : null,
      // a switch to yearly that was never confirmed and expired, in the last week
      proSwitchExpired: Boolean(user.pro?.switchExpiredAt && now - user.pro.switchExpiredAt < 7 * 86_400_000),
      // brand, last four and expiry of Pro's card (read on demand, 10 minutes in memory)
      proCard: user.pro?.subscriptionId && proCardReader ? await proCardReader(user) : null,
    }
  },

  async 'meter.adminSummary'() {
    if (!await isUberMensch(Meteor.userId())) throw new Meteor.Error('denied', 'Only an administrator can see the free budget.')
    const now = Date.now()
    const settings = await meterSettings()
    const month = monthKey(now)
    const totals = await MeterTotals.findOneAsync({ _id: 'global:' + month }) || {}
    const global = await globalTotals(now)
    const { level, percent } = budgetLevel({ ...global, budget: settings.budget })
    const days = []
    for (let i = 1; i <= 7; i++) days.push(`global:${dayKey(now - i * 86_400_000)}`)
    const past = await MeterTotals.find({ _id: { $in: days } }).fetchAsync()
    const raw = MeterEvents.rawCollection()
    const [top, routes] = await Promise.all([
      // the top spenders of Slatebox's money: the included amount and the personalization allowance, so an
      // account that farms the allowance is found here and stopped (freeStopped, which the allowance respects)
      raw.aggregate([{ $match: { month, route: { $in: ['free', 'allowance'] } } }, { $group: { _id: '$payerId', micros: { $sum: '$costMicros' } } }, { $sort: { micros: -1 } }, { $limit: 20 }]).toArray(),
      raw.aggregate([{ $match: { month } }, { $group: { _id: '$route', events: { $sum: 1 }, charge: { $sum: '$chargeMicros' } } }]).toArray(),
    ])
    const people = await Meteor.users.find({ _id: { $in: top.map(t => t._id) } }, { fields: { emails: 1, freeStopped: 1 } }).fetchAsync()
    const ledger = await WalletLedger.rawCollection().aggregate([
      { $match: { created: { $gte: Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), 1) }, type: { $in: ['topup', 'refund'] } } },
      { $group: { _id: '$type', micros: { $sum: '$amountMicros' }, count: { $sum: 1 } } },
    ]).toArray()
    const perDay = settings.free.aiActionsPerDay
    const atCapToday = await MeterTotals.find({ _id: { $regex: `^user:.*:${dayKey(now)}$` }, aiActions: { $gte: perDay } }).countAsync()
    const atCapMonth = await MeterTotals.find({ _id: { $regex: `^user:.*:${month}$` }, $or: [
      { aiMicros: { $gte: settings.free.aiMicrosPerMonth } }, { voiceMinutes: { $gte: settings.free.voiceMinutesPerMonth } }, { videoMinutes: { $gte: settings.free.videoMinutesPerMonth } },
    ] }).countAsync()
    const d = new Date(now)
    const daysInMonth = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()
    const elapsedDays = Math.max(1, (now - Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)) / 86_400_000)
    const allEvents = routes.filter(r => r._id !== 'absorbed').reduce((s, r) => s + r.events, 0)
    return {
      budgetMicros: settings.budget.monthlyMicros, hold: settings.budget.hold,
      spentMicros: global.monthFreeMicros, byKind: totals.freeByKind || {}, percent, level,
      // Pro credits spent this month: Slatebox's cost, outside the shared budget's stages
      proSpentMicros: totals.proMicros || 0, proByKind: totals.proByKind || {},
      // the personalization allowance this month: Slatebox's cost, inside the shared budget, by feature (allowance.mjs)
      allowanceSpentMicros: totals.allowanceMicros || 0, allowanceByFeature: totals.allowanceByFeature || {},
      // Slatebox staff's agent use this month (staff.mjs): Slatebox's cost, outside the shared budget and customer totals
      staffSpentMicros: totals.staffMicros || 0, staffMonthlyCapMicros: settings.staffMonthlyCapMicros, staffDomains: settings.staffDomains,
      // infographics that ended with nothing made this month: Slatebox paid, nobody was charged, inside the shared budget (when-made.mjs)
      unchargedMicros: totals.unchargedMicros || 0, nothingMade: settings.nothingMade,
      // failed provider attempts this month (a 5xx, a timeout, a dropped connection): Slatebox paid, nobody was
      // charged, outside the shared budget (record.mjs 'absorbed'), by kind and by the route the request ran on
      absorbedMicros: totals.absorbedMicros || 0, absorbedByKind: totals.absorbedByKind || {}, absorbedByRoute: totals.absorbedByRoute || {},
      personalAllowance: settings.personalAllowance,
      // the guest allowance (allowance.mjs): the start page's interview and its build, a day per guest and per address
      guestAllowance: settings.guestAllowance, guestAllowancePerAddress: settings.guestAllowancePerAddress,
      // the free agent allowance (agent-allowance.mjs): its settings and today's spend and uses
      agentAllowance: settings.agentAllowance, agentToday: await agentToday(now),
      todayMicros: global.todayFreeMicros, dailyCeilingMicros: Math.floor(settings.budget.monthlyMicros / settings.budget.dailyCeilingDivisor),
      sevenDayAverageMicros: Math.round(past.reduce((s, r) => s + (r.freeMicros || 0), 0) / 7),
      projectedMicros: Math.round(global.monthFreeMicros / elapsedDays * daysInMonth),
      atCapToday, atCapMonth,
      topPayers: top.map(t => {
        const person = people.find(p => p._id === t._id)
        return { userId: t._id, email: person?.emails?.[0]?.address ?? null, micros: t.micros, freeStopped: person?.freeStopped === true }
      }),
      ownKeyShare: allEvents ? (routes.find(r => r._id === 'byok')?.events || 0) / allEvents : 0,
      balanceSpendMicros: routes.find(r => r._id === 'balance')?.charge || 0,
      topUps: ledger.find(l => l._id === 'topup') || { micros: 0, count: 0 },
      refunds: ledger.find(l => l._id === 'refund') || { micros: 0, count: 0 },
      proRequiredFrom: settings.free.proRequiredFrom,
      proNeededNow: proNeeded(settings, now),
      pro: await proCounts(),
      // Pro credits: the provider cost they are sized to, and what full use costs
      creditCostMicros: settings.free.creditCostMicrosPerMonth,
      fullUseMicros: fullUseMicros(settings.free),
    }
  },

  // What Slatebox Pro brings here, for anyone, a guest included (whose meter.summary is null): the pay sheet's
  // "what you get" rows, from the meter's own numbers (the same credits meter.summary gives a member). Nothing about
  // the person. null with no meter, where Pro is not sold, or where payments are not taken.
  async 'meter.proOffer'() {
    if (!meterOn() || !paymentsOn()) return null
    const settings = await meterSettings()
    if (!proOnSale(settings)) return null
    return { credits: proCreditsInWords(settings.free) }
  },

  // Admin → AI control → Free agent allowance: its settings in force, where they come from, and today's spend.
  async 'meter.agentAllowanceAdmin'() {
    if (!await isUberMensch(Meteor.userId())) throw new Meteor.Error('denied', 'Only an administrator can see the free agent allowance.')
    if (!meterOn()) return { metered: false }
    const now = Date.now()
    const settings = await meterSettings()
    const stored = await SystemSettings.findOneAsync({ _id: 'metering' }, { fields: { agentAllowance: 1 } })
    return {
      metered: true, allowance: settings.agentAllowance, stored: stored?.agentAllowance || {},
      deploy: Meteor.settings.metering?.agentAllowance || {}, today: await agentToday(now), features: AGENT_FEATURES,
    }
  },

  // Changes the free agent allowance (stored in the meter's settings, which win over the deploy settings).
  // input: any of its keys, a whole number (0 turns that part off), or null to go back to the deploy value or the default.
  async 'meter.setAgentAllowance'(input) {
    check(input, Object)
    const userId = Meteor.userId()
    if (!await isUberMensch(userId)) throw new Meteor.Error('denied', 'Only an administrator can change the free agent allowance.')
    const set = {}, unset = {}
    for (const [key, value] of Object.entries(input)) {
      if (value === null) {
        checkAgentAllowance({ [key]: 0 })
        unset[`agentAllowance.${key}`] = ''
        continue
      }
      try { Object.assign(set, Object.fromEntries(Object.entries(checkAgentAllowance({ [key]: value }, 'agentAllowance')).map(([k, v]) => [`agentAllowance.${k}`, v]))) } catch (error) {
        throw new Meteor.Error('invalid', error.message.replace(/^settings /, ''))
      }
    }
    if (!Object.keys(set).length && !Object.keys(unset).length) return false
    await SystemSettings.rawCollection().updateOne({ _id: 'metering' }, { ...(Object.keys(set).length && { $set: set }), ...(Object.keys(unset).length && { $unset: unset }) }, { upsert: true })
    await Audit.insertAsync({ type: 'agent-allowance-changed', userId, change: { set, unset: Object.keys(unset) }, created: Date.now() })
    forgetSettings()
    return true
  },

  // Admin › AI control › Slatebox staff: the staff domains and monthly safety cap in force, where they come from, and this month's staff spend.
  async 'meter.staffAdmin'() {
    if (!await isUberMensch(Meteor.userId())) throw new Meteor.Error('denied', 'Only an administrator can see Slatebox staff metering.')
    if (!meterOn()) return { metered: false }
    const now = Date.now()
    const settings = await meterSettings()
    const stored = await SystemSettings.findOneAsync({ _id: 'metering' }, { fields: { staffDomains: 1, staffMonthlyCapMicros: 1 } }) || {}
    const row = await MeterTotals.findOneAsync({ _id: staffMonthKey(monthKey(now)) }) || {}
    return {
      metered: true, staffDomains: settings.staffDomains, staffMonthlyCapMicros: settings.staffMonthlyCapMicros,
      stored: { ...(stored.staffDomains !== undefined && { staffDomains: stored.staffDomains }), ...(stored.staffMonthlyCapMicros !== undefined && { staffMonthlyCapMicros: stored.staffMonthlyCapMicros }) },
      deploy: { staffDomains: Meteor.settings.metering?.staffDomains ?? null, staffMonthlyCapMicros: Meteor.settings.metering?.staffMonthlyCapMicros ?? null },
      month: monthKey(now), spentMicros: row.staffMicros || 0, heldMicros: row.heldStaffMicros || 0, byFeature: row.staffByFeature || {},
    }
  },

  // Changes the staff domains or the staff monthly safety cap (stored in the meter's settings, which win over the deploy
  // settings; read within 15 seconds, no deploy). input: staffDomains (a list of domains) and/or staffMonthlyCapMicros
  // (whole micro-dollars); null for either goes back to the deploy value or the default. Audited.
  async 'meter.setStaff'(input) {
    check(input, { staffDomains: Match.Optional(Match.OneOf(null, [String])), staffMonthlyCapMicros: Match.Optional(Match.OneOf(null, Match.Integer)) })
    const userId = Meteor.userId()
    if (!await isUberMensch(userId)) throw new Meteor.Error('denied', 'Only an administrator can change Slatebox staff metering.')
    const set = {}, unset = {}
    try {
      if (input.staffDomains === null) unset.staffDomains = ''
      else if (input.staffDomains !== undefined) set.staffDomains = staffDomainsValue(input.staffDomains, '')
      if (input.staffMonthlyCapMicros === null) unset.staffMonthlyCapMicros = ''
      else if (input.staffMonthlyCapMicros !== undefined) set.staffMonthlyCapMicros = staffCapValue(input.staffMonthlyCapMicros, '')
    } catch (error) {
      throw new Meteor.Error('invalid', error.message)
    }
    if (!Object.keys(set).length && !Object.keys(unset).length) return false
    await SystemSettings.rawCollection().updateOne({ _id: 'metering' }, { ...(Object.keys(set).length && { $set: set }), ...(Object.keys(unset).length && { $unset: unset }) }, { upsert: true })
    await Audit.insertAsync({ type: 'staff-metering-changed', userId, change: { set, unset: Object.keys(unset) }, created: Date.now() })
    forgetSettings()
    return true
  },

  // Stops (or allows again) one account's included amount (free or Pro credits): for accounts that look made to drain the budget.
  async 'meter.setFreeStopped'(input) {
    check(input, { userId: String, stopped: Boolean })
    const adminId = Meteor.userId()
    if (!await isUberMensch(adminId)) throw new Meteor.Error('denied', 'Only an administrator can change free use.')
    const changed = await Meteor.users.updateAsync({ _id: input.userId }, input.stopped ? { $set: { freeStopped: true } } : { $unset: { freeStopped: '' } })
    if (!changed) throw new Meteor.Error('not-found', 'That account was not found.')
    await Audit.insertAsync({ type: input.stopped ? 'free-use-stopped' : 'free-use-allowed', userId: adminId, targetUserId: input.userId, created: Date.now() })
    return true
  },

  async 'meter.setBudget'(input) {
    check(input, {
      monthlyDollars: Match.Maybe(Number), hold: Match.Maybe(Match.OneOf(null, ...Object.keys(HOLDS))),
      // when included AI and calls need Slatebox Pro: 'now', 'never' or a moment (ms)
      proRequiredFrom: Match.Optional(Match.OneOf('now', 'never', Number)),
      // what Pro credits may cost Slatebox per person a month, in dollars (sizes every allowance)
      creditDollars: Match.Optional(Number),
    })
    const userId = Meteor.userId()
    if (!await isUberMensch(userId)) throw new Meteor.Error('denied', 'Only an administrator can change the free budget.')
    const set = {}
    if (input.monthlyDollars !== undefined && input.monthlyDollars !== null) {
      if (!Number.isFinite(input.monthlyDollars) || input.monthlyDollars < 0 || input.monthlyDollars > 1_000_000) throw new Meteor.Error('invalid', 'Enter a budget in dollars.')
      set['budget.monthlyMicros'] = Math.round(input.monthlyDollars * 1_000_000)
    }
    if (input.hold !== undefined) set['budget.hold'] = input.hold
    if (input.proRequiredFrom !== undefined) {
      if (typeof input.proRequiredFrom === 'number' && (!Number.isFinite(input.proRequiredFrom) || input.proRequiredFrom < Date.UTC(2026, 0, 1))) {
        throw new Meteor.Error('invalid', 'Choose now, never or a date for when Slatebox Pro is needed.')
      }
      set['free.proRequiredFrom'] = proSwitchValue(input.proRequiredFrom)
    }
    if (input.creditDollars !== undefined) {
      if (!Number.isFinite(input.creditDollars) || input.creditDollars < 0.5 || input.creditDollars > 100) throw new Meteor.Error('invalid', 'Enter what Pro credits may cost a month, in dollars (0.50 to 100).')
      set['free.creditCostMicrosPerMonth'] = Math.round(input.creditDollars * 1_000_000)
    }
    if (!Object.keys(set).length) return false
    await SystemSettings.rawCollection().updateOne({ _id: 'metering' }, { $set: set }, { upsert: true })
    await Audit.insertAsync({ type: 'free-budget-changed', userId, change: set, created: Date.now() })
    forgetSettings()
    return true
  },
})

// The free agent allowance a person has left today, as the meter will serve it (agent-allowance.mjs
// agentAllowanceSummary): their own uses, and the caller's address's count and spend, Cloud's day and its
// part for guests and unconfirmed members, read the way meter-core.mjs takes a request. A guest or an
// unconfirmed member whose address is not known is told so (the meter gives them none). Spend is counted
// in requests at a draft's estimate.
async function agentAllowanceToday({ person, usage, global, settings, now }) {
  const level = budgetLevel({ ...global, budget: settings.budget }).level
  // nothing to read for anyone the allowance is not for
  if (!agentAllowanceSummary({ person, usage, settings, level })) return null
  const day = dayKey(now)
  const address = callerAddress()
  const placeKey = agentAddressKey(agentTier(person), address ? await placeOf(addressBucket(address), now) : null, day)
  const fields = { [AGENT_FIELD]: 1, agentMicros: 1, agentHeldMicros: 1, agentGuestMicros: 1, agentGuestHeldMicros: 1 }
  const [placeRow, cloudRow] = await Promise.all([
    placeKey ? MeterTotals.findOneAsync({ _id: placeKey }, { fields }) : null,
    MeterTotals.findOneAsync({ _id: `global:${day}` }, { fields }),
  ])
  const place = placeKey ? agentUsage(placeRow || {}) : null
  const summary = agentAllowanceSummary({
    person, usage, settings, level, noAddress: !placeKey, needMicros: ESTIMATES.generation,
    place: place && { uses: place.uses, micros: place.micros },
    cloudDay: { micros: (cloudRow?.agentMicros || 0) + (cloudRow?.agentHeldMicros || 0), guestMicros: (cloudRow?.agentGuestMicros || 0) + (cloudRow?.agentGuestHeldMicros || 0) },
  })
  // the day's requests are used up, and the next one is paid for: said so, and nothing is offered to buy
  if (summary.left > 0 || summary.paused || person.anonymous) return summary
  const next = await routeFor({ user: await Meteor.users.findOneAsync({ _id: person.id }, userFields), kind: 'ai', ...CANVAS_ASK_METER, now })
  if (!next.decision.ok) return summary
  const { tier, perDay } = summary
  return { ...summary, words: agentPaidOnWords({ tier, perDay, payer: await payerWords(next.decision), ownKey: next.decision.route === 'byok', settings, level }) }
}
// What pays for a request that may run, in words; null: what is included for them, as with a Business seat of another team.
async function payerWords({ route: by, payer, keyOwner }) {
  if (by !== 'balance' && by !== 'byok') return null
  const [owner, what] = by === 'byok' ? [keyOwner, 'own key'] : [payer, 'balance']
  if (owner.type !== 'org') return `your ${what}`
  return `${(await Organizations.findOneAsync({ _id: owner.id }, { fields: { name: 1 } }))?.name || 'your team'}'s ${what}`
}

// Today's free agent allowance on Cloud (the global day row): spend, held, uses by tier, and the day's cap.
async function agentToday(now) {
  const row = await MeterTotals.findOneAsync({ _id: `global:${dayKey(now)}` }, { fields: { agentMicros: 1, agentHeldMicros: 1, agentGuestMicros: 1, agentGuestHeldMicros: 1, agentUses: 1, agentUsesBy: 1 } }) || {}
  const settings = await meterSettings()
  return {
    day: dayKey(now), spentMicros: row.agentMicros || 0, heldMicros: row.agentHeldMicros || 0, uses: row.agentUses || 0,
    usesBy: { guest: row.agentUsesBy?.guest || 0, unconfirmed: row.agentUsesBy?.unconfirmed || 0, member: row.agentUsesBy?.member || 0 },
    capMicros: settings.agentAllowance.cloudMicrosPerDay,
    // guests and unconfirmed members together, inside the day's cap
    guestSpentMicros: row.agentGuestMicros || 0, guestHeldMicros: row.agentGuestHeldMicros || 0, guestCapMicros: settings.agentAllowance.guestCloudMicrosPerDay,
  }
}

// ---------- the call tick (one replica at a time) ----------
const tickLeaseId = Random.id()
async function takeLease(now) {
  const result = await SystemSettings.rawCollection().updateOne(
    { _id: 'meter-tick-lease', $or: [{ until: { $lte: now } }, { holder: tickLeaseId }] },
    { $set: { holder: tickLeaseId, until: now + 90_000 } },
  )
  if (result.matchedCount) return true
  // first run: create the lease
  try {
    await SystemSettings.rawCollection().insertOne({ _id: 'meter-tick-lease', holder: tickLeaseId, until: now + 90_000 })
    return true
  } catch { return false }
}

export async function callClient(call, ownKey) {
  const base = Meteor.settings.daily?.apiBase
  // the Deepgram secret goes only into rooms the operator runs unmetered (calls.mjs transcriptionAllowed);
  // a Deepgram key an administrator connected in AI control wins over the settings file's
  const transcriptionKey = transcriptionAllowed(call) ? ((await auxCredential('deepgram'))?.apiKey || Meteor.settings.deepgram?.secret) : null
  // a call on someone's own call key never falls back to Slatebox's key (the key was removed, or cannot be read)
  if (call.provider === 'own-key' && !ownKey) throw new Meteor.Error('huddle-unavailable', 'The call key this call runs on is no longer available.')
  return dailyClient(fetch, call.provider === 'own-key' ? ownKey : Meteor.settings.daily?.apiKey, transcriptionKey, base)
}

async function minutesLeftForCall(call, now, settings) {
  if (call.route === 'balance') {
    const wallet = await walletState(`${call.payer.type}:${call.payer.id}`, now, settings)
    return minutesLeftFor({
      route: 'balance', settings,
      spendableMicros: spendableMicros(wallet, { kind: 'voice', now, holdHours: settings.topUp.holdHours }),
      spendableVideoMicros: spendableMicros(wallet, { kind: 'video', topups: wallet.topups, now, holdHours: settings.topUp.holdHours }),
    })
  }
  const user = await Meteor.users.findOneAsync(call.payer.id, userFields)
  // a call started on a Business team's pool keeps drawing on it (pool.mjs)
  const pool = call.pool ?? null
  return minutesLeftFor({ route: 'free', usage: await usageFor(call.payer.id, now, pool), person: personOf(user, settings, now, pool), settings: settingsForUser(user, settings, now, pool), now })
}

export async function tickCall(call, now = Date.now()) {
  const settings = await meterSettings()
  let ownKey = null
  if (call.provider === 'own-key') ownKey = (await credentialsFor(call.keyOwner, 'daily').catch(() => null))?.apiKey
  if (call.provider === 'own-key' && !ownKey) {
    // its own key is gone: the call ends here, and nothing is sent on Slatebox's key in its place
    await HuddleCalls.updateAsync({ _id: call._id, state: 'open' }, { $set: { state: 'ended', endedReason: 'own-key-removed', endedAt: now } })
    return { decision: 'end', charge: null, warning: null, set: { state: 'ended', endedReason: 'own-key-removed', endedAt: now } }
  }
  const client = await callClient(call, ownKey)
  const slate = await findSlate({ shareId: call.shareId })
  // the same question as joining asked (methods/daily.js), or a call would put out someone it had let in
  await takeOut({
    call,
    mayRead: (userId) => canReadComments(userId, slate, { inPage: true }),
    removeSeats: client.removeSeats,
    save: (change) => HuddleCalls.updateAsync({ _id: call._id, state: 'open' }, change),
  }).catch(error => console.error('call tick could not take someone out', call._id, error.message))
  const count = await client.presence(call.roomName)
  // a call started on Pro credits is never paused by the shared budget (calls.mjs startCall)
  const level = call.pro ? 0 : budgetLevel({ ...await globalTotals(now), budget: settings.budget }).level
  const minutesLeft = call.provider === 'slatebox' ? await minutesLeftForCall(call, now, settings) : { voice: 0, video: 0 }
  const out = tick({ call, presence: count === null ? null : { count }, now, minutesLeft, level })
  if (out.charge) await recordCallMinutes(call, out.charge, now)
  const set = { ...out.set }
  try {
    if (out.decision === 'extend') await client.extendRoom(call.roomName, out.set.roomExpAt)
    if (out.decision === 'move-to-voice') {
      set.roomUrl = await client.createRoom(roomRequest({ name: out.set.roomName, now }))
      // the client on every device follows the call to the voice room; the video room is closed
      client.deleteRoom(call.roomName).catch(() => {})
    }
    if (out.decision === 'end') await client.deleteRoom(call.roomName).catch(() => {})
  } catch (error) {
    console.error('call tick could not reach the call provider', call._id, error.message)
  }
  await HuddleCalls.updateAsync({ _id: call._id, state: 'open' }, { $set: set })
  return out
}

// A hold left by a server that stopped mid-request is released after this long without change.
const STALE_HOLD_MS = 15 * 60_000
// The free agent requests' own holds first (hold-leases.mjs): a dead one's money goes back after three quiet minutes, on the
// rows it shares with everyone too, however busy they are. When that fails nothing is cleared, and what is left of the
// leases is running, so their rows are never cleared under them.
async function sweepStaleHolds(now) {
  const before = now - STALE_HOLD_MS
  await sweepDeadHolds(holdLeases, lease => giveBackAgentHold(usageIo, lease, now))
  await bills.sweep()
  // the rows of running requests' leases and of open bills
  const running = await holdLeases.rows()
  await MeterTotals.rawCollection().updateMany(
    { _id: { $nin: running }, heldAt: { $lt: before }, $or: [{ heldMicros: { $ne: 0, $exists: true } }, { heldAiMicros: { $ne: 0, $exists: true } }, { agentHeldMicros: { $ne: 0, $exists: true } }, { agentGuestHeldMicros: { $ne: 0, $exists: true } }, { couldLoseMicros: { $ne: 0, $exists: true } }] },
    { $set: { heldMicros: 0, heldAiMicros: 0, agentHeldMicros: 0, agentGuestHeldMicros: 0, updated: now, couldLoseMicros: 0 } },
  )
  // the staff month counter's holds (staff.mjs)
  await MeterTotals.rawCollection().updateMany({ _id: { $regex: '^staff:' }, heldAt: { $lt: before }, heldStaffMicros: { $ne: 0, $exists: true } }, { $set: { heldStaffMicros: 0, updated: now } })
  await Wallets.rawCollection().updateMany({ _id: { $nin: running }, heldAt: { $lt: before }, heldMicros: { $ne: 0, $exists: true } }, { $set: { heldMicros: 0, updated: now } })
  // a refund lock from a server that stopped mid-refund
  await Wallets.rawCollection().updateMany({ refundingAt: { $lt: now - 10 * 60_000 } }, { $unset: { refunding: '', refundingAt: '' } })
}

async function runTicks() {
  const now = Date.now()
  if (!await takeLease(now)) return
  await sweepStaleHolds(now).catch(error => console.error('stale hold sweep failed', error.message))
  // charges whose server stopped before what they were for was there (open-charges.mjs), and refunds that a stopped server or a
  // failed write left half way (refunds.mjs)
  await giveBackOpen(usageIo, now).catch(error => console.error('open charges could not be looked at', error.message))
  await finishRefunds(usageIo, now).catch(error => console.error('refunds could not be finished', error.message))
  if (await HuddleCalls.findOneAsync({ state: 'open' }, { fields: { _id: 1 } })) {
    for (const call of await HuddleCalls.find({ state: 'open' }).fetchAsync()) {
      await tickCall(call, now).catch(error => console.error('call tick failed', call._id, error.message))
    }
  }
  // a network address's daily counts, kept 28 days once deleting is on (address-store.mjs); last, so no call waits for it
  await sweepAddressCounters(now).catch(error => console.error('address counter sweep failed', error.message))
}

// Per person and per network address, on every metered method (limits.mjs).
if (METERED) {
  for (const rule of METER_RATE_LIMITS) DDPRateLimiter.addRule(ddpRule(rule), rule.count, rule.intervalMs)
}

// The caller's real address behind the proxies (client-address.mjs), for every rate limit that counts by
// address and the activity log; Meteor alone gives the ingress's. The limits count an IPv6 address by its /64.
noteDdpRefusals(DDPRateLimiter)
bucketDdpLimits(DDPRateLimiter)
Meteor.onConnection(connection => {
  const address = connectionAddress(connection)
  if (address !== connection.clientAddress) connection.clientAddress = address
})

Meteor.startup(async () => {
  await runM1({
    hasMarker: async id => Boolean(await SystemSettings.findOneAsync({ _id: id }, { fields: { _id: 1 } })),
    setMarker: id => SystemSettings.rawCollection().updateOne({ _id: id }, { $set: { done: Date.now() } }, { upsert: true }),
    ensureIndex: (collection, spec, options) => ({
      meterEvents: MeterEvents, walletLedger: WalletLedger, providerKeys: ProviderKeys, huddleCalls: HuddleCalls, aiAudit: AIAudit,
    })[collection].rawCollection().createIndex(spec, options || {}),
  }).catch(error => console.error('pricing migration M1 failed', error.message))
  // named AI connections: several of one type per owner (migrations.mjs PROVIDER_KEY_INDEXES)
  await runM2({
    hasMarker: async id => Boolean(await SystemSettings.findOneAsync({ _id: id }, { fields: { _id: 1 } })),
    setMarker: id => SystemSettings.rawCollection().updateOne({ _id: id }, { $set: { done: Date.now() } }, { upsert: true }),
    indexes: collection => ({ providerKeys: ProviderKeys })[collection].rawCollection().indexes().catch(() => []),
    dropIndex: (collection, name) => ({ providerKeys: ProviderKeys })[collection].rawCollection().dropIndex(name),
    ensureIndex: (collection, spec, options) => ({ providerKeys: ProviderKeys })[collection].rawCollection().createIndex(spec, options || {}),
  }).catch(error => console.error('AI connections migration M2 failed', error.message))
  // Slatebox Pro: indexes only, no data change (migrations.mjs M4)
  await runM4({
    hasMarker: async id => Boolean(await SystemSettings.findOneAsync({ _id: id }, { fields: { _id: 1 } })),
    setMarker: id => SystemSettings.rawCollection().updateOne({ _id: id }, { $set: { done: Date.now() } }, { upsert: true }),
    ensureIndex: (collection, spec, options) => ({ users: Meteor.users })[collection].rawCollection().createIndex(spec, options || {}),
  }).catch(error => console.error('Slatebox Pro migration M4 failed', error.message))
  // per-pod: each server marks the holds of the requests it is running, whether or not it ticks (hold-leases.mjs)
  Meteor.setInterval(() => { holdLeases.beat().catch(error => console.error('hold leases not marked', error.message)); bills.beat().catch(error => console.error('bills not marked', error.message)) }, BEAT_MS)
  // per-pod: the timer only; runTicks takes the meter-tick lease first (one server ticks the open calls)
  if (Meteor.settings.metering?.tick !== false) Meteor.setInterval(() => { runTicks().catch(error => console.error('call ticks failed', error.message)) }, 60_000)
})
