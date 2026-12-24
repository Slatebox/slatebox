// What is docked over the canvas (a slate's recipe chips, Listen to a call): each registers its element
// here, and the camera's fit keeps the diagram clear of them (ui/common/useFitClear.js, fit-clear.mjs).
import { shownBox } from './shown-box.mjs'

const docked = new Set()
const listeners = new Set()
const tell = () => { for (const listener of [...listeners]) listener() }

export const canvasReserve = {
  /** Register an element docked over the canvas; returns its release. */
  add(element) {
    if (!element) return () => {}
    docked.add(element)
    tell()
    return () => { if (docked.delete(element)) tell() }
  },
  /** The docked elements' boxes on screen (those shown). */
  boxes() {
    return [...docked].filter((el) => el.isConnected).map((el) => shownBox(el)).filter(Boolean)
  },
  /** A docked element changed size. */
  changed: tell,
  subscribe(listener) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
}
