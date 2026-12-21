// Pro is offered to someone only when the server's checkout would sell it to them, in every place that offers it, and someone
// whose Pro is paused (a renewal not seen yet, a card dispute) reads that instead (review of 2026-12-21: Credits said paused while
// Your Pro, a refusal's button, the agent's links and the account menu still led to Get Pro). One rule: api/pro/buy-rule.mjs.
// Credits itself is mounted over the same 33 states in pay-sheet-mount.test.mjs.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { PRO_STATES } from './pro-states.mjs'
import { proBuyRefusal, proHeld, proPane, proPaused } from '../web/app/imports/api/pro/buy-rule.mjs'
import { payRoute } from '../web/app/imports/api/billing/pay-route.mjs'
import { usedUpDetails, payAlso } from '../web/app/server/metering/refusal-pay.mjs'
import { DEFAULT_METERING, route } from '../web/app/server/metering/policy.mjs'
import { agentAllowanceSummary } from '../web/app/server/metering/agent-allowance.mjs'
import { nudgeArms } from '../web/app/server/pro-nudge.mjs'
import { manageView } from '../web/app/imports/ui/components/billing/pay/manage-view.mjs'
import { menuProItem } from '../web/app/imports/ui/components/billing/pay/menu-pro.mjs'
import { inlinePayActions, refusalAction } from '../web/app/imports/ui/components/billing/pay/pay-notice.mjs'
import { upgradeCard } from '../web/app/imports/api/common/learn/course-builder-ui.mjs'
import { resourceUpgradeWords } from '../web/app/imports/api/common/learn/public-course-caps.mjs'

const NEEDS_PRO = ['pro', 'pro-images', 'pro-calls', 'pro-voice']
const settings = (ownKeys) => ({ ...structuredClone(DEFAULT_METERING), free: { ...DEFAULT_METERING.free, proRequiredFrom: 'now' }, ownKeys })
// meteor.js personOf, for someone whose Pro is not on
const personIn = (s) => ({ id: 'p', anonymous: false, emailVerified: true, included: false, pro: false, proPastDue: Boolean(s.summary.proState?.pastDue), ...(s.paused && { proPaused: true }) })

/** Every place that offers Pro, for one state → { place: whether it offers Pro }. */
function offers({ summary, held }) {
  const out = {}
  const flags = summary
  out['Your Pro'] = manageView(summary, {}).rows.some(row => /^Get Pro/.test(row.button || ''))
  out['account menu'] = menuProItem({ here: true, metered: true, summary })?.action === 'pro'
  for (const code of NEEDS_PRO) {
    const pay = payRoute({ code, summary })
    out[`refusal ${code}`] = pay.action === 'pro'
    out[`refusal ${code}, button`] = refusalAction({ code }, { summary, ownKeys: true })?.action === 'pro'
    // the server's answer from before the state changed is put right by what the page knows now
    if (held) out[`old refusal ${code}, button`] = refusalAction({ code, pay: { action: 'pro' } }, { summary, ownKeys: true })?.action === 'pro'
    out[`refusal ${code}, in the chat`] = inlinePayActions({ code }, { summary, ownKey: true, ownKeys: true }).some(a => a.action === 'pro')
    out[`refusal ${code}, links for an agent`] = usedUpDetails({ pay, flags }).next.some(n => n.offer === 'pro')
  }
  out['beside a balance'] = payAlso({ action: 'topup', wallet: 'me' }, flags) === 'pro'
  out['balance used up, in the chat'] = inlinePayActions({ code: 'balance' }, { summary }).some(a => a.action === 'pro')
  out['no balance sold'] = payRoute({ code: 'balance', summary: { ...summary, topUpsAvailable: false, ownKeysAvailable: false } }).action === 'pro'
  return out
}

