// The paid funnel (W1.0, owner 2026-11-30): when the free agent allowance runs out the chat itself offers the next step in
// one click (Save your work, Confirm your email, Pro credits, a balance, your own key), a team on Cloud that opens single
// sign-on, SCIM, the activity log or Slatebox Live sees a clear Business prompt, and each moment is counted shown, clicked
// and converted in the growth funnel (Admin › Growth). No new gate: only the offers the app already makes.
// Run: node --test scripts/growth-prompts.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import {
  CONVERSION_OFFER, MOMENT_OFFERS, PAID_KINDS, PROMPT_CONVERT_DAYS, PROMPT_MOMENTS, PROMPT_OFFERS, PROMPT_STEPS, SIDE_STEPS, promptKind, promptStep, readPromptKind,
  PROMPT_MOMENT_LABELS, PROMPT_OFFER_LABELS, SAVE_MOMENTS, pageConverts,
  SAVE_CARD_OUTCOMES, SAVE_CARD_STEPS, SAVE_CARD_STEP_LABELS, STEPS, readSaveCardKind, saveCardOutcomeKind, saveCardShownKind,
  SAVE_CARD_METHODS, SAVE_CARD_METHOD_ENDS, saveCardMethodDone, saveCardMethodKind,
} from '../web/app/imports/api/common/growth.mjs'
import { createDailyOnce, createGrowthFunnel, growthSummary, promptMark } from '../web/app/server/growth/funnel-core.mjs'
import { NEXT_STEP_LABELS, NEXT_STEP_PATHS, OFFER_PARAM, agentLimitOffers, isAgentLimitRefusal, nextStepLinks, offerFromQuery, offerOfPayAction } from '../web/app/imports/api/billing/next-step.mjs'
import { DEFAULT_METERING, route } from '../web/app/server/metering/policy.mjs'
import { NOW as METER_NOW } from './fixtures/meter-world.mjs'
import { aiRefusalDetails, aiRefusalErrorArgs, countsAgentLimit, refusalDetails, refusalErrorArgs, usedUpDetails } from '../web/app/server/metering/refusal-pay.mjs'
import { draftingRefusal } from '../web/app/imports/api/common/native-canvas-conversation.mjs'
import { businessGate, gatePrompt } from '../web/app/imports/ui/components/teams/security/business-gate-model.mjs'
import { inlinePayActions, inlineRefusalText } from '../web/app/imports/ui/components/billing/pay/pay-notice.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const DAY = 86_400_000
const T0 = Date.parse('2026-11-30T12:00:00Z') // a Monday

// --- the same small in-memory stand-in growth-funnel.test.mjs uses ---------------------------
const get = (doc, path) => path.split('.').reduce((v, k) => (v == null ? undefined : v[k]), doc)
function set(doc, path, value) {
  const keys = path.split('.')
  let at = doc
  for (const k of keys.slice(0, -1)) at = at[k] ??= {}
  at[keys.at(-1)] = value
}
const matches = (doc, filter) => Object.entries(filter).every(([path, want]) => {
  const have = get(doc, path)
  if (want && typeof want === 'object' && '$exists' in want) return (have !== undefined) === want.$exists
  return have === want
})
function collection() {
  const rows = new Map()
  let next = 0
  return {
    rows,
    async insertOne(doc) { const _id = doc._id ?? `r${++next}`; rows.set(_id, { ...structuredClone(doc), _id }); return { insertedId: _id } },
    async findOne(filter) { return [...rows.values()].find((d) => matches(d, filter)) ?? null },
    async updateOne(filter, update, options = {}) {
      let doc = [...rows.values()].find((d) => matches(d, filter))
      if (!doc) {
        if (!options.upsert) return { matchedCount: 0, modifiedCount: 0 }
        doc = { _id: filter._id ?? `r${++next}` }
        for (const [k, v] of Object.entries(update.$setOnInsert || {})) set(doc, k, structuredClone(v))
        rows.set(doc._id, doc)
      }
      for (const [k, v] of Object.entries(update.$set || {})) set(doc, k, v)
      for (const [k, v] of Object.entries(update.$inc || {})) set(doc, k, (get(doc, k) || 0) + v)
      for (const [k, v] of Object.entries(update.$max || {})) { const have = get(doc, k); if (have === undefined || v > have) set(doc, k, v) }
      return { matchedCount: 1, modifiedCount: 1 }
    },
    async deleteOne(filter) { const d = [...rows.values()].find((x) => matches(x, filter)); if (d) rows.delete(d._id); return { deletedCount: d ? 1 : 0 } },
  }
}
function setup({ on = true, accounts = {}, states = {} } = {}) {
  const clock = { at: T0 }
  const stores = { events: collection(), days: collection(), people: collection() }
  const io = {
    account: async (id) => accounts[id] ?? null,
    state: async (id) => states[id] ?? { slate: false, share: false, invite: false, paid: {} },
  }
  const funnel = createGrowthFunnel({ ...stores, io, on: () => on, now: () => clock.at, log: { warn() {} }, recheckMs: 0 })
  const count = (step, kind = null) => [...stores.days.rows.values()].filter((r) => r.step === step && (r.kind ?? null) === kind).reduce((n, r) => n + r.n, 0)
  return { funnel, stores, clock, accounts, states, count }
}
const guest = (createdAt = T0) => ({ createdAt: new Date(createdAt), isAnonymous: true })
const member = (createdAt = T0) => ({ createdAt: new Date(createdAt), isAnonymous: false })

