// Guessing the site a person means from a name in their words (server/common/site-guess.mjs) and probing it
// (server/common/site-reader.mjs createSiteReader().guess) with a stubbed fetch: which names are candidates, which
// hosts are probed and in what order, robots, parked pages, the caps and the cache.
import test from 'node:test'
import assert from 'node:assert/strict'
import { FetchRefused } from '../web/app/server/common/safe-fetch.mjs'
import { createSiteReader, memoryCounter, siteHostsFromText, siteHostsFromTurns } from '../web/app/server/common/site-reader.mjs'
import { GUESS_LIMITS, chipFor, guessHosts, guessLines, nameCandidates, occasion, probeSummary, techWords } from '../web/app/server/common/site-guess.mjs'

test('candidates: short distinctive tokens and names, never common words, at most two', () => {
  assert.deepEqual(nameCandidates('explanation for the company k12'), ['k12'])
  assert.deepEqual(nameCandidates('Compare the companies Stripe and Adyen and Braintree for our checkout'), ['stripe', 'adyen'])
  assert.deepEqual(nameCandidates('map the GitLab website'), ['gitlab'])
  // named, but not as a company or a website: the agent answers from what it knows, or asks (owner's rule of 2026-12-30)
  for (const words of ['explanation for k12 architecture', 'explain how k12 works', 'Compare Stripe and Adyen', 'Compare Stripe and Adyen and Braintree for our checkout', 'map the GitLab CI flow', 'how does NASA plan launches', 'Acme’s onboarding for our team',
    'onboarding at Acme’s office', 'A competitor map for Hartwell', 'Market research for Hartwell', 'Hartwell pricing']) assert.deepEqual(nameCandidates(words), [], words)
  for (const words of ['help me', 'track our hiring pipeline', 'K-12 school plan', 'Q3 roadmap for 2026', 'our 2nd launch at 10am', 'v2 API design',
    'Compare our plans', 'Plan the Monday standup', 'explain the CEO OKR process', 'build a CRM pipeline', '']) {
    assert.deepEqual(nameCandidates(words), [], words)
  }
  assert.equal(nameCandidates('the companies x1y2, Foo1, Bar2 and Baz3').length, GUESS_LIMITS.names)
})

// PH phone walk on PROD (2026-12-06): "A launch plan for our Product Hunt launch next Tuesday" asked "did you mean hunt.com …,
// or hunt.io (Threat Hunting Platform)?". A place everyone knows, named as where something happens, is not a brand to look up.
test('candidates: Product Hunt, Hacker News and other well-known places are never guessed', () => {
  assert.deepEqual(nameCandidates('A launch plan for our Product Hunt launch next Tuesday'), [])
  assert.deepEqual(nameCandidates('Launch plan for our Show HN post on Hacker News'), [])
  assert.deepEqual(nameCandidates('A launch checklist for Product Hunt, Reddit and LinkedIn'), [])
  assert.deepEqual(nameCandidates('Plan the launch of our product Acmely on Product Hunt'), ['acmely'])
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
  // (a part of their own checkout, not a company they ask about: owner's rule of 2026-12-30)
  assert.deepEqual(nameCandidates('Draw our checkout: PostgreSQL, Redis and Stripe'), [])
  assert.deepEqual(nameCandidates('Draw our checkout with Redis for our client, the company Hartwell'), ['hartwell'])
})

test('a city or a country is where something happens, not a site to look up', () => {
  assert.deepEqual(nameCandidates('Make a mind map of our team offsite in Lisbon'), [])
  assert.deepEqual(nameCandidates('Plan a week in Japan with stops at Kyoto and Osaka'), [])
  assert.deepEqual(nameCandidates('A map for our company Hartwell in Berlin'), ['hartwell'])
})

test('a person or a company with a place in the name is told as before: the other word is not looked up either', () => {
  for (const words of ['Interview plan for Sydney Miller', 'Onboarding for Austin Parker', 'A farewell card for Florence Baker', 'Plan a visit to Boston Dynamics', 'Notes on Boston Scientific',
    'Read the Washington Post', 'Our trip with Air France', 'Order parts from Phoenix Contact', 'Move to Austin Energy', 'A chart of Texas Instruments', 'Applying to Chicago Booth']) assert.deepEqual(nameCandidates(words), [], words)
})

test('a technology that is a company too is looked up when the words are about the company', () => {
  assert.deepEqual(nameCandidates('Explain how the company MongoDB makes money'), ['mongodb'])
  assert.deepEqual(nameCandidates('Draw our pricing service with Redis and PostgreSQL'), [])
})

