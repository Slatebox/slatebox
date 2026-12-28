// The crawlable library (server/seo/library-crawl.mjs, server/seo/indexnow.mjs; crawlable library 2026-12-11): every
// public library page readable without JavaScript (its <main>: title, description, outline, author, kind, updated date,
// Open a copy; its JSON-LD and canonical), /sitemap.xml, /robots.txt, /library/index.json, /llms.txt's Library section,
// and IndexNow told when a page is published or taken down, never about a private item. Before this, a crawler or an
// agent that read /library/<slug> without running the app found an empty <div id="react-target"> and nothing else.
// Run: node --test scripts/crawlable-library.test.mjs
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import express from 'express'
import { libraryCollection } from './library-test-stores.mjs'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { seedCoursePack } from '../web/app/server/learn/course-pack.mjs'
import { createPublicCatalog } from '../web/app/server/learn/public-catalog.mjs'
import { SCENES } from '../web/app/imports/api/common/infographics/kit/index.mjs'
import { seedShowcase } from '../web/app/server/library/showcase.mjs'
import { libraryItemHead } from '../web/app/server/library/item-meta.mjs'
import { llmsText, mountAgentDiscovery } from '../web/app/server/mcp/agent-discovery.mjs'
import {
  CRAWL_PATHS, OUTLINE_FIELDS, SSR_SCRIPT, canonicalUrl, coursesMainHtml, crawlCandidates, crawlEntries, isCrawlable, itemActions, itemMainHtml, itemOutline,
  libraryIndexJson, libraryIndexMainHtml, llmsLibrarySection, mountLibraryCrawl, robotsText, sitemapXml,
} from '../web/app/server/seo/library-crawl.mjs'
import { SITE_GALLERY_LIMITS, SITE_MANIFEST_PATH, createSiteGallery, gallerySlugs } from '../web/app/server/seo/site-gallery.mjs'
import { PAGE_LINE as COURSES_LINE, PAGE_TITLE as COURSES_TITLE } from '../web/app/imports/ui/components/learn/catalog/catalogCopy.mjs'
import {
  INDEXNOW_ENDPOINT, INDEXNOW_ROW, configuredKey, createIndexNow, ensureIndexNowKey, indexNowOn, keyFilePath, mountIndexNowKey,
} from '../web/app/server/seo/indexnow.mjs'

const APP = 'https://app.example'
const SITE = 'https://slatebox.com'
const DAY = 86_400_000
const NOW = Date.parse('2026-12-11T12:00:00.000Z')
const AI = LIBRARY_COURSES.find((entry) => entry.slug === 'ai-2010-2026')
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const jsonLdOf = (html) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]))

// A world: Slatebox's AI course, the six-plus showcase decks, and a person's items in every state that must stay out.
async function makeWorld() {
  const items = libraryCollection(); const versions = libraryCollection(); const events = libraryCollection(); const secrets = libraryCollection()
  let n = 0
  const newId = () => 'e' + (n += 1)
  await seedCoursePack({ items, versions, events, secrets, newId, now: () => NOW - 30 * DAY, courses: [AI] })
  await seedShowcase({ items, versions, events, newId })
  const userItem = async (fields, content = null) => {
    await items.insertOne({ kind: 'slate', origin: 'user', authorId: 'ada', authorName: 'Ada Lovelace', publishedVersion: 1, publishedAt: new Date(NOW - DAY), updatedAt: new Date(NOW - DAY), ...fields })
    if (content) await versions.insertOne({ _id: `${fields._id}:1`, itemId: fields._id, n: 1, content })
  }
  const notes = (...texts) => ({ kind: 'slate', slate: { nodes: texts.map((text, i) => ({ options: { id: `n${i}`, text } })) } })
  // approved and published: crawlable
  await userItem({ _id: 'u-open', slug: 'sprint-retro', title: 'Sprint retro', summary: 'What went well, what did not.', status: 'published' }, notes('Went well', 'Did not go well', 'Went well', '<b>Try next</b>'))
  // a draft, a team item, a rejected and an unpublished one: never
  await userItem({ _id: 'u-draft', slug: 'secret-draft', title: 'Secret draft', status: 'draft' })
  await userItem({ _id: 'u-team', slug: 'team-only', title: 'Team only', status: 'draft', team: { orgId: 'o1' } })
  await userItem({ _id: 'u-gone', slug: 'taken-down', title: 'Taken down', status: 'unpublished' })
  // a presentation published at once: public by link, not indexed until an administrator indexes it
  await userItem({ _id: 'u-deck-new', kind: 'presentation', slug: 'my-new-deck', title: 'My new deck', status: 'published', listing: { visibility: 'public', catalog: 'listed', indexable: false } })
  // link only (failed a check, waiting in review), and unlisted
  await userItem({ _id: 'u-deck-link', kind: 'presentation', slug: 'link-only-deck', title: 'Link only deck', status: 'published', listing: { visibility: 'unlisted', catalog: 'in_review', indexable: false } })
  await userItem({ _id: 'u-deck-kept', kind: 'presentation', slug: 'kept-link-only', title: 'Kept link only', status: 'published', listing: { visibility: 'public', catalog: 'link_only', indexable: true } })
  // indexed by an administrator: crawlable
  await userItem({ _id: 'u-deck-indexed', kind: 'presentation', slug: 'indexed-deck', title: 'Indexed deck', status: 'published', listing: { visibility: 'public', catalog: 'listed', indexable: true } })
  // a user course not yet indexable, and an integration (a card in Connect, not a page)
  await userItem({ _id: 'u-course', kind: 'course', slug: 'black-holes', title: 'Black holes', status: 'published', course: { visibility: 'public', indexable: false } })
  await userItem({ _id: 'u-int', kind: 'integration', slug: 'some-mcp', title: 'Some MCP', status: 'published' })
  const catalog = createPublicCatalog({ items, versions, scenes: SCENES, appOrigin: () => APP, siteOrigin: () => SITE, now: () => NOW, cacheMs: 0 })
  // the site's manifest when its gallery build has caught up: every non-course item (gallerySlugs' rule)
  const siteSlugs = gallerySlugs({ items: await items.find({}).toArray() })
  return { items, versions, catalog, siteSlugs }
}

