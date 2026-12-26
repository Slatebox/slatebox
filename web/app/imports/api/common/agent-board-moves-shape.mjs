// What a person's page is sent of an agent's change to a board (server/methods/agent-board-moves.js publishes it, the
// canvas reads it): the receipt's public part only. Never the board kept for the undo, the token or the agent's request.
export const AGENT_MOVE_FIELDS = Object.freeze({ _id: 1, slateShareId: 1, boardId: 1, agent: 1, change: 1, undoes: 1, createdAt: 1 })

/** How far back the page is sent: a day, so "later on the same day" still finds the change. */
export const AGENT_MOVES_DAY_MS = 24 * 60 * 60 * 1000

/**
 * Which receipts a person is sent: those of the slate they may EDIT, the last day; null (nothing at all) for anyone who
 * may only view or comment, or can't open it. access: resolveCreativeSlate's answer.
 */
export function agentMovesSelector(access, now = Date.now()) {
  if (!access?.canEdit || !access.slateBase?.shareId) return null
  return { slateShareId: access.slateBase.shareId, createdAt: { $gt: now - AGENT_MOVES_DAY_MS }, $or: [{ agent: { $exists: true } }, { undoes: { $exists: true } }] }
}

/**
 * A receipt as one reader is sent it. In the slate's team the agent is called as everyone there sees it ("Ada's agent ·
 * Claude"); anyone else (a class's students among them) reads no person's name at all, not even whose agent it is:
 * only the agent's own client ("Claude"), or "An agent". The person's own record of an Undo never names who pressed it.
 */
export function agentMoveShown(fields, { team = false } = {}) {
  if (!fields?.agent) return fields
  const { name, plain, agentId = null } = fields.agent
  return { ...fields, agent: { name: team ? name : (plain || 'An agent'), agentId } }
}
