// A picture this app keeps, by its own address on this app: /stored-photo?of=<its address>. Where files are kept in a
// bucket on another address (files.slatebox.com), a browser shows a picture from there but may not read its pixels, and
// an export has to read them. The server (server/media/stored-photo.mjs) hands over the same bytes the picture's public
// address gives anyone. Shared by the page and the server. MIT, pure.

export const STORED_PHOTO_PATH = '/stored-photo'

const ID = '[A-Za-z0-9]{17}'
// The pictures a note can show (server/common/upload-removal.mjs names the first two): a person's upload or the agent's
// picture for them, a picture a presentation copied in, a video's poster. Never a PDF or a text file, never an SVG (an
// uploaded SVG is stored as a PNG), never a slate's own export.
const KEY = `(?:\\d{4}/\\d{2}/\\d{2}/(?:u|ai)_${ID}_${ID}|\\d{4}/\\d{2}/presentation_${ID}_${ID}|media-posters/(?:youtube|vimeo|loom)/[A-Za-z0-9_-]{1,100})\\.(?:png|jpg|gif|webp|img)`
const WHOLE = new RegExp(`^${KEY}$`)
const AT_END = new RegExp(`/${KEY}$`)

/** Whether a stored file's key is a picture a note can show. */
export const isStoredPhotoKey = (key) => typeof key === 'string' && WHOLE.test(key)

/**
 * This app's own address for a picture kept on another address, or null when the address does not look like one of its
 * files (the server decides; it answers 404 for a look-alike on another site).
 */
export function storedPhotoAddress(address, origin) {
  let url
  try { url = new URL(address) } catch { return null }
  if (!/^https?:$/.test(url.protocol) || url.origin === origin || url.search || url.hash || !AT_END.test(url.pathname)) return null
  return `${origin}${STORED_PHOTO_PATH}?of=${encodeURIComponent(url.href)}`
}
