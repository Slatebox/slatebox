// The pages of a presentation's PDF and slides for its steps in 3D: each is the step as the talk shows it once it has
// risen. One hidden player for the whole file, the same as the talk's, so a page matches the screen; the style's captions
// are drawn on top by the engine, where the flat page has them. docs/3d.md.
import { Slatebox } from 'slateboxjs'
import { liftField } from '../../../api/common/presentation-lift.mjs'
import { mountLiveDeck } from './livePresenter.mjs'
import { loadLift } from './liftLoader.mjs'
import { captionIds, slateParts } from './liftMoves.mjs'
import { DECK_STAGE_HEIGHT } from './presentationCamera.mjs'

// The page's own stage (presentationCamera.mjs slidePage), so the step rests here as it does on its page.
const STAGE = { width: Math.round((DECK_STAGE_HEIGHT * 16) / 9), height: DECK_STAGE_HEIGHT }

/**
 * → { page(index, { width, height, words }) → PNG bytes, or null where the step stays flat; close() }, or null when this
 * browser cannot draw 3D. picture(index, width, height) → the scene alone, a small picture for the editor's strip, or null. words(nodes) → a see-through picture of just those notes on the same page.
 */
export async function openLiftStills({ engine, slateJSON, deck, load = loadLift }) {
  const host = document.createElement('div')
  Object.assign(host.style, { position: 'fixed', left: '-20000px', top: '0', width: `${STAGE.width}px`, height: `${STAGE.height}px`, pointerEvents: 'none' })
  host.setAttribute('aria-hidden', 'true')
  host.inert = true
  document.body.appendChild(host)
  let player = null
  const close = () => { player?.destroy(); player = null; host.remove() }
  try {
    const steps = deck.steps.map((step) => ({ ...step, ...liftField(step) }))
    player = await mountLiveDeck({ host, Slatebox, slateJSON, deck: { ...deck, steps }, reduced: true, lift: { load } })
  } catch (error) {
    close()
    console.warn('3D pages could not be drawn; they are flat:', error?.message || error)
    return null
  }
  // (the slate comes as text where Present's own copy is handed over, stageCopy.mjs)
  const { nodes } = slateParts(typeof slateJSON === 'string' ? JSON.parse(slateJSON) : slateJSON)
  const all = engine?.nodes?.allNodes ?? []
  return {
    close,
    async picture(index, width, height) {
      const shown = await (await player?.still(index))?.snapshot(width, height)
      return shown?.size ? shown : null
    },
    async page(index, { width, height, ground, words }) {
      const layer = await player.still(index)
      if (!layer) return null
      const shown = await layer.snapshot(width, height)
      if (!shown?.size) return null
      const canvas = document.createElement('canvas')
      Object.assign(canvas, { width, height })
      const ink = canvas.getContext('2d')
      const own = new Set(captionIds(deck.steps[index], nodes))
      const said = all.filter((node) => own.has(String(node.id ?? node.options?.id)))
      // words over a space of their own scene may stand there in another ink
      const inks = layer.inks(index)
      const lent = said.filter((node) => inks.has(String(node.id ?? node.options?.id)) && node.text?.attr).map((node) => ({ node, was: node.text.attr('fill') }))
      let spoken = []
      try {
        lent.forEach(({ node }) => node.text.attr('fill', inks.get(String(node.id ?? node.options?.id))))
        if (said.length) spoken = [await words(said)]
      } finally { lent.forEach(({ node, was }) => node.text.attr('fill', was)) }
      for (const picture of [await ground(), shown, ...spoken]) {
        const drawn = await createImageBitmap(picture instanceof Blob ? picture : new Blob([picture], { type: 'image/png' }))
        ink.drawImage(drawn, 0, 0, width, height)
        drawn.close?.()
      }
      const blob = await new Promise((resolve) => { canvas.toBlob(resolve, 'image/png') })
      return blob?.size ? new Uint8Array(await blob.arrayBuffer()) : null
    },
  }
}
