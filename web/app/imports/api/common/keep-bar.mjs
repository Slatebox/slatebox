// The one bar in which an agent's waiting changes are kept or discarded on a phone (KeepBar.jsx): whose turn it is, where
// the bar stands, and where the canvas looks when the person asks to see the change. No DOM, no engine.
import { READABLE_ZOOM } from './conversation-preview.mjs'
import { alsoDone } from './board-away.mjs'

const waits = (action) => (action?.items ?? []).filter((item) => item.state === 'pending' && !item.card)

/**
 * The agents whose changes wait, the one that waits longest first: [{ agentId, label, colorIndex, actions, items, count, sets, seen, only }].
 * actions: as published, oldest first. A change outside Slatebox (an item's card) has its own Approve on the canvas and is
 * not counted. sets: what Keep all also does (alsoDone); seen: whether the canvas shows any of it (a board to delete isn't drawn);
 * only: its one change, when it is one to a note that stands already.
 */
export function keepBarAgents(actions) {
  const waiting = (actions ?? []).filter((action) => waits(action).length > 0)
  return [...new Set(waiting.map(({ agentId }) => agentId))].map((agentId) => {
    const own = waiting.filter((action) => action.agentId === agentId), items = own.flatMap(waits)
    return {
      agentId, colorIndex: own[0].colorIndex, actions: own, label: String(own.at(-1).label ?? '').trim() || 'An agent',
      items, count: items.length, sets: alsoDone(own), seen: items.some((item) => item.kind !== 'board'),
      only: items.length === 1 && ['update', 'remove'].includes(items[0].kind) ? items[0] : null,
    }
  })
}

/** All that a press would do now, as one string: every change that waits, as its agent last meant it (prints: the server's marks). */
export const asksNow = (actions) => JSON.stringify((actions ?? []).map((action) => [action.actionId, action.prints ?? null, waits(action).map(({ id, kind, changes }) => [id, kind, changes ?? null])]))

/** The agent whose changes wait longest, or null when none waits. more: how many other agents wait behind this one. */
export function keepBarAgent(actions) {
  const [first, ...others] = keepBarAgents(actions)
  return first ? { ...first, more: others.length } : null
}

export const EDGE = 12
const GAP = 8
/** As wide as one line needs for the name, Show me, Keep all and Discard all. */
export const ONE_LINE = 410

/** How tall it is: in one line, and with its buttons under the name. */
const TALL = { line: 52, two: 106 }
/** With several agents: a row for each of the first two, and one line for how many more. */
export const rowsTall = (rows, more) => 10 + rows * 48 + (more ? 44 : 0)
/** From this height down the canvas has room for one line only. */
const LOW = 300

/**
 * Where the bar stands on a canvas of width by height, in its px: { left, right, bottom, line }, or null where there is no room
 * for it (a keyboard is up on a small phone: the canvas's own buttons stay then).
 * foot: the boxes of what stands along the canvas's lower edge (Undo, the faces, a card); zoom: the zoom bar's, or null.
 * It lies over none of them. Upright it stands over Undo and the faces, beside the zoom bar's column. Held sideways there is
 * little height: it is one line, in their own row when it fits between them, else over them. tall: its height upright.
 */
export function keepBarPlace({ width, height, foot = [], zoom = null, tall = TALL.two }) {
  const beside = zoom ? Math.max(EDGE, width - zoom.left + GAP) : EDGE
  // (upright the zoom bar is a column the bar stands beside; in a corner of its own it is a row, as Undo is)
  const column = !zoom || zoom.bottom - zoom.top > zoom.right - zoom.left
  const line = width >= 600 || (height < LOW && width - (column ? beside : EDGE) - EDGE >= ONE_LINE)
  if (line) {
    const left = Math.max(EDGE, ...foot.map((box) => box.right + GAP))
    if (width - beside - left >= ONE_LINE) return { left, right: beside, bottom: EDGE, line }
  }
  const right = column ? beside : EDGE
  const under = [...foot, ...(column ? [] : [zoom])].filter((box) => box.right > EDGE && box.left < width - right)
  const bottom = Math.round(Math.max(EDGE, ...under.map((box) => height - box.top + GAP)))
  return height - bottom - (line ? TALL.line : tall) < 4 ? null : { left: EDGE, right, bottom, line }
}

/**
 * The view box that shows `box` (slate units) in the part of the canvas the bar leaves free, large enough to read, or null
 * without either. view: { x, y, width, height, zoom }; foot: px the bar takes from the canvas's lower edge. The person's own
 * zoom stays when all of it can be seen and read with it.
 */
export function changeView(box, view, { foot = 0, margin = 20 } = {}) {
  if (!box || !view || !(view.width > 0) || !(view.height > 0) || !(view.zoom > 0)) return null
  const wide = view.width * view.zoom, tall = view.height * view.zoom, free = Math.max(tall - foot, tall * 0.3)
  const fit = Math.min((wide - margin * 2) / Math.max(box.width, 1), (free - margin * 2) / Math.max(box.height, 1))
  const zoom = view.zoom >= READABLE_ZOOM && view.zoom <= fit ? view.zoom : Math.max(READABLE_ZOOM / 2, Math.min(1, fit))
  const room = margin / zoom, seenW = wide / zoom, seenH = free / zoom
  return {
    x: box.width + room * 2 <= seenW ? box.x + box.width / 2 - seenW / 2 : box.x - room,
    y: box.height + room * 2 <= seenH ? box.y + box.height / 2 - seenH / 2 : box.y - room,
    width: seenW, height: tall / zoom,
  }
}

/** The box round these boxes ({ x, y, w, h }), as { x, y, width, height }; null for none. */
export function boxAround(boxes) {
  const all = boxes.filter((box) => box && [box.x, box.y, box.w, box.h].every(Number.isFinite))
  if (!all.length) return null
  const x = Math.min(...all.map((box) => box.x)), y = Math.min(...all.map((box) => box.y))
  return { x, y, width: Math.max(...all.map((box) => box.x + box.w)) - x, height: Math.max(...all.map((box) => box.y + box.h)) - y }
}
