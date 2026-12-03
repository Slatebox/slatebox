// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Team learning (Slatebox Learn U4, the team-admin extras): for a team's owner and admins only.
//   report     every course of the team's projects and every member: status, progress, certificates, what is overdue
//              and what lapses soon (learn.teamReport). One course's learners stay free for its managers (MIT
//              learn.report); this is the view across all of them.
//   rules      courses the team assigns on its own: each member gets the course (due dueDays after they joined), and
//              is reminded remindDays before their certificate lapses (learn.teamRules.get / set). Applied when the
//              rules change and on a sweep (sweep()), so a member who joins later gets theirs too.
//   evidence   a member's certificate as a PDF for a compliance tool, through the existing Send to compliance tool
//              path (enterprise/server/evidence), for the team's admins: evidenceFor().
// Pure: the stores and the app's learn services are passed in (meteor.js gives the real ones; the tests fakes).
import { certificatePdf } from '/server/learn/certificate-render.mjs'

export const RULE_LIMITS = Object.freeze({ rules: 50, dueDays: 365, remindDays: 90 })
const DAY = 86_400_000
const ID = /^[A-Za-z0-9_-]{1,64}$/

export class TeamLearningError extends Error {
  constructor(status, code, message, details) {
    super(message)
    this.name = 'LearnError'
    this.status = status
    this.code = code
    if (details) this.details = details
  }
}
const fail = (status, code, message, details) => new TeamLearningError(status, code, message, details)
// A learner's score in a course: the mean of their best percent on each knowledge check they took, or null for none.
const scoreOf = (row) => {
  const taken = (row.checks || []).filter((check) => Number.isFinite(check.percent))
  return taken.length ? Math.round(taken.reduce((sum, check) => sum + check.percent, 0) / taken.length) : null
}

/** Rules as kept: one per course, every field checked. Throws TeamLearningError. */
export function cleanRules(input, courseIds) {
  if (!Array.isArray(input)) throw fail(400, 'invalid_request', 'rules is a list.')
  if (input.length > RULE_LIMITS.rules) throw fail(400, 'invalid_request', `A team keeps at most ${RULE_LIMITS.rules} course rules.`)
  const seen = new Set()
  return input.map((rule, i) => {
    const at = `Rule ${i + 1}`
    if (!rule || typeof rule !== 'object') throw fail(400, 'invalid_request', `${at} is an object.`)
    if (!ID.test(String(rule.projectId)) || !courseIds.has(rule.projectId)) throw fail(400, 'not_a_team_course', `${at} names a project that is not one of your team's courses.`, { index: i })
    if (seen.has(rule.projectId)) throw fail(400, 'invalid_request', `${at} names a course another rule names.`)
    seen.add(rule.projectId)
    const out = { projectId: rule.projectId, assignOnJoin: rule.assignOnJoin !== false }
    if (rule.dueDays !== undefined && rule.dueDays !== null) {
      if (!Number.isInteger(rule.dueDays) || rule.dueDays < 1 || rule.dueDays > RULE_LIMITS.dueDays) throw fail(400, 'invalid_request', `${at}: dueDays is 1 to ${RULE_LIMITS.dueDays}.`)
      out.dueDays = rule.dueDays
    }
    if (rule.recertMonths !== undefined && rule.recertMonths !== null) {
      if (![0, 6, 12, 24].includes(rule.recertMonths)) throw fail(400, 'invalid_request', `${at}: recertMonths is 0, 6, 12 or 24.`)
      out.recertMonths = rule.recertMonths
    }
    if (rule.remindDays !== undefined && rule.remindDays !== null) {
      if (!Number.isInteger(rule.remindDays) || rule.remindDays < 1 || rule.remindDays > RULE_LIMITS.remindDays) throw fail(400, 'invalid_request', `${at}: remindDays is 1 to ${RULE_LIMITS.remindDays}.`)
      out.remindDays = rule.remindDays
    }
    return out
  })
}