// --- the moments ------------------------------------------------------------------------------
test('the moments, their offers and their kinds: side steps beside the funnel, never a new step in it', () => {
  // by door: the app's own page, and an agent (a refusal over the API, exec or MCP; its link opened by the person)
  assert.deepEqual(PROMPT_STEPS, ['prompt-shown', 'prompt-clicked', 'prompt-converted', 'prompt-agent-shown', 'prompt-agent-clicked'])
  assert.deepEqual([promptStep('shown'), promptStep('clicked', 'app'), promptStep('shown', 'agent'), promptStep('clicked', 'agent'), promptStep('converted', 'agent')],
    ['prompt-shown', 'prompt-clicked', 'prompt-agent-shown', 'prompt-agent-clicked', 'prompt-converted'])
  for (const step of PROMPT_STEPS) assert.ok(SIDE_STEPS.includes(step), step)
  assert.deepEqual(PROMPT_MOMENTS, ['agent-limit', 'business-sso', 'business-scim', 'business-log', 'business-live', 'save-after-keep', 'menu-pro', 'save-after-edit', 'save-nudge', 'live-try-end', 'save-after-share', 'save-on-leave', 'save-after-copy', 'save-on-return'])
  // growth tick 41: the save nudge right after a guest's own changes, and by its other rules; t69 (2026-12-09): its card
  // saves in one step too (Continue with Google, Save with a passkey), and asks after a share tried. Saving is its offer,
  // in three ways: sign-up (More ways: the registration dialog), google and passkey. Never a paid offer.
  // save-v2 (2026-12-10): and as the guest leaves with something to keep (save-on-leave)
  // viewer follow-ups (2026-12-13): and a few seconds after a guest copied a slate they viewed (save-after-copy)
  for (const moment of ['save-after-edit', 'save-nudge', 'save-after-keep', 'save-after-share', 'save-on-leave', 'save-after-copy', 'save-on-return']) {
    assert.deepEqual(MOMENT_OFFERS[moment], ['sign-up', 'google', 'passkey'], moment)
    assert.equal(promptKind(moment, 'sign-up'), `${moment}.sign-up`)
    assert.equal(promptKind(moment, 'google'), `${moment}.google`)
    assert.equal(promptKind(moment, 'pro'), null)
  }
  assert.deepEqual(MOMENT_OFFERS['agent-limit'], ['sign-up', 'verify', 'pro', 'topup', 'own-key'])
  for (const moment of ['business-sso', 'business-scim', 'business-log']) assert.deepEqual(MOMENT_OFFERS[moment], ['business'])
  assert.deepEqual(MOMENT_OFFERS['business-live'], ['business', 'pro'])
  // growth tick 24: a guest kept an agent change and the save nudge asked; its one offer is saving (sign-up)
  assert.deepEqual(MOMENT_OFFERS['save-after-keep'], ['sign-up', 'google', 'passkey'])
  assert.equal(promptKind('save-after-keep', 'pro'), null)
  // growth tick 21: the account menu opened with its Get Slatebox Pro row; its one offer is Pro
  assert.deepEqual(MOMENT_OFFERS['menu-pro'], ['pro'])
  assert.equal(promptKind('menu-pro', 'pro'), 'menu-pro.pro')
  assert.equal(promptKind('menu-pro', 'business'), null)
  assert.equal(promptKind('menu-pro', 'sign-up'), null)
  for (const offers of Object.values(MOMENT_OFFERS)) for (const offer of offers) assert.ok(PROMPT_OFFERS.includes(offer))
  assert.equal(promptKind('agent-limit'), 'agent-limit')
  assert.equal(promptKind('agent-limit', 'pro'), 'agent-limit.pro')
  assert.equal(promptKind('business-sso', 'pro'), null, 'an offer the moment does not make')
  assert.equal(promptKind('nope'), null)
  assert.deepEqual(readPromptKind('business-live.pro'), { moment: 'business-live', offer: 'pro' })
  assert.deepEqual(readPromptKind('agent-limit'), { moment: 'agent-limit', offer: null })
  for (const bad of ['agent-limit.business', 'x.pro', 'agent-limit.pro.x', null, 3]) assert.equal(readPromptKind(bad), null, String(bad))
  // every paid kind the funnel counts converts an offer, and so does a signup
  for (const kind of PAID_KINDS) assert.ok(CONVERSION_OFFER[`paid:${kind}`], kind)
  assert.equal(CONVERSION_OFFER.signup, 'sign-up')
  // the mark on the people row has no dot (Mongo would nest it)
  assert.equal(promptMark('prompt-clicked', 'agent-limit.pro'), 'prompt-clicked:agent-limit~pro')
})

// --- the next step, as offers and links ---------------------------------------------------------
test('the next step past a used-up free agent allowance: who is offered what, in order', () => {
  const sold = { proAvailable: true, topUpsAvailable: true, ownKeysAvailable: true, proState: null }
  assert.deepEqual(agentLimitOffers({ pay: { action: 'sign-in' }, guest: true, flags: sold }), ['sign-up'])
  assert.deepEqual(agentLimitOffers({ pay: { action: 'verify' }, flags: sold }), ['verify', 'own-key'])
  assert.deepEqual(agentLimitOffers({ pay: { action: 'verify' }, flags: { ...sold, ownKeysAvailable: false } }), ['verify'])
  assert.deepEqual(agentLimitOffers({ pay: { action: 'pro' }, flags: sold }), ['pro', 'topup', 'own-key'])
  // Pro already theirs: never offered again; not on sale: not offered
  assert.deepEqual(agentLimitOffers({ pay: { action: 'topup' }, flags: { ...sold, proState: { active: true } } }), ['topup', 'own-key'])
  assert.deepEqual(agentLimitOffers({ pay: { action: 'pro' }, flags: { ...sold, proAvailable: false, ownKeysAvailable: false } }), ['topup'])
  // own keys only where the server says they are on
  assert.deepEqual(agentLimitOffers({ pay: { action: 'pro' }, flags: { proAvailable: true, topUpsAvailable: true } }), ['pro', 'topup'])
  // a team member whose team pays, a frozen account: no way on to offer here
  assert.deepEqual(agentLimitOffers({ pay: { action: 'help' }, flags: sold }), [])
  const links = nextStepLinks(['pro', 'topup', 'own-key', 'nonsense'], 'https://app.slatebox.com/')
  assert.deepEqual(links, [
    { offer: 'pro', label: NEXT_STEP_LABELS.pro, url: 'https://app.slatebox.com/profile?tab=credits&pay=pro' },
    { offer: 'topup', label: NEXT_STEP_LABELS.topup, url: 'https://app.slatebox.com/profile?tab=credits&pay=topup' },
    { offer: 'own-key', label: NEXT_STEP_LABELS['own-key'], url: 'https://app.slatebox.com/profile?tab=credits' },
  ])
  assert.equal(nextStepLinks(['sign-up'])[0].url, NEXT_STEP_PATHS['sign-up'])
  // tagged with the moment, so the page that opens one counts the person's click (report-prompt.js useOfferLinkReport)
  const tagged = nextStepLinks(['sign-up', 'pro'], 'https://app.slatebox.com', 'agent-limit')
  assert.deepEqual(tagged.map((l) => l.url), ['https://app.slatebox.com/signup?offer=agent-limit.sign-up', 'https://app.slatebox.com/profile?tab=credits&pay=pro&offer=agent-limit.pro'])
  assert.deepEqual(offerFromQuery(new URL(tagged[1].url).searchParams), { moment: 'agent-limit', offer: 'pro' })
  for (const bad of ['agent-limit.business', 'business-sso.business', 'agent-limit', 'x', '']) assert.equal(offerFromQuery(new URLSearchParams({ [OFFER_PARAM]: bad })), null, bad)
  // a guest's link says what it does anywhere it is opened (in another browser it starts a new account)
  assert.equal(NEXT_STEP_LABELS['sign-up'], 'Sign up')
  // honest, plain words: Pro is sold as credits, "agent" not "AI", no exclamation, no urgency
  for (const label of Object.values(NEXT_STEP_LABELS)) assert.doesNotMatch(label, /\bAI\b|!|now|only|hurry|limited/i, label)
  assert.match(NEXT_STEP_LABELS.pro, /credits/)
  assert.equal(offerOfPayAction('pro'), 'pro')
  assert.equal(offerOfPayAction('own-key'), 'own-key')
  assert.equal(offerOfPayAction('again'), null)
  assert.equal(isAgentLimitRefusal({ details: { allowance: 'used-up' } }), true)
  assert.equal(isAgentLimitRefusal({ allowance: 'used-up' }), true)
  assert.equal(isAgentLimitRefusal({ details: { pay: { action: 'pro' } } }), false)
  // a personalization allowance used up (For you, the start page) is not the agent-limit moment
  assert.equal(isAgentLimitRefusal({ details: { allowance: 'used-up', limit: 'personal' } }), false)
  assert.equal(isAgentLimitRefusal({ allowance: 'used-up', limit: 'agent' }), true)
})

