// Where LTI meets work that has not landed yet. Each seam has a default that is safe on its own and
// one place to plug the real thing in. Pure: no Meteor.
//
// 1. Classroom mode (server/roster on feat/edu-rostering). Students may only use Slatebox through a
//    school account in classroom mode (the education plan, section 3). Until the roster core is
//    plugged in, a student's launch is refused with a plain message, and a class list is kept on
//    the LTI class only (no student accounts are made). With the core plugged in, a launch and a
//    class list go to it (rosterCore.admitLaunch, rosterCore.syncClass) as source 'lti'.
// 2. Scores (Slatebox Learn's knowledge checks). Learn reports a finished check with
//    reportScore(...) (meteor.js); the score source says what a check is worth. Until Learn lands
//    the stub source knows no checks, so nothing is sent.
// 3. Content to pick in Deep Linking. Slates and presentations come from the app; courses come
//    from Learn once it registers a source.

export const STUDENTS_WAIT = 'Students can open Slatebox from your LMS once classroom mode is on for this Slatebox server. Ask your teacher.'

/** The classroom seam: { ready, admitLaunch(launch, person), syncClass(cls, roster) }. */
export function createClassroomSeam(rosterCore = null) {
  if (rosterCore && typeof rosterCore.admitLaunch === 'function' && typeof rosterCore.syncClass === 'function') {
    return { ready: true, admitLaunch: (...args) => rosterCore.admitLaunch(...args), syncClass: (...args) => rosterCore.syncClass(...args) }
  }
  return {
    ready: false,
    // A teacher (or an LMS administrator) signs in; a student waits for classroom mode.
    admitLaunch: async (launch) => (launch.role === 'student' ? { refused: STUDENTS_WAIT } : { refused: null }),
    // The class list stays on the LTI class (meteor.js keeps it); nobody gets an account.
    syncClass: async () => ({ provisioned: 0 }),
  }
}

/** The stub score source: no knowledge checks yet. Learn replaces it with registerScoreSource. */
export const STUB_SCORE_SOURCE = Object.freeze({
  ready: false,
  /** { kind, id } → { scoreMaximum, label } for a gradable item, or null. */
  gradable: async () => null,
})

export function createScoreSeam() {
  let source = STUB_SCORE_SOURCE
  return {
    register(next) {
      if (!next || typeof next.gradable !== 'function') throw new Error('A score source has gradable(target).')
      source = { ready: true, ...next }
    },
    get source() {
      return source
    },
  }
}

/** Content sources for the picker: kind → { list(user, { q }) → [{ id, title, gradable? }] }. */
export function createContentSeam(builtIn = {}) {
  const sources = new Map(Object.entries(builtIn))
  return {
    register(kind, source) {
      if (typeof source?.list !== 'function') throw new Error('A content source has list(user, options).')
      sources.set(kind, source)
    },
    kinds: () => [...sources.keys()],
    get: (kind) => sources.get(kind) || null,
  }
}
