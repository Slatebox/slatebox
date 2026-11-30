// The free agent allowance (owner, 2026-11-30: "yes free agent allowance for everyone"). On Slatebox Cloud
// (proRequiredFrom 'now') a guest or a brand-new member could not ask the agent anything without Pro, a
// balance or an own key, and confirming an email unlocked nothing. Now a guest gets a few agent requests a
// day, a member who saved their work a few more, a confirmed member more again, paid by Slatebox on its own
// models and capped per person, per network address, per person's spend and for all of Cloud a day. Past
// it, the meter as before. Never voice, images, presentations or Slatebox Live; self-host has no meter.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { meterWorld, NOW } from './fixtures/meter-world.mjs'
import { chargeFixed, chargeProviderCall, installMeter, runAIAction } from '../web/app/server/metering/context.mjs'
import { COPY, DEFAULT_METERING, OWN_KEY_COPY, PLAN_PAID_FEATURES, VOICE_METER_FEATURES, dayKey, meteringEnabled, monthKey, resolveMetering, route } from '../web/app/server/metering/policy.mjs'
import {
  AGENT_FEATURES, AGENT_FIELD, AGENT_LOW_NOTICE, DEFAULT_AGENT_ALLOWANCE, agentAllowanceCheck, agentAllowanceSummary, agentLeftWords, agentPerDay,
  agentPausedWords, agentTier, agentUsedUpWords, holdAgentAllowance, releaseAgentAllowance, resolveAgentAllowance,
} from '../web/app/server/metering/agent-allowance.mjs'
import { guardsPass } from '../web/app/server/metering/holds.mjs'
import { GUEST_AGENT_REASON } from '../web/app/imports/api/common/guest-save.mjs'
import { AGENT_STEPS, STEPS } from '../web/app/imports/api/common/growth.mjs'
import { createGrowthFunnel, growthSummary } from '../web/app/server/growth/funnel-core.mjs'
import { agentAllowanceForm, agentAllowanceInput } from '../web/app/imports/ui/pages/admin/ai/agent-allowance-view.mjs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const HOUR = 3_600_000
const ADDRESS = '203.0.113.9'
// Slatebox Cloud: Pro is needed from now; own keys on (vault key, not turned off)
const cloud = (over = {}) => ({ ...structuredClone(DEFAULT_METERING), free: { ...DEFAULT_METERING.free, proRequiredFrom: 'now' }, ownKeys: true, ...over })
const withAgent = (over, base = {}) => cloud({ ...base, agentAllowance: { ...DEFAULT_AGENT_ALLOWANCE, ...over } })
// meteor.js personOf on Cloud
const member = { included: false, pro: false, proPastDue: false, emailVerified: true }
const unconfirmed = { included: false, pro: false, proPastDue: false, emailVerified: false }
const guestPerson = { anonymous: true, emailVerified: false, included: false, pro: false }
const withPro = { included: true, pro: true, proPastDue: false, emailVerified: true }
const counter = (w, key) => w.stores.counters.get(key) || {}
const dayRow = (w, at = NOW, id = 'u1') => counter(w, `user:${id}:${dayKey(at)}`)
let refs = 0
// one agent request on a slate: the model answers with usage, as req.js charges it
const ask = (feature = 'welcome', costMicros = 2000, opts = {}) => runAIAction({ feature, ...opts }, async action => {
  if (costMicros) await chargeProviderCall({ ref: 'agent-' + refs++, provider: 'p', model: 'm', usage: { inputTokens: 10, outputTokens: 10, totalTokens: 20 }, costMicros })
  return action.route
})
const decide = (person, over = {}) => route({ kind: 'ai', feature: 'welcome', person: { id: 'p1', anonymous: false, ...person }, keys: {}, usage: {}, wallets: {}, global: {}, settings: cloud(), now: NOW, ...over })
test.afterEach(() => installMeter(null))

// ---------- the defaults and settings ----------
test('the defaults live in one place, in the meter\'s own units, and settings.example.json says the same', () => {
  assert.deepEqual({ ...DEFAULT_AGENT_ALLOWANCE }, {
    guestPerDay: 5, unconfirmedPerDay: 8, memberPerDay: 15, guestPerAddressPerDay: 20, memberPerAddressPerDay: 75,
    personMicrosPerDay: 150_000, cloudMicrosPerDay: 20_000_000,
  })
  assert.equal(DEFAULT_METERING.agentAllowance, DEFAULT_AGENT_ALLOWANCE)
  assert.deepEqual(resolveMetering().agentAllowance, { ...DEFAULT_AGENT_ALLOWANCE })
  // saving and confirming each bring more at once; one place's guests share a few people's worth; Cloud's day
  // cap stays well inside the shared budget's month (P = $1,000) and its daily ceiling (P / 20)
  const d = DEFAULT_AGENT_ALLOWANCE
  assert.ok(d.guestPerDay < d.unconfirmedPerDay && d.unconfirmedPerDay < d.memberPerDay)
  assert.ok(d.guestPerAddressPerDay >= d.unconfirmedPerDay && d.memberPerAddressPerDay >= d.memberPerDay)
  assert.ok(d.cloudMicrosPerDay * 31 < DEFAULT_METERING.budget.monthlyMicros)
  assert.ok(d.cloudMicrosPerDay < DEFAULT_METERING.budget.monthlyMicros / DEFAULT_METERING.budget.dailyCeilingDivisor)
  const example = JSON.parse(read('web/app/settings.example.json'))
  assert.deepEqual(example.metering.agentAllowance, { ...DEFAULT_AGENT_ALLOWANCE })
  assert.match(example.metering['//agentAllowance'], /Slatebox Cloud only/)
  assert.match(example.metering['//agentAllowance'], /never voice, images, presentations or Slatebox Live/)
})

