// The file a person chose in Import a diagram (ImportDiagramDialog.jsx, chat-cards/FileImportCard.jsx), made ready here and
// sent as itself to POST /sbupload/import (server/diagram-import/road.mjs). Loaded when a file is chosen, never with the page.
import { holdRelease } from './release-hold.mjs'
import uploadHeaders from './uploadHeaders'
import { readyPhoto } from './uploadPhoto.js'
import { IMPORT_MAX_BYTES, IMPORT_PHOTO_BYTES, fileTooLarge, pictureTooLong, pngHoldsDrawio } from '../common/diagram-formats.mjs'
import { photoFileKind } from '../common/photos/photos.mjs'

const MB = 1024 * 1024
// A picture the server takes as it is: up to 5 MB, and up to the 40 megapixels its cleaner opens (server/common/photo-clean.mjs).
const AS_IS = Object.freeze({ kinds: ['jpeg', 'png', 'webp', 'gif'], bytes: 5 * MB, pixels: 40_000_000 })
// Larger ones are made smaller here, to 2560 pixels: the server shows the agent no more than that of any picture, so nothing it
// could have read is lost, and a line of handwriting 1 cm high on a board 2 m wide is still 12 pixels high. A see-through
// PNG that stays too large goes to 1800 pixels; smaller than that, handwriting would no longer be read, so it is said instead.
const SIDES = Object.freeze([2560, 1800])
// A message to the server takes this much (slates.importDiagram's data): the way where the road is not there.
const MESSAGE_BYTES = 5 * MB

const megabytes = (bytes) => Math.ceil(bytes / MB * 10) / 10
const asIs = (kind, file, image) => AS_IS.kinds.includes(kind) && file.size <= AS_IS.bytes && image.naturalWidth * image.naturalHeight <= AS_IS.pixels

/** The file as it is sent: { name, body, shrunk, diagram: a picture that holds one }. Throws words the person can act on. */
export async function prepareImportFile(file) {
  if (!file.size) throw new Error('The file is empty.')
  let kind = photoFileKind(file)
  if (kind && file.size > IMPORT_PHOTO_BYTES) throw new Error(`${file.name} is ${megabytes(file.size)} MB, larger than ${megabytes(IMPORT_PHOTO_BYTES)} MB. Save it smaller, then import that.`)
  // (a PDF is a document whatever it is called)
  if (kind && new TextDecoder().decode(await file.slice(0, 5).arrayBuffer()) === '%PDF-') kind = null
  // A diagram kept in a PNG is thrown away by drawing the picture again.
  const diagram = kind === 'png' && (/\.drawio\.png$/i.test(file.name) || pngHoldsDrawio(new Uint8Array(await file.arrayBuffer())))
  if (!kind || diagram) {
    if (file.size > IMPORT_MAX_BYTES) throw new Error(fileTooLarge(file.size))
    return { name: file.name, body: file, shrunk: false, diagram }
  }
  let tooLong = null
  try {
    const body = await readyPhoto(file, { sides: SIDES, asIs: (...one) => {
      tooLong = pictureTooLong(one[2].naturalWidth, one[2].naturalHeight)
      if (tooLong) throw new Error(tooLong)
      return asIs(...one)
    } })
    return { name: file.name, body, shrunk: body !== file }
  } catch (error) {
    if (tooLong) throw error
    // One this browser cannot open, though the server may: small enough to go as it is.
    if (AS_IS.kinds.includes(kind) && file.size <= AS_IS.bytes) return { name: file.name, body: file, shrunk: false }
    throw error
  }
}

function base64(buffer) {
  const bytes = new Uint8Array(buffer)
  let text = ''
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(text)
}
const base64url = (text) => base64(new TextEncoder().encode(text)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

// The shape a Meteor method's refusal has, so whoever shows one shows the other.
const refusal = ({ error = 'import_failed', reason, details = {} }) => Object.assign(new Error(reason), { error, reason, details })

// The request itself. (fetch can't say how much of a file has gone out; this can.)
const post = (to, { headers, body, signal, onSent }) => new Promise((resolve, reject) => {
  const request = new XMLHttpRequest()
  request.open('POST', to)
  for (const [name, value] of Object.entries(headers)) request.setRequestHeader(name, value)
  request.upload.onprogress = ({ loaded }) => onSent(loaded)
  request.upload.onload = () => onSent(body.size)
  request.onload = () => resolve({ ok: request.status >= 200 && request.status < 300, status: request.status, headers: { get: (name) => request.getResponseHeader(name) }, json: async () => JSON.parse(request.responseText) })
  request.onerror = () => reject(new TypeError('not sent'))
  request.onabort = request.onerror
  signal?.addEventListener('abort', () => request.abort(), { once: true })
  request.send(body)
})

/** How far a file is, for the page to say: { share: 0 to 1, words }. small ones are there before anybody has read it. */
export const howFar = (sent, size) => (sent < size
  ? { share: sent / size, words: `Sent ${megabytes(sent)} of ${megabytes(size)} MB` }
  : { share: 1, words: size > MESSAGE_BYTES ? 'Sent. Reading it can take a few minutes.' : 'Sent. Reading it…' })

/**
 * slates.importDiagram with this file (prepareImportFile) and `input` beside it → its answer. A refusal is thrown as the method
 * throws it: error, reason, details. call(method, input): Meteor.callAsync, for a small file where the road is not there
 * (a server of the release before, during an update; a proxy in front of a server of one's own that takes less). onProgress hears howFar(...) as it goes out. signal: stops it (the server then lets go of it, and asks the agent
 * nothing it has not asked yet). to, asked: another road of the same shape and the header `input` goes in (chatFiles.js).
 */
export async function sendImport(...file) {
  const done = holdRelease() // (until its answer: reading a long one takes minutes)
  try { return await send(...file) } finally { done() }
}
async function send(file, input, { call = null, to = '/sbupload/import', asked = 'X-Slatebox-Import', headers = uploadHeaders, signal = null, onProgress = () => {}, fetcher = post } = {}) {
  let answer
  const stopped = () => { if (signal?.aborted) throw refusal({ error: 'canceled', reason: 'Canceled.' }) }
  stopped()
  try {
    answer = await fetcher(to, { method: 'POST', headers: { ...headers(), 'Content-Type': 'application/octet-stream', [asked]: base64url(JSON.stringify(input)) }, body: file.body, signal, onSent: (sent) => onProgress(howFar(sent, file.body.size)) })
  } catch {
    stopped()
    throw refusal({ error: 'not_sent', reason: 'The file could not be sent. Check your connection and try again.' })
  }
  const said = await answer.json().catch(() => null)
  stopped()
  if (said?.error?.reason) throw refusal(said.error)
  if (answer.ok && said?.result) return said.result
  // The road is not there (a server without it answers with the app's page), or something in front of the server refused the
  // file before anything was read: a small one goes as it did before there was a road. (The road itself always answers in JSON.)
  const page = answer.ok && !/json/i.test(answer.headers.get('content-type') || '')
  if (page || [404, 405, 413].includes(answer.status)) {
    if (call && file.body.size <= MESSAGE_BYTES) return call('slates.importDiagram', { ...input, data: base64(await file.body.arrayBuffer()) })
    throw refusal({ error: 'not_sent', reason: `This server did not let a file of ${Math.ceil(file.body.size / MB)} MB through. A file up to 5 MB works; whoever runs the server can let larger ones through its proxy.` })
  }
  throw refusal({ error: 'not_sent', reason: 'There was no answer for this file. Try again in a moment.' })
}