test('33 states: every place offers Pro exactly when checkout would sell it', () => {
  assert.equal(PRO_STATES.length, 33)
  const wrong = []
  for (const state of PRO_STATES) {
    assert.equal(proHeld(state.summary.proState), state.held, state.name)
    assert.equal(proHeld(state.pro), state.held, `${state.name}, as stored`)
    assert.equal(proPaused(state.summary.proState), state.paused, state.name)
    const sold = proBuyRefusal({ held: state.held, onSale: state.onSale, educator: state.educator }) === null
    for (const [place, offered] of Object.entries(offers(state))) if (offered !== sold) wrong.push(`${state.name}: ${place} ${offered ? 'offers' : 'hides'} Pro`)
    // the profile link an agent hands on, and the note after a closed checkout, know only what the person holds
    assert.equal(proPane(state.summary.proState) === 'pro', !state.held, state.name)
    assert.equal(nudgeArms({ pro: state.pro }), !state.held, state.name)
  }
  assert.deepEqual(wrong, [])
})

test('paused Pro reads the same everywhere: why, whom to write to, and the ways on that still work', () => {
  const paused = PRO_STATES.filter(s => s.paused && s.onSale && !s.educator)
  assert.equal(paused.length, 4)
  assert.equal(proPane({ status: 'past_due', pastDue: true }), 'card', 'a card to fix is still that')
  for (const { name, summary } of paused) {
    const view = manageView(summary, {})
    assert.equal(view.status.title, 'Your Pro is paused', name)
    assert.match(view.notices.join(' '), /paused.*Write to us at https:\/\/slatebox\.com\/contact/, name)
    assert.equal(view.notices.filter(n => /paused/.test(n)).length, 1, 'said once')
    assert.doesNotMatch(JSON.stringify(view), /stays on|has ended|renews on/i, name)
    assert.equal(view.pinned, null, 'no card of theirs to fix')
    for (const code of [...NEEDS_PRO, 'pro-past-due']) {
      const pay = payRoute({ code, summary })
      assert.equal(pay.action, 'manage', `${name}: ${code}`)
      assert.equal(payRoute({ code, summary: { ...summary, emailVerified: false } }).action, 'manage', 'not behind confirming an email')
      const buttons = inlinePayActions({ code, pay: { ...pay, also: payAlso(pay, summary) } }, { summary, ownKey: true, ownKeys: true })
      assert.deepEqual(buttons.map(b => b.label), ['Your Pro', 'Add a balance', 'Use your own key'], `${name}: ${code}`)
      // before the page has read its meter, the server's answer alone says the same
      assert.deepEqual(inlinePayActions({ code, pay: { ...pay, also: payAlso(pay, summary) } }, {}).map(b => b.action), ['manage', 'topup'])
      assert.deepEqual(usedUpDetails({ pay, flags: summary }).next.map(n => n.offer), ['topup', 'own-key'])
    }
    assert.equal(proPane(summary.proState), 'manage')
  }
})

test('the meter\'s own words never tell someone with paused Pro to get it', () => {
  for (const state of PRO_STATES.filter(s => s.paused)) for (const own of [true, false]) {
    const s = settings(own)
    const person = personIn(state)
    const ask = (over) => route({ kind: 'ai', feature: 'welcome', person, keys: {}, usage: {}, wallets: {}, global: {}, settings: s, now: Date.now(), ...over })
    const used = { agentToday: { uses: 99, micros: 0 } }
    const said = [ask({ usage: used }), ask({ kind: 'imageSearch', feature: 'x' }), ask({ kind: 'voice', feature: 'x' }), ask({ feature: 'voice-chat' }),
      ask({ usage: used, wallets: { personal: { balanceMicros: 1, heldMicros: 0 } }, estimateMicros: 1000 })]
    for (const answer of said) {
      assert.equal(answer.ok, false)
      assert.match(answer.message, /Your Slatebox Pro is paused/, state.name)
      assert.doesNotMatch(answer.message, /Get Pro|get Slatebox Pro|comes? with Slatebox Pro|\$5/, state.name)
    }
    assert.match(said[0].message, /^You've used today's free agent requests\. /)
    assert.match(said[4].message, /balance is too low/)
    assert.doesNotMatch(said[4].message, /balance still works/)
    const left = agentAllowanceSummary({ person, usage: used, settings: s })
    assert.doesNotMatch(left.words, /Slatebox Pro/)
    assert.match(left.words, /a balance/)
  }
  // everyone else reads what they always have
  const plain = route({ kind: 'ai', feature: 'welcome', person: personIn(PRO_STATES[0]), keys: {}, usage: { agentToday: { uses: 99, micros: 0 } }, wallets: {}, global: {}, settings: settings(true), now: Date.now() })
  assert.match(plain.message, /Slatebox Pro, \$5 a month/)
})