test('a refusal carries the allowance and the next step to every surface: a method error, a drafting refusal, an action problem', () => {
  const next = nextStepLinks(['pro', 'topup'])
  // a method's refusal (canvas conversation, interview…): details only when there is something to say, as before
  assert.deepEqual(refusalErrorArgs({ error: 'pro', reason: 'x' }), ['pro', 'x', undefined])
  assert.deepEqual(refusalErrorArgs({ error: 'pro', reason: 'x', pay: { action: 'pro' } }), ['pro', 'x', { pay: { action: 'pro' } }])
  assert.deepEqual(refusalErrorArgs({ error: 'pro', reason: 'x', pay: { action: 'pro' }, allowance: 'used-up', next }), ['pro', 'x', { pay: { action: 'pro' }, allowance: 'used-up', next }])
  // the canvas conversation's refusal keeps it, a guest's too
  const meter = { code: 'pro', message: "You've used today's 15 free agent requests.", pay: { action: 'pro' }, allowance: 'used-up', next }
  assert.deepEqual(draftingRefusal({ selfHosted: false, meter }), { error: 'pro', reason: meter.message, pay: meter.pay, allowance: 'used-up', next })
  assert.deepEqual(draftingRefusal({ selfHosted: false, meter: { ...meter, code: 'guest', next: nextStepLinks(['sign-up']) } }).next, nextStepLinks(['sign-up']))
  // as before for any other refusal (guest-save.test.mjs and native-canvas-conversation.test.mjs say the rest)
  assert.deepEqual(draftingRefusal({ selfHosted: false, meter: { code: 'ai-today', message: 'm' } }), { error: 'ai-today', reason: 'm' })
  // an action's 402 (projects.organize over the API, exec, MCP): the same details an agent can hand on
  const error = { error: 'pro', reason: 'x', details: { pay: { action: 'pro' }, allowance: 'used-up', limit: 'agent', next } }
  assert.deepEqual(refusalDetails(error), { pay: { action: 'pro' }, allowance: 'used-up', limit: 'agent', next })
  assert.equal(refusalDetails({ error: 'busy', details: {} }), undefined)
  assert.equal(refusalDetails(new Error('x')), undefined)
  // the precheck's refusal (aiRefusal) passed on whole: For you, the start page, the interview, profile sources and
  // imports, voice, the library's refine, the workshop guest refusal all hand an agent the next step
  const precheck = { code: 'pro', message: 'Used up.', pay: { action: 'pro' }, allowance: 'used-up', limit: 'personal', next }
  assert.deepEqual(aiRefusalErrorArgs(precheck), ['pro', 'Used up.', { pay: { action: 'pro' }, allowance: 'used-up', limit: 'personal', next }])
  assert.deepEqual(aiRefusalDetails(precheck), { pay: { action: 'pro' }, allowance: 'used-up', limit: 'personal', next })
  assert.deepEqual(aiRefusalErrorArgs({ code: 'guest', message: 'Save your work.' }), ['guest', 'Save your work.', undefined])
  assert.equal(aiRefusalDetails(null), undefined)
})

test('a used-up refusal\'s details: the next step as tagged links, which allowance ran out, and only agent requests count', () => {
  const sold = { proAvailable: true, topUpsAvailable: true, ownKeysAvailable: false, proState: null }
  const member = usedUpDetails({ pay: { action: 'pro', also: 'topup' }, flags: sold, limit: 'agent', origin: 'https://app.slatebox.com/' })
  assert.deepEqual(member, {
    pay: { action: 'pro', also: 'topup' }, allowance: 'used-up', limit: 'agent',
    next: [
      { offer: 'pro', label: 'Get Slatebox Pro credits', url: 'https://app.slatebox.com/profile?tab=credits&pay=pro&offer=agent-limit.pro' },
      { offer: 'topup', label: 'Add a balance', url: 'https://app.slatebox.com/profile?tab=credits&pay=topup&offer=agent-limit.topup' },
    ],
  })
  assert.equal(countsAgentLimit(member), true)
  const guest = usedUpDetails({ pay: { action: 'sign-in' }, guest: true, flags: sold, origin: 'https://app.slatebox.com' })
  assert.deepEqual(guest.next, [{ offer: 'sign-up', label: 'Sign up', url: 'https://app.slatebox.com/signup?offer=agent-limit.sign-up' }])
  assert.equal(guest.limit, 'agent', 'no limit said: the free agent requests')
  // For you, the start page: the same way on, untagged, and never the agent-limit moment
  const personal = usedUpDetails({ pay: { action: 'pro' }, flags: sold, limit: 'personal', origin: 'https://app.slatebox.com' })
  assert.equal(personal.limit, 'personal')
  assert.equal(personal.next[0].url, 'https://app.slatebox.com/profile?tab=credits&pay=pro')
  assert.equal(countsAgentLimit(personal), false)
  assert.equal(countsAgentLimit({ pay: { action: 'pro' } }), false)
})

test('the meter says which allowance ran out: the free agent requests, or a personalization allowance', () => {
  const cloud = { ...structuredClone(DEFAULT_METERING), free: { ...DEFAULT_METERING.free, proRequiredFrom: 'now' }, ownKeys: true }
  const person = { id: 'p1', anonymous: false, emailVerified: true, included: false, pro: false, proPastDue: false }
  const ask = (over) => route({ kind: 'ai', person, keys: {}, wallets: {}, global: {}, estimateMicros: 2000, settings: cloud, now: METER_NOW, ...over })
  // the interview's own daily allowance (For you, the start page and the interview are the same kind): personal
  const talk = ask({ feature: 'interview', usage: { allowanceToday: { interview: 20 } } })
  assert.deepEqual([talk.ok, talk.allowance, talk.limit], [false, 'used-up', 'personal'])
  // the free agent requests: agent, a member's and a guest's
  const chat = ask({ feature: 'workshop', usage: { agentToday: { uses: 15 } } })
  assert.deepEqual([chat.ok, chat.allowance, chat.limit], [false, 'used-up', 'agent'])
  const guest = ask({ feature: 'workshop', person: { id: 'g1', anonymous: true }, usage: { agentToday: { uses: 99 } } })
  assert.equal(guest.ok, false)
  if (guest.allowance) assert.equal(guest.limit, 'agent')
})

