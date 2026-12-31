// What a search engine is told by each page of the app (search indexing 2026-12-21): one title, one description and one
// canonical address for each page it may list, and noindex for anything private, unlisted or unfinished. The page callback
// of server/startup.js itself is run here (its own source, with the collections and Meteor stood in), so a tag that is
// written but never sent fails, and the header comes from the same rules noindex-meteor.js applies.
// Run: node --test scripts/public-page-heads.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import * as heads from '../web/app/server/seo/page-heads.mjs'
import * as crawl from '../web/app/server/seo/library-crawl.mjs'
import { READER_FIELDS, contentForReader } from '../web/app/server/library/content-for-reader.mjs'
import * as meta from '../web/app/server/library/item-meta.mjs'
import * as shell from '../web/app/server/first-load/new-shell.mjs'
import * as canvasShell from '../web/app/server/first-load/canvas-shell.mjs'
import * as courseShell from '../web/app/server/first-load/course-shell.mjs'
import * as courses from '../web/app/imports/api/common/learn/public-catalog.mjs'
import * as catalogCopy from '../web/app/imports/ui/components/learn/catalog/catalogCopy.mjs'
import * as share from '../web/app/server/common/share-image.mjs'
import { presentationMeta } from '../web/app/server/common/presentationMeta.mjs'
import * as sharedPicture from '../web/app/server/common/shared-picture.mjs'
import { fetcherOf } from '../web/app/server/library/demand.mjs'
import { createCourseShellReader } from '../web/app/server/first-load/course-shell-read.mjs'
import { pageRobots } from '../web/app/server/seo/noindex-routes.mjs'
import { withoutTrailingSlashes } from '../web/app/imports/api/common/trailing-slashes.mjs'
import { clippedText } from '../web/app/imports/api/common/library-model.mjs'
import { APP_DESCRIPTION, APP_TITLE, leaveServerHead, leaveServerTitle } from '../web/app/imports/api/client/page-drawn.mjs'
import { LIBRARY_DOC_TITLE, itemDocTitle } from '../web/app/imports/ui/components/library/gallery/galleryCopy.mjs'
import { moreLikeThis, moreQueryFor, offersMore } from '../web/app/imports/ui/components/library/nextSteps.mjs'

const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const APP = 'https://app.example'
const SITE = 'https://slatebox.com'
const DAY = new Date('2026-12-20T10:00:00.000Z')

// ---- the world: library items, slates and decks in every state ------------------------------------------------------

const item = (fields) => ({ status: 'published', origin: 'user', authorName: 'Ada', publishedVersion: 1, publishedAt: DAY, updatedAt: DAY, summary: `About ${fields.slug}.`, category: 'plan', ...fields, _id: fields.slug, title: fields.title || `Title ${fields.slug}` })
const ITEMS = [
  item({ slug: 'hiring-plan', kind: 'component', origin: 'builtin' }),
  item({ slug: 'budget', kind: 'component', origin: 'builtin' }),
  item({ slug: 'triage', kind: 'component', origin: 'builtin', category: 'decide' }),
  item({ slug: 'my-slate', kind: 'slate' }),
  item({ slug: 'my-deck', kind: 'presentation', listing: { visibility: 'public', catalog: 'listed', indexable: true } }),
  item({ slug: 'how-mcp-works', kind: 'slate', format: 'infographic', origin: 'builtin' }),
  item({ slug: 'incident-response', kind: 'course', origin: 'builtin', course: { visibility: 'public', indexable: true } }),
  // never listed
  item({ slug: 'draft-item', kind: 'slate', status: 'draft' }),
  item({ slug: 'taken-down', kind: 'slate', status: 'unpublished' }),
  item({ slug: 'new-deck', kind: 'presentation', listing: { visibility: 'public', catalog: 'listed', indexable: false } }),
  item({ slug: 'unlisted-deck', kind: 'presentation', listing: { visibility: 'unlisted', catalog: 'listed', indexable: true } }),
  item({ slug: 'link-only-deck', kind: 'presentation', listing: { visibility: 'public', catalog: 'link_only', indexable: true } }),
  item({ slug: 'in-review-deck', kind: 'presentation', listing: { visibility: 'public', catalog: 'in_review', indexable: true } }),
  item({ slug: 'recipe-x', kind: 'recipe', origin: 'builtin' }),
  item({ slug: 'some-mcp', kind: 'integration' }),
  item({ slug: 'unlisted-course', kind: 'course', course: { visibility: 'unlisted', indexable: true } }),
  item({ slug: 'waiting-course', kind: 'course', course: { visibility: 'public', indexable: false } }),
  item({ slug: 'reported-course', kind: 'course', origin: 'builtin', course: { visibility: 'public', indexable: true, reports: { open: 1 } } }),
  item({ slug: 'hidden-course', kind: 'course', origin: 'builtin', course: { visibility: 'public', indexable: true, reports: { open: 3, hiddenAt: DAY } } }),
]
const LISTED = ['hiring-plan', 'budget', 'triage', 'my-slate', 'my-deck', 'how-mcp-works', 'incident-response']
const HELD = ITEMS.map((row) => row.slug).filter((slug) => !LISTED.includes(slug))
const SITE_SLUGS = new Set(['hiring-plan', 'how-mcp-works'])

