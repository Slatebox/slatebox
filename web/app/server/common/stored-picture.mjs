// A picture this app serves itself, read from where the app keeps it instead of over the network (the editable
// PowerPoint file's photos, actions/infographics/export.mjs). A self-hosted server's own address is often one the
// public-address fetch refuses (http, localhost, a name on the office network), and a saved note may name the picture
// by its path alone (/files/…). Only what the app serves to anyone at these addresses is read:
//   the file store (a bucket or the database: fileStore.js storedFileKey), /files/…
//   the cached images, /sbimages/<name>, and a course video's picture, /sbimages/media-posters/youtube/<id>.jpg
//   the vendor icons, /sbimages/icons/<pack>/<key>.svg
//   the app's own pictures (web/app/public), /images/<name>.png and the like
// Any other address answers null: the caller fetches it as a public one.
// MIT, runs without Meteor (the stores are handed in: actions/mount.js; scripts/stored-picture.test.mjs).

import { open, realpath } from 'node:fs/promises'
import { join, sep } from 'node:path'
import { servedFromStore } from './stored-file-headers.mjs'

/** A stored picture that cannot be read: message finishes "it is left out: ". */
export class StoredPictureError extends Error {}

const POSTER = /^\/sbimages\/media-posters\/youtube\/([A-Za-z0-9_-]{11})\.jpg$/

// Plain names in plain folders, nothing encoded: no "..", no hidden file, no other kind of file.
const PUBLIC_PICTURE = /^(?:\/[A-Za-z0-9_-][\w.-]*)+\.(?:png|jpe?g|gif|webp|svg)$/i

/** The app's own pictures by their path, from the folder it serves (folder() → its path or null): read(path, maxBytes) → bytes or null. */
export const createPublicPictureReader = (folder) => async (path, maxBytes) => {
  const root = PUBLIC_PICTURE.test(path) ? folder() : null
  if (!root) return null
  const [home, file] = await Promise.all([realpath(root), realpath(join(root, path)).catch(() => null)])
  if (!file?.startsWith(home + sep)) return null
  const handle = await open(file)
  try {
    const { size } = await handle.stat()
    if (size > maxBytes) throw new StoredPictureError(`it is larger than ${Math.round(maxBytes / 1024 / 1024)} MB`)
    return await handle.readFile()
  } finally {
    await handle.close()
  }
}

/**
 * appUrl(): the app's own address, with a trailing slash; keyOf(url) → a stored file's key or null; readFile(key,
 * maxBytes) → its bytes (more than maxBytes when it is larger) or null; cachedImage(name), vendorIcon(path),
 * poster(id) and publicPicture(path, maxBytes) → bytes or null. Answers read(url, maxBytes) → the picture's bytes, null when the app does not keep it, or
 * throws StoredPictureError when it did and cannot be had.
 */
export function createStoredPictureReader({ appUrl, keyOf, readFile, cachedImage, vendorIcon, poster, publicPicture }) {
  return async function readStoredPicture(url, maxBytes = 8 * 1024 * 1024) {
    if (typeof url !== 'string' || !url || url.length > 4000 || /^(data|blob):/i.test(url)) return null
    const app = String(appUrl()).replace(/\/*$/, '/')
    // By its path on this app: "/files/a.png" and "http://this.app/files/a.png" are the same picture.
    const path = (url.startsWith('/') && !url.startsWith('//') ? url : url.startsWith(app) ? `/${url.slice(app.length)}` : '').replace(/[?#].*$/, '')
    const key = keyOf(url.replace(/[?#].*$/, '')) ?? (path ? keyOf(`${app}${path.slice(1)}`) : null)
    let bytes
    try {
      // (a shared link's file is none of them: only the link's own address sends it)
      if (key) bytes = await servedFromStore(key, (its) => readFile(its, maxBytes))
      else if (path.startsWith('/sbimages/icons/')) bytes = await vendorIcon(path)
      else if (POSTER.test(path)) bytes = await poster(POSTER.exec(path)[1])
      else if (/^\/sbimages\/[^/]+$/.test(path)) bytes = await cachedImage(decodeURIComponent(path.slice('/sbimages/'.length)))
      else if (path) {
        bytes = await publicPicture?.(path, maxBytes)
        if (!bytes) throw new StoredPictureError('its address is not a picture on this server')
      } else return null
    } catch (error) {
      if (error instanceof StoredPictureError) throw error
      throw new StoredPictureError('it could not be read from this server\'s storage')
    }
    if (!bytes?.length) throw new StoredPictureError('it is no longer stored on this server')
    if (bytes.length > maxBytes) throw new StoredPictureError(`it is larger than ${Math.round(maxBytes / 1024 / 1024)} MB`)
    return bytes
  }
}
