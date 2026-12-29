// Slatebox Learn (server/learn): attempts, progress, enrollments and answers, assignments and their mail, the
// builder's suggestions and the group exercises. Moved from server/learn/meteor.js, where every server made them at
// every start.
export default [
  // a certificate move's requests and records (certificate-move.mjs): by target and by class account; a request goes
  // by its expiresAt (a move record has none)
  ['learnCertificateMoves', { targetId: 1 }],
  ['learnCertificateMoves', { classId: 1 }],
  ['learnCertificateMoves', { expiresAt: 1 }, { expireAfterSeconds: 0 }],
  // a learner's attempts by slate, board and learner; progress by learner and by course
  ['learnAttempts', { slateId: 1, boardId: 1, learner: 1 }],
  ['learnAttempts', { guestId: 1 }, { sparse: true }],
  // results that came with a moved team: a person's own, a slate's, and an import's (discarded together)
  ['learnMovedResults', { userId: 1 }],
  ['learnMovedResults', { slateId: 1 }],
  ['learnMovedResults', { teamImportId: 1 }],
  ['learnProgress', { userId: 1 }, { sparse: true }],
  ['learnProgress', { guestId: 1 }, { sparse: true }],
  ['learnProgress', { projectId: 1 }],
  // enrollments by learner (My learning) and by course (its owner's results); answers by enrollment and by course
  ['learnEnrollments', { userId: 1 }, { sparse: true }],
  ['learnEnrollments', { guestId: 1 }, { sparse: true }],
  ['learnEnrollments', { itemId: 1 }],
  ['learnEnrollments', { startedAt: 1 }],
  ['learnResponses', { enrollmentId: 1 }],
  ['learnResponses', { itemId: 1 }],
  // learn.tally counts one component's rows (a poll or scale on a course slate) on every answer
  ['learnResponses', { itemId: 1, componentId: 1 }, { partialFilterExpression: { componentId: { $exists: true } } }],
  ['learnResponses', { userId: 1 }, { sparse: true }],
  ['learnAssignments', { projectId: 1 }],
  ['learnAssignments', { 'assignee.userId': 1 }, { sparse: true }],
  ['learnAssignments', { 'assignee.email': 1 }, { sparse: true }],
  ['learnAssignments', { 'assignee.teamId': 1 }, { sparse: true }],
  // course emails: counted by who sent them and by address (the limits), gone after a year
  ['learnAssignmentMail', { by: 1, at: -1 }],
  ['learnAssignmentMail', { addressHash: 1, projectId: 1 }],
  ['learnAssignmentMail', { expireAt: 1 }, { expireAfterSeconds: 0 }],
  // suggestions are read by project (or, before one is made, by their author) and go after their purgeAt
  ['courseSuggestions', { driveId: 1, created: -1 }],
  ['courseSuggestions', { 'applied.driveId': 1 }, { sparse: true }],
  ['courseSuggestions', { createdBy: 1, driveId: 1 }],
  ['courseSuggestions', { purgeAt: 1 }, { expireAfterSeconds: 0 }],
  // one drafting request per project (or person) at a time, across servers; one live run of a step at a time
  ['courseSuggestions', { lockKey: 1 }, { unique: true, partialFilterExpression: { status: { $eq: 'drafting' } } }],
  ['learnSessions', { slateId: 1, stepId: 1 }, { unique: true, partialFilterExpression: { live: { $eq: true } } }],
  ['learnSessions', { slateId: 1, stepId: 1, state: 1 }],
  ['learnSessions', { projectId: 1 }],
]
