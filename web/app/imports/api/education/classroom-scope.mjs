// Who sees "Share to Google Classroom" in the share dialog (launch sweep 2026-12-03: it showed for
// every visitor, developers included). It is open for a person it is relevant to, and held for
// everyone else behind a small "More ways to share", so it is never a dead or hidden capability.
// No Meteor import: the server's answer (education.classroomHint, server/education/meteor.js) and the
// dialog (SlateSharing.jsx) share it; unit-tested in scripts/classroom-scope.test.mjs.
//
// Relevant, in the order the server checks:
//   educator        a verified teacher or staff member (free Slatebox Pro for education)
//   school-email    the account's address is at a school Slatebox recognizes (server/education/domains.mjs)
//   class-team      their team is a class: a teacher's classes team (Classes rostering), or its owner
//                   is a verified educator
//   classroom-mode  a rostered student, or the host of a room in classroom mode (on this slate, or live)

export const CLASSROOM_REASONS = Object.freeze(['educator', 'school-email', 'class-team', 'classroom-mode'])

/** The first reason that applies, or null. Each flag is a plain boolean the caller worked out. */
export function classroomReason({ educator = false, schoolEmail = false, classTeam = false, classroomMode = false } = {}) {
  if (educator === true) return 'educator'
  if (schoolEmail === true) return 'school-email'
  if (classTeam === true) return 'class-team'
  if (classroomMode === true) return 'classroom-mode'
  return null
}

/**
 * Where the dialog puts Share to Classroom: 'open' (with the other ways to share) or 'more' (behind
 * More ways to share). educatorHere: what the page already knows (users.me's education record), so a
 * verified educator never waits for the server; hint: the server's { show } or null while it is asked.
 */
export function classroomPlacement({ educatorHere = false, hint = null } = {}) {
  return educatorHere === true || hint?.show === true ? 'open' : 'more'
}

export const MORE_WAYS_WORDS = Object.freeze({
  show: 'More ways to share',
  hide: 'Fewer ways to share',
})

// Classes in the menu (owner, 2026-12-05: "yes add classes in the sidebar"): for the people Share to
// Classroom opens for as teachers (a verified educator, a recognized school address, a class team) and a
// rostered co-teacher. Never a student (they have their own class view, from their class link) or a guest.
// classroom-mode alone (the host of a classroom room) is not enough: hosting a room is not teaching a class.
export const CLASSES_NAV_REASONS = Object.freeze(['educator', 'school-email', 'class-team'])

/** Whether the menu shows Classes. A guest or student flag that is truthy hides it; coTeacher counts only when true. */
export function classesNavShown({ guest = false, student = false, reason = null, coTeacher = false } = {}) {
  if (guest || student) return false
  return coTeacher === true || CLASSES_NAV_REASONS.includes(reason)
}
