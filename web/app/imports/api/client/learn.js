import { Meteor } from 'meteor/meteor'
import { Random } from 'meteor/random'
import createAnonymousUser from './createAnonymousUser'
import { callKept } from './leaveSave'

// Courses from the browser (Slatebox Learn): one thin wrapper per learn.* course action
// (server/actions/learn-courses.mjs), the same handlers and checks that tokens, exec, the MCP server and the CLI reach.
// A refusal rejects with a Meteor.Error whose `error` is the action's code and whose reason is the sentence to show.

const call = (method, input = {}) => Meteor.callAsync(method, input)
// A write sent again after a reconnect is the same request (the registry's idempotency record).
const once = (method, input = {}) => Meteor.callAsync(method, input, { idempotencyKey: Random.id(24) })

// Learn mode: the course a slate was opened from, kept for this tab so a drill-in ("›") keeps the course bar.
const LEARN_KEY = 'sb-learn'
export function rememberLearning(value) {
  try {
    if (value) sessionStorage.setItem(LEARN_KEY, JSON.stringify(value))
    else sessionStorage.removeItem(LEARN_KEY)
  } catch { /* private mode: the address's ?learn= alone */ }
}
export function recalledLearning() {
  try { return JSON.parse(sessionStorage.getItem(LEARN_KEY) || 'null') } catch { return null }
}
/** The course this page's slate was opened from: the address's, else the one kept for this tab. */
export const learningFrom = (params) => params.get('learn') || recalledLearning()?.projectId || null
/** The address that opens a step's slate in learn mode. */
export const learnPath = (shareId, projectId) => `/canvas/${shareId}?learn=${encodeURIComponent(projectId)}`

// Taking a library course (the guided player) needs someone: a visitor becomes a guest first, as copying a slate does.
async function asSomeone() {
  if (!Meteor.userId()) await createAnonymousUser()
}

