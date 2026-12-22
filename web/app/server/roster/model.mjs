// Slatebox Classes: the one shape every roster source is read into (Clever, ClassLink, OneRoster
// REST and CSV, a roster photo, typed or pasted names), and the words and limits the rest of
// server/roster shares. Pure: no Meteor, no database.
//
// A class is a project (a drive) in its primary teacher's team. Its students are members of that
// team with role 'student' and a viewer grant on the class project (learner: true); a co-teacher is
// a member with role 'coteacher' and an editor grant on the classes they co-teach. A district is a
// rosterConnections row; a school is a name on it and an id on each teacher team and identity.
//
// The canonical roster (what every reader returns):
//   {
//     source: 'clever' | 'classlink' | 'oneroster' | 'csv' | 'manual',
//     version?: '1.1' | '1.2' | 'v3.1',
//     mode: 'bulk' | 'delta',
//     orgs:        [{ externalId, type: 'district' | 'school' | 'other', name, parentId?, status }]
//     terms:       [{ externalId, title, type, start?: 'YYYY-MM-DD', end?: 'YYYY-MM-DD', parentId?, status }]
//     courses:     [{ externalId, title, code?, status }]
//     classes:     [{ externalId, title, courseId?, schoolId?, termIds: [], period?, status }]
//     users:       [{ externalId, role: 'student' | 'teacher' | 'admin', first, last, email?, grades: [], orgIds: [], status }]
//     enrollments: [{ externalId, classId, userId, role: 'student' | 'teacher' | 'aide', primary: boolean, status }]
//   }
// status is 'active' or 'tobedeleted'. Parents, guardians, relatives and contacts never reach this
// shape: each reader drops them, and demographics (birth date, sex, race, ELL, IEP) are never read.

export const SOURCES = Object.freeze(['clever', 'classlink', 'oneroster', 'csv', 'manual'])
// The badge on a class card.
export const SOURCE_LABELS = Object.freeze({ clever: 'Clever', classlink: 'ClassLink', oneroster: 'SIS', csv: 'SIS', manual: 'Added by you' })

// The membership roles a roster gives in a teacher's team (the teacher owns it).
export const MEMBERSHIP_ROLES = Object.freeze(['student', 'coteacher'])
export const AGE_BANDS = Object.freeze(['under13', '13-17', 'adult', 'unknown'])

export const ROSTER_LIMITS = Object.freeze({
  nameChars: 40,
  titleChars: 120,
  idChars: 256,
  namesPerPhoto: 60,
  namesPerClass: 200,
  classesPerTeacher: 200,
  // what one run may read, so one large district cannot starve the job queue
  recordsPerRun: 400000,
  csvBytes: 64 * 1024 * 1024,
  photoBytes: 5 * 1024 * 1024,
})

// How long a leaver's work, a disconnected district's students and a dropped student's copies wait
// before they are deleted (the district may set a longer retention).
export const RETENTION_DAYS = 30
export const DAY_MS = 24 * 60 * 60 * 1000

export class RosterError extends Error {
  /** details: for agents and API callers (actions/errors.mjs passes them on); the message is what a person reads */
  constructor(status, code, message, details) {
    super(message)
    this.status = status
    this.code = code
    if (details !== undefined) this.details = details
  }
}
export const refuse = (status, code, message) => {
  throw new RosterError(status, code, message)
}

const text = (value) => (typeof value === 'string' ? value : typeof value === 'number' ? String(value) : '')

/** An external id as a source gives it: trimmed text, at most 256 characters, or '' when there is none. */
export const externalIdOf = (value) => {
  const id = text(value).trim()
  return id && id.length <= ROSTER_LIMITS.idChars && !/[\u0000-\u001f]/.test(id) ? id : ''
}

/** Words for a title (a class, a course, a term, a school): one line, at most 120 characters. */
export const titleOf = (value) => text(value).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, ROSTER_LIMITS.titleChars)

