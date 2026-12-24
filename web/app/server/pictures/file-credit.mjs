// A found picture's credit written into the stored file itself (EXIF: what it is, who made it, its license and the page it
// came from), so the license goes wherever the file goes: a background, a presentation, a downloaded slate, a print shop.
// The words are this server's own (search.mjs creditOf); nothing the source's file carried is kept (photo-clean.mjs).
import { Buffer } from 'node:buffer'
import { crc32 } from 'node:zlib'
import { isRasterImage } from '../common/upload-kinds.mjs'
import { creditLine } from '../../imports/api/common/picture-credit.mjs'

// EXIF text is plain ASCII: accents are folded, anything else is a question mark.
const ascii = (value) => String(value ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]+/g, '?').trim().slice(0, 400)

// The words of a credit as an EXIF block (TIFF, little-endian): one directory of text entries, each four bytes in place or an offset.
const TAGS = [[0x010e, (credit) => creditLine(credit)], [0x013b, (credit) => credit.by], [0x8298, (credit) => `${credit.license} ${credit.licenseUrl} ${credit.page}`]]
function exifOf(credit) {
  const entries = TAGS.map(([tag, words]) => [tag, ascii(words(credit))]).filter(([, words]) => words)
  const head = Buffer.alloc(8 + 2 + entries.length * 12 + 4)
  head.write('II*\0', 'latin1')
  head.writeUInt32LE(8, 4)
  head.writeUInt16LE(entries.length, 8)
  const texts = []
  let end = head.length
  entries.forEach(([tag, words], i) => {
    const text = Buffer.from(`${words}\0`, 'latin1')
    const at = 10 + i * 12
    head.writeUInt16LE(tag, at)
    head.writeUInt16LE(2, at + 2) // text
    head.writeUInt32LE(text.length, at + 4)
    if (text.length <= 4) { text.copy(head, at + 8); return }
    head.writeUInt32LE(end, at + 8)
    const even = text.length % 2 ? Buffer.concat([text, Buffer.alloc(1)]) : text
    texts.push(even)
    end += even.length
  })
  return Buffer.concat([head, ...texts])
}

// Where it goes: a JPEG's first segment (APP1), a PNG's second chunk, after its signature and IHDR.
function inJpeg(exif) {
  const head = Buffer.from([0xff, 0xe1, 0, 0])
  head.writeUInt16BE(2 + 6 + exif.length, 2)
  return [2, Buffer.concat([head, Buffer.from('Exif\0\0', 'latin1'), exif])]
}
function inPng(exif) {
  const size = Buffer.alloc(4), check = Buffer.alloc(4), named = Buffer.concat([Buffer.from('eXIf', 'latin1'), exif])
  size.writeUInt32BE(exif.length)
  check.writeUInt32BE(crc32(named))
  return [33, Buffer.concat([size, named, check])]
}

/** The cleaned picture (photo-clean.mjs) with its credit inside. Its pixels are neither read nor encoded again. */
export async function withFileCredit(cleaned, credit) {
  if (!isRasterImage(cleaned.bytes)) return cleaned
  const [at, part] = (cleaned.type === 'image/jpeg' ? inJpeg : inPng)(exifOf(credit))
  return { ...cleaned, bytes: Buffer.concat([cleaned.bytes.subarray(0, at), part, cleaned.bytes.subarray(at)]) }
}