test('settings: the operator sets them (checked at start), an administrator\'s stored value wins, a wrong stored value is left out, 0 turns a part off', () => {
  assert.equal(resolveMetering({ deploy: { agentAllowance: { guestPerDay: 3 } } }).agentAllowance.guestPerDay, 3)
  assert.equal(resolveMetering({ deploy: { agentAllowance: { guestPerDay: 3 } }, stored: { agentAllowance: { guestPerDay: 7 } } }).agentAllowance.guestPerDay, 7)
  assert.equal(resolveMetering({ stored: { agentAllowance: { guestPerDay: 'lots', memberPerDay: 9 } } }).agentAllowance.guestPerDay, 5)
  assert.equal(resolveMetering({ stored: { agentAllowance: { guestPerDay: 'lots', memberPerDay: 9 } } }).agentAllowance.memberPerDay, 9)
  assert.equal(resolveAgentAllowance({ deploy: { '//': 'note', memberPerDay: 0 } }).memberPerDay, 0)
  for (const bad of [{ guestPerDay: -1 }, { guestPerDay: 1.5 }, { freeForever: 3 }, { cloudMicrosPerDay: 1e12 }, [], 'five']) {
    assert.throws(() => resolveMetering({ deploy: { agentAllowance: bad } }), /agentAllowance/, JSON.stringify(bad))
  }
  // turned off for a tier: the meter decides as it did before the allowance
  assert.equal(agentAllowanceCheck({ kind: 'ai', feature: 'welcome', person: { id: 'g', ...guestPerson }, settings: withAgent({ guestPerDay: 0 }) }), null)
  assert.equal(decide(guestPerson, { settings: withAgent({ guestPerDay: 0 }) }).message, COPY.guestAI)
})

// ---------- who gets it, for what ----------
test('who: a guest, a saved account whose email is not confirmed, and a member without Pro; never Pro, and an own key first', () => {
  assert.deepEqual([agentTier({ anonymous: true }), agentTier({ emailVerified: false }), agentTier({ emailVerified: true })], ['guest', 'unconfirmed', 'member'])
  const tiers = [[guestPerson, 'guest', 5], [unconfirmed, 'unconfirmed', 8], [member, 'member', 15]]
  for (const [person, tier, perDay] of tiers) {
    const d = decide(person)
    assert.deepEqual([d.ok, d.route, d.allowance.agent, d.allowance.tier, d.allowance.perDay, d.allowance.left], [true, 'allowance', true, tier, perDay, perDay], tier)
  }
  // Pro credits pay a Pro member's agent; the allowance is not about them
  assert.equal(decide(withPro).route, 'free')
  assert.equal(agentAllowanceCheck({ kind: 'ai', feature: 'welcome', person: { id: 'p', ...withPro }, settings: cloud() }), null)
  // where Pro is not needed (included for everyone signed in), a confirmed member uses the included amount as before
  assert.equal(decide({ emailVerified: true }, { settings: structuredClone(DEFAULT_METERING) }).route, 'free')
  // an own key that serves the request pays for it: never the allowance
  const own = decide(member, { keys: { personal: { ai: true } } })
  assert.deepEqual([own.route, own.allowance], ['byok', undefined])
})