test('a course from your own posts, and Slatebox Live, follow the same rule', () => {
  const words = resourceUpgradeWords({ tier: 'member', paused: true })
  assert.doesNotMatch(words, /Get Pro/)
  assert.deepEqual(upgradeCard({ error: 'course_resource_upgrade', reason: words, details: { upgrade: true, tier: 'member', paused: true } }), { text: words, getPro: false, yourPro: true, saveAccount: false })
  assert.match(readFileSync(new URL('../web/app/server/instance/account-summary.mjs', import.meta.url), 'utf8'), /pay=\$\{proPane\(pro\)\}/)
  const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
  const caps = read('web/app/server/learn/public-caps-meteor.js')
  assert.equal(caps.match(/forPaused\(/g).length, 3, 'a start, a check and a try')
  assert.match(read('web/app/server/metering/meteor.js'), /proPaused\(proSummary\(user\.pro, now\)\) && \{ proPaused: true \}/)
  assert.match(read('enterprise/server/live/meteor.js'), /proOnSale\(await meterSettings\(\)\) && !proHeld\(user\.pro\)/)
})

test('a page never prints the contact form\'s address: "Contact us about it" is the link', async () => {
  const { React } = await import('./jsx-render.mjs')
  const { createRequire } = await import('node:module')
  const { renderToStaticMarkup } = createRequire(new URL('../web/app/package.json', import.meta.url))('react-dom/server')
  const { BILLING_CONTACT_URL } = await import('../web/app/imports/api/common/contact.mjs')
  const { default: ContactLinkText } = await import('../web/app/imports/ui/components/billing/ContactLinkText.jsx')
  const said = (text) => renderToStaticMarkup(React.createElement(ContactLinkText, { text })).replace(/<style[^>]*>.*?<\/style>/g, '')
  for (const text of [`It is on hold. Write to us at ${BILLING_CONTACT_URL}.`, `Write to us at ${BILLING_CONTACT_URL}, or ask a team admin.`, `See ${BILLING_CONTACT_URL}`]) {
    const html = said(text)
    assert.ok(html.includes(`href="${BILLING_CONTACT_URL}"`), html)
    assert.doesNotMatch(html.replace(/<[^>]*>/g, ''), /https?:|write to us at/i)
  }
  assert.equal(said(`On hold. Write to us at ${BILLING_CONTACT_URL}.`).replace(/<[^>]*>/g, ''), 'On hold. Contact us about it.')
  assert.equal(said(`If your card was charged, write to us at ${BILLING_CONTACT_URL}.`).replace(/<[^>]*>/g, ''), 'If your card was charged, contact us about it.')
  assert.equal(said('Nothing to link'), 'Nothing to link')
})

test('a paused Pro that will not renew is not asked to stop renewing', async () => {
  const { manageView: view } = await import('../web/app/imports/ui/components/billing/pay/manage-view.mjs')
  const row = (name) => view(PRO_STATES.find((s) => s.name === `${name}, Pro sold here`).summary, { invoices: [] }).rows.find((r) => r.key === 'renewal')
  assert.equal(row('will not renew, card dispute').title, 'It will not renew')
  assert.equal(row('will not renew, card dispute').button, null)
  assert.equal(row('on, card dispute').button, 'Stop renewing')
})
