// The person's hands on this page: a press held (a drag, a resize) and the last key pressed, for whatever must not come
// up under them (guest-save.mjs quietNow says when they are off). Listened for once per page, from when it is imported.
import { TYPING_QUIET_MS, quietNow } from '../common/guest-save.mjs'

const hands = { pressed: false, lastKeyAt: 0 }

if (typeof window !== 'undefined') {
  const up = () => { hands.pressed = false }
  window.addEventListener('pointerdown', () => { hands.pressed = true }, true)
  window.addEventListener('pointerup', up, true)
  window.addEventListener('pointercancel', up, true)
  window.addEventListener('keydown', () => { hands.lastKeyAt = Date.now() }, true)
}

/** Whether a press is held, or a key was pressed a moment ago. */
export const handsBusy = () => !quietNow({ ...hands, now: Date.now() })

/** Runs `then` once their hands are off: at once, or looked at again until they are. → stop */
export function onHandsOff(then) {
  let timer = null
  const look = () => { if (handsBusy()) timer = setTimeout(look, hands.pressed ? 400 : Math.max(50, hands.lastKeyAt + TYPING_QUIET_MS - Date.now())); else then() }
  look()
  return () => clearTimeout(timer)
}
