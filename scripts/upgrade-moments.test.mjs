import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { menuProItem } from '../web/app/imports/ui/components/billing/pay/menu-pro.mjs'
import { proBrings, sheetHeader, BUSINESS_BRINGS, LIVE_BRINGS, businessBrings, liveIncluded } from '../web/app/imports/ui/components/billing/pay/pay-copy.mjs'
import { proPriceWords } from '../web/app/imports/api/pro/prices.mjs'
import { proCreditsInWords } from '../web/app/server/metering/policy.mjs'
import { menuProMoment } from '../web/app/imports/ui/components/billing/pay/menu-pro.mjs'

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
  assert.match(live, /import \{ [^}]*\bmeterSettings\b[^}]*\} from '\/server\/metering\/meteor\.js'/)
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
  assert.match(pane, /const live = liveIncluded\(useLiveStatus\(\)\)/)
  assert.match(pane, /<CheckList rows=\{proBrings\(credits, \{ live \}\)\} \/>/)
  const host = app('imports/ui/components/billing/pay/useProOffer.js')
  assert.match(host, /export function useProOffer\(needed = true\)/)
  assert.match(host, /if \(!needed \|\| !paymentsHere\(\)\) return undefined/, 'never asked where no payments are taken')
  // the offer's credits are the member's own rows
  assert.deepEqual(proBrings(credits).map(r => r.icon), ['ai', 'picture', 'video'])
})