test('what: the agent on a slate, the canvas, board drafts and their conversations, custom shapes; never voice, images, presentations, library review, outside agents, recipes or Slatebox Live', () => {
  assert.deepEqual([...AGENT_FEATURES], ['welcome', 'generation', 'workshop', 'lane-chat', 'map-chat', 'shape'])
  for (const feature of AGENT_FEATURES) assert.equal(decide(member, { feature }).route, 'allowance', feature)
  for (const feature of [...VOICE_METER_FEATURES, ...PLAN_PAID_FEATURES, 'presentation', 'library-refine', 'connectors', 'recipes', 'image-search', 'image-generation', 'call-recap']) {
    assert.ok(!AGENT_FEATURES.includes(feature), feature)
    assert.notEqual(decide(member, { feature }).route, 'allowance', feature)
  }
  // images are their own kinds
  assert.equal(decide(member, { kind: 'imageSearch', feature: 'image-search' }).code, 'pro-images')
  // Slatebox Live: a plan's own feature (planPaid) takes the plan route, and without its plan a guest has none of it
  assert.equal(decide(member, { feature: 'call-build', planPaid: true }).route, 'plan')
  assert.equal(decide(guestPerson, { feature: 'call-build' }).code, 'guest')
  assert.equal(decide(guestPerson, { feature: 'call-listen' }).code, 'guest')
  assert.doesNotMatch(read('enterprise/server/live/meteor.js'), /agentAllowance|AGENT_FEATURES/)
})

// ---------- the allowance math in the running meter ----------
test('a member: 15 agent requests a day cost them nothing and count on their day and Cloud\'s; the 16th says what was free and the way on', async () => {
  const w = await meterWorld({ person: member, settings: cloud(), address: ADDRESS })
  for (let i = 0; i < 15; i++) assert.equal(await ask(), 'allowance', `request ${i + 1}`)
  await assert.rejects(ask(), error => error.error === 'pro'
    && error.reason === "You've used today's 15 free agent requests. They come back tomorrow, or keep going now with Slatebox Pro, $5 a month, or a balance, or your own key.")
  assert.equal(dayRow(w)[AGENT_FIELD], 15)
  assert.equal(dayRow(w).agentMicros, 15 * 2000)
  assert.equal(dayRow(w).agentHeldMicros, 0)
  // nothing of the member's: no Pro credits, no draft, no balance
  assert.deepEqual(w.spent(), { drafts: 0, todayMicros: 0, monthMicros: 0, heldDay: 0, heldMonth: 0 })
  // Cloud's day: spend, uses by tier, nothing left held; inside the shared budget
  const today = counter(w, `global:${dayKey(NOW)}`)
  assert.deepEqual([today.agentMicros, today.agentHeldMicros, today.agentUses, today['agentUsesBy.member']], [30000, 0, 15, 15])
  assert.equal(w.global().monthFreeMicros, 30000)
  assert.equal(w.global().heldMicros, 0)
  assert.equal(counter(w, `address:agent:${ADDRESS}:${dayKey(NOW)}`)[AGENT_FIELD], 15)
})

test('daily reset: the count is by UTC day, so the last second of one day and the first of the next are different days', async () => {
  let at = Date.UTC(2026, 10, 30, 23, 59, 59)
  const w = await meterWorld({ person: member, settings: cloud(), address: ADDRESS, clock: () => at })
  for (let i = 0; i < 15; i++) await ask()
  await assert.rejects(ask(), error => error.error === 'pro')
  at = Date.UTC(2026, 11, 1, 0, 0, 0)
  assert.equal(await ask(), 'allowance')
  assert.equal(dayRow(w, Date.UTC(2026, 10, 30, 12))[AGENT_FIELD], 15)
  assert.equal(dayRow(w, at)[AGENT_FIELD], 1)
  // a local evening is not a new day by itself
  assert.equal(dayKey(Date.parse('2026-11-30T19:00:00-05:00')), '2026-12-01')
})

test('a guest: 5 a day; saving their work gives 3 more at once (the request they saved for runs); confirming gives 7 more', async () => {
  const person = { ...guestPerson }
  const w = await meterWorld({ person, settings: cloud(), address: ADDRESS })
  for (let i = 0; i < 5; i++) assert.equal(await ask('workshop'), 'allowance')
  await assert.rejects(ask('workshop'), error => error.error === 'guest' && error.reason === "You've used today's 5 free agent requests. Save your work to get 3 more today, or come back tomorrow.")
  // the guest saves their work: the same account, now a member whose email is not confirmed
  Object.assign(person, { anonymous: false })
  for (let i = 0; i < 3; i++) assert.equal(await ask('workshop'), 'allowance', `after saving ${i + 1}`)
  await assert.rejects(ask('workshop'), error => error.error === 'pro'
    && error.reason === "You've used today's 8 free agent requests. Confirm your email to get 7 more today. Past those, keep going with Slatebox Pro, $5 a month, or a balance, or your own key.")
  // confirmed
  Object.assign(person, { emailVerified: true })
  for (let i = 0; i < 7; i++) assert.equal(await ask('workshop'), 'allowance', `after confirming ${i + 1}`)
  await assert.rejects(ask('workshop'), error => error.error === 'pro' && /^You've used today's 15 free agent requests\./.test(error.reason))
  assert.equal(dayRow(w)[AGENT_FIELD], 15, 'one count for the day, whatever the account became')
  const today = counter(w, `global:${dayKey(NOW)}`)
  assert.deepEqual([today['agentUsesBy.guest'], today['agentUsesBy.unconfirmed'], today['agentUsesBy.member']], [5, 3, 7])
  // guests and unconfirmed members share the place's guest count; a confirmed member counts on the members' one
  assert.equal(counter(w, `address:agent-guest:${ADDRESS}:${dayKey(NOW)}`)[AGENT_FIELD], 8)
  assert.equal(counter(w, `address:agent:${ADDRESS}:${dayKey(NOW)}`)[AGENT_FIELD], 7)
})

