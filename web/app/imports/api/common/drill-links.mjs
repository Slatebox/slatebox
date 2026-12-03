// Drill links on a slate: a note whose last line ends in "›" and whose link opens another slate of this
// app. Living architecture draws them ("Up: System context: Acme ›" on the legend card, "12 components ›",
// "Collections ›" and "Modules ›" on parts); anyone may write one. A click or tap on that line opens the
// slate here, in this tab, in view and edit modes alike; the rest of the note selects as any note does.
// The rules are here (drillTarget reads only the elements it is given); ui/common/useDrillLinks.js takes
// the gesture before the engine sees it.

export const DRILL_MARK = '›'

/**
 * The app path a note's link opens when it is a slate of this app ('/canvas/<id>', with any query or
 * hash), else null: another site, another kind of link, a link turned off.
 * @param {string|{show?: boolean, type?: string, data?: string, url?: string}|null} link the note's options.link
 * @param {string} origin this app's origin (location.origin)
 */
export function slatePathOf(link, origin) {
  if (!link) return null
  if (typeof link === 'object' && (link.show === false || (link.type && link.type !== 'url'))) return null
  const raw = typeof link === 'string' ? link : (link.data ?? link.url ?? null)
  if (typeof raw !== 'string' || !raw.trim() || !origin) return null
  let url
  let home
  try {
    home = new URL(origin)
    url = new URL(raw.trim(), home)
  } catch {
    return null
  }
  if (url.origin !== home.origin) return null
  const at = url.pathname.match(/^\/canvas\/([A-Za-z0-9_-]+)\/?$/)
  if (!at || at[1] === 'new') return null
  return `/canvas/${at[1]}${url.search}${url.hash}`
}

const linesOf = (text) => String(text ?? '').split('\n').map((l) => l.trim()).filter(Boolean)
const squash = (s) => String(s ?? '').replace(/\s+/g, '')

/** The note's drill line: its last line of words when that ends in "›", else null. */
export function drillLineOf(text) {
  const lines = linesOf(text)
  const last = lines[lines.length - 1]
  return last && last.endsWith(DRILL_MARK) ? last : null
}

/** A note of one line of words is all link ("Up: Containers: Shop ›" on the legend card): a click anywhere on it follows it. */
export function wholeNoteIsLink(text) {
  return linesOf(text).length === 1 && Boolean(drillLineOf(text))
}

/**
 * How many of the note's drawn lines (the engine draws one per wrapped line) make its drill line, counted
 * from the last: "5 on System context ›" wrapped as "5 on System context" / "›" is 2. When the drawn words
 * differ (cut short to fit, say), the last drawn line alone if it ends in "›", else 0.
 * @param {string[]} drawn each drawn line's words, top to bottom
 * @param {string} line the drill line (drillLineOf)
 */
export function drillLineSpan(drawn, line) {
  const rows = Array.isArray(drawn) ? drawn : []
  const want = squash(line)
  if (!want || !rows.length) return 0
  let got = ''
  for (let k = rows.length - 1; k >= 0; k--) {
    got = squash(rows[k]) + got
    if (got === want) return rows.length - k
    if (!want.endsWith(got)) break
  }
  return String(rows[rows.length - 1] ?? '').trim().endsWith(DRILL_MARK) ? 1 : 0
}

/**
 * Whether a point is on the drill line: inside the boxes of its drawn lines taken together, grown by
 * `slack` px all round (a finger is wider than a pointer). Screen coordinates.
 * @param {{x: number, y: number}} point
 * @param {Array<{left: number, top: number, right: number, bottom: number}>} boxes
 */
export function onDrillLine(point, boxes, slack = 8) {
  const live = (boxes || []).filter((b) => b && b.right > b.left && b.bottom > b.top)
  if (!live.length || !point) return false
  const left = Math.min(...live.map((b) => b.left)) - slack
  const right = Math.max(...live.map((b) => b.right)) + slack
  const top = Math.min(...live.map((b) => b.top)) - slack
  const bottom = Math.max(...live.map((b) => b.bottom)) + slack
  return point.x >= left && point.x <= right && point.y >= top && point.y <= bottom
}

/**
 * The app path a press at `point` (screen px) on `target` (the element pressed) opens, or null: then the
 * engine has the press. `v2` is the canvas's engine (getNode). A press on the note's "↗" badge, anywhere on
 * a one-line link note, or on the drill line of a longer one (its drawn lines, `tspan`s, measured). On a
 * slate only viewed (`readOnly`) a press anywhere on a note linking to a slate opens it here: the engine
 * would follow the link anyway, in a new tab; nothing is selected there. On a phone (`sheet`) that press on
 * the rest of the note is left to the engine, which follows the link through the host: a sheet names the
 * slate and one more tap opens it (the badge and the drill line still open on one tap).
 */
export function drillTarget(v2, target, point, { touch = false, readOnly = false, sheet = false, origin = globalThis.location?.origin } = {}) {
  const group = target?.closest?.('[data-node-id]')
  if (!group || !v2?.getNode) return null
  const node = v2.getNode(group.getAttribute('data-node-id'))
  const options = node?.options
  if (!options || node.editor?.isInlineEditing?.()) return null
  const path = slatePathOf(options.link, origin)
  if (!path) return null
  if (target.closest('.node-link-badge')) return path
  if (readOnly && !sheet && !node.media?.hasMedia?.()) return path
  const line = drillLineOf(options.text)
  if (!line) return null
  if (wholeNoteIsLink(options.text)) return path
  const rows = [...group.querySelectorAll('tspan')].filter((t) => !t.closest('.node-link-badge') && t.textContent.trim())
  const span = drillLineSpan(rows.map((t) => t.textContent), line)
  if (!span) return null
  const boxes = rows.slice(rows.length - span).map((t) => t.getBoundingClientRect())
  return onDrillLine(point, boxes, touch ? 12 : 6) ? path : null
}

/**
 * Whether a click anywhere on a note opens its linked slate (owner 2026-12-02: "shouldn't they be embedded
 * in the node and then linked directly to the new slate?"): a note a recipe keeps (`kept`) that drills
 * down, its last line ending in "›" ("Slatebox / 10 containers ›"), linking to a slate of this app. Not
 * the legend card's "Up: … ›" (the card selects; its Up line alone opens the view above), and never a
 * person's own note (it selects, as any note does).
 */
export function opensOnClick({ text, link, kept, origin }) {
  if (!kept || !slatePathOf(link, origin)) return false
  const line = drillLineOf(text)
  return Boolean(line) && !/^Up:/.test(line)
}

/** A press that moved this far (px) is a drag or a pan, never a click on the link. */
export const CLICK_SLOP = 6

/** Whether a press and its release are one click or tap. */
export function isClick(down, up, slop = CLICK_SLOP) {
  if (!down || !up) return false
  return Math.hypot(up.x - down.x, up.y - down.y) <= slop
}