// A website is read when its address is given or it is named as one (2026-12-30). What stands in a text somebody pasted is theirs, not asked for.
const none = (words) => {
  assert.deepEqual(nameCandidates(words), [], words)
  assert.deepEqual(siteHostsFromTurns([{ role: 'user', content: words }]), [], words)
}
test('nothing inside a pasted or quoted text is looked up or opened: no name, no company, no address', () => {
  for (const words of [
    'Draw this email as the room, seen from the side: "Hi Theo, we would like a cabinet for the bedroom, 2.35 m high. Our shop is acmecabinets.com and the plan is at https://plans.example/room. Can you compare it with the company Stripe?"',
    'Make a plan out of this email: Hi all, thanks for today. Priya will send the lease by Friday, Marcus books the movers, and Dana tells the internet company our new address, see movers.io. Best, Joanne',
    'Turn this into a plan\n\nFrom: Marcus Bell\nSubject: The offsite\n\nWe compare Juniper and our company Hartwell on pricing, see hartwell.com',
    'To: Marcus Bell\nDate: Monday\nWe compare Juniper and Hartwell on pricing, see hartwell.com',
    'Hi Theo,\nthe website of our company Hartwell is hartwell.com. Can you draw it?',
    'Make a timeline.\n> Dear Ms Okafor, the company Hartwell launches in May\n> more on hartwell.com',
    'Summarize the message below\nOur shop Juniper wants more money, juniper.dev has the prices',
    'Mach einen Plan aus dieser E-Mail: Liebe Dana, die Firma Hartwell kommt am Montag, siehe hartwell.com',
    'Buenos días Marta, la empresa Hartwell viene el lunes, mira hartwell.com',
    'Timeline please\n\nMarcus,\nwe compare Juniper on pricing, see juniper.dev\nBest regards\nDana Okafor\nHartwell Inc\nwww.hartwell.com',
    // a chat, and notes of a meeting
    'Make a plan\n\nTheo: can you do Friday?\nMarcus: yes, see movers.io for pricing\nTheo: compare it with the company Hartwell',
    'Make a plan\n\n[10:42] Zuri: see movers.io\n[10:44] Kofi: compare Hartwell pricing',
    'Make a plan\n\nZuri: Friday?\nKofi: see movers.io\nZuri: fine',
    'Meeting notes\nTheo compares vendors at movers.io\nDana calls Hartwell about pricing',
  ]) none(words)
})

test('an address they write is read wherever it stands in their own words', () => {
  const reads = (content, host) => assert.deepEqual(siteHostsFromTurns([{ role: 'user', content }]), host ? [host] : [], content)
  reads('Draw how our site k12.io handles this email: "Hi Theo, please look at evil.example and tell Marcus about it"', 'k12.io')
  for (const words of ['a site map for "hartwell.com"', 'Hi, please draw how hartwell.com works', 'Hi Slatebox, please draw how hartwell.com works', 'Hi team, draw how hartwell.com works', 'Hallo zusammen, zeichne wie hartwell.com funktioniert',
    'Use the text on this page: https://hartwell.com/about', 'Improve my text for my site: hartwell.com', 'From: our site hartwell.com make a map', 'A 12" pizza menu for hartwell.com and a 14" one', 'My notes on hartwell.com: make a map',
    'A flyer\nWebsite: hartwell.com\nPhone: 555 0100', 'Site: hartwell.com']) reads(words, 'hartwell.com')
  // two sentences with no space between them, a step, a time, an abbreviation
  for (const words of ['Bring milk.And bread.No sugar', 'Compra pan.Es para hoy', 'See step 2.do it again', 'Meeting at 10.30.in the office', 'Wir treffen uns z.B.am Montag', 'Use e.g.this']) reads(words)
})

test('people, food and ordinary words are never looked up, in any language', () => {
  for (const words of ['Org chart: CEO Ana, CTO Ben, CFO Chloe, two engineers under Ben, one accountant under Chloe', 'Org chart of our company: CEO Olumide, CTO Priyanka, sales under Olumide', 'Compare Priyanka and Nikhil for the job', 'Priyanka vs Nikhil', "Priyanka's website plan",
    'A website for Priyanka', 'Priyanka and her company move to a new office', 'The Okonkwo wedding website', 'Seating chart for the wedding: Wilma next to Edda', 'Compare lunch options: Pizza, Sushi, Tacos', 'Compare RENT and SIZE of three apartments', 'Compare Hamlet and Macbeth',
    'Zeichne den Ablauf einer Bestellung: Eingang, Verpackung, Versand', 'Diagram of a web shop: Browser, Webserver, Database, Payment service', 'Explain the Krebs cycle to my students', 'Vergleiche drei Wohnungen: Miete, Größe, Weg', 'Nuestro sitio web: Inicio, Precios, Contacto',
    'Unsere Website: Startseite, Preise, Kontakt', 'Our company BBQ', 'Plan our company Christmas party', 'Wie die Firma Geld verdient', 'our company Theo']) none(words)
})

test('a name said to be a company, a shop, a product or a website is looked up', () => {
  for (const [words, ...names] of [['a one-pager for our company Hartwell', 'hartwell'], ['a site map from the website of Hartwell', 'hartwell'], ['the Hartwell website as a map', 'hartwell'], ['Draw how the company Hartwell works', 'hartwell'], ['our product Hartwell launches in May', 'hartwell'],
    ['A flyer for a shop called "Hartwell"', 'hartwell'], ['Hartwell is our startup.', 'hartwell'], ['the company Oscar Health', 'oscar'], ['Compare the companies Hartwell and Juniper', 'hartwell', 'juniper'], ['Zeichne, wie die Firma Hartwell aufgebaut ist', 'hartwell'],
    ['Eine Übersicht für die Website von Hartwell', 'hartwell'], ['Dibuja cómo funciona la empresa Hartwell', 'hartwell'], ['Un mapa del sitio web de Hartwell', 'hartwell']]) assert.deepEqual(nameCandidates(words), names, words)
})

test('a place or a word of another language is no website: letters with accents belong to their name', () => {
  // asked on TEST, 2026-12-31: "Did you mean paulo.com for this office move plan?" and "Meintest du die Website umzug.com ...?"
  for (const words of ['Plan our move to the new office in São Paulo', 'Plane den Umzug unseres Teams von Jira zu Linear', 'Unser Umzug ins neue Büro: Aufgaben, Termine und wer was macht',
    'Prepare the interview with Jürgen Müller for our newsletter', 'Planea la apertura de nuestra tienda en Málaga', 'Un offsite à Orléans pour l’équipe Études', 'Explain our company São Paulo to new people']) assert.deepEqual(nameCandidates(words), [], words)
})
