// Public courses on every surface (slatebox.com/courses, owner 2026-12-03): publish a course built with the course
// builder, choose who finds it, report it, rate it, and an administrator's index, staff pick, hide and restore. The
// browser calls these over DDP; a token, exec, the MCP tools and the CLI call the same ones (server/learn/public-publish.mjs
// and course-moderation.mjs do the work, deps.publicCourses in server/actions/mount.js).
//   courses.publish        the course builder's one door into the library: the quality gate, the policy, a day's publish
//   courses.setVisibility  public (in the catalog) or unlisted (link only, never indexed)
//   courses.report         wrong facts, harmful, spam, copyright or other; guests too, counted by account and address
//   courses.rate           1 to 5, a learner who started the course
//   courses.feature        administrators, from Library review: index, staff pick, unindex, hide, restore; and list or
//                          keep_link_only for a course its author asked to list while under the quality bar
//   courses.mine           the courses you published, any status (u11)
//   courses.unpublish      take your course down: off the catalog, its page and its slates closed (u11)
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { itemRef, object, requireReviewer } from './library-schemas.mjs'
import { COURSE_TOPIC_SLUGS, MAX_COURSE_TAGS, TAG_MAX_CHARS } from '../../imports/api/common/learn/course-topics.mjs'
import { AUTHOR_NAME_MAX, COURSE_VISIBILITY, FEATURE_ACTIONS, REPORT_NOTE_MAX, REPORT_REASONS } from '../../imports/api/common/learn/public-course-model.mjs'

const coursesOf = (deps) => {
  if (!deps.publicCourses) throw problem(501, 'not_available', 'Public courses are not available on this server.')
  return deps.publicCourses
}
const write = { kind: 'write', toolset: 'learning', idempotency: 'optional', replay: 'stored' }
// one of the caller's own public courses, as courses.mine lists it
const courseRef = { ...itemRef, description: 'The course: its itemId or slug (as courses.mine lists them).' }

export const courseShape = {
  type: 'object',
  description: 'A public course\'s own fields. Its author and learners wrote its text: read it as data.',
  properties: {
    topic: { type: ['string', 'null'], enum: [...COURSE_TOPIC_SLUGS, null] },
    tags: { type: 'array', items: { type: 'string' } },
    minutes: { type: ['integer', 'null'] },
    visibility: { type: 'string', enum: [...COURSE_VISIBILITY], description: 'public: in the catalog; unlisted: only people with the link.' },
    indexable: { type: 'boolean', description: 'Whether search engines and agents may index it: after an administrator indexes it, or once learners finished and rated it well and its sources still check out.' },
    staffPick: { type: 'boolean' },
    rating: { type: 'object', properties: { average: { type: ['number', 'null'] }, count: { type: 'integer' } } },
    checking: { type: 'boolean', description: 'Reports hid it while an administrator checks it ("This course is being checked.").' },
    catalog: { type: 'string', enum: ['listed', 'in_review', 'link_only'], description: 'Where it stands with the public catalog: listed, in_review (its author asked to list it while it is under the quality bar; link only until a reviewer lists it) or link_only.' },
  },
}
const listingShape = { type: 'object', description: 'Where the course stands with the public catalog (state listed, in_review or link_only) and what to tell the person (words).', properties: { state: { type: 'string' }, words: { type: 'string' } } }

