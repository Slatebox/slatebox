// "Get Slatebox Business" before there is an account or a team (growth tick 64). The launch rehearsal (tick 62) sent a
// guest from slatebox.com/plans to /business?plan=yearly and found "Save your work and verify your email before making a
// team": no price, no plan, nothing about Business. The wall now says the plan picked, Stripe's price (the same line
// the single sign-on gate shows, tick 58), what Business brings, that the same three are free self-hosted, and one
// clear next step that keeps a guest's work.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { BUSINESS_WALL_COPY, businessWall, wallAccount } from '../web/app/imports/ui/components/teams/business-wall.mjs'
import { SELF_HOST_LINK, businessPriceLine } from '../web/app/imports/ui/components/teams/security/business-gate-model.mjs'
import { PRICING_URL } from '../web/app/imports/api/common/contact.mjs'

const app = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')
const stripe = [{ interval: 'month', unitAmount: 800, currency: 'usd' }, { interval: 'year', unitAmount: 8000, currency: 'usd' }]
const guestYearly = { pay: 'business', plan: 'yearly', here: true, account: 'guest', prices: stripe }

test('a guest sees the plan they picked, Business\'s price as Stripe has it, what it brings, and Create a free account', () => {
  const wall = businessWall(guestYearly)
  assert.equal(wall.title, 'Get Slatebox Business')
  assert.equal(wall.picked, 'You picked Slatebox Business, paid yearly.')
  assert.equal(wall.price, 'Slatebox Business is $8 per member a month or $80 per member a year, plus tax where applicable.')
  assert.equal(wall.price, businessPriceLine(stripe), 'the same line as the single sign-on gate')
  assert.equal(wall.noPrice, null)
  assert.ok(wall.brings.some((t) => /agent and call pool/.test(t)))
  assert.ok(wall.brings.some((t) => /Single sign-on, SCIM provisioning and an activity log/.test(t)))
  assert.deepEqual(wall.selfHost, SELF_HOST_LINK)
  assert.match(wall.selfHost.text, /free when you self-host/)
  assert.deepEqual(wall.action, { kind: 'register', label: 'Create a free account to continue' })
  assert.equal(wall.keep, 'Everything you made as a guest comes with you.')
  assert.match(wall.next, /payment opens right here with the plan you picked/)
  assert.equal(businessWall({ ...guestYearly, plan: 'monthly' }).picked, 'You picked Slatebox Business, paid monthly.')
  assert.equal(businessWall({ ...guestYearly, plan: null }).picked, null, 'no plan named, none said back')
  assert.ok(businessWall({ ...guestYearly, live: true }).brings.some((t) => /Slatebox Live/.test(t)), 'Live where it comes with Business here')
})

test('the amount is Stripe\'s, in its currency; with none, the pricing page; while it is asked, nothing flashes', () => {
  const eur = businessWall({ ...guestYearly, prices: [{ interval: 'month', unitAmount: 750, currency: 'eur' }] })
  assert.equal(eur.price, 'Slatebox Business is €7.50 per member a month, plus tax where applicable.')
  for (const prices of [null, [], [{ interval: 'week', unitAmount: 100, currency: 'usd' }]]) {
    const wall = businessWall({ ...guestYearly, prices })
    assert.equal(wall.price, null, JSON.stringify(prices))
    assert.deepEqual(wall.noPrice, { text: 'See what Slatebox Business costs on the pricing page.', label: 'See pricing', href: PRICING_URL })
  }
  const asking = businessWall({ ...guestYearly, prices: undefined })
  assert.equal(asking.price, null)
  assert.equal(asking.noPrice, null)
})

test('each account gets its own next step', () => {
  // an unconfirmed email makes its team at once: the page's VerifyEmailPanel is its way on, not a button on the wall
  // (team-verify.mjs, arrival-friction-2)
  const unverified = businessWall({ ...guestYearly, account: 'unverified' })
  assert.equal(unverified.action, null)
  assert.equal(unverified.keep, null)
  assert.equal(unverified.next, 'Business is bought for a team. Make your team below now, confirm your email, and the payment opens right here with the plan you picked.')
  for (const account of ['signed-out', 'member']) {
    const wall = businessWall({ ...guestYearly, account })
    assert.equal(wall.action, null, account)
    assert.equal(wall.next, BUSINESS_WALL_COPY.next[account])
    assert.ok(wall.price, 'the price shows for everyone')
  }
  assert.equal(wallAccount(null), 'signed-out')
  assert.equal(wallAccount({ isAnonymous: true }), 'guest')
  assert.equal(wallAccount({ isAnonymous: false, emails: [{ address: 'a@b.co', verified: false }] }), 'unverified')
  assert.equal(wallAccount({ isAnonymous: false, emails: [{ address: 'a@b.co', verified: true }] }), 'member')
})