const slate = (shareId, options) => ({ _id: shareId, shareId, userId: 'u1', options: { id: shareId, name: `Name ${shareId}`, ...options } })
const deck = (fields = {}) => ({ isPublished: true, isPublic: true, name: 'Q3 results', description: 'How the quarter went.', author: 'Ada', updated: DAY, speakerNotes: 'the private aside', viewpoints: [{ headline: 'Where we started' }, { headline: 'What changed' }], ...fields })
const SLATES = {
  pub: { slate: slate('pub', { isPublic: true, description: 'A map of our services.' }), deck: deck() },
  pubLinkDeck: { slate: slate('pubLinkDeck', { isPublic: true }), deck: deck({ isPublic: false }) },
  pubNoDeck: { slate: slate('pubNoDeck', { isPublic: true }), deck: null },
  unnamed: { slate: slate('unnamed', { isPublic: true, name: 'Untitled slate' }), deck: null },
  unlisted: { slate: slate('unlisted', { isUnlisted: true, name: 'Secret unlisted' }), deck: deck({ name: 'Secret unlisted deck' }) },
  both: { slate: slate('both', { isPublic: true, isUnlisted: true, name: 'Secret both' }), deck: deck({ name: 'Secret both deck' }) },
  private: { slate: slate('private', { isPrivate: true, name: 'Secret private' }), deck: deck({ name: 'Secret private deck' }) },
  publicPrivate: { slate: slate('publicPrivate', { isPublic: true, isPrivate: true, name: 'Secret publicPrivate' }), deck: deck({ name: 'Secret publicPrivate deck' }) },
  // Living architecture, on private slates: the recipe opens both to the link, and one owner let search engines list it
  archListed: { slate: slate('archListed', { isPrivate: true, name: 'Our cloud' }), deck: null, arch: { name: 'Our cloud', repo: 'a/b', indexable: true } },
  archLink: { slate: slate('archLink', { isPrivate: true, name: 'Link cloud' }), deck: null, arch: { name: 'Link cloud', repo: 'a/b', indexable: false } },
  bare: { slate: slate('bare', { name: 'Secret bare' }), deck: deck({ name: 'Secret bare deck' }) },
}

const matches = (row, query) => Object.entries(query).every(([key, want]) => {
  const got = key.split('.').reduce((at, part) => at?.[part], row)
  return want && typeof want === 'object' && '$ne' in want ? got !== want.$ne : got === want
})
const collection = (rows) => ({ findOneAsync: async (query) => rows.find((row) => matches(row, query)) || null, findOne: async (query) => rows.find((row) => matches(row, query)) || null })

// server/startup.js's page callback: its own source, every name it reads from the real modules or a stand-in.
const startup = read('server/startup.js')
const between = (from, to) => { const a = startup.indexOf(from); assert.ok(a >= 0, from); return startup.slice(a, startup.indexOf(to, a)) }
const callback = between('onPageLoad(async (sink) => {', '\n})\n').replace('onPageLoad(', '(') + '\n})'
const originsSource = between('const pageOrigins = () => ({', '\n})\n').replace('const pageOrigins = ', '') + '\n})'

