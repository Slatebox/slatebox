// A course's video stop is a lite embed (2026-12-07, the owner on gpt-from-scratch ?step=v-next-character: "this video
// seems to take a while to load?"; the stop was a dark box until a press, then black while YouTube's player started).
// The video note now carries the lecture's picture, served by this app (no request to YouTube before play), and the
// segment's end, so the button and caption name the clip's times and YouTube's player starts at 0:07:52 and stops at
// 0:22:11. Reaching the stop still records it the same way (course-bar visit), with or without a press.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import 'slateboxjs/workshops/behaviour'
import { applyPlanToJSON, mediaEmbedUrl, mediaClip, readMediaValue } from 'slateboxjs/operations'
import { GPT_FROM_SCRATCH } from '../web/app/imports/api/common/learn/library-courses/gpt-from-scratch.mjs'
import { compileCourse, slateOperations } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { coursePosterPath, courseVideoExtras } from '../web/app/imports/api/common/learn/course-layout.mjs'
import { visit } from '../web/app/imports/api/common/learn/course-bar.mjs'
import { posterAllowedFor } from '../web/app/server/media/media-lookup.mjs'
import { courseVideoIds, createPosterServer, posterHeaders, posterIdOf, posterStoreKey, POSTER_ROUTE, POSTER_SIZES } from '../web/app/server/media/course-poster.mjs'
import { LIBRARY_COURSES, WALKED_LIBRARY_VERSIONS } from '../web/app/imports/api/common/learn/library-courses/index.mjs'

const ID = 'kCc8FmEb1nY'
const POSTER = `/sbimages/media-posters/youtube/${ID}.jpg`
const compiled = compileCourse(GPT_FROM_SCRATCH.script, { path: GPT_FROM_SCRATCH.steps })
const STOP = 'v-next-character'
const slateOf = (id) => compiled.slates.find((s) => s.nodes.some((n) => n.id === id))
const videoNoteOf = (stopId) => compiled.slates.flatMap((s) => s.nodes).find((n) => n.media && n.id.startsWith(`${stopId}`))

test('the owner\'s stop: its video note carries the app\'s poster and the clip, start 0:07:52, end 0:22:11', () => {
  const note = videoNoteOf(STOP)
  assert.ok(note, 'the stop draws a video note')
  assert.equal(note.media.provider, 'youtube')
  assert.equal(note.media.id, ID)
  assert.equal(note.media.poster, POSTER)
  assert.equal(note.media.start, 472)
  assert.equal(note.media.end, 1331)
  assert.equal(mediaClip(note.media), '0:07:52 to 0:22:11')
})

test('every YouTube video in the course has the app\'s poster; no note names another host\'s picture', () => {
  const notes = compiled.slates.flatMap((s) => s.nodes).filter((n) => n.media)
  assert.ok(notes.length >= 7)
  for (const n of notes) {
    assert.equal(n.media.poster, coursePosterPath(n.media), n.id)
    assert.match(n.media.poster, /^\/sbimages\/media-posters\/youtube\/[A-Za-z0-9_-]{11}\.jpg$/)
    assert.ok(posterAllowedFor({})(n.media.poster), 'the poster is one the plan policy calls this app\'s own')
    assert.ok(!n.media.end || n.media.end > (n.media.start || 0))
  }
  assert.deepEqual(courseVideoExtras({ provider: 'vimeo', id: '76979871' }, {}), {}, 'other hosts: no made-up picture')
})

test('the engine draws the poster on the note (no player) and its press opens the nocookie player at the clip', () => {
  const note = videoNoteOf(STOP)
  const ops = slateOperations({ ...slateOf(note.id), nodes: [note], lines: [] })
  const json = applyPlanToJSON({ options: { name: 'probe' }, nodes: [] }, { message: 'probe', operations: ops }, { userMessage: 'probe', requireMatches: true }).slate
  const drawn = json.nodes.find((n) => n.options.id === note.id).options
  assert.equal(drawn.image, POSTER, 'the poster fills the note before any press')
  assert.equal(drawn.media.end, 1331)
  assert.ok(!JSON.stringify(json).includes('youtube-nocookie'), 'nothing names the player until a press')
  const src = new URL(mediaEmbedUrl(drawn.media, { play: true, origin: 'https://app.slatebox.com' }))
  assert.equal(src.origin, 'https://www.youtube-nocookie.com')
  assert.equal(src.pathname, `/embed/${ID}`)
  assert.equal(src.searchParams.get('autoplay'), '1')
  assert.equal(src.searchParams.get('start'), '472')
  assert.equal(src.searchParams.get('end'), '1331')
  assert.equal(readMediaValue({ url: drawn.media.url, end: 472, start: 472 }).ok, false, 'an end at the start is refused')
})

