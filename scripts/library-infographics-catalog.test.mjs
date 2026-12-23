// /infographics (owner 2026-12-06): "an /infographics endpoint just like presentations and courses ... pure
// infographics as slates, publicly searchable and copyable, both for on prem users and cloud users". The library's
// side of infographics is on everywhere (flag.mjs libraryInfographicsOn), apart from making new ones; /infographics is
// the library's Infographics tab; an item page has a share picture, structured data with its sources, and lists them;
// infographics travel as library packages to a self-hosted server and copy there; agents search, read, fetch and bring
// them in over the same actions; and Slatebox's own infographics are seeded on previews, held from production.
import { LEFT_OUT } from '../web/app/imports/api/common/left-out.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { applyPlanToJSON, sanitizeArtwork } from 'slateboxjs/operations'
import { makeExecWorld } from './exec-test-world.mjs'
import { principalFromUser } from '../web/app/server/actions/principal.mjs'
import { API_TOKEN_SCOPES } from '../web/app/server/api-token-core.mjs'
import { REMOTE_WORK } from './infographic-compile-fixtures.mjs'
import { libraryInfographicsOn, infographicsOn } from '../web/app/imports/api/common/infographics/flag.mjs'
import { publicSources, webAddress } from '../web/app/imports/api/common/infographics/public-sources.mjs'
import { emptyTabText, infographicsPath } from '../web/app/imports/ui/components/library/gallery/galleryCopy.mjs'
import { KIND_WORDS, PACKAGE_UI_KINDS } from '../web/app/imports/ui/components/library/packages/packageCopy.mjs'
import { infographicHead, infographicsIndexHead, libraryItemHead } from '../web/app/server/library/item-meta.mjs'
import { PACKAGE_KINDS, buildPackage, canonicalDigest } from '../web/app/server/library/package.mjs'
import { createInfographicOg, infographicOgSvg, ogCard } from '../web/app/server/library/infographic-og.mjs'
import { mountCourseRoutes } from '../web/app/server/learn/course-og.mjs'
import { LIBRARY_INFOGRAPHICS, HELD_LIBRARY_INFOGRAPHICS, seededLibraryInfographics } from '../web/app/imports/api/common/library-infographics/index.mjs'
import { INFOGRAPHIC_SHOWCASE_PREFIX, infographicShowcaseContent, seedInfographicShowcase } from '../web/app/server/library/infographic-showcase.mjs'
import { checkContent, checkRecord, readRecord } from '../web/app/imports/api/common/infographics/model.mjs'
import { compile, installedSupport } from '../web/app/imports/api/common/infographics/compile.mjs'
import { libraryCollection } from './library-test-stores.mjs'

const visitor = { kind: 'visitor', userId: null, scopes: [] }
const app = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')

const ART = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#123456"/></svg>'
const EVIL = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><script>alert(1)</script><rect width="5" height="5"/></svg>'
const FACTS = [
  { id: 'f-a', text: 'A web fact', display: '1', value: 1, source: { kind: 'url', ref: 'https://example.org/report', title: 'Example report' }, status: 'sourced' },
  { id: 'f-b', text: 'The same page again', display: '2', value: 2, source: { kind: 'url', ref: 'https://example.org/report', title: 'Example report' }, status: 'sourced' },
  { id: 'f-c', text: 'From a book', display: '3', value: 3, source: { kind: 'document', title: 'A Field Guide' }, status: 'sourced' },
  { id: 'f-d', text: 'Someone said so', display: '4', value: 4, source: { kind: 'person', ref: 'Jane Private', title: 'Jane Private' }, status: 'sourced' },
  { id: 'f-e', text: 'Not a web address', display: '5', value: 5, source: { kind: 'url', ref: 'javascript:alert(1)', title: 'Bad' }, status: 'sourced' },
  { id: 'f-f', text: 'A slate of the author', display: '6', value: 6, source: { kind: 'slate', title: 'Team numbers' }, status: 'sourced' },
]
// a record as the compiler writes it (what infographics.create stores), so it checks (model.mjs checkRecord)
const COMPILED = compile(REMOTE_WORK, { styleId: 'editorial', layout: 'stack', frame: 'portrait', engine: installedSupport(), seed: 1 }).record
const record = () => structuredClone(COMPILED)

