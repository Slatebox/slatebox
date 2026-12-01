// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Where the parts of a diagram note go, so a label is never covered: its words (at the bottom of
// the note, wrapped at its width), its role's icon (above the words) and, on a linked note, the
// engine's link badge (a 22 point "↗" circle the engine draws over the note: slateboxjs
// src/core/Node.ts updateLinkIndicator). Pure: numbers in, boxes out. Read by reconcile (where a new
// note's icon goes and how big a new note is) and by the geometry test.
import { iconBox, ROLE_LOOKS } from './roles.mjs'

/** A note an operation adds has 20 point words (the engine's add_nodes default). */
export const DEFAULT_FONT = 20
export const MIN_ICON = 20
/** The engine's link badge: radius, inset from a rectangle's corner, and the gap kept around it. */
export const BADGE = Object.freeze({ r: 11, inset: 3, gap: 3 })
// Room kept above the words for the icon (its full size, and its padding above and below).
const ICON_ROOM = 40 + 2 + 6 + 4

/** Whether two boxes ({ x, y, width, height }) share any area. */
export const intersects = (a, b) => Boolean(a && b) && a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

/**
 * The words' height at the bottom of a note, a little generous: its lines (wrapped at the note's
 * width) of 1.2 x the font size, and the note's padding.
 */
export function wordsHeight(text, width, fontSize = DEFAULT_FONT) {
  const perLine = Math.max(4, Math.floor((width - 16) / (fontSize * 0.55)))
  const lines = String(text || '').split('\n').reduce((n, line) => n + Math.max(1, Math.ceil(line.length / perLine)), 0)
  return lines * fontSize * 1.2 + 6
}

/** The box the words take on a note: the note's width less its padding, at the bottom (or the middle). */
export function textBox(note, text, fontSize = DEFAULT_FONT, align = 'bottom') {
  const height = wordsHeight(text, note.width, fontSize)
  const y = align === 'middle' ? note.y + (note.height - height) / 2 : note.y + note.height - height
  return { x: note.x + 8, y, width: Math.max(0, note.width - 16), height }
}

/**
 * Where the engine may draw a linked note's badge, with its gap: the box around every place it
 * uses (a rectangle's top-right corner; 0.72 x 0.28 of a shape drawn from an outline; 0.85 x 0.15
 * of an ellipse), so the words and the icon stay clear of it whichever the engine picks.
 */
export function badgeBox(note) {
  const { r, inset, gap } = BADGE
  const centers = [
    [note.width - r - inset, r + inset],
    [note.width * 0.72, note.height * 0.28],
    [note.width * 0.85, note.height * 0.15],
  ]
  const xs = centers.map(([cx]) => cx)
  const ys = centers.map(([, cy]) => cy)
  const x = note.x + Math.min(...xs) - r - gap
  const y = note.y + Math.min(...ys) - r - gap
  return { x, y, width: Math.max(...xs) - Math.min(...xs) + 2 * (r + gap), height: Math.max(...ys) - Math.min(...ys) + 2 * (r + gap) }
}

/**
 * Where a role's icon goes on a note (x, y, width, height), clear of its words at the bottom and of
 * the link badge on a linked note: the role's own place and size, else smaller, left of the badge,
 * in the room above the words; null when there is no room for an icon of at least 20 (a short note
 * with two lines: an earlier run's notes keep their size).
 */
export function iconSpot(role, note, text, aspect = 1, fontSize = DEFAULT_FONT, { linked = false } = {}) {
  if (!note || !(note.width > 0) || !(note.height > 0)) return null
  const top = note.y + note.height - wordsHeight(text, note.width, fontSize) - 2
  const badge = linked ? badgeBox(note) : null
  const clear = (spot) => spot.y >= note.y && spot.y + spot.height <= top && spot.x >= note.x && spot.x + spot.width <= note.x + note.width && !intersects(spot, badge)
  const spot = iconBox(role, note, aspect)
  if (clear(spot)) return spot
  const at = (ROLE_LOOKS[role] || ROLE_LOOKS.service).iconAt || { x: 0.5 }
  // the room above the words; on a linked note, only left of the badge where the badge reaches down
  const right = badge && badge.y + badge.height > note.y + 6 ? Math.min(note.x + note.width - 6, badge.x - 2) : note.x + note.width - 6
  for (let room = Math.min(top - (note.y + 6), Math.max(spot.width, spot.height)); room >= MIN_ICON; room -= 2) {
    const width = Math.round(aspect >= 1 ? room : room * aspect)
    const height = Math.round(aspect >= 1 ? room / aspect : room)
    if (width < MIN_ICON / 2 || height < MIN_ICON / 2) return null
    const y = Math.round(note.y + 6 + (top - note.y - 6 - height) / 2)
    const centered = Math.round(note.x + note.width * at.x - width / 2)
    const x = Math.max(note.x + 6, Math.min(centered, Math.floor(right - width)))
    const candidate = { x, y, width, height }
    if (clear(candidate)) return candidate
  }
  return null
}

/**
 * A new note's least size: its role's size, wide enough for its words, and tall enough for its
 * words with a full-size icon above them (icon) and, on a linked note, clear of the link badge.
 * width: the width its words want (noteWidth); the note is never narrower.
 */
export function noteRoom({ text, minSize, width, icon = false, linked = false, fontSize = DEFAULT_FONT }) {
  const w = Math.max(minSize?.width || 0, width || 0)
  const words = wordsHeight(text, w, fontSize)
  let height = Math.max(minSize?.height || 0, Math.ceil(words + 2 + (icon ? ICON_ROOM : 0)))
  if (linked) {
    // the badge's lowest edge is 0.28 of the height (and its radius and gap) down: the words start below it
    const { r, gap } = BADGE
    const fromTop = (h) => Math.max(r * 2 + BADGE.inset, h * 0.28 + r) + gap
    while (height - words - 2 < fromTop(height)) height += 4
  }
  return { width: w, height }
}
