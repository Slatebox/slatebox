// Where an agent's export is downloaded from: exports.slate and exports.presentation make the file
// and keep it for 15 minutes under a download address, /exports/<ticket>/<file name>. The ticket is
// 32 random bytes (the address is the key, like a presigned link); the store keeps only its hash,
// so the database never holds a working address. Whoever holds the address within the 15 minutes
// may download the file, as many times as they like, while the access that made it still stands:
// every download checks again that the token (or connection) that asked is not revoked, that its
// account is not turned off, a guest, or signed out of single sign-on (parentActive), and that the
// account may still read the slate (canRead: not in the trash, still shared). After 15 minutes the
// file is gone (a TTL index removes it). One person keeps at most MAX_LIVE_FILES files, and
// MAX_LIVE_BYTES in all, at once. The file is sent as an attachment that no browser runs (nosniff,
// a sandboxed CSP).
import { createHash, randomBytes } from 'node:crypto'
import { ExportError, MAX_FILE_BYTES } from '../common/slate-export.mjs'

export const EXPORT_FILE_TTL_MS = 15 * 60 * 1000
export const EXPORT_PATH = '/exports'
const TICKET = /^[A-Za-z0-9_-]{43}$/
// Every kind of file a download address may hold, by its ending, with what it is sent as: one list, so an export that
// makes a new kind adds a line here and nowhere else. Each is an attachment and never a page: the diagram files
// (drawio, excalidraw, mmd) are text another tool opens, and an OBJ goes in a zip with its materials.
export const EXPORT_FILE_TYPES = Object.freeze({
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  svg: 'image/svg+xml',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  drawio: 'application/vnd.jgraph.mxfile',
  excalidraw: 'application/vnd.excalidraw+json',
  mmd: 'text/plain; charset=utf-8',
  zip: 'application/zip',
  // cutting, printing and 3D
  step: 'model/step',
  dxf: 'image/vnd.dxf',
  stl: 'model/stl',
  '3mf': 'model/3mf',
  glb: 'model/gltf-binary',
  usdz: 'model/vnd.usdz+zip',
})
const NAME = new RegExp(`^[A-Za-z0-9_-]{1,200}\\.(${Object.keys(EXPORT_FILE_TYPES).join('|')})$`)
export const MAX_LIVE_FILES = 10
export const MAX_LIVE_BYTES = 48 * 1024 * 1024

/** A person's live files are too many or too large: 429, retry when the oldest expires. */
export class ExportRoomError extends Error {
  constructor(message, retryAfter) {
    super(message)
    this.name = 'ExportRoomError'
    this.status = 429
    this.code = 'too_many_exports'
    this.retryAfter = retryAfter
  }
}

// The stored bytes as a Buffer: a BSON Binary from the database (its buffer may be longer than what
// it holds), or any byte view.
function bytesOf(value) {
  if (value?._bsontype === 'Binary') return Buffer.from(value.buffer.subarray(0, value.position ?? value.buffer.length))
  if (ArrayBuffer.isView(value)) return Buffer.from(value.buffer, value.byteOffset, value.byteLength)
  return null
}

export const hashTicket = (ticket) => createHash('sha256').update(String(ticket)).digest('hex')

/** The download address of a ticket and file name, on the app's origin. */
export const exportFileUrl = (origin, ticket, fileName) => new URL(`${EXPORT_PATH}/${ticket}/${encodeURIComponent(fileName)}`, origin).href

/**
 * @param {{collection: {insertOne, findOne, find}, now?: () => number, ttlMs?: number, ticket?: () => string,
 *   parentActive?: (tokenId, userId) => Promise<boolean>, canRead?: (userId, shareId, by: {tokenId, cameBy}) => Promise<boolean>}} store
 * parentActive: the token that made a file still stands (viewParentActive, or the account alone for a
 * person's own call); canRead: the account may still read the slate. Both are asked on every download.
 */