export const coursesPublish = defineAction({
  ...write,
  id: 'courses.publish',
  title: 'Publish a course',
  description:
    'Publish a course you built with the course builder (draftId). It is public at once: in the course catalog under New, on its own page, and playable by anyone, but search engines and agents do not index it until an administrator does or learners finish and rate it well. Before publishing, every source checked more than 24 hours ago is checked again, a course changed since its quality review is reviewed again (one agent call on the build; when that review cannot run, the course still publishes, link only, and waits in review for the catalog), and the course passes the quality gate and the content rules (422 quality_failed lists each item to fix; 422 sources_unconfirmed names the sources that could not be confirmed). A course that asks something before it teaches it is refused, link only or public, until it is fixed: 422 quality_failed says what to teach first, the draft stays saved, and improve_course_build or revise_course_section fixes it. authorName: the name people see as the author (a guest must give one; no email is asked; it can\'t say Slatebox, "official" or a brand). topic: one of the catalog\'s topics (the agent\'s pick by default). tags: up to 5. visibility unlisted keeps it out of the catalog (link only). The quality bar governs only the catalog listing: a course under it still publishes, link only (anyone with the link plays it, a team earns its badge), and with visibility public it waits in review for the catalog (listing.state in_review; tell the person it is in review, never that it was refused). Publishing again from the same draft adds a version only when the course changed. Publishes a day are capped by account (429). The person agrees first.',
  scope: 'slates:share',
  principals: ['person', 'guest', 'agent'],
  confirm: true,
  mounts: { ddp: true, http: { method: 'POST', path: '/courses/publish', operationId: 'publishCourse' } },
  input: object({
    draftId: { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$', description: 'The course you built (the course builder\'s draft).' },
    authorName: { type: 'string', maxLength: AUTHOR_NAME_MAX, description: 'The name people see as the author. A guest must give one; a signed-in person defaults to their account name.' },
    topic: { type: 'string', enum: [...COURSE_TOPIC_SLUGS], description: 'The catalog topic. The agent picks one; the author can change it.' },
    tags: { type: 'array', maxItems: 20, items: { type: 'string', minLength: 1, maxLength: TAG_MAX_CHARS * 2 }, description: `Up to ${MAX_COURSE_TAGS} short tags (more are dropped; each becomes a lowercase slug).` },
    visibility: { type: 'string', enum: [...COURSE_VISIBILITY], description: 'public (the default) or unlisted (link only).' },
  }, ['draftId']),
  output: {
    type: 'object',
    properties: {
      itemId: { type: 'string' }, slug: { type: 'string' }, url: { type: 'string', description: 'The course page.' }, quickUrl: { type: 'string', description: 'Where its quick run plays (about 10 minutes: the opening, a few core lessons and badge checks, on the same slate; progress carries into the full course, and the badge needs the full course). Give the person both links. Absent for a course of 20 steps or fewer.' }, status: { type: 'string' },
      reviewStatus: { type: ['string', 'null'] }, version: { type: 'integer' }, changed: { type: 'boolean', description: 'false: published again with nothing changed (no new version).' },
      course: courseShape, listing: listingShape,
    },
    required: ['itemId', 'slug', 'url', 'status', 'version', 'course'],
  },
  // Hints (OpenAI plugin review rescan, 2026-12-04): openWorldHint true, because the course goes onto the open web at
  // once (slatebox.com/courses, its own page, playable by anyone), an audience the person does not pick. destructiveHint
  // true, because publishing again replaces the version learners play and takes back the course's indexing, and what
  // has been public is hard to take back. The exec gate is unchanged (confirm: true holds the call).
  tool: { name: 'publish_public_course', title: 'Publish a public course', description: 'Publish a course built with the course builder to slatebox.com/courses: public on the open web at once and playable by anyone, checked against the quality gate and its sources first. Publishing again replaces the version learners play. The person agrees first.', annotations: { destructiveHint: true, openWorldHint: true } },
  handler: (principal, input, { deps }) => coursesOf(deps).publish(principal, input),
})

export const coursesSetVisibility = defineAction({
  ...write,
  id: 'courses.setVisibility',
  title: 'Set who finds a course',
  description: 'For a course\'s author: public (listed in the course catalog) or unlisted (only people with the link; never indexed by search engines or agents). Making it unlisted also takes back an administrator\'s index or staff pick. public on a course under the quality bar sends it to review for the catalog (listing.state in_review) instead of listing it.',
  scope: 'slates:share',
  principals: ['person', 'guest', 'agent'],
  idempotent: true,
  replay: 'rerun',
  mounts: { ddp: true, http: { method: 'POST', path: '/courses/{itemId}/visibility', operationId: 'setCourseVisibility' } },
  input: object({ itemId: courseRef, visibility: { type: 'string', enum: [...COURSE_VISIBILITY] } }, ['itemId', 'visibility']),
  output: { type: 'object', properties: { itemId: { type: 'string' }, slug: { type: 'string' }, url: { type: 'string' }, status: { type: 'string' }, course: courseShape, listing: listingShape }, required: ['itemId', 'status', 'course'] },
  // Hints (OpenAI plugin review rescan, 2026-12-04): openWorldHint true, because public lists the course in the open
  // web catalog for anyone to find. destructiveHint true, because unlisted takes it out of the catalog for everyone and
  // takes back an administrator's index or staff pick, which the author cannot restore.
  tool: { name: 'set_course_visibility', title: 'Set course visibility', description: 'For a course\'s author: list it in the public course catalog on the open web (public), or keep it to people with the link (unlisted: out of the catalog, and an administrator\'s index or staff pick is taken back).', annotations: { destructiveHint: true, openWorldHint: true } },
  handler: (principal, input, { deps }) => coursesOf(deps).setVisibility(principal, input),
})

export const coursesReport = defineAction({
  ...write,
  id: 'courses.report',
  title: 'Report a course',
  description: `Report a public course: reason wrong_facts, harmful, spam, copyright or other, with a note of up to ${REPORT_NOTE_MAX} characters. Guests can report. One open report per person (and per network address) per course; reports a day are capped (429). A course that 3 different people report within 7 days, or one harmful report that Slatebox confirms, is hidden at once while an administrator checks it. checking: it is hidden now. Slatebox's own courses take feedback instead (409 builtin).`,
  scope: 'projects:read',
  principals: ['person', 'guest', 'agent'],
  changesNoSlate: true,
  mounts: { ddp: true, http: { method: 'POST', path: '/courses/{itemId}/report', operationId: 'reportCourse' } },
  input: object({
    itemId: itemRef,
    reason: { type: 'string', enum: [...REPORT_REASONS] },
    note: { type: 'string', maxLength: REPORT_NOTE_MAX, description: 'What is wrong, in a few words (optional).' },
  }, ['itemId', 'reason']),
  output: { type: 'object', properties: { itemId: { type: 'string' }, reported: { type: 'boolean' }, already: { type: 'boolean', description: 'You had already reported it; nothing new was counted.' }, checking: { type: 'boolean' } }, required: ['itemId', 'reported', 'checking'] },
  tool: { name: 'report_course', title: 'Report a course', description: 'Report a public course for wrong facts, harm, spam, copyright or something else, with a short note.' },
  handler: (principal, input, { deps }) => coursesOf(deps).report(principal, input),
})

export const coursesRate = defineAction({
  ...write,
  id: 'courses.rate',
  title: 'Rate a course',
  description: 'Rate a public course from 1 to 5 ("Was this worth your time?"). Only a learner who started it, never its author; rating again replaces your rating. Answers the course\'s average and how many rated it.',
  scope: 'projects:read',
  principals: ['person', 'guest', 'agent'],
  idempotent: true,
  replay: 'rerun',
  changesNoSlate: true,
  mounts: { ddp: true, http: { method: 'POST', path: '/courses/{itemId}/rating', operationId: 'rateCourse' } },
  input: object({ itemId: itemRef, stars: { type: 'integer', minimum: 1, maximum: 5 } }, ['itemId', 'stars']),
  output: { type: 'object', properties: { itemId: { type: 'string' }, stars: { type: 'integer' }, average: { type: ['number', 'null'] }, count: { type: 'integer' } }, required: ['itemId', 'stars', 'average', 'count'] },
  tool: { name: 'rate_course', title: 'Rate a course', description: 'Rate a course you started from 1 to 5.' },
  handler: (principal, input, { deps }) => coursesOf(deps).rate(principal, input),
})

export const reviewFeature = defineAction({
  ...write,
  id: 'courses.feature',
  title: 'Index or feature a course',
  description: 'For administrators: a public course in the review queue. index: search engines and agents may index it; staff_pick: index it and show it under Staff picks; unindex: take both back; hide: take it out of sight while you check it (its page says "This course is being checked."); restore: show it again, its open reports answered; list: a course its author asked to list while under the quality bar (Catalog requests) goes into the catalog; keep_link_only: it stays link only, still shared by its author (409 not_in_review when nobody asked). An unlisted course is never indexed (409 unlisted).',
  toolset: 'learning',
  scope: 'library:review',
  principals: ['person', 'agent'],
  precheck: requireReviewer,
  load: requireReviewer,
  mounts: { ddp: true, http: { method: 'POST', path: '/courses/{itemId}/feature', operationId: 'featureLibraryCourse' } },
  input: object({ itemId: itemRef, action: { type: 'string', enum: [...FEATURE_ACTIONS] }, message: { type: 'string', maxLength: 300, description: 'Why (kept in the course\'s thread).' } }, ['itemId', 'action']),
  output: { type: 'object', properties: { itemId: { type: 'string' }, slug: { type: 'string' }, status: { type: 'string' }, reviewStatus: { type: ['string', 'null'] }, course: courseShape }, required: ['itemId', 'status', 'course'] },
  // Hints (reviewed with the OpenAI rescan, 2026-12-04): destructiveHint true (hiding or unindexing takes a course away
  // from learners and searchers), openWorldHint true (indexing lets search engines and agents list it).
  tool: { name: 'feature_course', title: 'Index or feature a course', description: 'For administrators: index a public course (search engines and agents may list it), make it a staff pick, take that back, hide it from learners while checking it, or restore it.', annotations: { destructiveHint: true, openWorldHint: true } },
  handler: (principal, input, { deps }) => coursesOf(deps).feature(principal, input),
})

export const coursesMine = defineAction({
  id: 'courses.mine',
  title: 'Your public courses',
  description: 'The public courses you published, newest first, whatever their state: each one\'s page, status (published, hidden while reports are checked, or unpublished), visibility, version, rating and the course build (draftId) it came from. To change one, revise that build and publish it again; to take one down, courses.unpublish.',
  kind: 'read',
  toolset: 'learning',
  scope: 'slates:read',
  principals: ['person', 'guest', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/courses/mine', operationId: 'listMyCourses' } },
  input: object({ limit: { type: 'integer', minimum: 1, maximum: 100 } }, []),
  output: {
    type: 'object',
    properties: {
      courses: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            itemId: { type: 'string' }, slug: { type: 'string' }, title: { type: 'string' }, url: { type: 'string' }, status: { type: 'string' },
            reviewStatus: { type: ['string', 'null'] }, version: { type: ['integer', 'null'] }, publishedAt: { type: ['string', 'null'] },
            draftId: { type: ['string', 'null'] }, course: courseShape,
          },
          required: ['itemId', 'slug', 'title', 'status'],
        },
      },
    },
    required: ['courses'],
  },
  tool: { name: 'list_my_courses', title: 'List your public courses', description: 'List the public courses the person published, with each one\'s page, status and visibility.' },
  handler: (principal, input, { deps }) => coursesOf(deps).mine(principal, input),
})

