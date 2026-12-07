// A YouTube video's picture, served by this app at /sbimages/media-posters/youtube/<id>.jpg (the path a course's video
// note names: course-layout.mjs coursePosterPath). The app fetches it once from YouTube's picture server (i.ytimg.com,
// through safeFetch: https, public addresses, that host only) and keeps it under the same key media.lookup stores a
// poster by (media-lookup.mjs posterKey), so a learner's browser asks nothing of YouTube until they press play, and the
// stop shows the lecture's picture at once instead of a dark box (2026-12-07: "this video seems to take a while to load?").
//
// Runs without Meteor: the store and the fetch are handed in (server/media/poster-route.js).
import { safeFetch } from '../common/safe-fetch.mjs'
import { sniffImage, createHourlyLimit, createMemoryCache } from './media-lookup.mjs'

export const POSTER_ROUTE = '/sbimages/media-posters/youtube/:file'
const FILE = /^([A-Za-z0-9_-]{11})\.jpg$/
// The largest picture first (1280x720, missing for some videos), then the one every video has (480x360).
export const POSTER_SIZES = Object.freeze(['maxresdefault', 'hqdefault'])
export const POSTER_LIMITS = Object.freeze({ bytes: 1024 * 1024, timeoutMs: 6000, perHour: 200, missMs: 60 * 60 * 1000 })
// YouTube answers some missing pictures with a small grey placeholder: never keep one as a poster.
const PLACEHOLDER_BYTES = 2000

/** The video id a request's file names (<11-character id>.jpg), or null. */
export const posterIdOf = (file) => FILE.exec(String(file || ''))?.[1] || null

/** The key a video's picture is kept under (media-lookup.mjs posterKey for a YouTube JPEG). */
export const posterStoreKey = (id) => `media-posters/youtube/${id}.jpg`

/**
 * read(key) -> { bytes, contentType } | null; store({ key, body, contentType }). Answers serve(id) -> { bytes,
 * contentType } | null. One fetch at a time per video; a video with no picture is not asked again for an hour; at most
 * `perHour` fetches reach YouTube in any hour (a made-up id costs nothing after that).
 */
export function createPosterServer({ read, store, fetch = safeFetch, limit = createHourlyLimit({ perHour: POSTER_LIMITS.perHour }), misses = createMemoryCache({ entries: 2000, ms: POSTER_LIMITS.missMs }), log = console } = {}) {
  const pending = new Map()
  async function load(id) {
    const key = posterStoreKey(id)
    const kept = await read(key)
    if (kept?.bytes?.length) return kept
    if (misses.get(id) || !limit.take('youtube-posters')) return null
    for (const size of POSTER_SIZES) {
      try {
        const answer = await fetch(`https://i.ytimg.com/vi/${id}/${size}.jpg`, {
          allowHosts: ['i.ytimg.com'],
          maxBytes: POSTER_LIMITS.bytes,
          timeoutMs: POSTER_LIMITS.timeoutMs,
          contentTypes: ['image/jpeg'],
          accept: 'image/jpeg',
          userAgent: 'Slatebox video poster',
        })
        const bytes = answer?.bytes
        if (!bytes || bytes.length < PLACEHOLDER_BYTES || sniffImage(bytes) !== 'image/jpeg') continue
        await store({ key, body: bytes, contentType: 'image/jpeg' })
        return { bytes, contentType: 'image/jpeg' }
      } catch (error) {
        log.warn?.('[media] course poster fetch failed', size, error?.message)
      }
    }
    misses.set(id, true)
    return null
  }
  return function serve(id) {
    if (!/^[A-Za-z0-9_-]{11}$/.test(String(id || ''))) return Promise.resolve(null)
    if (!pending.has(id)) pending.set(id, load(id).finally(() => pending.delete(id)))
    return pending.get(id)
  }
}

/** The answer's headers: a picture, never a page; cached a day by the browser, a week by a shared cache. */
export const posterHeaders = (bytes) => ({
  'Content-Type': 'image/jpeg',
  'Content-Length': bytes.length,
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'; sandbox",
  'Cache-Control': 'public, max-age=86400, s-maxage=604800',
})
