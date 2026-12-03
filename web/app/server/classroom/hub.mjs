// Where the running Google Classroom parts are found (set at server start), so the actions
// (server/actions/classroom.mjs) stay plain imports and the contract can be generated without Meteor.
//   setClassroomService(service)        the Google connector's wiring, once Google is set up (classroom/meteor.js)
//   setClassroomLinks({ slateGrant, projectLinkKey })   how a slate's or a course's student link is found
//   setClassroomRosterImporter(importer)                Slatebox Classes' roster core, once it is on this
//                                       server: { import(principal, { roster, course }), forget?(principal, courseIds) }
// Without a service, every classroom.* action answers not_configured; without an importer, bringing a
// class in is not offered (classroom.status offers.roster false).
let service = null
let links = null
let importer = null

export const setClassroomService = (value) => {
  service = value || null
}
export const classroomService = () => service
export const setClassroomLinks = (value) => {
  links = value || null
}
export const classroomLinks = () => links
export const setClassroomRosterImporter = (value) => {
  importer = value && typeof value.import === 'function' ? value : null
}
export const classroomRosterImporter = () => importer
