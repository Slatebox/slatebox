import {
  exportPresentationSvg,
  extractPresentationLayout,
  findPresentationBackground,
  resolvePresentationViewport,
} from './presentationRuntime.mjs'
import { forExport } from '../../common/slatePicture.mjs'
import { isDecoration, wornStyle } from './presentationBake.mjs'
import { STYLE_ART, STYLE_WORN } from './presentationFraming.mjs'
import { followsTheme } from '../../common/canvasTheme.mjs'
import { previewFrame } from './previewFrame.mjs'
import { hiddenNotes, onHiddenChange } from '../../common/hiddenNotes.mjs'
import { wordless } from '../../../api/common/slate-layout-core.mjs'
import { waitsForPhoto } from '../../../api/common/design/empty-place.mjs'
import { withoutOriginals } from '../../../api/common/design/cutout-address.mjs'
import { newlyHidden, untold } from './untold.mjs'
import { sameOrient, stageCopy } from './stageCopy.mjs'
import { workshopScenes } from './workshopScenes.mjs'

const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })

/**
 * A workshop is drawn on the canvas a moment after the slate opens (a reload straight into a
 * live presentation can get here first). Wait, briefly, for the notes the presentation needs.
 */
async function whenDrawn(slate, nodeIds) {
  if (!nodeIds.length) return
  const engine = slate?.v2 || slate
  for (let tries = 0; tries < 40; tries += 1) {
    if (nodeIds.every((id) => engine?.nodes?.one?.(id))) return
    await pause(150)
  }
}

/** A drawing without the words of these notes (a design's places that still wait for a photo); the notes stay. */
function withoutWordsOf(svg, ids) {
  if (!svg || !ids.length) return svg
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml'), those = new Set(ids)
  doc.querySelectorAll('[data-node-id]').forEach((note) => { if (those.has(note.getAttribute('data-node-id'))) [...note.children].filter((part) => part.tagName.toLowerCase() === 'text').forEach((text) => text.remove()) })
  return new XMLSerializer().serializeToString(doc)
}

/**
 * What the presenter plays over: the slate's own SVG, as the slate is now, and the layout of its
 * notes (the analysis the presentation's viewpoints are built from).
 *
 * Returns { svg, rawSvg, orient, layout, backgroundImage }: `rawSvg` is the export before it is
 * fitted (the picture of a published deck's link, framed on the notes where the slate wears a style); `backgroundImage` is the slate's background picture,
 * which the presenter shows behind the drawing. `workshop`: the slate's boards (presentedBoards). A quiz among them is
 * drawn one question at a time, each on its own board (questionStage.js).
 */
export default async function prepareSlateSurface(live, { drawn = [], workshop = null } = {}) {
  await whenDrawn(live, drawn)
  const asks = workshopScenes(workshop).some((scene) => scene.was)
  const stage = asks ? await (await import('./questionStage')).default(live, workshop) : null
  try { return await surfaceOf(stage?.slate ?? live) } finally { stage?.close() }
}
async function surfaceOf(slate) {
  // The surface (and a published presentation's picture) holds the slate's own colours, not the
  // ink lifted for the dark canvas, and none of the live overlays (collaborators' cursors and name tags,
  // the grid): the export's clone is made inside forExport (withNativeInk, slatePicture.mjs). A cut-out in it does not name the photo it was
  // made from: a published talk's drawing goes to strangers. The words a board writes beside its columns are in their own colors in it: the stage
  // it stands on sets them (boardWordsOn.mjs).
  const draw = async (picked) => await forExport(() => exportPresentationSvg(slate, { skipOptimize: true, drawBorder: true, deferAnimations: true }), { slate, picked, shown: { clear: true } })
  const notes = (slate.v2 || slate).nodes?.allNodes || [], hidden = hiddenNotes(slate)
  const waiting = notes.filter((node) => waitsForPhoto(node.options)).map((node) => String(node.options.id))
  const { svg: drawnSvg, orient } = await draw(false), rawSvg = withoutWordsOf(withoutOriginals(drawnSvg), waiting)
  if (!rawSvg || !orient) throw new Error('The slate could not be drawn for presenting.')

  const svgDoc = new DOMParser().parseFromString(rawSvg, 'image/svg+xml')
  const svgElement = svgDoc.querySelector('svg')
  svgElement.style.backgroundColor = 'transparent'

  const frame = previewFrame(notes.filter((node) => !hidden.has(node.options?.id)))
  // (the picture has the slate's own background, unlike the stage: on one that is not white, a board's words take their color from it)
  const preview = frame || !followsTheme((slate.v2 || slate).options?.containerStyle)
    ? withoutWordsOf(withoutOriginals((await forExport(() => exportPresentationSvg(slate, { skipOptimize: true, drawBorder: true, deferAnimations: true, frame }), { slate })).svg), waiting) || rawSvg
    : rawSvg

  // A worn style's decoration is marked in the drawing itself, so an overview can frame the notes and not the decoration
  // wherever the drawing is shown (a follower's page and a published one have no slate to ask).
  const decoration = new Set(notes.filter(isDecoration).map((node) => String(node.options.id)))
  if (wornStyle({ options: (slate.v2 || slate).options })) svgElement.setAttribute(STYLE_WORN, '1')
  if (decoration.size) {
    svgElement.querySelectorAll('[data-node-id]').forEach((element) => {
      if (decoration.has(element.getAttribute('data-node-id'))) element.setAttribute(STYLE_ART, '1')
    })
  }

  // The export's own background is shown behind the drawing, not inside it.
  let backgroundImage = null
  const exportBackground = findPresentationBackground(svgElement)
  if (exportBackground) {
    if (exportBackground.tagName.toLowerCase() === 'image') {
      backgroundImage = exportBackground.getAttribute('href') || exportBackground.getAttribute('xlink:href') || null
    }
    exportBackground.remove()
  }

  // slateboxjs 3 exports nodes in absolute canvas coordinates. Keep that origin when fitting
  // the SVG: a zero-based viewBox leaves canvases around the default 10,000 origin blank.
  // Notes a board still hides are not in the drawing, but their room is: when one is answered during the talk, it is
  // drawn there and nothing else moves.
  const whole = hidden.size ? /viewBox="([^"]*)"/.exec((await draw(true)).svg)?.[1] : null
  const viewport = resolvePresentationViewport(whole ?? svgElement.getAttribute('viewBox'), orient)
  svgElement.setAttribute('viewBox', `${viewport.x} ${viewport.y} ${viewport.width} ${viewport.height}`)
  svgElement.setAttribute('width', `${viewport.width}`)
  svgElement.setAttribute('height', `${viewport.height}`)
  svgElement.setAttribute('preserveAspectRatio', 'xMidYMid meet')
  svgElement.style.width = `${viewport.width}px`
  svgElement.style.height = `${viewport.height}px`

  // The layout is measured from the same origin as the fitted SVG, so a viewpoint's box is
  // where its notes are drawn.
  const origin = { ...orient, left: viewport.x, top: viewport.y }
  return {
    svg: new XMLSerializer().serializeToString(svgDoc),
    rawSvg: preview,
    orient: origin,
    layout: wordless(extractPresentationLayout(slate, { orientData: origin }), new Set([...hidden, ...waiting])),
    backgroundImage,
  }
}