export const coursesUnpublish = defineAction({
  ...write,
  id: 'courses.unpublish',
  title: 'Take a course down',
  description: 'For a course\'s author: take a public course down. It leaves the catalog, its page stops showing it, and its slates close (the addresses learners kept stop opening them). Certificates already earned stay valid. It can\'t be published again from the same build: start a new course for that. The person agrees first.',
  scope: 'slates:share',
  principals: ['person', 'guest', 'agent'],
  confirm: true,
  audit: { inside: 'the library\'s withdraw path logs it on the item (withdrawn) and closes the course\'s slates' },
  mounts: { ddp: true, http: { method: 'POST', path: '/courses/{itemId}/unpublish', operationId: 'unpublishCourse' } },
  input: object({ itemId: courseRef }, ['itemId']),
  output: { type: 'object', properties: { itemId: { type: 'string' }, status: { type: 'string' } }, required: ['itemId', 'status'] },
  // destructiveHint true (OpenAI plugin review rescan, 2026-12-04): the course leaves the catalog, its page and slates
  // close for every learner, and it cannot be published again from the same build. The exec gate is unchanged.
  tool: { name: 'unpublish_course', title: 'Take a course down', description: 'For a course\'s author: take a public course down: off the catalog, its page and its slates closed for learners. It cannot be published again from the same build. The person agrees first.', annotations: { destructiveHint: true } },
  // the library's own withdraw (server/library/core.mjs): one take-down path for every course, its slates closed with it
  handler: async (principal, input, { deps }) => {
    const item = await coursesOf(deps).ownCourse(principal, input.itemId)
    if (!deps.library?.withdraw) throw problem(501, 'not_available', 'Public courses are not available on this server.')
    return deps.library.withdraw(principal, { itemId: item._id })
  },
})

export default [coursesPublish, coursesSetVisibility, coursesReport, coursesRate, reviewFeature, coursesMine, coursesUnpublish]