function world({ selfHost = false, broken = false } = {}) {
  const settings = { public: { baseUrl: APP, ...(selfHost && { env: 'selfhost' }) } }
  const entries = crawl.crawlEntries(ITEMS, { appOrigin: APP, siteOrigin: selfHost ? null : SITE, siteSlugs: SITE_SLUGS })
  const titles = new Map()
  const leads = new Map()
  const real = { ...catalogCopy, ...courses, ...canvasShell, ...courseShell, ...shell, ...share, ...crawl, ...meta, ...heads, presentationMeta, withoutTrailingSlashes }
  const down = async () => { throw new Error('db down') }
  const scope = {
    ...real,
    Meteor: { settings, absoluteUrl: () => APP + '/' },
    console: { error() {}, warn() {}, log() {} },
    // a shared slate's check step goes through the check copy first (startup.js); here the slate as it is
    checkCopies: { start: async (slate) => slate },
    // its picture is made anew where an old one shows a quiz (common/picture-look.mjs); here the one it has
    // (a note with somebody's own photo is asked for past the names below; none of these slates has one)
    ...sharedPicture, fetcherOf, pictureLook: async (slate) => ({ url: share.slateShareImage(slate, null), soon: false }),
    COURSES_DOC_TITLE: catalogCopy.DOC_TITLE,
    READER_FIELDS, contentForReader,
    LibraryItems: broken ? { findOneAsync: down } : collection(ITEMS), LibraryVersions: collection([]), Slates: { ...collection(Object.values(SLATES).map((row) => row.slate)), rawCollection: () => collection([]) },
    pageTitles: titles, pageLeads: leads,
    leadBody: (sink, html) => leads.set(sink.request, html),
    appendDefaults() {},
    presentHead: async () => null, // none of these addresses is a shared link's player
    libraryCrawlEntries: async () => entries, libraryItemOutline: async () => null,
    libraryItemPhrases: async (row) => (row.kind === 'component' ? [{ text: 'Lock Senior eng', words: 'Lock a signed offer' }] : []),
    libraryRelated: async (row) => crawl.relatedEntries(row, entries),
    siteGallery: { slugs: async () => SITE_SLUGS },
    libraryInfographicsHere: () => true, libraryRecipes: () => 0, quickFirst: () => false, publicSources: () => [],
    publicCatalog: { page: async () => null },
    signInWays: async () => ({}), signInHead: () => '', authShellPage: () => null, ssoOnly: () => false, waysToSignIn: {},
    deckSlateFields: {}, publishedDeckOf: async (row) => SLATES[row.shareId]?.deck || null, deckGivenOut: async (deck) => deck,
    // a deck's author as the page may name them (common/outside-names-meteor.js): asked with the slate, never with a reader
    withShownAuthor: async (row, slate, ...reader) => { assert.ok(slate?.shareId && !reader.length); return row },
    storedFileBase: () => null, oembed: { discoveryHead: async () => '' }, architectureViewOf: async (id) => SLATES[id]?.arch || null,
    linkOnlyShellSlate: async (id) => (SLATES[id]?.slate.options.isUnlisted ? SLATES[id].slate : null),
    shellBoardOf: async () => null, ownNameHtml: () => '<!-- own name -->', archBarShellHtml: () => '',
    servesDrawShell: () => false, marketingCanonicalHead: () => '', requestSearch: () => '', setupAppliesHere: false, signupMode: () => 'open',
  }
  const reader = createCourseShellReader({
    findItem: async (slug) => ITEMS.find((row) => row.slug === slug && row.status === 'published' && row.kind === 'course') || null,
    findVersion: async () => null, findDeck: async () => null, findSlate: async () => null,
    canonicalOf: (row) => (courses.isIndexable(row) ? courses.courseCanonical(row.slug, { appOrigin: APP, siteOrigin: selfHost ? null : SITE }) : null),
  })
  scope.courseShells = reader
  const missing = new Set()
  const proxy = new Proxy(scope, { has: (target, key) => typeof key === 'string' && !(key in globalThis && !(key in target)), get: (target, key) => { if (key === Symbol.unscopables) return undefined; if (!(key in target)) missing.add(key); return target[key] } })
  scope.pageOrigins = new Function('scope', `with (scope) { return ${originsSource} }`)(proxy)
  const onPage = new Function('scope', `with (scope) { return ${callback} }`)(proxy)

  return async function page(address) {
    const [path, query = ''] = address.split('?')
    const request = { path, url: { query: Object.fromEntries(new URLSearchParams(query)) } }
    let head = ''
    let body = ''
    await onPage({ request, appendToHead: (html) => { head += '\n' + html }, appendToBody: (html) => { body += html } })
    assert.deepEqual([...missing], [], `names startup.js reads that this test does not stand in: ${address}`)
    const robots = await pageRobots(path, {
      indexableSlate: async (id) => heads.listedSlate(SLATES[id]?.slate) || Boolean(SLATES[id]?.arch?.indexable),
      indexableDeck: async (id) => (share.publicSlate(SLATES[id]?.slate) ? heads.listedDeck(SLATES[id].slate, SLATES[id].deck) : false),
    })
    // as the boilerplate puts it together: the static head (its title and description settled), then what was added
    const staticHead = heads.withOneDescription(meta.withPageTitle(read('client/main.html').match(/<head>([\s\S]*?)<\/head>/)[1], titles.get(request)), head)
    const html = `<head>${staticHead}${head}</head><body>${leads.get(request) || ''}${body}</body>`
    const all = (re) => [...html.matchAll(re)].map((m) => m[1])
    return {
      html, added: head + body + (leads.get(request) || ''),
      title: all(/<title>([^<]*)<\/title>/g), description: all(/<meta\s+name="description"\s+content="([^"]*)"/g),
      canonical: all(/<link rel="canonical" href="([^"]*)">/g), noindex: robots.header === 'noindex' || /<meta name="robots" content="noindex/.test(html),
      ld: all(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g).map((text) => JSON.parse(text)),
    }
  }
}

