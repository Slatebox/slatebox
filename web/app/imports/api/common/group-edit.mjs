// Editing inside a group on the canvas (an infographic copy is groups of notes: a section card, its badges, icons,
// titles and descriptions). The engine enters a group on a double-click, a slow second click or Enter and tells the
// page (events.onGroupEntered); these are the page's two parts of it, kept pure so node:test can read them.

/**
 * Notes that are the paper under others, not things to connect: a section's card, a frame, a background or the
 * page, artwork and a divider. They show no plug dots and grow no line from their edges (canConnect false), so
 * hovering the space round a card's words never offers to draw from the card. Icons, badges, titles and the rest
 * keep their dots once their group is entered. (The page's glow and backdrop parts are held by the engine too.)
 */
export const UNPLUGGED_ROLES = Object.freeze(['card', 'frame', 'background', 'backdrop', 'art', 'hero', 'divider'])
const UNPLUGGED = Object.freeze({ canConnect: false })

/** What a note's role takes away (events.nodeCapabilities), or null for a note any person may connect. */
export function roleNoteLimits(node) {
  const role = node?.options?.sbRole
  return role && UNPLUGGED_ROLES.includes(role) ? UNPLUGGED : null
}

/** The capabilities a note keeps: its role's limits, then the page's own (a kept note, a phone), or null for none. */
export function mergeNoteLimits(...limits) {
  const present = limits.filter(Boolean)
  return present.length ? Object.freeze(Object.assign({}, ...present)) : null
}

/** A note's words, short, for the chip that says which note inside the group is being edited. */
export function groupCrumbName(node, max = 32) {
  const text = String(node?.options?.text ?? '').replace(/\s+/g, ' ').trim()
  if (!text) return null
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text
}
