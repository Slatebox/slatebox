// The one byte string a signed-off version is: the slate's canonical JSON, and the SHA-256 the
// record keeps of it. Pure, so the server, the tests and the public verifier page agree.
//
// The canonical JSON is the slate's content (its name, its options as the canvas reads them, its
// notes and lines, the security properties of its notes and lines when it has any, and an
// interactive slate's model) with keys sorted at every level, undefined
// left out, and no spaces. Fields the server keeps for itself (search fields, preview pictures,
// save counters, timestamps) are not content and are left out, so a save that changed nothing
// gives the same hash. The downloaded file is exactly these bytes: `shasum -a 256 slate.json`
// prints the hash the record holds.
import { createHash } from 'node:crypto'
import { canonicalSecurity, readSecurity } from '../../imports/api/common/security/model.mjs'
import { MAKERS_WORDS } from '../../imports/api/common/makers-words.mjs'

export const CANONICAL_FORMAT = 'slatebox.slate'
export const CANONICAL_VERSION = 1

// Options the server writes about a slate, not what it shows.
export const VOLATILE_OPTION_KEYS = Object.freeze([
  'staticImage', 'staticImageTimestamp', 'searchName', 'searchText', 'searchDescription',
  'lastSaved', 'lastSavedBy', 'revision', 'thumbnail', 'previewImage',
  // The slate before its first style (Revert to original): kept for editors only, so a reader's copy
  // and an editor's copy of one version must hash the same without it.
  'styleOriginal',
])

/** Sorted keys, undefined left out, Dates as ISO strings, non-finite numbers as null. */
export function canonicalJson(value) {
  if (value instanceof Date) return JSON.stringify(value.toISOString())
  if (Array.isArray(value)) return `[${value.map((item) => (item === undefined ? 'null' : canonicalJson(item))).join(',')}]`
  if (value && typeof value === 'object') {
    const keys = Object.keys(value).filter((key) => value[key] !== undefined && typeof value[key] !== 'function').sort()
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`
  }
  if (typeof value === 'number' && !Number.isFinite(value)) return 'null'
  if (value === undefined) return 'null'
  return JSON.stringify(value)
}

export const sha256Hex = (bytes) => createHash('sha256').update(bytes).digest('hex')

/** The document a version is: what the slate shows, nothing the server keeps for itself. */
export function canonicalDocument(slate, { makersWords = false } = {}) {
  if (!slate || typeof slate !== 'object') throw new TypeError('A slate is an object.')
  const options = { ...(slate.options || {}) }
  for (const key of VOLATILE_OPTION_KEYS) delete options[key]
  // What its maker typed to make it is not what it shows, nor is the address of the slate above it (up).
  if (!makersWords) for (const key of [...MAKERS_WORDS, 'up']) delete options[key]
  // The app opens a slate with options.id set to its _id; a token's read takes the stored row as it is.
  if (typeof slate._id === 'string') options.id = slate._id
  const doc = {
    format: CANONICAL_FORMAT,
    version: CANONICAL_VERSION,
    slate: {
      shareId: slate.shareId ?? null,
      name: typeof slate.options?.name === 'string' ? slate.options.name : '',
      options,
      nodes: Array.isArray(slate.nodes) ? slate.nodes : [],
    },
  }
  if (slate.creative?.model) doc.slate.creative = { model: slate.creative.model }
  // The security properties the slate's checks read (security.set). Not the revision they last
  // changed at (changed): a save that changed nothing, and a copy, keep the hash. Only when there
  // are any, so a slate without them keeps the hash it had before they were covered.
  const { changed: _changed, ...security } = canonicalSecurity(readSecurity(slate))
  if (Object.keys(security.notes).length || Object.keys(security.lines).length) doc.slate.security = security
  return doc
}

/** → { text, hash, bytes } for a stored slate. makersWords: as older versions have it. */
export function canonicalSlate(slate, options) {
  const text = canonicalJson(canonicalDocument(slate, options))
  return { text, hash: sha256Hex(Buffer.from(text, 'utf8')), bytes: Buffer.byteLength(text, 'utf8') }
}

/**
 * A file someone holds, checked against a record's hash: as it is (the downloaded bytes), or read
 * as JSON and made canonical again (the same file pretty-printed by an editor).
 * → { matches, how: 'bytes' | 'canonical' | null, hash }
 */
export function checkFile(bytes, expected) {
  const buffer = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes)
  const raw = sha256Hex(buffer)
  if (raw === expected) return { matches: true, how: 'bytes', hash: raw }
  try {
    const again = sha256Hex(Buffer.from(canonicalJson(JSON.parse(buffer.toString('utf8'))), 'utf8'))
    if (again === expected) return { matches: true, how: 'canonical', hash: again }
    return { matches: false, how: null, hash: again }
  } catch {
    return { matches: false, how: null, hash: raw }
  }
}

/** A restored version as a slate the canvas loads (Versions › Restore). */
export function slateFromCanonical(doc) {
  if (doc?.format !== CANONICAL_FORMAT || !doc.slate) throw new TypeError('Not a Slatebox slate file.')
  const { options = {}, nodes = [], creative, security } = doc.slate
  return { options: { ...options }, nodes, ...(creative && { creative }), ...(security && { security }) }
}
