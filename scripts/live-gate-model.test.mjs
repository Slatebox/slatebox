// What Listen to a call says when listening cannot start (enterprise/client/live/gate-model.mjs)
// and Slatebox Live's words (enterprise/common/live/words.mjs): on Slatebox Cloud a free account is
// told listening comes with Slatebox Pro and Business and offered one action that works here; a
// self-hosted server never names a plan, a price or a payment. US spelling, "agent" not "AI".
// Run with --import ./scripts/enterprise-resolve.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { PRO_SHEET_PATH, SIGN_UP_PATH, liveGate, minutesLine } from '../enterprise/client/live/gate-model.mjs'
import { LIVE_WORDS, MESSAGE_CODES, liveMessage, liveWords } from '../enterprise/common/live/words.mjs'
import { ACCESS_CODES } from '../enterprise/server/live/entitlement.mjs'
import { BUSINESS_SECTION_PATH } from '../web/app/imports/ui/components/teams/security/business-gate-model.mjs'
import { BUSINESS } from '../web/app/imports/api/business/catalog.mjs'
import { BILLING_CONTACT_URL } from '../web/app/imports/api/common/contact.mjs'

const BRITISH = /\b(colour|behaviour|organis|summaris|recognis|analys(e|ing)|favourite|centre|cancelled|labelled|licence)\w*/i
const needsPlan = { available: false, code: 'needs-plan', plan: null }
const all = (words) => Object.values(words).map((v) => (typeof v === 'function' ? v(3) : v)).join('\n')

test('available: no notice; the minutes line on Cloud only', () => {
  assert.equal(liveGate({ status: { available: true, plan: 'pro' }, cloud: true }), null)
  assert.equal(liveGate({ status: null, cloud: true }), null)
  assert.equal(minutesLine({ available: true, plan: 'pro', minutesLeft: 42 }, { cloud: true }), '42 listening minutes left this month.')
  assert.equal(minutesLine({ available: true, plan: 'business', minutesLeft: 1 }, { cloud: true }), '1 listening minute left for your team this month.')
  assert.equal(minutesLine({ available: true, plan: 'self-host', minutesLeft: null }, { cloud: false }), null)
  assert.equal(minutesLine({ available: false, code: 'needs-plan' }, { cloud: true }), null)
})

test('Cloud, free: one action, by who the person is', () => {
  const pro = liveGate({ status: needsPlan, cloud: true, proOnSale: true })
  assert.equal(pro.text, 'Listening to calls is part of Slatebox Pro and Business. Upgrade to let the agent build slates from your calls.')
  assert.deepEqual(pro.action, { kind: 'link', to: PRO_SHEET_PATH, label: 'Get Slatebox Pro' })
  assert.equal(PRO_SHEET_PATH, '/?pay=pro&plan=monthly', 'the existing pay sheet path')
  // no dead button: Pro not on sale here links the contact form
  assert.deepEqual(liveGate({ status: needsPlan, cloud: true, proOnSale: false }).action, { kind: 'href', href: BILLING_CONTACT_URL, label: 'Talk to us about Slatebox Pro' })
  // a team manager: Business, where it is sold; else talk to us
  assert.deepEqual(liveGate({ status: needsPlan, cloud: true, manager: true, onTeam: true, billingHere: true, proOnSale: true }).action, { kind: 'link', to: BUSINESS_SECTION_PATH, label: 'Get Slatebox Business' })
  assert.equal(BUSINESS_SECTION_PATH, '/team/settings?section=billing')
  assert.deepEqual(liveGate({ status: needsPlan, cloud: true, manager: true, onTeam: true }).action, { kind: 'href', href: BUSINESS.contactUrl, label: BUSINESS.contactLabel })
  // another member: words, not a button
  assert.deepEqual(liveGate({ status: needsPlan, cloud: true, onTeam: true, proOnSale: true }).action, { kind: 'ask', label: 'Ask a team admin to get Slatebox Business for the team.' })
  // a team whose Business ended
  assert.match(liveGate({ status: { ...needsPlan, lapsed: true }, cloud: true, onTeam: true }).text, /Slatebox Business has ended for this team/)
})

