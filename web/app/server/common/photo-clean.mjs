// A photo from someone's phone, made safe to store and show (slates.addPhoto): turned upright by its
// EXIF orientation, shrunk to fit 2560 pixels, and written again from its bare pixels as JPEG
// (quality 85), or PNG when it has see-through parts. Nothing the sent file carried is copied over,
// so the stored copy has no EXIF (its GPS location included), XMP, IPTC, ICC or PNG text chunk.
//
// Only a JPEG, PNG or WebP by its first bytes reaches sharp: anything else (a GIF, an SVG, which sharp
// would otherwise draw with no time limit, a PDF, a HEIC) is refused before it is read. A picture in an
// imported diagram (diagram-import/pictures.mjs) may also be a GIF: its first frame is written again
// as every photo is, so no animation or comment it carried is kept.
// MIT, runs without Meteor (scripts/photo-notes.test.mjs).
import { Buffer } from 'node:buffer'
import sharp from 'sharp'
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
 * large (413), not a JPEG, PNG or WebP (415), or not readable as one (415).
 */
export async function cleanPhoto(bytes, { limits = PHOTO_CLEAN_LIMITS, kinds = PHOTO_KINDS } = {}) {
  if (!Buffer.isBuffer(bytes) || !bytes.length) throw new PhotoRefused(400, 'invalid_request', 'No photo was sent.')
  if (bytes.length > limits.maxBytes) throw new PhotoRefused(413, 'photo_too_large', 'Photos must be under 8 MB.')
  // A raster image by its first bytes (the rule every sharp caller keeps), and of the three kinds a photo may be.
  if (!isRasterImage(bytes) || !kinds.includes(kindOf(bytes))) throw new PhotoRefused(415, 'unsupported_photo', PHOTO_TYPE_TEXT)
  try {
    // failOn 'error': a damaged file (since sharp 0.35's libpng, also a PNG with a wrong chunk CRC)
    // is refused with 415, not cleaned from pixels sharp only half read. Decided 2026-11-30; the
    // camera sends files the browser encoded itself (scripts/photo-notes.test.mjs pins this).
    const source = sharp(bytes, { limitInputPixels: limits.maxPixels, failOn: 'error' })
    const { hasAlpha } = await source.metadata()
    // rotate() with no angle turns the picture upright by its EXIF orientation, then drops the tag.
    const pixels = await source
      .rotate()
      .resize({ width: limits.maxSide, height: limits.maxSide, fit: 'inside', withoutEnlargement: true })
      .toColourspace('srgb')
      .raw({ depth: 'uchar' })
      .toBuffer({ resolveWithObject: true })
    // Written again from its bare pixels: nothing the sent file carried reaches the stored copy. sharp
    // drops EXIF, XMP and IPTC on its own, but a PNG's text chunks (tEXt, zTXt, iTXt: a title, an
    // author, a comment, an ImageMagick "Raw profile type exif" with a GPS location) would pass through.
    const { width, height, channels } = pixels.info
    const fresh = sharp(pixels.data, { raw: { width, height, channels } })
    const out = hasAlpha
      ? await fresh.png({ compressionLevel: 9 }).toBuffer({ resolveWithObject: true })
      : await fresh.jpeg({ quality: limits.jpegQuality, mozjpeg: true }).toBuffer({ resolveWithObject: true })
    return {
      bytes: out.data,
      width: out.info.width,
      height: out.info.height,
      type: hasAlpha ? 'image/png' : 'image/jpeg',
      ext: hasAlpha ? 'png' : 'jpg',
    }
  } catch (error) {
    if (error instanceof PhotoRefused) throw error
    if (/pixel limit/i.test(String(error?.message))) throw new PhotoRefused(413, 'photo_too_large', 'That photo has too many pixels. Send one under 40 megapixels.')
    throw new PhotoRefused(415, 'unsupported_photo', `That photo could not be read. ${PHOTO_TYPE_TEXT}`)
  }
}