test('no wall without a Business link, on a server that sells nothing, or for an account not known yet', () => {
  assert.equal(businessWall({ ...guestYearly, pay: 'pro' }), null)
  assert.equal(businessWall({ ...guestYearly, pay: null }), null)
  assert.equal(businessWall({ ...guestYearly, here: false }), null, 'self-hosted: never a plan or a price')
  assert.equal(businessWall({ ...guestYearly, account: null }), null)
})

test('the words say agent, never AI, use US spelling, and hold no amount', () => {
  const words = JSON.stringify([BUSINESS_WALL_COPY, businessWall({ ...guestYearly, live: true })])
  assert.doesNotMatch(words, /\bAI\b/)
  assert.doesNotMatch(words, /\b(colour|centre|favourite|organis|licence|behaviour|analys(e|ing)\b)/i)
  for (const file of ['imports/ui/components/teams/business-wall.mjs', 'imports/ui/components/teams/BusinessWall.jsx', 'imports/ui/pages/Team.jsx', 'imports/ui/pages/Login.jsx']) {
    assert.doesNotMatch(app(file), /\$\d|BUSINESS_PRICES|unitAmountPerSeat/, file)
  }
})

test('the team page and the sign-in page show it; the prices come from business.prices, which anyone may ask', () => {
  const team = app('imports/ui/pages/Team.jsx')
  assert.match(team, /const wall = useBusinessWall\(\{ pay: params\.get\('pay'\), plan: params\.get\('plan'\), account: meReady \? wallAccount\(user\) : null \}\)/)
  assert.match(team, /if \(blocked && wall\) start = <BusinessWall wall=\{wall\} onAction=\{register\} titled=\{false\} \/>/)
  assert.match(team, /const blocked = user && !teamAllows\(account\)\.makeTeam/)
  assert.match(team, /\{wall && !blocked && <BusinessWall wall=\{wall\} \/>\}\n\s+\{start\}/)
  assert.match(team, /blocked && wall \? \{ title: wall\.title, subtitle: wall\.next \}/)
  // the guest's registration keeps their work, and says what it is for
  assert.match(team, /Create a free account to get Slatebox Business for your \$\{lower\}\. Your work comes with you\./)
  const login = app('imports/ui/pages/Login.jsx')
  assert.match(login, /useBusinessWall\(\{ pay: query\.get\('pay'\), plan: query\.get\('plan'\), account: 'signed-out' \}\)/)
  assert.match(login, /<BusinessWall wall=\{businessWall\} compact \/>/)
  const wall = app('imports/ui/components/teams/BusinessWall.jsx')
  assert.match(wall, /Meteor\.callAsync\(CONSTANTS\.methods\.business\.prices\)/)
  assert.match(wall, /const wanted = pay === 'business' && paymentsHere\(\)/)
  assert.match(app('imports/api/common/constants.js'), /prices: 'business\.prices',/)
  // the server: Stripe's amounts only, no team or person read, a minute's cache for an answer anyone may ask
  const server = app('server/methods/business.js')
  const start = server.indexOf('async [CONSTANTS.methods.business.prices]()')
  assert.ok(start > 0)
  const body = server.slice(start, server.indexOf('\n  },', start))
  assert.match(body, /^async \[CONSTANTS\.methods\.business\.prices\]\(\) \{\n {4}requireCloudLicense\(\)\n {4}if \(!cloudReady\(\) \|\| !businessOnSale\(Meteor\.settings\)\) return null/)
  assert.match(body, /BUSINESS_INTERVALS\.map\(async \(interval\) => offerOfPrice\(await businessPrice\(stripe, interval\), interval\)\)/)
  assert.doesNotMatch(body, /teamMember|Meteor\.user|userId|Organizations/)
  assert.match(body, /publicPrices = \{ until: Date\.now\(\) \+ 60_000, answer \}/)
})
