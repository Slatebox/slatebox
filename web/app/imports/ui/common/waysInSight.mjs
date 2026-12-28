// Ask Slatebox stays where somebody reads, and its end stays in sight for everybody else: one watcher of the conversation's
// scrolling. As the message box, the tray, a phone's keyboard or the screen change its height, what was said last stays in sight.
// So do the buttons of a refusal that needs Pro or a balance, whose second one comes later. Nothing of it moves under the hand of
// someone who has scrolled up or is selecting words, nor while the talk glides (common/glide.mjs): then it is done after.
import { paysHere } from './newestTurn.mjs'
import { isHeld } from './glide.mjs'

const HAND = ['wheel', 'touchmove', 'pointerdown', 'keydown']
// The keys that scroll what they are pressed in.
const SCROLLS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '])
// Scrolled up by less than this, a new turn still comes into sight; by more, it does not ("Newest" is offered).
const NEAR = 80

/**
 * el: what scrolls the conversation. toNewest(): scrolls it to what was said last. sized(): told after its size changed in one of
 * these ways. atEnd(): told as somebody comes back to the end.
 * → { reads, away, place, back, stop }: whether they scrolled up at all, and by more than a line or two; place() scrolls to the
 *   newest and knows it was not them; back() forgets that they had scrolled (they have just said something).
 */
export function keepWaysInSight(el, { toNewest = () => { el.scrollTop = el.scrollHeight }, sized = () => {}, atEnd = () => {} } = {}) {
  let newest = null, hand = false, up = false, away = false, missed = false, at = el.scrollTop, high = el.clientHeight
  const foot = () => el.scrollHeight - el.clientHeight - el.scrollTop
  const selects = () => { const words = window.getSelection?.(); return Boolean(words && !words.isCollapsed && el.contains(words.anchorNode)) }
  // a new turn starts afresh: the panel has just scrolled to it, except for someone who reads further up
  const fresh = () => {
    const last = [...el.querySelectorAll('[data-chat-turn]')].at(-1) ?? null
    if (last !== newest) { newest = last; missed = false; if (!away) hand = up = false }
  }
  const back = () => { hand = up = away = missed = false }
  const place = () => { toNewest(); back(); at = el.scrollTop }
  const follow = () => {
    missed = isHeld(el) // (a glide is on its way: told again when it is done)
    if (!missed && !up && !selects()) place()
  }
  const changed = () => {
    const height = el.clientHeight, room = height !== high
    high = height
    fresh()
    if (!room && !paysHere(el)) return
    follow()
    sized()
  }
  // (a press on a button in the talk, or a key that scrolls nothing, is not reading further up)
  const touched = (event) => { if (event.type === 'pointerdown' ? event.target === el : event.type !== 'keydown' || SCROLLS.has(event.key)) { fresh(); hand = true } }
  const scrolled = () => {
    fresh()
    if (missed) follow()
    // told of a scroll where nothing moved (the end of a glide): the talk grew, nobody scrolled up
    if (hand && el.scrollTop !== at) { up = foot() > 4; away = foot() > NEAR }
    at = el.scrollTop
    if (foot() <= NEAR) { away = false; atEnd() }
  }
  const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(changed)
  for (const one of [el, el.firstElementChild]) if (one) watch?.observe(one)
  for (const kind of HAND) el.addEventListener(kind, touched, { passive: true })
  el.addEventListener('scroll', scrolled, { passive: true })
  return {
    reads: () => up || selects(),
    away: () => away || selects(),
    place,
    back,
    stop() {
      watch?.disconnect()
      for (const kind of HAND) el.removeEventListener(kind, touched)
      el.removeEventListener('scroll', scrolled)
    },
  }
}
