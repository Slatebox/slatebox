// Where a notice about some notes stands, so that it covers neither them, nor the words being written, nor the phone's keyboard:
// at the top as every notice, else at the bottom of what the person sees, over the keyboard. Boxes are in viewport px.
import { EDITOR } from './noteWords.mjs'

const GAP = 8
const SIZE = { width: 520, height: 200 } // (a staying notice at its widest and, on a phone, its highest)

/** view: { width, height: the window's, top, bottom: what the person sees of it } → null (the usual place), or { top } or { bottom } in px */
export function noticePlace(boxes, { width, height, top, bottom }) {
  const wide = Math.min(SIZE.width, width - 2 * GAP), [left, right] = [(width - wide) / 2, (width + wide) / 2]
  const covered = (from) => boxes.filter((box) => box && box.right > left && box.left < right)
    .reduce((most, box) => Math.max(most, Math.min(box.bottom, from + SIZE.height) - Math.max(box.top, from)), 0)
  if (covered(top + GAP) <= covered(bottom - GAP - SIZE.height)) return top > 0 ? { top: top + GAP } : null
  return { bottom: height - bottom + GAP }
}

/** The same for these notes of the open slate, as the page is now. */
export function clearOfNotes(ids = []) {
  const shown = [...ids.map((id) => document.querySelector(`[data-node-id="${CSS.escape(id)}"]`)), document.querySelector(`.${EDITOR}`)]
  const { offsetTop = 0, height = window.innerHeight } = window.visualViewport ?? {}
  return noticePlace(shown.map((one) => one?.getBoundingClientRect()), { width: window.innerWidth, height: window.innerHeight, top: offsetTop, bottom: Math.min(window.innerHeight, offsetTop + height) })
}
