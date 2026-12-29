// The free agent allowance (owner, 2026-11-30: "yes free agent allowance for everyone"). On Slatebox Cloud
// (proRequiredFrom 'now') a guest or a brand-new member could not ask the agent anything without Pro, a
// balance or an own key, and confirming an email unlocked nothing. Now a guest gets a few agent requests a
// day, a member who saved their work a few more, a confirmed member more again, paid by Slatebox on its own
// models and capped per person, per network address, per person's spend and for all of Cloud a day. Past
// it, the meter as before. Never voice, images, presentations or Slatebox Live; self-host has no meter.
import { agentCountNote } from '../web/app/imports/ui/components/billing/agent-count.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { meterWorld, NOW } from './fixtures/meter-world.mjs'
import { AGENT_SHARE_MESSAGE, chargeFixed, chargeProviderCall, countAgentRequest, installMeter, runAIAction } from '../web/app/server/metering/context.mjs'
import { COPY, DEFAULT_METERING, OWN_KEY_COPY, PLAN_PAID_FEATURES, VOICE_METER_FEATURES, dayKey, meteringEnabled, monthKey, resolveMetering, route } from '../web/app/server/metering/policy.mjs'
import {
  AGENT_FEATURES, AGENT_FIELD, AGENT_LOW_NOTICE, DEFAULT_AGENT_ALLOWANCE, agentAllowanceCheck, agentAllowanceSummary, agentLeftWords, agentPerDay,
  agentPausedWords, agentTier, agentUsedUpWords, countAgentUse, holdAgentAllowance, holdShare, HOLD_ESTIMATES, releaseAgentAllowance, resolveAgentAllowance,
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
    guestPerDay: 10, unconfirmedPerDay: 13, memberPerDay: 15, guestPerAddressPerDay: 40, memberPerAddressPerDay: 75,
    guestMicrosPerAddressPerDay: 2_000_000, personMicrosPerDay: 600_000, guestCloudMicrosPerDay: 7_000_000, cloudMicrosPerDay: 20_000_000,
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
  // guests and unconfirmed members (accounts that cost nothing to make) may use at most about a third of Cloud's day
  assert.ok(d.guestCloudMicrosPerDay * 2 < d.cloudMicrosPerDay)
  // the person's cap is a backstop: a member's day of drafts at the catalogue's estimate ($0.03) fits inside it,
  // and so does one place's guests' day of them
  assert.ok(d.memberPerDay * 30_000 <= d.personMicrosPerDay)
  assert.ok(d.guestPerAddressPerDay * 30_000 <= d.guestMicrosPerAddressPerDay)
  // the site and the docs state these from the app's figures (scripts/pro-figures.mjs freeAgent)
  const proFigures = JSON.parse(read('web/app/imports/api/pro/pro-figures.json'))
  assert.deepEqual([proFigures.freeAgent.guestPerDay, proFigures.freeAgent.unconfirmedPerDay, proFigures.freeAgent.memberPerDay], [d.guestPerDay, d.unconfirmedPerDay, d.memberPerDay])
  assert.match(proFigures.freeAgent.sentence, /^Free on Slatebox Cloud every day, with no Pro: 15 agent requests once you confirm your email, 13 once you save your work, 10 as a guest\./)
  const example = JSON.parse(read('web/app/settings.example.json'))
  assert.deepEqual(example.metering.agentAllowance, { ...DEFAULT_AGENT_ALLOWANCE })
  assert.match(example.metering['//agentAllowance'], /Slatebox Cloud only/)
  assert.match(example.metering['//agentAllowance'], /never voice, images, presentations or Slatebox Live/)
})

