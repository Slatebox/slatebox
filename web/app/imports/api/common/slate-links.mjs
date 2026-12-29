// Slate links: a note that links to another slate of this install opens that slate in place, and the
// slates above it make a trail back (nested-slate navigation, 2026-12-02). MIT; client and server.
//
// A slate link is a note link { show: true, type: 'url', data } whose address is on this install's
// origin (Cloud also takes app.slatebox.com and test.slatebox.com) with the path /canvas/<shareId>,
// or the engine's own { type: 'externalSlate', data: <shareId> }. Nothing about the stored link
// changes: any note that links to a slate's address is one. A slate may name the slate above it
// (options.up = { shareId }) and what level it is (options.level, e.g. 'Containers'); Living
// architecture sets both, people set the parent in the slate's settings.

import { notePos } from 'slateboxjs/operations'
import { withoutDrillMark } from './drill-mark.mjs'

export const CLOUD_ORIGINS = Object.freeze(['https://app.slatebox.com', 'https://test.slatebox.com'])

/** At most this many steps up a trail (server and client alike). */
export const TRAIL_DEPTH = 6

/**
 * The phone's sheet for a tapped linked note ignores a close this soon after opening (ms): the browser's
 * mouse events for the tap that opened it come after it, on its backdrop (measured: about 20 ms).
 */
export const SHEET_SETTLE_MS = 400

const SHARE_ID = /^[A-Za-z0-9_-]{4,64}$/

/** The origins a slate link may name here: this one, and on Cloud both Cloud origins. */
export function linkOrigins(here) {
  let origin = null
  try {
    origin = here ? new URL(here).origin : null
  } catch {
    origin = null
  }
  if (!origin) return []
  return CLOUD_ORIGINS.includes(origin) ? [...CLOUD_ORIGINS] : [origin]
}

/**
 * The slate a note's link opens, { shareId }, or null (a web page, another site, a link turned off).
 * @param {object|string|null} link the note's options.link
 * @param {string[]} origins linkOrigins(location.origin)
 */
export function slateLinkOf(link, origins = []) {
  if (!link) return null
  if (typeof link === 'object') {
    if (link.show === false) return null
    if (link.type === 'externalSlate') return typeof link.data === 'string' && SHARE_ID.test(link.data) ? { shareId: link.data } : null
    if (link.type && link.type !== 'url') return null
  }
  const raw = typeof link === 'string' ? link : (link.data ?? link.url ?? null)
  if (typeof raw !== 'string' || !raw.trim()) return null
  const home = origins[0]
  let url
  try {
    url = new URL(raw.trim(), home || undefined)
  } catch {
    return null
  }
  if (!origins.includes(url.origin)) return null
  const at = url.pathname.match(/^\/canvas\/([A-Za-z0-9_-]+)\/?$/)
  if (!at || at[1] === 'new' || !SHARE_ID.test(at[1])) return null
  return { shareId: at[1] }
}

/** A note's words as a link's name: its first line, without the "›" drill mark. */
export function linkText(text) {
  const first = String(text ?? '').split('\n').map((l) => l.trim()).find(Boolean) || ''
  return withoutDrillMark(first).replace(/^Up:\s*/, '').slice(0, 120)
}

/**
 * The slates a slate's notes open, in note order (top to bottom, then left to right), one entry per
 * slate (its first note). `exclude`: share ids that are not children (this slate, the one above it).
 * @returns {Array<{ noteId: string, shareId: string, text: string }>}
 */
export function childLinksOf(nodes, origins = [], { exclude = [] } = {}) {
  const skip = new Set(exclude.filter(Boolean))
  const rows = []
  for (const n of Array.isArray(nodes) ? nodes : []) {
    const o = n?.options || n || {}
    const to = slateLinkOf(o.link, origins)
    if (!to || skip.has(to.shareId)) continue
    rows.push({ noteId: o.id, shareId: to.shareId, text: linkText(o.text), ...notePos(o, 0) })
  }
  rows.sort((a, b) => a.y - b.y || a.x - b.x)
  const seen = new Set()
  const out = []
  for (const r of rows) {
    if (seen.has(r.shareId)) continue
    seen.add(r.shareId)
    out.push({ noteId: r.noteId, shareId: r.shareId, text: r.text })
  }
  return out
}

