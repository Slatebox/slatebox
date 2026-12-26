// An agent's change to the cards of a board, as a person on the slate reads it: which cards it moved (and to which
// lane), added and took away. The server keeps this with the change's receipt (workshop-operation-api.mjs), the same
// receipt the agent's own undo_workshop_edit takes back, so the person's line, their Undo and the slate's activity all
// speak of one record. Plain data, no React (scripts/agent-board-moves.test.mjs).

const LABEL = 60
const short = (text) => {
  const words = String(text ?? '').replace(/\s+/g, ' ').trim()
  return words.length > LABEL ? `${words.slice(0, LABEL - 1).trimEnd()}…` : words
}

/** What changed among a board's cards from `before` to `after`: { moved, added, removed }, each card by id and label. */
export function boardChange(before, after) {
  const lanes = new Map((after?.lanes ?? []).map((lane) => [lane.id, short(lane.label)]))
  const was = new Map((before?.cards ?? []).map((card) => [card.id, card]))
  const now = new Map((after?.cards ?? []).map((card) => [card.id, card]))
  const moved = [], added = [], removed = []
  for (const card of now.values()) {
    const old = was.get(card.id)
    if (!old) added.push({ id: card.id, label: short(card.label), to: lanes.get(card.laneId) ?? '' })
    else if (old.laneId !== card.laneId) moved.push({ id: card.id, label: short(card.label), to: lanes.get(card.laneId) ?? '' })
  }
  for (const card of was.values()) if (!now.has(card.id)) removed.push({ id: card.id, label: short(card.label) })
  return { moved, added, removed }
}

const count = (change) => (change?.moved?.length ?? 0) + (change?.added?.length ?? 0) + (change?.removed?.length ?? 0)

/** Whether a change touched any card (a rename of a lane alone, or a line between cards, is no card move). */
export const movesCards = (change) => count(change) > 0

const cards = (n) => (n === 1 ? '1 card' : `${n} cards`)

/**
 * One line for one or more changes by the same agent, read together: "Claude moved 'Book the hill' to Done",
 * "Claude added 'Ask the bank' to Doing", "Claude removed 'Old idea'"; several: "Claude moved 4 cards" (only moves) or
 * "Claude changed 4 cards" (moves, additions and removals together).
 */
export function moveLine(name, changes) {
  const who = short(name) || 'An agent'
  const all = (Array.isArray(changes) ? changes : [changes]).filter(Boolean)
  const moved = all.flatMap((change) => change.moved ?? []), added = all.flatMap((change) => change.added ?? []), removed = all.flatMap((change) => change.removed ?? [])
  // A card moved twice in a row is one card that moved.
  const ids = new Set([...moved, ...added, ...removed].map((card) => card.id))
  if (ids.size === 1) {
    const last = (list) => list.at(-1)
    if (removed.length) return `${who} removed '${last(removed).label}'`
    if (added.length) return `${who} added '${last(added).label}'${last(added).to ? ` to ${last(added).to}` : ''}`
    return `${who} moved '${last(moved).label}'${last(moved).to ? ` to ${last(moved).to}` : ''}`
  }
  const only = (list) => list.length && list.length === moved.length + added.length + removed.length
  if (only(moved)) return `${who} moved ${cards(ids.size)}`
  if (only(added)) return `${who} added ${cards(ids.size)}`
  if (only(removed)) return `${who} removed ${cards(ids.size)}`
  return `${who} changed ${cards(ids.size)}`
}

/** How long changes by the same agent are told as one line: a burst of moves is one line, not one each. */
export const TOGETHER_MS = 4000

/**
 * The receipts a person is told of, as lines: those of this board's agents saved after `since` (the person opened the
 * slate), not taken back, that moved cards, grouped by agent while each came within TOGETHER_MS of the one before.
 * Newest line last. receipts: { _id, agent: { name, agentId }, change, createdAt, undoneAt, undoes }.
 */
export function movesToTell(receipts, since = 0) {
  const undone = new Set((receipts ?? []).flatMap((receipt) => (receipt.undoes ? [receipt.undoes] : [])))
  const fresh = (receipts ?? [])
    .filter((receipt) => receipt.createdAt > since && !receipt.undoneAt && !undone.has(receipt._id) && !receipt.undoes && movesCards(receipt.change))
    .sort((a, b) => a.createdAt - b.createdAt)
  const lines = []
  for (const receipt of fresh) {
    const key = receipt.agent?.agentId ?? receipt.agent?.name ?? ''
    const open = lines.at(-1)
    if (open && open.key === key && receipt.createdAt - open.lastAt <= TOGETHER_MS) {
      open.receipts.push(receipt)
      open.lastAt = receipt.createdAt
    } else lines.push({ key, name: receipt.agent?.name || 'An agent', receipts: [receipt], lastAt: receipt.createdAt })
  }
  return lines.map(({ key, name, receipts: group }) => ({
    key: `${key}:${group[0]._id}`,
    agentId: group[0].agent?.agentId ?? null,
    text: moveLine(name, group.map((receipt) => receipt.change)),
    // Undo takes back the group's changes newest first: each is its own receipt.
    receiptIds: group.map((receipt) => receipt._id).reverse(),
    at: group.at(-1).createdAt,
  }))
}

/** The day's card changes by one agent (or all agents), newest first, for the slate's activity: { text, at, undone }. */
export function boardActivity(receipts, { agentId = null, since = 0 } = {}) {
  const undone = new Set((receipts ?? []).flatMap((receipt) => (receipt.undoes ? [receipt.undoes] : [])))
  return (receipts ?? [])
    .filter((receipt) => receipt.createdAt > since && !receipt.undoes && movesCards(receipt.change) && (!agentId || receipt.agent?.agentId === agentId))
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((receipt) => ({ id: receipt._id, text: moveLine(receipt.agent?.name, receipt.change), at: receipt.createdAt, undone: Boolean(receipt.undoneAt || undone.has(receipt._id)) }))
}

/** Midnight of the day `now` is in, on the reader's own clock: "later on the same day". */
export function startOfDay(now = Date.now()) {
  const day = new Date(now)
  day.setHours(0, 0, 0, 0)
  return day.getTime()
}