async function setup(t, { library = {} } = {}) {
  const world = makeExecWorld({ library: { infographics: () => true, ...library } })
  t.after(() => world.close())
  await world.libraryReady
  world.slates.push({ _id: 'slate-ig', shareId: 'remote', userId: 'owner', lastSaved: 1000, options: { name: 'State of Remote Work', description: '', infographic: record() },
    nodes: [
      { options: { id: 'ig-model--stat-0', text: '62%', xPos: 0, yPos: 0, width: 200, height: 120 }, relationships: { associations: [] } },
      { options: { id: 'ig-art', text: '', xPos: 0, yPos: 200, width: 100, height: 100, svgContent: ART, artwork: { fit: 'contain' } }, relationships: { associations: [] } },
    ] })
  world.users.docs.push({ _id: 'guest1', isAnonymous: true }, { _id: 'ana', name: 'Ana', emails: [{ address: 'ana@example.org', verified: true }] })
  const person = (userId) => principalFromUser(world.users.docs.find((user) => user._id === userId), API_TOKEN_SCOPES)
  const run = (principal, id, input) => world.registry.run(principal, id, input, { confirmed: true }).then((result) => result.body)
  return { world, person, run }
}

// Restated (owner 2026-12-06): an infographic is published at once (link only in review when it misses a check, then an
// administrator approves it into the library).
async function publishRemote(env) {
  const sent = await env.run(env.person('owner'), 'library.submit', { kind: 'slate', shareId: 'remote', summary: 'Most knowledge workers are hybrid now', category: 'make' })
  const { itemId } = sent
  if (sent.listing?.state === 'in_review') {
    await env.run(env.person('admin'), 'library.review.open', { itemId })
    await env.run(env.person('admin'), 'library.review.approve', { itemId })
  }
  // the package catalog shares it once an administrator indexed it, as a person's course
  await env.run(env.person('admin'), 'library.review.feature', { itemId, action: 'index' })
  return itemId
}

test('the library holds infographics everywhere unless the operator turns it off; making them still needs its own switch', () => {
  assert.equal(libraryInfographicsOn({}, {}), true, 'on by default: a self-hosted server lists, opens and copies them')
  assert.equal(libraryInfographicsOn({}, undefined), true)
  for (const off of ['0', 'false', 'off', ' OFF ']) assert.equal(libraryInfographicsOn({ SLATEBOX_LIBRARY_INFOGRAPHICS: off }, {}), false)
  assert.equal(libraryInfographicsOn({}, { library: { infographics: false } }), false)
  assert.equal(infographicsOn({}, {}), false, 'making one stays off by default')
  // the server wires the library to the library switch, never to the generation one
  const wiring = app('server/library/meteor.js')
  assert.match(wiring, /infographics: libraryInfographicsHere,/)
  assert.match(wiring, /Meteor\.settings\.public\.libraryInfographics = \{ on: libraryInfographicsOn\(process\.env, Meteor\.settings\) \}/)
  assert.match(app('server/startup.js'), /infographicsOn: libraryInfographicsHere\(\)/)
  assert.match(app('imports/ui/components/slate/SlateSharing.jsx'), /publishKindFor\(ownSlate, libraryInfographicsHere\(\)\)/)
})

