// The lines under the course bar's track, from one place: the player's bar (CourseBar.jsx, as CourseSlatePlayer fills
// it) and the server's first stop (server/first-load/course-shell.mjs) both read them here, so the two bars say the same
// thing and stand as tall as each other.
//
// r8 TEST walk C (2026-12-14): on a full course at 390 the player's bar added "· Quick run, about 10 minutes" to the
// place line, where it wraps to a row of its own, and the shell's bar did not. The player's bar was about 20 px taller,
// so at the hand-off the stop was framed lower and smaller: its words moved 6.5/18.3 px and its card shrank by 14x19 px.
//
//   place: "Stop 1 of 45 · about 25 min" (course-bar.mjs courseBarModel's line), or null
//   offer: { label, href } on a full course's opening (up to its cover) when the course offers a quick run, else null
//   guest: { line, action, to } for a visitor or a guest (the player signs a visitor in as a guest as it opens), else null
//
// Pure: no Meteor, no React.
import { QUICK_WORDS, offersQuick, quickRunPath } from './course-quick.mjs'
import { GUEST_BAR_WORDS } from './course-start.mjs'
import { courseSignupPath } from './course-play.mjs'

/** The id of a course's cover stop (the overview, after the opening). */
const COVER = '~overview'

/**
 * Whether the bar offers the quick run beside the place line: a full course (not the quick run, not a quick recall)
 * that offers one, the learner not finished with it, on a stop up to its cover.
 */
export function quickOfferShown({ script = null, tour = null, index = 0, quickRun = false, recalling = false, complete = false } = {}) {
  if (recalling || quickRun || complete || !script || !offersQuick(script)) return false
  const steps = Array.isArray(tour?.steps) ? tour.steps : []
  const cover = Math.max(0, steps.findIndex((s) => s?.id === COVER))
  return (Number(index) || 0) <= cover
}

/** Whether the bar carries the guest line: someone with no account yet (a visitor, or a guest), never in a quick recall. */
export const guestLineShown = ({ account = 'none', recalling = false } = {}) => !recalling && (account === 'guest' || account === 'none')

/** The bar's lines: { place, offer, guest } (see the top of this file). */
export function courseBarLines({ line = null, offer = false, guest = false, slug = '', stopId = null } = {}) {
  return {
    place: line ? String(line) : null,
    offer: line && offer ? { label: QUICK_WORDS.offer, href: quickRunPath(slug) } : null,
    guest: guest ? { line: GUEST_BAR_WORDS.line, action: GUEST_BAR_WORDS.action, to: courseSignupPath(slug, stopId) } : null,
  }
}

/** The words a bar's lines read as, one string per line (place with its offer, then the guest line): the parity check. */
export function barLinesText(lines) {
  const out = []
  if (lines?.place) out.push(lines.offer ? `${lines.place} · ${lines.offer.label}` : lines.place)
  if (lines?.guest) out.push(`${lines.guest.line} ${lines.guest.action}`)
  return out
}
