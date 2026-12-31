// A public course's share picture (Slatebox Learn, public courses u10): GET /library/<slug>/og.png, 1200 by 630, drawn
// from the course card in the app's self-hosted faces (as paths) over its palette and kit scene, kept per version, and
// the short share link /c/<slug> (a 301 to /library/<slug> for a published item; anything else, a class code, is the app's).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { existsSync } from 'node:fs'
import { SCENES } from '../web/app/imports/api/common/infographics/kit/index.mjs'
import { cachedPublished, courseOgSvg, createCourseOg, factsLine, loadFaces, measure, mountCourseRoutes, OG_SIZE, pictureKeeper, svgTag, wrapTitle } from '../web/app/server/learn/course-og.mjs'
import { renderSvgToPng, SvgRenderError } from '../web/app/server/common/render-svg.mjs'
import { classLink, newClassCode } from '../web/app/server/roster/class-codes.mjs'
import { createInfographicOg } from '../web/app/server/library/infographic-og.mjs'
import { REMOTE_WORK } from './infographic-compile-fixtures.mjs'
import { provenanceRecord } from '../web/app/imports/api/common/infographics/model.mjs'
import { createPresentationOg } from '../web/app/server/library/presentation-og.mjs'

const faces = loadFaces()
const card = (over = {}) => ({
  slug: 'black-holes', title: 'Black holes, and why nothing gets out', topicTitle: 'Science', minutes: 15, questions: 9, author: 'Ada Lovelace',
  palette: { bg: '#0a1b28', bg2: '#123a4c', ink: '#f3efe6', accent: '#5fd3c6', accent2: '#f2b84b', muted: '#b4c8d1' }, scene: 'science-lab',
  badge: { name: 'Black holes', color: '#aa3355' }, ...over,
})

test('the faces are the app\'s own (public/fonts), read from their woff2 files', () => {
  for (const role of ['display', 'text', 'strong', 'mono']) assert.ok(faces[role]?.length >= 1, role)
  assert.match(faces.display[0].familyName, /^Fraunces/)
  assert.match(faces.text[0].familyName, /^Inter/)
  assert.ok(measure(faces.display, 'Black holes', 68) > measure(faces.display, 'Black', 68))
})

test('the picture: 1200 by 630, its words drawn as paths in the course\'s faces, its scene in its palette; the same card gives the same picture', () => {
  const svg = courseOgSvg(card(), { faces })
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="1200" height="630" viewBox="0 0 1200 630">/)
  assert.deepEqual([OG_SIZE.width, OG_SIZE.height], [1200, 630])
  assert.ok(!svg.includes('<text'), 'every word is a path: the renderer needs no font')
  assert.ok(svg.includes('#0a1b28'), 'the palette')
  assert.ok(svg.includes('preserveAspectRatio="xMidYMid slice"'), 'the scene fills its side')
  assert.ok(!svg.includes('<title>'), 'the scene\'s own title is left out')
  assert.ok(svg.includes('#aa3355'), 'the badge\'s seal')
  assert.equal(courseOgSvg(card(), { faces }), svg, 'deterministic')
  assert.notEqual(courseOgSvg(card({ title: 'Tides' }), { faces }), svg)
  assert.equal(svgTag(svg), svgTag(courseOgSvg(card(), { faces })))
  // no badge: no seal; an unknown scene: the road
  assert.ok(!courseOgSvg(card({ badge: null }), { faces }).includes('#aa3355'))
  assert.ok(courseOgSvg(card({ scene: 'nope' }), { faces }).length > 1000)
  assert.equal(factsLine(card()), '15 min · 9 questions · by Ada Lovelace')
  assert.equal(factsLine(card({ questions: 1, minutes: 0 })), '1 question · by Ada Lovelace')
  // every scene in the kit draws
  for (const scene of Object.keys(SCENES)) assert.ok(courseOgSvg(card({ scene }), { faces }).includes('<svg'), scene)
})

test('with no face to read, the words are text, escaped: a title a person typed never becomes markup', () => {
  const svg = courseOgSvg(card({ title: '</svg><script>alert(1)</script>', author: '"Bob" & <Co>' }), { faces: {} })
  assert.ok(svg.includes('<text'), 'falls back to text')
  assert.ok(!svg.includes('<script>'))
  assert.ok(svg.includes('&lt;/svg&gt;&lt;script&gt;'))
  assert.ok(svg.includes('&quot;Bob&quot; &amp; &lt;Co&gt;'))
})

