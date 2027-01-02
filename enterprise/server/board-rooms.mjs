// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The room the boards on a slate keep, for whoever places notes by itself: a recipe and Slatebox Live both stay clear of it.
import { boardBoxes, slateBoards } from '/imports/api/common/slate-boards.mjs'
import { boardRoom } from '/server/board-room.mjs'
import { boardChromeBox, workshopLayout } from 'slateboxjs/workshops/model'
import { BOARD_LIMITS } from '../recipes/google-sheet-board/render.mjs'

// A board grows downward as cards land in its lanes (a row a card): the room the agent keeps clear reaches as far
// down as a lane holding the most cards a board takes, so a note placed under a board is not covered once it fills.
const FULL_LANE = workshopLayout.top + (BOARD_LIMITS.cards + 1) * workshopLayout.row

/**
 * The room each board keeps on `slate` (boardBoxes + boardRoom): its lanes, their headers, its title row above
 * them (the board's chrome, drawn above its place), and down to a full lane's depth.
 */
export function boardRooms(slate) {
  try {
    const models = new Map(slateBoards(slate).map((board) => [board.id, board.model.workshop]))
    return boardBoxes(slate, boardRoom).map((box) => {
      let above = 0
      try { above = Math.max(0, -boardChromeBox(models.get(box.id), { width: box.width, height: box.height }, { room: box.width }).y) } catch { /* no title row read */ }
      return { ...box, y: box.y - above, height: above + Math.max(box.height, FULL_LANE) }
    })
  } catch {
    return [] // a slate whose boards cannot be read: only its notes are in the way
  }
}