test('the server says the moment was shown when it refuses, by door, and every refusal path hands the next step on', () => {
  const meteor = read('web/app/server/metering/meteor.js')
  assert.match(meteor, /const \{ pay, flags \} = await payAndFlags\(user, code, details\)/, 'the flags read once')
  assert.match(meteor, /if \(details\.allowance !== 'used-up'\) return new Meteor\.Error\(code, message, \{ pay \}\)/)
  assert.match(meteor, /usedUpDetails\(\{ pay, guest: !user \|\| user\.isAnonymous === true, flags, limit: details\.limit, origin: Meteor\.absoluteUrl\(''\) \}\)/)
  assert.match(meteor, /if \(countsAgentLimit\(out\) && user\?\._id\) growthPrompt\(user\._id, 'agent-limit', 'shown', null, refusedVia\(\)\)/)
  assert.match(meteor, /viaOf\(context\?\.principal, context\) === 'app' \? 'app' : 'agent'/)
  // the precheck the lane and map chats and the canvas conversation use says it too, whole
  assert.match(meteor, /return \{ code: decision\.code, message: decision\.message, \.\.\.details \}/)
  const core = read('web/app/server/metering/meter-core.mjs')
  assert.match(core, /makeError\(decision\.code, decision\.message, \{ userId, \.\.\.\(decision\.allowance === 'used-up' && \{ allowance: 'used-up', limit: decision\.limit \}\) \}\)/)
  // every precheck site passes all of the refusal on (it was { pay } only at four of them)
  assert.match(read('web/app/server/personal/meteor.js'), /code: refusal\.code, details: aiRefusalDetails\(refusal\) \}\)/)
  assert.match(read('web/app/server/start/meteor.js'), /code: refusal\.code, details: aiRefusalDetails\(refusal\) \}\)/)
  for (const file of ['web/app/server/methods/interview.js', 'web/app/server/methods/profile-sources.js', 'web/app/server/methods/profile-import.js']) {
    assert.match(read(file), /if \(refusal\) throw new Meteor\.Error\(\.\.\.aiRefusalErrorArgs\(refusal\)\)/, file)
  }
  assert.match(read('web/app/server/voice/open.mjs'), /throw new VoiceError\(refusal\.code, refusal\.message, aiRefusalDetails\(refusal\)\)/)
  assert.match(read('web/app/server/voice/meteor.js'), /refusalErrorArgs\(\{ \.\.\.\(error\.details \|\| \{\}\), error: error\.code, reason: error\.message \}\)/)
  assert.match(read('web/app/server/methods/workshops.js'), /GUEST_AGENT_REASON, aiRefusalDetails\(refusal\)\)/)
  assert.match(read('web/app/server/projects/meteor.js'), /refusalDetails\(error\) \? \{ details: refusalDetails\(error\) \} : undefined/)
  assert.match(read('enterprise/server/service.mjs'), /new ConnectorRefused\(402, error\.error, error\.reason \|\| error\.message, refusalDetails\(error\)\)/)
  // a top-up credited to a person's balance is reported as it lands, so each one may convert
  assert.match(read('web/app/server/stripeHooks.js'), /if \(wallet\.credited\) growthTopUp\(stripeEvent\.data\?\.object\?\.metadata\?\.walletId\)/)
  assert.match(read('web/app/server/methods/wallet.js'), /if \(settledNow\?\.credited\) growthTopUp\(session\.metadata\?\.walletId\)/)
})

test('an agent retrying in a loop is counted once a day per person, moment and door', () => {
  let at = T0
  const once = createDailyOnce({ now: () => at, max: 3 })
  assert.equal(once.fresh('ada|agent-limit|agent'), true)
  for (let i = 0; i < 50; i += 1) assert.equal(once.fresh('ada|agent-limit|agent'), false)
  assert.equal(once.fresh('ada|agent-limit|app'), true, 'the other door is its own')
  at += DAY
  assert.equal(once.fresh('ada|agent-limit|agent'), true, 'the next day')
  for (const k of ['a', 'b', 'c', 'd']) once.fresh(k)
  assert.equal(once.fresh('ada|agent-limit|agent'), true, 'bounded: the oldest key went')
  const growth = read('web/app/server/growth/meteor.js')
  assert.match(growth, /if \(stage === 'shown' && !promptThrottle\.fresh\(`\$\{userId\}\|\$\{moment\}\|\$\{via\}`\)\) return/)
})

// --- counting -------------------------------------------------------------------------------------
test('shown, clicked and converted: once per account per moment (and offer), beside the funnel', async () => {
  const { funnel, count, accounts, clock, stores } = setup({ accounts: { g1: guest() } })
  await funnel.visit({ userId: 'g1', input: { source: 'hn', first: true } })
  assert.equal(await funnel.prompt({ userId: 'g1', moment: 'agent-limit', stage: 'shown' }), true)
  assert.equal(await funnel.prompt({ userId: 'g1', moment: 'agent-limit', stage: 'shown' }), false, 'once')
  assert.equal(await funnel.prompt({ userId: 'g1', moment: 'agent-limit', stage: 'clicked', offer: 'sign-up' }), true)
  assert.equal(await funnel.prompt({ userId: 'g1', moment: 'agent-limit', stage: 'clicked', offer: 'sign-up' }), false)
  // an offer the moment does not make, a stage nobody reports, a moment that is not one: nothing
  assert.equal(await funnel.prompt({ userId: 'g1', moment: 'agent-limit', stage: 'clicked', offer: 'business' }), false)
  assert.equal(await funnel.prompt({ userId: 'g1', moment: 'agent-limit', stage: 'converted', offer: 'sign-up' }), false)
  assert.equal(await funnel.prompt({ userId: 'g1', moment: 'upsell', stage: 'shown' }), false)
  assert.equal(count('prompt-shown', 'agent-limit'), 1)
  assert.equal(count('prompt-clicked', 'agent-limit.sign-up'), 1)
  assert.equal(count('prompt-converted', 'agent-limit.sign-up'), 0)
  // the guest saves their work the next day: signup, and the prompt converted
  clock.at += DAY
  accounts.g1 = member(T0)
  const { counted } = await funnel.visit({ userId: 'g1', input: { source: 'hn' } })
  assert.ok(counted.includes('signup'))
  assert.equal(count('prompt-converted', 'agent-limit.sign-up'), 1)
  await funnel.visit({ userId: 'g1', input: { source: 'hn' } })
  assert.equal(count('prompt-converted', 'agent-limit.sign-up'), 1, 'once')
  // the counts and raw events hold no account id; the source is the account's first
  for (const row of [...stores.days.rows.values(), ...stores.events.rows.values()]) assert.ok(!JSON.stringify(row).includes('g1'))
  assert.ok([...stores.days.rows.values()].filter((r) => r.step.startsWith('prompt-')).every((r) => r.source === 'hn'))
})

test('a click says the moment was shown too; a later payment converts every moment that offered it', async () => {
  const states = { m1: { slate: true, share: false, invite: false, paid: {} } }
  const { funnel, count, clock } = setup({ accounts: { m1: member() }, states })
  await funnel.visit({ userId: 'm1', input: { source: 'compare-miro', first: true } })
  assert.equal(await funnel.prompt({ userId: 'm1', moment: 'business-live', stage: 'clicked', offer: 'pro' }), true)
  assert.equal(count('prompt-shown', 'business-live'), 1, 'shown, from the click')
  assert.equal(await funnel.prompt({ userId: 'm1', moment: 'agent-limit', stage: 'shown' }), true)
  // Pro paid: both moments that offer Pro convert; Business-only moments never do
  clock.at += 2 * DAY
  states.m1 = { ...states.m1, paid: { pro: true } }
  await funnel.visit({ userId: 'm1', input: { source: 'compare-miro' } })
  assert.equal(count('prompt-converted', 'agent-limit.pro'), 1)
  assert.equal(count('prompt-converted', 'business-live.pro'), 1)
  assert.equal(count('prompt-converted', 'agent-limit.topup'), 0)
})