test('settings: the operator sets them (checked at start), an administrator\'s stored value wins, a wrong stored value is left out, 0 turns a part off', () => {
  assert.equal(resolveMetering({ deploy: { agentAllowance: { guestPerDay: 3 } } }).agentAllowance.guestPerDay, 3)
  assert.equal(resolveMetering({ deploy: { agentAllowance: { guestPerDay: 3 } }, stored: { agentAllowance: { guestPerDay: 7 } } }).agentAllowance.guestPerDay, 7)
  assert.equal(resolveMetering({ stored: { agentAllowance: { guestPerDay: 'lots', memberPerDay: 9 } } }).agentAllowance.guestPerDay, DEFAULT_AGENT_ALLOWANCE.guestPerDay)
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
  const tiers = [[guestPerson, 'guest', 10], [unconfirmed, 'unconfirmed', 13], [member, 'member', 15]]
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

test('what: the agent on a slate, the canvas, board drafts and their conversations, custom shapes, Auto-organize; never voice, images, presentations, library review, outside agents, recipes or Slatebox Live', () => {
  // Restated (project folders, 2026-11-30): Auto-organize with the agent is an agent request too.
  // Restated (picture or document to diagram, 2026-11-30): reading a picture or document into a diagram is one too.
  // Restated (walkthroughs, 2026-12-01): a saved walkthrough's transcript and its chapter titles and summary are two
  // (free gets a few walkthroughs with transcripts; Pro covers the rest).
  // Restated (Living architecture, owner 2026-12-01): its architect describing a repository is one too; other recipes are not.
  // Restated (courses, 2026-12-03): the agent proposing a course outline or drafting one of its steps is one too.
  // Restated (infographics, owner 2026-12-02): planning an infographic is one, and so is its hero picture (an image, but
  // on the agent allowance by the owner's word, capped per infographic); other images stay their own kinds.
  assert.deepEqual([...AGENT_FEATURES], ['welcome', 'generation', 'workshop', 'lane-chat', 'map-chat', 'shape', 'project-organize', 'picture-diagram', 'roster-picture', 'walkthrough-listen', 'walkthrough', 'architecture', 'infographic', 'infographic-hero', 'design', 'course-build'])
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

test('a guest: 10 a day; saving their work gives 3 more at once (the request they saved for runs); confirming gives 2 more', async () => {
  const person = { ...guestPerson }
  const w = await meterWorld({ person, settings: cloud(), address: ADDRESS })
  for (let i = 0; i < 10; i++) assert.equal(await ask('workshop'), 'allowance')
  await assert.rejects(ask('workshop'), error => error.error === 'guest' && error.reason === "You've used today's 10 free agent requests. Save your work to get 3 more today, or come back tomorrow.")
  // the guest saves their work: the same account, now a member whose email is not confirmed
  Object.assign(person, { anonymous: false })
  for (let i = 0; i < 3; i++) assert.equal(await ask('workshop'), 'allowance', `after saving ${i + 1}`)
  await assert.rejects(ask('workshop'), error => error.error === 'pro'
    && error.reason === "You've used today's 13 free agent requests. Confirm your email to get 2 more today. Past those, keep going with Slatebox Pro, $5 a month, or a balance, or your own key.")
  // confirmed
  Object.assign(person, { emailVerified: true })
  for (let i = 0; i < 2; i++) assert.equal(await ask('workshop'), 'allowance', `after confirming ${i + 1}`)
  await assert.rejects(ask('workshop'), error => error.error === 'pro' && /^You've used today's 15 free agent requests\./.test(error.reason))
  assert.equal(dayRow(w)[AGENT_FIELD], 15, 'one count for the day, whatever the account became')
  const today = counter(w, `global:${dayKey(NOW)}`)
  assert.deepEqual([today['agentUsesBy.guest'], today['agentUsesBy.unconfirmed'], today['agentUsesBy.member']], [10, 3, 2])
  // guests and unconfirmed members share the place's guest count; a confirmed member counts on the members' one
  assert.equal(counter(w, `address:agent-guest:${ADDRESS}:${dayKey(NOW)}`)[AGENT_FIELD], 13)
  assert.equal(counter(w, `address:agent:${ADDRESS}:${dayKey(NOW)}`)[AGENT_FIELD], 2)
})

test('a guest or an unconfirmed member whose network address is not known gets none (accounts like theirs cost nothing to make); a confirmed member does', async () => {
  // in plain words, never "save your work to ask the agent" (saving would not bring any here either)
  const none = "Free agent requests aren't available on this connection just now."
  for (const proxy of [null, '10.0.0.5']) {
    await meterWorld({ person: guestPerson, settings: cloud(), address: proxy })
    await assert.rejects(ask(), error => error.error === 'guest' && error.reason === `${none} Save your work and confirm your email to keep using the agent.` && error.reason !== GUEST_AGENT_REASON, String(proxy))
    await meterWorld({ person: unconfirmed, settings: cloud(), address: proxy })
    await assert.rejects(ask(), error => error.error === 'pro' && error.reason === `${none} ${OWN_KEY_COPY.getProUnverified}`, String(proxy))
  }
  // the pre-check that offers drafting at all sees the same (meteor.js precheck)
  assert.match(read('web/app/server/metering/meteor.js'), /if \(agent && first\.decision\.allowance\.tier !== 'member' && !callerAddress\(\)\) return routeFor\(\{ user, kind: 'ai', feature, estimateMicros, allowanceTaken: 'no-address' \}\)/)
  // a call with a token (API, exec, MCP) often comes from an agent vendor's servers: its address is never a person's
  assert.match(read('web/app/server/metering/meteor.js'), /const address = connection \|\| \(context\?\.via === 'app' && context\.address\) \|\| null/)
  // someone whose own address is Cloudflare's (WARP, Private Relay) is counted by it like anyone
  await meterWorld({ person: guestPerson, settings: cloud(), address: '104.28.0.1' })
  assert.equal(await ask(), 'allowance')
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
  assert.deepEqual([place.code, place.message], ['guest', 'Free agent requests from this network are used up for today. They come back tomorrow. Save your work and confirm your email to keep using the agent.'])
  // (launch 2026-12-05) saving alone brings nothing under a network's guest share (an unconfirmed member shares it);
  // the way on names confirming an email. Other paused reasons keep the plain save line.
  assert.match(place.message, /confirm your email/)
  const cloudPaused = decide(guestPerson, { allowanceTaken: 'cloud' })
  assert.ok(!/confirm your email/.test(cloudPaused.message) && /Save your work to keep your slate\.$/.test(cloudPaused.message), cloudPaused.message)
  // and guest accounts are rate-limited per address when they are made (limits.mjs)
  assert.match(read('web/app/server/metering/limits.mjs'), /method: 'users\.createAnonymous', per: 'address'/)
})

test('a person\'s spend cap is a backstop: each request holds only its share; reaching it says so plainly, never "used today\'s N"', async () => {
  const w = await meterWorld({ person: member, settings: withAgent({ personMicrosPerDay: 60_000 }), address: ADDRESS })
  // each request holds its share (here 5 x the 2,000 estimate) and then spends 25,000 (stopped at its share after the call)
  assert.equal(await ask('welcome', 25_000), 'allowance')
  assert.equal(await ask('welcome', 25_000), 'allowance')
  // 10,000 left: a request's estimate (2,000) still fits, held at what is left
  assert.equal(await ask('welcome', 9_000), 'allowance')
  assert.equal(dayRow(w).agentMicros, 59_000)
  const limit = "Today's free agent use has reached its daily limit. It comes back tomorrow."
  await assert.rejects(ask('welcome', 2000), error => error.error === 'pro' && error.reason.startsWith(`${limit} `) && !/used today's/.test(error.reason) && error.reason.includes('Slatebox Pro'))
  assert.equal(dayRow(w)[AGENT_FIELD], 3, 'the refused request took no use')
  assert.equal(dayRow(w).agentHeldMicros, 0)
  // a guest is not promised more for saving their work: saving keeps the same day
  const guest = decide(guestPerson, { allowanceTaken: 'person' })
  assert.deepEqual([guest.code, guest.message], ['guest', `${limit} Save your work to keep your slate.`])
  // the summary says the same, with no count
  const summary = agentAllowanceSummary({ person: { ...member }, usage: { agentToday: { uses: 3, spentMicros: 600_000 } }, settings: cloud() })
  assert.deepEqual([summary.left, summary.paused, summary.words], [0, true, limit])
})

test('a request larger than a whole day of free use says that, never that today is used up', async () => {
  const w = await meterWorld({ person: guestPerson, settings: withAgent({ personMicrosPerDay: 60_000 }), address: ADDRESS })
  const words = 'This takes more than the free agent use of one day.'
  // an infographic is priced whole before it starts (infographics/cost.mjs), and is asked for as the day's first request
  await assert.rejects(runAIAction({ feature: 'infographic', estimateMicros: 1_160_000, ceilingMicros: 1_160_000 }, async () => 'never runs'),
    error => error.error === 'guest' && error.reason === `${words} Save your work to keep your slate.` && !/daily limit|tomorrow/.test(error.reason))
  assert.ok(!dayRow(w)?.[AGENT_FIELD] && !dayRow(w)?.agentHeldMicros, 'it took no use and holds nothing')
  // the next ordinary request still runs
  assert.equal(await ask('welcome', 2000), 'allowance')
  assert.ok(decide(member, { allowanceTaken: 'too-large' }).message.startsWith(`${words} `))
})

test('one running draft never blocks the next message: a request holds its share, not the person\'s whole day', async () => {
  // a member's first draft: generation's estimate is 30,000, so its share is 150,000 of the $0.60
  assert.equal(holdShare({ ceilingMicros: 200_000, estimateMicros: 30_000, personLeft: 600_000, usesLeft: 15 }), 150_000)
  assert.equal(HOLD_ESTIMATES, 5)
  // a guest's: 600,000 over 5 uses
  assert.equal(holdShare({ ceilingMicros: 200_000, estimateMicros: 30_000, personLeft: 600_000, usesLeft: 5 }), 120_000 + 30_000)
  // never past the feature's ceiling, never below its estimate
  assert.equal(holdShare({ ceilingMicros: 50_000, estimateMicros: 2000, personLeft: 10_000_000, usesLeft: 1 }), 50_000)
  assert.equal(holdShare({ ceilingMicros: 50_000, estimateMicros: 2000, personLeft: 0, usesLeft: 1 }), 10_000)
  assert.equal(holdShare({ ceilingMicros: 1000, estimateMicros: 2000, personLeft: 0, usesLeft: 1 }), 2000)
  const w = await meterWorld({ person: member, settings: cloud(), address: ADDRESS })
  let release
  const running = runAIAction({ feature: 'generation' }, () => new Promise(resolve => { release = resolve }))
  await new Promise(r => setTimeout(r, 20))
  assert.equal(dayRow(w).agentHeldMicros, 150_000)
  // the next message (routing) and a drawing still run while the draft holds its share
  assert.equal(await ask('welcome', 2000, { countsAsDraft: false }), 'allowance')
  assert.equal(await ask('workshop', 3000), 'allowance')
  release()
  await running
  assert.equal(dayRow(w).agentHeldMicros, 0)
  // a request stopped at its share says so in the allowance's words
  await meterWorld({ person: member, settings: cloud(), address: ADDRESS })
  const stopped = await runAIAction({ feature: 'welcome' }, () => chargeProviderCall({ ref: 'big-' + refs++, provider: 'p', model: 'm', usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 }, costMicros: 45_000 }))
  assert.deepEqual(stopped, { stop: true, abortMessage: AGENT_SHARE_MESSAGE })
  // while its own requests hold all that is left, a person is told to wait, never that the day is used
  assert.deepEqual([decide(member, { allowanceTaken: 'busy' }).message], ['Your last agent request is still running. Try again in a moment.'])
})

test('Cloud-wide cap: when all free agent requests have cost $20 today, they pause until midnight UTC, for everyone, in plain words', async () => {
  const w = await meterWorld({ person: member, settings: withAgent({ cloudMicrosPerDay: 50_000 }), address: ADDRESS })
  // a request needs its whole share (here 40,000 of a member's $0.60 over 15, within welcome's 50,000 ceiling) left under
  // Cloud's day, so Cloud's cap is passed by at most one provider call
  assert.equal(await ask('welcome', 15_000), 'allowance')
  await assert.rejects(ask('welcome', 2000), error => error.error === 'pro' && error.reason.startsWith('Free agent requests are paused for the rest of today (UTC). ') && error.reason.includes('Slatebox Pro'))
  assert.equal(counter(w, `global:${dayKey(NOW)}`).agentMicros, 15_000)
  // the same with a smaller share: 30,000 a day spread so each request needs only 10,000 (personMicrosPerDay 150,000)
  const s = await meterWorld({ person: member, settings: withAgent({ cloudMicrosPerDay: 30_000, personMicrosPerDay: 150_000 }), address: ADDRESS })
  assert.equal(await ask('welcome', 15_000), 'allowance')
  assert.equal(await ask('welcome', 4_000), 'allowance')
  // 11,000 left: one more fits its 10,000 share; then 9,000 left does not
  assert.equal(await ask('welcome', 2_000), 'allowance')
  await assert.rejects(ask('welcome', 2000), error => error.reason.startsWith('Free agent requests are paused for the rest of today (UTC). '))
  assert.equal(counter(s, `global:${dayKey(NOW)}`).agentMicros, 21_000)
  // a guest is told the same, and to save their work
  const guestWords = decide(guestPerson, { allowanceTaken: 'cloud' })
  assert.deepEqual([guestWords.code, guestWords.message], ['guest', 'Free agent requests are paused for the rest of today (UTC). Save your work to keep your slate.'])
  // the shared budget's AI pause stops it too (words for the month, not "today"), and its smaller-drafts stage shrinks it
  const budget = DEFAULT_METERING.budget
  const paused = decide(member, { global: { monthFreeMicros: budget.monthlyMicros * 1.1 } })
  assert.equal(paused.ok, false)
  assert.ok(paused.message.startsWith("Free agent requests are paused for now while Slatebox's shared budget recovers. "), paused.message)
  assert.doesNotMatch(paused.message, /rest of today/)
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
  // the spend: each request holds its share (here 10,000: 5 x welcome's 2,000 estimate) until it ends, so the
  // person's backstop (100,000) is never passed, and the requests that did not fit are refused, never sent
  const s = await meterWorld({ person: member, settings: withAgent({ personMicrosPerDay: 100_000 }), address: ADDRESS })
  let running = 0, most = 0
  const slow = () => runAIAction({ feature: 'welcome' }, async () => {
    running++; most = Math.max(most, running)
    await new Promise(r => setTimeout(r, 5))
    await chargeProviderCall({ ref: 'slow-' + refs++, provider: 'p', model: 'm', usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 }, costMicros: 2000 })
    running--
  })
  const burst = await Promise.allSettled(Array.from({ length: 14 }, slow))
  assert.equal(burst.filter(r => r.status === 'fulfilled').length, 10)
  assert.equal(most, 10)
  // the refused ones are told a request of theirs is still running, not that the day is used
  assert.ok(burst.filter(r => r.status === 'rejected').every(r => r.reason.reason === 'Your last agent request is still running. Try again in a moment.'))
  assert.equal(dayRow(s).agentHeldMicros, 0)
  assert.ok((dayRow(s).agentMicros || 0) <= 100_000)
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

test('a request that is not a draft (routing a conversation message) takes no use, but needs one left; routed to an edit, it takes one', async () => {
  const w = await meterWorld({ person: member, settings: cloud(), address: ADDRESS })
  assert.equal(await ask('welcome', 500, { countsAsDraft: false }), 'allowance')
  assert.equal(dayRow(w)[AGENT_FIELD] || 0, 0)
  assert.equal(dayRow(w).agentMicros, 500, 'its cost still counts on the person\'s and Cloud\'s day')
  // routed to an edit of the slate (openai.js routeSlateMessage): one of today's uses, the address's too
  const edit = await runAIAction({ feature: 'welcome', countsAsDraft: false }, async action => {
    await chargeProviderCall({ ref: 'route-' + refs++, provider: 'p', model: 'm', usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 }, costMicros: 500 })
    const counted = await countAgentRequest()
    return [counted, action.agentAllowance]
  })
  assert.deepEqual(edit, [true, { tier: 'member', perDay: 15, left: 14 }])
  assert.equal(dayRow(w)[AGENT_FIELD], 1)
  assert.equal(counter(w, `address:agent:${ADDRESS}:${dayKey(NOW)}`)[AGENT_FIELD], 1)
  assert.equal(counter(w, `global:${dayKey(NOW)}`).agentUses, 1)
  assert.match(read('web/app/server/methods/openai.js'), /if \(!await countAgentRequest\(\)\) \{\n\s*return \{ delegated: true \}/)
  for (let i = 0; i < 14; i++) await ask()
  await assert.rejects(ask('welcome', 500, { countsAsDraft: false }), error => error.error === 'pro')
  assert.equal(counter(w, `global:${dayKey(NOW)}`).agentUses, 15)
})

test('abuse: many guests on one address making only routing calls (no use taken) are bounded by the address\'s count and spend', async () => {
  const rows = new Map()
  const io = {
    async get(_, key) { return rows.get(key) ? { ...rows.get(key) } : null },
    async incIf(_, key, inc, guards) { const row = rows.get(key) || {}; if (!guardsPass(row, guards)) return false; for (const [k, v] of Object.entries(inc)) row[k] = (row[k] || 0) + v; rows.set(key, row); return true },
    async add(_, key, fields) { const row = rows.get(key) || {}; for (const [k, v] of Object.entries(fields)) row[k] = (row[k] || 0) + v; rows.set(key, row) },
  }
  const d = DEFAULT_AGENT_ALLOWANCE
  const address = 'address:agent-guest:198.51.100.7:d'
  const route = (who, counts = false) => holdAgentAllowance(io, {
    tier: 'guest', perDay: 5, perAddress: 20, counts, keys: { day: `user:${who}:d`, global: 'g', globalDay: 'gd', address }, ceilingMicros: 50_000, estimateMicros: 2000,
    globalCap: 1e12, personMicrosPerDay: d.personMicrosPerDay, cloudMicrosPerDay: d.cloudMicrosPerDay, guestCloudMicrosPerDay: d.guestCloudMicrosPerDay,
    guestMicrosPerAddressPerDay: d.guestMicrosPerAddressPerDay, now: NOW,
  })
  // 500 fresh guests, each routing until refused, spending all it holds (the worst case): never past the address's $1
  let served = 0
  for (let g = 0; g < 500; g++) {
    const hold = await route('g' + g)
    if (!hold.ok) { assert.equal(hold.code, 'address'); continue }
    served++
    // the request spends all it held (record.mjs moves it from held to spent on the address's row too)
    for (const key of [`user:g${g}:d`, 'gd', address]) await io.add('counters', key, { agentMicros: hold.holdMicros, agentHeldMicros: -hold.holdMicros })
    await io.add('counters', 'gd', { agentGuestMicros: hold.holdMicros, agentGuestHeldMicros: -hold.holdMicros })
  }
  assert.ok(served > 0)
  assert.ok(rows.get(address).agentMicros <= d.guestMicrosPerAddressPerDay, String(rows.get(address).agentMicros))
  assert.ok(rows.get('gd').agentMicros <= d.guestMicrosPerAddressPerDay)
  // a counted request from there is refused too
  assert.equal((await route('late', true)).code, 'address')
  // and a guest at an address whose count is used up may not route either (one left at the address is needed)
  rows.set('address:agent-guest:192.0.2.9:d', { [AGENT_FIELD]: 20 })
  const used = await holdAgentAllowance(io, { tier: 'guest', perDay: 5, perAddress: 20, counts: false, keys: { day: 'user:x:d', global: 'g', globalDay: 'gd2', address: 'address:agent-guest:192.0.2.9:d' },
    ceilingMicros: 50_000, estimateMicros: 2000, globalCap: 1e12, personMicrosPerDay: d.personMicrosPerDay, cloudMicrosPerDay: d.cloudMicrosPerDay, now: NOW })
  assert.equal(used.code, 'address')
})

test('abuse, end to end: many guests on one address whose messages are only routed to edits move the address\'s count and never drain Cloud\'s day', async () => {
  // the review's drain: fresh guests from one place, each sending slate-edit messages only (routeSlateMessage,
  // feature 'welcome', countsAsDraft false, then countAgentRequest when the edit is chosen), through the real meter
  const person = { ...guestPerson, id: 'g0' }
  const w = await meterWorld({ person, settings: cloud(), address: ADDRESS })
  const d = DEFAULT_AGENT_ALLOWANCE
  let edits = 0, refusedEdits = 0, refused = 0
  for (let g = 0; g < 200; g++) {
    person.id = 'g' + g
    for (let i = 0; i < 6; i++) {
      try {
        const counted = await runAIAction({ feature: 'welcome', countsAsDraft: false }, async () => {
          await chargeProviderCall({ ref: 'drain-' + refs++, provider: 'p', model: 'm', usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 }, costMicros: 5000 })
          return countAgentRequest()
        })
        if (counted) edits++
        else refusedEdits++
      } catch (error) {
        assert.equal(error.error, 'guest', error.reason)
        refused++
      }
    }
  }
  const day = dayKey(NOW)
  // the address's count moved with every edit, and stopped at its 20
  assert.equal(counter(w, `address:agent-guest:${ADDRESS}:${day}`)[AGENT_FIELD], d.guestPerAddressPerDay)
  assert.equal(edits, d.guestPerAddressPerDay)
  assert.ok(refused > 1000, `then the address is refused: ${refused}`)
  // what the whole place cost stays inside its own $1, far from Cloud's day or the new accounts' part
  const today = counter(w, `global:${day}`)
  assert.ok(today.agentMicros <= d.guestMicrosPerAddressPerDay, String(today.agentMicros))
  assert.ok(today.agentMicros < d.guestCloudMicrosPerDay && today.agentMicros < d.cloudMicrosPerDay)
  assert.equal(today.agentUses, edits)
  assert.ok(refusedEdits <= 1, 'routing needs one left at the address, so an edit is almost never refused after the fact')
  // a confirmed member at the same address still gets theirs
  Object.assign(person, member, { anonymous: false, id: 'm1' })
  assert.equal(await ask(), 'allowance')
})

test('abuse: guests and unconfirmed members have their own part of Cloud\'s day, so they can never lock out confirmed members', async () => {
  const rows = new Map()
  const io = {
    async get(_, key) { return rows.get(key) ? { ...rows.get(key) } : null },
    async incIf(_, key, inc, guards) { const row = rows.get(key) || {}; if (!guardsPass(row, guards)) return false; for (const [k, v] of Object.entries(inc)) row[k] = (row[k] || 0) + v; rows.set(key, row); return true },
    async add(_, key, fields) { const row = rows.get(key) || {}; for (const [k, v] of Object.entries(fields)) row[k] = (row[k] || 0) + v; rows.set(key, row) },
  }
  const caps = { globalCap: 1e12, personMicrosPerDay: 600_000, cloudMicrosPerDay: 200_000, guestCloudMicrosPerDay: 70_000, guestMicrosPerAddressPerDay: 1e9, now: NOW }
  // guests from many addresses: they take at most their 70,000 part, then are told so
  const guests = []
  for (let g = 0; g < 40; g++) {
    guests.push(await holdAgentAllowance(io, { tier: g % 2 ? 'guest' : 'unconfirmed', perDay: 5, perAddress: 20, keys: { day: `user:g${g}:d`, global: 'g', globalDay: 'gd', address: `address:agent-guest:10.${g}:d` },
      ceilingMicros: 50_000, estimateMicros: 2000, ...caps }))
  }
  assert.ok(rows.get('gd').agentGuestHeldMicros <= 70_000)
  // held by requests still running: nothing is used up yet, so they are told to try again
  assert.equal(guests.at(-1).code, 'crowded')
  // spent: over for the day
  const row = rows.get('gd')
  rows.set('gd', { ...row, agentMicros: 70_000, agentGuestMicros: 70_000, agentHeldMicros: 0, agentGuestHeldMicros: 0 })
  assert.equal((await holdAgentAllowance(io, { tier: 'guest', perDay: 5, perAddress: 20, keys: { day: 'user:late:d', global: 'g', globalDay: 'gd', address: 'address:agent-guest:11.0:d' }, ceilingMicros: 50_000, estimateMicros: 2000, ...caps })).code, 'guest-cloud')
  rows.set('gd', row)
  // a confirmed member still has the rest of the day
  const memberHold = await holdAgentAllowance(io, { tier: 'member', perDay: 15, perAddress: 75, keys: { day: 'user:m:d', global: 'g', globalDay: 'gd', address: 'address:agent:10.0:d' }, ceilingMicros: 50_000, estimateMicros: 2000, ...caps })
  assert.equal(memberHold.ok, true)
  // the words: no count; a guest hears members still have theirs, an unconfirmed member to confirm their email
  assert.equal(decide(guestPerson, { allowanceTaken: 'guest-cloud' }).message, 'Free agent requests for new accounts are paused for the rest of today (UTC). Members who confirmed their email still have theirs.')
  assert.ok(decide(unconfirmed, { allowanceTaken: 'guest-cloud' }).message.startsWith("Free agent requests for new accounts are paused for the rest of today (UTC). Confirm your email to use a member's. "))
  // the release gives back the guests' part too
  const hold = guests.find(h => h.ok)
  const before = rows.get('gd').agentGuestHeldMicros
  await releaseAgentAllowance(io, hold, { ok: false }, NOW)
  assert.equal(rows.get('gd').agentGuestHeldMicros, before - hold.holdMicros)
})

test('countAgentUse: a routed request takes its use only once, within the person\'s and the address\'s count', async () => {
  const rows = new Map([['d', { [AGENT_FIELD]: 4 }], ['a', { [AGENT_FIELD]: 0 }]])
  const io = {
    async get(_, key) { return rows.get(key) ? { ...rows.get(key) } : null },
    async incIf(_, key, inc, guards) { const row = rows.get(key) || {}; if (!guardsPass(row, guards)) return false; for (const [k, v] of Object.entries(inc)) row[k] = (row[k] || 0) + v; rows.set(key, row); return true },
    async add(_, key, fields) { const row = rows.get(key) || {}; for (const [k, v] of Object.entries(fields)) row[k] = (row[k] || 0) + v; rows.set(key, row) },
  }
  const hold = { agent: true, counted: false, field: AGENT_FIELD, tier: 'guest', perDay: 5, perAddress: 20, keys: { day: 'd', address: 'a', globalDay: 'gd' } }
  assert.deepEqual(await countAgentUse(io, hold, NOW), { ok: true, left: 0 })
  assert.deepEqual(await countAgentUse(io, hold, NOW), { ok: true, left: 0 }, 'once')
  assert.deepEqual([rows.get('d')[AGENT_FIELD], rows.get('a')[AGENT_FIELD], rows.get('gd').agentUses, rows.get('gd')['agentUsesBy.guest']], [5, 1, 1, 1])
  // none left: not counted, nothing changed
  const other = { ...hold, counted: false }
  assert.deepEqual(await countAgentUse(io, other, NOW), { ok: false })
  assert.equal(rows.get('d')[AGENT_FIELD], 5)
  // the address's count full: the person's use is given back
  rows.set('d2', { [AGENT_FIELD]: 0 }); rows.set('a2', { [AGENT_FIELD]: 20 })
  assert.deepEqual(await countAgentUse(io, { ...hold, counted: false, keys: { day: 'd2', address: 'a2', globalDay: 'gd' } }, NOW), { ok: false })
  assert.equal(rows.get('d2')[AGENT_FIELD], 0)
})

test('image search inside a free agent request is its own use (Pro or a balance), never the allowance', async () => {
  const w = await meterWorld({ person: member, settings: cloud(), address: ADDRESS })
  await assert.rejects(runAIAction({ feature: 'welcome' }, () => chargeFixed({ ref: 'img-' + refs++, kind: 'imageSearch', costMicros: 5000 })), error => error.error === 'pro-images')
  assert.equal(dayRow(w)[AGENT_FIELD] || 0, 0, 'the failed request gave its use back')
})

// ---------- the words ----------
test('a count of free requests says a big request can use several, while there are some left', () => {
  const note = 'A big request, like an infographic, can use several.'
  assert.equal(agentCountNote({ left: 3 }), note)
  for (const none of [{ left: 0 }, { left: 0, paused: true }, null]) assert.equal(agentCountNote(none), '')
  assert.match(readFileSync(new URL('../web/app/imports/ui/components/billing/Credits.jsx', import.meta.url), 'utf8'), /\{summary\.agentAllowance\.words\} \{agentCountNote\(summary\.agentAllowance\)\}/)
})

test('messages per state: what was free, what is left, then the way on; "agent", US spelling, own keys only where they are on', () => {
  assert.equal(agentLeftWords(3), 'You have 3 free agent requests left today.')
  assert.equal(agentLeftWords(1), 'You have 1 free agent request left today.')
  assert.equal(agentLeftWords(0), 'You have no free agent requests left today. They come back tomorrow.')
  const own = cloud(), noOwn = cloud({ ownKeys: false })
  assert.equal(agentUsedUpWords('guest', 10, own), "You've used today's 10 free agent requests. Save your work to get 3 more today, or come back tomorrow.")
  assert.equal(agentUsedUpWords('unconfirmed', 13, noOwn), "You've used today's 13 free agent requests. Confirm your email to get 2 more today. Past those, keep going with Slatebox Pro, $5 a month, or a balance.")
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
  assert.deepEqual(agentAllowanceSummary({ person: { ...member }, usage: { agentToday: { uses: 4 } }, settings: own }), { tier: 'member', perDay: 15, left: 11, low: false, words: 'You have 11 free agent requests left today.' })
  assert.deepEqual(agentAllowanceSummary({ person: { ...member }, usage: { agentToday: { uses: 13 } }, settings: own }), { tier: 'member', perDay: 15, left: 2, low: true, words: 'You have 2 free agent requests left today.' })
  // paused or stopped: the reason, never "You've used today's N" to someone who used none
  const budget = DEFAULT_METERING.budget
  const pausedSummary = agentAllowanceSummary({ person: { ...member }, settings: own, level: budget.pauseAiAt })
  assert.deepEqual([pausedSummary.left, pausedSummary.paused, pausedSummary.words], [0, true, "Free agent requests are paused for now while Slatebox's shared budget recovers."])
  assert.equal(agentAllowanceSummary({ person: { ...member, freeStopped: true }, settings: own }).words, 'Free agent requests are not available on this account.')
  // at the shared budget's smaller-drafts stage, the "N more" is that stage's
  const level = budget.smallerAiAt
  const g = agentPerDay('guest', own, level), u = agentPerDay('unconfirmed', own, level), m = agentPerDay('member', own, level)
  assert.ok(g < 10 && u < 13 && m < 15)
  assert.equal(agentUsedUpWords('guest', g, own, level), `You've used today's ${g} free agent ${g === 1 ? 'request' : 'requests'}. ${u - g > 0 ? `Save your work to get ${u - g} more today, or come back tomorrow.` : 'They come back tomorrow. Save your work to keep your slate.'}`)
  assert.ok(agentUsedUpWords('unconfirmed', u, own, level).includes(m - u > 0 ? `Confirm your email to get ${m - u} more today.` : 'They come back tomorrow'))
  assert.ok(!agentUsedUpWords('guest', g, own, level).includes('get 3 more'))
  assert.equal(decide(member, { usage: { agentToday: { uses: m } }, global: { monthFreeMicros: budget.monthlyMicros * budget.smallerAiAt / 100 } }).message.startsWith(`You've used today's ${m} free agent requests.`), true)
  assert.equal(agentAllowanceSummary({ person: { ...guestPerson }, usage: { agentToday: { uses: 10 } }, settings: own }).words, agentUsedUpWords('guest', 10, own))
  // a guest's summary says what saving brings a day (the save nudge after a Keep), at the stage now; a member's never does
  assert.equal(agentAllowanceSummary({ person: { ...guestPerson }, settings: own }).savedPerDay, 13)
  assert.equal(agentAllowanceSummary({ person: { ...guestPerson }, usage: { agentToday: { uses: 10 } }, settings: own }).savedPerDay, 13)
  assert.equal(agentAllowanceSummary({ person: { ...guestPerson }, settings: own, level }).savedPerDay, u)
  assert.equal('savedPerDay' in agentAllowanceSummary({ person: { ...member }, settings: own }), false)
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
  said.push(...['address', 'cloud', 'paused', 'person', 'too-large', 'busy', 'part', 'crowded', 'stopped', 'no-address'].map(r => agentPausedWords(r)), agentPausedWords('guest-cloud', 'guest'), agentPausedWords('guest-cloud', 'unconfirmed'),
    agentAllowanceSummary({ person: { ...guestPerson }, settings: own }).words, AGENT_SHARE_MESSAGE)
  // only the 'cloud' reason (Cloud's day) says "rest of today"; the month's pause never does
  assert.doesNotMatch(agentPausedWords('paused'), /today/)
  // the slate's chat notice is posted as Slatebox, not "Slatebox AI"
  assert.match(openai, /author: 'Slatebox', timestamp: Date\.now\(\), slateShareId: shareId, userId: 'ai'/)
  // Ask Slatebox and the lane and map conversations show the line too (useAgentLeft)
  for (const file of ['web/app/imports/ui/components/NativeCanvasConversation.jsx', 'web/app/imports/ui/components/workshop/WorkshopConversation.jsx']) {
    const ui = read(file)
    assert.match(ui, /useAgentLeft\(shareId\)/, file)
    assert.match(ui, /data-agent-left=""/, file)
  }
  assert.match(read('web/app/imports/ui/components/billing/useAgentLeft.js'), /summary\?\.low \? \[summary\.words, agentCountNote\(summary\)\]\.filter\(Boolean\)\.join\(' '\) : null/)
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
  // Restated (agent parity 2): the person's own count is agentAllowanceFor's, which the method returns
  assert.match(body('meter.agentAllowance'), /return agentAllowanceFor\(await Meteor\.userAsync\(\)\)/)
  assert.match(meter.slice(meter.indexOf('export async function agentAllowanceFor('), meter.indexOf('export async function agentAllowanceFor(') + 600), /if \(!user \|\| !meterOn\(\)\) return null/)
  for (const name of ['meter.agentAllowanceAdmin', 'meter.setAgentAllowance']) assert.match(body(name), /if \(!await isUberMensch\(/, name)
  assert.match(body('meter.setAgentAllowance'), /checkAgentAllowance\(/)
  assert.match(body('meter.setAgentAllowance'), /Audit\.insertAsync\(\{ type: 'agent-allowance-changed'/)
  const constants = read('web/app/imports/api/common/constants.js')
  for (const name of ['meter.agentAllowance', 'meter.agentAllowanceAdmin', 'meter.setAgentAllowance']) assert.ok(constants.includes(`'${name}'`), name)
  // the admin form: only what changed, dollars to micro-dollars, wrong input in words
  const form = agentAllowanceForm(DEFAULT_AGENT_ALLOWANCE)
  assert.deepEqual([form.guestPerDay, form.guestMicrosPerAddressPerDay, form.personMicrosPerDay, form.guestCloudMicrosPerDay, form.cloudMicrosPerDay], ['10', '2', '0.6', '7', '20'])
  assert.deepEqual(agentAllowanceInput({ ...form, guestPerDay: '3', cloudMicrosPerDay: '25' }, DEFAULT_AGENT_ALLOWANCE), { guestPerDay: 3, cloudMicrosPerDay: 25_000_000 })
  assert.throws(() => agentAllowanceInput({ guestPerDay: 'many' }, DEFAULT_AGENT_ALLOWANCE), /enter a number/)
  assert.throws(() => agentAllowanceInput({ guestPerDay: '2.5' }, DEFAULT_AGENT_ALLOWANCE), /whole number/)
  // the stale-hold sweep releases this allowance's holds too
  assert.match(meter, /agentHeldMicros: 0, agentGuestHeldMicros: 0, updated: now/)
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

// claims P2-6 (2026-12-13): the metering README said a guest got 5, an unconfirmed member 8, a guests' network 20 and $1,
// while the code gives 10, 13, 40 and $2. Every number it states for the free agent allowance is the code's default.
test('the metering README states the free agent allowance as DEFAULT_AGENT_ALLOWANCE gives it', () => {
  const readme = read('web/app/server/metering/README.md')
  const section = readme.slice(readme.indexOf('## The free agent allowance'), readme.indexOf('\n## ', readme.indexOf('## The free agent allowance') + 5))
  const d = DEFAULT_AGENT_ALLOWANCE
  const dollars = micros => '$' + (micros / 1_000_000).toFixed(micros % 1_000_000 ? 2 : 0)
  const said = (pattern, what) => {
    const found = section.match(pattern)
    assert.ok(found, 'the README states ' + what)
    return found[1]
  }
  assert.equal(Number(said(/a guest (\d+), a member who saved/, 'the guest count')), d.guestPerDay)
  assert.equal(Number(said(/has not confirmed their email (\d+),/, 'the unconfirmed count')), d.unconfirmedPerDay)
  assert.equal(Number(said(/a confirmed member (\d+),/, 'the member count')), d.memberPerDay)
  assert.equal(Number(said(/guests and unconfirmed members together, (\d+) a day/, 'the guests\' network count')), d.guestPerAddressPerDay)
  assert.equal(Number(said(/for confirmed members, (\d+)\)/, 'the members\' network count')), d.memberPerAddressPerDay)
  assert.equal(said(/`personMicrosPerDay`, (\$[\d.]+)/, 'the person backstop'), dollars(d.personMicrosPerDay))
  assert.equal(said(/`cloudMicrosPerDay`, (\$[\d.]+)/, 'Cloud\'s day'), dollars(d.cloudMicrosPerDay))
  assert.equal(said(/`guestCloudMicrosPerDay`, (\$[\d.]+)/, 'the guests\' part of Cloud\'s day'), dollars(d.guestCloudMicrosPerDay))
  assert.equal(said(/`guestMicrosPerAddressPerDay`, (\$[\d.]+)/, 'a guests\' network spend'), dollars(d.guestMicrosPerAddressPerDay))
})
