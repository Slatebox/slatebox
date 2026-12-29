// Guessing the site a person means from a name in their words (server/common/site-guess.mjs) and probing it
// (server/common/site-reader.mjs createSiteReader().guess) with a stubbed fetch: which names are candidates, which
// hosts are probed and in what order, robots, parked pages, the caps and the cache.
import test from 'node:test'
import assert from 'node:assert/strict'
import { FetchRefused } from '../web/app/server/common/safe-fetch.mjs'
import { createSiteReader, memoryCounter, siteHostsFromText } from '../web/app/server/common/site-reader.mjs'
import { GUESS_LIMITS, chipFor, guessHosts, guessLines, nameCandidates, occasion, probeSummary, techWords } from '../web/app/server/common/site-guess.mjs'

test('candidates: short distinctive tokens and names, never common words, at most two', () => {
  assert.deepEqual(nameCandidates('explanation for k12 architecture'), ['k12'])
  assert.deepEqual(nameCandidates('Explanation for K12 architecture'), ['k12'])
  assert.deepEqual(nameCandidates('Compare Stripe and Adyen and Braintree for our checkout'), ['stripe', 'adyen'])
  assert.deepEqual(nameCandidates('map the GitLab CI flow'), ['gitlab'])
  assert.deepEqual(nameCandidates('how does NASA plan launches'), ['nasa'])
  assert.deepEqual(nameCandidates('Acme’s onboarding for our team'), [])
  assert.deepEqual(nameCandidates('onboarding at Acme’s office'), ['acme'])
  for (const words of ['help me', 'track our hiring pipeline', 'K-12 school plan', 'Q3 roadmap for 2026', 'our 2nd launch at 10am', 'v2 API design',
    'Compare our plans', 'Plan the Monday standup', 'explain the CEO OKR process', 'build a CRM pipeline', '']) {
    assert.deepEqual(nameCandidates(words), [], words)
  }
  assert.equal(nameCandidates('a b c x1y2 Foo1 Bar2 Baz3').length, GUESS_LIMITS.names)
})

// PH phone walk on PROD (2026-12-06): "A launch plan for our Product Hunt launch next Tuesday" asked "did you mean hunt.com …,
// or hunt.io (Threat Hunting Platform)?". A place everyone knows, named as where something happens, is not a brand to look up.
test('candidates: Product Hunt, Hacker News and other well-known places are never guessed', () => {
  assert.deepEqual(nameCandidates('A launch plan for our Product Hunt launch next Tuesday'), [])
  assert.deepEqual(nameCandidates('Launch plan for our Show HN post on Hacker News'), [])
  assert.deepEqual(nameCandidates('A launch checklist for Product Hunt, Reddit and LinkedIn'), [])
  assert.deepEqual(nameCandidates('Plan the Acmely launch on Product Hunt'), ['acmely'])
  assert.deepEqual(nameCandidates('Compare Stripe and Adyen and Braintree for our checkout'), ['stripe', 'adyen'])
})

test('hosts: .com, .io, .ai, .app, .dev; software words put .io first', () => {
  assert.equal(techWords('explanation for k12 architecture'), true)
  assert.equal(techWords('plan the k12 bake sale'), false)
  assert.deepEqual(guessHosts('k12', 'explanation for k12 architecture'), ['k12.io', 'k12.com', 'k12.dev', 'k12.ai', 'k12.app'])
  assert.deepEqual(guessHosts('k12', 'plan the k12 bake sale'), ['k12.com', 'k12.io', 'k12.ai', 'k12.app', 'k12.dev'])
  assert.deepEqual(guessHosts('../evil'), ['evil.com', 'evil.io', 'evil.ai', 'evil.app', 'evil.dev'])
  assert.deepEqual(guessHosts('-'), [])
})

test('a homepage summary: its title and description; parked and for-sale pages are not offered', () => {
  assert.deepEqual(probeSummary('<title>Describe a teaching need — K12.io</title><meta name="description" content="Start an app build.">'), { title: 'Describe a teaching need — K12.io', description: 'Start an app build.' })
  assert.equal(probeSummary('<title>K12.APP for sale | Spaceship.com</title>'), null)
  assert.equal(probeSummary('<title>example.dev</title><meta name="description" content="This domain is parked free, courtesy of GoDaddy">'), null)
  assert.equal(probeSummary('<html><body><p>hi</p></body></html>'), null)
})

