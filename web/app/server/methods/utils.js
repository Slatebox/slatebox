// methods.js
import { Meteor } from 'meteor/meteor'
import { check, Match } from 'meteor/check'
import { optimize } from '../common/svgo.cjs'
import { drawPicture } from '../common/picture-worker.mjs'
import { turns } from '../common/picture-turns.mjs'
import CONSTANTS from '../../imports/api/common/constants'
import { fetchPublicImage, safeFetch } from '../common/safe-fetch.mjs'
import { readStoredFile } from '../common/fileStore'
import { isRasterImage } from '../common/upload-kinds.mjs'
import { base64Cache } from '../common/base64-cache.mjs'

const imageTypes = { png: 'image/png', jpeg: 'image/jpeg', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' }

// A file from an address is held here twice for a moment (its bytes, and the text the browser gets), so few are fetched
// at once and one is turned into text at a time. People take turns; one that waits holds nothing but its address.
const fetching = turns({ running: 4, each: { count: 100 }, all: { count: 2000 } })
const answering = turns({ all: { count: 4 } })
// The longer side of a picture sent back, as a photo's is (photo-clean.mjs), and the most bytes of one.
const MAX_SIDE = 2560
const MAX_BYTES = 16 * 1024 * 1024

const method = {}

// A file at a public https address, as a data url: a PDF as it is, an image re-encoded at the
// quality asked for. The address and every redirect are checked (safe-fetch.mjs).
method[CONSTANTS.methods.utils.base64StringFromRemoteUrl] = async (opts) => {
  check(opts, Match.ObjectIncluding({ type: String, url: String, compressionLevel: Match.Maybe(Match.Integer), quality: Match.Maybe(Match.Integer) }))
  const { url } = opts
  const compressionLevel = Math.min(Math.max(opts.compressionLevel ?? 9, 0), 9)
  const quality = Math.min(Math.max(opts.quality ?? 50, 1), 100)
  const isPdf = /^(application\/)?pdf$/.test(opts.type)
  const imgType = opts.type.replace(/^image\//, '')
  if (!isPdf && !imageTypes[imgType]) throw new Meteor.Error('base64-conversion-failed', 'That file type cannot be read.')
  const user = await Meteor.userAsync()
  if (!user) return null
  const cacheKey = `${opts.type}:${url}`
  const cachedResult = base64Cache.get(cacheKey)
  if (cachedResult) return cachedResult
  const encode = async () => {
    // A file this app stored in its database is read from there (fileStore.js).
    const stored = await readStoredFile(url)
    if (stored && !(isPdf ? stored.contentType === 'application/pdf' : Object.values(imageTypes).includes(stored.contentType))) throw new Error('That file is not of the type asked for.')
    if (isPdf) {
      const { bytes } = stored ?? await safeFetch(url, { contentTypes: ['application/pdf'] })
      return answering({}, () => `data:application/pdf;base64,${bytes.toString('base64')}`)
    }
    const { bytes } = stored ?? await fetchPublicImage(url)
    return answering({}, async () => {
      if (imgType === 'gif') return `data:image/gif;base64,${bytes.toString('base64')}`
      // The bytes are the remote server's, whatever type it claimed: never an SVG, which sharp would draw.
      if (!isRasterImage(bytes)) throw new Error('That address is not a PNG, JPEG, GIF or WEBP image.')
      const as = imgType === 'jpg' ? 'jpeg' : imgType
      const { data } = await drawPicture(bytes, { who: user._id, failOn: 'warning', maxSide: MAX_SIDE, maxMadeBytes: MAX_BYTES, as, options: as === 'png' ? { compressionLevel } : { quality } })
      return `data:${imageTypes[imgType]};base64,${data.toString('base64')}`
    })
  }
  let base64
  try {
    base64 = await fetching({ who: user._id }, encode)
  } catch (err) {
    throw new Meteor.Error('base64-conversion-failed', err.message)
  }
  if (Buffer.byteLength(base64) < 10 * 1024 * 1024) base64Cache.set(cacheKey, base64)
  return base64
}

method[CONSTANTS.methods.utils.optimizeSVG] = async (svg) => {
  check(svg, String)
  const user = await Meteor.userAsync()
  if (user && svg.length <= 2 * 1024 * 1024) {
    return optimize(svg).data
  }
  return null
}

// Whether a public https address answers. Private, loopback and metadata addresses are never asked.
method[CONSTANTS.methods.utils.urlExists] = async (url) => {
  check(url, String)
  const user = await Meteor.userAsync()
  if (!user) return null
  try {
    await safeFetch(url, { maxBytes: 5 * 1024 * 1024, timeoutMs: 8000 })
    return true
  } catch {
    return false
  }
}

Meteor.methods(method)
