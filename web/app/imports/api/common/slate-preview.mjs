import { workshopToSlate } from 'slateboxjs/workshops/model'
import { cardsPredateLook, workshopOrigin, workshopStyle } from './workshop-look.mjs'
import { slateBoards } from './slate-boards.mjs'

// A slate's notes with its boards' notes beside them, for readers that want words and places (the
// server's slate read, the Mermaid import's "what is drawn now"). A workshop slate keeps its lanes and
// cards in creative.model. This is NOT a picture of the boards: a plan or a budget is drawn by its kit,
// so a slate's card draws its boards with the one renderer (ui/components/workshop/boardRender.js).
// The result is a private copy. It is never saved.
// `layout(workshop)`: the layout each board is drawn in (a phone's stacked lanes, for the server's first view of a public
// slate: server/first-load/canvas-shell-board.mjs); left out, each board's own.
export function slatePreview(slate, { layout } = {}) {
  const preview = structuredClone(slate)
  preview.options = { ...preview.options }
  preview.options.containerStyle = { backgroundColor: '#ffffff', ...preview.options.containerStyle }
  preview.nodes = Array.isArray(preview.nodes) ? preview.nodes : []
  const model = preview.creative?.model
  if (model?.kind === 'workshop' && model.workshop) {
    try {
      // Every stored note is the slate's own. Where one already has a workshop note's name, the
      // workshop's note takes another id, as it does on the canvas.
      const own = preview.nodes
      const origin = workshopOrigin(preview.options, own)
      const beside = own.map(node => node?.options?.id).filter(id => typeof id === 'string')
      // A slate made before the card look draws its cards as it did then (workshop-look.mjs cardsPredateLook).
      const style = workshopStyle(own, { plainCards: cardsPredateLook(slate) })
      preview.nodes = [...own, ...workshopToSlate(model.workshop, { native: true, origin, style, beside, ...(layout && { layout: layout(model.workshop) }) }).nodes]
      // A slate of many boards draws each further board where it sits, its notes named in its scope (b2:lane-…).
      for (const board of slateBoards(slate).slice(1)) {
        if (!board.origin) continue
        try { preview.nodes.push(...workshopToSlate(board.model.workshop, { native: true, origin: board.origin, style, scope: board.id, ...(layout && { layout: layout(board.model.workshop) }) }).nodes) }
        catch { /* A board this build cannot draw is left off the card. */ }
      }
      preview.drawnFromModel = true
    } catch {
      // A model this build cannot draw leaves the card with the slate's own notes rather than failing the whole list.
    }
  }
  return preview
}