test('a guest or an unconfirmed member whose network address is not known gets none (accounts like theirs cost nothing to make); a confirmed member does', async () => {
  for (const proxy of [null, '10.0.0.5', '104.16.0.1']) {
    await meterWorld({ person: guestPerson, settings: cloud(), address: proxy })
    await assert.rejects(ask(), error => error.error === 'guest' && error.reason === GUEST_AGENT_REASON, String(proxy))
    await meterWorld({ person: unconfirmed, settings: cloud(), address: proxy })
    await assert.rejects(ask(), error => error.error === 'pro' && error.reason === OWN_KEY_COPY.getProUnverified, String(proxy))
  }
  const w = await meterWorld({ person: member, settings: cloud(), address: null })
  assert.equal(await ask(), 'allowance')
  assert.equal(dayRow(w)[AGENT_FIELD], 1)
})

test('abuse caps: one network address gets 20 a day for all its guests and unconfirmed members, however many accounts it makes; 75 for its members', async () => {
  const rows = new Map()
  const io = {
    async get(_, key) { await new Promise(r => setImmediate(r)); return rows.get(key) ? { ...rows.get(key) } : null },
    async incIf(_, key, inc, guards) { await new Promise(r => setImmediate(r)); const row = rows.get(key) || {}; if (!guardsPass(row, guards)) return false; for (const [k, v] of Object.entries(inc)) row[k] = (row[k] || 0) + v; rows.set(key, row); return true },
    async add(_, key, fields) { const row = rows.get(key) || {}; for (const [k, v] of Object.entries(fields)) row[k] = (row[k] || 0) + v; rows.set(key, row) },
  }
  const hold = (who, tier = 'guest', perDay = 5, perAddress = 20, address = 'address:agent-guest:198.51.100.1:d') => holdAgentAllowance(io, {
    tier, perDay, perAddress, keys: { day: `user:${who}:d`, global: 'g', globalDay: 'gd', address }, ceilingMicros: 1000, estimateMicros: 100,
    globalCap: 1e12, personMicrosPerDay: 1e9, cloudMicrosPerDay: 1e12, now: NOW,
  })
  // ten guests from one place asking 5 each: 20 served, then the place's share is used up
  const taken = []
  for (let g = 0; g < 10; g++) for (let i = 0; i < 5; i++) taken.push(await hold('g' + g))
  assert.equal(taken.filter(h => h.ok).length, 20)
  assert.deepEqual([...new Set(taken.slice(20).map(h => h.code))], ['address'])
  assert.equal(rows.get('address:agent-guest:198.51.100.1:d')[AGENT_FIELD], 20)
  assert.equal(rows.get('user:g5:d')?.[AGENT_FIELD] ?? 0, 0, 'the fifth guest got none')
  // an unconfirmed account made there draws on the same count
  assert.equal((await hold('u-new', 'unconfirmed', 8)).code, 'address')
  // the per-person rule holds alone: never past 5 for a guest, whatever the place has left
  const solo = []
  for (let i = 0; i < 6; i++) solo.push(await hold('solo', 'guest', 5, 20, 'address:agent-guest:192.0.2.1:d'))
  assert.deepEqual([solo.filter(h => h.ok).length, solo.at(-1).code], [5, 'used-up'])
  // members: their own count per place, 75 by default
  const members = []
  for (let m = 0; m < 6; m++) for (let i = 0; i < 15; i++) members.push(await hold('m' + m, 'member', 15, 75, 'address:agent:198.51.100.1:d'))
  assert.equal(members.filter(h => h.ok).length, 75)
  // the route words for a place whose share is used up
  const place = decide(guestPerson, { allowanceTaken: 'address' })
  assert.deepEqual([place.code, place.message], ['guest', "Today's free agent requests for your network are used up. They come back tomorrow. Save your work to keep your slate."])
  // and guest accounts are rate-limited per address when they are made (limits.mjs)
  assert.match(read('web/app/server/metering/limits.mjs'), /method: 'users\.createAnonymous', per: 'address'/)
})

