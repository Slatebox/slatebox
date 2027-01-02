// The slate menu's order and its submenus, and when a tool for a group waits for someone else (owner, 2026-12-24: 17
// lines were "far too long"). Who may see a line stays with the line (CanvasToolbar.jsx, allSlateItems); this only says
// where it stands. Plain data and reading, shared by the header and its tests (scripts/slate-menu.test.mjs).

export const SLATE_MENU_GROUPS = Object.freeze({
  session: { label: 'Run a session', keys: ['vote', 'ideas'] },
  versions: { label: 'Versions and sign-off', keys: ['history', 'review'] },
  files: { label: 'Import and export', keys: ['export', 'import', 'photos', 'mermaid', 'outline', 'embed'] },
  connect: { label: 'Connect', keys: ['mcp', 'linear'] },
  copies: { label: 'Make a copy or course', keys: ['copy', 'course'] },
})

// The first level, part by part (a divider between them): lines and groups by key.
export const SLATE_MENU_PARTS = Object.freeze([
  ['rename', 'colors', 'settings', 'link', 'origin'],
  ['session', 'versions', 'files', 'connect'],
  ['copies', 'delete'],
  ['report'], // last, and only on somebody else's slate
])

/**
 * The slate menu a person gets, from the lines they may see (any order): lines, { key, label, items } groups and
 * 'divider's. A group of one is no submenu, its line stands on the first level itself; an empty one is gone. The first
 * level has no small print. A line this file does not know stands with the groups, so a new one is never lost.
 */
export function slateMenuLines(items) {
  const byKey = new Map(items.map((item) => [item.key, item]))
  const take = (key) => { const item = byKey.get(key); byKey.delete(key); return item }
  const first = ({ hint, ...item }) => item // eslint-disable-line no-unused-vars
  const parts = SLATE_MENU_PARTS.map((keys) => keys.flatMap((key) => {
    const group = SLATE_MENU_GROUPS[key]
    const lines = (group ? group.keys : [key]).map(take).filter(Boolean)
    return lines.length > 1 ? [{ key, label: group.label, items: lines }] : lines.map(first)
  }))
  parts[1].push(...[...byKey.values()].map(first))
  return parts.filter((part) => part.length).flatMap((part, i) => (i ? ['divider', ...part] : part))
}

// Why a line is off, in words: its tooltip, and its small print where nothing hovers.
export const WAITS = Object.freeze({
  alone: 'Needs someone else on this slate.',
  aloneOwner: 'Needs someone else on this slate. Share it first.',
  busy: 'An agent is working on this slate. Try again when it is done.',
  reconnecting: 'Reconnecting. Try again in a moment.',
  moment: 'Try again in a moment.',
  roomOpen: 'The code is on your screen already.',
})

/**
 * Why a tool for a group (a vote, private ideas, presenting to everyone here) waits, or null when it is on. It waits only
 * when this person is known to be alone and nothing of it is on the slate.
 *   others     how many other people the header shows here (presentPeople): one per person, a student, a guest, someone on
 *              a phone or who only views too; never their own second tab, an agent, or phones that joined a room by its code
 *   connected  whether the live connection is up: without it (or on an install without one) nobody knows who is here
 *   running    a round, its results or a timer is on the slate: it can always be reached, also once the others left
 *   wasOn      it was on since this menu opened: a line is never taken from under the pointer
 *   owner      only the slate's owner has a Share button to be sent to
 */
export function waitsForOthers({ others = 0, connected = false, running = false, wasOn = false, owner = false } = {}) {
  if (others > 0 || !connected || running || wasOn) return null
  return owner ? WAITS.aloneOwner : WAITS.alone
}

/** Whether a pointer that went from one point to the next is on its way to the submenu: inside the wedge from where it
 *  was to the submenu's near side. Then the lines it crosses do not take the submenu away. */
export function headsFor(from, to, { left, right, top, bottom }) {
  const near = from.x <= left ? left : from.x >= right ? right : null
  if (near === null) return false
  const share = (to.x - from.x) / (near - from.x || 1)
  if (share <= 0) return false
  const edge = (corner) => from.y + (corner - from.y) * share
  return to.y >= edge(top) && to.y <= edge(bottom)
}