test('the title fits: at most 3 lines, a smaller size before it is cut, … when it still does not fit', () => {
  const short = wrapTitle(faces.display, 'Tides')
  assert.deepEqual([short.size, short.lines], [68, ['Tides']])
  const mid = wrapTitle(faces.display, 'The surprisingly long history of how people measured the height of mountains')
  assert.ok(mid.lines.length <= 3)
  for (const line of mid.lines) assert.ok(measure(faces.display, line, mid.size) <= 610 + 0.5, line)
  const huge = wrapTitle(faces.display, 'word '.repeat(80))
  assert.equal(huge.lines.length, 3)
  assert.ok(huge.lines[2].endsWith('…'))
  const accents = courseOgSvg(card({ title: 'Ångström, Łódź and Ελληνικά' }), { faces })
  assert.ok(accents.includes('<path'), 'letters outside latin come from the latin-ext face or the first face')
})

test('kept per course version: drawn once, asked twice at once draws once, a new version draws again; unknown → null', async () => {
  let versionKey = 'c1:1:0'
  const found = { card: card(), item: {}, get versionKey() { return versionKey } }
  const catalog = { forPicture: async (slug) => (slug === 'black-holes' ? found : null) }
  let draws = 0
  const og = createCourseOg({ catalog, faces, render: async (svg) => { draws += 1; await new Promise((r) => setTimeout(r, 5)); return Buffer.from(svg.slice(0, 10)) } })
  const [a, b] = await Promise.all([og.picture('black-holes'), og.picture('black-holes')])
  assert.equal(draws, 1)
  assert.equal(a, b)
  assert.match(a.etag, /^"[A-Za-z0-9_-]{22}"$/)
  await og.picture('black-holes')
  assert.equal(draws, 1, 'kept')
  versionKey = 'c1:2:0'
  await og.picture('black-holes')
  assert.equal(draws, 2, 'a new version draws again')
  assert.equal(await og.picture('nothing'), null)
})

test('a picture that cannot be made is not tried again on each request, only after a while', async () => {
  let at = 0
  let tries = 0
  let error = new Error('cannot be drawn')
  const kept = pictureKeeper({ now: () => at })
  const draw = async () => { tries += 1; await null; if (error) throw error; return 'picture' }
  await Promise.all([assert.rejects(kept('a', draw), /cannot be drawn/), assert.rejects(kept('a', draw), /cannot be drawn/)])
  await assert.rejects(kept('a', draw), /cannot be drawn/)
  assert.equal(tries, 1)
  at = 61_000
  error = Object.assign(new Error('no room'), { code: 'busy' })
  await assert.rejects(kept('a', draw), /no room/)
  at += 9_000
  await assert.rejects(kept('a', draw), /no room/)
  assert.equal(tries, 2)
  at += 2_000
  error = null
  assert.equal(await kept('a', draw), 'picture')
  assert.equal(await kept('a', draw), 'picture')
  assert.equal(tries, 3)
})

test('one that cannot be drawn is left for ten minutes; one the server had no memory for only for one', async () => {
  let at = 0
  let tries = 0
  const kept = pictureKeeper({ now: () => at })
  const cannot = async () => { tries += 1; throw new SvgRenderError('timeout', 'too long') }
  const crowded = async () => { tries += 1; throw Object.assign(new SvgRenderError('failed', 'ended'), { crowded: true }) }
  await assert.rejects(kept('slow', cannot))
  await assert.rejects(kept('crowded', crowded))
  at = 61_000
  await assert.rejects(kept('slow', cannot))
  assert.equal(tries, 2)
  await assert.rejects(kept('crowded', crowded))
  assert.equal(tries, 3)
  at = 601_000
  await assert.rejects(kept('slow', cannot))
  assert.equal(tries, 4)
})