test('a person\'s spend cap: their free agent requests may cost Slatebox at most $0.15 a day; past it they are used up for the day', async () => {
  const w = await meterWorld({ person: member, settings: withAgent({ personMicrosPerDay: 60_000 }), address: ADDRESS })
  // each request is held at its ceiling and then spends 25,000
  assert.equal(await ask('welcome', 25_000), 'allowance')
  assert.equal(await ask('welcome', 25_000), 'allowance')
  // 10,000 left: a request's estimate (2,000) still fits, held at what is left
  assert.equal(await ask('welcome', 9_000), 'allowance')
  assert.equal(dayRow(w).agentMicros, 59_000)
  await assert.rejects(ask('welcome', 2000), error => error.error === 'pro' && /^You've used today's 15 free agent requests\./.test(error.reason))
  assert.equal(dayRow(w)[AGENT_FIELD], 3, 'the refused request took no use')
  assert.equal(dayRow(w).agentHeldMicros, 0)
})

test('Cloud-wide cap: when all free agent requests have cost $20 today, they pause until midnight UTC, for everyone, in plain words', async () => {
  const w = await meterWorld({ person: member, settings: withAgent({ cloudMicrosPerDay: 30_000 }), address: ADDRESS })
  assert.equal(await ask('welcome', 25_000), 'allowance')
  assert.equal(await ask('welcome', 4_000), 'allowance')
  await assert.rejects(ask('welcome', 2000), error => error.error === 'pro' && error.reason.startsWith('Free agent requests are paused for the rest of today (UTC). ') && error.reason.includes('Slatebox Pro'))
  assert.equal(counter(w, `global:${dayKey(NOW)}`).agentMicros, 29_000)
  // a guest is told the same, and to save their work
  const guestWords = decide(guestPerson, { allowanceTaken: 'cloud' })
  assert.deepEqual([guestWords.code, guestWords.message], ['guest', 'Free agent requests are paused for the rest of today (UTC). Save your work to keep your slate.'])
  // the shared budget's AI pause stops it too, and its smaller-drafts stage shrinks it
  const budget = DEFAULT_METERING.budget
  assert.equal(decide(member, { global: { monthFreeMicros: budget.monthlyMicros * 1.1 } }).ok, false)
  assert.equal(agentPerDay('member', cloud(), budget.smallerAiAt), Math.floor(15 * budget.reducedAiActionsPerDay / DEFAULT_METERING.free.aiActionsPerDay))
  // a balance still pays where the allowance is paused
  await meterWorld({ person: member, wallet: { balanceMicros: 5_000_000, refundableMicros: 5_000_000 }, settings: withAgent({ cloudMicrosPerDay: 1 }), address: ADDRESS })
  assert.equal(await ask(), 'balance')
})

test('race safety: requests at the same moment cannot pass a cap; 25 at once from a 15-a-day member take exactly 15', async () => {
  // the count: with room to spend, exactly the day's uses
  const w = await meterWorld({ person: member, settings: withAgent({ personMicrosPerDay: 10_000_000 }), address: ADDRESS })
  const all = await Promise.allSettled(Array.from({ length: 25 }, () => ask()))
  assert.equal(all.filter(r => r.status === 'fulfilled').length, 15)
  assert.equal(dayRow(w)[AGENT_FIELD], 15)
  assert.equal(dayRow(w).agentHeldMicros, 0)
  assert.equal(counter(w, `global:${dayKey(NOW)}`).agentHeldMicros, 0)
  // the spend: each request is held at its ceiling (welcome: 50,000) until it ends, so at most $0.15 is ever
  // set aside for one person at once, and the requests that did not fit are refused, never sent
  const s = await meterWorld({ person: member, settings: cloud(), address: ADDRESS })
  let running = 0, most = 0
  const slow = () => runAIAction({ feature: 'welcome' }, async () => {
    running++; most = Math.max(most, running)
    await new Promise(r => setTimeout(r, 5))
    await chargeProviderCall({ ref: 'slow-' + refs++, provider: 'p', model: 'm', usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 }, costMicros: 2000 })
    running--
  })
  const burst = await Promise.allSettled(Array.from({ length: 10 }, slow))
  assert.equal(burst.filter(r => r.status === 'fulfilled').length, 3)
  assert.equal(most, 3)
  assert.equal(dayRow(s).agentHeldMicros, 0)
  assert.ok((dayRow(s).agentMicros || 0) <= DEFAULT_AGENT_ALLOWANCE.personMicrosPerDay)
})