/**
 * After an edit on the open slate (a note added, removed, or its link changed): the slates its notes link to now,
 * not counting the slates above it on the trail, and whether that list differs from the one the trail shows
 * (`current`). A drill-in note added to the top slate gives it a trail at once, without a reload.
 * @returns {{ links: object[], changed: boolean }}
 */
export function linksAfterEdit({ notes, origins = [], shareId, trail = [], current = [] }) {
  const links = childLinksOf(notes, origins, { exclude: [shareId, ...trail.slice(0, -1).map((e) => e?.shareId)] })
  const key = (list) => list.map((l) => `${l.shareId}:${l.noteId}:${l.text}`).join('|')
  return { links, changed: key(links) !== key(current || []) }
}

/**
 * The session's trail after opening `to` (sessionStorage keeps it per tab):
 *  - `to` is on the trail already: back up to it (going up), and `pulse` is the note that opened the
 *    step left (to light it once);
 *  - `to` is a child of the trail's last slate (`fromLinks` its childLinksOf): one step in;
 *  - anything else: a fresh trail of `to` alone (the up chain fills it from the server).
 * Entries: { shareId, name?, level?, fromNote? } (fromNote: the parent's note that opened it).
 */
export function stepTrail(stack, to, { fromLinks = [], name = null, level = null } = {}) {
  const list = Array.isArray(stack) ? stack.filter((e) => e && typeof e.shareId === 'string') : []
  const at = list.findIndex((e) => e.shareId === to)
  if (at >= 0) {
    const left = list[at + 1]
    return { stack: list.slice(0, at + 1), pulse: left?.fromNote || null, dir: at < list.length - 1 ? 'up' : 'same' }
  }
  const via = fromLinks.find((l) => l.shareId === to)
  const top = { shareId: to, ...(name && { name }), ...(level && { level }) }
  if (list.length && via) return { stack: [...list, { ...top, fromNote: via.noteId }].slice(-(TRAIL_DEPTH + 1)), pulse: null, dir: 'in' }
  return { stack: [top], pulse: null, dir: 'fresh' }
}

/**
 * The trail to show for the current slate (last entry): the session's when it reaches this slate by
 * steps, else the up chain the server walked (top first, the current slate last), else just this slate.
 * Names and levels the server knows win over what the session remembered.
 */
export function mergeTrail(sessionStack, upChain, current) {
  const session = Array.isArray(sessionStack) ? sessionStack : []
  const up = Array.isArray(upChain) ? upChain : []
  const known = new Map(up.map((e) => [e.shareId, e]))
  const fill = (e) => ({ ...e, ...(known.get(e.shareId) || {}), ...(e.fromNote && { fromNote: e.fromNote }) })
  if (session.length > 1 && session[session.length - 1].shareId === current) return session.map(fill)
  if (up.length && up[up.length - 1].shareId === current) return up.map((e) => ({ ...e }))
  return [{ shareId: current, ...(known.get(current) || {}) }]
}

/**
 * A slate's name as the trail tells it: the name its owner gave, else "Untitled slate", the same words the slate's
 * own header shows (CanvasToolbar). Never empty, so a step into or out of an untitled slate is still announced
 * ("Opened Untitled slate, 1 level in.") and its crumb never falls back to a nameless "Slate".
 */
export const trailName = (options) => String(options?.name || '').trim().slice(0, 120) || 'Untitled slate'

/** "Containers · Slatebox": a trail item's words. */
export function trailLabel(entry) {
  if (!entry) return ''
  const name = String(entry.name || '').trim()
  const level = String(entry.level || '').trim()
  if (level && name && !name.toLowerCase().startsWith(level.toLowerCase())) return `${level} · ${name}`
  return name || level || 'Slate'
}

/**
 * How deep the pile is that a note opening `entry` (slates.trail's answer for it) is drawn as (the engine's
 * events.linkStack): 1 card for a slate with no slates inside, 2 for one with one or two, 3 for more, 2 while
 * the server has not answered; null (the round badge) for a slate this person cannot open.
 */
