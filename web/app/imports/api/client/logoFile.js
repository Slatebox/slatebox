// The file somebody picks for their logo, made ready before it is sent, as the server makes one from a brand kit (server/design/team-logo.mjs):
// its see-through edges are cut off, and where a page has its colors it is drawn on a plate. A file that needs neither is sent as it is.
// Loaded when a logo is picked (components/photos/PhotoLayer.jsx).
import { besidePage } from '../common/design/act.mjs'
import { LOOK_SIDE, logoLook, plateOf } from '../common/design/logo-look.mjs'
import { readPages } from '../common/design/pages.mjs'
import { logosOn, lostIn } from '../common/design/room.mjs'
import { PHOTO_RULES } from '../common/photos/photos.mjs'
import { draw, open, toBlob } from './uploadPhoto'

/** What a picked file is: { width, height, inks, nothing (there is nothing to see in it), plated: { width, height }, own() → the file to send, onPlate() → the one on its plate }. */
export async function readLogo(file) {
  const { image, done } = await open(file)
  try {
    const whole = draw(image, PHOTO_RULES.maxSide), { cut, inks, nothing = false } = logoLook(((small) => small.getContext('2d').getImageData(0, 0, small.width, small.height))(draw(image, LOOK_SIDE)))
    const [x, y, width, height] = cut ? [cut.x * whole.width, cut.y * whole.height, cut.width * whole.width, cut.height * whole.height].map(Math.round) : [0, 0, whole.width, whole.height], plate = plateOf({ width, height }, inks)
    const drawn = async (on) => {
      const canvas = document.createElement('canvas'), pen = canvas.getContext('2d'), pad = on?.pad ?? 0
      canvas.width = width + pad * 2
      canvas.height = height + pad * 2
      if (on) { pen.fillStyle = on.fill; pen.beginPath(); pen.roundRect(0, 0, canvas.width, canvas.height, on.round); pen.fill() }
      pen.drawImage(whole, x, y, width, height, pad, pad, width, height)
      return new File([await toBlob(canvas, 'image/png')], file.name, { type: 'image/png' })
    }
    return { width, height, inks, nothing, plated: { width: plate.width, height: plate.height }, own: async () => (cut ? drawn(null) : file), onPlate: () => drawn(plate) }
  } finally { done() }
}

/** Which of the two a design needs: on a page and its other sizes (logoOn), or in the place it keeps for a logo (noteId). */
export function logosNeeded(nodes, { width, height, inks, plated }, { logoOn = null, noteId = null }) {
  const pages = readPages(nodes)
  if (noteId) {
    const page = pages.find((one) => one.parts.some((o) => o.id === noteId)), place = page?.parts.find((o) => o.id === noteId)
    return place && lostIn(page, place, inks) ? ['onPlate'] : ['own']
  }
  const photo = { width, height, inks, plated: { ...plated, plate: true } }, on = logosOn(pages, logoOn, photo, (box, page) => besidePage(nodes, page, box))
  return [...new Set((on?.places ?? []).map((one) => (one.photo.plate ? 'onPlate' : 'own')))]
}

/** The files to send for a picked logo, and, once they are sent, the one photo they are → { files, photo(sent) }, or { nothing: true }. */
export async function logoToSend(file, nodes, where) {
  const read = await readLogo(file)
  if (read.nothing) return { nothing: true }
  const need = logosNeeded(nodes, read, where), files = await Promise.all((need.length ? need : ['own']).map((which) => read[which]())), which = new Map(files.map((one, i) => [one, need[i] ?? 'own']))
  return {
    files,
    photo(sent) {
      const [own, onPlate] = ['own', 'onPlate'].map((kind) => sent.find((one) => which.get(one.file) === kind))
      const plated = onPlate && { ...onPlate, inks: [], plate: true }
      return own ? { ...own, inks: read.inks, ...(plated && { plated }) } : plated
    },
  }
}