test('refund: a request that fails before any usage gives its use back; one that spent keeps it; one on the person\'s own connection gives it back', async () => {
  const w = await meterWorld({ person: member, settings: cloud(), address: ADDRESS })
  await assert.rejects(runAIAction({ feature: 'welcome' }, async () => { throw new Error('provider down') }), /provider down/)
  assert.deepEqual([dayRow(w)[AGENT_FIELD], dayRow(w).agentHeldMicros, counter(w, `address:agent:${ADDRESS}:${dayKey(NOW)}`)[AGENT_FIELD]], [0, 0, 0])
  await assert.rejects(runAIAction({ feature: 'welcome' }, async () => {
    await chargeProviderCall({ ref: 'spent-' + refs++, provider: 'p', model: 'm', usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 }, costMicros: 1000 })
    throw new Error('later failure')
  }), /later failure/)
  assert.equal(dayRow(w)[AGENT_FIELD], 1)
  // req.js marks a request its own connection served (hold.ownServed): Slatebox paid nothing
  await runAIAction({ feature: 'welcome' }, async action => { action.hold.ownServed = true })
  assert.equal(dayRow(w)[AGENT_FIELD], 1)
  // the release itself
  const rows = new Map()
  const io = { async add(_, key, fields) { const row = rows.get(key) || {}; for (const [k, v] of Object.entries(fields)) row[k] = (row[k] || 0) + v; rows.set(key, row) } }
  await releaseAgentAllowance(io, { agent: true, counted: true, used: false, field: AGENT_FIELD, leftMicros: 500, keys: { day: 'd', global: 'g', globalDay: 'gd', address: 'a' } }, { ok: false }, NOW)
  assert.deepEqual(Object.fromEntries(rows), { g: { heldMicros: -500 }, d: { agentHeldMicros: -500, [AGENT_FIELD]: -1 }, gd: { agentHeldMicros: -500 }, a: { [AGENT_FIELD]: -1 } })
})

test('a request that is not a draft (routing a conversation message) takes no use, but needs one left', async () => {
  const w = await meterWorld({ person: member, settings: cloud(), address: ADDRESS })
  assert.equal(await ask('welcome', 500, { countsAsDraft: false }), 'allowance')
  assert.equal(dayRow(w)[AGENT_FIELD] || 0, 0)
  assert.equal(dayRow(w).agentMicros, 500, 'its cost still counts on the person\'s and Cloud\'s day')
  for (let i = 0; i < 15; i++) await ask()
  await assert.rejects(ask('welcome', 500, { countsAsDraft: false }), error => error.error === 'pro')
  assert.equal(counter(w, `global:${dayKey(NOW)}`).agentUses, 15)
})

test('image search inside a free agent request is its own use (Pro or a balance), never the allowance', async () => {
  const w = await meterWorld({ person: member, settings: cloud(), address: ADDRESS })
  await assert.rejects(runAIAction({ feature: 'welcome' }, () => chargeFixed({ ref: 'img-' + refs++, kind: 'imageSearch', costMicros: 5000 })), error => error.error === 'pro-images')
  assert.equal(dayRow(w)[AGENT_FIELD] || 0, 0, 'the failed request gave its use back')
})

// ---------- the words ----------
test('messages per state: what was free, what is left, then the way on; "agent", US spelling, own keys only where they are on', () => {
  assert.equal(agentLeftWords(3), 'You have 3 free agent requests left today.')
  assert.equal(agentLeftWords(1), 'You have 1 free agent request left today.')
  assert.equal(agentLeftWords(0), 'You have no free agent requests left today. They come back tomorrow.')
  const own = cloud(), noOwn = cloud({ ownKeys: false })
  assert.equal(agentUsedUpWords('guest', 5, own), "You've used today's 5 free agent requests. Save your work to get 3 more today, or come back tomorrow.")
  assert.equal(agentUsedUpWords('unconfirmed', 8, noOwn), "You've used today's 8 free agent requests. Confirm your email to get 7 more today. Past those, keep going with Slatebox Pro, $5 a month, or a balance.")
  assert.equal(agentUsedUpWords('member', 15, noOwn), "You've used today's 15 free agent requests. They come back tomorrow, or keep going now with Slatebox Pro, $5 a month, or a balance.")
  assert.equal(agentUsedUpWords('member', 15, own), "You've used today's 15 free agent requests. They come back tomorrow, or keep going now with Slatebox Pro, $5 a month, or a balance, or your own key.")
  // with nothing more for saving or confirming, the words never promise more
  assert.equal(agentUsedUpWords('guest', 5, withAgent({ unconfirmedPerDay: 5 })), "You've used today's 5 free agent requests. They come back tomorrow. Save your work to keep your slate.")
  assert.equal(agentUsedUpWords('unconfirmed', 8, withAgent({ memberPerDay: 8 }, { ownKeys: false })), "You've used today's 8 free agent requests. They come back tomorrow, or keep going now with Slatebox Pro, $5 a month, or a balance.")
  // a balance too low keeps the meter's own ending; a frozen balance keeps its code
  const low = decide(member, { estimateMicros: 2000, usage: { agentToday: { uses: 15 } }, wallets: { personal: { balanceMicros: 1, heldMicros: 0, recentTopUpMicros: 0 } } })
  assert.equal(low.message, `${agentUsedUpWords('member', 15, own)} Your balance is too low for this request.`)
  const frozen = decide(member, { estimateMicros: 2000, usage: { agentToday: { uses: 15 } }, wallets: { personal: { balanceMicros: 9e9, frozen: true } } })
  assert.equal(frozen.code, 'frozen')
  assert.ok(frozen.message.startsWith("You've used today's free agent requests. "))
  // the summary a person (or a guest) reads
  assert.deepEqual(agentAllowanceSummary({ person: { ...member }, usage: { agentToday: { uses: 4 } }, settings: own }), { tier: 'member', perDay: 15, left: 11, words: 'You have 11 free agent requests left today.' })
  assert.equal(agentAllowanceSummary({ person: { ...guestPerson }, usage: { agentToday: { uses: 5 } }, settings: own }).words, agentUsedUpWords('guest', 5, own))
  assert.equal(agentAllowanceSummary({ person: { ...member, freeStopped: true }, settings: own }).left, 0)
  assert.equal(agentAllowanceSummary({ person: { ...withPro }, settings: own }), null)
  // the low-water notice in a slate's conversation
  assert.equal(AGENT_LOW_NOTICE, 2)
  const openai = read('web/app/server/methods/openai.js')
  assert.match(openai, /await agentLeftNotice\(action, args\?\.shareId\)/)
  assert.match(openai, /left > AGENT_LOW_NOTICE/)
  // copy rules: agent, not AI; US spelling
  const said = [0, 1, 4].map(agentLeftWords)
  for (const tier of ['guest', 'unconfirmed', 'member']) for (const settings of [own, noOwn]) said.push(agentUsedUpWords(tier, 5, settings))
  said.push(...['address', 'cloud', 'paused'].map(agentPausedWords), agentAllowanceSummary({ person: { ...guestPerson }, settings: own }).words)
  for (const words of said) {
    assert.doesNotMatch(words, /\bAI\b/, words)
    assert.doesNotMatch(words, /colour|organis|licence|cancelled|favour|upgrade|unlock/i, words)
    assert.match(words, /agent/, words)
  }
})

