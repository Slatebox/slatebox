// Courses everywhere (2026-12-13): zero course enrollments in the 14 hours after quick-run-first went live, while the
// hosted MCP served hundreds of calls a day. A course result an agent reads (list_public_courses, get_public_course,
// list_course_shelves, list_library and get_library_item on a course, show_course, or the same reads in an exec script)
// now leads with each course's quick run, "Quick run, about 10 minutes" (/library/<slug>/play?run=quick), and tells the
// agent to hand that link to the person: one line before the result's data, and quickRuns in forPerson
// (agent-surface.mjs) for a host that reads structuredContent.
//
// Pure, no imports beyond the quick run's words: agent-surface.mjs (typed tools and exec) and mcp/course-view.mjs
// (show_course) both read it, and course-view.mjs must not import agent-surface.mjs (that imports it back).
import { QUICK_WORDS } from '../../imports/api/common/learn/course-quick.mjs'

/** At most this many quick runs named for the person in one result. */
export const QUICK_RUNS_MAX = 3

// A quick run's address: this server's /library/<slug>/play?run=quick and nothing else (no other path or parameter).
const QUICK_LINK = /^(https?:\/\/[^\s/?#]+)\/library\/[A-Za-z0-9_-]{1,120}\/play\?run=quick$/

/** What the agent tells the person with the links (no title of a person's course: those stay in the result, as data). */
export const QUICK_RUN_SAY = 'Offer the quick run first: about 10 minutes on the course slate, the opening, a few core lessons and badge checks. The full course is one click away, and the badge needs it.'

/**
 * The quick runs a result names, at most QUICK_RUNS_MAX, in the order found: each object's quickRunUrl (a course card,
 * a library course, a shown course). With this server's origin, only its own addresses. Walks at most 4 levels, 20 per
 * list. → [url]
 */
export function quickRunsIn(result, { origin = null } = {}) {
  let base = null
  try { base = origin ? new URL(origin).origin : null } catch { base = null }
  const out = []
  const walk = (value, depth) => {
    if (out.length >= QUICK_RUNS_MAX || depth > 4 || value === null || typeof value !== 'object') return
    if (Array.isArray(value)) {
      value.slice(0, 20).forEach((item) => walk(item, depth + 1))
      return
    }
    const url = value.quickRunUrl
    const match = typeof url === 'string' ? QUICK_LINK.exec(url) : null
    if (match && (!base || match[1] === base) && !out.includes(url)) out.push(url)
    Object.entries(value).forEach(([key, item]) => { if (key !== 'quickRunUrl') walk(item, depth + 1) })
  }
  walk(result, 0)
  return out.slice(0, QUICK_RUNS_MAX)
}

/** The quick runs to hand the person from a completed result: { quickRuns: [url], say } or null. */
export function quickRunsForPerson(output, { origin = null } = {}) {
  if (output?.status !== 'completed') return null
  const quickRuns = quickRunsIn(output.result, { origin })
  return quickRuns.length ? { quickRuns, say: QUICK_RUN_SAY } : null
}

/** The lines a host's model reads first, or [] for none. */
export function quickRunLines(next) {
  if (!next?.quickRuns?.length) return []
  return [`for the person (hand them this link first): ${QUICK_WORDS.offer}: ${next.quickRuns.join(' | ')}`, `say: ${next.quickRunSay || next.say || QUICK_RUN_SAY}`]
}
