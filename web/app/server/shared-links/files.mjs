// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The files of a shared link: a PNG and its small preview (and a small slate's SVG) drawn when the link is made, a PDF, a
// PowerPoint file and a large slate's SVG the first time somebody asks. Each is drawn once per version, by one server for
// all of them (a claim on the version's row), in the exports' own queue, and kept in the file store under a random name that
// is never told to anyone: the link's address is the only one there is. An SVG is written again by the export sanitizer
// before it is kept.
//
// Reading costs little however many ask at once: one read of the store for everyone who wants the same file, at most
// READS_AT_ONCE reads at a time, KEPT_BYTES of the last ones kept in memory, and at most OUT_BYTES of different files on
// their way to visitors (a slow visitor holds a file as long as it is sent). Past that a visitor is asked to wait.
import { createHash } from 'node:crypto'
import { cleanSvg } from '../common/clean-svg.mjs'

const MB = 1024 * 1024
export const KEPT_BYTES = 24 * MB
export const READS_AT_ONCE = 4
export const READS_WAITING = 60
export const OUT_BYTES = 96 * MB
/** The largest file the exports make (slate-export.mjs MAX_FILE_BYTES), and what the app's own pictures may be. */
export const MAX_KEPT_FILE = 30 * MB
/** A drawing somebody's request started and nobody finished (its server stopped) may be started again after this. */
export const MAKING_MS = 3 * 60 * 1000
/** After a drawing that failed, the next visitor's try waits this long. */
export const FAILED_WAIT_MS = 10 * 60 * 1000

export const FILE_TYPES = Object.freeze({
  png: 'image/png',
  card: 'image/png',
  svg: 'image/svg+xml',
  pdf: 'application/pdf',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
})
const EXT = { png: 'png', card: 'png', svg: 'svg', pdf: 'pdf', pptx: 'pptx' }
/** The forms drawn when a visitor first asks (an SVG only where it was not drawn with the link: draw.mjs SVG_NOW). */
export const LATE_FORMS = Object.freeze(['svg', 'pdf', 'pptx'])
/** The late forms a version can never have: its slate is too large for them. */
export const tooLargeIn = (version) => LATE_FORMS.filter((form) => version?.files?.[form]?.state === 'large')
// the same bytes as a Buffer, not a second copy of them
const asBuffer = (bytes) => (Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength))
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')

export class FilesBusyError extends Error {
  constructor(message = 'Too many files are being read right now.') {
    super(message)
    this.name = 'FilesBusyError'
  }
}

/**
 * store: { put({ key, bytes, contentType }), read(key, maxBytes) → Buffer | null, remove(key) }. newName(): a random name.
 * versions: the sharedLinkVersions collection. draw(version, form): a late form's file → { bytes, width, height }.
 */
