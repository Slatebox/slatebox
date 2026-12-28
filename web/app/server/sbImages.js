import { Buffer } from 'buffer'
import multer from 'multer'
import { announced, answerUnread, bodyPlace } from './actions/body-places.mjs'
import { classifyUpload } from './common/upload-kinds.mjs'
import { UPLOAD_TOO_LARGE_TEXT, uploadErrorResponse } from './common/upload-errors.mjs'
import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { CachedImages } from '../imports/api/common/models'
import { newUploadKey, readDatabaseFile, storeFile, storedFileKey } from './common/fileStore'
import { uploadKeyFor } from './common/upload-keys.mjs'
import { servedFromStore, storedFileHeaders } from './common/stored-file-headers.mjs'
import app from './expressApp'
import { PHOTO_CLEAN_LIMITS } from './common/photo-clean.mjs'
import { photoUpload } from './photos/upload.mjs'
import { photoStore } from './photos/store'
import { designOn } from '../imports/api/common/design/flag.mjs'

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024

// The browser sends its Meteor login token in a header (never a cookie, so another site cannot
// make the browser upload).
export async function signedInUser(req) {
  const token = req.get('x-slatebox-login-token')
  if (typeof token !== 'string' || token.length < 20 || token.length > 200) return null
  return Meteor.users.findOneAsync(
    { 'services.resume.loginTokens.hashedToken': Accounts._hashLoginToken(token) },
    { fields: { _id: 1 } }
  )
}

// The file and the form around it.
const MAX_REQUEST_BYTES = MAX_UPLOAD_BYTES + 1024 * 1024
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 10 } }).single('file')

// A photo pasted, dropped or picked on the canvas: cleaned, so its location is never stored (server/photos).
const readPhoto = multer({ storage: multer.memoryStorage(), limits: { fileSize: PHOTO_CLEAN_LIMITS.maxBytes, files: 1, fields: 2 } }).single('file')
app.post('/sbupload/photo', photoUpload({
  on: () => designOn(process.env, Meteor.settings),
  signedInUser,
  readFile: (req, res) => new Promise((resolve, reject) => readPhoto(req, res, (error) => (error ? reject(error) : resolve()))),
  photos: photoStore,
  log: (...said) => console.error(...said),
}))

// The stored key of an upload, when the url is one this app stored for that person.
export const uploadKeyOf = (url, userId) => uploadKeyFor(storedFileKey(url), userId)

app.post('/sbupload/image', async (req, res) => {
  try {
    const user = await signedInUser(req)
    if (!user) return answerUnread(req, res, 401, 'Sign in to upload.')
    if (Number(req.get('content-length')) > MAX_REQUEST_BYTES) return answerUnread(req, res, 413, UPLOAD_TOO_LARGE_TEXT)
    // A place for a large file before any of it is read; it is held until the file is stored.
    const read = () => new Promise((resolve, reject) => { upload(req, res, (error) => (error ? reject(error) : resolve())) })
    const size = announced(req, MAX_REQUEST_BYTES)
    if (size) return await bodyPlace(req, { who: user._id, size }, read, () => keep(req, res, user))
    await read()
    return await keep(req, res, user)
  } catch (error) {
    // no place, or it stopped coming in
    if (error?.name === 'ActionError') {
      if (error.retryAfter !== undefined) res.setHeader('Retry-After', String(error.retryAfter))
      return answerUnread(req, res, error.status, error.message)
    }
    const answer = uploadErrorResponse(error)
    if (answer) return res.status(answer.status).type('text/plain').send(answer.text)
    console.error('Upload failed', error?.message)
    return res.status(500).type('text/plain').send('The upload failed.')
  }
})

// What was sent, stored: its address.
async function keep(req, res, user) {
  if (!req.file?.buffer?.length) return res.status(400).type('text/plain').send('No file was sent.')
  const kind = await classifyUpload(req.file.buffer, req.file.originalname, { who: user._id })
  if (!kind) return res.status(415).type('text/plain').send('Upload a PNG, JPG, GIF, WEBP, SVG, PDF or text file.')
  const key = newUploadKey(user._id, kind.ext)
  const url = await storeFile({ body: kind.body, key, contentType: kind.type })
  return res.status(200).type('text/plain').send(url)
}

const servedTypes = ['image/png', 'image/jpeg', 'image/gif', 'image/webp']
app.get('/sbimages/:url', async (req, res) => {
  try {
    const image = await CachedImages.findOneAsync({ url: req.params.url }, { fields: { url: 1, bytes: 1, contentType: 1 } })
    const bytes = image?.bytes && Buffer.from(image.bytes.buffer ?? image.bytes)
    if (!bytes?.length) return res.status(404).end()
    let mime = image.contentType
    if (!servedTypes.includes(mime)) {
      mime = image.url.endsWith('.gif') ? 'image/gif' : image.url.endsWith('.png') ? 'image/png' : 'image/jpeg'
    }
    res.writeHead(200, {
      'Content-Type': mime,
      'Content-Length': bytes.length,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cache-Control': 'public, max-age=86400',
    })
    return res.end(bytes)
  } catch (error) {
    console.error('Cached image failed', error?.message)
    return res.status(500).end()
  }
})

// A file stored in the database (a self-hosted instance; Slatebox Cloud serves them from the
// bucket). It is never shown as a page of this site: no script runs, nothing is sniffed. A hosted
// export opens in the browser; a person's file other than a picture downloads (stored-file-headers.mjs).
export const STORED_FILE_ROUTE = /^\/files\/(.+)$/
app.get(STORED_FILE_ROUTE, async (req, res) => {
  try {
    const file = await servedFromStore(req.params[0], readDatabaseFile)
    if (!file) return res.status(404).type('text/plain').send('Not found.')
    res.writeHead(200, storedFileHeaders({ ...file, length: file.bytes.length }))
    return res.end(file.bytes)
  } catch (error) {
    console.error('Stored file failed', error?.message)
    return res.status(500).end()
  }
})

// An async handler that throws must never take the process down with it.
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled rejection', reason?.stack || reason)
})
