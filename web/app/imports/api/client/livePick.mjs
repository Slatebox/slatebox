// One color being picked: what is picked shows at once, and is written once, as the picker closes. A color input fires
// `input` at every move and `change` only at the end; both come here, so every place that takes a color works the same way:
//   move(value)  a move of the picker. The first one starts the pick (`begin` says what it changes); drawn once a frame.
//   end()        the picker closed, or the page is going: the last color is kept, once. Back on the first color: nothing to keep.
//   cancel()     Escape: as it was before.
// begin() → { show(value) draws it here only, back() draws what was there, keep(value) writes it (one step to undo),
//             leave() is back() for good, where that is more }
import { LEAVING } from '../common/leave-save.mjs'

const same = (a, b) => JSON.stringify(a).toLowerCase() === JSON.stringify(b).toLowerCase()

export function livePick({ win = globalThis.window, onCancel = null } = {}) {
  let pick = null
  const draw = () => {
    if (!pick) return
    pick.due = null
    if (same(pick.now, pick.drawn)) return
    pick.drawn = pick.now
    try {
      if (same(pick.now, pick.start)) pick.job.back()
      else pick.job.show(pick.now)
    } catch (error) { console.warn('That color could not be shown while it is picked.', error) } // eslint-disable-line no-console
  }
  // A page that is hidden or closed keeps what was seen as chosen, before the page's own last save (leave-save.mjs): of a hidden
  // one this hears on the way down to the document, of one that goes by what is said before that save.
  const leaving = (event) => { if (event.type !== 'visibilitychange' || win.document.visibilityState === 'hidden') end() }
  const escape = (event) => { if (event.key === 'Escape') cancel() }
  const listen = (how) => {
    win[how](LEAVING, leaving)
    win[how]('pagehide', leaving, true)
    win[how]('visibilitychange', leaving, true)
    win[how]('keydown', escape, true)
  }
  const leave = (job) => (job.leave ?? job.back)()
  const stop = () => {
    const was = pick
    pick = null
    if (was?.due) win.cancelAnimationFrame(was.due)
    if (was) listen('removeEventListener')
    return was
  }
  /** start: the color before the pick, begin: what this pick changes, read as it starts. */
  function move(value, start, begin) {
    if (!pick) {
      if (same(value, start)) return
      pick = { start, drawn: start, now: start, due: null, job: begin() }
      listen('addEventListener')
    }
    pick.now = value
    pick.due ??= win.requestAnimationFrame(draw)
  }
  function end() {
    const was = stop()
    if (!was) return
    if (same(was.now, was.start)) leave(was.job)
    else was.job.keep(was.now)
  }
  function cancel() {
    const was = stop()
    if (!was) return
    leave(was.job)
    onCancel?.()
  }
  return { move, end, cancel, active: () => Boolean(pick) }
}