export function createExportFiles({
  collection,
  now = () => Date.now(),
  ttlMs = EXPORT_FILE_TTL_MS,
  ticket = () => randomBytes(32).toString('base64url'),
  parentActive = async () => true,
  canRead = async () => true,
  maxFiles = MAX_LIVE_FILES,
  maxBytes = MAX_LIVE_BYTES,
}) {
  async function live(userId) {
    if (!userId) return []
    const rows = await collection.find({ userId }, { projection: { size: 1, expiresAt: 1 } }).toArray()
    return rows.filter((row) => +new Date(row.expiresAt) > now())
  }
  /** Refuses (ExportRoomError) when userId may not keep another file of `size` bytes now. */
  async function room(userId, size = 0) {
    const rows = await live(userId)
    const bytes = rows.reduce((sum, row) => sum + (row.size || 0), 0)
    if (rows.length < maxFiles && bytes + size <= maxBytes) return { files: rows.length, bytes }
    const soonest = Math.min(...rows.map((row) => +new Date(row.expiresAt)))
    const retryAfter = Math.max(1, Math.ceil((soonest - now()) / 1000))
    throw new ExportRoomError(
      rows.length >= maxFiles
        ? `You have ${rows.length} export files waiting to be downloaded. Try again when the oldest expires.`
        : 'Your export files waiting to be downloaded are too large together. Try again when the oldest expires.',
      retryAfter
    )
  }
  return {
    room,
    /** Keep a file; → { ticket, expiresAt }. Past MAX_FILE_BYTES it is refused in words an agent can act on (413). */
    async put({ userId, tokenId = null, shareId, cameBy = null, fileName, mimeType, bytes }) {
      if (!NAME.test(fileName)) throw new Error('export file name')
      if (bytes.length > MAX_FILE_BYTES)
        throw new ExportError(413, 'too_large', `That file is ${Math.ceil(bytes.length / (1024 * 1024))} MB and a download address holds at most ${MAX_FILE_BYTES / (1024 * 1024)} MB. Ask for less at once: one page, a smaller size or fewer parts.`, { bytes: bytes.length, maxBytes: MAX_FILE_BYTES })
      await room(userId, bytes.length)
      const id = ticket()
      const expiresAt = now() + ttlMs
      await collection.insertOne({
        _id: hashTicket(id),
        userId,
        tokenId,
        shareId,
        ...(cameBy && { cameBy }),
        fileName,
        mimeType,
        bytes: Buffer.from(bytes),
        size: bytes.length,
        createdAt: new Date(now()),
        expiresAt: new Date(expiresAt),
      })
      return { ticket: id, expiresAt }
    },
    /** The file for a ticket and name, while it lasts and its maker may still read the slate; else null. */
    async get(id, fileName) {
      if (!TICKET.test(String(id)) || !NAME.test(String(fileName))) return null
      const row = await collection.findOne({ _id: hashTicket(id) })
      if (!row || row.fileName !== fileName || +new Date(row.expiresAt) <= now()) return null
      // The access that made the file still stands (a file from before the token was kept fails closed).
      if (!row.userId || !('tokenId' in row)) return null
      if (!(await parentActive(row.tokenId ?? null, row.userId))) return null
      if (!(await canRead(row.userId, row.shareId, { tokenId: row.tokenId ?? null, cameBy: row.cameBy ?? null }))) return null
      const bytes = bytesOf(row.bytes)
      if (!bytes || bytes.length !== row.size) return null
      return { fileName: row.fileName, mimeType: row.mimeType, bytes }
    },
  }
}

/**
 * canRead for createExportFiles. named: whether the account itself may read the slate (a token's rule: no link counts), or
 * the token that made the file, which keeps to its team whichever its person has open.
 * edits: whether the person may still edit it by the address they came by; asked only of a file made for them that way
 * (loadSlateForFile), so a link that is off, or only views now, ends the download too.
 */
export const exportCanRead = ({ named, edits }) => async (userId, shareId, { tokenId = null, cameBy = null } = {}) =>
  Boolean(await named(userId, shareId, tokenId)) || Boolean(!tokenId && cameBy && (await edits(userId, cameBy, shareId)))

/**
 * parentActive for createExportFiles: a token's file needs its token standing (viewParentActive);
 * a person's own call (no token) needs the account not turned off, a guest, or signed out of single
 * sign-on. users is a Meteor collection (findOneAsync).
 */
export function exportParentActive({ tokenActive, users }) {
  return async (tokenId, userId) => {
    if (tokenId) return tokenActive(tokenId, userId)
    const account = await users.findOneAsync({ _id: userId }, { fields: { isDisabled: 1, isAnonymous: 1, 'services.sso.revokedAt': 1 } })
    return Boolean(account && !account.isDisabled && !account.isAnonymous && !account.services?.sso?.revokedAt)
  }
}

/** GET /exports/<ticket>/<file name>: the file, as an attachment, or 404 once it is gone. */
export function mountExportFiles(app, files) {
  app.get(`${EXPORT_PATH}/:ticket/:file`, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    let file = null
    try {
      file = await files.get(req.params.ticket, req.params.file)
    } catch {
      file = null
    }
    if (!file) return res.status(404).type('text/plain').send('This download address no longer works. Export the slate again.\n')
    const ext = file.fileName.split('.').pop()
    res.setHeader('Content-Type', EXPORT_FILE_TYPES[ext] || 'application/octet-stream')
    res.setHeader('Content-Disposition', `attachment; filename="${file.fileName}"`)
    // An SVG is a document a browser could run: never here.
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox")
    res.setHeader('Content-Length', String(file.bytes.length))
    return res.status(200).end(file.bytes)
  })
}
