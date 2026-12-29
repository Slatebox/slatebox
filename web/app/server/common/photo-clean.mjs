// A photo from someone's phone, made safe to store and show (slates.addPhoto): turned upright by its
// EXIF orientation, shrunk to fit 2560 pixels, and written again from its bare pixels as JPEG
// (quality 85), or PNG when it has see-through parts. Nothing the sent file carried is copied over,
// so the stored copy has no EXIF (its GPS location included), XMP, IPTC, ICC or PNG text chunk.
//
// Only a JPEG, PNG or WebP by its first bytes is decoded: anything else (a GIF, an SVG, which sharp
// would otherwise draw with no time limit, a PDF, a HEIC) is refused before it is read. A picture in an
// imported diagram (diagram-import/pictures.mjs) may also be a GIF: its first frame is written again
// as every photo is, so no animation or comment it carried is kept.
// MIT, runs without Meteor (scripts/photo-notes.test.mjs).
import { Buffer } from 'node:buffer'
import { drawPicture } from './picture-worker.mjs'
import { isRasterImage } from './upload-kinds.mjs'

export const PHOTO_CLEAN_LIMITS = Object.freeze({
  // The bytes a photo may be, as sent (before it is cleaned).
  maxBytes: 8 * 1024 * 1024,
  // sharp refuses a picture of more pixels than this before decoding it (a small file can claim a huge size).
  maxPixels: 40_000_000,
  // The longer side of the stored copy.
  maxSide: 2560,
  jpegQuality: 85,
})

export class PhotoRefused extends Error {
  constructor(status, code, message) {
    super(message)
    this.name = 'PhotoRefused'
    this.status = status
    this.code = code
  }
}

export const PHOTO_FAILED_TEXT = "That didn't work this time. Try again."
export const PHOTO_TYPE_TEXT = 'Send a JPEG, PNG or WebP photo.'

const isJpeg = (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff
const isPng = (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
const isWebp = (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP'
const isGif = (b) => /^GIF8[79]a$/.test(b.subarray(0, 6).toString('latin1'))

/** The kind of photo the bytes are, by their first bytes: 'jpeg', 'png', 'webp', or null. */
export function photoKind(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 12) return null
  if (isJpeg(bytes)) return 'jpeg'
  if (isPng(bytes)) return 'png'
  if (isWebp(bytes)) return 'webp'
  return null
}

// A photo's kind, or 'gif' (for a caller that takes GIFs too).
const kindOf = (bytes) => photoKind(bytes) ?? (Buffer.isBuffer(bytes) && bytes.length >= 12 && isGif(bytes) ? 'gif' : null)

/** The kinds a phone's photo may be; an imported diagram's picture may also be a GIF. */
export const PHOTO_KINDS = Object.freeze(['jpeg', 'png', 'webp'])

/**
 * The photo, cleaned: { bytes, width, height, type, ext }. Refuses (PhotoRefused) bytes that are too
 * large (413), not a JPEG, PNG or WebP (415), or not readable as one (415). 503 when that says nothing about the photo:
 * too many are waiting, or reading it went wrong. who: the person it is for (picture-turns.mjs).
 */
export async function cleanPhoto(bytes, { limits = PHOTO_CLEAN_LIMITS, kinds = PHOTO_KINDS, who } = {}) {
  if (!Buffer.isBuffer(bytes) || !bytes.length) throw new PhotoRefused(400, 'invalid_request', 'No photo was sent.')
  if (bytes.length > limits.maxBytes) throw new PhotoRefused(413, 'photo_too_large', `Photos must be under ${limits.maxBytes / 1024 / 1024} MB.`)
  // A raster image by its first bytes (the rule every sharp caller keeps), and of the three kinds a photo may be.
  if (!isRasterImage(bytes) || !kinds.includes(kindOf(bytes))) throw new PhotoRefused(415, 'unsupported_photo', PHOTO_TYPE_TEXT)
  try {
    // Decoded in a process of its own, one at a time on this server (picture-worker.mjs), its pixels counted by its
    // header first. A damaged file (since sharp 0.35's libpng, also a PNG with a wrong chunk CRC) is refused with 415, not
    // cleaned from pixels only half read. Decided 2026-11-30; the camera sends files the browser encoded itself
    // (scripts/photo-notes.test.mjs pins this). as 'photo': upright by its EXIF orientation, then written again from its
    // bare pixels, so nothing the sent file carried reaches the stored copy, a PNG's text chunks (a title, an author, an
    // ImageMagick "Raw profile type exif" with a GPS location) included.
    const out = await drawPicture(bytes, { who, maxPixels: limits.maxPixels, upright: true, maxSide: limits.maxSide, as: 'photo', quality: limits.jpegQuality })
    const png = out.format === 'png'
    return { bytes: out.data, width: out.width, height: out.height, type: png ? 'image/png' : 'image/jpeg', ext: png ? 'png' : 'jpg' }
  } catch (error) {
    if (error?.code === 'busy') throw Object.assign(new PhotoRefused(503, 'busy', 'Too many photos are being added right now. Try again shortly.'), { noRoom: !!error.noRoom })
    if (error?.code === 'too-many-pixels') throw new PhotoRefused(413, 'photo_too_large', error.stored ? 'That photo has too many pixels to read the way it is stored. Send a smaller one.' : 'That photo has too many pixels. Send one under 40 megapixels.')
    if (error?.code !== 'unreadable') throw new PhotoRefused(503, 'not_read', PHOTO_FAILED_TEXT)
    throw new PhotoRefused(415, 'unsupported_photo', `That photo could not be read. ${PHOTO_TYPE_TEXT}`)
  }
}
