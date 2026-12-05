// Ask Slatebox's course-from-resources row (owner 2026-12-05: "turn my post into a course", in conversation with
// Slatebox; one or more resources; "go now" builds at once). Said on any slate: "turn this post into a course:
// https://...", "make a course from https://... and https://...", "make this slate a course". The answer is the Make it
// a course card: the resources it understood (this slate, the links in the message) and one button that opens the course
// builder's conversation (/courses/new) with them, where the person confirms they are theirs to use and Slatebox talks
// it through. Nothing is read or built before that click (conversational parity: the same registry actions,
// courses.resources.add and courses.build.start, that MCP's add_course_resource and start_course_build call).
// Pure: no Meteor, no React.
import { isGoNow, urlsIn } from '../learn/course-builder-ui.mjs'

const COURSE_WORDS = /\b(?:courses?|lesson|training)\b/i
const TURN_INTO = /\b(?:turn|make|build|create|convert|transform)\b[^.?!]{0,80}\b(?:into|in to|a|an|as)\b[^.?!]{0,20}\b(?:courses?|lesson|training)\b/i
const FROM_THIS = /\b(?:courses?|lesson|training)\b[^.?!]{0,40}\b(?:from|out of|based on|using)\b/i
const THIS_SLATE = /\b(?:this|the|my)\s+(?:slate|board|map|diagram|canvas)\b/i
const MY_POST = /\b(?:my|this|the|our)\s+(?:posts?|blog|article|page|doc|notes?|essay|newsletter|talk|video|writing)\b/i

/** A message asking for a course from resources → { urls, slate, go } or null. */
export function matchCourseFromResources(text) {
  const words = String(text ?? '')
  if (!COURSE_WORDS.test(words)) return null
  if (!TURN_INTO.test(words) && !FROM_THIS.test(words)) return null
  const urls = urlsIn(words, 5)
  const slate = THIS_SLATE.test(words)
  // "make a course on photosynthesis" is a topic, not resources: it needs a link, this slate, or "my post"
  if (!urls.length && !slate && !MY_POST.test(words)) return null
  return { urls, slate, go: isGoNow(words) }
}

/** Where the card's button goes: the builder, with the first link (?from=) or this slate (?slate=), and go now (?go=1). */
export function courseBuilderLink({ urls = [], slate = false, go = false } = {}, shareId = null) {
  const params = new URLSearchParams()
  if (urls[0]) params.set('from', urls[0])
  if (urls.length > 1) params.set('also', urls.slice(1, 5).join(' '))
  if (slate && shareId && /^[A-Za-z0-9_-]{1,64}$/.test(shareId)) params.set('slate', shareId)
  if (go) params.set('go', '1')
  const query = params.toString()
  return `/courses/new${query ? `?${query}` : ''}`
}

export const COURSE_ROWS = Object.freeze([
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
])
