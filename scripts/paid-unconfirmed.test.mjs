// A paid plan is proof enough of who someone is (owner's own purchase, 2026-12-21): a Pro member with an unconfirmed address
// was served, and told on Credits that none of it was available. Every person here is asked of the server's own rules
// (the meter's route, Slatebox Live's status) and of the words the page really renders: what they say must be the same.
import './pay-sheet-render-hooks.mjs'
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { DEFAULT_METERING, allowanceSummary, route } from '../web/app/server/metering/policy.mjs'
import { inPool } from '../web/app/server/metering/pool.mjs'
import { createLiveStatus } from '../enterprise/server/live/status.mjs'
import { liveConfig } from '../enterprise/live/config.mjs'
import { createLiveUsageIo } from '../enterprise/server/live/store.mjs'
import { createMemoryCollection } from './fakes/mongo-memory.mjs'
import { liveGate } from '../enterprise/client/live/gate-model.mjs'
import { startTileState } from '../enterprise/client/live/live-ui-model.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/profile', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true, writable: true })
}
dom.window.matchMedia = (query) => ({ matches: true, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = dom.window.matchMedia
after(() => setTimeout(() => process.exit(process.exitCode ?? 0), 50).unref())

const NOW = Date.parse('2026-12-21T12:00:00Z')
const DAY = 86_400_000
const settings = { ...DEFAULT_METERING, free: { ...DEFAULT_METERING.free, proRequiredFrom: 'now' } }
const pro = { status: 'active', subscriptionId: 'sub_1', currentPeriodEnd: NOW + 20 * DAY }
const org = { _id: 'team1', business: { status: 'active', members: 3, currentPeriodEnd: NOW + 20 * DAY } }

// who                            the meter's person                                  their account
const PEOPLE = {
  'free, unconfirmed': { verified: false },
  'free, confirmed': { verified: true },
  'Pro, unconfirmed': { verified: false, pro: true },
  'Pro, confirmed': { verified: true, pro: true },
  'Business seat, unconfirmed': { verified: false, team: true },
  'Business seat, confirmed': { verified: true, team: true },
  'guest': { guest: true, verified: false },
  'guest who paid': { guest: true, verified: false, pro: true },
}
const personOf = (who) => inPool({ id: 'u1', anonymous: Boolean(who.guest), emailVerified: who.verified, included: Boolean(who.pro), pro: Boolean(who.pro), proPastDue: false }, who.team ? { id: 'team1', members: 3 } : null)
const userOf = (who) => ({ _id: 'u1', isAnonymous: Boolean(who.guest), emails: who.guest ? [] : [{ address: 'u1@example.com', verified: who.verified }], ...(who.pro && { pro }), ...(who.team && { orgId: 'team1' }) })
const ask = (who, extra) => route({ person: personOf(who), usage: {}, wallets: {}, global: {}, keys: {}, estimateMicros: 5000, minutes: 10, settings, now: NOW, ...extra })
const SURFACES = {
  agent: { kind: 'ai' }, presentation: { kind: 'ai', feature: 'presentation' }, 'image search': { kind: 'imageSearch' }, 'image generation': { kind: 'imageGeneration' },
  'voice call': { kind: 'voice' }, 'video call': { kind: 'video' },
}
const liveFor = async (who) => {
  const status = createLiveStatus({
    config: () => liveConfig({}, { allowances: { tryMinutes: 10 } }), cloud: true, settings: { public: { edition: 'cloud' } },
    person: async () => ({ user: userOf(who), org: who.team ? org : null, members: 3 }), io: createLiveUsageIo(createMemoryCollection('liveUsage')), now: () => NOW,
  })
  return status.status({ kind: who.guest ? 'guest' : 'person', userId: 'u1' })
}

// Credits, really rendered, for this person's own summary
const React = (await import('app:react')).default
const { createRoot } = await import('app:react-dom/client')
const { flushSync } = await import('app:react-dom')
const { Provider } = await import('app:jotai')
const { MemoryRouter } = await import('app:react-router')
let world = null
globalThis.__paySheetTest = {
  settings: { public: { stripe: { inApp: true, publishableKey: 'pk_test_sheet' }, payments: { cloud: true }, baseUrl: 'http://localhost' } },
  userId: () => 'u1', user: () => userOf(world.who), subscribe: () => ({ ready: () => true }), watch: () => () => {},
  signin: { providers: [], passkeys: false, startProvider() {}, passkey() {}, email() {} },
  async call(name) {
    if (/summary$/i.test(name)) return world.summary
    if (/charges/i.test(name)) return []
    if (/sendVerification$/i.test(name)) { world.sent += 1; return { sent: true, address: 'u1@example.com' } }
    return null
  },
  loadStripe: async () => null,
}
const { default: Credits } = await import('../web/app/imports/ui/components/billing/Credits.jsx')
const { default: Welcome } = await import('../web/app/imports/ui/components/billing/pay/Welcome.jsx')
const { liveWaits, welcomeCopy, liveIncluded } = await import('../web/app/imports/ui/components/billing/pay/pay-copy.mjs')
const h = React.createElement
async function render(element) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  flushSync(() => root.render(h(Provider, null, h(MemoryRouter, null, element))))
  await new Promise((done) => { setTimeout(done, 40) })
  return { host, text: host.textContent, close: () => { root.unmount(); host.remove() } }
}
const creditsFor = async (who) => {
  world = { who, sent: 0, summary: {
    metered: true, ...allowanceSummary({ person: personOf(who), usage: {}, wallets: {}, settings, now: NOW }), agentAllowance: null, emailVerified: who.verified,
    proState: who.pro ? { status: 'active', active: true, renewsOn: '2027-01-10' } : null, proAvailable: true, topUpsAvailable: true, marginPercent: 10,
  } }
  return render(h(Credits))
}

const CONDITION = /none of it is available|Confirm your email address to use/
test('every person, every surface: what the server does is what the page says', async () => {
  const table = {}
  for (const [name, who] of Object.entries(PEOPLE)) {
    const served = Object.fromEntries(Object.entries(SURFACES).map(([surface, input]) => [surface, ask(who, input)]))
    const live = await liveFor(who)
    table[name] = `${Object.entries(served).filter(([, d]) => d.ok).map(([s]) => s).join(', ') || 'nothing'}${live.available && live.plan !== 'try' ? ', Live' : ''}`
    const paid = Boolean(who.pro || who.team)
    for (const [surface, decision] of Object.entries(served)) {
      if (decision.ok) continue
      if (paid) assert.doesNotMatch(decision.message, /Confirm your email|Get Slatebox Pro|Pro costs/i, `${name}, ${surface}: ${decision.message}`)
      if (paid) assert.match(decision.message, /paid for/, `${name}, ${surface}`)
    }
    if (paid) assert.doesNotMatch(live.message ?? '', /try it|free|sign up/i, `${name}, Live: ${live.message}`)
    // Credits is a member's page (a guest has no summary)
    if (who.guest) continue
    const { host, text, close } = await creditsFor(who)
    const summary = world.summary
    assert.equal(summary.aiLeftToday > 0, served.agent.ok, `${name}: drafts left`)
    assert.equal(summary.voiceHoursLeft > 0, served['voice call'].ok, `${name}: call hours left`)
    if (served.agent.ok) {
      assert.match(text, /Agent: 30 of 30 drafts left today/, name)
      assert.doesNotMatch(text, CONDITION, name)
    } else assert.doesNotMatch(text, /drafts left today/, name)
    assert.equal(Boolean(host.querySelector('[data-send-confirmation]')), paid && !who.verified, `${name}: the help line`)
    close()
  }
  const all = 'agent, presentation, image search, image generation, voice call, video call'
  assert.deepEqual(table, {
    'free, unconfirmed': 'presentation', 'free, confirmed': 'presentation',
    'Pro, unconfirmed': all, 'Pro, confirmed': `${all}, Live`,
    'Business seat, unconfirmed': all, 'Business seat, confirmed': `${all}, Live`,
    guest: 'presentation', 'guest who paid': 'presentation',
  })
})

test('a paid, unconfirmed member plans presentations as Pro does, not on a guest\'s day', () => {
  const decision = ask(PEOPLE['Pro, unconfirmed'], { kind: 'ai', feature: 'presentation', usage: { aiActionsToday: 15 } })
  assert.equal(decision.ok, true)
  assert.equal(decision.guest, undefined)
  assert.equal(decision.pro, true)
})

test('where the amount is free for everyone, an unconfirmed address is still asked for first, and both sides say so', async () => {
  const open = { ...settings, free: { ...settings.free, proRequiredFrom: 'never' } }
  const person = { id: 'u1', anonymous: false, emailVerified: false }
  assert.equal(route({ kind: 'ai', person, usage: {}, wallets: {}, global: {}, estimateMicros: 5000, settings: open, now: NOW }).code, 'unverified')
  world = { who: { verified: false }, sent: 0, summary: { metered: true, ...allowanceSummary({ person, settings: open, now: NOW }), emailVerified: false, proState: null } }
  const { host, text, close } = await render(h(Credits))
  assert.match(text, /Confirm your email address to use the free amount each month\. Until then, none of it is available\./)
  assert.match(text, /0 of 30 drafts left today/)
  host.querySelector('[data-send-confirmation] button').click()
  await new Promise((done) => { setTimeout(done, 20) })
  assert.equal(world.sent, 1)
  assert.match(host.textContent, /We sent a confirmation link to u1@example\.com/)
  close()
})

test('Slatebox Live asks for the address whatever the plan: said as that, with the email to send, on every way in', async () => {
  for (const [name, plan, words] of [['Pro, unconfirmed', 'pro', 'part of your Slatebox Pro'], ['Business seat, unconfirmed', 'business', "part of your team's Slatebox Business"]]) {
    const status = await liveFor(PEOPLE[name])
    assert.deepEqual([status.available, status.code, status.plan, status.tryMinutes], [false, 'needs-confirmed-email', plan, undefined])
    assert.ok(status.message.includes(words) && /nothing more to pay/.test(status.message), status.message)
    const gate = liveGate({ status, cloud: true })
    assert.equal(gate.text, status.message)
    assert.equal(gate.action.kind, 'confirm-email')
    assert.equal(startTileState({ status, cloud: true, signedIn: true, wide: true }).lines[1], status.message)
  }
  // no plan: the free try, as before
  const free = await liveFor(PEOPLE['free, unconfirmed'])
  assert.match(free.message, /^Confirm your email address to try it: your first \d+ listening minutes are free/)
  const paidGuest = await liveFor(PEOPLE['guest who paid'])
  assert.deepEqual([paidGuest.code, paidGuest.plan], ['needs-account', 'pro'])
  assert.match(paidGuest.message, /open the link we emailed you, or save your work/)
  const guestTile = startTileState({ status: paidGuest, cloud: true, signedIn: true, wide: true })
  assert.deepEqual([guestTile.show, guestTile.lines?.[1]], [true, paidGuest.message], 'the start page still offers the call')
  assert.deepEqual(liveGate({ status: paidGuest, cloud: true }).action, { kind: 'link', to: '/signup', label: 'Save your work' })
  // confirmed meanwhile: the canvas asks live.status again, so the notice goes without a reload
  assert.match(readFileSync(new URL('../enterprise/client/live/ListenButton.jsx', import.meta.url), 'utf8'), /<GatePopupBody [^>]*onConfirmed=\{reload\}/)
})

test('the Welcome says what listening waits for, beside it, and sends the email', async () => {
  world = { who: PEOPLE['Pro, unconfirmed'], sent: 0 }
  const before = await liveFor(PEOPLE['free, unconfirmed'])
  const status = await liveFor(PEOPLE['Pro, unconfirmed'])
  assert.equal(liveIncluded(before), true)
  const props = { copy: welcomeCopy({ confirmed: true }), credits: { draftsPerMonth: 300, draftsPerDay: 30, voiceHours: 5, videoHours: 1 }, ready: true, titleId: 't', leadId: 'l', onPrimary() {}, live: true }
  // the same before the payment is on the account and after, so nothing moves
  assert.deepEqual(liveWaits({ before }), liveWaits({ before, after: status }))
  const shown = await render(h(Welcome, { ...props, liveWaits: liveWaits({ before, after: status }) }))
  assert.match(shown.host.querySelector('[data-live-waits]').textContent, /^Listening starts once your email address is confirmed\.$/)
  shown.host.querySelector('[data-send-confirmation] button').click()
  await new Promise((done) => { setTimeout(done, 20) })
  assert.equal(world.sent, 1)
  shown.close()
  // a confirmed member, and a guest (whose link already went to the address they paid with)
  assert.equal(liveWaits({ before: { available: false, code: 'needs-plan' }, after: { available: true, plan: 'pro' } }), null)
  assert.equal(liveWaits({ before, after: { available: true, plan: 'pro' } }), null, 'confirmed meanwhile')
  assert.equal(liveWaits({ before: { code: 'needs-account' }, after: status }).send, false)
})

test('one rule: the meter and the page ask the same function', () => {
  for (const file of ['server/metering/policy.mjs', 'server/metering/agent-allowance.mjs', 'imports/ui/components/billing/Credits.jsx']) {
    assert.match(readFileSync(new URL(`../web/app/${file}`, import.meta.url), 'utf8'), /amountUsable/, file)
  }
})