/**
 * Take the copy of the slate that is on the stage again (setPresentation: currentPresentation's), on the step it is on: the
 * live stage's, and the drawing when the slate's bounds did not move (the steps are framed in them). drawn: as above.
 * A note hidden only since the steps were made (untold.mjs) leaves them too. onRaw(svg): the export as it is now, for a snapshot.
 */
export async function retakeStage(slate, setPresentation, { drawn = [], workshop = null, alive = () => true, onRaw } = {}) {
  setPresentation((prev) => (prev.slateJSON ? { ...prev, slateJSON: stageCopy(slate) } : prev))
  try {
    const surface = await prepareSlateSurface(slate, { drawn, workshop })
    if (!alive()) return
    onRaw?.(surface.rawSvg)
    setPresentation((prev) => {
      if (!prev.slateSVG) return prev
      const now = sameOrient(prev.orientData, surface.orient) ? { ...prev, slateSVG: surface.svg } : prev
      const lost = newlyHidden(prev.presentationData, surface.layout)
      if (!lost.size) return now
      return { ...now, slateSVG: surface.svg, orientData: surface.orient, presentationData: surface.layout, viewpoints: untold(prev.viewpoints, lost, surface.layout), deckLook: untold(prev.deckLook, lost, surface.layout) }
    })
  } catch { /* the drawing stays as it was */ }
}

const LOOK_EVERY = 150, LOOKS = 14 // (ms; a card glides for 180 ms, and a board is watched for 2 s: a slow one sets its card off late)
/** Calls rested() when no note has moved between two looks, and again each time the notes come to rest somewhere else. */
async function watchRest(slate, alive, rested) {
  const places = () => ((slate?.v2 || slate)?.nodes?.allNodes ?? []).map((node) => node.svgGroup?.node?.getAttribute('transform')).join('|')
  let was = null, drawn = null
  for (let look = 0; look < LOOKS; look += 1) {
    await pause(LOOK_EVERY)
    if (!alive()) return
    const now = places()
    if ((now === was || look === LOOKS - 1) && now !== drawn) { drawn = now; await rested() }
    was = now
  }
}
/**
 * The stage takes its slate again when a board lets a note go or hides one again: at once, so that nothing hidden stays on it,
 * and once more when the board's cards have come to rest where that change put them. boards(): the slate's boards now; setPresentation, onRaw: as above. → stop()
 */
export function stageFollowsHidden(slate, setPresentation, { boards = () => null, onRaw } = {}) {
  let gone = false, newest = 0
  const changed = async () => {
    const mine = ++newest, alive = () => !gone && mine === newest, take = () => retakeStage(slate, setPresentation, { workshop: boards(), alive, onRaw })
    await take()
    await watchRest(slate, alive, take)
  }
  const stop = onHiddenChange(slate, changed)
  return () => { gone = true; stop() }
}
