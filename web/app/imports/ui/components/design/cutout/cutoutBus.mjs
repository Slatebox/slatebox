// Where Cut out is asked for (the note's More menu, Ask Slatebox, a link an agent gave) meets where it opens (the
// canvas's CutOutHost). The canvas says which photos it has and which are selected; everyone else only asks. Small and
// without the card, which loads the first time it is opened.
import { CUT_OUT_NOT_NOW, CUT_OUT_NOT_THIS, canCutOut, cutOutOpened, pickPhotos } from '../../../../api/common/design/cutout.mjs'

let host = null
const waiting = new Set()

/** host: { notes() → options of every note this person may change (not one a board or a recipe keeps), selected() → ids, open(nodeId, { what }) }. → a function that leaves. */
export function setCutOutHost(next) {
  host = next
  for (const hear of [...waiting]) hear()
  return () => { if (host === next) host = null }
}

/** { count, selected } of the photos here that can be cut out, or null where cutting out is off or not allowed. */
export function picturesHere() {
  if (!host) return null
  try {
    const photos = host.notes().filter(canCutOut)
    const selected = host.selected()
    return { count: photos.length, selected: photos.filter((o) => selected.includes(o.id)).length }
  } catch {
    return null
  }
}

/** hear() runs when a canvas arrives: a chat drawn again as the page opens can come before it. → a function that leaves. */
export function onCutOutHost(hear) {
  waiting.add(hear)
  return () => waiting.delete(hear)
}

/** The photos a message may mean (pickPhotos), or [] with no canvas. */
export const photosFor = (what) => (host ? pickPhotos(host.notes(), { selected: host.selected(), what }) : [])

/** Opens the card on a note. → whether there was a canvas to open it on. */
export function openCutOut(nodeId, options = {}) {
  if (!host) return false
  host.open(nodeId, options)
  return true
}

/** Asked in words about this very photo: its card opens. → what is said back. */
export function askCutOut(nodeId, { what = '', left = '' } = {}) {
  if (!host) return CUT_OUT_NOT_NOW
  const photo = host.notes().find((o) => o.id === nodeId)
  if (!canCutOut(photo)) return CUT_OUT_NOT_THIS
  host.open(nodeId, { what })
  return cutOutOpened(photo, what, left)
}

/** A message that asks for a cut-out and can mean one photo only: its card opens at once. → what is said back, or null: the person chooses in the chat's card. */
export function cutOutNow(intent) {
  const what = intent?.intent === 'picture.cutOut' ? intent.args?.what ?? '' : null
  const photos = what === null ? [] : photosFor(what)
  return photos.length === 1 ? askCutOut(photos[0].id, { what, left: intent.args?.left }) : null
}