test('Cloud: used-up minutes, the pool, the budget and the hold say so, with no action', () => {
  const used = liveGate({ status: { available: false, code: 'allowance-used', plan: 'pro' }, cloud: true, proOnSale: true })
  assert.deepEqual(used, { code: 'allowance-used', text: 'This month\'s listening minutes are used up. They come back on the 1st.', action: null })
  assert.match(liveGate({ status: { available: false, code: 'allowance-used', plan: 'business' }, cloud: true }).text, /^Your team's listening minutes/)
  assert.match(liveGate({ status: { available: false, code: 'budget', plan: 'pro' }, cloud: true }).text, /paused for today across Slatebox Cloud/)
  assert.match(liveGate({ status: { available: false, code: 'held', plan: 'pro' }, cloud: true }).text, /paused across Slatebox Cloud/)
  assert.deepEqual(liveGate({ status: { available: false, code: 'needs-account' }, cloud: true }).action, { kind: 'link', to: SIGN_UP_PATH, label: 'Sign up' })
  assert.deepEqual(liveGate({ status: { available: false, code: 'needs-confirmed-email' }, cloud: true }).action, { kind: 'confirm-email', label: 'Send the confirmation email' })
  assert.equal(liveGate({ status: { available: false, code: 'no-provider', plan: 'pro' }, cloud: true }).text, 'Listening to calls is not available right now. Try again later.')
})

test('self-host: never a plan, a price or a payment, whatever the code', () => {
  for (const code of MESSAGE_CODES) {
    const gate = liveGate({ status: { available: false, code, plan: 'self-host' }, cloud: false, manager: true, onTeam: true, proOnSale: true, billingHere: true })
    assert.ok(gate.text, code)
    assert.doesNotMatch(gate.text, /\$|\bprices?\b|\bPro\b|\bBusiness\b|\bpay|\bplans?\b|\bupgrade|\ballowance/i, code)
    assert.ok(gate.action === null || gate.action.to === SIGN_UP_PATH, code)
  }
  assert.match(liveGate({ status: { available: false, code: 'no-provider' }, cloud: false }).text, /Admin › AI control › Listening to calls/)
  assert.match(liveGate({ status: { available: false, code: 'held' }, cloud: false }).text, /paused on this server by its administrator/)
  const words = all(liveWords({ cloud: false }))
  assert.doesNotMatch(words, /\$/)
  assert.doesNotMatch(words, /\bprices?\b/i)
  assert.doesNotMatch(words, /\bPro\b/)
  assert.doesNotMatch(words, /\bBusiness\b/)
})

test('every code the server sends has words in both editions; US spelling and "agent"', () => {
  for (const code of ACCESS_CODES) assert.ok(MESSAGE_CODES.includes(code), code)
  for (const code of MESSAGE_CODES) {
    for (const cloud of [true, false]) {
      for (const plan of [null, 'pro', 'business']) assert.equal(typeof liveMessage(code, { cloud, plan }), 'string', `${code} ${cloud} ${plan}`)
    }
  }
  assert.equal(liveMessage('nope', { cloud: true }), null)
  for (const [edition, words] of Object.entries(LIVE_WORDS)) {
    const text = all(words)
    assert.doesNotMatch(text.replaceAll('AI control', ''), /\bAI\b/, edition)
    assert.doesNotMatch(text, BRITISH, edition)
    assert.match(text, /\bagent\b/, edition)
  }
  assert.match(liveWords({ cloud: true }).upgrade, /Slatebox Pro and Business/)
})

test('a student account (Slatebox Classes): the Listen button hidden, and never an offer, a plan or a price', async () => {
  const { listenButtonState } = await import('../enterprise/client/live/live-ui-model.mjs')
  const student = { available: false, code: 'student', plan: null, gate: { manager: true, onTeam: true, proOnSale: true } }
  for (const cloud of [true, false]) {
    assert.deepEqual(liveGate({ status: student, cloud, manager: true, onTeam: true, proOnSale: true, billingHere: true }), { code: 'student', text: 'Slatebox Live is off for student accounts.', action: null })
    assert.deepEqual(listenButtonState({ status: student, cloud, canEdit: true, billingHere: true }), { kind: 'hidden' })
  }
  // an agent or a script that asks is told plainly
  assert.ok(ACCESS_CODES.includes('student') && MESSAGE_CODES.includes('student'))
  assert.equal(liveMessage('student', { cloud: true }), 'Slatebox Live is off for student accounts.')
})
