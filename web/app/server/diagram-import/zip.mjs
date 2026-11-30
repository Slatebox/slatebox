// Zip files, both ways, with node:zlib only: the evidence bundle is written as a zip, and a Visio
// file (.vsdx) is a zip of XML parts. The reader is bounded: a file past its limits (too many
// entries, too large unpacked, or packed far tighter than real XML packs) is refused, never
// unpacked into memory. What is unpacked counts against the import's budget (budget.mjs): the
// declared sizes bound the file, the budget bounds what one import actually reads.
import { deflateRawSync, inflateRawSync } from 'node:zlib'
import { inflateWithin, spendUnpacked } from './budget.mjs'

const TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

export function crc32(buffer) {
  let c = 0xffffffff
  for (let i = 0; i < buffer.length; i += 1) c = TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

export class ZipError extends Error {
  constructor(message) {
    super(message)
    this.name = 'ZipError'
  }
}

// DOS time and date for an entry (UTC, two-second steps).
function dosTime(date) {
  const d = new Date(date)
  const time = (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | Math.floor(d.getUTCSeconds() / 2)
  const day = ((Math.max(1980, d.getUTCFullYear()) - 1980) << 9) | ((d.getUTCMonth() + 1) << 5) | d.getUTCDate()
  return { time, day }
}

/**
 * A zip of these files, deflated. entries: [{ name, data: Buffer | string }]; at: the entries' time.
 * The same entries and time give the same bytes.
 */
export function writeZip(entries, { at = new Date() } = {}) {
  const { time, day } = dosTime(at)
  const locals = []
  const centrals = []
  let offset = 0
  for (const entry of entries) {
    if (!/^[A-Za-z0-9._ [\]-][A-Za-z0-9._/ [\]-]{0,200}$/.test(entry.name) || entry.name.includes('..')) throw new ZipError(`A zip entry name is plain: ${entry.name}`)
    const name = Buffer.from(entry.name, 'utf8')
    const data = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(String(entry.data), 'utf8')
    const packed = deflateRawSync(data, { level: 9 })
    const crc = crc32(data)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6) // names are UTF-8
    local.writeUInt16LE(8, 8)
    local.writeUInt16LE(time, 10)
    local.writeUInt16LE(day, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(packed.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(name.length, 26)
    local.writeUInt16LE(0, 28)
    locals.push(local, name, packed)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0x0800, 8)
    central.writeUInt16LE(8, 10)
    central.writeUInt16LE(time, 12)
    central.writeUInt16LE(day, 14)
    central.writeUInt32LE(crc, 16)
    central.writeUInt32LE(packed.length, 20)
    central.writeUInt32LE(data.length, 24)
    central.writeUInt16LE(name.length, 28)
    central.writeUInt32LE(offset, 42)
    centrals.push(central, name)
    offset += local.length + name.length + packed.length
  }
  const directory = Buffer.concat(centrals)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(directory.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, directory, end])
}

export const ZIP_LIMITS = Object.freeze({ entries: 2000, totalBytes: 64 * 1024 * 1024, entryBytes: 32 * 1024 * 1024, ratio: 200 })

/**
 * The entries of a zip: Map name → () => Buffer (each unpacked when asked, within the limits; its
 * declared size as the function's size).
 * Throws ZipError for a file that is not a zip or is past the limits.
 */
export function readZip(buffer, limits = ZIP_LIMITS) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 22) throw new ZipError('The file is not a zip.')
  let endAt = -1
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 22 - 65535); i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      endAt = i
      break
    }
  }
  if (endAt < 0) throw new ZipError('The file is not a zip.')
  const count = buffer.readUInt16LE(endAt + 10)
  const dirSize = buffer.readUInt32LE(endAt + 12)
  const dirAt = buffer.readUInt32LE(endAt + 16)
  if (count > limits.entries) throw new ZipError('The file holds too many parts.')
  if (dirAt + dirSize > buffer.length) throw new ZipError('The file is cut short.')
  const entries = new Map()
  let at = dirAt
  let declared = 0
  for (let k = 0; k < count; k += 1) {
    if (at + 46 > buffer.length || buffer.readUInt32LE(at) !== 0x02014b50) throw new ZipError('The file is not a zip.')
    const method = buffer.readUInt16LE(at + 10)
    const packedSize = buffer.readUInt32LE(at + 20)
    const size = buffer.readUInt32LE(at + 24)
    const nameLength = buffer.readUInt16LE(at + 28)
    const extraLength = buffer.readUInt16LE(at + 30)
    const commentLength = buffer.readUInt16LE(at + 32)
    const localAt = buffer.readUInt32LE(at + 42)
    const name = buffer.subarray(at + 46, at + 46 + nameLength).toString('utf8')
    at += 46 + nameLength + extraLength + commentLength
    if (name.endsWith('/')) continue
    if (size > limits.entryBytes) throw new ZipError('A part of the file is too large.')
    declared += size
    if (declared > limits.totalBytes) throw new ZipError('The file is too large unpacked.')
    if (packedSize && size / packedSize > limits.ratio) throw new ZipError('The file is packed too tightly to be a real diagram.')
    const open = () => {
      if (localAt + 30 > buffer.length || buffer.readUInt32LE(localAt) !== 0x04034b50) throw new ZipError('The file is not a zip.')
      const start = localAt + 30 + buffer.readUInt16LE(localAt + 26) + buffer.readUInt16LE(localAt + 28)
      const packed = buffer.subarray(start, start + packedSize)
      if (method === 0) {
        spendUnpacked(packed.length)
        return Buffer.from(packed)
      }
      if (method !== 8) throw new ZipError('The file uses a packing this reader does not know.')
      const data = inflateWithin(inflateRawSync, packed, { maxOutputLength: Math.max(1, size) })
      if (data.length !== size) throw new ZipError('A part of the file is damaged.')
      return data
    }
    // The size the zip declares for the part, so a reader can pass over one too large before unpacking it.
    open.size = size
    entries.set(name, open)
  }
  return entries
}
