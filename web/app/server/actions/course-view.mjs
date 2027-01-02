// courses.view: a course draft, or a published course, as its outline and its first stops on the slates it is made
// of (a course IS a slate), with the camera frame the course's tour flies to at each stop. One action on every
// surface: exec (slatebox.courses.view), the HTTP API (GET /api/v1/course-view), the CLI (slatebox course view) and
// the show_course MCP tool, which is this action with a view: a host that draws MCP Apps shows the course inline in
// the conversation (server/mcp/course-view.mjs: the pictures go to the view, never into the model's context). Every
// surface gets the same payload; the result's next says to call show_course to show it inline.
//
// A draft is read through the course builder (its owner only, as every courses.build.* is): the stops come from the
// one course compiler (courses.build.preview: never an answer or a reveal), drawn as the slates a learner plays. With
// sectionId, that section's waiting change is shown in place and the view opens on it. A published course is read
// from the slates and the tour it was published as (deps.publicCourses.view): a published course anyone with its
// link may open, or one of the person's own still being checked.
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { slateForView } from './slate-view.mjs'
import { slateViewModel } from '../mcp/slate-view.mjs'
import { COURSE_TOOL, COURSE_VIEW_LIMITS, COURSE_VIEWER_URI, courseViewPayload } from '../mcp/course-view.mjs'
import { courseSlateDoc } from '../learn/course-publish.mjs'

