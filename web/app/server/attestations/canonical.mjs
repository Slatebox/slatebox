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
//
// What is signed is everything a person can read on the slate, but for the questions people sent from their phones: a
// round's words go a day after it ends, and a record stays for years. Only a note that this server knows for its own
// drawing of such a question is left out (rooms/drawn-questions.mjs), never one by its id. The slate is then written as
// version 2, which says how many are left out and holds a seal of the slate whole, those notes included: whatever changes
// afterwards, a question reworded, moved, added or taken off too, the slate is no longer the signed one. The seal is keyed,
// so nobody can try words against it. Any other slate is version 1, byte for byte as before; a record made before this
// rule holds the questions as version 1, and stays as it is.
import { createHash, createHmac } from 'node:crypto'
import { withoutStyleMark } from '../../imports/api/common/style-mark.mjs'
import { canonicalSecurity, readSecurity } from '../../imports/api/common/security/model.mjs'
import { holdsMakersWords, MAKERS_WORDS } from '../../imports/api/common/makers-words.mjs'
import { WITHOUT_QUESTIONS } from '../../imports/api/common/sign-off-words.mjs'

export const CANONICAL_FORMAT = 'slatebox.slate'
export const CANONICAL_VERSION = 1
/** Every version a record can be of. */
export const CANONICAL_VERSIONS = Object.freeze([CANONICAL_VERSION, WITHOUT_QUESTIONS])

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

/**
 * The document a version is: what the slate shows, nothing the server keeps for itself.
 * leave: { ids, key }, the notes to leave out (version 2) and the key of the seal; null for none (version 1).
 */
export function canonicalDocument(stored, { makersWords = false, leave = null } = {}) {
  if (!stored || typeof stored !== 'object') throw new TypeError('A slate is an object.')
  const gone = new Set(leave?.ids ?? [])
  const slate = gone.size ? { ...stored, nodes: (stored.nodes ?? []).filter((node) => !gone.has(node?.options?.id)) } : stored
  const options = { ...(slate.options || {}) }
  for (const key of VOLATILE_OPTION_KEYS) delete options[key]
  // What its maker typed to make it is not what it shows, nor is the address of the slate above it (up).
  if (!makersWords) for (const key of [...MAKERS_WORDS, 'up']) delete options[key]
  if (options.style) options.style = withoutStyleMark(options.style)
  // The app opens a slate with options.id set to its _id; a token's read takes the stored row as it is.
  if (typeof slate._id === 'string') options.id = slate._id
  const doc = {
    format: CANONICAL_FORMAT,
    version: gone.size ? WITHOUT_QUESTIONS : CANONICAL_VERSION,
    ...(gone.size && { leftOut: { questions: gone.size, seal: createHmac('sha256', leave.key).update(canonicalJson(canonicalDocument(stored, { makersWords }))).digest('hex') } }),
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

/** → { text, hash, bytes, version } for a stored slate. leave: as canonicalDocument has it. makersWords: as older records have it. */
export function canonicalSlate(slate, { leave = null, makersWords = false } = {}) {
  const doc = canonicalDocument(slate, { leave, makersWords })
  const text = canonicalJson(doc)
  return { text, version: doc.version, hash: sha256Hex(Buffer.from(text, 'utf8')), bytes: Buffer.byteLength(text, 'utf8') }
}

/** What a record left out, to read a slate as that record was written; null when it left nothing out. */
export const leftOutBy = (record) => (record?.canonicalVersion === WITHOUT_QUESTIONS && record.leftOut?.ids?.length && record.leftOut.key ? record.leftOut : null)

/** → (record) whether it signed the slate as it is, read as that record was written: without what it left out, and an older one with its maker's words. */
export function signedAsIs(slate) {
  const hashes = new Map()
  const hashOf = (leave, makersWords) => {
    const key = canonicalJson([leave, makersWords])
    if (!hashes.has(key)) hashes.set(key, canonicalSlate(slate, { leave, makersWords }).hash)
    return hashes.get(key)
  }
  const older = holdsMakersWords(slate.options) || Boolean(slate.options?.up)
  return (record) => {
    const { canonicalVersion: version = CANONICAL_VERSION, contentHash } = record ?? {}
    if (version === WITHOUT_QUESTIONS) return Boolean(leftOutBy(record)) && contentHash === hashOf(leftOutBy(record), false)
    return version === CANONICAL_VERSION && (contentHash === hashOf(null, false) || (older && contentHash === hashOf(null, true)))
  }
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
