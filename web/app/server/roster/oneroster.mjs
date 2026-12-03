// OneRoster 1.1 and 1.2 records (REST JSON and CSV rows) read into the canonical roster
// (model.mjs). ClassLink Roster Server, PowerSchool, Infinite Campus, Skyward, Aeries and the Ed-Fi
// OneRoster Service all speak it. Pure.
//
// Only the roster core is read: orgs, academic sessions, courses, classes, users and enrollments.
// Demographics (birth date, sex, race) are never asked for and never read, even when a file holds
// them. Parents, guardians and relatives are dropped here, before anything is stored.
//
// 1.1 gives a user one `role` and `orgs`; 1.2 gives `roles: [{ roleType, role, org }]` and
// `primaryOrg`. Both are read.
import { emptyRoster, enrollmentRoleOf, externalIdOf, personRoleOf, statusOf, titleOf, truthy, dateOf, cleanName } from './model.mjs'

const list = (value) => {
  if (Array.isArray(value)) return value
  if (value === undefined || value === null || value === '') return []
  return String(value).split(',').map((item) => item.trim()).filter(Boolean)
}
// A reference: { sourcedId } in JSON, the bare id in CSV.
const ref = (value) => externalIdOf(value && typeof value === 'object' ? value.sourcedId : value)
const refs = (value) => list(value).map(ref).filter(Boolean)

const ORG_TYPES = { district: 'district', school: 'school', local: 'district', state: 'other', national: 'other', department: 'other' }

export function orgOf(row) {
  const externalId = externalIdOf(row?.sourcedId)
  if (!externalId) return null
  return { externalId, type: ORG_TYPES[String(row.type || '').toLowerCase()] || 'other', name: titleOf(row.name) || 'School', parentId: ref(row.parent ?? row.parentSourcedId) || null, status: statusOf(row.status) }
}

export function termOf(row) {
  const externalId = externalIdOf(row?.sourcedId)
  if (!externalId) return null
  return {
    externalId, title: titleOf(row.title) || 'Term', type: String(row.type || 'term').toLowerCase(),
    start: dateOf(row.startDate), end: dateOf(row.endDate), parentId: ref(row.parent ?? row.parentSourcedId) || null, status: statusOf(row.status),
  }
}

export function courseOf(row) {
  const externalId = externalIdOf(row?.sourcedId)
  if (!externalId) return null
  return { externalId, title: titleOf(row.title) || 'Course', code: titleOf(row.courseCode) || null, status: statusOf(row.status) }
}

export function classOf(row) {
  const externalId = externalIdOf(row?.sourcedId)
  if (!externalId) return null
  const periods = list(row.periods)
  return {
    externalId,
    title: titleOf(row.title) || titleOf(row.classCode) || 'Class',
    courseId: ref(row.course ?? row.courseSourcedId) || null,
    schoolId: ref(row.school ?? row.schoolSourcedId) || null,
    termIds: refs(row.terms ?? row.termSourcedIds),
    period: periods.length ? titleOf(periods[0]) : null,
    status: statusOf(row.status),
  }
}

/** A person's role here from a 1.1 `role` or 1.2 `roles` (the primary one first); null drops them. */
export function userRoleOf(row) {
  if (Array.isArray(row?.roles) && row.roles.length) {
    const ordered = [...row.roles].sort((a, b) => (a?.roleType === 'primary' ? -1 : 0) - (b?.roleType === 'primary' ? -1 : 0))
    for (const entry of ordered) {
      const role = personRoleOf(entry?.role)
      if (role) return role
    }
    return null
  }
  return personRoleOf(row?.role)
}

export function userOf(row) {
  const externalId = externalIdOf(row?.sourcedId)
  if (!externalId) return null
  const role = userRoleOf(row)
  if (!role) return null
  const orgIds = new Set(refs(row.orgs ?? row.orgSourcedIds))
  if (Array.isArray(row.roles)) for (const entry of row.roles) if (ref(entry?.org)) orgIds.add(ref(entry.org))
  if (ref(row.primaryOrg ?? row.primaryOrgSourcedId)) orgIds.add(ref(row.primaryOrg ?? row.primaryOrgSourcedId))
  const email = typeof row.email === 'string' && /^[^\s@]{1,64}@[^\s@]{1,190}$/.test(row.email.trim()) ? row.email.trim().toLowerCase() : null
  return {
    externalId,
    role,
    first: cleanName(row.preferredFirstName || row.preferredGivenName || row.givenName) || cleanName(row.givenName) || '',
    last: cleanName(row.preferredLastName || row.preferredFamilyName || row.familyName) || cleanName(row.familyName) || '',
    email,
    grades: list(row.grades).map(String),
    orgIds: [...orgIds],
    status: statusOf(row.status) === 'tobedeleted' || row.enabledUser === false || String(row.enabledUser).toLowerCase() === 'false' ? 'tobedeleted' : 'active',
  }
}

export function enrollmentOf(row) {
  const externalId = externalIdOf(row?.sourcedId)
  const role = enrollmentRoleOf(row?.role)
  const classId = ref(row?.class ?? row?.classSourcedId)
  const userId = ref(row?.user ?? row?.userSourcedId)
  if (!externalId || !role || !classId || !userId) return null
  return { externalId, classId, userId, role, primary: truthy(row.primary), status: statusOf(row.status) }
}

const READERS = { orgs: orgOf, terms: termOf, courses: courseOf, classes: classOf, users: userOf, enrollments: enrollmentOf }

/**
 * Raw OneRoster collections → the canonical roster. Rows that are not records, parents and
 * guardians, and enrollments of anyone dropped are left out (counted in `dropped`).
 *   raw  { orgs, academicSessions | terms, courses, classes, users, enrollments }
 */
export function canonicalFromOneRoster(raw, { source = 'oneroster', version = '1.2', mode = 'bulk' } = {}) {
  const out = emptyRoster(source, { version, mode, dropped: { people: 0, rows: 0 } })
  const input = { orgs: raw.orgs, terms: raw.academicSessions ?? raw.terms, courses: raw.courses, classes: raw.classes, users: raw.users, enrollments: raw.enrollments }
  for (const [key, read] of Object.entries(READERS)) {
    const seen = new Set()
    for (const row of input[key] || []) {
      const record = read(row)
      if (!record) {
        if (key === 'users') out.dropped.people += 1
        else out.dropped.rows += 1
        continue
      }
      if (seen.has(record.externalId)) continue
      seen.add(record.externalId)
      out[key].push(record)
    }
  }
  // an enrollment of a person who was dropped (a guardian) goes too
  const people = new Set(out.users.map((u) => u.externalId))
  if (mode === 'bulk') out.enrollments = out.enrollments.filter((e) => people.has(e.userId))
  return out
}
