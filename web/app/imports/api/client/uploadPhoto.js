import { holdRelease } from './release-hold.mjs'
import uploadHeaders from './uploadHeaders'
import { PHOTO_RULES, PHOTO_WORDS, photoFileKind } from '../common/photos/photos.mjs'

/**
 * The one way a photo on this device reaches the app, whether it was pasted, dropped or picked: opened here, shrunk to fit
 * 2560 pixels and written again as a JPEG (a PNG when parts of it are see-through), then sent to /sbupload/photo, which
 * cleans it once more, so its location never reaches the store. A HEIC photo is converted where the browser can open one
 * (Safari); elsewhere the person is told what to do.
 */
export class PhotoProblem extends Error {
  constructor(message) {
    super(message)
    this.name = 'PhotoProblem'
  }
}

export const toBlob = (canvas, type, quality) => new Promise((resolve) => canvas.toBlob(resolve, type, quality))

// The picture as the browser shows it: upright (its EXIF turn is applied) and, for a GIF, its first frame.
export async function open(file) {
  const address = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = address
    await image.decode()
    if (!image.naturalWidth || !image.naturalHeight) throw new Error('empty')
    return { image, done: () => URL.revokeObjectURL(address) }
  } catch (error) {
    URL.revokeObjectURL(address)
    throw new PhotoProblem(photoFileKind(file) === 'heic' ? PHOTO_WORDS.heic(file.name) : PHOTO_WORDS.unreadable(file.name))
  }
}

export function draw(image, side) {
  const scale = Math.min(1, side / Math.max(image.naturalWidth, image.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
  const pen = canvas.getContext('2d', { willReadFrequently: true })
  pen.imageSmoothingQuality = 'high'
  pen.drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas
}

// A JPEG has no see-through parts: they would come out black, and black ink on them with them.
function onWhite(canvas) {
  const pen = canvas.getContext('2d')
  pen.globalCompositeOperation = 'destination-over'
  pen.fillStyle = '#ffffff'
  pen.fillRect(0, 0, canvas.width, canvas.height)
  return canvas
}

function seeThrough(canvas) {
  const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height)
  for (let i = 3; i < data.length; i += 4) if (data[i] < 250) return true
  return false
}

// Small and already of a kind the server takes: sent as it is.
const smallAlready = (kind, file, image) => ['jpeg', 'png', 'webp'].includes(kind) && file.size <= 2 * 1024 * 1024 && Math.max(image.naturalWidth, image.naturalHeight) <= PHOTO_RULES.maxSide

/**
 * The photo as it is sent: a Blob of at most 8 MB. Throws a PhotoProblem in plain words. sides: the longest side tried, in
 * turn, until it fits; asIs(kind, file, image): whether it goes untouched.
 */
export async function readyPhoto(file, { sides = [PHOTO_RULES.maxSide, 1800, 1200], asIs = smallAlready } = {}) {
  const kind = photoFileKind(file)
  if (!kind) throw new PhotoProblem(PHOTO_WORDS.notPhoto(file?.name))
  const { image, done } = await open(file)
  try {
    if (asIs(kind, file, image)) return file
    for (const side of sides) {
      const canvas = draw(image, side)
      const blob = kind !== 'jpeg' && kind !== 'heic' && seeThrough(canvas) ? await toBlob(canvas, 'image/png') : await toBlob(onWhite(canvas), 'image/jpeg', 0.92)
      if (!blob) throw new PhotoProblem(PHOTO_WORDS.unreadable(file.name))
      if (blob.size <= PHOTO_RULES.maxBytes) return blob
    }
    throw new PhotoProblem(PHOTO_WORDS.tooLarge(file.name))
  } finally { done() }
}

/** One photo, opened and sent → { url, width, height } of the stored copy. */
export default async function uploadPhoto(file, options) {
  const done = holdRelease()
  try { return await sendPhoto(file, options) } finally { done() }
}
async function sendPhoto(file, { signal, to = '/sbupload/photo', headers = uploadHeaders } = {}) {
  const blob = await readyPhoto(file)
  if (navigator.onLine === false) throw new PhotoProblem(PHOTO_WORDS.offline)
  const form = new FormData()
  form.append('file', blob, 'photo')
  let answer
  try {
    answer = await fetch(to, { method: 'POST', headers: headers(), body: form, signal })
  } catch (error) {
    if (error?.name === 'AbortError') throw error
    throw new PhotoProblem(PHOTO_WORDS.failed(file.name))
  }
  const body = await answer.json().catch(() => null)
  if (!answer.ok || !body?.url) throw new PhotoProblem(body?.message || PHOTO_WORDS.failed(file.name))
  return { url: body.url, width: body.width, height: body.height }
}

/**
 * Several, three at a time: → { sent: [{ url, width, height, file }] in the order given, refused: [words] }. One that cannot
 * be sent never stops the others. onProgress hears { done, total } as each one ends.
 */
export async function uploadPhotos(files, { signal, onProgress = () => {}, upload = uploadPhoto } = {}) {
  const sent = new Array(files.length)
  const refused = []
  let next = 0
  let done = 0
  const total = files.length
  onProgress({ done, total })
  const work = async () => {
    while (next < total && !signal?.aborted) {
      const at = next++
      try {
        sent[at] = { ...(await upload(files[at], { signal })), file: files[at] }
      } catch (error) {
        if (error?.name === 'AbortError') return
        refused.push(error instanceof PhotoProblem ? error.message : PHOTO_WORDS.failed(files[at].name))
      }
      onProgress({ done: ++done, total })
    }
  }
  await Promise.all(Array.from({ length: Math.min(PHOTO_RULES.together, total) }, work))
  return { sent: sent.filter(Boolean), refused: [...new Set(refused)] }
}
