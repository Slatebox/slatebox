// A public course's share picture (Slatebox Learn, public courses u10): GET /library/<slug>/og.png, 1200 by 630, drawn
// from the course card in the app's self-hosted faces (as paths) over its palette and kit scene, kept per version, and
// the short share link /c/<slug> (a 301 to /library/<slug>).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { existsSync } from 'node:fs'
import { SCENES } from '../web/app/imports/api/common/infographics/kit/index.mjs'
import { courseOgSvg, createCourseOg, factsLine, loadFaces, measure, mountCourseRoutes, OG_SIZE, svgTag, wrapTitle } from '../web/app/server/learn/course-og.mjs'
import { renderSvgToPng } from '../web/app/server/common/render-svg.mjs'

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
      await route.handler({ params, originalUrl: url, headers }, res)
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
  assert.match(ok.headers['cache-control'], /public, max-age=3600/)
  assert.equal((await app.call('/library/black-holes/og.png', '/library/black-holes/og.png', { 'if-none-match': '"abc"' })).statusCode, 304)
  assert.equal((await app.call('/library/nothing/og.png')).statusCode, 404)
  assert.equal((await app.call('/library/black-holes/og.png')).statusCode, 429, 'past the per-address budget')
  const app2 = fakeApp()
  mountCourseRoutes(app2, { og: { picture: async () => { throw Object.assign(new Error('busy'), { code: 'busy' }) } }, log: () => {} })
  assert.equal((await app2.call('/library/black-holes/og.png')).statusCode, 503)
  assert.equal((await app2.call('/library/Bad_Slug/og.png')).statusCode, 404)
  const short = await app2.call('/c/black-holes', '/c/black-holes?ref=share')
  assert.deepEqual([short.statusCode, short.location], [301, '/library/black-holes?ref=share'])
  assert.equal((await app2.call('/c/..')).statusCode, 404)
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
