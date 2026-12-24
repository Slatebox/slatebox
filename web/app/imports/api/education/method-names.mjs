// The Meteor method names for free Slatebox Pro for teachers and staff (server/education/meteor.js),
// shared by the page and the server.
export const EDUCATION_METHODS = Object.freeze({
  status: 'education.status',
  // whether Share to Google Classroom is open in the share dialog (imports/api/education/classroom-scope.mjs)
  classroomHint: 'education.classroomHint',
  start: 'education.start',
  confirm: 'education.confirm',
  signIn: 'education.signIn',
  request: 'education.request',
  // Slatebox staff's educator mode (staff-mode.mjs): the account menu's toggle
  staffMode: 'education.staffMode',
  adminQueue: 'education.admin.queue',
  adminDecide: 'education.admin.decide',
  adminSearch: 'education.admin.search',
  adminGrant: 'education.admin.grant',
  adminRevoke: 'education.admin.revoke',
  adminDomains: 'education.admin.domains',
  adminSetDomain: 'education.admin.setDomain',
})