test('the pictures of a course, an infographic and a presentation all remember one that failed', async () => {
  const row = (kind, format) => ({ _id: kind, slug: 'one', kind, format, status: 'published', origin: 'user', title: 'One', publishedVersion: 1 })
  const versions = { findOne: async () => ({ content: { slate: { nodes: [], options: { infographic: provenanceRecord({ content: structuredClone(REMOTE_WORK), look: { styleId: 'editorial', layout: 'stack', frame: 'portrait' } }) } } } }) }
  let tries = 0
  const render = async () => { tries += 1; throw new Error('cannot be drawn') }
  const all = {
    course: createCourseOg({ catalog: { forPicture: async () => ({ card: card(), versionKey: 'one' }) }, faces, render }),
    infographic: createInfographicOg({ items: { findOne: async () => row('slate', 'infographic') }, versions, faces, render }),
    presentation: createPresentationOg({ items: { findOne: async () => row('presentation') }, versions, faces, render }),
  }
  for (const [name, og] of Object.entries(all)) {
    tries = 0
    for (let i = 0; i < 3; i++) await assert.rejects(og.picture('one'), /cannot be drawn/)
    assert.equal(tries, 1, name)
  }
})

test('a title of any length is laid out from its first letters', () => {
  const wide = wrapTitle(faces.display, 'W'.repeat(100_000))
  assert.deepEqual(wide, wrapTitle(faces.display, 'W'.repeat(200)))
  assert.ok(measure(faces.display, wide.lines[0], wide.size) <= 610 + 0.5)
})

function fakeApp() {
  const routes = []
  return {
    routes,
    get: (path, handler) => routes.push({ path, handler }),
    async call(path, url = path, headers = {}) {
      const route = routes.find((r) => new RegExp('^' + r.path.replace(/:slug/, '(?<slug>[^/]+)').replace('.', '\\.') + '$').test(path))
      const params = new RegExp('^' + route.path.replace(/:slug/, '(?<slug>[^/]+)').replace('.', '\\.') + '$').exec(path).groups
      const res = {
        statusCode: 200, headers: {}, body: null, location: null,
        setHeader(k, v) { this.headers[k.toLowerCase()] = v },
        status(code) { this.statusCode = code; return this },
        type(t) { this.headers['content-type'] = t; return this },
        send(body) { this.body = body; return this },
        end() { return this },
        redirect(code, to) { this.statusCode = code; this.location = to; return this },
      }
      let passed = false
      await route.handler({ params, originalUrl: url, headers }, res, () => { passed = true })
      res.passed = passed
      return res
    },
  }
}

test('the routes: og.png answers a PNG with its ETag (304 when it matches), 404 for no such course, 429 past the budget; /c/<slug> is a 301', async () => {
  const app = fakeApp()
  const og = { picture: async (slug) => (slug === 'black-holes' ? { png: Buffer.from([137, 80, 78, 71]), etag: '"abc"' } : null) }
  let spent = 0
  mountCourseRoutes(app, { og, allowed: (_a, cost) => (spent += cost) <= 15 })
  const ok = await app.call('/library/black-holes/og.png')
  assert.deepEqual([ok.statusCode, ok.headers['content-type'], ok.headers.etag], [200, 'image/png', '"abc"'])
  assert.match(ok.headers['cache-control'], /^public, max-age=300$/)
  assert.equal((await app.call('/library/black-holes/og.png', '/library/black-holes/og.png', { 'if-none-match': '"abc"' })).statusCode, 304)
  assert.equal((await app.call('/library/nothing/og.png')).statusCode, 404)
  assert.equal((await app.call('/library/black-holes/og.png')).statusCode, 429, 'past the per-address budget')
  const app2 = fakeApp()
  mountCourseRoutes(app2, { og: { picture: async () => { throw Object.assign(new Error('busy'), { code: 'busy' }) } }, published: async (slug) => slug === 'black-holes', log: () => {} })
  assert.equal((await app2.call('/library/black-holes/og.png')).statusCode, 503)
  assert.equal((await app2.call('/library/Bad_Slug/og.png')).statusCode, 404)
  const short = await app2.call('/c/black-holes', '/c/black-holes?ref=share')
  assert.deepEqual([short.statusCode, short.location, short.passed], [301, '/library/black-holes?ref=share', false])
  // anything that is not a published item's slug goes on to the app (ClassJoin), never a 404 here
  const odd = await app2.call('/c/..')
  assert.deepEqual([odd.passed, odd.statusCode, odd.location], [true, 200, null])
})

