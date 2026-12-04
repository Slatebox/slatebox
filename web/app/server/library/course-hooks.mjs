// Where courses in the library (kind course, Slatebox Learn) meet the code that makes a course: server/learn/meteor.js
// fills these at start (setLibraryCourses) with server/learn/course-pack.mjs createCourseStarter, so the library core
// never imports the learn stores. Until they are set, a course is listed but not started (409 course_unavailable).
//
//   preview(principal, { item, version }) → { shareId: null, name, course }   the course's record and path, nothing made
//   start(principal, { item, version, name }) → { shareId, projectId, name } a project of the person's own with the course
//   setReadable(itemId, readable) optional: a person's public course taken down (withdrawn by its author or unpublished
//     by an administrator) has its published slates made private, so their addresses stop opening them

const hooks = { preview: null, start: null, setReadable: null }

export function setLibraryCourses(next = {}) {
  for (const key of Object.keys(hooks)) hooks[key] = typeof next[key] === 'function' ? next[key] : null
}

/** The hooks as the core reads them: null until the learn code set them. */
export const libraryCourses = () => (hooks.preview && hooks.start ? hooks : null)
