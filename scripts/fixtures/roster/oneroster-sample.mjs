// A small district in the shape of the 1EdTech OneRoster sample files: one district, two schools,
// a school year and two semesters, three classes, two teachers, an aide, four students, a guardian,
// and a district administrator. 1.1 (role on users.csv) and 1.2 (roles.csv) column sets, and a
// demographics.csv that must never be read. All names are made up.
import { writeZip } from '../../../web/app/server/diagram-import/zip.mjs'

const csv = (rows) => rows.map((row) => row.map((cell) => (/[",\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell)).join(',')).join('\r\n') + '\r\n'

export const ORGS = csv([
  ['sourcedId', 'status', 'dateLastModified', 'name', 'type', 'identifier', 'parentSourcedId'],
  ['d1', 'active', '2026-08-01T00:00:00Z', 'Maple Valley School District', 'district', 'MVSD', ''],
  ['s1', 'active', '2026-08-01T00:00:00Z', 'Maple Valley Middle School', 'school', 'MVMS', 'd1'],
  ['s2', 'active', '2026-08-01T00:00:00Z', 'Maple Valley High School', 'school', 'MVHS', 'd1'],
])
export const SESSIONS = csv([
  ['sourcedId', 'status', 'dateLastModified', 'title', 'type', 'startDate', 'endDate', 'parentSourcedId', 'schoolYear'],
  ['y27', 'active', '2026-08-01T00:00:00Z', '2026-2027', 'schoolYear', '2026-08-20', '2027-06-10', '', '2027'],
  ['fall', 'active', '2026-08-01T00:00:00Z', 'Fall 2026', 'semester', '2026-08-20', '2027-01-15', 'y27', '2027'],
  ['spring', 'active', '2026-08-01T00:00:00Z', 'Spring 2027', 'semester', '2027-01-20', '2027-06-10', 'y27', '2027'],
])
export const COURSES = csv([
  ['sourcedId', 'status', 'dateLastModified', 'schoolYearSourcedId', 'title', 'courseCode', 'grades', 'orgSourcedId', 'subjects', 'subjectCodes'],
  ['c-bio', 'active', '2026-08-01T00:00:00Z', 'y27', 'Biology 1', 'BIO1', '09', 's2', 'science', ''],
  ['c-sci7', 'active', '2026-08-01T00:00:00Z', 'y27', 'Science 7', 'SCI7', '07', 's1', 'science', ''],
])
export const CLASSES = csv([
  ['sourcedId', 'status', 'dateLastModified', 'title', 'grades', 'courseSourcedId', 'classCode', 'classType', 'location', 'schoolSourcedId', 'termSourcedIds', 'subjects', 'subjectCodes', 'periods'],
  ['k-bio-3', 'active', '2026-08-01T00:00:00Z', 'Biology 1', '09', 'c-bio', 'BIO1-3', 'scheduled', 'Room 12', 's2', 'y27,fall', 'science', '', '3'],
  ['k-sci7-1', 'active', '2026-08-01T00:00:00Z', 'Science 7', '07', 'c-sci7', 'SCI7-1', 'scheduled', 'Room 4', 's1', 'fall', 'science', '', '1'],
  ['k-empty', 'active', '2026-08-01T00:00:00Z', 'Study Hall', '07', '', 'SH', 'scheduled', '', 's1', 'fall', '', '', '6'],
])
// 1.1: one role per user
export const USERS_11 = csv([
  ['sourcedId', 'status', 'dateLastModified', 'enabledUser', 'orgSourcedIds', 'role', 'username', 'userIds', 'givenName', 'familyName', 'middleName', 'identifier', 'email', 'sms', 'phone', 'agentSourcedIds', 'grades', 'password'],
  ['t1', 'active', '2026-08-01T00:00:00Z', 'true', 's2', 'teacher', 'jlee', '', 'Jordan', 'Lee', '', 'T1', 'jlee@mvsd.example', '', '', '', '', ''],
  ['t2', 'active', '2026-08-01T00:00:00Z', 'true', 's1', 'teacher', 'aokafor', '', 'Ada', 'Okafor', '', 'T2', 'aokafor@mvsd.example', '', '', '', '', ''],
  ['a1', 'active', '2026-08-01T00:00:00Z', 'true', 's2', 'aide', 'mchen', '', 'Min', 'Chen', '', 'A1', 'mchen@mvsd.example', '', '', '', '', ''],
  ['u1', 'active', '2026-08-01T00:00:00Z', 'true', 's2', 'student', 'mrivera', '', 'Maya', 'Rivera', '', 'S1', 'mrivera@students.mvsd.example', '', '', 'g1', '09', ''],
  ['u2', 'active', '2026-08-01T00:00:00Z', 'true', 's2', 'student', 'nkhan', '', 'Noah', 'Khan', '', 'S2', '', '', '', '', '10', ''],
  ['u3', 'active', '2026-08-01T00:00:00Z', 'true', 's1', 'student', 'zpark', '', 'Zoe', 'Park', '', 'S3', '', '', '', '', '07', ''],
  ['u4', 'active', '2026-08-01T00:00:00Z', 'true', 's1', 'student', 'lsmith', '', 'Liam', 'Smith', '', 'S4', '', '', '', '', '', ''],
  ['g1', 'active', '2026-08-01T00:00:00Z', 'true', 's2', 'guardian', 'parent1', '', 'Rosa', 'Rivera', '', 'G1', 'rosa@example.com', '555', '555', 'u1', '', ''],
  ['adm', 'active', '2026-08-01T00:00:00Z', 'true', 'd1', 'administrator', 'it', '', 'Pat', 'Morgan', '', 'AD', 'it@mvsd.example', '', '', '', '', ''],
])
// 1.2: roles.csv, users.csv without a role column
export const USERS_12 = csv([
  ['sourcedId', 'status', 'dateLastModified', 'enabledUser', 'username', 'userIds', 'givenName', 'familyName', 'middleName', 'identifier', 'email', 'sms', 'phone', 'agentSourcedIds', 'grades', 'password', 'userMasterIdentifier', 'resourceSourcedIds', 'preferredGivenName', 'preferredMiddleName', 'preferredFamilyName', 'primaryOrgSourcedId', 'pronouns'],
  ['t1', 'active', '2026-08-01T00:00:00Z', 'true', 'jlee', '', 'Jordan', 'Lee', '', 'T1', 'jlee@mvsd.example', '', '', '', '', '', '', '', '', '', '', 's2', ''],
  ['t2', 'active', '2026-08-01T00:00:00Z', 'true', 'aokafor', '', 'Ada', 'Okafor', '', 'T2', 'aokafor@mvsd.example', '', '', '', '', '', '', '', '', '', '', 's1', ''],
  ['a1', 'active', '2026-08-01T00:00:00Z', 'true', 'mchen', '', 'Min', 'Chen', '', 'A1', 'mchen@mvsd.example', '', '', '', '', '', '', '', '', '', '', 's2', ''],
  ['u1', 'active', '2026-08-01T00:00:00Z', 'true', 'mrivera', '', 'Maya', 'Rivera', '', 'S1', 'mrivera@students.mvsd.example', '', '', 'g1', '09', '', '', '', '', '', '', 's2', ''],
  ['u2', 'active', '2026-08-01T00:00:00Z', 'true', 'nkhan', '', 'Noah', 'Khan', '', 'S2', '', '', '', '', '10', '', '', '', '', '', '', 's2', ''],
  ['u3', 'active', '2026-08-01T00:00:00Z', 'true', 'zpark', '', 'Zoe', 'Park', '', 'S3', '', '', '', '', '07', '', '', '', '', '', '', 's1', ''],
  ['u4', 'active', '2026-08-01T00:00:00Z', 'true', 'lsmith', '', 'Liam', 'Smith', '', 'S4', '', '', '', '', '', '', '', '', '', '', '', 's1', ''],
  ['g1', 'active', '2026-08-01T00:00:00Z', 'true', 'parent1', '', 'Rosa', 'Rivera', '', 'G1', 'rosa@example.com', '555', '555', 'u1', '', '', '', '', '', '', '', 's2', ''],
  ['adm', 'active', '2026-08-01T00:00:00Z', 'true', 'it', '', 'Pat', 'Morgan', '', 'AD', 'it@mvsd.example', '', '', '', '', '', '', '', '', '', '', 'd1', ''],
])
export const ROLES_12 = csv([
  ['sourcedId', 'status', 'dateLastModified', 'userSourcedId', 'roleType', 'role', 'beginDate', 'endDate', 'orgSourcedId', 'userProfileSourcedId'],
  ['r-t1', 'active', '', 't1', 'primary', 'teacher', '', '', 's2', ''],
  ['r-t2', 'active', '', 't2', 'primary', 'teacher', '', '', 's1', ''],
  ['r-a1', 'active', '', 'a1', 'primary', 'aide', '', '', 's2', ''],
  ['r-u1', 'active', '', 'u1', 'primary', 'student', '', '', 's2', ''],
  ['r-u2', 'active', '', 'u2', 'primary', 'student', '', '', 's2', ''],
  ['r-u3', 'active', '', 'u3', 'primary', 'student', '', '', 's1', ''],
  ['r-u4', 'active', '', 'u4', 'primary', 'student', '', '', 's1', ''],
  ['r-g1', 'active', '', 'g1', 'primary', 'guardian', '', '', 's2', ''],
  ['r-adm', 'active', '', 'adm', 'primary', 'districtAdministrator', '', '', 'd1', ''],
])
export const ENROLLMENTS = csv([
  ['sourcedId', 'status', 'dateLastModified', 'classSourcedId', 'schoolSourcedId', 'userSourcedId', 'role', 'primary', 'beginDate', 'endDate'],
  ['e1', 'active', '', 'k-bio-3', 's2', 't1', 'teacher', 'true', '', ''],
  ['e2', 'active', '', 'k-bio-3', 's2', 'a1', 'aide', 'false', '', ''],
  ['e3', 'active', '', 'k-bio-3', 's2', 'u1', 'student', 'false', '', ''],
  ['e4', 'active', '', 'k-bio-3', 's2', 'u2', 'student', 'false', '', ''],
  ['e5', 'active', '', 'k-bio-3', 's2', 'g1', 'student', 'false', '', ''],
  ['e6', 'active', '', 'k-sci7-1', 's1', 't2', 'teacher', 'true', '', ''],
  ['e7', 'active', '', 'k-sci7-1', 's1', 'u3', 'student', 'false', '', ''],
  ['e8', 'active', '', 'k-sci7-1', 's1', 'u4', 'student', 'false', '', ''],
  ['e9', 'active', '', 'k-empty', 's1', 'u4', 'student', 'false', '', ''],
])
// never to be read
export const DEMOGRAPHICS = csv([
  ['sourcedId', 'status', 'dateLastModified', 'birthDate', 'sex', 'americanIndianOrAlaskaNative', 'asian', 'blackOrAfricanAmerican', 'hispanicOrLatinoEthnicity'],
  ['u1', 'active', '', '2011-03-04', 'female', 'false', 'false', 'false', 'true'],
])

export const MANIFEST = (version, mode = 'bulk') => csv([
  ['propertyName', 'value'],
  ['manifest.version', '1.0'],
  ['oneroster.version', version],
  ['file.users', mode], ['file.classes', mode], ['file.enrollments', mode], ['file.orgs', mode], ['file.academicSessions', mode], ['file.courses', mode], ['file.demographics', 'bulk'],
])

export function sampleZip({ version = '1.1', mode = 'bulk', overrides = {}, folder = '' } = {}) {
  const files = {
    'manifest.csv': MANIFEST(version, mode),
    'orgs.csv': ORGS,
    'academicSessions.csv': SESSIONS,
    'courses.csv': COURSES,
    'classes.csv': CLASSES,
    'users.csv': version === '1.2' ? USERS_12 : USERS_11,
    'enrollments.csv': ENROLLMENTS,
    'demographics.csv': DEMOGRAPHICS,
    ...(version === '1.2' && { 'roles.csv': ROLES_12 }),
    ...overrides,
  }
  return writeZip(Object.entries(files).filter(([, text]) => text !== null).map(([name, text]) => ({ name: `${folder}${name}`, data: Buffer.from(text) })))
}

export { csv }
