// POST /sbupload/photo: one photo from the editor (pasted, dropped or picked), as a form's `file`, signed in with the
// Meteor login token in a header (server/sbImages.js) → { url, width, height } of the stored copy. The same photo service
// as slates.addPhoto (store.js): at most 8 MB, 60 an hour a person, upright, 2560 pixels, no location. 404 while the studio is off. Pure: the switch, the token
// check, the form reader and the store are given.
import { uploadErrorResponse } from '../common/upload-errors.mjs'

export const PHOTO_HOURLY_WORDS = 'You have added 60 photos in the last hour. Try again later.'

export function photoUpload({ on = () => true, signedInUser, readFile, photos, log = () => {} }) {
  const refuse = (res, status, message) => res.status(status).json({ message })
  return async (req, res) => {
    res.set('Cache-Control', 'no-store')
    if (!on()) return refuse(res, 404, 'Adding photos this way is not turned on on this server.')
    let stored = null
    try {
      const user = await signedInUser(req)
      if (!user) return refuse(res, 401, 'Sign in to add photos.')
      await readFile(req, res)
      if (!req.file?.buffer?.length) return refuse(res, 400, 'No photo was sent.')
      if (!photos.limit.take(user._id)) return refuse(res, 429, PHOTO_HOURLY_WORDS)
      const cleaned = await photos.clean(req.file.buffer, { who: user._id })
      stored = await photos.store({ userId: user._id, bytes: cleaned.bytes, type: cleaned.type, ext: cleaned.ext })
      return res.status(200).json({ url: stored.url, width: cleaned.width, height: cleaned.height })
    } catch (error) {
      if (error?.name === 'PhotoRefused') return refuse(res, error.status, error.message)
      const answer = uploadErrorResponse(error)
      if (answer) return refuse(res, answer.status, answer.status === 413 ? 'Photos must be under 8 MB.' : answer.text)
      log('Photo upload failed', error?.message)
      return refuse(res, 500, 'The photo could not be sent. Try again.')
    }
  }
}
