// "For your classroom" on My slates (owner, 2026-12-05: "a small strip on the home page for educators: start a class,
// browse courses, run a live poll, share to Classroom"). Pure, so the page and its test read the same rules.
//
// Who sees it: a verified educator (the education record a school email, a school sign-in, an admin or staff
// educator mode sets: educationActive), signed in, never a guest or a rostered student. Hidden for good on this
// device once its person says so. Every link goes somewhere that works: the live poll only where Join by phone is
// on (the /teach poll start says the same), and Share to Classroom is said as where it is (each slate's Share),
// never a button that needs a slate it does not have.
import { educationActive } from './entitlement.mjs'

export const CLASSROOM_STRIP_TITLE = 'For your classroom'
export const CLASSROOM_STRIP_HIDDEN_KEY = 'sb-classroom-strip-hidden'

const LINKS = Object.freeze([
  Object.freeze({ id: 'class', label: 'Start a class', to: '/classes' }),
  Object.freeze({ id: 'courses', label: 'Browse courses', to: '/courses' }),
  Object.freeze({ id: 'poll', label: 'Run a live poll', to: '/teach', needsRooms: true }),
])
export const CLASSROOM_SHARE_LINE = 'Share any slate to Google Classroom from its Share button.'

/** Whether My slates shows the strip for this account. */
export function classroomStripShown(user, { now = Date.now(), hidden = false } = {}) {
  if (hidden || !user || user.isAnonymous === true || user.classroom?.student === true) return false
  return educationActive(user.education, now)
}

/** The strip's links, in order; the live poll only where Join by phone is on. */
export function classroomStripLinks({ rooms = false } = {}) {
  return LINKS.filter((link) => !link.needsRooms || rooms)
}
