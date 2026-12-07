// Courses in flight (Slatebox Learn): started (there is a place to continue from) and not finished. The one rule
// Continue's cards (course-continue.mjs) and the menu's "My courses (2)" (owner, 2026-12-07) both read. Tiny and pure
// on purpose: the app's menu carries it on every page (first load), so nothing heavier comes along.

/**
 * A course in flight: started (it has a place to continue from) and not finished. c: a learn.myEnrollments course.
 */
export const inFlight = (c) => Boolean(c && !c.complete && c.at && c.place?.text)

/** How many courses are in flight. courses: learn.myEnrollments courses. */
export const inFlightCount = (courses = []) => (Array.isArray(courses) ? courses : []).filter(inFlight).length

// The menu's My courses count (owner, 2026-12-07: "the number of courses in flight as a (2) next to the My courses
// link"): one row of the client-only learnInFlight collection, published by learn.inFlight (server/learn/in-flight.js).
export const IN_FLIGHT_PUBLICATION = 'learn.inFlight'
export const IN_FLIGHT_COLLECTION = 'learnInFlight'
export const IN_FLIGHT_ID = 'mine'

/** The menu row's words: nothing added at 0; "My courses (2)" to see, "My courses, 2 in progress" to hear. */
export function inFlightNav(title, count) {
  const n = Number.isInteger(count) && count > 0 ? count : 0
  return n ? { text: `${title} (${n})`, label: `${title}, ${n} in progress` } : { text: title, label: null }
}

