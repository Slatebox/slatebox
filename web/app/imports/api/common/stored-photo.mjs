// A picture this app keeps, by its own address on this app: /stored-photo?of=<its address>. Where files are kept in a
// bucket on another address (files.slatebox.com), a browser shows a picture from there but may not read its pixels, and
// an export has to read them. The server (server/media/stored-photo.mjs) hands over the same bytes the picture's public
// address gives anyone. Shared by the page and the server. MIT, pure.

export const STORED_PHOTO_PATH = '/stored-photo'
/** On a 503: 'moving' when somebody of the same address was let in lately, so it is worth waiting in line again. */
export const LINE_HEADER = 'Slatebox-Line'

const ID = '[A-Za-z0-9]{17}'
// The pictures a note can show (server/common/upload-removal.mjs names the first two): a person's upload or the agent's
// picture for them, a picture a presentation copied in, a video's poster. Never a PDF or a text file, never an SVG (an
// uploaded SVG is stored as a PNG), never a slate's own export.
const KEY = `(?:\\d{4}/\\d{2}/\\d{2}/(?:u|ai)_${ID}_${ID}|\\d{4}/\\d{2}/presentation_${ID}_${ID}|media-posters/(?:youtube|vimeo|loom)/[A-Za-z0-9_-]{1,100})\\.(?:png|jpg|gif|webp|img)`
const WHOLE = new RegExp(`^${KEY}$`)
const AT_END = new RegExp(`/${KEY}$`)

// The names of before December 2026: <the file's own name>_<milliseconds>.<whatever followed its first dot>, at the top of
// the bucket until April 2025 and in a folder of its day after that. "Screenshot 2025-05-02 at 10.31.22 AM.png" is there as
// 2025/05/02/Screenshot_2025-05-02_at_10_1746196282000.31. The agent's pictures were named after their slate the same way.
// Only what could have been given then: the time within those years, and the folder its own day (a slate's own exported
// PNG of those years reads the same; its address gives it to anyone too). What the file is, is told by its bytes.
const OLD = /^(?:(\d{4})\/(\d{2})\/(\d{2})\/)?[^/\\%?#\p{Cc}]{1,200}_(\d{13})\.(?!(?:svgz?|pdf|txt|x?html?|xml|js|json|css|zip)$)[^/\\%?#.\p{Cc}]{1,60}$/iu
const DAY = 24 * 60 * 60 * 1000
const OLD_TIMES = { top: [Date.UTC(2022, 3, 1), Date.UTC(2025, 4, 1)], dated: [Date.UTC(2025, 3, 13), Date.UTC(2026, 11, 1)] }

/** Whether a stored file's key is a picture's from before December 2026. */
export function isOldPhotoKey(key) {
  const m = typeof key === 'string' ? OLD.exec(key) : null
  if (!m) return false
  const at = Number(m[4])
  const [from, to] = m[1] ? OLD_TIMES.dated : OLD_TIMES.top
  if (at < from || at >= to) return false
  // (a server's own day, wherever it runs, is within a day of UTC's)
  return !m[1] || Math.abs(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12) - at) <= 1.5 * DAY
}

/** Whether a stored file's key is a picture a note can show. */
export const isStoredPhotoKey = (key) => typeof key === 'string' && (WHOLE.test(key) || isOldPhotoKey(key))

/** The key of an old picture's address under base (where this app's files are), or null. Its name may hold any letters. */
export function oldPhotoKeyOf(address, base) {
  if (typeof address !== 'string' || address.length > 2000 || !address.startsWith(`${base}/`)) return null
  return oldKeyIn(address.slice(base.length + 1))
}
function oldKeyIn(path) {
  let key
  try { key = decodeURIComponent(path) } catch { return null }
  return isOldPhotoKey(key) ? key : null
}

/** Whether the end of an address's path is an old picture's name. */
function oldAtEnd(pathname) {
  const parts = pathname.split('/').slice(1)
  return Boolean(oldKeyIn(parts.slice(-4).join('/')) || oldKeyIn(parts.at(-1)))
}

/**
 * This app's own address for a picture kept on another address, or null when the address does not look like one of its
 * files (the server decides; it answers 404 for a look-alike on another site).
 */
export function storedPhotoAddress(address, origin) {
  let url
  try { url = new URL(address) } catch { return null }
  if (!/^https?:$/.test(url.protocol) || url.origin === origin || url.search || url.hash) return null
  if (!AT_END.test(url.pathname) && !oldAtEnd(url.pathname)) return null
  return `${origin}${STORED_PHOTO_PATH}?of=${encodeURIComponent(url.href)}`
}