test('a conversion counts only within 30 days of the prompt being shown', async () => {
  const states = { m2: { slate: true, share: false, invite: false, paid: {} } }
  const { funnel, count, clock } = setup({ accounts: { m2: member() }, states })
  await funnel.visit({ userId: 'm2', input: { source: 'direct', first: true } })
  await funnel.prompt({ userId: 'm2', moment: 'agent-limit', stage: 'shown' })
  clock.at += (PROMPT_CONVERT_DAYS + 1) * DAY
  states.m2 = { ...states.m2, paid: { topup: true } }
  await funnel.visit({ userId: 'm2', input: { source: 'direct' } })
  assert.equal(count('paid', 'topup'), 1)
  assert.equal(count('prompt-converted', 'agent-limit.topup'), 0)
})

test('the window runs from the moment last shown: refused on day 1 and again on day 40, paid on day 41, converts', async () => {
  const states = { r1: { slate: true, share: false, invite: false, paid: {} } }
  const { funnel, count, clock, stores } = setup({ accounts: { r1: member() }, states })
  await funnel.visit({ userId: 'r1', input: { source: 'direct', first: true } })
  assert.equal(await funnel.prompt({ userId: 'r1', moment: 'agent-limit', stage: 'shown' }), true)
  clock.at += 39 * DAY
  assert.equal(await funnel.prompt({ userId: 'r1', moment: 'agent-limit', stage: 'shown' }), false, 'shown is still counted once')
  assert.equal(stores.people.rows.get('r1').promptLast['agent-limit'], '2027-01-08', 'but its latest day is kept')
  clock.at += DAY
  states.r1 = { ...states.r1, paid: { pro: true } }
  await funnel.visit({ userId: 'r1', input: { source: 'direct' } })
  assert.equal(count('prompt-converted', 'agent-limit.pro'), 1)
})

test('every top-up may convert: a second one, and one by someone who had topped up before the prompt', async () => {
  const states = { t1: { slate: true, share: false, invite: false, paid: { topup: true } } }
  const { funnel, count, clock } = setup({ accounts: { t1: member() }, states })
  await funnel.visit({ userId: 't1', input: { source: 'direct', first: true } })
  assert.equal(count('paid', 'topup'), 1, 'topped up before any prompt')
  assert.equal(count('prompt-converted', 'agent-limit.topup'), 0)
  clock.at += 3 * DAY
  await funnel.prompt({ userId: 't1', moment: 'agent-limit', stage: 'shown', via: 'agent' })
  clock.at += DAY
  // the next top-up lands (stripeHooks growthTopUp → step paid topup)
  assert.equal(await funnel.step({ userId: 't1', step: 'paid', kind: 'topup' }), false, 'the paid step itself is counted once')
  assert.equal(count('paid', 'topup'), 1)
  assert.equal(count('prompt-converted', 'agent-limit.topup'), 1, 'converted by the later top-up')
  await funnel.step({ userId: 't1', step: 'paid', kind: 'topup' })
  assert.equal(count('prompt-converted', 'agent-limit.topup'), 1, 'once per moment and offer')
})

test('by door: a refusal an agent got and its link the person opened are counted apart from the app\'s', async () => {
  const { funnel, count } = setup({ accounts: { a1: member() } })
  await funnel.visit({ userId: 'a1', input: { source: 'direct', first: true } })
  assert.equal(await funnel.prompt({ userId: 'a1', moment: 'agent-limit', stage: 'shown', via: 'agent' }), true)
  assert.equal(count('prompt-agent-shown', 'agent-limit'), 1)
  assert.equal(count('prompt-shown', 'agent-limit'), 0, 'the app\'s click rate is not lowered by refusals no person saw')
  assert.equal(await funnel.prompt({ userId: 'a1', moment: 'agent-limit', stage: 'clicked', offer: 'pro', via: 'agent' }), true)
  assert.equal(count('prompt-agent-clicked', 'agent-limit.pro'), 1)
  assert.equal(count('prompt-clicked', 'agent-limit.pro'), 0)
  // the same person in the app later: its own door
  assert.equal(await funnel.prompt({ userId: 'a1', moment: 'agent-limit', stage: 'clicked', offer: 'topup' }), true)
  assert.equal(count('prompt-shown', 'agent-limit'), 1)
  assert.equal(count('prompt-clicked', 'agent-limit.topup'), 1)
  assert.equal(await funnel.prompt({ userId: 'a1', moment: 'agent-limit', stage: 'shown', via: 'nope' }), false)
})

test('a team from before the funnel still counts its Business prompt and the Business it buys', async () => {
  const old = T0 - 400 * DAY
  const states = { o1: { slate: true, share: true, invite: true, paid: {} } }
  const { funnel, count, clock } = setup({ accounts: { o1: member(old) }, states })
  await funnel.visit({ userId: 'o1', input: { source: 'direct', since: '2026-11-29', first: true } })
  assert.equal(await funnel.prompt({ userId: 'o1', moment: 'business-sso', stage: 'shown' }), true)
  assert.equal(await funnel.prompt({ userId: 'o1', moment: 'business-sso', stage: 'clicked', offer: 'business' }), true)
  clock.at += DAY
  states.o1 = { ...states.o1, paid: { business: true } }
  await funnel.visit({ userId: 'o1', input: { source: 'direct' } })
  assert.equal(count('prompt-converted', 'business-sso.business'), 1)
  assert.equal(count('slate'), 0, 'its other steps are still not counted')
})

test('nothing is counted off Cloud, for an account its browser never reported, or in the counts for our own probes', async () => {
  const off = setup({ on: false, accounts: { a: member() } })
  assert.equal(await off.funnel.prompt({ userId: 'a', moment: 'agent-limit', stage: 'shown' }), false)
  assert.equal(off.stores.events.rows.size, 0)
  const unknown = setup({ accounts: { a: member() } })
  assert.equal(await unknown.funnel.prompt({ userId: 'a', moment: 'agent-limit', stage: 'shown' }), false, 'no people row: never reported (Do Not Track)')
  const probe = setup({ accounts: { p: guest() } })
  await probe.funnel.visit({ userId: 'p', input: { source: 'direct', first: true, probe: true } })
  assert.equal(await probe.funnel.prompt({ userId: 'p', moment: 'agent-limit', stage: 'shown' }), true)
  assert.equal(probe.count('prompt-shown', 'agent-limit'), 0, 'never in the counts the Growth page reads')
  assert.ok([...probe.stores.events.rows.values()].some((e) => e.step === 'prompt-shown' && e.probe === true), 'its raw event, marked')
})