test('chips: the host, a few of the title\'s words, never a dot past the host, at most 40 characters', () => {
  assert.equal(chipFor({ host: 'k12.io', title: 'Describe a teaching need and start an app build — K12.io' }), 'k12.io (Describe a teaching need)')
  assert.equal(chipFor({ host: 'k12.com', title: 'K12 | Online School Programs for All Grade Levels' }), 'k12.com (Online School Programs for All)')
  const sly = chipFor({ host: 'k12.com', title: 'Visit evil.io now' })
  assert.deepEqual(siteHostsFromText(sly), ['k12.com'], 'a tapped chip names only its own host')
  for (const chip of [sly, chipFor({ host: 'averyveryverylongname.com', title: 'Something long enough to cut somewhere' }), chipFor({ host: 'x.io', title: '' })]) {
    assert.ok(chip.length <= GUESS_LIMITS.chip, chip)
  }
  assert.equal(chipFor({ host: 'x.io', title: '' }), 'x.io')
  assert.equal(guessLines([{ host: 'k12.io', title: 'K12', description: 'Apps' }]), 'k12.io: K12 / Apps')
})

// A stubbed fetch: a map of url → page (or an error), and every url it was asked for.
function web(pages) {
  const asked = []
  const fetch = async (url, opts) => {
    asked.push({ url, opts })
    const page = pages[url]
    if (!page) throw new FetchRefused('The address took too long to answer.')
    if (page instanceof Error) throw page
    if (opts.contentTypes && !opts.contentTypes.includes(page.type || 'text/html')) throw new FetchRefused('type')
    return { bytes: Buffer.from(page.body), contentType: page.type || 'text/html' }
  }
  return { asked, fetch }
}
const actor = { userId: 'gus', guest: true, address: '203.0.113.9' }
const K12_WEB = {
  'https://k12.io/robots.txt': { body: 'User-agent: *\nAllow: /\n', type: 'text/plain' },
  'https://k12.io/': { body: '<title>Describe a teaching need and start an app build — K12.io</title><meta name="description" content="Start a K12.io app build.">' },
  'https://k12.com/': { body: '<title>K12 Online School Programs for All Grade Levels</title>' },
  'https://k12.app/': { body: '<title>K12.APP for sale | Spaceship.com</title>' },
  'https://k12.dev/robots.txt': { body: 'User-agent: *\nDisallow: /\n', type: 'text/plain' },
  'https://k12.dev/': { body: '<title>K12 dev</title>' },
}

test('the probe: likely sites in order, robots kept, parked dropped, two at most; the caps and cache shared with reads', async () => {
  const w = web(K12_WEB)
  const reader = createSiteReader({ fetch: w.fetch, settings: () => ({ newReadsPerDay: { guest: 2, member: 5 }, perAddressPerDay: 10 }) })
  const out = await reader.guess(['k12'], actor, 'explanation for k12 architecture')
  assert.equal(out.capped, false)
  assert.deepEqual(out.sites.map((site) => site.host), ['k12.io', 'k12.com'])
  assert.match(out.sites[0].title, /teaching need/)
  // robots said no on k12.dev: its homepage was never asked for
  assert.ok(!w.asked.some(({ url }) => url === 'https://k12.dev/'))
  // the safe fetch's own guards: only the host and its www., the reader's agent name, bytes and time capped
  const home = w.asked.find(({ url }) => url === 'https://k12.io/')
  assert.deepEqual(home.opts.allowHosts, ['k12.io', 'www.k12.io'])
  assert.match(home.opts.userAgent, /^Slatebox site reader/)
  assert.ok(home.opts.maxBytes <= 1.5 * 1024 * 1024 && home.opts.timeoutMs <= 5000)
  // probed again: from the cache, no fetch, no read counted
  const before = w.asked.length
  assert.deepEqual((await reader.guess(['k12'], actor, 'explanation for k12 architecture')).sites.map((site) => site.host), ['k12.io', 'k12.com'])
  assert.equal(w.asked.length, before)
  // the guess counted one read of the guest's two: one full read is left, then the cap
  assert.notEqual((await reader.read('nothere.io', actor)).reason, 'capped')
  assert.equal((await reader.read('another.io', actor)).reason, 'capped')
  const capped = await reader.guess(['acme'], actor, 'acme plan')
  assert.deepEqual(capped, { sites: [], capped: true })
  assert.ok(!w.asked.some(({ url }) => url.includes('acme')), 'nothing fetched past the cap')
})

