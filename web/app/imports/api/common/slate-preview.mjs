import { workshopToSlate } from 'slateboxjs/workshops/model'
import { cardsPredateLook, workshopOrigin, workshopStyle } from './workshop-look.mjs'
import { MAIN_BOARD, slateBoards } from './slate-boards.mjs'

// A slate's notes with its boards' notes beside them, for readers that want words and places (the
// server's slate read, the Mermaid import's "what is drawn now"). A workshop slate keeps its lanes and
// cards in creative.model. This is NOT a picture of the boards: a plan or a budget is drawn by its kit,
// so a slate's card draws its boards with the one renderer (ui/components/workshop/boardRender.js).
// The result is a private copy. It is never saved.
// `layout(workshop)`: the layout each board is drawn in (a phone's stacked lanes, for the server's first view of a public
// slate: server/first-load/canvas-shell-board.mjs); left out, each board's own.
// `boardNotes(workshop, { origin, style, scope, beside })`: another way to draw a board as notes (server/common/drawn-document.mjs: as
// its canvas shows it); left out, the engine's plain columns.
export function slatePreview(slate, { layout, boardNotes } = {}) {
  const preview = structuredClone(slate)
  preview.options = { ...preview.options }
  preview.options.containerStyle = { backgroundColor: '#ffffff', ...preview.options.containerStyle }
  preview.nodes = Array.isArray(preview.nodes) ? preview.nodes : []
  const notesOf = (workshop, more) => boardNotes?.(workshop, more) ?? workshopToSlate(workshop, { native: true, ...more, ...(layout && { layout: layout(workshop) }) }).nodes
  const boards = slateBoards(slate)
  if (boards.length) {
    try {
      // Every stored note is the slate's own. Where one already has a workshop note's name, the
      // workshop's note takes another id, as it does on the canvas.
      const own = preview.nodes
      const beside = own.map(node => node?.options?.id).filter(id => typeof id === 'string')
      // A slate made before the card look draws its cards as it did then (workshop-look.mjs cardsPredateLook).
      const style = workshopStyle(own, { plainCards: cardsPredateLook(slate) })
      // (the first board may be gone, with others still there: slate-boards.mjs)
      const main = boards.find(board => board.id === MAIN_BOARD)?.model.workshop
      preview.nodes = [...own, ...(main ? notesOf(main, { origin: workshopOrigin(preview.options, own), style, beside }) : [])]
      // A slate of many boards draws each further board where it sits, its notes named in its scope (b2:lane-…).
      for (const board of boards) {
        if (board.id === MAIN_BOARD) continue
        if (!board.origin) continue
        try { preview.nodes.push(...notesOf(board.model.workshop, { origin: board.origin, style, scope: board.id })) }
        catch { /* A board this build cannot draw is left off the card. */ }
      }
      preview.drawnFromModel = true
    } catch {
      // A model this build cannot draw leaves the card with the slate's own notes rather than failing the whole list.
    }
  }
  return preview
}