test('the Growth page\'s summary: each moment shown, clicked and converted by offer, and by week', () => {
  const row = (day, step, kind, n) => ({ day, week: '2026-11-30', source: 'hn', campaign: null, step, kind, n })
  const summary = growthSummary([
    row('2026-11-30', 'prompt-shown', 'agent-limit', 10),
    row('2026-11-30', 'prompt-clicked', 'agent-limit.pro', 3),
    row('2026-11-30', 'prompt-clicked', 'agent-limit.sign-up', 2),
    row('2026-11-30', 'prompt-converted', 'agent-limit.pro', 1),
    row('2026-11-30', 'prompt-shown', 'business-log', 4),
    row('2026-11-30', 'prompt-clicked', 'business-log.business', 1),
    row('2026-11-30', 'prompt-agent-shown', 'agent-limit', 7),
    row('2026-11-30', 'prompt-agent-clicked', 'agent-limit.topup', 2),
    row('2026-11-30', 'prompt-agent-clicked', 'agent-limit', 99),
    // malformed rows never count
    row('2026-11-30', 'prompt-shown', 'agent-limit.pro', 99),
    row('2026-11-30', 'prompt-clicked', 'agent-limit', 99),
    row('2026-11-30', 'prompt-clicked', 'nope.pro', 99),
    row('2026-11-30', 'signup', null, 5),
  ], { now: T0 })
  assert.deepEqual(summary.promptMoments, PROMPT_MOMENTS)
  const limit = summary.totals.prompts['agent-limit']
  assert.equal(limit.shown, 10)
  assert.deepEqual(limit.clicked, { 'sign-up': 2, verify: 0, pro: 3, topup: 0, 'own-key': 0 })
  assert.equal(limit.converted.pro, 1)
  assert.equal(limit.agentShown, 7)
  assert.deepEqual(limit.agentClicked, { 'sign-up': 0, verify: 0, pro: 0, topup: 2, 'own-key': 0 })
  assert.equal(summary.totals.prompts['business-log'].shown, 4)
  assert.equal(summary.totals.prompts['business-log'].clicked.business, 1)
  const week = summary.byWeek.at(-1)
  assert.deepEqual(week.prompt, { shown: 14, clicked: 6, converted: 1, agentShown: 7, agentClicked: 2 })
  // never in the funnel's own steps
  assert.equal(summary.totals.steps.signup, 5)
  assert.equal(summary.bySource.find((s) => s.source === 'hn').steps.signup, 5)
})

// --- the Business prompts -------------------------------------------------------------------------
test('the Business notice on single sign-on, SCIM and the activity log is a counted moment on Cloud only', () => {
  const owner = { available: false, cloud: true, manager: true, billingHere: true }
  for (const feature of ['sso', 'scim', 'log']) {
    assert.deepEqual(gatePrompt(businessGate({ feature, ...owner })), { moment: `business-${feature}`, offer: 'business' })
    // someone told to ask a team admin: nothing to click, nobody there can buy, so not counted
    assert.equal(gatePrompt(businessGate({ feature, ...owner, manager: false })), null)
    // self-host never names a plan: no moment
    assert.equal(gatePrompt(businessGate({ feature, ...owner, cloud: false })), null)
    assert.equal(gatePrompt(businessGate({ feature, ...owner, available: true })), null)
  }
  const ui = read('web/app/imports/ui/components/teams/security/BusinessGate.jsx')
  assert.match(ui, /usePromptShown\(prompt\?\.moment, Boolean\(prompt\)\)/)
  assert.match(ui, /if \(prompt\) reportPrompt\(prompt\.moment, 'clicked', prompt\.offer\)/)
})