/**
 * deps:
 *   teamPerson(userId, orgId) → { isAdmin } | null       (server/common/team-person)
 *   teamCourses(orgId) → [drive]                          the team's drives that are courses
 *   members(orgId) → [{ _id, joinedAt? }]                  the team's active members
 *   rowsFor(drive, course) → { rows, invited, guests }    the MIT learners report (server/learn/report.mjs)
 *   assignments                                            server/learn/assignments.mjs (assign, forPerson)
 *   certificates                                           server/learn/certificates.mjs (store, view)
 *   rules: { get(orgId) → { rules, by, at } | null, save(orgId, rules, { by, at }) }
 *   reminders: { sent(certificateId) → bool, mark(certificateId, { at }) }
 *   notify(userId, { text, url })                          an in-app message
 *   gateOn(orgId) → boolean                                the report's plan switch (team-security.mjs teamSecurityOn: Business on
 *                                                          Cloud, every team on a self-hosted server); none given: on
 *   planWords                                              what a refusal says where the switch is off (team-security.mjs BUSINESS_WORDS)
 *   now()
 */
export function createTeamLearning(deps) {
  const now = () => (deps.now ? deps.now() : Date.now())

  async function admin(principal, orgId) {
    if (!principal?.userId || principal.kind === 'guest') throw fail(403, 'forbidden', 'Only your team\'s owner or admins can do this.')
    if (!ID.test(String(orgId || ''))) throw fail(404, 'not_found', 'There is no such team.')
    const person = await deps.teamPerson(principal.userId, orgId)
    if (!person) throw fail(404, 'not_found', 'There is no such team.')
    if (!person.isAdmin) throw fail(403, 'forbidden', 'Only your team\'s owner or admins can do this.')
    return person
  }

  // A rule's course, assigned to one member by the admin who kept the rule (as a manager of the project: team admins are).
  // Due dueDays after the member joined, or after the rule was set for members already in the team.
  async function assignMember(rule, drive, member, { by, at }) {
    const joined = member.joinedAt ? new Date(member.joinedAt).getTime() : now()
    const from = Math.max(joined, at ? new Date(at).getTime() : 0)
    const dueAt = rule.dueDays ? new Date(from + rule.dueDays * DAY).toISOString().slice(0, 10) : null
    await deps.assignments.assign({ kind: 'person', userId: by, tokenId: null }, {
      projectId: drive._id, userId: member._id, ...(dueAt && { dueAt }), ...(rule.recertMonths !== undefined && { recertMonths: rule.recertMonths }),
    })
  }

  /** Apply a team's rules once: assign each rule's course to members who have no assignment of it; remind lapsing ones. */
  async function apply(orgId) {
    const kept = await deps.rules.get(orgId)
    const out = { assigned: 0, reminded: 0 }
    if (!kept?.rules?.length || !kept.by) return out
    const drives = new Map((await deps.teamCourses(orgId)).map((drive) => [drive._id, drive]))
    const members = await deps.members(orgId)
    for (const rule of kept.rules) {
      const drive = drives.get(rule.projectId)
      if (!drive?.course) continue
      if (rule.assignOnJoin) {
        for (const member of members) {
          if (member._id === drive.ownerId) continue
          const has = (await deps.assignments.forPerson(member._id, [orgId])).some((row) => row.projectId === drive._id)
          if (has) continue
          try {
            await assignMember(rule, drive, member, kept)
            out.assigned += 1
          } catch (error) {
            console.error('[team learning] assign', error?.message) // eslint-disable-line no-console
          }
        }
      }
      if (rule.remindDays) {
        const latest = new Map()
        for (const cert of await deps.certificates.store.forCourse(drive._id)) {
          const had = latest.get(cert.learner.userId)
          if (!had || cert.seq > had.seq) latest.set(cert.learner.userId, cert)
        }
        for (const cert of latest.values()) {
          if (!cert.expiresAt) continue
          const lapses = new Date(cert.expiresAt).getTime()
          if (lapses - rule.remindDays * DAY > now()) continue
          if (await deps.reminders.sent(cert._id)) continue
          const lapsed = lapses <= now()
          const day = new Date(lapses).toISOString().slice(0, 10)
          await deps.notify(cert.learner.userId, {
            text: lapsed ? `Your certificate for ${drive.course.title} lapsed on ${day}. Take the course again to renew it.` : `Your certificate for ${drive.course.title} lapses on ${day}. Take its checks again to renew it.`,
            url: `/projects/${drive._id}?tab=course`,
          })
          await deps.reminders.mark(cert._id, { at: new Date(now()) })
          out.reminded += 1
        }
      }
    }
    return out
  }

  return {
    apply,

    /** learn.teamReport: every course of the team and every member, for the team's owner and admins. */
    async report(principal, { orgId }) {
      await admin(principal, orgId)
      if (deps.gateOn && !(await deps.gateOn(orgId))) throw fail(403, 'plan_required', deps.planWords || 'The team learning report is not available for this team.')
      const at = now()
      const courses = []
      const people = new Map()
      for (const drive of (await deps.teamCourses(orgId)).slice(0, 200)) {
        const { rows, invited, guests } = await deps.rowsFor(drive, drive.course)
        const count = (status) => rows.filter((row) => row.status === status).length
        const soon = rows.filter((row) => row.status === 'certified' && row.expiresAt && new Date(row.expiresAt).getTime() - at < 30 * DAY).length
        const scores = rows.map(scoreOf).filter((score) => score !== null)
        courses.push({
          projectId: drive._id, title: drive.course.title, version: drive.course.version || 0,
          learners: rows.length, certified: count('certified'), complete: count('complete'), inProgress: count('in_progress'), notStarted: count('not_started'),
          lapsed: count('lapsed'), lapsingSoon: soon, overdue: rows.filter((row) => row.overdue).length, invited: invited.length, guests,
          assigned: rows.filter((row) => row.assigned).length + invited.length,
          started: rows.filter((row) => row.status !== 'not_started').length,
          averageScore: scores.length ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length) : null,
        })
        for (const row of rows) {
          if (!people.has(row.userId)) people.set(row.userId, { userId: row.userId, name: row.name, courses: [] })
          people.get(row.userId).courses.push({
            projectId: drive._id, title: drive.course.title, status: row.status, percent: row.percent, dueAt: row.dueAt, overdue: row.overdue, certificateUrl: row.certificateUrl, expiresAt: row.expiresAt,
            assigned: Boolean(row.assigned), startedAt: row.startedAt ?? null, completedAt: row.completedAt ?? null, score: scoreOf(row),
            checks: (row.checks || []).map((check) => ({ title: check.title, score: check.score, max: check.max, percent: check.percent })),
          })
        }
      }
      return { orgId, courses, people: [...people.values()].sort((a, b) => a.name.localeCompare(b.name)) }
    },

    /** learn.teamRules.get: the team's course rules. */
    async getRules(principal, { orgId }) {
      await admin(principal, orgId)
      const kept = await deps.rules.get(orgId)
      return { orgId, rules: kept?.rules || [], limits: RULE_LIMITS }
    },

    /** learn.teamRules.set: replace the team's course rules, and apply them at once. */
    async setRules(principal, { orgId, rules }) {
      await admin(principal, orgId)
      const courseIds = new Set((await deps.teamCourses(orgId)).map((drive) => drive._id))
      const clean = cleanRules(rules, courseIds)
      await deps.rules.save(orgId, clean, { by: principal.userId, at: new Date(now()) })
      const applied = await apply(orgId)
      return { orgId, rules: clean, applied }
    },

    /**
     * A team member's certificate as evidence for a compliance tool (Send to compliance tool), for the team's admins:
     * its PDF. null when there is no such certificate, or the person is no admin of its team (the path answers not found).
     */
    async evidenceFor(principal, certificateId, { accept = [] } = {}) {
      if (!accept.includes('application/pdf')) return null
      const row = await deps.certificates.store.byId(certificateId)
      if (!row || row.kind !== 'certificate' || !row.orgId || !principal?.userId) return null
      const person = await deps.teamPerson(principal.userId, row.orgId)
      if (!person?.isAdmin) return null
      const view = deps.certificates.view(row)
      const slug = String(view.course.title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'course'
      return {
        fileName: `certificate-${slug}-${view.issuedAt.slice(0, 10)}.pdf`,
        mimeType: 'application/pdf',
        bytes: await certificatePdf(view),
        description: `${view.learner.name} finished "${view.course.title}" (version ${view.course.version}) on ${view.issuedAt.slice(0, 10)}${view.expiresAt ? `, valid until ${view.expiresAt.slice(0, 10)}` : ''}. Check it at ${view.verifyUrl}`,
        effectiveAt: view.issuedAt,
      }
    },
  }
}