export function createLinkFiles({ store, newName, versions = null, draw = null, now = Date.now, log = () => {}, keptBytes = KEPT_BYTES, readsAtOnce = READS_AT_ONCE, readsWaiting = READS_WAITING, outBytes = OUT_BYTES }) {
  // ---- keeping ---------------------------------------------------------------------------------------------------------

  /** Keep one drawn file. → its row in the version: { state: 'ready', key, size, sha256, width, height }. */
  async function keep({ form, bytes: given, width = null, height = null }) {
    if (!Object.hasOwn(FILE_TYPES, form)) throw new Error(`No shared link file ${form}`)
    const bytes = form === 'svg' ? await cleanSvg(given) : asBuffer(given)
    if (!bytes.length || bytes.length > MAX_KEPT_FILE) throw new Error('A shared link file is empty or too large')
    const key = `shared/${newName()}.${EXT[form]}`
    await store.put({ key, bytes, contentType: FILE_TYPES[form] })
    return { state: 'ready', key, size: bytes.length, sha256: sha(bytes), ...(width && height && { width: Math.round(width), height: Math.round(height) }), at: new Date(now()) }
  }

  async function remove(file) {
    if (file?.key) await store.remove(file.key)
  }
  /** Every file of a version (its files field, by form). A file the store fails to remove stops it: its row is kept. */
  async function removeAll(rows) {
    for (const file of Object.values(rows || {})) await remove(file)
  }

  // ---- reading ---------------------------------------------------------------------------------------------------------

  const kept = new Map() // key → bytes, the last used last
  let keptSize = 0
  const reading = new Map() // key → the read everyone who wants it waits for
  const out = new Map() // key → { size, users }: what is on its way to visitors
  let outSize = 0
  let running = 0
  const waiting = []

  const turn = () => {
    if (running < readsAtOnce) {
      running += 1
      return Promise.resolve()
    }
    if (waiting.length >= readsWaiting) return Promise.reject(new FilesBusyError())
    return new Promise((resolve) => waiting.push(resolve))
  }
  const done = () => {
    const next = waiting.shift()
    if (next) next()
    else running -= 1
  }
  const remember = (key, bytes) => {
    if (bytes.length > keptBytes) return
    if (kept.has(key)) keptSize -= kept.get(key).length
    kept.delete(key)
    kept.set(key, bytes)
    keptSize += bytes.length
    while (keptSize > keptBytes) {
      const [oldest, gone] = kept.entries().next().value
      kept.delete(oldest)
      keptSize -= gone.length
    }
  }

  async function load(file) {
    await turn()
    try {
      const bytes = await store.read(file.key, MAX_KEPT_FILE)
      // what is served is what was kept, byte for byte
      if (!bytes || bytes.length !== file.size || sha(bytes) !== file.sha256) return null
      remember(file.key, bytes)
      return bytes
    } finally {
      done()
    }
  }

  /** The bytes of a kept file for one visitor → { bytes, release } (release once it is sent), or null when they are gone. */
  async function read(file) {
    const { key } = file
    const held = out.get(key)
    if (!held && outSize + file.size > outBytes) throw new FilesBusyError()
    const row = held || { size: file.size, users: 0 }
    if (!held) {
      out.set(key, row)
      outSize += row.size
    }
    row.users += 1
    let given = false
    const release = () => {
      if (given) return
      given = true
      row.users -= 1
      if (row.users === 0) {
        out.delete(key)
        outSize -= row.size
      }
    }
    try {
      let bytes = kept.get(key)
      if (bytes) remember(key, bytes)
      else {
        if (!reading.has(key)) reading.set(key, load(file).finally(() => reading.delete(key)))
        bytes = await reading.get(key)
      }
      if (!bytes) {
        release()
        return null
      }
      return { bytes, release }
    } catch (error) {
      release()
      throw error
    }
  }

  // ---- a form drawn when somebody first asks ---------------------------------------------------------------------------

  /** Where a form of a version stands: 'ready', 'making', 'failed' (its wait is not over), 'large' (it can never be made) or 'none' (nobody asked yet). */
  function stateOf(file) {
    if (!file) return 'none'
    const age = now() - +new Date(file.at || 0)
    if (file.state === 'ready') return 'ready'
    if (file.state === 'making') return age < MAKING_MS ? 'making' : 'none'
    if (file.state === 'large') return 'large'
    return age < FAILED_WAIT_MS ? 'failed' : 'none'
  }

  /**
   * Start a late form unless it is made, being made or lately failed: one visitor's request among all servers wins the
   * claim, draws, and keeps the file only if the version still stands: one that is going (gone, core.mjs dropVersion) takes
   * no claim and no file. → the promise of its end, or null (not this one's).
   */
  async function start(version, form) {
    if (!LATE_FORMS.includes(form) || !versions || !draw) return null
    const at = `files.${form}`
    const claim = newName()
    const free = [{ [at]: { $exists: false } }, { [`${at}.state`]: 'making', [`${at}.at`]: { $lte: new Date(now() - MAKING_MS) } }, { [`${at}.state`]: 'failed', [`${at}.at`]: { $lte: new Date(now() - FAILED_WAIT_MS) } }]
    const taken = await versions.updateOne({ _id: version._id, gone: { $ne: true }, $or: free }, { $set: { [at]: { state: 'making', claim, at: new Date(now()) } } })
    if (!taken.matchedCount) return null
    return (async () => {
      const mine = { _id: version._id, gone: { $ne: true }, [`${at}.claim`]: claim }
      let file = null
      try {
        const whole = await versions.findOne({ _id: version._id }, { projection: { slate: 0, page: 0 } })
        if (!whole) return
        file = await keep({ form, ...(await draw(whole, form)) })
        const { matchedCount } = await versions.updateOne(mine, { $set: { [at]: file } })
        if (matchedCount) file = null
      } catch (error) {
        log('[shared-links] a file could not be drawn', error?.code || error?.message)
        // a server that was only busy lets the next visitor try at once; any other failure waits
        const busy = error?.code === 'busy' || error?.code === 'export_running'
        const state = error?.code === 'too_large' ? 'large' : 'failed'
        await versions.updateOne(mine, busy ? { $unset: { [at]: '' } } : { $set: { [at]: { state, at: new Date(now()) } } }).catch(() => {})
      } finally {
        // the version went while it was drawn (the link was turned off or brought up to date): so does the file
        if (file) await remove(file).catch(() => {})
      }
    })()
  }

  return { keep, removeAll, read, stateOf, start, get kept() { return keptSize }, get out() { return outSize }, get reading() { return running } }
}