// ---------- self-host and the other paths ----------
test('self-host is untouched: no meter, so no allowance, no counts and no payment words; a guest there still saves first', () => {
  assert.equal(meteringEnabled({ public: { env: 'selfhost' }, metering: { enabled: true } }), false)
  assert.equal(meteringEnabled({ public: { env: 'selfhost' } }), false)
  const meter = read('web/app/server/metering/meteor.js')
  // a guest may ask only where the meter runs (there is no allowance to bound it elsewhere)
  assert.match(meter, /if \(user\.isAnonymous && \(!guestMayAsk\(feature\) \|\| !meterOn\(\)\)\) return false/)
  assert.match(meter, /const guestMayAsk = feature => GUEST_FEATURES\.includes\(feature\) \|\| AGENT_FEATURES\.includes\(feature\)/)
  // the admin tab shows only where the meter runs
  assert.match(read('web/app/imports/ui/pages/admin/ai/AIControl.jsx'), /tabs = TABS\.filter\(\(t\) => !t\.metered \|\| Meteor\.settings\.public\?\.metered === true\)/)
  // the self-host docs never speak of prices for it
  for (const doc of ['docs/self-host.md', 'self-host/README.md']) {
    let text = ''
    try { text = read(doc) } catch { continue }
    assert.doesNotMatch(text, /free agent allowance|agent requests a day/i, doc)
  }
})

