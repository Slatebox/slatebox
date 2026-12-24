// Ask Slatebox's conversation moves to its new place when it grows or the message box changes, instead of jumping there. What is
// on it stands, for the frame that changes, exactly where it stood, and goes from there. Not where less motion is asked for.
import { Component } from 'react'

const MS = 180

/** Where each turn stands on the screen now. */
export const placesOf = (el) => [...(el?.querySelectorAll?.('[data-chat-turn]') ?? [])].map((turn) => ({ turn, top: turn.getBoundingClientRect().top }))

/** Reads the places right before the page changes (a hook has no such moment). `read`, `keep(places)`: the panel's. */
export class BeforeChange extends Component {
  getSnapshotBeforeUpdate() { return this.props.read() }
  componentDidUpdate(_props, _state, places) { this.props.keep(places) }
  render() { return this.props.children }
}

/** box: what holds the turns. places: placesOf before the change. The animation, or null when nothing that stayed has moved. */
export function glide(box, places) {
  const last = (places ?? []).filter(({ turn }) => turn.isConnected).at(-1)
  if (!last || typeof box?.animate !== 'function' || window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return null
  return from(box, last.top - last.turn.getBoundingClientRect().top)
}

/**
 * A card under a reply came, or grew, by itself, after the panel was drawn: what was said would stand `by` px higher now, and goes there.
 * While a glide is still on its way (`running`) the box keeps the height it had, `height`, and what scrolls it stands still, so nothing
 * jumps under it; it lets go when the glide is done (`letGo`, then this once more). (Not cut off: the browser counts that as a jump.)
 * → the glide on its way, or null.
 */
export function glideOn(box, by, height, running = null) {
  if (!by || typeof box?.animate !== 'function' || window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return running
  if (running?.playState !== 'running') return from(box, by)
  box.style.height = `${height}px`
  box.parentElement.style.overflowY = 'hidden'
  return running
}
export const isHeld = (scroller) => scroller?.style?.overflowY === 'hidden'
export function letGo(box) {
  if (!box?.style?.height) return false
  box.style.height = ''
  box.parentElement.style.overflowY = ''
  return true
}

function from(box, by) {
  if (Math.abs(by) < 1) return null
  return box.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], { duration: MS, easing: 'cubic-bezier(.2, 0, 0, 1)' })
}
