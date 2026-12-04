// The room a board keeps on a slate of many boards (the engine's workshopReserve): five lanes for a
// board of lanes, its kit's desktop width for a launch plan, hiring plan, pipeline, budget, nested
// board, grid sheet or axis board (a timeline, an estimate, a spectrum). Server only: it loads the kits,
// which the page fetches only for a slate that holds such a board.
import 'slateboxjs/workshops/behaviour'
import 'slateboxjs/workshops/rules'
import { workshopReserve } from 'slateboxjs/workshops/model'
import { kitFor } from 'slateboxjs/boards'
import 'slateboxjs/boards/nest'
import 'slateboxjs/boards/grid'
import 'slateboxjs/boards/axis'

// An axis board left out here had no room: a board added after a timeline was put on top of it (r2 TEST walk).
const BUSINESS = new Set(['launch-plan', 'hiring-plan', 'pipeline', 'budget', 'nest', 'grid', 'axis'])

export const boardRoom = workshop => workshopReserve(workshop, {}, BUSINESS.has(workshop?.kind) ? kitFor(workshop.kind) : undefined)
