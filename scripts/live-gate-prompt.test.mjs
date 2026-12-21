// Slatebox Live's notice on Slatebox Cloud (enterprise/client/live/gate-model.mjs) is a counted moment of the paid
// funnel (W1.0, owner 2026-11-30: business-live): shown once while the paid plan's notice is on screen, and a click on
// Get Slatebox Business or Get Slatebox Pro (or talk to us about either) counted with its offer. Sign up, AI control and
// "ask a team admin" are not offers of a paid plan, and a notice with no offer to click is not counted shown; a
// self-hosted server never names one.
// Run with --import ./scripts/enterprise-resolve.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { AI_CONTROL_PATH, PRO_SHEET_PATH, SIGN_UP_PATH, liveGate, liveOffer, livePromptShown, proPriceLine, tryEndOffer } from '../enterprise/client/live/gate-model.mjs'
import { proPricesInWords } from '../web/app/imports/api/pro/prices.mjs'
import { MOMENT_OFFERS } from '../web/app/imports/api/common/growth.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const needsPlan = { available: false, code: 'needs-plan', plan: null }

test('each Live action stands for one offer of the business-live moment, or none', () => {
  const pro = liveGate({ status: needsPlan, cloud: true, proOnSale: true })
  assert.equal(liveOffer(pro.action), 'pro')
  assert.equal(liveOffer(liveGate({ status: needsPlan, cloud: true, proOnSale: false }).action), 'pro', 'talk to us about Pro')
  assert.equal(liveOffer(liveGate({ status: needsPlan, cloud: true, manager: true, onTeam: true, billingHere: true }).action), 'business')
  assert.equal(liveOffer(liveGate({ status: needsPlan, cloud: true, manager: true, onTeam: true }).action), 'business', 'talk to us about Business')
  const member = liveGate({ status: needsPlan, cloud: true, onTeam: true, proOnSale: true })
  assert.equal(liveOffer(member.action), null, 'ask a team admin: words, not an offer')
  assert.equal(liveOffer(member.more), 'pro')
  assert.equal(liveOffer({ kind: 'link', to: SIGN_UP_PATH, label: 'Sign up' }), null)
  assert.equal(liveOffer({ kind: 'link', to: AI_CONTROL_PATH, label: 'AI control' }), null)
  assert.equal(liveOffer(null), null)
  for (const offer of ['pro', 'business']) assert.ok(MOMENT_OFFERS['business-live'].includes(offer))
})

test('shown only for the paid plan\'s notice on Cloud', () => {
  assert.equal(livePromptShown(liveGate({ status: needsPlan, cloud: true, proOnSale: true })), true)
  // told to ask a team admin: shown only for the offer beside it they can take themselves (Pro); never for nothing to click
  const member = liveGate({ status: needsPlan, cloud: true, onTeam: true, proOnSale: true })
  assert.equal(liveOffer(member.action), null)
  assert.equal(livePromptShown(member), Boolean(liveOffer(member.more)))
  assert.equal(livePromptShown({ code: 'needs-plan', action: { kind: 'ask', label: 'Ask a team admin' } }), false, 'nothing to click: not counted')
  assert.equal(livePromptShown(liveGate({ status: { available: false, code: 'needs-account' }, cloud: true })), false)
  assert.equal(livePromptShown(liveGate({ status: needsPlan, cloud: false })), false, 'self-host never names a plan')
  assert.equal(livePromptShown(null), false)
})

test('every place the notice shows counts it, and every action counts its click', () => {
  const ui = read('enterprise/client/live/GateAction.jsx')
  assert.match(ui, /const chose = \(action\) => \{ const offer = liveOffer\(action\); if \(offer\) reportPrompt\('business-live', 'clicked', offer\) \}/)
  assert.equal((ui.match(/chose\(action\)/g) || []).length, 3, 'inside Zoom, a link and an href')
  assert.match(ui, /usePromptShown\('business-live', livePromptShown\(gate\)\)/)
  // (a guest's Sign up opens the registration dialog in place: onSignUp, growth tick 31)
  assert.match(read('enterprise/client/live/ListenButton.jsx'), /<GatePopupBody gate=\{view\.gate\} onSignUp=\{signUp\} onConfirmed=\{reload\} \/>/)
  assert.match(read('enterprise/client/live/LiveTeamSettings.jsx'), /useLivePromptShown\(gate\)\n\s*if \(gate === undefined\) return null/)
})

// growth tick 45: the free try that runs out during a call. Before, the ended bar said the try was used and offered only
// Close; the next step was three clicks away and never said what Pro costs.
const triedOutStatus = (gate = {}) => ({ available: false, code: 'allowance-used', plan: 'try', minutesLeft: 0, tryMinutes: 10, gate: { manager: false, onTeam: false, proOnSale: true, proMinutes: 300, ...gate } })

