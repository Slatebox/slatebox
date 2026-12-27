// What presenter view (SpeakerNotes.jsx) shows, kept pure so it can be tested: the step on screen,
// whether its notes can be written now, what comes next, and the clock.
import { stepOf } from './presentationSteps.mjs'

/** Elapsed time as m:ss, or h:mm:ss past an hour. */
export function presenterClock(ms) {
  const total = Math.max(0, Math.floor((Number(ms) || 0) / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = String(total % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}

const words = (point) => [point?.kicker, point?.narrative].map((part) => String(part ?? '').trim()).filter(Boolean).join(': ')

/**
 * row: the presenter's saved deck (or null); viewpoints: the steps playing; currentView: the step on
 * screen (-1 before the first). → { editable, heading, message, next }. The notes of a step can be
 * written once the deck is saved and the steps playing are the saved deck's (a plan still arriving
 * plays other steps for a moment). page: { at, total } where a design plays page by page: currentView is then the step kept
 * for that page, or -1. page.at is -1 on a room's join card, which comes before the pages.
 */
export function presenterView({ row, viewpoints, currentView, presentationId, loaded, live = false, page = null }) {
  const steps = Array.isArray(viewpoints) ? viewpoints : []
  const total = steps.length
  const at = Number.isInteger(currentView) ? currentView : -1
  const nextPoint = at + 1 < total ? steps[at + 1] : null
  const next = page ? (page.at + 1 < page.total ? `Page ${page.at + 2}` : 'The end of the presentation.') : nextPoint ? words(nextPoint) || `Step ${at + 2}` : at >= 0 && total ? 'The end of the presentation.' : ''
  // Counted as the bar's counter counts ("3 / 7"): the opening overview is the start, the closing one the last step; on the
  // live stage (live: a deck with a look) the first step is the start.
  const counted = stepOf(at, steps, { live })
  const said = at >= 0 && at < total && words(steps[at]) ? `: ${words(steps[at])}` : ''
  const heading = page?.at < 0 ? 'Join by phone' : page ? (page.total > 1 ? `Page ${page.at + 1} of ${page.total}` : 'The page') : at >= 0 && at < total && counted.step > 0 ? `Step ${counted.step} of ${counted.total}${said}` : `The whole slate${said}`
  if (page?.at < 0) return { editable: false, heading, next, message: 'People join the room with this code. Next shows the design.' }
  const saved = Array.isArray(row?.viewpoints) ? row.viewpoints : null
  if (!presentationId || (loaded && !row))
    return { editable: false, heading, next, message: 'Speaker notes are kept with a saved presentation. They show here once Slatebox has planned this one.' }
  if (!loaded) return { editable: false, heading, next, message: 'Loading your notes…' }
  if (!saved || saved.length !== total)
    return { editable: false, heading, next, message: 'This presentation is still being planned. Its notes show here once it is ready.' }
  if (page && at < 0) return { editable: false, heading, next, message: 'This page has no step of its own yet. Its notes show here once Slatebox has planned it.' }
  if (at < 0 || at >= total) return { editable: false, heading, next, message: 'Press Next to start. Each step\'s notes show here.' }
  return { editable: true, heading, next, message: '' }
}
