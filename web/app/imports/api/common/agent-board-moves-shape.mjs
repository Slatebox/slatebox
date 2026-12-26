// What a person's page is sent of an agent's change to a board (server/methods/agent-board-moves.js publishes it, the
// canvas reads it): the receipt's public part only. Never the board kept for the undo, the token or the agent's request.
export const AGENT_MOVE_FIELDS = Object.freeze({ _id: 1, slateShareId: 1, boardId: 1, agent: 1, change: 1, undoes: 1, createdAt: 1 })

/** How far back the page is sent: a day, so "later on the same day" still finds the change. */
export const AGENT_MOVES_DAY_MS = 24 * 60 * 60 * 1000
