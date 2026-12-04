// Slatebox Live's notice on Slatebox Cloud (enterprise/client/live/gate-model.mjs) is a counted moment of the paid
// funnel (W1.0, owner 2026-11-30: business-live): shown once while the paid plan's notice is on screen, and a click on
// Get Slatebox Business or Get Slatebox Pro (or talk to us about either) counted with its offer. Sign up, AI control and
// "ask a team admin" are not offers of a paid plan, and a notice with no offer to click is not counted shown; a
// self-hosted server never names one.
// Run with --import ./scripts/enterprise-resolve.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { AI_CONTROL_PATH, SIGN_UP_PATH, liveGate, liveOffer, livePromptShown } from '../enterprise/client/live/gate-model.mjs'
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
  assert.match(read('enterprise/client/live/ListenButton.jsx'), /<GatePopupBody gate=\{view\.gate\} onSignUp=\{signUp\} \/>/)
  assert.match(read('enterprise/client/live/LiveTeamSettings.jsx'), /useLivePromptShown\(gate\)\n\s*if \(gate === undefined\) return null/)
})