// ---- the pages a search engine may list ------------------------------------------------------------------------------

const only = (found, what) => { assert.equal(found.length, 1, `${what}: one, got ${JSON.stringify(found)}`); return found[0] }

test('each listed page has one title, one description and one canonical address, whatever the query', async () => {
  const page = world()
  const expected = {
    '/': `${APP}/new`, '/new': `${APP}/new`, '/start': `${APP}/new`, '/new?job=retro&ref=x': `${APP}/new`,
    '/library': `${APP}/library`, '/library?kind=course&q=okr': `${APP}/library`, '/infographics': `${APP}/library`, '/learn': `${APP}/library`,
    '/schools': `${APP}/schools`, '/schools?problem=google': `${APP}/schools`,
    '/library/hiring-plan': `${SITE}/gallery/hiring-plan/`, '/library/hiring-plan?copy=1': `${SITE}/gallery/hiring-plan/`, '/library/hiring-plan/': `${SITE}/gallery/hiring-plan/`,
    '/library/hiring-plan/play': `${SITE}/gallery/hiring-plan/`, '/library/hiring-plan/slate': `${SITE}/gallery/hiring-plan/`,
    '/library/budget': `${APP}/library/budget`, '/library/budget/play': `${APP}/library/budget`,
    '/library/my-slate': `${APP}/library/my-slate`, '/library/my-slate/slate': `${APP}/library/my-slate`,
    '/library/my-deck': `${APP}/library/my-deck`, '/library/my-deck/play': `${APP}/library/my-deck`, '/library/my-deck/play?step=2': `${APP}/library/my-deck`,
    '/library/how-mcp-works': `${SITE}/gallery/how-mcp-works/`,
    '/library/incident-response': `${SITE}/courses/incident-response/`, '/library/incident-response/play': `${SITE}/courses/incident-response/`, '/library/incident-response/play?run=quick': `${SITE}/courses/incident-response/`,
    '/canvas/pub': `${APP}/canvas/pub`, '/canvas/pub?x=1': `${APP}/canvas/pub`, '/canvas/pub/n1': `${APP}/canvas/pub`, '/canvas/pub/-/embed': `${APP}/canvas/pub`,
    '/canvas/archListed': `${APP}/canvas/archListed`,
    '/present/pub': `${APP}/present/pub`, '/present/pub?step=2': `${APP}/present/pub`,
  }
  for (const [address, canonical] of Object.entries(expected)) {
    const got = await page(address)
    assert.equal(got.noindex, false, `${address} is listed`)
    assert.equal(only(got.canonical, `${address} canonical`), canonical, address)
    only(got.title, `${address} title`)
    assert.ok(only(got.description, `${address} description`).length > 10, address)
  }
})

