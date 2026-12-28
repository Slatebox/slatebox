// Files attached to a message in Ask Slatebox: one row each, the file itself sealed (seal.mjs) in the file store. What is kept
// where, and how long:
//   - the row (chatFiles): whose it is, the slate it goes with, its name, kind, size, the key it is sealed with. No words of it.
//   - the file: as sent, but a picture only as it is written anew from its pixels (no place, no camera), a drawing (SVG) only
//     as the picture of it.
//   - both go after 24 hours (a guest's after 2), with ×, with the slate and with the account. A picture put on a slate is
//     another file: the person's own upload, like any photo there.
// An id works for the person who attached it, on the slate it was attached on (on /new: the first it is used on). To anybody
// else it is a file that is no longer here. Runs without Meteor: rows, the store and the readers are given (meteor.js).
import { randomInt } from 'node:crypto'
import { CHAT_FILE_LIMITS, chatFileIds, shownName } from '../../imports/api/common/chat-files.mjs'
import { IMPORT_MAX_BYTES } from '../../imports/api/common/diagram-formats.mjs'
import { ChatFileError, kindOfFile, refuseFile } from './kinds.mjs'
import { SEALED_MORE, newSecret, seal, unseal } from './seal.mjs'

const HOUR = 60 * 60 * 1000
const MB = 1024 * 1024
export const KEEP = Object.freeze({ ms: 24 * HOUR, guestMs: 2 * HOUR, bytesWaiting: 200 * MB, filesWaiting: 100 })

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
const random = (length) => Array.from({ length }, () => LETTERS[randomInt(LETTERS.length)]).join('')

/** What the page may know of a file (never where it is, nor its key). */
export const attachmentOf = ({ _id, name, kind, type, size, width, height, pages, expiresAt }) => ({
  id: _id, name, kind, type, size, ...(width && { width, height }), ...(pages && { pages }), expiresAt: new Date(expiresAt).toISOString(),
})

const TOO_MANY = new Set(['photo_too_large', 'too-large', 'too-many-pixels'])
const LATER = 'That didn\'t work this time. Try again.'

/**
 * rows: { insert, find({ userId, ids }), waiting(userId), bind(ids, userId, slateId), take(ids, userId), of({ userId, slateIds }), expired(at) },
 * files: { put(key, bytes), get(key, most), remove(key) }, cleanPicture(bytes, { who }) and drawSvg(bytes, { who }) →
 * { bytes, width, height, type, ext }, read(name, input): page-pool.mjs readApart.
 */