const learnApi = {
  // Library courses in the guided course player (learn-enroll.mjs): enroll (never a copy), the course as you take it,
  // a step opened or left, an answer, the owner's results and the courses you are taking.
  player: {
    /** @param {{itemId: string, latest?: boolean, run?: 'quick'|'full'}} input  @returns {Promise<object>} the course as you take it */
    enroll: async (input) => {
      await asSomeone()
      return once('learn.enroll', input)
    },
    /** @param {{itemId: string}} input */
    course: (input) => call('learn.course', input),
    /**
     * Where you are (your place to resume, on any device): the script step, the course slate's stop, and the camera when
     * you left while exploring (course-bar.mjs courseSaver builds it).
     * @param {{itemId: string, stepId: string, stopId?: string, cam?: {slateKey?: string|null, viewbox: {x: number, y: number, width: number, height: number}}|null, event?: 'open'|'stay'|'leave', run?: 'quick'|'full'}} input
     */
    step: (input) => call('learn.courseStep', input),
    /** @param {{itemId: string, stepId: string, answer: any}} input */
    // an answer outlives the page: sent again over HTTP if the page goes before it is answered (leaveSave.js)
    respond: (input) => callKept('learn.respond', input, { idempotencyKey: Random.id(24) }),
    /**
     * A badge check's card: where you stand, the stops to look at again before the next attempt, what this attempt asks,
     * and every answer with its reason once you passed.
     * @param {{itemId: string, pathStepId: string}} input
     */
    checkCard: (input) => call('learn.checkCard', input),
    /** The short practice at such a stop. @param {{itemId: string, pathStepId: string, stopId: string, pick?: number}} input */
    checkPractice: (input) => once('learn.checkPractice', input),
    /** @param {{itemId: string}} input */
    results: (input) => call('learn.courseResults', input),
    /** @returns {Promise<{courses: object[]}>} */
    mine: () => call('learn.myEnrollments', {}),
    // Coming back (courses-retention.mjs): quick recalls at 3 and 10 days, played on the course slate, never emailed;
    // the finale's rating board answers through respond (courses.rate, public courses u06, keeps it).
    /** @param {{itemId?: string}} [input]  @returns {Promise<{recalls: object[]}>} one course's recalls, or those due now */
    recall: (input = {}) => call('courses.recall', input),
    /** @param {{itemId: string, day: number, componentId?: string, answer?: {placements: object[]}, answers?: object}} input */
    recallAnswer: (input) => once('courses.recallAnswer', input),
  },
  /** @param {{projectId: string, linkKey?: string}} input  @returns {Promise<{course, progress}>} */
  progress: (input) => call('learn.progress', input),
  /** @param {{projectId: string, stepId: string, event?: 'open'|'stay'|'lastSlide', linkKey?: string}} input */
  markSeen: (input) => call('learn.markSeen', input),
  /** @returns {Promise<{courses: object[]}>} the courses this person has started */
  mine: () => call('learn.mine', {}),
  /** @param {{projectId: string, course: object|null, rev?: number}} input */
  setCourse: (input) => once('learn.setCourse', input),
  /** @param {{projectId: string, path: object[], rev?: number}} input */
  updatePath: (input) => once('learn.updatePath', input),
  /** @param {{projectId: string}} input */
  publish: (input) => once('learn.publishCourse', input),
  /** @param {{projectId?: string}} [input]  @returns {Promise<{certificates: object[]}>} this person's certificates */
  certificates: (input = {}) => call('learn.certificates', input),
  // moving a class account's certificates to the student's own account (in the app only: never a tool or an API route)
  moveStatus: () => call('learn.certificateMoveStatus'),
  requestMove: () => call('learn.requestCertificateMove'),
  previewMove: (token) => call('learn.previewCertificateMove', { token }),
  confirmMove: (token) => call('learn.confirmCertificateMove', { token }),
  /** @param {{certificateId: string}} input */
  getCertificate: (input) => call('learn.getCertificate', input),
  /** @param {{projectId: string, userId?: string, email?: string, teamId?: string, dueAt?: string|null, recertMonths?: number|null}} input */
  assign: (input) => once('learn.assign', input),
  /** @param {{certificateId: string, reason?: string}} input  a course manager or team admin revokes a certificate */
  revokeCertificate: (input) => once('learn.revokeCertificate', input),
  /** @param {{certificateId: string, showName: boolean}} input  the holder: their name on the badge's share card and README badge, or not */
  setCertificateSharing: (input) => once('learn.setCertificateSharing', input),
  /** @param {{projectId: string, assignmentId: string}} input */
  unassign: (input) => once('learn.unassign', input),
  /** @param {{projectId: string}} input  @returns {Promise<object>} the course's learners (managers) */
  report: (input) => call('learn.report', input),
  // Building the course with the agent (learn.build.*): outlines and step drafts to keep, discard (keep []) or undo.
  build: {
    /** @param {{projectId?: string, topic?: string, url?: string, audience?: string, minutes?: number}} input */
    propose: (input) => once('learn.build.propose', input),
    /** @param {{projectId?: string, suggestionId?: string}} input */
    list: (input) => call('learn.build.list', input),
    /** @param {{suggestionId: string, keep?: 'all'|string[]}} input */
    apply: (input) => once('learn.build.apply', input),
    /** @param {{suggestionId: string}} input */
    undo: (input) => once('learn.build.undo', input),
    /** @param {{projectId: string, stepId: string}} input */
    draftStep: (input) => once('learn.build.draftStep', input),
    /** @param {{projectId: string, stepId: string, feedback: string}} input */
    revise: (input) => once('learn.build.revise', input),
    /** @param {{projectId: string}} input */
    review: (input) => call('learn.build.review', input),
  },
  // Group exercises (learn.exercise.*): the facilitator's controls and a participant's part.
  exercise: {
    start: (input) => once('learn.exercise.start', input),
    join: (input) => once('learn.exercise.join', input),
    get: (input) => call('learn.exercise.get', input),
    next: (input) => once('learn.exercise.next', input),
    reveal: (input) => once('learn.exercise.reveal', input),
    close: (input) => once('learn.exercise.close', input),
    idea: (input) => once('learn.exercise.idea', input),
    vote: (input) => once('learn.exercise.vote', input),
  },
  revealVotes: (input) => once('votes.reveal', input),
  /** The slate's shared timer (timer.set), the exercise's Timer. @param {{shareId: string, action: string, seconds?: number}} input */
  timer: (input) => once('timer.set', input),
}

export default learnApi