test('a page of its own has a title of its own; My slates and the views keep the app\'s', async () => {
  const page = world()
  const title = async (address) => (await page(address)).title[0]
  const own = ['/new', '/library', '/schools', '/library/hiring-plan', '/library/my-deck', '/library/incident-response', '/canvas/pub', '/present/pub']
  const titles = await Promise.all(own.map(title))
  assert.equal(new Set(titles).size, own.length, titles.join(' / '))
  for (const text of titles) assert.ok(text !== APP_TITLE && text.length <= 70, text)
  assert.equal(await title('/'), APP_TITLE, 'the tab over My slates never says New slate')
  assert.equal(await title('/canvas/pub'), 'Name pub | Slatebox')
})

test('the words are in the HTML: an item\'s phrases and related items, a deck\'s steps, a school\'s sites; never speaker notes', async () => {
  const page = world()
  const hiring = (await page('/library/hiring-plan')).html
  assert.match(hiring, /Say it like this[\s\S]*“Lock Senior eng” Lock a signed offer/)
  assert.match(hiring, new RegExp(`Keep going[\\s\\S]*<a href="${APP}/library/budget">Title budget</a>`))
  assert.doesNotMatch(hiring, /library\/triage"/, 'another category is not a related item')
  const present = await page('/present/pub')
  assert.match(present.html, /<h1>Q3 results<\/h1>[\s\S]*<li>Where we started<\/li><li>What changed<\/li>/)
  assert.doesNotMatch(present.html, /private aside/)
  assert.match((await page('/schools')).html, /app\.example: Slatebox itself/)
})

test('structured data names the canonical address and only what the page is', async () => {
  const page = world()
  const types = { '/library': 'CollectionPage', '/library/hiring-plan': 'CreativeWork', '/library/my-deck': 'PresentationDigitalDocument', '/library/how-mcp-works': 'CreativeWork', '/canvas/pub': 'CreativeWork', '/present/pub': 'PresentationDigitalDocument' }
  for (const [address, type] of Object.entries(types)) {
    const got = await page(address)
    const [ld] = got.ld
    assert.equal(got.ld.length, 1, address)
    assert.equal(ld['@type'], type, address)
    assert.equal(ld.url, got.canonical[0], address)
    assert.doesNotMatch(JSON.stringify(ld), /aggregateRating|review"/i, address)
  }
  assert.equal((await page('/library')).ld[0].mainEntity.numberOfItems, LISTED.length)
})

// ---- what must stay out ----------------------------------------------------------------------------------------------

test('private and unlisted slates, their decks and their embeds are noindex and carry no canonical, structured data or name', async () => {
  const page = world()
  for (const id of ['unlisted', 'both', 'private', 'publicPrivate', 'bare', 'nobody-has-this']) {
    for (const address of [`/canvas/${id}`, `/canvas/${id}/n1`, `/canvas/${id}/-/embed`, `/canvas/${id}?x=1`, `/present/${id}`, `/present/${id}?x=1`, `/present/${id}/`]) {
      const got = await page(address)
      assert.equal(got.noindex, true, address)
      assert.deepEqual(got.canonical, [], address)
      assert.deepEqual(got.ld, [], address)
      assert.deepEqual(got.title, [APP_TITLE], address)
      assert.doesNotMatch(got.description.join(), /Secret/, address)
    }
  }
  for (const id of ['private', 'publicPrivate', 'bare']) assert.doesNotMatch((await page(`/canvas/${id}`)).html, /Secret/, id)
  // public, but its deck was published to its link only, or it has none, or nobody named the slate
  for (const address of ['/canvas/archLink', '/present/archListed', '/present/archLink', '/present/pubLinkDeck', '/present/pubNoDeck', '/canvas/unnamed', '/present/unnamed']) {
    const got = await page(address)
    assert.equal(got.noindex, true, address)
    assert.deepEqual([got.canonical, got.ld], [[], []], address)
  }
})

test('a library item that is not listed is noindex at every one of its addresses, and named nowhere', async () => {
  for (const selfHost of [false, true]) {
    const page = world({ selfHost })
    for (const slug of [...HELD, 'no-such-item']) {
      for (const address of [`/library/${slug}`, `/library/${slug}/play`, `/library/${slug}/slate`, `/library/${slug}?copy=1`]) {
        const got = await page(address)
        assert.equal(got.noindex, true, address)
        assert.deepEqual(got.ld, [], address)
      }
    }
    for (const address of ['/library', '/courses', ...LISTED.map((slug) => `/library/${slug}`)]) {
      const { html } = await page(address)
      for (const slug of HELD) assert.ok(!html.includes(`/library/${slug}"`), `${address} links to ${slug}`)
    }
  }
})

test('a failed read keeps an item\'s pages out of search, never lists them bare', async () => {
  const page = world({ broken: true })
  for (const address of ['/library/hiring-plan', '/library/hiring-plan/slate', '/library/hiring-plan/play']) assert.equal((await page(address)).noindex, true, address)
  const down = { indexableSlate: async () => { throw new Error('down') }, indexableDeck: () => { throw new Error('down') } }
  for (const path of ['/canvas/pub', '/present/pub']) assert.equal((await pageRobots(path, down)).header, 'noindex', path)
  // nobody says: out
  for (const path of ['/canvas/pub', '/present/pub']) assert.equal((await pageRobots(path)).header, 'noindex', path)
  // only a plain yes lists a deck
  for (const answer of [undefined, null, 1, 'yes', {}]) assert.equal((await pageRobots('/present/pub', { indexableDeck: async () => answer })).header, 'noindex')
})

test('the sitemap holds listed pages whose address is here, and the pages it names are the ones their own heads name', async () => {
  for (const selfHost of [false, true]) {
    const page = world({ selfHost })
    const entries = crawl.crawlEntries(ITEMS, { appOrigin: APP, siteOrigin: selfHost ? null : SITE, siteSlugs: SITE_SLUGS })
    const xml = crawl.sitemapXml(entries, { appOrigin: APP, pages: selfHost ? [] : ['/new', '/schools'] })
    const urls = [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1])
    assert.equal(new Set(urls).size, urls.length)
    assert.equal(urls.includes(`${APP}/new`), !selfHost)
    for (const url of urls) {
      const got = await page(url.slice(APP.length))
      assert.equal(got.noindex, false, url)
      assert.deepEqual(got.canonical, [url], url)
    }
    for (const slug of HELD) assert.ok(!xml.includes(slug), slug)
    for (const url of urls) assert.doesNotMatch(url, /\/canvas\/|\/present\/|\/play|\?/, 'people\'s slates, players and queries are never in it')
  }
  assert.match(read('server/seo/meteor.js'), /pages: siteOrigin\(\) \? \['\/new', '\/schools'\] : \[\]/)
})

test('a private slate never reaches the sitemap, the library\'s index, llms.txt or any structured data, even as a row handed to them', async () => {
  const strays = Object.values(SLATES).map((row) => ({ ...row.slate, slug: row.slate.shareId, title: row.slate.options.name, name: row.slate.options.name }))
  const entries = crawl.crawlEntries([...ITEMS, ...strays], { appOrigin: APP, siteOrigin: SITE, siteSlugs: SITE_SLUGS })
  const handlers = new Map()
  crawl.mountLibraryCrawl({ get: (path, handler) => handlers.set(path, handler) }, { origin: () => APP, entries: async () => entries, pages: ['/new', '/schools'] })
  const sent = []
  for (const path of ['/sitemap.xml', '/library/index.json', '/robots.txt']) {
    const res = { setHeader() {}, status() { return this }, type() { return this }, send(body) { sent.push(String(body)) }, json(body) { sent.push(JSON.stringify(body)) } }
    await handlers.get(path)({ query: {} }, res)
  }
  assert.equal(sent.length, 3)
  const page = world()
  for (const text of [...sent, crawl.llmsLibrarySection(entries, { appOrigin: APP }), (await page('/library')).html]) {
    assert.doesNotMatch(text, /Secret|Our cloud|Link cloud|Name pub/)
    for (const id of Object.keys(SLATES)) assert.ok(!text.includes(`/canvas/${id}`) && !text.includes(`/present/${id}`), id)
  }
})

test('a slate made private or unlisted after it was listed is out at once: no canonical, name, words or structured data', async () => {
  const kept = SLATES.pub
  try {
    for (const options of [{ isPrivate: true, isPublic: false }, { isUnlisted: true, isPublic: false }, { isPrivate: true, isPublic: true }]) {
      SLATES.pub = { ...kept, slate: { ...kept.slate, options: { ...kept.slate.options, ...options } } }
      for (const address of ['/canvas/pub', '/canvas/pub/-/embed', '/present/pub']) {
        const got = await world()(address)
        assert.equal(got.noindex, true, address)
        assert.deepEqual([got.canonical, got.ld, got.title], [[], [], [APP_TITLE]], address)
        assert.doesNotMatch(got.description.join(), /A map of our services|How the quarter went/, address)
        assert.doesNotMatch(got.html, /Where we started/, address)
      }
    }
  } finally { SLATES.pub = kept }
})

test('a name is only ever text: markup, quotes and $ patterns stay inside the title, the tags and the JSON', async () => {
  const kept = SLATES.pub
  const name = '</title></script><script>x()</script> "q" $& $`'
  try {
    SLATES.pub = { slate: { ...kept.slate, options: { ...kept.slate.options, name, description: name } }, deck: { ...kept.deck, name, description: name, viewpoints: [{ headline: name }] } }
    for (const address of ['/canvas/pub', '/present/pub']) {
      const got = await world()(address)
      assert.doesNotMatch(got.html, /<script>x\(\)/, address)
      assert.deepEqual([got.title.length, got.description.length, got.canonical, got.ld.length], [1, 1, [`${APP}${address}`], 1], address)
      assert.ok(got.ld[0].name.includes('$&'), address)
      assert.ok(got.title[0].includes('$&amp; $`') && !got.title[0].includes(APP_TITLE), got.title[0])
    }
  } finally { SLATES.pub = kept }
})

test('a deck\'s step with no words for the audience gives none: never its speaker notes', () => {
  const steps = crawl.deckStepTitles({ speakerNotes: [{ text: 'private aside' }], viewpoints: [{ speakerNotes: 'private aside', notes: 'private aside', nodeIds: ['n1'] }, { narrative: 'Shown. More.' }] })
  assert.deepEqual(steps, ['', 'Shown.'])
  assert.doesNotMatch(heads.deckWordsHtml(SLATES.pub.slate, deck(), steps), /<li><\/li>|private aside/)
})

test('a deck\'s words: a step that cannot be read gives none, captions kept off the screen stay off, and long words are cut whole', () => {
  assert.deepEqual(crawl.deckStepTitles({ viewpoints: [{ nodeIds: 3 }, null, { headline: { a: 1 } }] }), ['', '', ''])
  assert.deepEqual(crawl.deckStepTitles({ viewpoints: [{ narrative: 'Only spoken. More.' }] }, [], { narrative: false }), [''])
  assert.match(startup, /deckStepTitles\(presentation, \[\], \{ narrative: presentation\.showNarrative === true \}\)/)
  assert.equal(crawl.deckStepTitles({ viewpoints: Array.from({ length: 500 }, () => ({ headline: 'Step' })) }).length, crawl.OUTLINE_LIMITS.entries)
  const title = heads.deckPageTitle(SLATES.pub.slate, { ...deck(), name: `${'a'.repeat(118)}\u{1F680}\u{1F680}` })
  assert.ok(title.isWellFormed(), title)
  assert.equal(clippedText('a < b and <b>bold</b> words', 80), 'a b and bold words')
  assert.equal(clippedText('<'.repeat(100000), 80), '')
  assert.equal(clippedText(`Our logo <img src="data:${'a'.repeat(12000)}"> and team`, 200), 'Our logo')
  const long = `${'a'.repeat(119)}\u{1F680}`
  assert.ok(canvasShell.plainShellTitle(long).isWellFormed() && share.slateShareText({ options: { ...SLATES.pub.slate.options, name: long } }).title.isWellFormed())
})

// ---- the wiring and the app's side -----------------------------------------------------------------------------------

test('the server applies the same rules: noindex-meteor reads the deck its link plays, and one description is sent', () => {
  const meteor = read('server/seo/noindex-meteor.js')
  assert.match(meteor, /if \(listedSlate\(slate\)\) return true/)
  assert.match(meteor, /return publicSlate\(slate\) \? listedDeck\(slate, await publishedDeckOf\(slate\)\) : false/)
  assert.match(meteor, /'options\.name': 1, 'options\.isPublic': 1, 'options\.isPrivate': 1, 'options\.isUnlisted': 1/, 'every field the rule reads')
  assert.match(meteor, /robotsOnPageLoad\(\{ indexableSlate, indexableDeck \}\)/)
  assert.match(startup, /registerBoilerplateDataCallback\('slatebox\/page-description', \(_request, data\) => \{\n {2}const head = withOneDescription\(data\.head, data\.dynamicHead\)/)
  assert.match(startup, /canonicalOf: \(item\) => \(isIndexable\(item\) \? courseCanonical/)
  const main = read('client/main.html')
  assert.equal(heads.withOneDescription(main, '<title>x</title>'), main, 'no words of its own: the app\'s stay')
  assert.equal(heads.withOneDescription(main, '<meta name="description" content="">'), main, 'empty words do not replace them')
  assert.equal(heads.withOneDescription(undefined, '<meta name="description" content="x">'), undefined)
})

test('the tab: the app keeps the server\'s title on an item, and gives it back when the person leaves', () => {
  assert.equal(read('client/main.html').match(/<title>([^<]*)<\/title>/)[1], APP_TITLE)
  for (const row of ITEMS.filter((entry) => LISTED.includes(entry.slug))) assert.equal(itemDocTitle(row), meta.libraryItemTitle(row), row.slug)
  assert.match(read('imports/ui/pages/LibraryItem.jsx'), /document\.title = itemDocTitle\(body\.item\)/)
  assert.match(read('imports/ui/pages/Library.jsx'), /document\.title = LIBRARY_DOC_TITLE \}, \[\]\)/)
  // the next page's own title takes its place, on every page (components/PageTitle.jsx; page-titles.test.mjs)
  assert.match(read('client/main.jsx'), /<Suspense fallback=\{null\}><PageTitle \/>/)
  assert.equal(heads.publicPageTitle('/library'), LIBRARY_DOC_TITLE)
  const doc = { title: 'New slate, no account needed | Slatebox' }
  leaveServerTitle('New slate, no account needed | Slatebox', doc)
  assert.equal(doc.title, APP_TITLE)
  doc.title = 'Courses · Slatebox'
  leaveServerTitle('New slate, no account needed | Slatebox', doc)
  assert.equal(doc.title, 'Courses · Slatebox', 'a page that named itself keeps its name')
  assert.match(read('client/main.jsx'), /if \(pathname !== first\.current\) leaveServerTitle\(title\.current\)/)
  // and its canonical address and description, so a phone shares the page that is open
  assert.ok(read('client/main.html').includes(`content="${APP_DESCRIPTION}"`))
  const links = [{ remove() { this.gone = true } }]
  const meta2 = { setAttribute(name, value) { this[name] = value } }
  leaveServerHead({ querySelectorAll: (q) => (q === 'link[rel="canonical"]' ? links : []), querySelector: (q) => (q === 'meta[name="description"]' ? meta2 : null) })
  assert.equal(links[0].gone, true)
  assert.equal(meta2.content, APP_DESCRIPTION)
  assert.doesNotThrow(() => leaveServerHead(undefined))
  assert.match(read('client/main.jsx'), /if \(pathname !== first\.current\) leaveServerHead\(\)/)
})

test('a component or a slate offers others of its kind and category; an infographic, a deck and a course have their own', () => {
  const by = Object.fromEntries(ITEMS.map((row) => [row.slug, row]))
  assert.deepEqual(moreLikeThis(by['hiring-plan'], ITEMS).map((row) => row.slug), ['budget'])
  assert.deepEqual(moreQueryFor(by['hiring-plan']), { kind: 'component', category: 'plan', origin: 'builtin', limit: 4 })
  for (const slug of ['how-mcp-works', 'my-deck', 'incident-response']) assert.equal(offersMore(by[slug]), false, slug)
  const steps = read('imports/ui/components/library/LibraryNextSteps.jsx')
  assert.match(steps, /\{reading && Array\.from\(\{ length: NEXT_COUNT \}/, 'the cards\' room is kept while they are read')
})