// Restated for native slates (spec §12): /infographics is the library filtered to the infographic format, keeping a
// search or topic of the person's own inside it (review 2026-12-07: ?q=okr listed every kind before).
test('/infographics is the library filtered to infographic slates, keeping a search or topic; /i/<slug> is a short link to an item', () => {
  assert.equal(infographicsPath(''), '/library?format=infographic')
  assert.equal(infographicsPath('q=okr&category=track'), '/library?q=okr&category=track&format=infographic')
  assert.equal(infographicsPath('?kind=slate&q=mcp'), '/library?q=mcp&format=infographic', 'always the infographic slates, of no one kind')
  // an empty list where infographics are only held (a self-hosted server with making off) says where to get them
  assert.equal(emptyTabText({ format: 'infographic' }, { making: false }), 'Get infographics from the Slatebox library, or publish one you copied.')
  assert.equal(emptyTabText({ format: 'infographic' }), 'Make an infographic in Ask Slatebox, then publish it here.')
  assert.match(app('imports/ui/pages/Library.jsx'), /emptyTabText\(filters, \{ making: infographicsHere\(\) \}\)/)
  // the button matches the words: Ask Slatebox only where infographics are made; a self-hosted server that only holds them links to Get more
  assert.match(app('imports/ui/pages/Library.jsx'), /filters\.format === 'infographic' && !filters\.q\)\) && infographicsHere\(\)\s*\? <Button component=\{RouterLink\} to="\/new"/)
  assert.match(app('imports/ui/pages/Library.jsx'), /selfHostedServer\(Meteor\.settings\)\s*\? <Button component=\{RouterLink\} to="\/library\/more"[^>]*data-library-empty-more/)
  const routes = app('imports/ui/SBRoutes.jsx')
  assert.match(routes, /<Route path="\/infographics" element={<InfographicsCatalog \/>} \/>/)
  assert.match(routes, /<Route path="\/i\/:slug" element={<CourseShortLink \/>} \/>/)
  // the server answers /i/<slug> with a 301 to the item page, as /c/<slug>
  const handlers = new Map()
  mountCourseRoutes({ get: (path, handler) => handlers.set(path, handler) }, { og: { picture: async () => null } })
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v }, redirect(code, to) { this.out = [code, to]; return this } }
  handlers.get('/i/:slug')({ params: { slug: 'how-mcp-works' }, originalUrl: '/i/how-mcp-works?ref=x' }, res)
  assert.deepEqual(res.out, [301, '/library/how-mcp-works?ref=x'])
  // the head of /infographics: words for a share preview, and the library as its canonical address: the app sends it there (search indexing 2026-12-21)
  const head = infographicsIndexHead({ appOrigin: 'https://app.slatebox.com/' })
  assert.match(head, /<meta property="og:title" content="Infographics · Slatebox library">/)
  assert.match(head, /<link rel="canonical" href="https:\/\/app\.slatebox\.com\/library">/)
  assert.match(app('server/startup.js'), /pathname === '\/infographics' && libraryInfographicsHere\(\)/)
})