test('/c/ is also the class link: a class code (/c/K7Q4MZ, /c/234567) and an unknown slug reach the app (next), no 404 and no 301', async () => {
  const app = fakeApp()
  const asked = []
  mountCourseRoutes(app, { og: { picture: async () => null }, published: async (slug) => { asked.push(slug); return slug === 'black-holes' }, log: () => {} })
  for (const path of ['/c/K7Q4MZ', '/c/234567', '/c/k7q4mz', '/c/no-such-course', '/c/Black-Holes']) {
    const res = await app.call(path)
    assert.deepEqual([res.passed, res.statusCode, res.location, res.body], [true, 200, null, null], path)
  }
  assert.ok(!asked.includes('K7Q4MZ') && !asked.includes('Black-Holes'), 'upper case is never a library slug: no lookup')
  // the link a class QR carries (class-codes.mjs classLink): its path, whatever code is drawn
  for (let i = 0; i < 20; i += 1) {
    const path = new URL(classLink('https://app.example', newClassCode())).pathname
    assert.equal((await app.call(path)).passed, true, path)
  }
  const course = await app.call('/c/black-holes')
  assert.deepEqual([course.statusCode, course.location, course.passed], [301, '/library/black-holes', false])
  // a lookup that fails is never a 500 on a class link
  const app2 = fakeApp()
  mountCourseRoutes(app2, { og: { picture: async () => null }, published: async () => { throw new Error('db down') }, log: () => {} })
  assert.equal((await app2.call('/c/black-holes')).passed, true)
  // with no lookup given, nothing redirects
  const app3 = fakeApp()
  mountCourseRoutes(app3, { og: { picture: async () => null } })
  assert.equal((await app3.call('/c/black-holes')).passed, true)
  // /i/ (infographics) is unchanged: a 301 for a slug, a 404 for anything else
  assert.deepEqual([(await app.call('/i/how-mcp-works')).statusCode, (await app.call('/i/Bad_Slug')).statusCode], [301, 404])
})

test('cachedPublished: one read per slug per minute, the answer kept (yes and no alike), the oldest slugs let go', async () => {
  let reads = 0
  let clock = 0
  const published = cachedPublished(async (slug) => { reads += 1; return slug === 'black-holes' ? { _id: 'x' } : null }, { ttlMs: 60_000, keep: 2, now: () => clock })
  assert.equal(await published('black-holes'), true)
  assert.equal(await published('black-holes'), true)
  assert.equal(await published('nope'), false)
  assert.equal(await published('nope'), false)
  assert.equal(reads, 2)
  clock = 61_000
  assert.equal(await published('black-holes'), true)
  assert.equal(reads, 3, 'read again after a minute')
  await published('a'); await published('b')
  assert.equal(reads, 5)
  await published('nope')
  assert.equal(reads, 6, 'let go past keep')
})

test('the app\'s own routes: /c/* is ClassJoin only; no dead /c/:slug route inside the app', async () => {
  const { readFileSync } = await import('node:fs')
  const routes = readFileSync(new URL('../web/app/imports/ui/SBRoutes.jsx', import.meta.url), 'utf8')
  const main = readFileSync(new URL('../web/app/client/main.jsx', import.meta.url), 'utf8')
  assert.doesNotMatch(routes, /path="\/c\/:slug"/)
  assert.match(main, /<Route path="\/c\/\*" element=\{<ClassJoin \/>\} \/>/)
  const meteor = readFileSync(new URL('../web/app/server/learn/public-catalog-meteor.js', import.meta.url), 'utf8')
  assert.match(meteor, /cachedPublished\(\(slug\) => LibraryItems\.rawCollection\(\)\.findOne\(\{ slug, status: 'published' \}/)
  assert.match(meteor, /mountCourseRoutes\(app, \{ og: libraryOg, published,/)
})

test('drawn with sharp: a 1200 by 630 PNG, the same bytes for the same version', { skip: !existsSync(new URL('../web/app/node_modules/sharp/package.json', import.meta.url)) && 'sharp is not installed here' }, async () => {
  const svg = courseOgSvg(card(), { faces })
  const one = await renderSvgToPng(svg, { density: 72, timeoutMs: 20000, maxInputBytes: 2 * 1024 * 1024 })
  const two = await renderSvgToPng(svg, { density: 72, timeoutMs: 20000, maxInputBytes: 2 * 1024 * 1024 })
  assert.deepEqual([one.width, one.height], [1200, 630])
  assert.deepEqual([...one.png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10])
  assert.ok(one.png.equals(two.png), 'deterministic PNG')
  assert.ok(svg.length < 2 * 1024 * 1024, 'well under the renderer\'s input cap')
})
