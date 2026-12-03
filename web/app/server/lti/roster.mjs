// A class list from the LMS (Names and Role Provisioning Services) in Slatebox's words, and what a
// sync changes. Pure: lists in, a plan out.
//
// The roster core on feat/edu-rostering reads every roster source into one canonical shape
// (server/roster/model.mjs: users and enrollments keyed by external id, role student or teacher,
// status active or tobedeleted, age band unknown when the source gives none). toCanonicalRoster
// answers that same shape with source 'lti', so the core can take an LMS class like a Clever or
// OneRoster one once it lands (seams.mjs). Until then the class list is kept on the LTI class only.
//
// Rules:
// - Keyed by the LMS's user id (sub): the same list twice changes nothing the second time.
// - A member the LMS marks Inactive, or one missing from a complete list, is removed from the class.
// - A partial list (the pages ran out) removes nobody.
// - Names are kept short; no photo, no email unless the LMS sent one, no other field.
import { classRoleOf } from './claims.mjs'

const NAME_CHARS = 40
const short = (value, max = NAME_CHARS) => (typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null)

/** One NRPS member as a class member: { externalId, role, first, last, name, email, status }. */
export function memberOf(raw) {
  const externalId = short(raw?.user_id, 255)
  if (!externalId) return null
  const first = short(raw.given_name)
  const last = short(raw.family_name)
  return {
    externalId,
    role: classRoleOf(raw.roles),
    first,
    last,
    name: short(raw.name, 80) || [first, last].filter(Boolean).join(' ') || null,
    email: short(raw.email, 254)?.toLowerCase() || null,
    status: raw.status === 'Inactive' || raw.status === 'Deleted' ? 'inactive' : 'active',
  }
}

/** The class list as the roster core's canonical roster (server/roster/model.mjs on feat/edu-rostering). */
export function toCanonicalRoster({ context, members, complete }) {
  const classId = context.id
  const people = members.map(memberOf).filter(Boolean)
  return {
    source: 'lti',
    mode: complete ? 'bulk' : 'delta',
    orgs: [],
    terms: [],
    courses: [],
    classes: [{ externalId: classId, title: context.title || context.label || 'Class', termIds: [], status: 'active' }],
    users: people.map((p) => ({
      externalId: p.externalId,
      role: p.role === 'student' ? 'student' : 'teacher',
      first: p.first || '',
      last: p.last || '',
      ...(p.email && { email: p.email }),
      grades: [],
      orgIds: [],
      ageBand: 'unknown',
      status: p.status === 'active' ? 'active' : 'tobedeleted',
    })),
    enrollments: people.map((p) => ({
      externalId: `${classId}:${p.externalId}`,
      classId,
      userId: p.externalId,
      role: p.role === 'student' ? 'student' : 'teacher',
      primary: false,
      status: p.status === 'active' ? 'active' : 'tobedeleted',
    })),
  }
}

const FIELDS = ['role', 'first', 'last', 'name', 'email']

/**
 * What a sync changes on a class. before: the class's members now; members: memberOf rows read;
 * complete: whether the whole list was read. → { add, update, remove, unchanged }.
 */
export function reconcileClass({ before = [], members = [], complete = true }) {
  const known = new Map(before.map((m) => [m.externalId, m]))
  const seen = new Set()
  const plan = { add: [], update: [], remove: [], unchanged: 0 }
  for (const member of members) {
    if (!member || seen.has(member.externalId)) continue
    seen.add(member.externalId)
    const held = known.get(member.externalId)
    if (member.status !== 'active') {
      if (held) plan.remove.push(held.externalId)
      continue
    }
    if (!held) {
      plan.add.push(member)
      continue
    }
    const set = {}
    for (const field of FIELDS) if ((held[field] ?? null) !== (member[field] ?? null)) set[field] = member[field] ?? null
    if (Object.keys(set).length) plan.update.push({ externalId: member.externalId, set })
    else plan.unchanged += 1
  }
  if (complete) for (const held of before) if (!seen.has(held.externalId)) plan.remove.push(held.externalId)
  return plan
}

/** The members after a plan is applied (what the class keeps). */
export function applyPlan(before, plan) {
  const removed = new Set(plan.remove)
  const updates = new Map(plan.update.map((u) => [u.externalId, u.set]))
  const kept = before.filter((m) => !removed.has(m.externalId)).map((m) => (updates.has(m.externalId) ? { ...m, ...updates.get(m.externalId) } : m))
  return [...kept, ...plan.add.map(({ status, ...m }) => m)]
}
