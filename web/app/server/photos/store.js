// A person's own photos, cleaned and kept: the one service behind the editor's paste, drop and buttons (/sbupload/photo),
// slates.addPhoto (deps.photos in actions/mount.js), an imported diagram's pictures and photos added through a link.
// The editor and slates.addPhoto share one limiter: 60 photos a person an hour, however they arrive.
import { cleanPhoto } from '../common/photo-clean.mjs'
import { deleteStoredFile, newUploadKey, storedFileBase, storeFile } from '../common/fileStore'
import { createHourlyLimit } from '../media/media-lookup.mjs'
import { PICTURE_KINDS } from '../diagram-import/pictures.mjs'
import { removeUploadNow } from '../upload-removal'
import { PHOTO_LIMITS } from '../actions/photos.mjs'

// A stored photo's address as a note names it: https in full; a self-host served over plain http
// names the path on the app (/files/...), which the engine takes and every browser on it opens.
function photoAddress(url) {
  if (/^https:\/\//.test(url)) return url
  try {
    return new URL(url).pathname
  } catch {
    return url
  }
}

export const photoStore = Object.freeze({
  clean: (bytes, { who } = {}) => cleanPhoto(bytes, { who }),
  // A diagram import's pictures (diagram-import/pictures.mjs): cleaned the same way, a GIF's first frame too.
  cleanPicture: (bytes, { who } = {}) => cleanPhoto(bytes, { kinds: PICTURE_KINDS, who }),
  async store({ userId, bytes, type, ext, dryRun = false }) {
    const key = newUploadKey(userId, ext)
    const url = dryRun ? `${storedFileBase()}/${key}` : await storeFile({ body: bytes, key, contentType: type })
    return { key, url: photoAddress(url) }
  },
  // One whose adding did not go through: gone at once when nothing names it. An error is no proof that nothing was saved, so a
  // photo that something names, or that can't be asked about, stays and is looked at again later.
  remove: removeUploadNow,
  // One that must stop opening whatever names it: a join card's old code.
  removeAtOnce: (key) => deleteStoredFile(key),
  limit: createHourlyLimit({ perHour: PHOTO_LIMITS.perHour }),
})