test('the notice says Pro\'s price plainly where Pro is for sale here, from the one place prices live', () => {
  assert.equal(proPriceLine(300), `Slatebox Pro is ${proPricesInWords()}, plus tax where applicable, and includes 5 hours of listening a month.`)
  assert.match(proPriceLine(300), /^Slatebox Pro is \$5 a month or \$50 a year, plus tax where applicable/)
  assert.match(proPriceLine(60), /includes 1 hour of listening a month\.$/)
  assert.match(proPriceLine(90), /includes 90 minutes of listening a month\.$/)
  assert.equal(proPriceLine(null), `Slatebox Pro is ${proPricesInWords()}, plus tax where applicable.`, 'no listening claim when unknown')
  assert.equal(proPriceLine(0), proPriceLine(null), 'nor when Pro carries no listening')
  const pro = liveGate({ status: needsPlan, cloud: true, proOnSale: true, proMinutes: 300 })
  assert.equal(pro.price, proPriceLine(300))
  // a member told to ask an admin, with Pro for themselves beside it: the price of what they can buy
  assert.equal(liveGate({ status: needsPlan, cloud: true, onTeam: true, proOnSale: true, proMinutes: 300 }).price, proPriceLine(300))
  // never a price for "talk to us", for Business (the app never states its amount), for a guest's sign-up, or on self-host
  assert.equal(liveGate({ status: needsPlan, cloud: true, proOnSale: false, proMinutes: 300 }).price, undefined)
  assert.equal(liveGate({ status: needsPlan, cloud: true, manager: true, onTeam: true, billingHere: true, proMinutes: 300 }).price, undefined)
  assert.equal(liveGate({ status: { available: false, code: 'needs-account', tryMinutes: 10 }, cloud: true, proMinutes: 300 }).price, undefined)
  assert.equal(liveGate({ status: needsPlan, cloud: false, proOnSale: true, proMinutes: 300 }).price, undefined)
  const ui = read('enterprise/client/live/GateAction.jsx')
  assert.equal((ui.match(/\{gate\.price && <Typography[^>]*data-live-price="">\{gate\.price\}<\/Typography>\}/g) || []).length, 2, 'the popup and the notice')
})

test('the ended bar offers the way on once the free try ran out during the call, and only then', () => {
  const plan = { reason: 'plan', message: 'Your free listening minutes are used.' }
  const offer = tryEndOffer({ closing: plan, status: triedOutStatus(), cloud: true })
  assert.equal(offer.upgrade, true)
  assert.equal(offer.action.to, PRO_SHEET_PATH)
  assert.equal(liveOffer(offer.action), 'pro')
  assert.equal(offer.price, proPriceLine(300))
  assert.match(offer.text, /free listening minutes are used/)
  // a team owner or admin: Business, with no amount
  const manager = tryEndOffer({ closing: plan, status: triedOutStatus({ manager: true, onTeam: true }), cloud: true, billingHere: true })
  assert.equal(liveOffer(manager.action), 'business')
  assert.equal(manager.price, undefined)
  // a member: the words to ask an admin, and Pro for themselves beside them
  const member = tryEndOffer({ closing: plan, status: triedOutStatus({ onTeam: true }), cloud: true })
  assert.equal(member.action.kind, 'ask')
  assert.equal(liveOffer(member.more), 'pro')
  // never: another reason the call ended, a status not asked again yet, a paid plan's month used up, self-host, nothing to click
  assert.equal(tryEndOffer({ closing: { reason: 'ended' }, status: triedOutStatus(), cloud: true }), null)
  assert.equal(tryEndOffer({ closing: { reason: 'idle' }, status: triedOutStatus(), cloud: true }), null)
  assert.equal(tryEndOffer({ closing: plan, status: { available: true, plan: 'try', minutesLeft: 1 }, cloud: true }), null)
  assert.equal(tryEndOffer({ closing: plan, status: null, cloud: true }), null)
  assert.equal(tryEndOffer({ closing: plan, status: { available: false, code: 'allowance-used', plan: 'pro' }, cloud: true }), null)
  assert.equal(tryEndOffer({ closing: plan, status: triedOutStatus(), cloud: false }), null)
  assert.equal(tryEndOffer({ closing: plan, status: triedOutStatus({ onTeam: true, proOnSale: false }), cloud: true }), null, 'ask an admin, nothing to click')
})

test('the ended bar\'s offer opens the pay sheet in place, counts live-try-end, and is wired into the bar', () => {
  assert.deepEqual(MOMENT_OFFERS['live-try-end'], ['pro', 'business'])
  const ui = read('enterprise/client/live/TryEndOffer.jsx')
  assert.match(ui, /export const TRY_END_MOMENT = 'live-try-end'/)
  assert.match(ui, /usePromptShown\(TRY_END_MOMENT, Boolean\(offer\)\)/)
  assert.match(ui, /reportPrompt\(TRY_END_MOMENT, 'clicked', offer\)/)
  assert.match(ui, /open\(\{ action: 'pro', from: 'live', surface: 'live' \}\)/)
  assert.match(ui, /action\.to === PRO_SHEET_PATH && paymentsHere\(\)/, 'in place only where in-app payments are on: never a dead button')
  assert.match(ui, /\{offer\.price && <Typography/)
  assert.doesNotMatch(ui, /\$\d/, 'no amount typed into the component: prices.mjs says it')
  const button = read('enterprise/client/live/ListenButton.jsx')
  assert.match(button, /const tryEnd = bar\.ended \? tryEndOffer\(\{ closing: state\.closing, status, cloud, billingHere: paymentsHere\(\) \}\) : null/)
  assert.match(button, /offer=\{tryEnd \? <TryEndOffer offer=\{tryEnd\} \/> : null\}/)
  const bar = read('enterprise/client/live/ListeningBar.jsx')
  assert.match(bar, /\{bar\.note && [^\n]+\n\s*\{offer\}\n/, 'under the closing sentence, before Undo everything and Close')
  // the server says how much listening Pro includes, beside the notice's action
  const status = read('enterprise/server/live/status.mjs')
  assert.match(status, /proMinutes: cfg\.allowances\.proMinutesPerMonth/)
  assert.match(read('enterprise/server/live/actions.mjs'), /proOnSale: \{ type: 'boolean' \}, proMinutes: \{ type: 'integer', minimum: 0 \} \}/)
})
