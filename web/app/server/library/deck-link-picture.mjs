// The first step of a published presentation as its link's picture (presentation-og.mjs): what the player's camera comes to rest
// on, on a screen as wide as the picture, with its words. A step whose words would be too small to read in a chat shows the
// readable part of what it frames instead (slate-link-frame.mjs), as a slate's link does. An SVG, or null when it cannot be
// drawn in time: then the cover without words stands in.
import { wholePages } from '../../imports/api/common/whole-notes.mjs'
import { settledView } from '../../imports/ui/components/presentations/presentationCamera.mjs'
import { deckFileSteps } from '../actions/presentations.mjs'
import { slateOfDeck } from '../common/slate-of-deck.mjs'
import { goingOn, overStrip } from './link-card.mjs'
import { madeBy, pictureForLink, readablePart, withoutComments } from './slate-og.mjs'
import { LINK_PICTURE, READABLE } from './slate-link-frame.mjs'

const usual = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)]
const meets = (note, frame) => note.x < frame.x + frame.width && note.x + note.w > frame.x && note.y < frame.y + frame.height && note.y + note.h > frame.y

/** content: a presentation's, as its readers get it. item: { title, origin, authorName }. */
export async function deckLinkPicture(content, item, faces = {}, { now = Date.now } = {}) {
  if (!content?.slate || !content.deck) return null
  try {
    const row = { ...content.deck, name: item.title }, slate = slateOfDeck(withoutComments(content.slate), row)
    return await firstStepSvg(await pictureForLink(slate, { now }), deckFileSteps(row, slate), { title: item.title, by: madeBy(item) }, faces)
  } catch {
    return null
  }
}

/** The first of a presentation's steps (actions/presentations.mjs deckFileSteps) that has a place on its slate. read: slate-og.mjs pictureForLink's. */
export async function firstStepSvg(read, steps, { title, by = null }, faces = {}) {
  const { picture } = read
  const notes = picture.nodes.map((n) => ({ id: n.id, x: n.x, y: n.y, width: n.w, height: n.h, turn: n.rotate, reads: Boolean(n.text?.trim()), pictured: Boolean(n.drawing), letters: n.text?.trim() ? n.fontSize : 0, chars: n.text?.length ?? 0, down: n.alignY }))
  const pageOf = (step) => { const { x, y, width, height, roll } = settledView({ box: step.box, camera: step.camera || { fill: step.fill }, deep: step.deep }, { aspect: LINK_PICTURE.width / LINK_PICTURE.height }); return { frame: { x, y, width, height }, roll } }
  const first = steps.find((step) => step.box)
  if (!first) return null
  const [{ page, out }] = wholePages([first], notes, { pageOf, lines: picture.lines, most: 1 })
  const gone = new Set([...(first.hide || []), ...out].map(String))
  const shown = picture.nodes.filter((n) => !gone.has(String(n.id))), here = shown.filter((n) => meets(n, page.frame))
  const sizes = here.filter((n) => n.text?.trim()).map((n) => n.fontSize || 16)
  const about = { title: title || 'A presentation', says: `Presentation · ${steps.length} ${steps.length === 1 ? 'step' : 'steps'}${by ? ` · by ${by}` : ''}` }
  // (what it opens with may be one large title over small print: the title is what is read)
  const large = sizes.length ? (Math.max(usual(sizes), Math.max(...sizes) / 2.4) * LINK_PICTURE.width) / page.frame.width : Infinity
  if (large < READABLE * 0.8 && !page.roll) return await readablePart(read, about, faces, { only: here })
  const { fades, nodes, lines } = page.roll ? { fades: {}, nodes: shown, lines: picture.lines } : goingOn({ ...picture, nodes: shown }, page.frame)
  return overStrip({ svg: await read.svg(page.frame, { ...LINK_PICTURE, of: { ...picture, nodes, lines }, ...(page.roll && { roll: page.roll }) }), ground: picture.background || '#ffffff', fades, ...about }, faces)
}
