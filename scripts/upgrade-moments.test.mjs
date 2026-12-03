import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { menuProItem } from '../web/app/imports/ui/components/billing/pay/menu-pro.mjs'
import { proBrings, sheetHeader, BUSINESS_BRINGS } from '../web/app/imports/ui/components/billing/pay/pay-copy.mjs'
import { proPriceWords } from '../web/app/imports/api/pro/prices.mjs'
import { proCreditsInWords } from '../web/app/server/metering/policy.mjs'

// The paid upgrade moments (audit 2026-12-02, prod + test walks): Listen to a call offers the pay sheet where Pro is sold,
// a guest's Pro sheet says what Pro brings, the account menu reaches Pro in one click, and the sheet says "agent".
const root = new URL('../', import.meta.url)
const read = path => readFileSync(new URL(path, root), 'utf8')
const app = path => read('web/app/' + path)
const PRICE = proPriceWords('month').label
const credits = proCreditsInWords()

test('Listen to a call: Pro is for sale by the meter\'s own settings, not the raw settings file', () => {
  // Cloud's deploy settings carry metering.proRequiredFrom, so settings.free.proRequiredFrom is unset there and the
  // old proOnSale(settings) said "not for sale": every free member was sent to "Talk to us about Slatebox Pro".
  const live = read('enterprise/server/live/meteor.js')
  const gateOf = live.slice(live.indexOf('async gateOf('), live.indexOf('async gateOf(') + 900)
  assert.match(gateOf, /proOnSale: paymentsOn\(\) && proOnSale\(await meterSettings\(\)\)/)
  assert.doesNotMatch(gateOf, /proOnSale\(settings\)/)
  assert.match(live, /import \{ meterSettings \} from '\/server\/metering\/meteor\.js'/)
  assert.match(live, /import \{ paymentsOn \} from '\/server\/cloud-lock-meteor\.js'/)
  // the same answer meter.summary gives as proAvailable
  assert.match(app('server/metering/meteor.js'), /proAvailable: paymentsOn\(\) && proOnSale\(settings\)/)
})

test('meter.proOffer: what Pro brings, for anyone, and nothing about the person', () => {
  const meter = app('server/metering/meteor.js')
  const at = meter.indexOf("async 'meter.proOffer'()")
  assert.ok(at > 0)
  const body = meter.slice(at, meter.indexOf('\n  },', at))
  assert.match(body, /if \(!meterOn\(\) \|\| !paymentsOn\(\)\) return null/)
  assert.match(body, /if \(!proOnSale\(settings\)\) return null/)
  assert.match(body, /return \{ credits: proCreditsInWords\(settings\.free\) \}/)
  assert.doesNotMatch(body, /userAsync|userId|this\.connection/, 'the offer is the same for everyone')
  assert.match(app('imports/api/common/constants.js'), /proOffer: 'meter\.proOffer'/)
})

test('the Pro sheet never shows the price alone: a guest reads what Pro brings from meter.proOffer', () => {
  const pane = app('imports/ui/components/billing/pay/ProPane.jsx')
  assert.match(pane, /const offer = useProOffer\(!summary\?\.credits\)/)
  assert.match(pane, /const credits = summary\?\.credits \|\| offer\?\.credits \|\| null/)
  assert.match(pane, /<CheckList rows=\{proBrings\(credits\)\} \/>/)
  const host = app('imports/ui/components/billing/pay/useProOffer.js')
  assert.match(host, /export function useProOffer\(needed = true\)/)
  assert.match(host, /if \(!needed \|\| !paymentsHere\(\)\) return undefined/, 'never asked where no payments are taken')
  // the offer's credits are the member's own rows
  assert.deepEqual(proBrings(credits).map(r => r.icon), ['ai', 'picture', 'video'])
})

test('the sheet says "agent", never "AI", where it names what Pro brings', () => {
  assert.equal(proBrings(credits)[0].text, `About ${credits.draftsPerMonth} agent drafts a month, up to ${credits.draftsPerDay} a day`)
  assert.equal(sheetHeader({ action: 'pro', from: 'draft' }).title, 'Keep going with Slatebox Pro')
  for (const row of [...proBrings(credits), ...BUSINESS_BRINGS]) assert.doesNotMatch(row.text, /\bAI\b/, row.text)
  for (const from of ['draft', 'call', 'pictures', 'image', 'plan', 'agents', 'voice', 'profile']) {
    assert.doesNotMatch(sheetHeader({ action: 'pro', from }).title, /\bAI\b/, from)
  }
})

test('account menu: one click to Pro on Cloud, with the price and what it brings', () => {
  const summary = { metered: true, proAvailable: true, proState: null, credits }
  const member = menuProItem({ here: true, metered: true, summary, priceLabel: PRICE })
  assert.deepEqual(member, { action: 'pro', label: 'Get Slatebox Pro', hint: `${PRICE}: about ${credits.draftsPerMonth} agent drafts a month, calls and images` })
  const guest = menuProItem({ here: true, metered: true, guest: true, offer: { credits }, priceLabel: PRICE })
  assert.equal(guest.action, 'pro')
  assert.equal(guest.hint, member.hint)
  // Pro already on, or its card to fix: Your Pro (never a second purchase)
  assert.deepEqual(menuProItem({ here: true, metered: true, summary: { ...summary, proState: { active: true } } }), { action: 'manage', label: 'Your Pro', hint: null })
  assert.equal(menuProItem({ here: true, metered: true, summary: { ...summary, proState: { pastDue: true } } }).action, 'manage')
})

test('account menu: no Pro row on self-host, where Pro is not sold, or before the summary is read', () => {
  const summary = { metered: true, proAvailable: true, proState: null, credits }
  assert.equal(menuProItem({ here: false, metered: true, summary, priceLabel: PRICE }), null, 'self-host: no plan, no price')
  assert.equal(menuProItem({ here: true, metered: false, summary, priceLabel: PRICE }), null)
  assert.equal(menuProItem({ here: true, metered: true, summary: { ...summary, proAvailable: false } }), null)
  assert.equal(menuProItem({ here: true, metered: true, summary: null }), null, 'no "Get Slatebox Pro" flashed at someone who has it')
  assert.equal(menuProItem({ here: true, metered: true, guest: true, offer: null }), null)
  const menu = app('imports/ui/components/AccountMenu.jsx')
  assert.match(menu, /menuProItem\(\{ here: paymentsHere\(\), metered: metered\(\), guest, summary, offer, priceLabel: proPriceWords\('month'\)\.label \}\)/)
  // surface: the pay funnel counts the menu apart from the profile (pay-funnel.mjs); the sheet reads from as before
  assert.match(menu, /paySheet\.open\(\{ action: pro\.action, from: 'profile', surface: 'menu' \}\)/)
  // the summary is read when the menu opens, not on every page
  assert.match(menu, /if \(!anchorEl \|\| !payable \|\| !user \|\| isGuest \|\| summary\) return/)
})
