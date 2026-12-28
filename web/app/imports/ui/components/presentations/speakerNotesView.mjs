// What presenter view (SpeakerNotes.jsx) shows, kept pure so it can be tested: the step on screen,
// whether its notes can be written now, what comes next, and the clock.
import { stepKey } from '../../../api/common/speaker-notes.mjs'
import { talkPlaces } from '../../../api/common/presentation-lift.mjs'
import { stepName, stepOf } from './presentationSteps.mjs'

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
 * screen (-1 before the first). → { editable, heading, message, next, place? }. The notes of a step can be
 * written once the deck is saved and the steps playing are the saved deck's (a plan still arriving
 * plays other steps for a moment). A scene added here or in another window makes it no other deck: `place`
 * is where the step on screen is in the saved one, where that is another place.
 * live: it plays on the live canvas; steps are counted as the presenter's bar does.
 * planWaits: the saved deck is a plan that waits to be used, over other steps maybe.
 * page: { at, total } where a design plays page by page: currentView is then the step kept for that page, or -1.
 * page.at is -1 on a room's join card, which comes before the pages.
 */
export function presenterView({ row, viewpoints, currentView, presentationId, loaded, live = false, page = null, planWaits = false }) {
  const steps = Array.isArray(viewpoints) ? viewpoints : []
  const total = steps.length
  const at = Number.isInteger(currentView) ? currentView : -1
  const { step, total: last, start: opening } = stepOf(at, steps, { live })
  const nextPoint = at + 1 < total ? steps[at + 1] : null
  const next = page ? (page.at + 1 < page.total ? `Page ${page.at + 2}` : 'The end of the presentation.') : nextPoint ? words(nextPoint) || stepName(at + 1, opening) : at >= 0 && total ? 'The end of the presentation.' : ''
  const heading = page?.at < 0 ? 'Join by phone' : page ? (page.total > 1 ? `Page ${page.at + 1} of ${page.total}` : 'The page') : at >= 0 && at < total ? `${step ? `Step ${step} of ${last}` : 'The opening'}${words(steps[at]) ? `: ${words(steps[at])}` : ''}` : 'The whole slate'
  if (page?.at < 0) return { editable: false, heading, next, message: 'People join the room with this code. Next shows the design.' }
  const saved = Array.isArray(row?.viewpoints) ? row.viewpoints : null
  if (!presentationId || (loaded && !row))
    return { editable: false, heading, next, message: 'Speaker notes are kept with a saved presentation. They show here once Slatebox has planned this one.' }
  if (!loaded) return { editable: false, heading, next, message: 'Loading your notes…' }
  if (saved && planWaits && (saved.length !== total || saved.some((step, k) => stepKey(step) !== stepKey(steps[k]))))
    return { editable: false, heading, next, message: 'Slatebox\'s plan is ready, and notes are kept with its steps. Press Use it to write them.' }
  const places = saved && talkPlaces(row, steps)
  if (!places)
    return { editable: false, heading, next, message: 'This presentation is still being planned. Its notes show here once it is ready.' }
  if (page && at < 0) return { editable: false, heading, next, message: 'This page has no step of its own yet. Its notes show here once Slatebox has planned it.' }
  if (at < 0 || at >= total) return { editable: false, heading, next, message: 'Press Next to start. Each step\'s notes show here.' }
  if (places[at] < 0) return { editable: false, heading, next, message: 'This step is being saved. Its notes show here in a moment.' }
  return { editable: true, heading, next, message: '', ...(places[at] !== at && { place: places[at] }) }
}
