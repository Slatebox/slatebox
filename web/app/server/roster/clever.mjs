// Clever: Secure Sync (API v3.1 with the district-app token) read into the canonical roster, and
// the sign-in claims (OIDC, `sub` = multi_role_user_id) read into a roster identity. Pure apart
// from the injected fetch.
//
// Read: districts, schools, terms, courses, sections and users (students, teachers, district and
// school admins). Never contacts, and every demographic field v3.1 adds (dob, gender, race,
// ell_status, iep_status, frl_status, home_language, ...) is dropped here: only the fields named
// below are copied. A 404 on one record (unshared by the district) skips that record and the run
// goes on; it is archived like any record that stops coming.
import { RosterError, ROSTER_LIMITS, cleanName, emptyRoster, externalIdOf, titleOf, dateOf } from './model.mjs'

export const CLEVER_API = 'https://api.clever.com'
export const CLEVER_VERSION = 'v3.1'
export const CLEVER_ISSUER = 'https://clever.com'
const PAGE = 1000
const MAX_RETRIES = 5

const fail = (code, message, status = 502) => new RosterError(status, code, message)

// Clever's `data` wrapper (v3: { data: { ... } } per item).
const dataOf = (item) => (item && typeof item === 'object' && item.data && typeof item.data === 'object' ? item.data : item)

/** A Clever user → a canonical user (a role from its `roles`), or null for a contact or unknown. */
export function cleverUserOf(raw) {
  const user = dataOf(raw)
  const externalId = externalIdOf(user?.id)
  if (!externalId) return null
  const roles = user.roles && typeof user.roles === 'object' ? user.roles : {}
  let role = null
  if (roles.district_admin || roles.staff?.roles?.includes?.('district_admin')) role = 'admin'
  else if (roles.school_admin) role = 'admin'
  else if (roles.teacher) role = 'teacher'
  else if (roles.student) role = 'student'
  if (!role) return null
  const schools = new Set()
  for (const key of ['student', 'teacher', 'school_admin', 'staff']) {
    for (const id of roles[key]?.schools || []) if (externalIdOf(id)) schools.add(externalIdOf(id))
    if (externalIdOf(roles[key]?.school)) schools.add(externalIdOf(roles[key].school))
  }
  const name = user.name || {}
  const email = typeof user.email === 'string' && /^[^\s@]{1,64}@[^\s@]{1,190}$/.test(user.email.trim()) ? user.email.trim().toLowerCase() : null
  return {
    externalId,
    role,
    first: cleanName(name.first),
    last: cleanName(name.last),
    email,
    grades: role === 'student' && roles.student?.grade ? [String(roles.student.grade)] : [],
    orgIds: [...schools],
    adminScope: roles.district_admin ? 'district' : roles.school_admin ? 'school' : null,
    status: 'active',
  }
}

/** Clever's records → the canonical roster. */
export function canonicalFromClever({ district, schools = [], terms = [], courses = [], sections = [], users = [] }) {
  const out = emptyRoster('clever', { version: CLEVER_VERSION, mode: 'bulk', dropped: { people: 0, rows: 0 } })
  const d = dataOf(district)
  if (externalIdOf(d?.id)) out.orgs.push({ externalId: externalIdOf(d.id), type: 'district', name: titleOf(d.name) || 'District', parentId: null, status: 'active' })
  for (const raw of schools) {
    const s = dataOf(raw)
    if (externalIdOf(s?.id)) out.orgs.push({ externalId: externalIdOf(s.id), type: 'school', name: titleOf(s.name) || 'School', parentId: externalIdOf(d?.id) || null, status: 'active' })
  }
  for (const raw of terms) {
    const t = dataOf(raw)
    if (externalIdOf(t?.id)) out.terms.push({ externalId: externalIdOf(t.id), title: titleOf(t.name) || 'Term', type: 'term', start: dateOf(t.start_date), end: dateOf(t.end_date), parentId: null, status: 'active' })
  }
  for (const raw of courses) {
    const c = dataOf(raw)
    if (externalIdOf(c?.id)) out.courses.push({ externalId: externalIdOf(c.id), title: titleOf(c.name) || 'Course', code: titleOf(c.number) || null, status: 'active' })
  }
  for (const raw of users) {
    const user = cleverUserOf(raw)
    if (user) out.users.push(user)
    else out.dropped.people += 1
  }
  const people = new Set(out.users.map((u) => u.externalId))
  for (const raw of sections) {
    const s = dataOf(raw)
    const externalId = externalIdOf(s?.id)
    if (!externalId) continue
    out.classes.push({
      externalId,
      title: titleOf(s.name) || titleOf(s.course_name) || 'Class',
      courseId: externalIdOf(s.course) || null,
      schoolId: externalIdOf(s.school) || null,
      termIds: externalIdOf(s.term_id) ? [externalIdOf(s.term_id)] : [],
      period: titleOf(s.period) || null,
      status: 'active',
    })
    const primary = externalIdOf(s.teacher)
    const teachers = [...new Set([primary, ...(s.teachers || []).map(externalIdOf)].filter(Boolean))]
    for (const teacherId of teachers) {
      if (people.has(teacherId)) out.enrollments.push({ externalId: `${externalId}:t:${teacherId}`, classId: externalId, userId: teacherId, role: teacherId === primary ? 'teacher' : 'aide', primary: teacherId === primary, status: 'active' })
    }
    for (const studentId of (s.students || []).map(externalIdOf).filter(Boolean)) {
      if (people.has(studentId)) out.enrollments.push({ externalId: `${externalId}:s:${studentId}`, classId: externalId, userId: studentId, role: 'student', primary: false, status: 'active' })
    }
  }
  return out
}