test('reaching the video stop records it exactly as before: a settle visits it, a press is not needed', () => {
  const at = compiled.tour.steps.findIndex((s) => s.id === STOP)
  assert.ok(at > 0, 'the stop is on the tour under the same id')
  const state = visit({ index: at - 1, reached: at - 1, visited: [compiled.tour.steps[at - 1].id] }, at, compiled.tour)
  assert.equal(state.index, at)
  assert.equal(state.reached, at)
  assert.ok(state.visited.includes(STOP))
  // the player and course-bar never learned about presses: nothing outside the engine's note reads a play
  for (const file of ['imports/api/common/learn/course-bar.mjs', 'imports/ui/components/presentations/livePresenter.mjs']) {
    assert.doesNotMatch(readFileSync(new URL(`../web/app/${file}`, import.meta.url), 'utf8'), /media(?:Note)?\??\.play\(/, file)
  }
})

const jpeg = (n) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(n, 7)])
function harness({ answers = {}, kept = null, keep = (id) => id === ID } = {}) {
  const asked = []
  const stored = new Map(kept ? [[posterStoreKey(ID), kept]] : [])
  const serve = createPosterServer({
    keep,
    read: async (key) => stored.get(key) || null,
    store: async ({ key, body, contentType }) => stored.set(key, { bytes: body, contentType }),
    fetch: async (url, opts) => {
      asked.push({ url, hosts: opts.allowHosts })
      const answer = answers[new URL(url).pathname.split('/').pop()]
      if (!answer) throw new Error('404')
      return { bytes: answer }
    },
    log: { warn() {} },
  })
  return { serve, asked, stored }
}

test('the app serves a video\'s picture: the largest first, the one every video has next, kept after the first ask', async () => {
  const { serve, asked, stored } = harness({ answers: { 'hqdefault.jpg': jpeg(20000) } })
  const first = await serve(ID)
  assert.equal(first.contentType, 'image/jpeg')
  assert.deepEqual(asked.map((a) => a.url), POSTER_SIZES.map((s) => `https://i.ytimg.com/vi/${ID}/${s}.jpg`))
  assert.ok(asked.every((a) => a.hosts.length === 1 && a.hosts[0] === 'i.ytimg.com'), 'only YouTube\'s picture server')
  assert.ok(stored.has(posterStoreKey(ID)))
  await serve(ID)
  assert.equal(asked.length, 2, 'kept: no second ask')
  assert.equal(posterStoreKey(ID), `media-posters/youtube/${ID}.jpg`)
  assert.equal(posterHeaders(first.bytes)['Content-Security-Policy'], "default-src 'none'; sandbox")
})

test('a grey placeholder or no picture is a 404 (the dark card), asked again only after an hour; made-up ids ask nothing', async () => {
  const { serve, asked } = harness({ answers: { 'maxresdefault.jpg': jpeg(1000) } })
  assert.equal(await serve(ID), null)
  assert.equal(await serve(ID), null)
  assert.equal(asked.length, 2, 'one try per size, then remembered as missing')
  assert.equal(await serve('../../etc/pa'), null)
  assert.equal(await serve('x'), null)
  assert.equal(asked.length, 2)
  assert.equal(posterIdOf(`${ID}.jpg`), ID)
  assert.equal(posterIdOf(`${ID}.png`), null)
  assert.equal(posterIdOf('..%2F..%2Fx.jpg'), null)
  assert.equal(POSTER_ROUTE.replace(':file', `${ID}.jpg`), POSTER)
})

test('the route is registered with the server and the poster path stays inside the engine\'s poster rule', () => {
  const main = readFileSync(new URL('../web/app/server/main.js', import.meta.url), 'utf8')
  assert.match(main, /import '\.\/media\/poster-route'/)
  assert.equal(readMediaValue({ url: `https://www.youtube.com/watch?v=${ID}`, poster: POSTER }).ok, true)
})

test('only a library course\'s pictures go in the database: any other id is held in memory, a bounded few', async () => {
  const library = courseVideoIds([LIBRARY_COURSES, Object.values(WALKED_LIBRARY_VERSIONS)])
  assert.ok(library.has(ID), 'the owner\'s lecture is a library video')
  const route = readFileSync(new URL('../web/app/server/media/poster-route.js', import.meta.url), 'utf8')
  assert.match(route, /keep: \(id\) => LIBRARY_VIDEOS\.has\(id\)/)
  const OTHER = 'aaaaaaaaaaa'
  const { serve, asked, stored } = harness({ answers: { 'maxresdefault.jpg': jpeg(30000) } })
  const first = await serve(OTHER)
  assert.equal(first.contentType, 'image/jpeg', 'a person\'s own course video still gets its picture')
  assert.equal(stored.size, 0, 'never written to the database')
  await serve(OTHER)
  assert.equal(asked.length, 1, 'held in memory: no second ask')
  for (let i = 0; i < 100; i++) await serve(`b${String(i).padStart(10, '0')}`)
  assert.equal(stored.size, 0, 'a stream of arbitrary ids writes nothing')
  await serve(ID)
  assert.ok(stored.has(posterStoreKey(ID)), 'a library video is kept')
})