// The page as server/startup.js serves /library/<slug>: the head it appends and the <main> it appends to the body.
// `siteSlugs` is what the site's manifest lists (site-gallery.mjs); by default every item the world holds, as when the
// site's gallery build has caught up.
async function servePage(world, slug, { siteSlugs = world.siteSlugs, quickFirst = false } = {}) {
  const item = await world.items.findOne({ slug, status: 'published' })
  const coursePage = item?.kind === 'course' ? await world.catalog.page(null, { slug }).catch(() => null) : null
  const version = item ? await world.versions.findOne({ itemId: item._id, n: item.pinnedVersion || item.publishedVersion }) : null
  const outline = item ? itemOutline(item, version?.content) : null
  const head = libraryItemHead(item, { appOrigin: APP, siteOrigin: SITE, siteSlugs, coursePage, outline })
  const body = item ? itemMainHtml(item, { appOrigin: APP, outline, quickFirst }) : ''
  return { item, head, body, outline }
}

const OFF_LIMITS = ['secret-draft', 'team-only', 'taken-down', 'my-new-deck', 'link-only-deck', 'kept-link-only', 'black-holes', 'some-mcp']

test('a seeded course page carries its stops, author, its course actions and Course JSON-LD (free, online) without JavaScript', async () => {
  const world = await makeWorld()
  const { item, head, body, outline } = await servePage(world, AI.slug)
  assert.equal(outline.label, 'Course stops')
  const stops = outline.groups.flatMap((group) => group.entries)
  assert.ok(stops.length >= 5, `stops: ${stops.length}`)
  for (const stop of stops.slice(0, 5)) assert.ok(body.includes(stop.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')), stop)
  assert.match(body, /^<style>[\s\S]*<main id="sb-ssr">/)
  assert.equal(item.title, 'AI from 2010 to 2026')
  assert.ok(body.includes('<h1>AI from 2010 to 2026</h1>'), 'title')
  assert.ok(body.includes('<h3>Transformers and scale</h3>'), 'a section title')
  assert.match(body, /Free course · Slatebox library/)
  assert.match(body, /By Slatebox/)
  assert.match(body, /Updated <time datetime="\d{4}-\d\d-\d\dT/)
  // it offers a quick run, so (quickFirst off) the app's buttons: Full course, then the quick run
  assert.equal(outline.quick, true)
  assert.ok(body.includes(`<a class="sb-ssr-open" href="${APP}/library/${AI.slug}/play">Full course</a> <a class="sb-ssr-more" href="${APP}/library/${AI.slug}/play?run=quick">Quick run, about 10 minutes</a>`), body)
  const [ld] = jsonLdOf(head)
  assert.equal(ld['@type'], 'Course')
  assert.equal(ld.hasCourseInstance['@type'], 'CourseInstance')
  assert.equal(ld.hasCourseInstance.courseMode, 'online')
  assert.equal(ld.offers.price, 0)
  assert.equal(ld.isAccessibleForFree, true)
  assert.match(head, new RegExp(`<link rel="canonical" href="${SITE}/courses/${AI.slug}/">`))
})

test('a seeded deck page carries its step titles, Play then Open a copy, and PresentationDigitalDocument JSON-LD', async () => {
  const world = await makeWorld()
  const { head, body, outline } = await servePage(world, 'launch-war-room')
  assert.equal(outline.label, 'Steps')
  const steps = outline.groups[0].entries
  assert.ok(steps.length >= 3)
  assert.ok(steps.every((step) => step && step.length <= 200))
  for (const step of steps) assert.ok(body.includes(`<li>${step.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')}</li>`), step)
  // a presentation plays right there, no copy and no sign-in (LibraryItem.jsx): Play leads, Open a copy follows
  assert.ok(body.includes(`<a class="sb-ssr-open" href="${APP}/library/launch-war-room/play">Play</a> <a class="sb-ssr-more" href="${APP}/library/launch-war-room?copy=1">Open a copy</a>`), body)
  assert.match(body, /Presentation · Slatebox library/)
  const [ld] = jsonLdOf(head)
  assert.equal(ld['@type'], 'PresentationDigitalDocument')
  assert.equal(ld.author.name, 'Slatebox')
  assert.equal(ld.isAccessibleForFree, true)
  assert.deepEqual(ld.hasPart.map((part) => part.name), steps.slice(0, 40))
  assert.deepEqual(ld.potentialAction, { '@type': 'UseAction', name: 'Play', target: `${APP}/library/launch-war-room/play` })
  assert.match(head, /<link rel="canonical" href="https:\/\/slatebox\.com\/gallery\/launch-war-room\/">/)
})

test("a person's slate lists its notes once, in plain words; its JSON-LD is a CreativeWork; nothing it says can break the page", async () => {
  const world = await makeWorld()
  const { head, body, outline } = await servePage(world, 'sprint-retro')
  assert.deepEqual(outline, { label: 'Notes', groups: [{ title: null, entries: ['Went well', 'Did not go well', 'Try next'] }] })
  assert.match(body, /By Ada Lovelace/)
  const [ld] = jsonLdOf(head)
  assert.equal(ld['@type'], 'CreativeWork')
  assert.equal(ld.author['@type'], 'Person')
  const evil = { _id: 'x', kind: 'slate', origin: 'user', status: 'published', slug: 'x', title: '</main><script>alert(1)</script>', summary: '"><img src=x onerror=alert(1)>', authorName: '<b>me</b>' }
  const html = itemMainHtml(evil, { appOrigin: APP, outline: itemOutline(evil, { kind: 'slate', slate: { nodes: [{ options: { text: '<script>x</script>&' } }] } }) })
  assert.ok(!html.includes('<script>'), html)
  assert.ok(!html.includes('<img'), html)
  assert.equal(html.match(/<\/main>/g).length, 1)
})

test('the page is what a person reads while the app loads: over the splash, gone once the app has drawn it, a page of its own with scripts off', async () => {
  const world = await makeWorld()
  const { body } = await servePage(world, 'launch-war-room')
  // public pages first paint (2026-12-11): it covers the boot splash (z-index 1) instead of sitting under it, so the words
  // are the first thing painted; it stays until the page itself is drawn (html.sb-drawn), not the app's shell
  assert.match(body, /#sb-ssr\{position:fixed;inset:0;z-index:2;overflow:auto;[^}]*background:#f8f7ef/)
  assert.ok(body.includes('html.sb-drawn #sb-ssr{display:none}'))
  assert.doesNotMatch(body, /#react-target:not\(:empty\)~#sb-ssr/, 'the app shell alone (a header, a skeleton) no longer hides it')
  assert.ok(body.includes('<noscript><style>#sb-boot{display:none}#sb-ssr{position:static;overflow:visible}</style></noscript>'))
  // the title is drawn at least as large as the course hero's (heroTitleLook: 32px on a phone, up to 58px)
  assert.match(body, /#sb-ssr h1\{font-size:clamp\(32px,6vw,58px\);font-weight:800/)
  // it opens the body, before #react-target and the splash (library item LCP 2026-12-14: server/first-load/page-lead.mjs),
  // so the first frame painted is its words, never the splash alone
  const main = read('web/app/client/main.html')
  assert.ok(main.indexOf('<div id="react-target"></div>') < main.indexOf('<div id="sb-boot"'))
  assert.match(main, /#sb-boot \{ position: fixed; inset: 0; z-index: 1;/)
  // the server puts it at the start of the body, never into #react-target (React would meet foreign nodes), with the
  // dark-mode line after it (never inside the <main>: its words are escaped text only)
  const startup = read('web/app/server/startup.js')
  assert.match(startup, /if \(main\) leadBody\(sink, main \+ SSR_SCRIPT\)/)
  assert.doesNotMatch(startup, /renderIntoElementById/)
  assert.match(SSR_SCRIPT, /^<script>\(function\(\)\{try\{var el=document\.getElementById\("sb-ssr"\);/)
  assert.match(SSR_SCRIPT, /localStorage\.getItem\("mui-mode"\)==="dark"/)
  // the app hands off: each public page marks itself drawn, and the shell has a safety net
  const pages = { 'web/app/imports/ui/pages/LibraryItem.jsx': /if \(settled\) markPageDrawn\(\)/, 'web/app/imports/ui/pages/Library.jsx': /if \(listed\) markPageDrawn\(\)/, 'web/app/imports/ui/pages/Courses.jsx': /if \(shown\) markPageDrawn\(\)/ }
  for (const [file, rule] of Object.entries(pages)) assert.match(read(file), rule, file)
  assert.match(read('web/app/client/main.jsx'), /<ServerPageHandOff \/>/)
})

test('/courses arrives with the catalog words and its public courses as links, read while the catalog loads (noindex stays)', async () => {
  const world = await makeWorld()
  const entries = crawlEntries(await world.items.find(crawlCandidates()).toArray(), { appOrigin: APP, siteOrigin: SITE })
  const html = coursesMainHtml(entries)
  assert.match(html, /^<style>[\s\S]*<main id="sb-ssr">/)
  assert.ok(html.includes(`<h1>${COURSES_TITLE}</h1>`))
  assert.ok(html.includes(COURSES_LINE), 'the same words the app draws')
  assert.ok(html.includes(`href="${APP}/library/${AI.slug}">AI from 2010 to 2026</a>`))
  // only courses, and only crawlable ones (the user course not yet indexable stays out)
  assert.doesNotMatch(html, /sprint-retro|black-holes|indexed-deck/)
  assert.equal(coursesMainHtml(entries.filter((entry) => entry.kind !== 'course')), '', 'no course: nothing')
  const evil = coursesMainHtml([{ kind: 'course', url: `${APP}/library/x`, title: '</main><script>x</script>', summary: '<img src=x onerror=1>' }])
  assert.ok(!evil.includes('<script>') && !evil.includes('<img'), evil)
  const startup = read('web/app/server/startup.js')
  assert.match(startup, /if \(pathname === '\/courses'\) \{[\s\S]*?sink\.appendToHead\(coursesAppHead\(pathname\)\)[\s\S]*?coursesMainHtml\(entries\)/)
})

test('anything not public has no <main>, and a page not indexed carries no JSON-LD', async () => {
  const world = await makeWorld()
  for (const slug of ['secret-draft', 'team-only', 'taken-down']) {
    const item = await world.items.findOne({ slug })
    assert.equal(itemMainHtml(item, { appOrigin: APP }), '', slug)
  }
  // public by its link (published at once, link only): readable, but noindex and no JSON-LD
  for (const slug of ['my-new-deck', 'link-only-deck']) {
    const { head, body } = await servePage(world, slug)
    assert.match(body, /<main id="sb-ssr">/, slug)
    assert.match(head, /noindex/, slug)
    assert.deepEqual(jsonLdOf(head), [], slug)
  }
})

test('/sitemap.xml lists /library and every crawlable item, never a private, link-only, unindexed or hidden one', async () => {
  const world = await makeWorld()
  const candidates = await world.items.find(crawlCandidates()).toArray()
  const entries = crawlEntries(candidates, { appOrigin: APP })
  const slugs = entries.map((entry) => entry.slug)
  for (const slug of [AI.slug, 'launch-war-room', 'sprint-retro', 'indexed-deck']) assert.ok(slugs.includes(slug), slug)
  for (const slug of OFF_LIMITS) assert.ok(!slugs.includes(slug), slug)
  // the candidates' selector already leaves out what is not published and the kinds without a page
  const all = await world.items.find({}).toArray()
  assert.deepEqual(crawlEntries(all, { appOrigin: APP }).map((e) => e.slug), slugs)
  for (const item of all.filter((row) => OFF_LIMITS.includes(row.slug))) assert.equal(isCrawlable(item), false, item.slug)
  const xml = sitemapXml(entries, { appOrigin: APP })
  assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?>\n<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/)
  assert.match(xml, new RegExp(`<url><loc>${APP}/library</loc><lastmod>`))
  assert.ok(xml.includes(`<loc>${APP}/library/${AI.slug}</loc>`))
  assert.ok(xml.includes(`<loc>${APP}/library/indexed-deck</loc><lastmod>2026-12-10T12:00:00.000Z</lastmod>`))
  for (const slug of OFF_LIMITS) assert.ok(!xml.includes(`/library/${slug}<`), slug)
  // a course hidden while reports are checked leaves at once
  await world.items.updateOne({ slug: AI.slug }, { $set: { 'course.reports': { hiddenAt: new Date(NOW) } } })
  assert.ok(!crawlEntries(await world.items.find(crawlCandidates()).toArray(), { appOrigin: APP }).some((e) => e.slug === AI.slug))
})

test('on Cloud the sitemap and IndexNow list only pages whose canonical is here; index.json names each canonical page', async () => {
  const world = await makeWorld()
  const items = await world.items.find(crawlCandidates()).toArray()
  const entries = crawlEntries(items, { appOrigin: APP, siteOrigin: SITE, siteSlugs: world.siteSlugs })
  // each entry's canonical is the one its own page's <link rel="canonical"> names (item-meta.mjs)
  for (const entry of entries) {
    const { head } = await servePage(world, entry.slug)
    assert.ok(head.includes(`<link rel="canonical" href="${entry.canonical}">`), entry.slug)
  }
  const byslug = Object.fromEntries(entries.map((entry) => [entry.slug, entry]))
  assert.equal(byslug['launch-war-room'].canonical, `${SITE}/gallery/launch-war-room/`)
  assert.equal(byslug[AI.slug].canonical, `${SITE}/courses/${AI.slug}/`)
  assert.equal(byslug['sprint-retro'].canonical, `${APP}/library/sprint-retro`)
  const xml = sitemapXml(entries, { appOrigin: APP })
  assert.ok(xml.includes(`<loc>${APP}/library/sprint-retro</loc>`))
  assert.ok(xml.includes(`<loc>${APP}/library/indexed-deck</loc>`))
  assert.ok(!xml.includes(`/library/launch-war-room<`))
  assert.ok(!xml.includes(`/library/${AI.slug}<`))
  // the items canonical on the site are named in one comment with the sitemap that lists them, never as URL entries
  const elsewhere = entries.filter((entry) => entry.canonical !== entry.url).length
  assert.ok(elsewhere > 0)
  assert.ok(xml.includes(`  <!-- ${elsewhere} more library item${elsewhere === 1 ? '' : 's'} ha${elsewhere === 1 ? 's its' : 've their'} canonical page on ${new URL(SITE).origin}, listed in ${new URL(SITE).origin}/sitemap.xml -->\n`), xml)
  assert.equal((xml.match(/<loc>/g) || []).length, 1 + entries.filter((entry) => entry.canonical === entry.url).length, 'one <loc> for /library and one per page canonical here')
  assert.ok(!sitemapXml(entries.filter((entry) => entry.canonical === entry.url), { appOrigin: APP }).includes('<!--'), 'no note when every item is here')
  // agents still see every crawlable item, with where its canonical page is
  const json = libraryIndexJson(entries, { appOrigin: APP })
  assert.equal(json.items.find((entry) => entry.slug === 'launch-war-room').canonical, `${SITE}/gallery/launch-war-room/`)
  // IndexNow sends only this server's canonical pages
  const calls = []
  const indexNow = createIndexNow({
    fetch: async (_url, init) => { calls.push(JSON.parse(init.body)); return { status: 200 } },
    rows: libraryCollection(), entries: async () => entries, key: async () => 'k3y-0123456789', origin: () => APP, now: () => NOW,
  })
  await indexNow.run()
  assert.ok(calls[0].urlList.includes(`${APP}/library/sprint-retro`))
  assert.ok(!calls[0].urlList.includes(`${APP}/library/launch-war-room`))
  assert.ok(!calls[0].urlList.includes(`${APP}/library/${AI.slug}`))
})

async function listen(t, app) {
  app.use((_req, res) => res.type('html').send('<!doctype html><p>app</p>'))
  const listening = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => listening.once('listening', resolve))
  t.after(() => new Promise((resolve) => listening.close(resolve)))
  return `http://127.0.0.1:${listening.address().port}`
}

test('/robots.txt, /sitemap.xml and /library/index.json answer ahead of the app page; a failed read is a 503, never an empty sitemap', async (t) => {
  const world = await makeWorld()
  const entries = crawlEntries(await world.items.find(crawlCandidates()).toArray(), { appOrigin: APP })
  let broken = false
  const app = express()
  mountLibraryCrawl(app, { origin: () => APP + '/', entries: async () => { if (broken) throw new Error('down'); return entries } })
  const base = await listen(t, app)
  const robots = await fetch(base + CRAWL_PATHS.robots)
  assert.match(robots.headers.get('content-type'), /^text\/plain/)
  const robotsBody = await robots.text()
  assert.equal(robotsBody, robotsText({ appOrigin: APP }))
  assert.match(robotsBody, /^User-agent: \*\nAllow: \/\n/)
  assert.ok(robotsBody.includes(`Sitemap: ${APP}/sitemap.xml`))
  // Meta's search crawler is named, and its own group keeps the same doors shut as everyone's
  const [everyone, meta] = robotsBody.split('\n\n').map((group) => group.split('\n'))
  assert.equal(meta[0], 'User-agent: meta-webindexer')
  assert.deepEqual(meta.slice(1), everyone.slice(1))
  assert.ok(meta.includes('Disallow: /mcp') && meta.includes('Disallow: /oauth/') && meta.includes('Disallow: /api/'))
  const sitemap = await fetch(base + CRAWL_PATHS.sitemap)
  assert.equal(sitemap.status, 200)
  assert.match(sitemap.headers.get('content-type'), /^application\/xml/)
  assert.equal(await sitemap.text(), sitemapXml(entries, { appOrigin: APP }))
  const index = await fetch(base + CRAWL_PATHS.index)
  assert.equal(index.headers.get('access-control-allow-origin'), '*')
  const json = await index.json()
  assert.deepEqual(json, JSON.parse(JSON.stringify(libraryIndexJson(entries, { appOrigin: APP }))))
  assert.equal(json.total, entries.length)
  const course = json.items.find((entry) => entry.slug === AI.slug)
  assert.equal(course.type, 'Free course')
  assert.equal(course.open, `${APP}/library/${AI.slug}/play`)
  assert.ok(!('stamp' in course))
  broken = true
  const down = await fetch(base + CRAWL_PATHS.sitemap)
  assert.equal(down.status, 503)
  assert.equal(down.headers.get('cache-control'), 'no-store')
  // the library page itself (/library) lists each one as a link for a crawler
  const page = libraryIndexMainHtml(entries, { appOrigin: APP })
  assert.ok(page.includes(`<a href="${APP}/library/indexed-deck">Indexed deck</a>`))
  for (const slug of OFF_LIMITS) assert.ok(!page.includes(`/library/${slug}"`), slug)
})

test("/llms.txt gains the Library section when the library reads, and is the same file as before when it can't", async (t) => {
  const world = await makeWorld()
  const entries = crawlEntries(await world.items.find(crawlCandidates()).toArray(), { appOrigin: APP })
  const section = llmsLibrarySection(entries, { appOrigin: APP })
  assert.match(section, /^## Library\n/)
  assert.ok(section.includes(`- [Indexed deck](${APP}/library/indexed-deck): Indexed deck (Presentation)`))
  assert.ok(section.includes(`${APP}/library/index.json`))
  for (const slug of OFF_LIMITS) assert.ok(!section.includes(`/library/${slug})`), slug)
  // a person's words never add a link or Markdown of their own
  const sneaky = llmsLibrarySection([{ title: 'Hi](https://evil.example) [x', summary: 'see https://evil.example now', url: `${APP}/library/a`, type: 'Slate' }], { appOrigin: APP })
  assert.ok(!sneaky.includes('evil.example'))
  let fail = false
  const app = express()
  mountAgentDiscovery(app, { origin: () => APP, library: async (at) => { if (fail) throw new Error('down'); return llmsLibrarySection(entries, { appOrigin: at }) } })
  const base = await listen(t, app)
  const text = await (await fetch(base + '/llms.txt')).text()
  assert.equal(text, llmsText(APP, { library: section, solids: true })) // 3D is on where nobody turned it off
  assert.ok(text.startsWith(llmsText(APP, { solids: true }).trimEnd()))
  fail = true
  assert.equal(await (await fetch(base + '/llms.txt')).text(), llmsText(APP, { solids: true }))
})

// ---- IndexNow ------------------------------------------------------------------------------------------------------

test('IndexNow is on for Cloud production only, unless settings say otherwise; off on a self-hosted server unless set', () => {
  assert.equal(indexNowOn({ public: { env: 'prod' } }), true)
  assert.equal(indexNowOn({ public: { env: 'prod' }, seo: { indexNow: { enabled: false } } }), false)
  for (const env of ['selfhost', 'test', 'stage', 'dev', undefined]) assert.equal(indexNowOn({ public: { env } }), false, env)
  assert.equal(indexNowOn({ public: { env: 'selfhost' }, seo: { indexNow: { enabled: true } } }), true)
  assert.equal(configuredKey({ seo: { indexNow: { key: 'abc' } } }), null)
  assert.equal(configuredKey({ seo: { indexNow: { key: 'test-key-1234' } } }), 'test-key-1234')
})

test('the key: made once at startup and kept in the settings row, the same for every server; served at /<key>.txt', async (t) => {
  const rows = libraryCollection()
  let made = 0
  const randomBytes = (n) => { made += 1; return Uint8Array.from({ length: n }, (_, i) => (i * 17 + made) % 256) }
  const [a, b] = await Promise.all([ensureIndexNowKey({ rows, settings: {}, randomBytes }), ensureIndexNowKey({ rows, settings: {}, randomBytes })])
  assert.match(a, /^[0-9a-f]{32}$/)
  assert.equal(a, b)
  assert.equal(rows.docs.filter((row) => row._id === INDEXNOW_ROW).length, 1)
  assert.equal(await ensureIndexNowKey({ rows, settings: {}, randomBytes }), a)
  assert.equal(await ensureIndexNowKey({ rows, settings: { seo: { indexNow: { key: 'fixed-key-123' } } }, randomBytes }), 'fixed-key-123')
  const app = express()
  mountIndexNowKey(app, { key: async () => a })
  const base = await listen(t, app)
  const answer = await fetch(base + keyFilePath(a))
  assert.equal(answer.status, 200)
  assert.match(answer.headers.get('content-type'), /^text\/plain/)
  assert.equal(await answer.text(), a)
  // any other name goes on to the app
  assert.match(await (await fetch(base + '/0123456789abcdef.txt')).text(), /<p>app<\/p>/)
})

test('IndexNow: told about every crawlable page once, then only what was published, changed or taken down; never a private item', async () => {
  const world = await makeWorld()
  const rows = libraryCollection()
  const calls = []
  let status = 202
  const fetch = async (url, init) => { calls.push({ url, body: JSON.parse(init.body), method: init.method }); return { status } }
  let clock = NOW
  const entries = async () => crawlEntries(await world.items.find(crawlCandidates()).toArray(), { appOrigin: APP })
  const indexNow = createIndexNow({ fetch, rows, entries, key: async () => 'k3y-0123456789', origin: () => APP, holder: 'pod-a', now: () => clock })
  const urlsOf = (call) => call.body.urlList

  // the first round: everything crawlable now
  const first = await indexNow.run()
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, INDEXNOW_ENDPOINT)
  assert.equal(calls[0].method, 'POST')
  assert.deepEqual({ ...calls[0].body, urlList: undefined }, { host: 'app.example', key: 'k3y-0123456789', keyLocation: `${APP}/k3y-0123456789.txt`, urlList: undefined })
  assert.ok(urlsOf(calls[0]).includes(`${APP}/library/indexed-deck`))
  assert.ok(urlsOf(calls[0]).includes(`${APP}/library/${AI.slug}`))
  for (const slug of OFF_LIMITS) assert.ok(!urlsOf(calls[0]).includes(`${APP}/library/${slug}`), slug)
  assert.equal(first.sent, urlsOf(calls[0]).length)

  // nothing changed: nothing sent
  assert.deepEqual(await indexNow.run(), { sent: 0, urls: [] })
  assert.equal(calls.length, 1)

  // a person's draft saved, a team item edited, a link-only deck published again: still nothing
  await world.items.updateOne({ slug: 'secret-draft' }, { $set: { updatedAt: new Date(NOW + 1000), title: 'Secret draft 2' } })
  await world.items.updateOne({ slug: 'team-only' }, { $set: { updatedAt: new Date(NOW + 1000) } })
  await world.items.updateOne({ slug: 'link-only-deck' }, { $set: { publishedVersion: 2, updatedAt: new Date(NOW + 1000) } })
  assert.equal((await indexNow.run()).sent, 0)
  assert.equal(calls.length, 1)

  // published (approved): sent, with the library page
  await world.items.updateOne({ slug: 'secret-draft' }, { $set: { status: 'published', publishedAt: new Date(NOW + 2000), updatedAt: new Date(NOW + 2000) } })
  await indexNow.run()
  assert.equal(calls.length, 2)
  assert.deepEqual(urlsOf(calls[1]).sort(), [`${APP}/library`, `${APP}/library/secret-draft`].sort())

  // unpublished: sent once more (the engine reads it again and drops it), then never again
  await world.items.updateOne({ slug: 'indexed-deck' }, { $set: { status: 'unpublished', updatedAt: new Date(NOW + 3000) } })
  await indexNow.run()
  assert.deepEqual(urlsOf(calls[2]).sort(), [`${APP}/library`, `${APP}/library/indexed-deck`].sort())
  await indexNow.run()
  assert.equal(calls.length, 3)

  // not accepted (the engine is down): tried again next round, nothing lost
  await world.items.updateOne({ slug: 'sprint-retro' }, { $set: { publishedVersion: 2, updatedAt: new Date(NOW + 4000) } })
  status = 503
  assert.equal((await indexNow.run()).sent, 0)
  status = 200
  await indexNow.run()
  assert.equal(calls.length, 5)
  assert.deepEqual(urlsOf(calls[4]), urlsOf(calls[3]))
  assert.ok(urlsOf(calls[4]).includes(`${APP}/library/sprint-retro`))

  // one server at a time: another holds the lease, this one skips; once it lapses, this one goes on
  await rows.updateOne({ _id: INDEXNOW_ROW }, { $set: { leaseHolder: 'pod-b', leaseUntil: clock + 60_000 } })
  await world.items.updateOne({ slug: 'sprint-retro' }, { $set: { updatedAt: new Date(NOW + 5000) } })
  assert.deepEqual(await indexNow.run(), { sent: 0, skipped: 'lease' })
  clock += 120_000
  assert.equal((await indexNow.run()).sent, 2)
})

test('wired: the routes mount ahead of the app page, the page server-renders the item, and every library event nudges IndexNow', () => {
  const hooks = read('web/app/server/apiHooks.js')
  assert.match(hooks, /mountAgentDiscovery\(app, \{ origin: [^\n]*library: llmsLibrary \}\)/)
  assert.match(hooks, /mountSeo\(app\)/)
  const seo = read('web/app/server/seo/meteor.js')
  assert.match(seo, /indexNowOn\(Meteor\.settings\)/)
  assert.match(seo, /mountIndexNowKey\(app/)
  assert.match(read('web/app/server/library/meteor.js'), /events: nudgingEvents\(raw\(LibraryEvents\)\)/)
  const startup = read('web/app/server/startup.js')
  assert.match(startup, /libraryItemHead\(item, \{[^}]*outline \}\)/)
  assert.match(startup, /if \(pathname === '\/library'\)/)
})

test('no new client bytes: nothing the browser loads imports the crawl or IndexNow code, and the boot page is unchanged', () => {
  // every file the client bundle can reach lives under client/ or imports/: none of them names the server-only modules
  const roots = ['web/app/client', 'web/app/imports']
  const seen = []
  for (const root of roots) {
    for (const entry of readdirSync(new URL(`../${root}`, import.meta.url), { recursive: true, withFileTypes: true })) {
      if (!entry.isFile() || !/\.(m?jsx?|tsx?)$/.test(entry.name)) continue
      const text = readFileSync(join(entry.parentPath ?? entry.path, entry.name), 'utf8')
      if (/from ['"][^'"]*(seo\/library-crawl|seo\/indexnow|seo\/meteor|library\/item-meta)[^'"]*['"]/.test(text)) seen.push(entry.name)
    }
  }
  assert.deepEqual(seen, [])
  // the <main> and its style are appended by the server to a library page only; the static page gains nothing
  assert.doesNotMatch(read('web/app/client/main.html'), /sb-ssr/)
})

test('sign in, sign up and one-time sign-in links say noindex in the served head (GSC: /login ranked, 2026-12-11)', () => {
  const startup = readFileSync(new URL('../web/app/server/startup.js', import.meta.url), 'utf8')
  const block = startup.match(/if \(pathname === '\/login' \|\| pathname === '\/signup' \|\| pathname\.startsWith\('\/login-link\/'\)\) \{([\s\S]*?)\n  \}/)
  assert.ok(block, 'startup.js answers /login, /signup and /login-link/* on their own')
  assert.match(block[1], /appendDefaults\(sink\)/)
  assert.match(block[1], /<meta name="robots" content="noindex">/)
  assert.match(block[1], /return/)
})

// ---- agent reach 2026-12-13: canonical only to a site page that exists; the page's actions match the app -----------

// A built-in template published after the site's last gallery build (as raci-chart, swot-analysis and ten more were on
// 2026-12-11): its canonical named https://slatebox.com/gallery/<slug>/, which answered 404, so both pages were dropped.
async function withTemplate(world) {
  await world.items.insertOne({ _id: 'b-raci', kind: 'slate', origin: 'builtin', slug: 'raci-chart', title: 'RACI chart', summary: 'Who does what.', status: 'published', publishedVersion: 1, publishedAt: new Date(NOW - DAY), updatedAt: new Date(NOW - DAY) })
  return world
}

test('a manifest without the slug: the item is canonical here and in this sitemap; with it: the site page, and not in this sitemap', async () => {
  const world = await withTemplate(await makeWorld())
  const items = await world.items.find(crawlCandidates()).toArray()
  const lacking = new Set([...world.siteSlugs].filter((slug) => slug !== 'raci-chart'))
  const having = new Set([...lacking, 'raci-chart'])
  // the site has not built raci-chart's page yet
  {
    const entries = crawlEntries(items, { appOrigin: APP, siteOrigin: SITE, siteSlugs: lacking })
    const raci = entries.find((entry) => entry.slug === 'raci-chart')
    assert.equal(raci.canonical, `${APP}/library/raci-chart`)
    assert.ok(sitemapXml(entries, { appOrigin: APP }).includes(`<loc>${APP}/library/raci-chart</loc>`))
    const { head } = await servePage(world, 'raci-chart', { siteSlugs: lacking })
    assert.ok(head.includes(`<link rel="canonical" href="${APP}/library/raci-chart">`), head)
    assert.ok(!head.includes('slatebox.com/gallery/raci-chart'))
    // the deck the site does have stays canonical there
    assert.equal(entries.find((entry) => entry.slug === 'launch-war-room').canonical, `${SITE}/gallery/launch-war-room/`)
  }
  // the site's gallery has raci-chart
  {
    const entries = crawlEntries(items, { appOrigin: APP, siteOrigin: SITE, siteSlugs: having })
    assert.equal(entries.find((entry) => entry.slug === 'raci-chart').canonical, `${SITE}/gallery/raci-chart/`)
    assert.ok(!sitemapXml(entries, { appOrigin: APP }).includes(`/library/raci-chart<`))
    const { head } = await servePage(world, 'raci-chart', { siteSlugs: having })
    assert.ok(head.includes(`<link rel="canonical" href="${SITE}/gallery/raci-chart/">`), head)
  }
  // the manifest could not be read (null): every gallery item is canonical here, never a guess at the site
  {
    const entries = crawlEntries(items, { appOrigin: APP, siteOrigin: SITE, siteSlugs: null })
    for (const entry of entries.filter((e) => e.kind !== 'course')) assert.equal(entry.canonical, entry.url, entry.slug)
    const xml = sitemapXml(entries, { appOrigin: APP })
    for (const slug of ['raci-chart', 'launch-war-room']) assert.ok(xml.includes(`<loc>${APP}/library/${slug}</loc>`), slug)
    const { head } = await servePage(world, 'launch-war-room', { siteSlugs: null })
    assert.ok(head.includes(`<link rel="canonical" href="${APP}/library/launch-war-room">`))
    const [ld] = jsonLdOf(head)
    assert.equal(ld.url, `${APP}/library/launch-war-room`, 'the JSON-LD names the same page')
  }
  // a course keeps its own site page (/courses/<slug>/, not in the gallery manifest); a person's item is always here
  const item = items.find((row) => row.slug === AI.slug)
  assert.equal(canonicalUrl(item, { appOrigin: APP, siteOrigin: SITE, siteSlugs: null }), `${SITE}/courses/${AI.slug}/`)
  const mine = items.find((row) => row.slug === 'sprint-retro')
  assert.equal(canonicalUrl(mine, { appOrigin: APP, siteOrigin: SITE, siteSlugs: new Set(['sprint-retro']) }), `${APP}/library/sprint-retro`)
  // a self-hosted server has no site: everything here, whatever a manifest says
  assert.equal(canonicalUrl(items.find((row) => row.slug === 'raci-chart'), { appOrigin: APP, siteOrigin: null, siteSlugs: having }), `${APP}/library/raci-chart`)
})

test('an infographic is canonical to the site only when the site lists it, here otherwise', async () => {
  const info = { _id: 'i1', kind: 'slate', format: 'infographic', origin: 'builtin', slug: 'remote-work-facts', title: 'Remote work facts', status: 'published' }
  const at = { appOrigin: APP, siteOrigin: SITE }
  assert.match(libraryItemHead(info, { ...at, siteSlugs: new Set() }), new RegExp(`<link rel="canonical" href="${APP}/library/remote-work-facts">`))
  assert.match(libraryItemHead(info, { ...at, siteSlugs: new Set(['remote-work-facts']) }), new RegExp(`<link rel="canonical" href="${SITE}/gallery/remote-work-facts/">`))
  assert.equal(canonicalUrl(info, { ...at, siteSlugs: null }), `${APP}/library/remote-work-facts`)
})

test("the page's actions match the app: a deck's Play, a course's quick run first with quickFirst on, Full course first with it off", async () => {
  const world = await makeWorld()
  const deck = await world.items.findOne({ slug: 'launch-war-room' })
  assert.deepEqual(itemActions(deck, APP), [{ label: 'Play', href: `${APP}/library/launch-war-room/play` }, { label: 'Open a copy', href: `${APP}/library/launch-war-room?copy=1` }])
  // the course offers a quick run (its script marks one): quickFirst on, the quick run leads
  const on = await servePage(world, AI.slug, { quickFirst: true })
  assert.ok(on.body.includes(`<a class="sb-ssr-open" href="${APP}/library/${AI.slug}/play?run=quick">Quick run, about 10 minutes</a> <a class="sb-ssr-more" href="${APP}/library/${AI.slug}/play">Full course</a>`), on.body)
  const off = await servePage(world, AI.slug, { quickFirst: false })
  assert.match(off.body, new RegExp(`<a class="sb-ssr-open" href="${APP}/library/${AI.slug}/play">Full course</a>`))
  // only a true switch turns it on (course-quick.mjs quickFirst); a course without a quick run starts as before
  const course = await world.items.findOne({ slug: AI.slug })
  assert.equal(itemActions(course, APP, { quick: true, quickFirst: 'true' })[0].label, 'Full course')
  assert.deepEqual(itemActions(course, APP, { quick: false, quickFirst: true }), [{ label: 'Start course', href: `${APP}/library/${AI.slug}/play` }])
  // a component adds to a slate; a slate opens a copy (one action each)
  assert.deepEqual(itemActions({ kind: 'component', slug: 'retro' }, APP), [{ label: 'Add to a slate', href: `${APP}/library/retro?copy=1` }])
  assert.deepEqual(itemActions({ kind: 'slate', slug: 'map' }, `${APP}/`), [{ label: 'Open a copy', href: `${APP}/library/map?copy=1` }])
  // index.json's open is the first action (a deck plays)
  const entries = crawlEntries(await world.items.find(crawlCandidates()).toArray(), { appOrigin: APP })
  assert.equal(entries.find((entry) => entry.slug === 'launch-war-room').open, `${APP}/library/launch-war-room/play`)
  // the server reads what the quick run needs with the outline (no second read), and the switch from the settings
  assert.equal(OUTLINE_FIELDS['content.script.steps.quick'], 1)
  assert.equal(OUTLINE_FIELDS['content.script.steps.kind'], 1)
  const startup = read('web/app/server/startup.js')
  assert.match(startup, /itemMainHtml\(item, \{ appOrigin, outline, quickFirst: quickFirst\(Meteor\.settings\), phrases, related \}\)/)
  assert.match(startup, /const siteSlugs = item && siteOrigin \? await siteGallery\.slugs\(\)\.catch\(\(\) => null\) : null/)
  assert.match(startup, /libraryItemHead\(item, \{ appOrigin, siteOrigin, siteSlugs,/)
  assert.match(read('web/app/server/seo/meteor.js'), /crawlEntries\(items, \{ appOrigin: appOrigin\(\), siteOrigin: siteOrigin\(\), siteSlugs \}\)/)
})

test("the site manifest reader: its gallery slugs, kept ten minutes, the last answer while it rereads, null when it cannot be read", async () => {
  // gallerySlugs: every item but courses, with the site's slug rule; not a manifest → null
  assert.deepEqual([...gallerySlugs({ items: [{ slug: 'raci-chart', kind: 'slate' }, { slug: 'ai-2010-2026', kind: 'course' }, { slug: 'Bad Slug', kind: 'slate' }, { slug: 7 }, null, { slug: 'retro', kind: 'component' }] })], ['raci-chart', 'retro'])
  assert.equal(gallerySlugs({}), null)
  assert.equal(gallerySlugs(null), null)
  assert.equal(SITE_GALLERY_LIMITS.ttlMs, 10 * 60_000)

  let clock = 0
  const asked = []
  let answer = () => new Response(JSON.stringify({ items: [{ slug: 'launch-war-room', kind: 'presentation' }] }), { status: 200 })
  const reader = createSiteGallery({ siteOrigin: () => `${SITE}/`, fetch: async (url, init) => { asked.push({ url, init }); return answer() }, now: () => clock })
  assert.deepEqual([...await reader.slugs()], ['launch-war-room'])
  assert.equal(asked[0].url, `${SITE}${SITE_MANIFEST_PATH}`)
  assert.ok(asked[0].init.signal, 'a read that hangs is cut off')
  // within ten minutes: no second read; two callers at once share one
  clock = 9 * 60_000
  await Promise.all([reader.slugs(), reader.slugs()])
  assert.equal(asked.length, 1)
  // past ten minutes: the last answer at once, a new read behind it
  answer = () => new Response(JSON.stringify({ items: [{ slug: 'launch-war-room', kind: 'presentation' }, { slug: 'raci-chart', kind: 'slate' }] }), { status: 200 })
  clock = 11 * 60_000
  assert.deepEqual([...await reader.slugs()], ['launch-war-room'])
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(asked.length, 2)
  assert.deepEqual([...await reader.slugs()], ['launch-war-room', 'raci-chart'])
  // the site down (an error, a 404, a page that is not the manifest): null, retried after a minute, not on every page
  for (const broken of [() => { throw new Error('offline') }, () => new Response('nope', { status: 404 }), () => new Response('<html>', { status: 200 })]) {
    let c = 0
    const n = []
    const down = createSiteGallery({ siteOrigin: () => SITE, fetch: async (url) => { n.push(url); return broken() }, now: () => c })
    assert.equal(await down.slugs(), null)
    assert.equal(await down.slugs(), null)
    assert.equal(n.length, 1)
    c = SITE_GALLERY_LIMITS.failMs + 1
    await down.slugs()
    assert.equal(n.length, 2)
  }
  // after a failed read, the retry runs behind a null answer: a site that hangs never holds an item page
  {
    let c = 0
    let hang = false
    const n = []
    const slow = createSiteGallery({ siteOrigin: () => SITE, now: () => c,
      fetch: (url) => { n.push(url); return hang ? new Promise(() => {}) : Promise.reject(new Error('offline')) } })
    assert.equal(await slow.slugs(), null)
    hang = true
    c = SITE_GALLERY_LIMITS.failMs + 1
    const answer = await Promise.race([slow.slugs(), new Promise((resolve) => setTimeout(() => resolve('waited'), 200))])
    assert.equal(answer, null, 'answered at once, not after the read')
    assert.equal(n.length, 2, 'the retry was started')
  }
  // long past its time (over twenty minutes), a failed reread means null: never an old list kept forever
  answer = () => { throw new Error('offline') }
  clock = 60 * 60_000
  assert.equal(await reader.slugs(), null)
  // a self-hosted server has no site: nothing is asked
  const none = []
  assert.equal(await createSiteGallery({ siteOrigin: () => null, fetch: async (url) => { none.push(url) } }).slugs(), null)
  assert.deepEqual(none, [])
  // a read that hangs is cut off at the timeout: null
  const hung = createSiteGallery({ siteOrigin: () => SITE, limits: { ...SITE_GALLERY_LIMITS, timeoutMs: 20 },
    fetch: (_url, init) => new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted')))) })
  assert.equal(await hung.slugs(), null)
})