// A name is letters (any script), marks, spaces, hyphens, apostrophes and periods.
const NAME = /^[\p{L}\p{M}][\p{L}\p{M} .'’-]*$/u

/** A person's name, checked: one line, at most 40 characters, letters and the marks names use; '' when it is not one. */
export function cleanName(value) {
  const name = text(value).normalize('NFC').replace(/\s+/g, ' ').trim()
  if (!name || name.length > ROSTER_LIMITS.nameChars || !NAME.test(name)) return ''
  return name
}

/** The first letter of a last name ('' for none). */
export const initialOf = (last) => {
  const name = cleanName(last)
  return name ? [...name][0].toUpperCase() : ''
}

/** How a student is shown: first name and last initial ("Maya R."). */
export function studentName({ first, last } = {}) {
  const f = cleanName(first)
  const i = initialOf(last)
  return [f, i && `${i}.`].filter(Boolean).join(' ') || 'Student'
}

/** A class project's name: "Biology 1 · P3 · Spring 2027" (the parts there are). */
export function classProjectName({ title, period, term } = {}) {
  const parts = [titleOf(title) || 'Class']
  const p = titleOf(period)
  if (p) parts.push(/^\d+$/.test(p) ? `P${p}` : p)
  const t = titleOf(term)
  if (t) parts.push(t)
  return parts.join(' · ').slice(0, ROSTER_LIMITS.titleChars)
}

const DATE = /^(\d{4})-(\d{2})-(\d{2})/
/** A YYYY-MM-DD date (the first ten characters of an ISO date), or null. */
export function dateOf(value) {
  const match = DATE.exec(text(value))
  if (!match) return null
  const at = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  return Number.isFinite(at) ? `${match[1]}-${match[2]}-${match[3]}` : null
}
export const dayMs = (date) => (dateOf(date) ? Date.parse(`${dateOf(date)}T00:00:00Z`) : null)

/** 'tobedeleted' or 'active' (OneRoster's status; a blank status in a bulk file is active). */
export const statusOf = (value) => (text(value).trim().toLowerCase() === 'tobedeleted' ? 'tobedeleted' : 'active')

/** An empty canonical roster. */
export const emptyRoster = (source, extra = {}) => ({ source, mode: 'bulk', orgs: [], terms: [], courses: [], classes: [], users: [], enrollments: [], ...extra })

// The person roles a source may name, and what each is here. Anything else (parent, guardian,
// relative, a contact) is dropped: null.
const PERSON_ROLES = Object.freeze({
  student: 'student',
  teacher: 'teacher',
  aide: 'teacher',
  proctor: 'teacher',
  administrator: 'admin',
  districtadministrator: 'admin',
  siteadministrator: 'admin',
  systemadministrator: 'admin',
  principal: 'admin',
  district_admin: 'admin',
  school_admin: 'admin',
  staff: null,
  counselor: null,
  guardian: null,
  parent: null,
  relative: null,
  contact: null,
})
export const personRoleOf = (value) => PERSON_ROLES[text(value).trim().toLowerCase()] ?? null

const ENROLLMENT_ROLES = Object.freeze({ student: 'student', teacher: 'teacher', aide: 'aide', proctor: 'aide', 'co-teacher': 'aide', coteacher: 'aide' })
export const enrollmentRoleOf = (value) => ENROLLMENT_ROLES[text(value).trim().toLowerCase()] ?? null

export const truthy = (value) => value === true || ['true', 'y', 'yes', '1'].includes(text(value).trim().toLowerCase())

/** The fields a roster must never carry into Slatebox (checked by tests over everything written). */
export const NEVER_STORED = Object.freeze(['birthDate', 'dob', 'sex', 'gender', 'race', 'ethnicity', 'hispanicOrLatinoEthnicity', 'ell_status', 'iep_status', 'frl_status', 'contacts', 'guardians', 'agentSourcedIds', 'password', 'photo'])
