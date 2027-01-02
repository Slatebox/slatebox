// The course sign-in ask (Slatebox Learn). Pure: the course player (CoursePlayer.jsx, CourseSlatePlayer.jsx) and the
// tests read it.
//
// Owner 2026-12-10 (moving the 2026-12-08 ask): a visitor or a guest starts a course with no ask at all and plays the
// lessons. The ask comes just before the FIRST scored badge check, where an account starts to matter: a certificate is
// only ever issued to a signed-in person (certificates.mjs certify refuses guests). It says plainly that as a guest
// their progress is kept only in this browser, and that a free account saves it, carries it to other devices and earns
// the certificate. Sign in, Create account (both come back to the same stop, progress and attempts coming with them:
// learn.claimGuest), or Continue as guest, which is remembered per course in this browser so the ask is never in the
// way twice. A guest who passes is still asked to make an account to claim the badge (course-play.mjs claimAction),
// and the course bar carries a small guest line (GUEST_BAR_WORDS) the whole way.

export const GUEST_ASK_WORDS = Object.freeze({
  title: 'Save your progress and earn the badge',
  body: 'You are taking this course as a guest, so your progress is kept only in this browser. Create a free account to save it, pick it up on any device, and earn the certificate when you pass.',
  guest: 'You can keep going as a guest. Your progress stays in this browser, and it comes with you if you make an account later.',
  signIn: 'Sign in',
  create: 'Create account',
  continue: 'Continue as guest',
  /** On a phone the ask is one row (the title, Sign in, this, and a close that continues as a guest): the board keeps the room. */
  createShort: 'Sign up',
})

/** The small guest line the course bar carries for a guest the whole way (it links to sign-up, back to the same stop). */
export const GUEST_BAR_WORDS = Object.freeze({
  line: 'Guest: progress saved in this browser only.',
  action: 'Create account',
})

const SLUG = /^[A-Za-z0-9_-]{1,120}$/
const STOP = /^[A-Za-z0-9_.~-]{1,120}$/

/** Where the choice to continue as a guest is kept in this browser (localStorage), per course. */
export const guestChoiceKey = (slug) => `slatebox.courseGuest.${String(slug || '')}`

/**
 * What the course page does before it enrolls anyone. `account` is account-kind.mjs accountKind ('none' | 'loading' |
 * 'guest' | 'member'). → 'wait' (the account is still arriving: decide nothing on a guess) or 'play'. Nobody is asked
 * at the start any more: a visitor becomes a guest as they enroll and plays the lessons first.
 */
export function startAsk({ account = 'none' } = {}) {
  return account === 'loading' ? 'wait' : 'play'
}

/**
 * Whether a tour stop is a scored badge check: an era check's stop (course-compile.mjs tourStep kind 'eraCheck', each
 * question of a check group too), or a stop of a path step the course's path counts as a check (`path`: the course's
 * path, [{ stepId, kind }]).
 */
export function isBadgeCheckStop(stop, path = null) {
  if (!stop || typeof stop !== 'object') return false
  if (stop.kind === 'eraCheck') return true
  if (!stop.pathStepId || !Array.isArray(path)) return false
  return path.some((p) => p && p.kind === 'check' && p.stepId === stop.pathStepId)
}

/** The index of the course's first scored badge check in its tour, or -1 (a course with no badge check). */
export function firstCheckIndex(tour, path = null) {
  return (tour?.steps || []).findIndex((s) => isBadgeCheckStop(s, path))
}

/**
 * Whether the stop on screen asks a guest to sign in. `account` as startAsk; `chose` whether this browser already chose
 * to continue as a guest for this course; `stop` the tour stop on screen; `recalling` a quick recall (never asked: its
 * stops are the course's checks again, played later). The first badge check the learner reaches asks (the course's
 * first one, as the path goes); nothing before it does, and nothing after the choice. A check already `passed` asks
 * nothing (its answers are opened there, from where the ask would stand; the bar's own line says how to sign in).
 * → 'wait' | 'ask' | 'play'
 */
export function checkAsk({ account = 'none', chose = false, stop = null, path = null, recalling = false, passed = false } = {}) {
  if (account === 'loading') return 'wait'
  if (account === 'member' || chose || recalling || passed) return 'play'
  return isBadgeCheckStop(stop, path) ? 'ask' : 'play'
}

/**
 * The room the guest's ask takes over the stop (px, under the course bar), for the player's topFor: the presenter frames
 * a stop from the bar's bottom + this + 12 (livePresenter.mjs adjust), so with `askBottom` (the card's bottom edge, from
 * the window's top) the stop starts 12px under the card and the card covers no board (r7 walk 2026-12-13: at the right
 * of a wide screen it covered the board's right edge). 0 with no card. Pure.
 */
export function askRoom(askBottom, barHeight = 0) {
  const bottom = Number(askBottom)
  if (!Number.isFinite(bottom) || bottom <= 0) return 0
  return Math.max(0, Math.ceil(bottom - (Number(barHeight) || 0)))
}

/**
 * The room the keyboard's answer row keeps over stop `stepId` ({ stepId, room }): the most it has taken there. It stays
 * when the focus leaves the row and when the row gets shorter (a chip picked up), so the stop moves once and not at
 * every press. Pure.
 */
export const keysRoomAt = (had, stepId, room) => ({ stepId, room: Math.max(had?.stepId === stepId ? had.room : 0, Math.ceil(Number(room) || 0)) })

/**
 * What is left of that room once the row may be closed: none at a stop that is answered (`given`) with the row closed, for
 * the answer and its explanation need the screen; else as it was ({ stepId, room } or null). Pure.
 */
export const keysRoomAfter = (had, stepId, { open = false, given = false } = {}) => (given && !open && had?.stepId === stepId ? null : had ?? null)

/**
 * All the room the player's chrome takes over stop `stepId` (px, under the course bar): the check strip's and the quick
 * run's finish line's together, or the guest's ask, or the keyboard's answer row (each kept for one stop, { stepId,
 * room }), whichever reaches furthest down. Pure.
 */
export const roomOverStop = (stepId, { strip = 0, quick = 0, ask = null, keys = null } = {}) => Math.max(strip + quick, ...[ask, keys].map((one) => (one && stepId && one.stepId === stepId ? one.room : 0)))

/**
 * Sign in, back into this course (login-return.mjs loginDestination takes ?course=&step=): the guest's progress comes
 * with them (learn.claimGuest).
 */
export function courseSignInPath(slug, stopId = null) {
  if (!SLUG.test(String(slug || ''))) return '/login'
  return `/login?course=${slug}${STOP.test(String(stopId || '')) ? `&step=${stopId}` : ''}`
}