const draftIdInput = { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$', description: 'A course build, as courses.build.start gives it (start_course_build).' }
const itemIdInput = { type: 'string', minLength: 1, maxLength: 120, pattern: '^[A-Za-z0-9_-]+$', description: 'A published course: its itemId or slug (as courses.mine lists them).' }

const stopOutput = {
  type: 'object',
  properties: {
    index: { type: 'integer', description: 'The stop\'s place in the whole tour, from 0.' },
    id: { type: 'string' }, kind: { type: 'string' }, title: { type: 'string' }, kicker: { type: 'string' }, era: { type: 'string' },
    slate: { type: 'string', description: 'The key of the slate it stands on (pictures[slate]).' },
    box: { type: 'object', description: 'The frame the camera fills: x, y, w, h on that slate.' },
    fill: { type: 'number', description: 'How much of the view the frame fills.' },
  },
  required: ['index', 'id', 'kind', 'title', 'slate', 'box'],
}

/** A draft's stops and slates through the builder; the slates drawn as the slates a learner plays. */
async function draftSource(principal, { draftId, sectionId }, deps) {
  const builder = deps.publicCourseBuilder
  if (!builder) throw problem(501, 'not_available', 'Building public courses is not available on this server.')
  const { drafts } = await builder.status(principal, { draftId })
  const draft = drafts?.[0]
  if (!draft) throw problem(404, 'not_found', 'There is no such course build of yours.')
  const base = { kind: 'draft', draftId: draft.draftId, title: draft.title || draft.topic || null, summary: draft.summary || null, url: null, stage: draft.stage, sections: draft.sections || [] }
  if (draft.stage !== 'ready') return { source: { ...base, steps: [] }, picture: async () => null }
  const preview = await builder.preview(principal, { draftId, ...(sectionId && { sectionId }) })
  const slates = new Map((preview.course?.slates || []).map((slate) => [slate.key, slate]))
  const applyPlan = deps.applySlateOperationPlanToJSON
  if (typeof applyPlan !== 'function') throw problem(501, 'not_available', 'This server cannot draw a course.')
  const picture = async (key) => {
    const slate = slates.get(key)
    if (!slate) return null
    const doc = courseSlateDoc(slate, { ids: { slateId: `view-${key}`, shareId: `view-${key}` }, itemId: draft.draftId, version: 0, now: new Date(0), applyPlan })
    return slateViewModel(slateForView(doc))
  }
  return {
    source: {
      ...base, sectionId: preview.sectionId || null, pending: Boolean(preview.pending), steps: preview.course?.tour?.steps || [],
      slateTitles: Object.fromEntries([...slates.values()].map((slate) => [slate.key, slate.title])),
    },
    picture,
  }
}

/** A published course's stops and slates: the tour and the real slates it was published as. */
async function publishedSource(principal, { itemId }, deps) {
  if (!deps.publicCourses?.view) throw problem(501, 'not_available', 'Public courses are not available on this server.')
  const course = await deps.publicCourses.view(principal, { itemId })
  return {
    source: {
      kind: 'published', itemId: course.itemId, slug: course.slug, title: course.title, summary: course.summary, url: course.url,
      quickRunUrl: course.quickRunUrl || null,
      steps: course.steps || [], slateTitles: course.slateTitles || {},
    },
    picture: async (key) => {
      const slate = await course.slate(key)
      return slate ? slateViewModel(slateForView(slate)) : null
    },
  }
}

export const coursesView = defineAction({
  id: 'courses.view',
  title: 'Show a course',
  description:
    `A course draft (draftId) or a published course (itemId) as the person sees it: its outline (a draft's sections with their status and any waiting change, a published course's parts), and its first stops (${COURSE_VIEW_LIMITS.stops} by default, at most ${COURSE_VIEW_LIMITS.maxStops}; from picks where to start) with the frame the course's camera flies to at each, and the pictures of the slates they stand on (notes and lines: never an answer). With a draftId and sectionId, that section's waiting change is shown in place and the stops start at it. pictures false leaves the pictures out. On an MCP host that draws views, show_course shows it inline in the conversation: next says how. No agent call.`,
  toolset: 'learning',
  kind: 'read',
  scope: 'slates:read',
  principals: ['person', 'guest', 'agent'],
  mounts: { http: { method: 'GET', path: '/course-view', operationId: 'viewCourse' } },
  input: {
    type: 'object',
    properties: {
      draftId: draftIdInput,
      itemId: itemIdInput,
      sectionId: { type: 'string', minLength: 1, maxLength: 16, pattern: '^(overview|finale|s[1-4])$', description: 'A draft\'s section (overview, s1 to s4, finale): its waiting change is shown in place, and the stops start at it.' },
      from: { type: 'integer', minimum: 0, maximum: 1000, description: 'The first stop shown (a stop\'s index, or an outline part\'s firstStop). Default: the start, or the section asked for.' },
      stops: { type: 'integer', minimum: 1, maximum: COURSE_VIEW_LIMITS.maxStops, description: `How many stops to show (default ${COURSE_VIEW_LIMITS.stops}).` },
      pictures: { type: 'boolean', default: true, description: 'Include the pictures of the slates (what a view draws). false gives the outline and stops only.' },
    },
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      kind: { type: 'string', enum: ['draft', 'published'] },
      draftId: { type: ['string', 'null'] },
      itemId: { type: ['string', 'null'] },
      slug: { type: ['string', 'null'] },
      title: { type: ['string', 'null'] },
      summary: { type: ['string', 'null'] },
      url: { type: ['string', 'null'], description: 'Where it opens in Slatebox (a published course\'s page; a draft has none until make_course_preview gives one).' },
      quickRunUrl: { type: ['string', 'null'], description: 'A published course\'s quick run, about 10 minutes: the link to hand the person first. null for a draft or a course without one.' },
      stage: { type: 'string', description: 'A draft\'s stage (interview, working, ready, declined, failed), or published.' },
      sectionId: { type: ['string', 'null'] },
      pending: { type: 'boolean', description: 'True when a section\'s waiting change is shown in place.' },
      totalStops: { type: 'integer', minimum: 0 },
      from: { type: 'integer', minimum: 0 },
      outline: { type: 'array', items: { type: 'object', description: 'id, title, firstStop (null while not on slates), stops; a draft\'s section also its status and pending.' } },
      stops: { type: 'array', items: stopOutput },
      slates: { type: 'array', items: { type: 'object', properties: { key: { type: 'string' }, title: { type: ['string', 'null'] } } } },
      next: { type: 'object', description: `How to show it inline: { tool: "${COURSE_TOOL}", arguments, hint }.` },
      pictures: { type: 'object', description: 'What a view draws, per slate key: name, background, nodes [{id, x, y, w, h, text, shape, fill, ...}], lines, truncated. Cut to the stops shown.' },
    },
    required: ['kind', 'totalStops', 'outline', 'stops', 'next'],
  },
  tool: {
    name: COURSE_TOOL,
    title: 'Show a course',
    description: 'Show a course in the conversation: its outline and its first stops on the course slate, played stop by stop, with a link that opens it in Slatebox. A draft by draftId (with sectionId, the waiting change revise_course_section or change_course_component left, in place, to keep or discard), or a published course by itemId.',
    ui: COURSE_VIEWER_URI,
    // A tool with a view is core: a host that draws results in the conversation finds it in the default list.
    core: true,
  },
  async handler(principal, input, { deps }) {
    const draft = typeof input.draftId === 'string'
    if (draft === (typeof input.itemId === 'string')) throw problem(400, 'invalid_request', 'Give a course build\'s draftId or a published course\'s itemId (one of them).')
    if (!draft && input.sectionId) throw problem(400, 'invalid_request', 'sectionId goes with a draftId: a published course has no waiting changes.')
    const { source, picture } = draft ? await draftSource(principal, input, deps) : await publishedSource(principal, input, deps)
    return courseViewPayload(source, picture, { from: input.from ?? null, stops: input.stops, pictures: input.pictures !== false })
  },
})

export default [coursesView]