export function createChatFiles({ rows, files, cleanPicture, drawSvg, read, now = Date.now, log = () => {} }) {
  /** Whether there is room for one more of theirs; asked before the file is read (size: as far as it says) and after. */
  async function roomFor(userId, name, size = 0) {
    const { files: count, bytes } = await rows.waiting(userId)
    if (count >= KEEP.filesWaiting || bytes + size > KEEP.bytesWaiting) throw refuseFile('file-count', name, { message: 'Too many files are waiting to be used. Take some away, or try again later.' })
  }

  const asPicture = async (make, bytes, name, who) => {
    try {
      const { bytes: made, width, height, type, ext } = await make(bytes, { who })
      return { bytes: made, width, height, type, ext }
    } catch (error) {
      if (error?.status === 503 || ['busy', 'failed'].includes(error?.code)) throw new ChatFileError('not-sent', LATER, { status: 503, retryAfter: 5 })
      throw refuseFile(TOO_MANY.has(error?.code) ? 'file-size' : 'file-broken', name)
    }
  }

  /** The file, judged by what it holds and kept → its row. allowed(kind): throws where this person may not attach that. */
  async function keep({ userId, guest = false, slateId = null, name: given, bytes, allowed = () => {} }) {
    const name = shownName(given) || 'A file'
    if (bytes.length > IMPORT_MAX_BYTES) throw refuseFile('file-size', name)
    const is = kindOfFile(bytes, name)
    allowed(is.kind)
    await roomFor(userId, name, bytes.length)
    const made = is.kind === 'picture' ? await asPicture(cleanPicture, bytes, name, userId) : is.kind === 'drawing' ? await asPicture(drawSvg, bytes, name, userId) : { ...is, bytes }
    const at = now()
    const secret = newSecret()
    // (the store's folders are days, as for every file the app makes)
    const key = `chat/${new Date(at).toISOString().slice(0, 10).replaceAll('-', '/')}/${random(32)}.bin`
    const row = {
      _id: `att_${random(24)}`, userId, slateId, key, secret, name, kind: is.kind, type: made.type, ext: made.ext, size: bytes.length, held: made.bytes.length,
      ...(made.width && { width: made.width, height: made.height }), ...(is.pages && { pages: is.pages }), ...(is.format && { format: is.format }),
      createdAt: new Date(at), expiresAt: new Date(at + (guest ? KEEP.guestMs : KEEP.ms)),
    }
    // the row first: a file nobody has a row for would stay for good
    await rows.insert(row)
    try {
      await files.put(key, seal(made.bytes, secret))
    } catch (error) {
      await rows.take([row._id], userId).catch(() => {})
      throw error
    }
    log('kept', { id: row._id, kind: row.kind, size: row.size })
    return row
  }

  // (the store's own words may hold an address: only the error's name is logged)
  async function letGo(gone) {
    for (const { _id, key } of gone) {
      try { await files.remove(key) } catch (error) { log('not removed', { id: _id, error: error?.name }); throw error }
    }
  }
  /** ×: theirs only, whatever the ids. */
  async function remove({ userId, ids }) {
    const found = await rows.find({ userId, ids })
    await letGo(found)
    await rows.take(found.map(({ _id }) => _id), userId)
  }

  /**
   * The rows a message names, in its order, each theirs and of this slate (one with no slate yet becomes this one's). Nothing
   * of the files is read. Throws file-gone, which names the first that is not here when its name is known.
   */
  async function claim({ userId, slateId = null, ids }) {
    const wanted = chatFileIds(ids)
    if (wanted === null) throw refuseFile('file-count', '', { message: `Up to ${CHAT_FILE_LIMITS.files} files go with one message.` })
    if (!wanted.length) return []
    const found = new Map((await rows.find({ userId, ids: wanted })).map((row) => [row._id, row]))
    const here = (row) => row && row.expiresAt.getTime() > now() && (row.slateId === null || slateId === null || row.slateId === slateId)
    const gone = wanted.find((id) => !here(found.get(id)))
    if (gone) throw refuseFile('file-gone', found.get(gone)?.name ?? '')
    const all = wanted.map((id) => found.get(id))
    if (all.reduce((sum, { size }) => sum + size, 0) > CHAT_FILE_LIMITS.bytesTogether) throw refuseFile('file-size', '', { message: 'These files are too large together. Send fewer at once.' })
    if (slateId !== null && all.some((row) => row.slateId === null)) {
      await rows.bind(wanted, userId, slateId)
      for (const row of all) row.slateId ??= slateId
    }
    return all
  }

  async function bytesOf(row) {
    const sealed = await files.get(row.key, IMPORT_MAX_BYTES * 2 + SEALED_MORE)
    const bytes = sealed && unseal(sealed, row.secret)
    if (!bytes) throw refuseFile('file-gone', row.name)
    return bytes
  }

  /** What one file holds: { id, name, kind, text? | table? | picture? | document?, left: [..], empty? }. */
  async function readOne(row) {
    const bytes = await bytesOf(row)
    const { _id: id, name, kind, ext } = row
    if (kind === 'picture' || kind === 'drawing') return { id, name, kind, picture: { type: row.type, bytes, width: row.width, height: row.height }, left: [] }
    if (ext === 'pdf') return { id, name, kind, document: { type: row.type, bytes, pages: row.pages ?? 1 }, left: [] }
    let said
    try {
      said = await read('attachment', { bytes, ext, ...(kind === 'diagram' && { format: row.format, name }) })
    } catch (error) {
      if (error?.code === 'busy') throw new ChatFileError('not-sent', LATER, { status: 503, retryAfter: 5 })
      throw refuseFile(['too_large', 'timeout'].includes(error?.code) ? 'file-size' : 'file-broken', name)
    }
    if (said.refused) throw refuseFile(said.refused, name)
    return { id, name, kind, ...said }
  }

  /** The files of a message, one after another (each reading has its own room). rows: claim()'s. */
  async function readAttachments(claimed) {
    const out = []
    for (const row of claimed) out.push(await readOne(row))
    return out
  }

  /** What is past its time (called now and then by one server). → how many went */
  async function sweep() {
    const gone = await rows.expired(new Date(now()))
    let count = 0
    for (const row of gone) {
      // one the store does not let go now is tried again next time
      try { await letGo([row]); await rows.take([row._id], row.userId); count += 1 } catch { /* said in letGo */ }
    }
    return count
  }
  /** A slate's, or an account's, go with it. */
  async function forget({ userId = null, slateIds = null }) {
    const gone = await rows.of({ userId, slateIds })
    for (const row of gone) { await letGo([row]); await rows.take([row._id], row.userId) }
    return gone.length
  }

  return { roomFor, keep, remove, claim, bytesOf, readAttachments, sweep, forget }
}
