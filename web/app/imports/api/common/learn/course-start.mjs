// Before a course starts (Slatebox Learn, owner 2026-12-08: "before a user takes a course, if they're a guest/anonymous
// slatebox user - we should ask them to sign in so that they get real credit"). Pure: the course player's page
// (CoursePlayer.jsx) and the tests read it.
//
// A certificate is only ever issued to a signed-in person (certificates.mjs certify refuses guests). So a visitor or a
// guest is asked first: Sign in, or Create account, so every badge check they pass counts toward a certificate; or
// Continue as guest, which plays the whole course as practice for credit later: their progress and their badge-check
// attempts are kept and come with them when they sign up (learn.claimGuest), and a guest who passes is asked to sign
// in to claim the badge (course-play.mjs claimAction). Their choice is remembered per course in this browser, so the
// ask is never in the way twice.

export const GUEST_ASK_WORDS = Object.freeze({
  title: 'Sign in so your certificate counts',
  body: 'Badges are issued to people with a Slatebox account. Sign in or make a free account first, and every badge check you pass counts toward your certificate.',
  guest: 'You can also take the course as a guest. Your progress and attempts are kept, and they come with you when you sign up.',
  signIn: 'Sign in',
  create: 'Create account',
  continue: 'Continue as guest',
})

const SLUG = /^[A-Za-z0-9_-]{1,120}$/
const STOP = /^[A-Za-z0-9_.~-]{1,120}$/

/** Where the choice to continue as a guest is kept in this browser (localStorage), per course. */
export const guestChoiceKey = (slug) => `slatebox.courseGuest.${String(slug || '')}`

/**
 * What the course page does before it enrolls anyone. `account` is account-kind.mjs accountKind ('none' | 'loading' |
 * 'guest' | 'member'); `chose` whether this browser already chose to continue as a guest for this course.
 * → 'wait' (the account is still arriving: decide nothing on a guess), 'ask' or 'play'.
 */
export function startAsk({ account = 'none', chose = false } = {}) {
  if (account === 'loading') return 'wait'
  if (account === 'member') return 'play'
  return chose ? 'play' : 'ask'
}

/**
 * Sign in, back into this course (login-return.mjs loginDestination takes ?course=&step=): the guest's progress comes
 * with them (learn.claimGuest).
 */
export function courseSignInPath(slug, stopId = null) {
  if (!SLUG.test(String(slug || ''))) return '/login'
  return `/login?course=${slug}${STOP.test(String(stopId || '')) ? `&step=${stopId}` : ''}`
}
