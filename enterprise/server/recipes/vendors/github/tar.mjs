// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// GitHub's repository tarball (GET /repos/{o}/{r}/tarball/{ref}) read without a dependency: gunzip,
// then ustar records (with pax and GNU long names). Only the paths `want(path)` accepts are kept,
// each at most maxFileBytes (larger ones are listed in skipped); the top folder GitHub adds
// (<owner>-<repo>-<sha>/) is taken off every path. Bodies are text, never logged.

// The most one repository may unpack to.
export const TAR_LIMITS = Object.freeze({ unpackedBytes: 400 * 1024 * 1024, fileBytes: 1024 * 1024, files: 20000 })

/** Gunzip (when gzipped) through the platform's own zlib: node:zlib on the server. */
async function gunzip(bytes) {
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes
  const { gunzipSync } = await import('node:zlib')
  return gunzipSync(bytes, { maxOutputLength: TAR_LIMITS.unpackedBytes })
}

const text = (buf, start, length) => {
  const slice = buf.subarray(start, start + length)
  const end = slice.indexOf(0)
  return new TextDecoder().decode(end >= 0 ? slice.subarray(0, end) : slice)
}
const octal = (buf, start, length) => parseInt(text(buf, start, length).trim() || '0', 8) || 0

function paxPath(body) {
  const records = new TextDecoder().decode(body)
  let at = 0
  let found = null
  while (at < records.length) {
    const space = records.indexOf(' ', at)
    if (space < 0) break
    const len = Number(records.slice(at, space))
    if (!len) break
    const record = records.slice(space + 1, at + len - 1)
    if (record.startsWith('path=')) found = record.slice(5)
    at += len
  }
  return found
}

/**
 * Reads unpacked tar bytes as they come: push(bytes), then end() → { files, skipped, entries }. Only a wanted file's
 * bytes are held, one file at a time. each(path, text): called for every wanted file instead of keeping it in files.
 */
export function createTarReader({ want = () => true, each = null, maxFileBytes = TAR_LIMITS.fileBytes, maxFiles = TAR_LIMITS.files } = {}) {
  const files = new Map()
  const taken = each ? new Set() : files
  const skipped = []
  let entries = 0
  let longName = null
  let paxName = null
  let parts = [] // what is held of the header or the body being read
  let held = 0
  let need = 512 // bytes still to come of it
  let entry = null // the body being read: { type, name, size } (null: a header is next)
  let pad = 0 // bytes to pass over before the next header (a body left out, and the padding after one)
  let over = false

  function header(buf) {
    if (buf.every((b) => b === 0)) {
      over = true
      return
    }
    const size = Math.max(0, octal(buf, 124, 12))
    const type = String.fromCharCode(buf[156] || 48)
    const padding = Math.ceil(size / 512) * 512 - size
    if (type === 'L' || type === 'x') {
      entry = { type, padding }
      need = size
      return
    }
    pad = size + padding
    if (type === 'g') return
    const prefix = text(buf, 345, 155)
    let name = longName || paxName || (prefix ? `${prefix}/${text(buf, 0, 100)}` : text(buf, 0, 100))
    longName = null
    paxName = null
    if (type !== '0' && type !== '\0' && type !== '7') return
    entries += 1
    // GitHub's top folder: <owner>-<repo>-<sha>/
    name = name.replace(/^[^/]+\//, '')
    if (!name || !want(name)) return
    if (size > maxFileBytes || taken.size >= maxFiles) {
      skipped.push({ path: name, size })
      return
    }
    entry = { type: 'file', name, padding }
    need = size
    pad = 0
  }
  function body(buf) {
    const { type, name, padding } = entry
    entry = null
    need = 512
    pad = padding
    if (type === 'L') longName = text(buf, 0, buf.length)
    else if (type === 'x') paxName = paxPath(buf)
    else {
      const content = new TextDecoder().decode(buf)
      if (each) {
        taken.add(name)
        each(name, content)
      } else files.set(name, content)
    }
  }
  const whole = () => {
    const all = parts.length === 1 ? parts[0] : new Uint8Array(held)
    if (parts.length !== 1) {
      let at = 0
      for (const part of parts) {
        all.set(part, at)
        at += part.length
      }
    }
    parts = []
    held = 0
    return all
  }
  function push(bytes) {
    let at = 0
    while (!over) {
      if (pad) {
        const pass = Math.min(pad, bytes.length - at)
        pad -= pass
        at += pass
        if (pad) return
      }
      const more = Math.min(need - held, bytes.length - at)
      if (more > 0) {
        parts.push(bytes.subarray(at, at + more))
        held += more
        at += more
      }
      if (held < need) return
      if (entry) body(whole())
      else header(whole())
    }
  }
  /** What was read. A body cut short by the end counts as far as it goes. */
  function end() {
    if (entry && !over) body(whole())
    over = true
    return { files, skipped, entries }
  }
  return { push, end }
}

/**
 * The tarball's matching files. → { files: Map<path, text>, skipped: [{ path, size }], entries }
 * options: want(path) → boolean; each(path, text) instead of files; maxFileBytes (1 MB); maxFiles (20,000 kept).
 */
export async function readTarball(input, options = {}) {
  const reader = createTarReader(options)
  reader.push(await gunzip(input instanceof Uint8Array ? input : new Uint8Array(input)))
  return reader.end()
}

/** A tarball of files (for tests and fixtures): ustar records, no compression. */
export function writeTarball(files, { top = 'acme-repo-0000000/' } = {}) {
  const chunks = []
  const enc = new TextEncoder()
  const put = (buf, start, value, length) => buf.set(enc.encode(value).subarray(0, length), start)
  for (const [path, content] of files) {
    const body = enc.encode(content)
    const header = new Uint8Array(512)
    const name = `${top}${path}`
    // ustar: a long name is split at a slash into prefix (155) and name (100).
    let prefix = ''
    let short = name
    if (name.length > 100) {
      // the first slash that leaves at most 100 characters after it, with at most 155 before
      let at = -1
      for (let i = name.indexOf('/'); i >= 0 && at < 0; i = name.indexOf('/', i + 1)) if (name.length - i - 1 <= 100 && i <= 155) at = i
      if (at < 0) throw new Error(`A path too long for a tarball: ${name.slice(0, 40)}…`)
      prefix = name.slice(0, at)
      short = name.slice(at + 1)
    }
    put(header, 0, short, 100)
    put(header, 100, '0000644\0', 8)
    put(header, 108, '0000000\0', 8)
    put(header, 116, '0000000\0', 8)
    put(header, 124, `${body.length.toString(8).padStart(11, '0')}\0`, 12)
    put(header, 136, '00000000000\0', 12)
    put(header, 148, '        ', 8)
    header[156] = 48
    put(header, 257, 'ustar\0', 6)
    put(header, 263, '00', 2)
    if (prefix) put(header, 345, prefix, 155)
    let sum = 0
    for (const b of header) sum += b
    put(header, 148, `${sum.toString(8).padStart(6, '0')}\0 `, 8)
    chunks.push(header, body, new Uint8Array((512 - (body.length % 512)) % 512))
  }
  chunks.push(new Uint8Array(1024))
  const total = chunks.reduce((n, c) => n + c.length, 0)
  const out = new Uint8Array(total)
  let at = 0
  for (const c of chunks) {
    out.set(c, at)
    at += c.length
  }
  return out
}