test('the sheet says "agent", never "AI", where it names what Pro brings', () => {
  assert.equal(proBrings(credits)[0].text, `About ${credits.draftsPerMonth} agent drafts a month, up to ${credits.draftsPerDay} a day`)
  assert.equal(sheetHeader({ action: 'pro', from: 'draft' }).title, 'Keep going with Slatebox Pro')
  for (const row of [...proBrings(credits, { live: true }), ...businessBrings({ live: true })]) assert.doesNotMatch(row.text, /\bAI\b/, row.text)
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

test('account menu (growth tick 21): only the Get Slatebox Pro row is counted, shown when the menu opens with it, clicked when chosen', () => {
  const summary = { metered: true, proAvailable: true, proState: null, credits }
  assert.equal(menuProMoment(menuProItem({ here: true, metered: true, summary, priceLabel: PRICE })), 'menu-pro')
  assert.equal(menuProMoment(menuProItem({ here: true, metered: true, guest: true, offer: { credits }, priceLabel: PRICE })), 'menu-pro')
  // Your Pro, no row (self-host, Pro not sold here such as a verified educator, summary unread): nothing counted
  assert.equal(menuProMoment(menuProItem({ here: true, metered: true, summary: { ...summary, proState: { active: true } } })), null)
  assert.equal(menuProMoment(menuProItem({ here: true, metered: true, summary: { ...summary, proAvailable: false } })), null)
  assert.equal(menuProMoment(menuProItem({ here: false, metered: true, summary, priceLabel: PRICE })), null)
  assert.equal(menuProMoment(menuProItem({ here: true, metered: true, summary: null })), null)
  assert.equal(menuProMoment(null), null)
  const menu = app('imports/ui/components/AccountMenu.jsx')
  assert.match(menu, /const proMoment = menuProMoment\(pro\)/)
  assert.match(menu, /React\.useEffect\(\(\) => \{ if \(menuOpen && proMoment\) reportPrompt\(proMoment, 'shown'\) \}, \[menuOpen, proMoment\]\)/)
  assert.match(menu, /if \(proMoment\) reportPrompt\(proMoment, 'clicked', 'pro'\); paySheet\.open\(\{ action: pro\.action, from: 'profile', surface: 'menu' \}\)/)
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

// Growth tick 19 (2026-12-03): the sheet named drafts, images and calls, but not the paid things people ask for.
test('the Pro and Business sheets name Slatebox Live where it is on here, and Business names single sign-on', () => {
  // Pro: a fourth row for Slatebox Live, only when live.status says listening is on here
  assert.equal(proBrings(credits, { live: true }).length, 4)
  assert.deepEqual(proBrings(credits, { live: true })[3], LIVE_BRINGS.pro)
  assert.match(LIVE_BRINGS.pro.text, /^Slatebox Live: the agent listens to your calls and builds the slate/)
  assert.equal(proBrings(credits).length, 3, 'no Live row unless asked')
  assert.deepEqual(proBrings(null, { live: true }), [], 'never the Live row alone, without the credits')
  // Business: single sign-on, SCIM and the activity log always (Business on Cloud, team-security.mjs); Live for the team where on
  assert.ok(BUSINESS_BRINGS.some(r => /^Single sign-on, SCIM provisioning and an activity log/.test(r.text)))
  assert.deepEqual(businessBrings(), [...BUSINESS_BRINGS])
  assert.deepEqual(businessBrings({ live: true }), [...BUSINESS_BRINGS, LIVE_BRINGS.business])
  assert.match(LIVE_BRINGS.business.text, /one shared pool of listening minutes/)
  // live.status → whether Live comes with a plan here
  assert.equal(liveIncluded(null), false, 'Live is not on this server, or the ask failed')
  assert.equal(liveIncluded({ available: false, code: 'turned-off', plan: null }), false, 'the server turned listening off')
  assert.equal(liveIncluded({ available: false, code: 'allowance-off', plan: 'pro' }), false, 'Pro carries no listening minutes')
  assert.equal(liveIncluded({ available: false, code: 'needs-plan', plan: null }), true, 'a free account: Live comes with Pro')
  assert.equal(liveIncluded({ available: false, code: 'needs-account', plan: null }), true, 'a guest buying Pro gets it too')
  assert.equal(liveIncluded({ available: true, plan: 'pro' }), true)
  assert.equal(liveIncluded({ available: false, code: 'turned-off', plan: 'pro' }), true, 'a person who has Pro and switched Live off still has it')
  // the panes ask live.status once a page, only where payments are taken, and use it
  const hook = app('imports/ui/components/billing/pay/useLiveStatus.js')
  assert.match(hook, /export default function useLiveStatus\(needed = true\)/)
  assert.match(hook, /if \(!needed \|\| !paymentsHere\(\)\) return undefined/, 'never asked where no payments are taken')
  assert.match(hook, /Meteor\.callAsync\('live\.status', \{\}\)/)
  assert.match(hook, /\.catch\(\(\) => \{ liveStatusAsk = null; return null \}\)/, 'a failed ask names no Live row')
  const business = app('imports/ui/components/billing/pay/BusinessPane.jsx')
  assert.match(business, /const liveOn = liveIncluded\(useLiveStatus\(\)\)/)
  assert.match(business, /<CheckList rows=\{businessBrings\(\{ live: liveOn \}\)\} \/>/)
  // US spelling, "agent", no processor name
  for (const row of [LIVE_BRINGS.pro, LIVE_BRINGS.business, ...BUSINESS_BRINGS]) {
    assert.doesNotMatch(row.text, /\bAI\b|Stripe|\b(colour|organis|licence|favour)/i, row.text)
  }
})

test("AccountMenu runs every hook before its signed-out early return (React #310 on reload, 2026-12-03)", () => {
  const src = readFileSync(new URL("../web/app/imports/ui/components/AccountMenu.jsx", import.meta.url), "utf8")
  const body = src.slice(src.indexOf("export default function AccountMenu"))
  const early = body.indexOf("if (!user) return null")
  assert.ok(early > 0, "the early return is there")
  const after = body.slice(early, body.indexOf("\n}\n", early))
  assert.doesNotMatch(after, /\buse[A-Z]\w*\(|React\.use\w+\(/, "no hook after the early return")
})

test('a verified educator is offered no Get Pro and no top-up, in the menu or in Credits (TEST proof 2026-12-03)', () => {
  const base = { here: true, metered: true, guest: false, priceLabel: '$5 a month' }
  // the meter answers an educator with proAvailable false, but the row also refuses on education alone
  assert.equal(menuProItem({ ...base, summary: { metered: true, education: true, proAvailable: true, credits: null } }), null)
  assert.equal(menuProItem({ ...base, summary: { metered: true, education: true, proAvailable: false } }), null)
  assert.equal(menuProItem({ ...base, summary: { metered: true, proAvailable: true } })?.action, 'pro', 'a member still sees it')
  const meter = readFileSync(new URL('../web/app/server/metering/meteor.js', import.meta.url), 'utf8')
  const summary = meter.slice(meter.indexOf("async 'meter.summary'()"))
  assert.match(summary, /topUpsAvailable: paymentsOn\(\) && !educator/)
  assert.match(summary, /proAvailable: paymentsOn\(\) && proOnSale\(settings\) && !educator/)
  assert.match(summary, /businessAvailable: paymentsOn\(\) && proOnSale\(settings\)/)
  const panel = readFileSync(new URL('../web/app/imports/ui/components/billing/ProPanel.jsx', import.meta.url), 'utf8')
  assert.match(panel, /Free Slatebox Pro for educators/)
  assert.match(panel, /\{!holding && !summary\.education && \(/, 'no Pro pitch for an educator')
  const balance = readFileSync(new URL('../web/app/imports/ui/components/billing/Balance.jsx', import.meta.url), 'utf8')
  assert.match(balance, /const canPay = summary\.topUpsAvailable/, 'Top up follows topUpsAvailable')
})