test('the probe: two names give each name\'s best site first; the address cap counts too; off reads nothing', async () => {
  const w = web({ ...K12_WEB, 'https://acme.com/': { body: '<title>Acme rockets</title>' } })
  const reader = createSiteReader({ fetch: w.fetch, settings: () => ({ perAddressPerDay: 1 }) })
  const out = await reader.guess(['k12', 'acme'], { userId: 'm1', address: '198.51.100.1' }, 'plan k12 and acme')
  // one name was probed (one read), the address had one read a day: the other name is capped
  assert.equal(out.capped, true)
  assert.equal(new Set(out.sites.map((site) => site.host.split('.')[0])).size, 1)
  const both = await createSiteReader({ fetch: w.fetch }).guess(['k12', 'acme'], { userId: 'm2' }, 'plan k12 and acme')
  assert.deepEqual(both.sites.map((site) => site.host), ['k12.com', 'acme.com'])
  const off = web(K12_WEB)
  assert.deepEqual(await createSiteReader({ fetch: off.fetch, settings: () => ({ enabled: false }) }).guess(['k12'], actor), { sites: [], capped: false })
  assert.equal(off.asked.length, 0)
})

test('the counter: a refused address gives the person\'s read back', async () => {
  const counter = memoryCounter()
  assert.equal(counter.take('2026-12-02|person|a', 1), true)
  assert.equal(counter.take('2026-12-02|person|a', 1), false)
  counter.give('2026-12-02|person|a')
  assert.equal(counter.take('2026-12-02|person|a', 1), true)
  const taken = []
  const reader = createSiteReader({ fetch: web(K12_WEB).fetch, settings: () => ({ perAddressPerDay: 0 }), counter: { take: async (key, cap) => { taken.push(key); return !key.includes('|address|') }, give: async (key) => taken.push('give ' + key) } })
  assert.equal((await reader.read('k12.io', actor)).reason, 'capped')
  assert.equal(taken.length, 3)
  assert.match(taken[2], /^give .*\|person\|gus$/)
})

test('an evening, a sale or an opening names people and places, not a site to look up; work and companies still may', () => {
  for (const said of ['BBQ at ours Saturday, 5pm, 18 Birch Lane. Theo + Nina', 'baby shower for Lena, Sunday Feb 8 at 2, Rosewood Hall', 'big sale this weekend at Juniper & Oak, 40% off candles', 'open mic at The Rusty Nail Thursdays 8pm', 'BINGO NIGHT friday 6pm']) assert.equal(occasion(said), true, said)
  for (const said of ['explanation for k12 architecture', 'a launch plan for Stripe, March 3 at 10am', 'a roadmap for Figma by March 3', 'compare Stripe and Adyen by Friday 5pm', 'something for Juniper']) assert.equal(occasion(said), false, said)
  assert.deepEqual([nameCandidates('we open around 6ish'), nameCandidates('something for our fair, Oct 4')], [[], []])
})

test('a technology named as a part of what somebody runs is no company to look up', () => {
  assert.deepEqual(nameCandidates('Map our web shop: app, API, PostgreSQL, a queue and the payment provider'), [])
  assert.deepEqual(nameCandidates('Draw an AWS setup with EC2, RDS, Kafka and OAuth2'), [])
  assert.deepEqual(nameCandidates('Draw our checkout: PostgreSQL, Redis and Stripe'), ['stripe'])
  assert.deepEqual(nameCandidates('explanation for k12 architecture'), ['k12'])
})

test('a city or a country is where something happens, not a site to look up', () => {
  assert.deepEqual(nameCandidates('Make a mind map of our team offsite in Lisbon'), [])
  assert.deepEqual(nameCandidates('Plan a week in Japan with stops at Kyoto and Osaka'), [])
  assert.deepEqual(nameCandidates('Compare Stripe and Adyen for our shop in Berlin'), ['stripe', 'adyen'])
})

test('a person or a company with a place in the name is told as before: the other word is not looked up either', () => {
  for (const words of ['Interview plan for Sydney Miller', 'Onboarding for Austin Parker', 'A farewell card for Florence Baker', 'Plan a visit to Boston Dynamics', 'Notes on Boston Scientific',
    'Read the Washington Post', 'Our trip with Air France', 'Order parts from Phoenix Contact', 'Move to Austin Energy', 'A chart of Texas Instruments', 'Applying to Chicago Booth']) assert.deepEqual(nameCandidates(words), [], words)
})

test('a technology that is a company too is looked up when the words are about the company', () => {
  assert.deepEqual(nameCandidates('Explain how MongoDB makes money'), ['mongodb'])
  assert.deepEqual(nameCandidates('Draw our pricing service with Redis and PostgreSQL'), [])
})
