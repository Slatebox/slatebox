// Revocation through a Bitstring Status List (W3C VC Bitstring Status List v1.0): each certificate
// takes one bit at a random place in a list of 131,072 (16 KiB, the spec's smallest list, so one
// certificate cannot be told from the others by where it sits); a 1 means revoked. The list is
// published as its own signed credential, its bits gzip-compressed and multibase base64url
// encoded ("u…"). Bit 0 is the left-most bit of the first byte.
import { gunzipSync, gzipSync } from 'node:zlib'

export const LIST_BITS = 131072
// A list takes new certificates until half its places are used, so a random free place is quick to find.
export const LIST_CAPACITY = LIST_BITS / 2

export function encodeList(revokedIndexes, size = LIST_BITS) {
  const bytes = Buffer.alloc(size / 8)
  for (const index of revokedIndexes) {
    if (!Number.isInteger(index) || index < 0 || index >= size) throw new Error(`Status index ${index} is outside the list.`)
    bytes[index >> 3] |= 0x80 >> (index & 7)
  }
  return 'u' + gzipSync(bytes).toString('base64url')
}

export function decodeList(encodedList) {
  if (typeof encodedList !== 'string' || !encodedList.startsWith('u')) throw new Error('The status list is not multibase base64url.')
  // A list unpacks to 16 KiB; anything far larger is not a list (and not worth unpacking).
  return gunzipSync(Buffer.from(encodedList.slice(1), 'base64url'), { maxOutputLength: 4 * 1024 * 1024 })
}

export const bitAt = (bytes, index) => Boolean(bytes[index >> 3] & (0x80 >> (index & 7)))
