// The preview picture of a published presentation: <YYYY>/<MM>/<DD>/present_<its id>_<generation>.png, a new generation
// each time it is drawn.

/** The file of this presentation's preview picture (whichever generation: the row it is shown by says so), or null for any other file. */
export function ownedSnapshotKey(imageUrl, assetBase, id) {
  if (!imageUrl || !assetBase || typeof id !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(id)) return null
  const base = assetBase.replace(/\/+$/, '') + '/'
  if (!imageUrl.startsWith(base)) return null
  const key = imageUrl.slice(base.length)
  if (!/^(?:\d{4}\/\d{2}\/\d{2}\/)?present_[A-Za-z0-9_-]+\.png$/.test(key)) return null
  const rest = key.split('/').pop().slice('present_'.length, -'.png'.length)
  return rest === id || (rest.startsWith(id + '_') && /^[A-Za-z0-9]+$/.test(rest.slice(id.length + 1))) ? key : null
}

export async function finishSnapshot(render, attach, discard) {
  const image = await render()
  // Publication may have been withdrawn or replaced while the image was being rendered.
  if (!await attach(image)) await discard(image.url)
}
