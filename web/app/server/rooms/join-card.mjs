// Join by phone, the join card's QR picture: the room's QR link drawn as a PNG on the server, from the same
// encoder the app's qrSvg uses (imports/api/common/qrcode.mjs, vendored uqr), so it is stored in the app's file
// store and placed as a photo note (slateboxjs/operations photo: an https address or /files/..., never a data:
// address). The PNG is written here from the QR's modules (zlib, no image library): no SVG is parsed, no picture
// is decoded, nothing outside is read.
// No Meteor here (scripts/rooms-join-card.test.mjs).
import { Buffer } from 'node:buffer'
import { crc32, deflateSync } from 'node:zlib'
import { encode } from '../../imports/api/common/qrcode.mjs'

// Pixels per module; 4 modules of white around it (the quiet zone scanners need).
export const QR_SCALE = 8
export const QR_BORDER = 4

/** The QR code of `link` as a PNG. → { bytes, width, height, type, ext, modules }. */
export async function qrPng(link, { scale = QR_SCALE, border = QR_BORDER } = {}) {
  if (typeof link !== 'string' || !/^https?:\/\//.test(link)) throw new TypeError('qrPng needs an http(s) link')
  const { data, size } = encode(link, { ecc: 'M', border })
  const side = size * scale
  // One scanline per pixel row: a filter byte (0, none), then one grey byte per pixel.
  const row = side + 1
  const pixels = Buffer.alloc(row * side, 255)
  for (let y = 0; y < side; y += 1) {
    pixels[y * row] = 0
    const line = data[Math.floor(y / scale)]
    for (let x = 0; x < size; x += 1) if (line[x]) pixels.fill(0, y * row + 1 + x * scale, y * row + 1 + (x + 1) * scale)
  }
  const bytes = png(side, side, deflateSync(pixels, { level: 9 }))
  return { bytes, width: side, height: side, type: 'image/png', ext: 'png', modules: size }
}

function chunk(type, body) {
  const head = Buffer.alloc(8)
  head.writeUInt32BE(body.length, 0)
  head.write(type, 4, 'latin1')
  const sum = Buffer.alloc(4)
  sum.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])) >>> 0, 0) // eslint-disable-line no-bitwise
  return Buffer.concat([head, body, sum])
}

/** A greyscale 8-bit PNG of width × height from its deflated scanlines. */
function png(width, height, deflated) {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header.writeUInt8(8, 8) // bit depth
  header.writeUInt8(0, 9) // greyscale
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', deflated), chunk('IEND', Buffer.alloc(0))])
}

/** The link people type, without the QR's secret: https://host/j/K7Q4MZ. */
export const shortLinkOf = (link) => String(link || '').split('#')[0]
