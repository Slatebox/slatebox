// Ask Slatebox's course-from-resources row (owner 2026-12-05: "turn my post into a course", in conversation with
// Slatebox; one or more resources; "go now" builds at once). Said on any slate: "turn this post into a course:
// https://...", "make a course from https://... and https://...", "make this slate a course". The answer is the Make it
// a course card: the resources it understood (this slate, the links in the message) and one button that opens the course
// builder's conversation (/courses/new) with them, where the person confirms they are theirs to use and Slatebox talks
// it through. Nothing is read or built before that click (conversational parity: the same registry actions,
// courses.resources.add and courses.build.start, that MCP's add_course_resource and start_course_build call).
// Pure: no Meteor, no React.
import { isGoNow, urlsIn } from '../learn/course-builder-ui.mjs'
import { namedTopic } from '../start-goals.mjs'

const COURSE_WORDS = /\b(?:courses?|lesson|training)\b/i
const TURN_INTO = /\b(?:turn|make|build|create|convert|transform)\b[^.?!]{0,80}\b(?:into|in to|a|an|as)\b[^.?!]{0,20}\b(?:courses?|lesson|training)\b/i
const FROM_THIS = /\b(?:courses?|lesson|training)\b[^.?!]{0,40}\b(?:from|out of|based on|using)\b/i
const THIS_SLATE = /\b(?:this|the|my)\s+(?:slate|board|map|diagram|canvas)\b/i
// "turn this into a training course", "make it a course": on a slate, "this" with no link or post named is the slate
const THIS_ALONE = /\b(?:turn|make|convert|transform)\s+(?:this|it)\s+(?:into|in to|as)\b/i
const MY_POST = /\b(?:my|this|the|our)\s+(?:posts?|blog|article|page|doc|notes?|essay|newsletter|talk|video|writing)\b/i

/** A message asking for a course from resources → { urls, slate, go } or null. */
export function matchCourseFromResources(text) {
  const words = String(text ?? '')
  if (!COURSE_WORDS.test(words)) return null
  if (!TURN_INTO.test(words) && !FROM_THIS.test(words)) return null
  const urls = urlsIn(words, 5)
  const slate = THIS_SLATE.test(words) || (!urls.length && !MY_POST.test(words) && THIS_ALONE.test(words))
  // "make a course on photosynthesis" is a topic, not resources: it needs a link, this slate, or "my post"
  if (!urls.length && !slate && !MY_POST.test(words)) return null
  return { urls, slate, go: isGoNow(words) }
}

// "make a course about photosynthesis", "build a course on onboarding for new hires", "a course for new managers"
// (owner 2026-12-06: Build a course on the empty slate's first turn): a topic, with no link, slate or post of the
// person's. It opens the course builder at that topic (/courses/new?topic=), where Slatebox asks its questions.
const TOPIC_COURSE = /^(?:(?:make|build|create|write|design|draft|start|put together)\s+(?:me\s+|us\s+)?)?(?:an?\s+|the\s+)?(?:short\s+|quick\s+|new\s+|free\s+|online\s+)?courses?\s+(?:about|on|for|in|covering|teaching|that teaches)\s+(.{2,200})$/i

/** A message asking for a course on a topic → { topic } or null (links, this slate and "my post" are resources). */
export function matchCourseTopic(text) {
  const words = String(text ?? '').replace(/\s+/g, ' ').trim()
  if (matchCourseFromResources(words) || urlsIn(words, 1).length || THIS_SLATE.test(words) || MY_POST.test(words)) return null
  const topic = (words.match(TOPIC_COURSE)?.[1] ?? namedTopic(words, 'course')?.brief ?? '').replace(/[.!?]+$/, '').trim()
  return topic.length >= 2 ? { topic: topic.slice(0, 200) } : null
}

/**
 * Where the card's button goes: the builder, with the first link (?from=) or this slate (?slate=), and go now (?go=1);
 * or, for a topic alone, ?topic=.
 */
export function courseBuilderLink({ urls = [], slate = false, go = false, topic = '' } = {}, shareId = null) {
  const params = new URLSearchParams()
  const named = String(topic || '').replace(/\s+/g, ' ').trim().slice(0, 200)
  if (named && !urls[0] && !slate) params.set('topic', named)
  if (urls[0]) params.set('from', urls[0])
  if (urls.length > 1) params.set('also', urls.slice(1, 5).join(' '))
  if (slate && shareId && /^[A-Za-z0-9_-]{1,64}$/.test(shareId)) params.set('slate', shareId)
  if (go) params.set('go', '1')
  const query = params.toString()
  return `/courses/new${query ? `?${query}` : ''}`
}

/**
 * A message asking for a course from this slate alone (owner 2026-12-10: team training from your own slates): "turn
 * this into a training course", "make a course from this slate", "make this slate a course". → { slate: true, go } or
 * null (a link or a post named with it is a course from resources).
 */
export function matchCourseFromSlate(text) {
  const found = matchCourseFromResources(text)
  return found && found.slate && !found.urls.length ? { slate: true, go: found.go } : null
}

// A guest asks for a course from this slate (TEST walk 2026-12-11: the card led a guest to the Pro refusal): no card,
// the guest refusal instead (GuestSaveTurn: Save your work), and the request runs again once they have saved.
export const COURSE_FROM_SLATE_GUEST_REASON = 'Sign up to turn your slates into courses. Your slate comes with you.'

export const COURSE_ROWS = Object.freeze([
  {
    // Make a course from this slate: the Make it a course card opens the course builder with this slate
    // (/courses/new?slate=), the same courses.fromSlate an outside agent calls (MCP make_course_from_slate)
    intent: 'courses.fromSlate',
    match(text) {
      const found = matchCourseFromSlate(text)
      return found ? { args: { urls: '', slate: true, go: found.go } } : null
    },
    actionId: 'courses.fromSlate',
    card: 'course',
    mcpTool: 'make_course_from_slate',
    guestReason: COURSE_FROM_SLATE_GUEST_REASON,
    reply: (args) => (args.go
      ? 'I can turn this slate into a training course right away. Its frames become the modules and every fact points back at its note.'
      : 'I can turn this slate into a training course. Its frames become the modules and every fact points back at its note. Open the course builder and we will talk it through.'),
  },
  {
    intent: 'courses.fromResources',
    match(text) {
      const found = matchCourseFromResources(text)
      if (!found) return null
      return { args: { urls: found.urls.join(' '), slate: found.slate, go: found.go } }
    },
    actionId: 'courses.resources.add',
    card: 'course',
    mcpTool: 'add_course_resource',
    reply: (args) => {
      const n = String(args.urls || '').split(' ').filter(Boolean).length + (args.slate ? 1 : 0)
      const what = n > 1 ? `these ${n}` : args.slate && !args.urls ? 'this slate' : 'it'
      return args.go
        ? `I can turn ${what} into a course right away. Confirm it is yours to use and I will build it.`
        : `I can turn ${what} into a course. Open the course builder and we will talk it through.`
    },
  },
  {
    intent: 'courses.fromTopic',
    match(text) {
      const found = matchCourseTopic(text)
      return found ? { args: { topic: found.topic } } : null
    },
    actionId: 'courses.build.start',
    card: 'course',
    mcpTool: 'start_course_build',
    reply: (args) => `I can build a course about ${String(args.topic || 'that').slice(0, 120)} with you. Open the course builder and I will ask a few questions first.`,
  },
])