export function stackDepth(entry) {
  if (!entry) return 2
  if (entry.state && entry.state !== 'open') return null
  const inside = Number(entry.inside)
  if (!Number.isFinite(inside)) return 2
  return inside <= 0 ? 1 : inside <= 2 ? 2 : 3
}

/**
 * The pile for a note that opens `to` from the slate open now: stackDepth, but only when the note goes in. A note
 * that opens this slate itself or a slate above it on the trail (the legend card's "Up: … ›") keeps the round
 * badge: a pile says "there is more inside", and that note goes up. `trail`: top first, this slate last.
 */
export function stackFor(to, entry, trail = []) {
  if (!to) return null
  if ((Array.isArray(trail) ? trail : []).some((e) => e?.shareId === to)) return null
  return stackDepth(entry)
}

const count = (n, one, many) => `${n} ${n === 1 ? one : many}`

/** What a slate holds besides notes (slates.trail's `holds`), as the label over a linked note says it. */
export const HOLDS = Object.freeze({ course: 'a course', quiz: 'a quiz', poll: 'a poll', board: 'a board' })

/** A linked slate this person can't open. */
export const NO_LINKED_SLATE = 'Deleted, or not shared with you'

/**
 * The words shown by a note that opens another slate, on hover and focus: "Components · API — 14 notes,
 * 3 slates inside ›", "Safety check — a quiz ›". Never "0 notes": a slate can hold what is no note. `entry`:
 * slates.trail's answer for the slate; `text`: the note's link words.
 */
export function drillHint(entry, text = '') {
  if (entry?.state === 'none') return NO_LINKED_SLATE
  if (entry?.state === 'trash') return 'This slate is in the trash.'
  const name = trailLabel({ name: entry?.name || text, level: entry?.level }) || 'Linked slate'
  const parts = []
  // a board is no note, so a slate with only a quiz counts none: it is named, and no count is said
  if (Object.hasOwn(HOLDS, entry?.holds ?? '')) parts.push(HOLDS[entry.holds])
  if (entry?.notes > 0 && entry.holds !== 'course') parts.push(count(entry.notes, 'note', 'notes'))
  if (Number.isFinite(entry?.inside) && entry.inside > 0) parts.push(`${count(entry.inside, 'slate', 'slates')} inside`)
  return `${name}${parts.length ? ` — ${parts.join(', ')}` : ''} ›`
}

/**
 * Whether a key press asks to open the selected linked note or go up (Alt+↑). Opening is Cmd/Ctrl+Enter,
 * and plain Enter too on a slate the person only views: where they edit, plain Enter types in the note
 * (the engine's Enter, as on every note).
 */
export function trailKey(event, { canEdit = false } = {}) {
  if (!event || event.defaultPrevented) return null
  if (event.altKey && !event.metaKey && !event.ctrlKey && event.key === 'ArrowUp') return 'up'
  if (event.key === 'Enter' && !event.altKey && !event.shiftKey && (!canEdit || event.metaKey || event.ctrlKey)) return 'open'
  return null
}

/**
 * Whether the trail's keys may act with the keyboard focus where it is (`active`, document.activeElement;
 * `canvas`, the canvas element). Never in a field or a note's words, a menu, a dialog or a note's link badge
 * (Enter there is theirs). From the trail too, since a click on the canvas leaves the focus where it was
 * (the engine keeps it off the SVG): both keys from the trail's current item, Alt+↑ from its buttons, where
 * it means nothing else (Enter there presses the button).
 */
export function trailFocusAllows(what, active, canvas) {
  if (!active || active.tagName === 'BODY' || active.tagName === 'HTML') return true
  if (active.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName || '')) return false
  if (active.closest?.('[role="menu"], [role="dialog"], .node-link-badge')) return false
  if (active.closest?.('[data-slate-trail]')) return what === 'up' || Boolean(active.hasAttribute?.('data-trail-current'))
  return Boolean(canvas?.contains?.(active))
}