/**
 * Secure Sync with a district-app token.
 *   token   the district-app token (Clever gives one per district that adds the app)
 *   fetch   the SSRF-safe fetch (api.clever.com only)
 */
export function createCleverClient({ token, fetch, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), api = CLEVER_API, maxRecords = ROSTER_LIMITS.recordsPerRun }) {
  if (!token) throw fail('clever_token', 'Clever has not given Slatebox this district\'s token yet.', 400)
  const headers = { accept: 'application/json', authorization: `Bearer ${token}` }

  async function get(path) {
    for (let attempt = 0; ; attempt += 1) {
      const res = await fetch(`${api}/${CLEVER_VERSION}${path}`, { method: 'GET', headers })
      if (res.status === 429 && attempt < MAX_RETRIES) {
        const after = Number(res.headers?.get?.('retry-after'))
        await sleep(Number.isFinite(after) && after > 0 ? Math.min(after, 120) * 1000 : 1000 * 2 ** attempt)
        continue
      }
      return res
    }
  }

  // Clever pages with `links: [{ rel: 'next', uri }]`; a 404 on a page (an unshared record) ends that list, not the run.
  // So does a next page that cannot be followed or was read before. A list that ended early is counted in skipped.
  async function all(path, budget) {
    const out = []
    let next = `${path}${path.includes('?') ? '&' : '?'}limit=${PAGE}`
    let skipped = 0
    const read = new Set()
    while (next) {
      read.add(next)
      const res = await get(next)
      if (res.status === 404) {
        skipped += 1
        break
      }
      if (res.status === 401) throw fail('clever_disconnected', 'Clever no longer accepts this district\'s token: the district removed Slatebox.', 409)
      if (!res.ok) throw fail('clever_unreachable', `Clever answered ${res.status}.`)
      const json = await res.json().catch(() => null)
      if (!Array.isArray(json?.data)) throw fail('clever_unreachable', 'Clever gave no list.')
      const rows = json.data
      budget.left -= rows.length
      if (budget.left < 0) throw fail('roster_too_large', `The roster holds more than ${maxRecords} records.`, 413)
      out.push(...rows)
      const link = (Array.isArray(json.links) ? json.links : []).find((l) => l?.rel === 'next')
      if (!link) break
      const uri = typeof link.uri === 'string' && link.uri.startsWith(`${api}/`) ? link.uri.slice(api.length) : link.uri
      next = typeof uri === 'string' && uri.startsWith(`/${CLEVER_VERSION}/`) ? uri.slice(CLEVER_VERSION.length + 1) : null
      if (!next || read.has(next)) {
        skipped += 1
        break
      }
    }
    return { rows: out, skipped }
  }

  async function read() {
    const budget = { left: maxRecords }
    const districts = await all('/districts', budget)
    const district = districts.rows[0] || null
    if (!district) throw fail('clever_disconnected', 'Clever lists no district for this token.', 409)
    const parts = {}
    let skipped = 0
    // contacts are never asked for
    for (const key of ['schools', 'terms', 'courses', 'sections', 'users']) {
      const { rows, skipped: s } = await all(`/${key}`, budget)
      parts[key] = rows
      skipped += s
    }
    const roster = canonicalFromClever({ district, ...parts })
    roster.skipped = skipped
    return roster
  }

  return { read }
}

/**
 * The OIDC id_token claims (and /v3.0/me) → who signed in: { source: 'clever', districtId,
 * externalId (sub, the multi-role user id), types: [user_type, ...], first, last, email }.
 * email_verified is false by default at Clever: an email never matches an account by itself.
 */
export function cleverSignInOf(claims = {}, me = null) {
  const externalId = externalIdOf(claims.sub)
  const districtId = externalIdOf(claims.district) || externalIdOf(me?.data?.district)
  if (!externalId || !districtId) return null
  const types = new Set()
  if (typeof claims.user_type === 'string') types.add(claims.user_type)
  for (const type of Object.keys(me?.data?.roles || {})) types.add(type)
  return {
    source: 'clever',
    districtId,
    externalId,
    types: [...types].map((t) => ({ district_admin: 'admin', school_admin: 'admin', staff: 'admin', teacher: 'teacher', student: 'student' }[t])).filter(Boolean),
    first: cleanName(claims.given_name),
    last: cleanName(claims.family_name),
    email: claims.email_verified === true && typeof claims.email === 'string' ? claims.email.toLowerCase() : null,
  }
}