test('an infographic\'s public sources: web addresses and document titles, once each, never a person\'s name or a script address', () => {
  const sources = publicSources({ v: 1, content: { facts: FACTS } })
  assert.deepEqual(sources, [
    { kind: 'url', title: 'Example report', url: 'https://example.org/report' },
    { kind: 'document', title: 'A Field Guide' },
    { kind: 'slate', title: 'Team numbers' },
  ])
  assert.equal(webAddress('javascript:alert(1)'), null)
  assert.equal(webAddress('https://example.org/x'), 'https://example.org/x')
  assert.deepEqual(publicSources(null), [])
  // the item page lists them (read from the slate's provenance, librarySlateModel.mjs itemSources), links out with rel
  // nofollow, and offers the slate's full view (native slates: the live slate, not a full-size picture)
  const page = app('imports/ui/pages/LibraryItem.jsx')
  const model = app('imports/ui/components/library/librarySlateModel.mjs')
  assert.match(model, /content\?\.slate\?\.options\?\.infographic/)
  assert.match(model, /publicSources\(facts\)/)
  assert.match(page, /itemSources\(content\)/)
  assert.match(page, /data-infographic-sources=""/)
  assert.match(page, /rel="noopener noreferrer nofollow"/)
  assert.match(page, /fullViewPath\(/)
})

test('an infographic slate\'s item page: its share picture, CreativeWork structured data citing its sources, whatever the generation switch says', () => {
  const item = { _id: 'i1', slug: 'state-of-remote-work-i1', kind: 'slate', format: 'infographic', status: 'published', origin: 'user', title: 'State of Remote Work', summary: 'Most are hybrid', authorName: 'Ada', publishedAt: new Date('2026-12-05T00:00:00Z'), publishedVersion: 2, license: 'CC-BY-SA-4.0' }
  const sources = publicSources({ content: { facts: FACTS } })
  const head = libraryItemHead(item, { appOrigin: 'https://app.slatebox.com', siteOrigin: 'https://slatebox.com', infographicsOn: true, sources })
  assert.match(head, /<meta property="og:image" content="https:\/\/app\.slatebox\.com\/library\/state-of-remote-work-i1\/og\.png\?v=2">/)
  assert.match(head, /<meta name="twitter:card" content="summary_large_image">/)
  assert.match(head, /<link rel="canonical" href="https:\/\/app\.slatebox\.com\/library\/state-of-remote-work-i1">/)
  const ld = JSON.parse(head.match(/<script type="application\/ld\+json">(.*)<\/script>/)[1])
  assert.equal(ld['@type'], 'CreativeWork')
  assert.equal(ld.license, 'https://creativecommons.org/licenses/by-sa/4.0/')
  assert.deepEqual(ld.author, { '@type': 'Person', name: 'Ada' })
  assert.deepEqual(ld.citation, [{ '@type': 'CreativeWork', name: 'Example report', url: 'https://example.org/report' }, 'A Field Guide', 'Team numbers'])
  assert.ok(!head.includes('Jane Private'), 'a person source is never in the page head')
  assert.match(libraryItemHead(item, { appOrigin: 'https://app.slatebox.com', siteOrigin: null, infographicsOn: false, sources }), /og\.png/, 'the switch never hides a slate')
  // a built-in one is Slatebox's
  assert.deepEqual(JSON.parse(infographicHead({ ...item, origin: 'builtin' }, { appOrigin: 'https://x' }).match(/ld\+json">(.*)<\/script>/)[1]).author.name, 'Slatebox')
  // a title cannot break out of the structured data
  assert.ok(!infographicHead({ ...item, title: '</script><script>x()' }, { appOrigin: 'https://x' }).includes('</script><script>x()'))
})

test('a built-in share picture loads the pinned artwork and labels through the version projection', async () => {
  const slug = 'how-mcp-works'
  const { slate } = infographicShowcaseContent(LIBRARY_INFOGRAPHICS.find(entry => entry.slug === slug), applyPlanToJSON)
  const item = { _id: slug, title: 'How MCP works', origin: 'builtin', pinnedVersion: 3, publishedVersion: 4 }
  const og = createInfographicOg({
    items: { findOne: async () => item },
    versions: { async findOne(query, { projection }) {
      assert.deepEqual(query, { itemId: slug, n: 3 })
      const projected = {}
      if (projection['content.slate.options.infographic']) projected.options = slate.options
      if (projection['content.slate.nodes.options']) projected.nodes = slate.nodes.map(({ options }) => ({ options }))
      return { content: { slate: projected } }
    } },
    faces: {},
    render: async svg => svg,
  })
  const result = await og.picture(slug)
  assert.ok(ogCard(item, slate).plate?.length)
  assert.equal(result.png, infographicOgSvg(ogCard(item, slate), { faces: {} }))
})

test('the share picture: the infographic\'s cover in its theme\'s colors with its hero scene, title and sources, once per version, none where the library has no infographics', async () => {
  const rec = record()
  const card = ogCard({ title: 'State of Remote Work', authorName: 'Ada', origin: 'user' }, { options: { infographic: rec } })
  assert.equal(card.title, 'State of Remote Work')
  assert.equal(card.kicker, REMOTE_WORK.kicker.toUpperCase())
  assert.equal(card.scene, 'remote-desk', 'the hero section\'s scene, or the one its words pick')
  const custom = '<svg viewBox="0 0 100 50"><rect width="77" height="35" fill="#abc567"/></svg>'
  assert.match(infographicOgSvg({ ...card, custom }), /#abc567/)
  assert.doesNotMatch(infographicOgSvg({ ...card, custom: custom.replace('</svg>', '<script/></svg>') }), /script|abc567/)
  const cited = publicSources(rec).length
  assert.equal(card.line, `${cited} source${cited === 1 ? '' : 's'} cited · by Ada`)
  assert.deepEqual(Object.keys(card.palette), ['bg', 'bg2', 'ink', 'muted', 'accent', 'accent2'])
  assert.equal(ogCard({ title: 'x' }, { options: {} }), null, 'a slate that is not an infographic has no cover')
  const mcp = infographicShowcaseContent(LIBRARY_INFOGRAPHICS.find((entry) => entry.slug === 'how-mcp-works'), applyPlanToJSON)
  const builtin = ogCard({ title: 'How MCP works', origin: 'builtin' }, mcp.slate)
  assert.deepEqual([builtin.scene, builtin.line], ['tool-protocol', '4 sources cited · by Slatebox'])
  const svg = infographicOgSvg(builtin, { faces: {} })
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="1200" height="630"/)
  assert.ok(svg.includes('How MCP works') && svg.includes('AGENTS, EXPLAINED'), 'without faces the words are plain text')
  assert.ok(!/<script|foreignObject|href="http/i.test(svg))

  // the picture is drawn from the version the item is pinned at (what the posters show), not the latest
  const items = libraryCollection([{ _id: 'i1', slug: 'remote-i1', kind: 'slate', format: 'infographic', status: 'published', publishedVersion: 2, pinnedVersion: 1, title: 'Remote', origin: 'user', authorName: 'Ada' }, { _id: 's1', slug: 'plain-s1', kind: 'slate', status: 'published', publishedVersion: 1 }])
  const later = { ...rec, provenance: { ...rec.provenance, look: { ...rec.provenance.look, styleId: 'bold-navy' } } }
  const versions = libraryCollection([
    { _id: 'i1:1', itemId: 'i1', n: 1, content: { kind: 'slate', slate: { options: { infographic: rec }, nodes: [] } } },
    { _id: 'i1:2', itemId: 'i1', n: 2, content: { kind: 'slate', slate: { options: { infographic: later }, nodes: [] } } },
  ])
  let draws = 0
  let on = true
  const og = createInfographicOg({ items, versions, faces: {}, render: async (page) => { draws += 1; return Buffer.from(page) }, on: () => on })
  const first = await og.picture('remote-i1')
  assert.match(String(first.png), /width="1200" height="630"/)
  assert.equal(String(first.png), infographicOgSvg(ogCard({ title: 'Remote', authorName: 'Ada', origin: 'user' }, { options: { infographic: rec } }), { faces: {} }), 'drawn from the pinned version')
  assert.match(first.etag, /^"ig-[0-9a-f]{24}"$/)
  await og.picture('remote-i1')
  assert.equal(draws, 1, 'kept per published version')
  assert.equal(await og.picture('plain-s1'), null, 'a slate has no infographic picture')
  on = false
  assert.equal(await og.picture('remote-i1'), null)
  // the route tries a course's picture, then an infographic's
  // a course's picture first, then an infographic's (then a presentation's, presentation-og.mjs, since 2026-12-08)
  assert.match(app('server/learn/public-catalog-meteor.js'), /picture: async \(slug\) => \(await courseOg\.picture\(slug\)\) \|\| \(await infographicOg\.picture\(slug\)\) \|\| presentationOg\.picture\(slug\)/)
})

test('the test record is one the compiler writes', () => {
  assert.ok(checkRecord(record()).ok, JSON.stringify(checkRecord(record()).errors).slice(0, 300))
})

test('an infographic slate travels as a library package: listed in the catalog, fetched, brought into a self-hosted server and copied there, its format, facts and sources kept', async (t) => {
  assert.equal(PACKAGE_KINDS.includes('infographic'), false, 'a slate package, in the infographic format')
  const cloud = await setup(t)
  const itemId = await publishRemote(cloud)
  const catalog = await cloud.run(visitor, 'packages.catalog', { kind: 'slate' })
  assert.deepEqual(catalog.items.filter((entry) => entry.id === itemId).map((entry) => [entry.kind, entry.format]), [['slate', 'infographic']])
  const pkg = await cloud.run(visitor, 'packages.get', { itemId })
  assert.deepEqual([pkg.item.kind, pkg.item.format], ['slate', 'infographic'])
  assert.deepEqual(pkg.content.slate.options.infographic.provenance.content.facts, REMOTE_WORK.facts)

  // a self-hosted server (the generation switch off)
  const here = await setup(t, { library: { infographics: () => false } })
  const made = await here.run(here.person('ana'), 'packages.import', { package: structuredClone(pkg), copy: true })
  assert.deepEqual([made.kind, made.status], ['slate', 'draft'])
  const copy = here.world.slate(made.copy.shareId)
  assert.equal(copy.userId, 'ana')
  assert.ok(readRecord(copy), 'the copy keeps its provenance')
  assert.deepEqual(copy.options.infographic.provenance.content.facts, REMOTE_WORK.facts)
  assert.equal(copy.nodes.find((node) => node.options.id === 'ig-art').options.svgContent, sanitizeArtwork(ART).svg, 'its art as the engine\'s sanitizer writes it')
  // an administrator there publishes one to everyone; then it is listed and searchable there, by its format
  const published = await here.run(here.person('admin'), 'packages.import', { package: structuredClone(pkg), publish: true })
  assert.equal(published.status, 'published')
  const found = await here.run(visitor, 'library.list', { format: 'infographic', q: 'remote' })
  assert.deepEqual(found.items.map((item) => item.id), [published.itemId])
})

test('an infographic package is checked: it must hold a record that checks, and its art is cleaned or dropped', async (t) => {
  const here = await setup(t)
  const item = { _id: 'up1', kind: 'slate', format: 'infographic', slug: 'x-up1', title: 'Remote', summary: 'Remote work', authorName: 'Ben', license: 'CC-BY-4.0' }
  const slate = { options: { name: 'Remote', infographic: record() }, nodes: [
    { options: { id: 'a', svgContent: EVIL, artwork: { fit: 'contain' } } },
    { options: { id: 'b', svgContent: ART, artwork: { fit: 'contain' } } },
    { options: { id: 'c', svgContent: '<svg><foreignObject/></svg>' } },
  ] }
  const pkg = buildPackage({ item, version: { n: 1, content: { kind: 'slate', slate } }, origin: 'https://cloud.example' })
  const made = await here.run(here.person('ana'), 'packages.import', { package: pkg, copy: true })
  const nodes = here.world.slate(made.copy.shareId).nodes
  const byId = (id) => nodes.find((node) => node.options.id === id).options
  assert.deepEqual([byId('a').svgContent, byId('a').artwork], [undefined, undefined], 'art the sanitizer refuses is dropped; the note stays')
  assert.equal(byId('b').svgContent, sanitizeArtwork(ART).svg)
  assert.equal(byId('c').svgContent, undefined, 'markup that is not artwork never comes in')
  assert.deepEqual(made.warnings, [LEFT_OUT], 'and the import says so')
  // no record, or one that does not check: refused
  const bare = buildPackage({ item: { ...item, _id: 'up2' }, version: { n: 1, content: { kind: 'slate', slate: { options: { name: 'x' }, nodes: [] } } }, origin: 'https://cloud.example' })
  await assert.rejects(here.run(here.person('ana'), 'packages.import', { package: bare }), { status: 400, code: 'invalid_package' })
  const broken = structuredClone(pkg)
  broken.source.itemId = 'up3'
  broken.content.slate.options.infographic.provenance.content.sections = 'nope'
  broken.digest = canonicalDigest(broken)
  await assert.rejects(here.run(here.person('ana'), 'packages.import', { package: broken }), { status: 400, code: 'invalid_package' })
})

test('a guest copies a public infographic slate and gets an ordinary slate of their own; anyone finds it by words', async (t) => {
  const env = await setup(t)
  const itemId = await publishRemote(env)
  const guest = env.person('guest1')
  assert.equal(guest.kind, 'guest')
  const fork = await env.run(guest, 'library.fork', { itemId })
  const copy = env.world.slate(fork.shareId)
  assert.equal(copy.userId, 'guest1')
  assert.ok(readRecord(copy))
  assert.equal((await env.run(visitor, 'library.list', { q: 'hybrid' })).items[0]?.id, itemId, 'its summary is searched')
  assert.equal((await env.run(visitor, 'library.list', { format: 'infographic', category: 'make' })).total, 1, 'and filtered by topic')
})

test('agents: the library reads name infographic slates and the format filter; the package tools take slates', () => {
  const read = app('server/actions/library-read.mjs')
  assert.match(read, /format: \{ \.\.\.formatInput/)
  const pack = app('server/actions/library-package.mjs')
  assert.match(pack, /enum: \['component', 'slate', 'presentation', 'course'\]/)
  assert.match(pack, /slates \(infographic slates among them\)/)
})

test('Slatebox\'s own infographics: every number sourced, every one compiles with no problem, seeded on previews and held from production', async () => {
  assert.ok(LIBRARY_INFOGRAPHICS.length >= 6 && LIBRARY_INFOGRAPHICS.length <= 16, 'a curated set (wave 3, 2026-12-06, brought it to 14; wave 4, 2026-12-08, to 16)')
  const slugs = new Set()
  for (const entry of LIBRARY_INFOGRAPHICS) {
    assert.ok(!slugs.has(entry.slug)) && slugs.add(entry.slug)
    assert.match(entry.slug, /^[a-z0-9-]{3,80}$/)
    assert.ok(checkContent(entry.content).ok, entry.slug + ' ' + JSON.stringify(checkContent(entry.content).errors))
    for (const fact of entry.content.facts) {
      assert.ok(['url', 'document'].includes(fact.source.kind), `${entry.slug} ${fact.id} cites a page or a document`)
      if (fact.source.kind === 'url') assert.match(fact.source.ref, /^https:\/\//)
      assert.equal(fact.status, 'sourced')
    }
    assert.ok(entry.content.sections.some((section) => section.kind === 'footer' && section.data.sources === true), `${entry.slug} prints its sources`)
    const content = infographicShowcaseContent(entry, applyPlanToJSON)
    assert.ok(readRecord(content.slate), entry.slug)
    assert.ok(publicSources(content.slate.options.infographic).length >= 1, entry.slug)
  }
  assert.equal(seededLibraryInfographics('test').length, LIBRARY_INFOGRAPHICS.length)
  assert.equal(seededLibraryInfographics('production').length, LIBRARY_INFOGRAPHICS.length - HELD_LIBRARY_INFOGRAPHICS.size)
  assert.equal(seededLibraryInfographics('selfhost').length, seededLibraryInfographics('production').length)

  const items = libraryCollection()
  const versions = libraryCollection()
  const events = libraryCollection()
  let n = 0
  const deps = { items, versions, events, newId: () => 'e' + (++n), apply: applyPlanToJSON, now: () => Date.parse('2026-12-06T00:00:00Z') }
  const made = await seedInfographicShowcase({ ...deps, env: 'test' })
  assert.equal(made.created.length, LIBRARY_INFOGRAPHICS.length)
  const one = await items.findOne({ _id: INFOGRAPHIC_SHOWCASE_PREFIX + 'how-mcp-works' })
  assert.deepEqual([one.kind, one.format, one.origin, one.status, one.license, one.authorName, one.pinnedVersion], ['slate', 'infographic', 'builtin', 'published', 'CC-BY-4.0', 'Slatebox', 1])
  assert.ok(one.synonyms.includes('infographic'), 'search still finds "infographic"')
  assert.ok(one.attribution.sources.some((source) => source.url?.startsWith('https://modelcontextprotocol.io/')))
  const again = await seedInfographicShowcase({ ...deps, env: 'test' })
  assert.equal(again.unchanged.length, LIBRARY_INFOGRAPHICS.length, 'idempotent')
  // production holds them back: one published on a preview build is unpublished there, never deleted
  const held = await seedInfographicShowcase({ ...deps, env: 'production' })
  assert.equal(held.unpublished.length, HELD_LIBRARY_INFOGRAPHICS.size)
  assert.equal(await items.countDocuments({ format: 'infographic', status: 'published' }), LIBRARY_INFOGRAPHICS.length - HELD_LIBRARY_INFOGRAPHICS.size)
  assert.equal(await items.countDocuments({ format: 'infographic' }), LIBRARY_INFOGRAPHICS.length)
  // where the library holds none, none is seeded
  const off = await seedInfographicShowcase({ items: libraryCollection(), versions: libraryCollection(), events: libraryCollection(), newId: () => 'x', apply: applyPlanToJSON, env: 'test', on: () => false })
  assert.equal(off.created.length, 0)
  assert.match(app('server/startup.js'), /await seedLibraryInfographics\(\)/)
})

test('Slatebox\'s own infographics read as Slatebox writes (agent, not AI), and their heroes fit their topic and vary', () => {
  // what a reader sees: kicker, title, subtitle, headings, labels, notes, cells (tags and cited titles are search words and quotes)
  const shown = (content) => {
    const out = [content.kicker, content.title, content.subtitle]
    const walk = (value, key) => {
      if (typeof value === 'string') {
        if (['label', 'note', 'heading', 'text', 'when'].includes(key)) out.push(value)
        return
      }
      if (Array.isArray(value)) return value.forEach((one) => walk(one, key))
      if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) walk(v, k)
    }
    walk(content.sections)
    return out.filter(Boolean)
  }
  for (const entry of LIBRARY_INFOGRAPHICS) {
    for (const words of shown(entry.content)) assert.doesNotMatch(words, /\bAI\b/, `${entry.slug}: "${words}"`)
  }
  // the wind farm once stood for color contrast: a hero is about its topic, and no scene heads more than two of them
  const hero = (entry) => entry.content.sections.find((section) => section.kind === 'hero')?.data?.sceneId
  assert.notEqual(hero(LIBRARY_INFOGRAPHICS.find((entry) => entry.slug === 'wcag-color-contrast-at-a-glance')), 'clean-energy')
  const counts = {}
  for (const entry of LIBRARY_INFOGRAPHICS) {
    const record = readRecord(infographicShowcaseContent(entry, applyPlanToJSON).slate)
    const scene = hero(entry) || record?.provenance?.content?.sections?.find((section) => section.kind === 'hero')?.data?.sceneId || ogCard({ title: entry.title, origin: 'builtin' }, infographicShowcaseContent(entry, applyPlanToJSON).slate).scene
    counts[scene] = (counts[scene] || 0) + 1
  }
  for (const [scene, count] of Object.entries(counts)) assert.ok(count <= 2, `${scene} heads ${count} built-in infographics`)
})
