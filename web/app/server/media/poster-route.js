// /sbimages/media-posters/youtube/<id>.jpg: a course video's picture, kept in the app's cached-image collection
// (course-poster.mjs). A missing picture is a 404: the stop then shows the dark card with its play button, never black.
import { Buffer } from 'buffer'
import app from '../expressApp'
import { CachedImages } from '../../imports/api/common/models'
import { LIBRARY_COURSES, WALKED_LIBRARY_VERSIONS } from '../../imports/api/common/learn/library-courses/index.mjs'
import { POSTER_ROUTE, courseVideoIds, createPosterServer, posterHeaders, posterIdOf } from './course-poster.mjs'

// Only a library course's pictures go in the database; any other video's is held in memory (course-poster.mjs).
const LIBRARY_VIDEOS = courseVideoIds([LIBRARY_COURSES, Object.values(WALKED_LIBRARY_VERSIONS)])

/** A video's picture by its id: { bytes, contentType } or null (the route below, and an export that shows one). */
export const coursePoster = createPosterServer({
  keep: (id) => LIBRARY_VIDEOS.has(id),
  async read(key) {
    const image = await CachedImages.findOneAsync({ url: key }, { fields: { bytes: 1, contentType: 1 } })
    const bytes = image?.bytes && Buffer.from(image.bytes.buffer ?? image.bytes)
    return bytes?.length && image.contentType === 'image/jpeg' ? { bytes, contentType: image.contentType } : null
  },
  async store({ key, body, contentType }) {
    await CachedImages.upsertAsync({ url: key }, { $set: { url: key, bytes: body, contentType, created: Date.now() } })
  },
})

app.get(POSTER_ROUTE, async (req, res) => {
  const id = posterIdOf(req.params.file)
  if (!id) return res.status(404).end()
  try {
    const poster = await coursePoster(id)
    if (!poster) return res.status(404).set('Cache-Control', 'public, max-age=600').end()
    res.writeHead(200, posterHeaders(poster.bytes))
    return res.end(poster.bytes)
  } catch (error) {
    console.error('Course poster failed', error?.message)
    return res.status(500).end()
  }
})
