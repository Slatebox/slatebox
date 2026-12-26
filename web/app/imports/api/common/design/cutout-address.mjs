// Where a cut-out keeps the photo it was made from: in its own picture's address (design/cutout.mjs). Its few readers that load
// with every slate take only this file. Pure, no imports.
//
// A cut-out note's picture address carries the original's after a '#'. A browser and a server both leave that part off
// when they fetch the picture, so every page, export and older tab draws the cut-out as any picture; and because it is
// part of the one address, undo, a copied note, a copied slate and a teammate's page all keep the two together, and a
// new picture put on the note leaves no old original behind. The stored original stays: the clean-up of unused files
// (server/common/upload-removal.mjs) reads any address a note names, this one too.
const MARK = '#cut-from='
const MAX_ADDRESS = 2000
const SPARE = `https://${'x'.repeat(200)}` // as long as a stored cut-out's own address gets

/** The picture's own address, without what is kept after '#'. */
export const pictureOnly = (address) => String(address ?? '').split('#')[0]

/** The address of the photo a cut-out was made from, or null when this picture is not a cut-out. */
export function originalOf(address) {
  const text = String(address ?? '')
  const at = text.indexOf(MARK)
  if (at < 0) return null
  try {
    const from = decodeURIComponent(text.slice(at + MARK.length))
    return /^(https?:\/\/|\/)\S/i.test(from) && !from.startsWith('//') ? from : null
  } catch {
    return null
  }
}

/** The cut-out's address, with the original kept in it. A cut-out cut again keeps the first photo. */
export function withOriginal(cutOut, picture) {
  const from = originalOf(picture) ?? pictureOnly(picture)
  // (encodeURIComponent leaves ' ( ) as they are; withoutOriginals ends at them)
  const kept = encodeURIComponent(from).replace(/['()]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)
  const address = `${pictureOnly(cutOut)}${MARK}${kept}`
  return address.length <= MAX_ADDRESS ? address : null
}

/** Text (a slate drawn as an SVG) with the originals' addresses taken out: a file sent on carries only what it shows. */
export const withoutOriginals = (text) => String(text ?? '').replace(/#cut-from=[^"'\s<>)]*/g, '')

/**
 * Whether every address a picture carries passes: its own, and the original's after '#'. An address with anything else
 * after '#' does not. allowed: (address) → boolean.
 */
export function everyAddress(address, allowed) {
  const from = originalOf(address)
  if (!from) return !String(address ?? '').includes('#') && Boolean(allowed(address))
  return Boolean(allowed(pictureOnly(address)) && allowed(from))
}