test('the methods: a person\'s (or guest\'s) own allowance today, and the admin\'s view and change behind the administrator check', () => {
  const meter = read('web/app/server/metering/meteor.js')
  const body = name => meter.slice(meter.indexOf(`async '${name}'`), meter.indexOf(`async '${name}'`) + 1600)
  assert.match(body('meter.agentAllowance'), /if \(!user \|\| !meterOn\(\)\) return null/)
  for (const name of ['meter.agentAllowanceAdmin', 'meter.setAgentAllowance']) assert.match(body(name), /if \(!await isUberMensch\(/, name)
  assert.match(body('meter.setAgentAllowance'), /checkAgentAllowance\(/)
  assert.match(body('meter.setAgentAllowance'), /Audit\.insertAsync\(\{ type: 'agent-allowance-changed'/)
  const constants = read('web/app/imports/api/common/constants.js')
  for (const name of ['meter.agentAllowance', 'meter.agentAllowanceAdmin', 'meter.setAgentAllowance']) assert.ok(constants.includes(`'${name}'`), name)
  // the admin form: only what changed, dollars to micro-dollars, wrong input in words
  const form = agentAllowanceForm(DEFAULT_AGENT_ALLOWANCE)
  assert.deepEqual([form.guestPerDay, form.personMicrosPerDay, form.cloudMicrosPerDay], ['5', '0.15', '20'])
  assert.deepEqual(agentAllowanceInput({ ...form, guestPerDay: '3', cloudMicrosPerDay: '25' }, DEFAULT_AGENT_ALLOWANCE), { guestPerDay: 3, cloudMicrosPerDay: 25_000_000 })
  assert.throws(() => agentAllowanceInput({ guestPerDay: 'many' }, DEFAULT_AGENT_ALLOWANCE), /enter a number/)
  assert.throws(() => agentAllowanceInput({ guestPerDay: '2.5' }, DEFAULT_AGENT_ALLOWANCE), /whole number/)
  // the stale-hold sweep releases this allowance's holds too
  assert.match(meter, /agentHeldMicros: 0, updated: now/)
  // the workshop entry points let a guest in within it
  assert.match(read('web/app/server/methods/workshops.js'), /async function guestRefused\(user, feature\)/)
})

// ---------- the growth funnel ----------
test('the growth funnel sees it: "asked the agent for free" and "used up a day\'s free requests", once per account, beside the funnel', async () => {
  assert.deepEqual([...AGENT_STEPS], ['agent', 'agent-limit'])
  assert.ok(AGENT_STEPS.every(step => !STEPS.includes(step)), 'never inside the funnel\'s shares')
  // the meter tells the funnel when a free request is taken, and when it was the day's last
  const meter = read('web/app/server/metering/meteor.js')
  assert.match(meter, /growthStep\(userId, 'agent'\)\n\s*if \(left <= 0\) growthStep\(userId, 'agent-limit'\)/)
  const seen = []
  await meterWorld({ person: { ...guestPerson }, settings: withAgent({ guestPerDay: 2 }), address: ADDRESS })
  const { createMeter } = await import('../web/app/server/metering/meter-core.mjs')
  assert.match(createMeter.toString(), /onAgentAllowance/)
  // through the funnel's own step: counted once per account
  const rows = new Map()
  const people = new Map([['g1', { _id: 'g1', source: 'hn', campaign: null, firstDay: '2026-11-30', steps: {} }]])
  const days = { async updateOne(filter, update) { const row = rows.get(filter._id) || { ...update.$setOnInsert, n: 0 }; row.n += update.$inc.n; rows.set(filter._id, row) } }
  const peopleStore = {
    async findOne(filter) { return people.get(filter._id) ? structuredClone(people.get(filter._id)) : null },
    async updateOne(filter, update) {
      const person = people.get(filter._id)
      const key = Object.keys(filter).find(k => k.startsWith('steps.'))
      if (!person || (key && person.steps[key.slice(6)] !== undefined)) return { modifiedCount: 0 }
      for (const [k, v] of Object.entries(update.$set || {})) person.steps[k.slice(6)] = v
      return { modifiedCount: 1 }
    },
  }
  const events = { async insertOne() {} }
  const funnel = createGrowthFunnel({ events, days, people: peopleStore, io: {}, on: () => true, now: () => Date.UTC(2026, 10, 30, 12), log: { warn() {} } })
  assert.equal(await funnel.step({ userId: 'g1', step: 'agent' }), true)
  assert.equal(await funnel.step({ userId: 'g1', step: 'agent' }), false)
  assert.equal(await funnel.step({ userId: 'g1', step: 'agent-limit' }), true)
  seen.push(...[...rows.values()].map(r => [r.step, r.n]))
  assert.deepEqual(seen, [['agent', 1], ['agent-limit', 1]])
  // the Growth page's totals and weeks carry them apart from the steps
  const summary = growthSummary([...rows.values()], { now: Date.UTC(2026, 10, 30, 12), weeks: 2 })
  assert.deepEqual(summary.totals.agent, { agent: 1, 'agent-limit': 1 })
  assert.deepEqual(Object.keys(summary.totals.steps), STEPS)
  assert.equal(summary.byWeek.at(-1).agent.agent, 1)
  assert.match(read('web/app/imports/ui/pages/admin/Growth.jsx'), /<FreeAgent totals=\{data\.totals\} byWeek=\{data\.byWeek\} \/>/)
})

test('record: what Slatebox paid shows on the admin page (today\'s spend and uses by tier) and inside the shared budget', async () => {
  const w = await meterWorld({ person: { ...guestPerson }, settings: cloud(), address: ADDRESS })
  await ask('workshop', 7000)
  const month = counter(w, `global:${monthKey(NOW)}`)
  assert.deepEqual([month.freeMicros, month.allowanceMicros, month['allowanceByFeature.workshop']], [7000, 7000, 7000])
  const today = counter(w, `global:${dayKey(NOW)}`)
  assert.deepEqual([today.freeMicros, today.agentMicros, today.agentUses, today['agentUsesBy.guest']], [7000, 7000, 1, 1])
  const meter = read('web/app/server/metering/meteor.js')
  assert.match(meter, /agentAllowance: settings\.agentAllowance, agentToday: await agentToday\(now\)/)
  assert.match(read('web/app/imports/ui/pages/admin/FreeBudget.jsx'), /data\.agentToday\?\.uses/)
  void HOUR
})
