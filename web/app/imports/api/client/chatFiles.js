// A file a person attaches to a message in Ask Slatebox: made ready here (a photo smaller, a phone's HEIC as JPEG: the import's
// own way) and sent as itself to POST /sbupload/attach (server/chat-files/road.mjs). Loaded with the first press of the
// paperclip, drop or paste, never with the page.
import { Meteor } from 'meteor/meteor'
import { cannotTake, mayBeTaken } from '../common/chat-files.mjs'
import { IMPORT_MAX_BYTES } from '../common/diagram-formats.mjs'
import { prepareImportFile, sendImport } from './importUpload.js'

const THUMB = Object.freeze({ side: 96, chars: 6 * 1024 })

const refusal = (code, message) => Object.assign(new Error(message), { code, message })

/** A small picture of it for its chip, as a data URL of at most 6 KB, or null. */
async function thumbOf(body) {
  if (!/^image\//.test(body.type) || body.type === 'image/svg+xml' || typeof createImageBitmap !== 'function') return null
  let picture = null
  try {
    picture = await createImageBitmap(body)
    const scale = Math.min(1, THUMB.side / Math.max(picture.width, picture.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(picture.width * scale))
    canvas.height = Math.max(1, Math.round(picture.height * scale))
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(picture, 0, 0, canvas.width, canvas.height)
    for (const quality of [0.7, 0.45, 0.2]) {
      const url = canvas.toDataURL('image/jpeg', quality)
      if (url.length <= THUMB.chars) return url
    }
  } catch { /* no picture on the chip, then: its kind's sign stands there */ } finally {
    picture?.close?.()
  }
  return null
}

/**
 * The file, kept for the next message → { id, name, kind, type, size, width?, height?, pages?, thumb?, expiresAt }. shareId: the
 * slate it goes with, null before there is one. onProgress hears 0 to 1 as it goes out. signal stops it. Rejects with
 * { code, message }: the message is ready to show under the box (chat-files.mjs cannotTake, or the server's own).
 */
export async function attachFile(file, { shareId = null, onProgress = () => {}, signal = null, send = sendImport, prepare = prepareImportFile } = {}) {
  if (!mayBeTaken(file.name)) throw refusal('file-kind', cannotTake(file.name))
  if (!file.size) throw refusal('file-broken', cannotTake(file.name, 'file-broken'))
  let ready
  try {
    ready = await prepare(file)
  } catch {
    // (a photo too large to be made smaller, or one this browser cannot open)
    const large = file.size > IMPORT_MAX_BYTES
    throw refusal(large ? 'file-size' : 'file-kind', cannotTake(file.name, large ? 'file-size' : 'file-kind', { found: 'picture' }))
  }
  if (signal?.aborted) throw refusal('stopped', '')
  const thumb = ready.diagram ? null : await thumbOf(ready.body)
  try {
    const kept = await send(ready, { name: file.name, shareId }, { to: '/sbupload/attach', asked: 'X-Slatebox-Attach', signal, onProgress: ({ share }) => onProgress(share) })
    return { ...kept, ...(thumb && { thumb }) }
  } catch (error) {
    if (signal?.aborted) throw refusal('stopped', '')
    // what did not arrive is said of the file; what the server refused, in its words
    const code = error?.error ?? 'not-sent'
    const lost = ['not_sent', 'import_failed', 'upload_cut', 'not-sent'].includes(code)
    throw lost ? refusal('not-sent', cannotTake(file.name, 'not-sent')) : refusal(code, error.reason || cannotTake(file.name, 'not-sent'))
  }
}

/** × on its chip: gone from the server too. Nothing waits for it. */
export const removeAttachment = (id) => { Meteor.callAsync('chatFiles.remove', id).catch(() => {}) }