test('the page reports through growth.prompt only: Cloud only, never with Do Not Track, never a third-party script', () => {
  const client = read('web/app/imports/ui/components/billing/report-prompt.js')
  assert.match(client, /const counting = \(\) => Meteor\.settings\.public\?\.growth\?\.on === true && !privacySignal\(\)/)
  assert.match(client, /if \(!counting\(\) \|\| !Meteor\.userId\(\)\) return/)
  // an agent's link opened: kept for the tab until someone is signed in, said once as the agent door, tag taken out
  assert.match(client, /if \(counting\(\)\) reportPrompt\(pending\.moment, 'clicked', pending\.offer, 'agent'\)/)
  assert.match(client, /next\.delete\(OFFER_PARAM\)/)
  assert.match(read('web/app/imports/ui/components/billing/pay/PaySheetHost.jsx'), /useOfferLinkReport\(query, setQuery, userId\)/)
  assert.match(client, /Meteor\.callAsync\('growth\.prompt'/)
  assert.doesNotMatch(client, /fetch\(|XMLHttpRequest|sendBeacon|<script/)
})

test('the Growth page shows the next-step offers, and the docs say how to read them', () => {
  const page = read('web/app/imports/ui/pages/admin/Growth.jsx')
  assert.match(page, /<PaidPrompts totals=\{data\.totals\} byWeek=\{data\.byWeek\} \/>/)
  assert.match(page, /data-growth-prompts="" aria-label="Next-step offers by moment"/)
  assert.match(page, /<th scope="col">Shown to an agent<\/th><th scope="col">Agent links opened<\/th>/)
  assert.match(page, /<span aria-hidden="true">–<\/span>/)
  const docs = read('docs/paid-funnel.md')
  for (const words of ['agent-limit', 'business-sso', 'business-live', 'growth.prompt', 'No new gate', 'prompt-converted', 'prompt-agent-shown', 'prompt-agent-clicked', 'details.limit', 'Get Slatebox Pro credits']) assert.ok(docs.includes(words), words)
  assert.ok(!docs.includes('q10'), 'names no file outside the repo')
  assert.ok(!docs.includes('report_next_step'), 'no agent tool: an agent cannot see a click')
  assert.match(read('docs/free-agent-allowance.md'), /paid-funnel\.md/)
})

test('save-after-keep: a guest shown the save nudge after a Keep, the click, and the sign-up that converts it (probe kept apart)', async () => {
  const states = { g7: { slate: true, share: false, invite: false, paid: {} }, p7: { slate: true, share: false, invite: false, paid: {} } }
  const { funnel, count, clock, accounts, stores } = setup({ accounts: { g7: guest(), p7: guest() }, states })
  await funnel.visit({ userId: 'g7', input: { source: 'direct', first: true } })
  assert.equal(await funnel.prompt({ userId: 'g7', moment: 'save-after-keep', stage: 'shown' }), true)
  assert.equal(await funnel.prompt({ userId: 'g7', moment: 'save-after-keep', stage: 'shown' }), false, 'once per account')
  assert.equal(await funnel.prompt({ userId: 'g7', moment: 'save-after-keep', stage: 'clicked', offer: 'sign-up' }), true)
  assert.equal(await funnel.prompt({ userId: 'g7', moment: 'save-after-keep', stage: 'clicked', offer: 'pro' }), false, 'not an offer it makes')
  assert.equal(count('prompt-shown', 'save-after-keep'), 1)
  assert.equal(count('prompt-clicked', 'save-after-keep.sign-up'), 1)
  clock.at += 60_000
  accounts.g7 = member(T0)
  const { counted } = await funnel.visit({ userId: 'g7', input: { source: 'direct' } })
  assert.ok(counted.includes('signup'))
  assert.equal(count('prompt-converted', 'save-after-keep.sign-up'), 1)
  // our own probe: recorded, marked probe, never in the Growth page's day rows
  await funnel.visit({ userId: 'p7', input: { source: 'direct', first: true, probe: true } })
  await funnel.prompt({ userId: 'p7', moment: 'save-after-keep', stage: 'shown' })
  const probeEvents = [...stores.events.rows.values()].filter((r) => r.step === 'prompt-shown' && r.kind === 'save-after-keep')
  assert.deepEqual(probeEvents.map((r) => r.probe === true).sort(), [false, true])
  assert.equal(count('prompt-shown', 'save-after-keep'), 1, 'the probe is not in the day rows')
})

test('menu-pro (growth tick 21): the account menu\'s Get Slatebox Pro row shown, chosen, and a Pro payment that converts it', async () => {
  const states = { m21: { slate: true, share: false, invite: false, paid: {} } }
  const { funnel, count, clock } = setup({ accounts: { m21: member() }, states })
  await funnel.visit({ userId: 'm21', input: { source: 'direct', first: true } })
  assert.equal(await funnel.prompt({ userId: 'm21', moment: 'menu-pro', stage: 'shown' }), true)
  assert.equal(await funnel.prompt({ userId: 'm21', moment: 'menu-pro', stage: 'shown' }), false, 'once per account')
  assert.equal(await funnel.prompt({ userId: 'm21', moment: 'menu-pro', stage: 'clicked', offer: 'business' }), false, 'not an offer it makes')
  assert.equal(await funnel.prompt({ userId: 'm21', moment: 'menu-pro', stage: 'clicked', offer: 'pro' }), true)
  assert.equal(count('prompt-shown', 'menu-pro'), 1)
  assert.equal(count('prompt-clicked', 'menu-pro.pro'), 1)
  clock.at += DAY
  states.m21 = { ...states.m21, paid: { pro: true } }
  await funnel.visit({ userId: 'm21', input: { source: 'direct' } })
  assert.equal(count('prompt-converted', 'menu-pro.pro'), 1)
})

test('live-try-end (growth tick 45): a free listening try that ran out during a call, shown on the ended bar, chosen, and converted by Pro', async () => {
  assert.deepEqual(MOMENT_OFFERS['live-try-end'], ['pro', 'business'])
  assert.equal(promptKind('live-try-end', 'pro'), 'live-try-end.pro')
  assert.equal(promptKind('live-try-end', 'business'), 'live-try-end.business')
  assert.equal(promptKind('live-try-end', 'sign-up'), null, 'a guest has no try: never a sign-up offer')
  const states = { t45: { slate: true, share: false, invite: false, paid: {} } }
  const { funnel, count, clock } = setup({ accounts: { t45: member() }, states })
  await funnel.visit({ userId: 't45', input: { source: 'direct', first: true } })
  assert.equal(await funnel.prompt({ userId: 't45', moment: 'live-try-end', stage: 'shown' }), true)
  assert.equal(await funnel.prompt({ userId: 't45', moment: 'live-try-end', stage: 'shown' }), false, 'once per account')
  assert.equal(await funnel.prompt({ userId: 't45', moment: 'live-try-end', stage: 'clicked', offer: 'topup' }), false, 'not an offer it makes')
  assert.equal(await funnel.prompt({ userId: 't45', moment: 'live-try-end', stage: 'clicked', offer: 'pro' }), true)
  assert.equal(count('prompt-shown', 'live-try-end'), 1)
  assert.equal(count('prompt-clicked', 'live-try-end.pro'), 1)
  clock.at += DAY
  states.t45 = { ...states.t45, paid: { pro: true } }
  await funnel.visit({ userId: 't45', input: { source: 'direct' } })
  assert.equal(count('prompt-converted', 'live-try-end.pro'), 1)
  assert.equal(count('prompt-converted', 'live-try-end.business'), 0)
})

// growth t69 (2026-12-09): 3 real sign-ups on launch day, all with Google or a passkey, and none from the save nudge. Its
// card now saves in one step; Continue with Google makes (or signs in to) another account than the guest's, so the
// server's signup step could never tie the save to the nudge. The page reports it converted, by the saved account.
test('one-click save: the page reports a Google or passkey save from the nudge converted, once, and nothing else', async () => {
  const { funnel, count } = setup({ accounts: { m1: member() } })
  await funnel.visit({ userId: 'm1', input: { source: 'hn', first: true } })
  assert.equal(pageConverts('save-after-edit', 'google'), true)
  assert.equal(pageConverts('save-after-share', 'passkey'), true)
  assert.equal(pageConverts('save-after-edit', 'sign-up'), false, 'the dialog\'s sign-up converts by the server\'s signup step')
  assert.equal(pageConverts('agent-limit', 'google'), false)
  assert.equal(pageConverts('menu-pro', 'passkey'), false)
  assert.deepEqual([...SAVE_MOMENTS], ['save-after-keep', 'save-after-edit', 'save-nudge', 'save-after-share', 'save-on-leave', 'save-after-copy', 'save-on-return'])
  assert.equal(pageConverts('save-on-leave', 'google'), true)
  assert.equal(await funnel.prompt({ userId: 'm1', moment: 'save-after-edit', stage: 'converted', offer: 'google' }), true)
  assert.equal(await funnel.prompt({ userId: 'm1', moment: 'save-after-edit', stage: 'converted', offer: 'google' }), false, 'once')
  assert.equal(count('prompt-converted', 'save-after-edit.google'), 1)
  // never for an offer the page does not convert, another moment, or the agent's door
  assert.equal(await funnel.prompt({ userId: 'm1', moment: 'save-after-edit', stage: 'converted', offer: 'sign-up' }), false)
  assert.equal(await funnel.prompt({ userId: 'm1', moment: 'agent-limit', stage: 'converted', offer: 'sign-up' }), false)
  assert.equal(await funnel.prompt({ userId: 'm1', moment: 'save-nudge', stage: 'converted', offer: 'passkey', via: 'agent' }), false)
  // an account its browser never reported (no people row): nothing
  assert.equal(await funnel.prompt({ userId: 'nobody', moment: 'save-nudge', stage: 'converted', offer: 'passkey' }), false)
  assert.equal(PROMPT_OFFER_LABELS.google, 'Saved with Google (one click)')
  assert.equal(PROMPT_MOMENT_LABELS['save-after-share'], 'Guest asked to save after trying to share')
  assert.equal(PROMPT_MOMENT_LABELS['save-on-leave'], 'Guest asked to save as they left with work to keep')
  assert.equal(PROMPT_MOMENT_LABELS['save-nudge'], 'Guest asked to save (5 notes)')
})

// save-v2 (2026-12-10): v2.17.15's card showed 10 times on PROD with 0 clicks and nothing said why. The card's context
// (why, phone or wide, how long the slate was open) and outcome (later, ignored, left, reopened, the button chosen) are
// side steps beside the funnel, a known kind only, once per account per step and kind.
test('save card side steps: known kinds only, once per account per kind, beside the funnel', async () => {
  assert.deepEqual([...SAVE_CARD_STEPS], ['save-card-shown', 'save-card-outcome', 'save-card-method'])
  for (const step of SAVE_CARD_STEPS) {
    assert.ok(SIDE_STEPS.includes(step), step)
    assert.ok(!STEPS.includes(step), step)
    assert.ok(SAVE_CARD_STEP_LABELS[step], step)
  }
  assert.equal(saveCardShownKind('leave', 'wide', 0), 'leave-wide-lt30s')
  assert.equal(saveCardShownKind('copy', 'phone', 10_000), 'copy-phone-lt30s', 'the copy rule (viewer follow-ups)')
  assert.equal(saveCardShownKind('return', 'phone', 9_000), 'return-phone-lt30s', 'the return rule (guest-to-signup)')
  assert.equal(readSaveCardKind('save-card-outcome', 'return-google-wide'), 'return-google-wide')
  assert.equal(readSaveCardKind('save-card-outcome', 'copy-later-wide'), 'copy-later-wide')
  assert.equal(saveCardShownKind('edit', 'phone', 90_000), 'edit-phone-lt2m')
  assert.equal(saveCardShownKind('kept', 'wide', 20 * 60_000), 'kept-wide-15m-plus')
  assert.equal(saveCardShownKind('time', 'wide', 1), null, 'the 3 minute rule is gone')
  assert.equal(saveCardShownKind('kept', 'tablet', 1), null)
  assert.equal(saveCardShownKind('kept', 'wide', -1), null)
  assert.equal(saveCardShownKind('kept', 'wide', NaN), null)
  assert.equal(saveCardOutcomeKind('kept', 'later', 'phone'), 'kept-later-phone')
  assert.equal(saveCardOutcomeKind('kept', 'clicked', 'phone'), null)
  assert.deepEqual([...SAVE_CARD_OUTCOMES], ['later', 'ignored', 'left', 'reopened', 'google', 'passkey', 'more'])
  for (const kind of ['leave-wide-15m-plus', 'notes-phone-lt5m']) assert.equal(readSaveCardKind('save-card-shown', kind), kind)
  for (const kind of ['leave-wide', 'leave-wide-lt1h', 'leave.wide.lt30s', 'kept-later-phone', 42]) assert.equal(readSaveCardKind('save-card-shown', kind), null, String(kind))
  assert.equal(readSaveCardKind('save-card-outcome', 'share-ignored-wide'), 'share-ignored-wide')
  for (const kind of ['share-ignored', 'share-ignored-wide-x', 'share-gone-wide']) assert.equal(readSaveCardKind('save-card-outcome', kind), null, kind)
  assert.equal(readSaveCardKind('teammate-shown', 'kept'), null)

  const { funnel, count } = setup({ accounts: { g1: guest() } })
  await funnel.visit({ userId: 'g1', input: { source: 'hn', first: true } })
  assert.equal(await funnel.step({ userId: 'g1', step: 'save-card-shown', kind: 'leave-wide-lt5m' }), true)
  assert.equal(await funnel.step({ userId: 'g1', step: 'save-card-shown', kind: 'leave-wide-lt5m' }), false, 'once')
  assert.equal(await funnel.step({ userId: 'g1', step: 'save-card-outcome', kind: 'leave-ignored-wide' }), true)
  assert.equal(await funnel.step({ userId: 'g1', step: 'save-card-outcome', kind: 'leave-reopened-wide' }), true)
  assert.equal(await funnel.step({ userId: 'g1', step: 'save-card-outcome', kind: 'leave-bogus-wide' }), false)
  assert.equal(await funnel.step({ userId: 'g1', step: 'save-card-outcome', kind: null }), false)
  assert.equal(count('save-card-shown', 'leave-wide-lt5m'), 1)
  assert.equal(count('save-card-outcome', 'leave-ignored-wide'), 1)
  assert.equal(count('save-card-outcome', 'leave-reopened-wide'), 1)

  // the server's door: guests only, a known kind only; the page's report says no ids, no names, no slate content
  const server = read('web/app/server/growth/meteor.js')
  assert.match(server, /async \[CONSTANTS\.methods\.growth\.saveCard\]\(input\) \{[\s\S]*?readSaveCardKind\(step, input\.kind\)[\s\S]*?user\?\.isAnonymous !== false : user\?\.isAnonymous !== true\) return false/)
  assert.match(server, /name: CONSTANTS\.methods\.growth\.saveCard, connectionId/)
  const page = read('web/app/imports/ui/components/billing/report-prompt.js')
  assert.match(page, /export function reportSaveCard\(step, kind\) \{[\s\S]*?counting\(\)[\s\S]*?'growth\.saveCard', \{ step, kind \}/)
})

// save-card-converts (2026-12-16): PROD, 7 days: 14 cards seen, one Continue with Google pressed after a Keep, no account,
// and nothing said where it stopped. How each way to save from the card ended is its own side step: '<method>-<end>-<screen>'.
test('save-card-method: how a way to save from the card ended, a known kind only; a done only from the saved account', async () => {
  assert.deepEqual([...SAVE_CARD_METHODS], ['google', 'passkey', 'more'])
  assert.deepEqual([...SAVE_CARD_METHOD_ENDS], ['emailed', 'closed', 'failed', 'done'])
  assert.equal(saveCardMethodKind('google', 'closed', 'wide'), 'google-closed-wide')
  assert.equal(saveCardMethodKind('google', 'failed', 'phone'), 'google-failed-phone')
  assert.equal(saveCardMethodKind('passkey', 'emailed', 'wide'), 'passkey-emailed-wide')
  assert.equal(saveCardMethodKind('more', 'done', 'phone'), 'more-done-phone')
  assert.equal(saveCardMethodKind('google', 'emailed', 'wide'), null, 'only a passkey asks for an email on the card')
  assert.equal(saveCardMethodKind('github', 'done', 'wide'), null)
  assert.equal(saveCardMethodKind('google', 'clicked', 'wide'), null)
  assert.equal(saveCardMethodKind('google', 'done', 'tablet'), null)
  for (const kind of ['google-closed-wide', 'passkey-emailed-phone', 'more-closed-wide', 'passkey-done-wide']) assert.equal(readSaveCardKind('save-card-method', kind), kind)
  for (const kind of ['google-emailed-wide', 'google-closed', 'google-closed-wide-x', 'kept-google-wide', 42]) assert.equal(readSaveCardKind('save-card-method', kind), null, String(kind))
  assert.equal(readSaveCardKind('save-card-outcome', 'google-closed-wide'), null, 'a method end is not a card outcome')
  assert.equal(saveCardMethodDone('google-done-wide'), true)
  assert.equal(saveCardMethodDone('google-closed-wide'), false)
  assert.ok(SAVE_CARD_STEP_LABELS['save-card-method'])

  const { funnel, count } = setup({ accounts: { g1: guest() } })
  await funnel.visit({ userId: 'g1', input: { source: 'hn', first: true } })
  assert.equal(await funnel.step({ userId: 'g1', step: 'save-card-method', kind: 'google-closed-wide' }), true)
  assert.equal(await funnel.step({ userId: 'g1', step: 'save-card-method', kind: 'google-closed-wide' }), false, 'once')
  assert.equal(await funnel.step({ userId: 'g1', step: 'save-card-method', kind: 'passkey-emailed-wide' }), true)
  assert.equal(await funnel.step({ userId: 'g1', step: 'save-card-method', kind: 'google-emailed-wide' }), false)
  assert.equal(count('save-card-method', 'google-closed-wide'), 1)
  assert.equal(count('save-card-method', 'passkey-emailed-wide'), 1)

  // the server's door: a method's done from a member only (the saved account), every other kind from a guest only
  const server = read('web/app/server/growth/meteor.js')
  assert.match(server, /method: 'save-card-method' \}\[input\.step\]/)
  assert.match(server, /const done = step === 'save-card-method' && saveCardMethodDone\(input\.kind\)\n\s*if \(done \? user\?\.isAnonymous !== false : user\?\.isAnonymous !== true\) return false/)
  const page = read('web/app/imports/ui/components/billing/report-prompt.js')
  assert.match(page, /export function reportSaveMethod\(kind, retryMs = 5000\) \{[\s\S]*?counting\(\)[\s\S]*?'growth\.saveCard', \{ step: 'method', kind \}/)
})
