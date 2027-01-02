/* eslint-disable no-underscore-dangle */
// Building a course with the agent (Slatebox Learn U5a). The agent PROPOSES and the author keeps or discards, the way
// Auto-organize works (server/projects/organize.mjs): nothing changes in a project until a person keeps a suggestion,
// and a kept one can be undone for 30 days. Suggestions are kept in courseSuggestions:
//   outline  propose_course_outline: modules, steps and each lesson's key facts with their sources, for a topic, a
//            document or a site. Keeping it (all of it or some steps) makes the course record on the project (a new
//            project when none was named), an empty slate per kept step, and keeps the facts (learnBuild).
//   step     draft_course_step / revise_course_step: one step's content. Keeping it writes the step's slate: a lesson's
//            notes and its "›" drill links to child slates (each a drill-in step, trail parent set), an overview's
//            dated moments linking to their slates (and its deck, when presentations are here), a knowledge check's
//            board (its answers go to the key store, never the slate; every question cites a lesson fact that has a
//            source, or it is rejected in code), or an exercise's board (its injects stay on the server).
// review_course reads the course and answers a checklist of fixes (no agent request, nothing written).
// slates (learn.build.slates) makes the course what every course is: a course IS a slate. What the builder kept
// (buildCourseEntry: the path, each lesson's facts with sources, each check's kept questions) goes through the one
// course compiler (course-compile.mjs) and is published as real slates (course-publish.mjs: locked notes with the art
// baked in, a smart component board for every piece of feedback, the tour as the root slate's presentation, the
// answers in the key store), owned by the project's owner; each run is a new version of them.
//
// Each proposal or draft is one agent request (surface learn, meter feature course-build): the free agent allowance
// pays for it, then Pro credits, a balance or the person's own key. After every kept change the course is checked
// (checkCourse); a keep that would break the path is refused with a plain sentence.
//
// No Meteor: stores are MongoDB driver collections, the rest injected (server/learn/meteor.js; the tests use stand-ins).
//   suggestions, buildStore, projects, slates   collections
//   projectsCore   caller, withRole, create (a project), createSlate, remove (a project: only one the builder made, empty)
//   courses        server/learn/courses.mjs (setCourse, updatePath, readFacts, check)
//   keys           server/learn/keys.mjs
//   slateIO        { addNotes(principal, slate, items), setBoard(principal, slate, workshop), restore(principal, slate, snapshot),
//                    remove(principal, slate), setParent(childShareId, parentShareId), present?(principal, slate) }
//   readSource     (url, principal) → { ok, text, address, reason? }   a named site, read as outside data
//   classCopyMark  ({ slateId }) → { classCopy? }: what is made from this slate carries (classroom/class-mark.mjs)
//   readSlateSource (principal, shareId) → slate-source.mjs slateCourseSource() | null   a slate the person may open,
//                  with the child slates its drill links open that they may open too (make a course from a slate)
//   request, run   the model call (feature course-build) and the meter
//   publisher      course-publish.mjs createCoursePublisher (learn.build.slates); without one, slates is not available
import { strongest } from '../classroom/class-mark.mjs'
import { problem } from '../actions/errors.mjs'
import { citeNoteFacts, TOO_MANY_FOR_A_COURSE } from './slate-source.mjs'
import { atLeast } from '../../imports/api/common/project-roles.mjs'
import { sharingRefusal } from '../sharing/sharing-refusal.mjs'
import { isArchiveDrive } from '../projects/project-access.mjs'
import { codePromptText, promptText } from '../ai-control/prompts/index.mjs'
import { slatePathOf } from '../../imports/api/common/drill-links.mjs'
import { buildQuizBoard } from '../../imports/api/common/learn/quiz.mjs'
import { buildExerciseBoard, EXERCISE_TEMPLATE_IDS } from '../../imports/api/common/learn/exercises.mjs'
import { compileCourse } from '../../imports/api/common/learn/course-compile.mjs'
import { COLUMN_SHARE_MAX, RUN_MAX } from '../../imports/api/common/learn/course-quality.mjs'
import { scriptFromCourse } from '../../imports/api/common/learn/course-script.mjs'
import { STEP_KINDS } from '../../imports/api/common/learn/course-model.mjs'
import {
  BUILD_LIMITS, BuildError, buildCourseEntry, cleanOutline, cleanSource, cleanStepDraft, draftPreview, drillNoteText, keptSteps, outlinePath, reviewCourse,
} from '../../imports/api/common/learn/course-build.mjs'

export const BUILD_FEATURE = 'course-build'
export const BUILDER_LIMITS = Object.freeze({ proposalDays: 7, undoDays: 30, draftingMinutes: 5, history: 30 })
const DAY = 24 * 60 * 60 * 1000
const ID = /^[A-Za-z0-9_-]{1,64}$/

const factSchema = { type: 'object', properties: { text: { type: 'string' }, source: { type: 'string', description: 'The web address of a page that says it.' } }, required: ['text'] }
// The one tool an outline is answered with. Its description is a prompt (tool.propose_course_outline).
export const OUTLINE_TOOL = Object.freeze({
  name: 'propose_course_outline',
  description: codePromptText('tool.propose_course_outline'),
  parameters: {
    type: 'object',
    properties: {
      title: { type: 'string' },
      summary: { type: 'string' },
      level: { type: 'string', enum: ['intro', 'core', 'advanced'] },
      minutes: { type: 'integer' },
      badge: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          criteria: { type: 'string' },
          // the badge standards (badge-standards.mjs, docs/courses.md): only what the sources really name
          alignment: { type: 'array', maxItems: 10, description: 'Framework entries the course teaches to, as its sources name them (NICE, ESCO, OWASP Top 10, EU AI Act Article 4). Leave out when none.', items: { type: 'object', properties: { targetName: { type: 'string' }, targetUrl: { type: 'string' }, targetFramework: { type: 'string' }, targetCode: { type: 'string' } }, required: ['targetName', 'targetUrl'] } },
          basedOn: { type: 'array', maxItems: 5, description: 'Openly licensed material the course is adapted from (not every page it cites), with its license.', items: { type: 'object', properties: { title: { type: 'string' }, url: { type: 'string' }, license: { type: 'string' } }, required: ['title', 'url', 'license'] } },
        },
      },
      language: { type: 'string', description: 'The course language as a BCP 47 tag, such as en.' },
      recertMonths: { type: 'integer', enum: [0, 6, 12, 24], description: 'Months until the badge lapses and is renewed by passing the checks again: 12 for a topic audits expect yearly (security awareness), else 0.' },
      modules: {
        type: 'array',
        maxItems: BUILD_LIMITS.modules,
        items: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            steps: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  ref: { type: 'string', description: 'A short slug, used once.' },
                  kind: { type: 'string', enum: [...STEP_KINDS] },
                  title: { type: 'string' },
                  goal: { type: 'string' },
                  facts: { type: 'array', maxItems: BUILD_LIMITS.facts, items: factSchema },
                  when: { type: 'string', description: 'A dated moment: a year, or year-month.' },
                  parentRef: { type: 'string', description: 'A drill-in: the ref of the overview or lesson it sits under.' },
                  format: { type: 'string', enum: [...EXERCISE_TEMPLATE_IDS], description: 'An exercise: its template.' },
                },
                required: ['ref', 'kind', 'title'],
              },
            },
          },
          required: ['title', 'steps'],
        },
      },
    },
    required: ['title', 'modules'],
  },
})
export const outlineTool = () => ({ ...OUTLINE_TOOL, description: promptText('tool.propose_course_outline') })

const factIds = { type: 'array', items: { type: 'string' }, description: 'The ids of the facts it uses.' }
const momentSchema = { type: 'object', properties: { title: { type: 'string' }, when: { type: 'string' }, text: { type: 'string' }, factIds }, required: ['title'] }
export const STEP_TOOL = Object.freeze({
  name: 'draft_course_step',
  description: codePromptText('tool.draft_course_step'),
  parameters: {
    type: 'object',
    properties: {
      notes: { type: 'array', maxItems: BUILD_LIMITS.notes, items: { type: 'object', properties: { text: { type: 'string' }, factIds }, required: ['text'] }, description: 'read: the lesson\'s notes, in order.' },
      moments: { type: 'array', maxItems: BUILD_LIMITS.moments, items: momentSchema, description: 'read: things worth a closer look; present: the dated moments, in order.' },
      title: { type: 'string' },
      questions: {
        type: 'array',
        maxItems: BUILD_LIMITS.questions,
        description: 'check: its questions, each testing one fact (factId).',
        items: {
          type: 'object',
          properties: {
            type: { type: 'string', enum: ['single', 'multi', 'truefalse', 'order', 'match'] },
            prompt: { type: 'string' },
            choices: { type: 'array', items: { type: 'string' } },
            answer: { description: 'single: the right choice; truefalse: true or false; multi: the right choices.' },
            items: { type: 'array', items: { type: 'string' }, description: 'order: first to last.' },
            targets: { type: 'array', items: { type: 'string' } },
            pairs: { type: 'array', items: { type: 'object', properties: { item: { type: 'string' }, target: { type: 'string' } }, required: ['item', 'target'] } },
            explain: { type: 'string' },
            factId: { type: 'string', description: 'The fact this question tests.' },
          },
          required: ['type', 'prompt', 'factId'],
        },
      },
      template: { type: 'string', enum: [...EXERCISE_TEMPLATE_IDS], description: 'exercise: its template.' },
      prompt: { type: 'string', description: 'exercise: what people answer.' },
      roles: { type: 'array', items: { type: 'string' }, description: 'exercise (tabletop): the roles people take.' },
      injects: { type: 'array', maxItems: BUILD_LIMITS.injects, items: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] }, description: 'exercise (tabletop): the updates the facilitator reveals, in order.' },
    },
  },
})
export const stepTool = () => ({ ...STEP_TOOL, description: promptText('tool.draft_course_step') })

/** The one request an outline sends (a forced propose_course_outline call). Pure. */
export function outlineRequest({ topic = '', audience = '', minutes = 30, source = null }) {
  const prompts = [{ role: 'user', content: [{ type: 'text', text: promptText('learn.outline.user', { minutes, topic: topic || 'the document below', audience: audience || '' }) }] }]
  if (source?.text) prompts.push({ role: 'user', content: [{ type: 'text', text: promptText('learn.outline.source', { address: source.address || 'none', source: source.text }) }] })
  return {
    system: promptText('learn.outline.system', { maxModules: BUILD_LIMITS.modules, maxSteps: BUILD_LIMITS.steps, maxFacts: BUILD_LIMITS.facts }),
    prompts,
    functions: [outlineTool()],
    function_call: { name: OUTLINE_TOOL.name },
  }
}

/** The one request a step's draft sends (a forced draft_course_step call). Pure. */
export function stepRequest({ brief, draft = null, feedback = '' }) {
  const prompts = [{ role: 'user', content: [{ type: 'text', text: promptText('learn.step.user', { step: JSON.stringify(brief) }) }] }]
  if (feedback) prompts.push({ role: 'user', content: [{ type: 'text', text: promptText('learn.step.feedback', { draft: JSON.stringify(draft || {}), feedback }) }] })
  return {
    system: promptText('learn.step.system', { maxNotes: BUILD_LIMITS.notes, maxQuestions: BUILD_LIMITS.questions, maxInjects: BUILD_LIMITS.injects, runMax: RUN_MAX, columnShare: Math.round(COLUMN_SHARE_MAX * 100) }),
    prompts,
    functions: [stepTool()],
    function_call: { name: STEP_TOOL.name },
  }
}

/** A forced tool call's input from a model's answer (an object or JSON text), or {}. */
export function readToolInput(response, wanted) {
  const json = response?.json
  const content = Array.isArray(json?.content) ? json.content : []
  const candidates = [content.find((part) => part?.type === 'tool_use')?.input, json?.arguments, json, response?.message?.content]
  for (const candidate of candidates) {
    let value = candidate
    if (typeof value === 'string') {
      const start = value.indexOf('{')
      const end = value.lastIndexOf('}')
      if (start < 0 || end <= start) continue
      try { value = JSON.parse(value.slice(start, end + 1)) } catch { continue }
    }
    if (value && typeof value === 'object' && wanted.some((key) => key in value)) return value
  }
  return {}
}

const words = (value, max) => (typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim() : '').slice(0, max)
const asProblem = (error) => (error instanceof BuildError || error?.name === 'LearnError' || error?.name === 'CourseError'
  ? problem(error.status, error.code, error.message, error.details ? { details: error.details } : undefined)
  : error)

export function createCourseBuilder({
  suggestions, buildStore, projects, slates, projectsCore, courses, keys, slateIO, readSource = null, readSlateSource = null, classCopyMark = null,
  request, run, audit = { record: async () => null }, newId, now = () => new Date(), appOrigin = () => '', publisher = null,
}) {
  const record = (entry) => Promise.resolve(audit.record(entry)).catch(() => null)
  const notFound = () => problem(404, 'not_found', 'That suggestion is not here any more.')

  // ---- who may ----------------------------------------------------------------------------------
  async function signedIn(principal) {
    if (principal?.kind === 'guest') throw problem(403, 'registration_required', 'Create an account to build a course.')
    const who = await projectsCore.caller(principal)
    if (who.user.isAnonymous) throw problem(403, 'registration_required', 'Create an account to build a course.')
    return who
  }
  async function editorOf(principal, projectId) {
    const who = await signedIn(principal)
    const { drive, role } = await projectsCore.withRole(who, projectId, 'open')
    if (!atLeast(role, 'editor')) throw problem(403, 'forbidden', 'Only an editor of this project can build its course.')
    return { who, drive: await projects.findOne({ _id: drive._id }), role }
  }

  // ---- the build record: each step's goal, facts, date and exercise -----------------------------
  const readBuild = async (driveId) => (await buildStore.findOne({ _id: driveId })) || { _id: driveId, steps: {}, rev: 0 }
  async function writeBuild(driveId, edit) {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const doc = await buildStore.findOne({ _id: driveId })
      const steps = edit(structuredClone(doc?.steps || {}))
      if (!doc) {
        try {
          await buildStore.insertOne({ _id: driveId, steps, rev: 1, updatedAt: now() })
          return
        } catch (error) {
          if (error?.code === 11000) continue
          throw error
        }
      }
      const result = await buildStore.updateOne({ _id: driveId, rev: doc.rev }, { $set: { steps, rev: doc.rev + 1, updatedAt: now() } })
      if (result.matchedCount) return
    }
    throw problem(409, 'busy', 'The course is changing too quickly. Try again.')
  }

  // ---- views --------------------------------------------------------------------------------------
  function statusOf(row, at = now()) {
    if (row.status === 'proposed' && new Date(row.expiresAt) <= at) return 'expired'
    return row.status
  }
  // shut: the ids of the project's slates its reader may not open (courses.mjs shutFor): their addresses are left out
  function view(row, at = now(), shut = new Set()) {
    const shareOf = (item) => (shut.has(item.slateId) ? undefined : item.shareId)
    const status = statusOf(row, at)
    const undoUntil = row.applied ? new Date(new Date(row.applied.at).getTime() + BUILDER_LIMITS.undoDays * DAY) : null
    const base = {
      suggestionId: row._id,
      kind: row.kind,
      projectId: row.applied?.driveId || row.driveId || null,
      status,
      created: new Date(row.created).toISOString(),
      expiresAt: new Date(row.expiresAt).toISOString(),
      cost: row.usage || { route: 'unmetered', micros: 0 },
      undoable: status === 'applied' && undoUntil > at,
      ...(undoUntil && { undoUntil: undoUntil.toISOString() }),
      ...(row.undone && { undone: { at: new Date(row.undone.at).toISOString(), removed: row.undone.removed || 0, left: (row.undone.left || []).map((item) => ({ ...item })) } }),
    }
    if (row.kind === 'outline') {
      return {
        ...base,
        input: { ...row.input },
        outline: structuredClone(row.outline),
        ...(row.applied && {
          applied: {
            at: new Date(row.applied.at).toISOString(),
            projectCreated: Boolean(row.applied.driveCreated),
            steps: row.applied.steps.map((item) => ({ ref: item.ref, stepId: item.stepId, shareId: shareOf(item) })),
            problems: row.applied.problems || [],
          },
        }),
      }
    }
    return {
      ...base,
      stepId: row.stepId,
      stepKind: row.stepKind,
      shareId: shareOf(row),
      revisedFrom: row.revisedFrom || null,
      // never a check's answers: the questions and the fact each one tests
      draft: shut.has(row.slateId) ? null : draftPreview(row.stepKind, row.draft),
      ...(row.applied && { applied: { at: new Date(row.applied.at).toISOString(), revision: row.applied.revision, added: (row.applied.children || []).map((item) => ({ stepId: item.inPath === false ? null : item.stepId, shareId: shareOf(item) })), problems: row.applied.problems || [] } }),
    }
  }

  // The row as this person is told it now.
  async function toldTo(principal, row, at = now()) {
    const driveId = row.applied?.driveId || row.driveId
    return view(row, at, driveId ? await courses.shutFor(principal, { _id: driveId }) : undefined)
  }

  async function load(principal, suggestionId) {
    if (typeof suggestionId !== 'string' || !ID.test(suggestionId)) throw notFound()
    const row = await suggestions.findOne({ _id: suggestionId })
    if (!row || row.status === 'drafting' || row.status === 'failed') throw notFound()
    const driveId = row.applied?.driveId || row.driveId
    if (driveId) {
      try {
        const access = await editorOf(principal, driveId)
        return { row, ...access }
      } catch (error) {
        if (error?.status === 404 || error?.status === 403) throw notFound()
        throw error
      }
    }
    const who = await signedIn(principal)
    if (row.createdBy !== who.user._id) throw notFound()
    return { row, who, drive: null, role: null }
  }

  // One request drafts at a time per project (or per person, without one); one left by a stopped server stops counting.
  async function claimDrafting(key, row) {
    const at = now()
    await suggestions.updateMany({ lockKey: key, status: 'drafting', created: { $lt: new Date(at.getTime() - BUILDER_LIMITS.draftingMinutes * 60 * 1000) } }, { $set: { status: 'failed', purgeAt: new Date(at.getTime() + 7 * DAY) } })
    const busy = () => problem(409, 'builder_busy', 'The agent is already working on this course. Try again in a moment.')
    if (await suggestions.findOne({ lockKey: key, status: 'drafting' })) throw busy()
    // a unique index on drafting rows by lockKey (server/learn/meteor.js) holds this across servers
    try {
      await suggestions.insertOne({ ...row, lockKey: key, status: 'drafting', created: at, expiresAt: new Date(at.getTime() + BUILDER_LIMITS.proposalDays * DAY), purgeAt: new Date(at.getTime() + 8 * DAY) })
    } catch (error) {
      if (error?.code === 11000) throw busy()
      throw error
    }
  }
  // The model call inside the meter, its answer read there too: one that can't be used fails inside the request, which then
  // costs nothing (metering/context.mjs allOrNothing). → { read: what read(answer) gave, usage }
  async function ask(principal, options, read) {
    let usage = null
    let given = null
    const response = await run(async (action) => {
      const answer = await request(options, principal)
      if (!answer?.abort) given = read(answer)
      usage = { route: action?.route || 'unmetered', micros: Math.round(action?.spentMicros || 0) }
      return answer
    }, principal)
    if (response?.abort) throw problem(response.status || 402, response.code || 'agent_unavailable', response.abortMessage || 'The agent could not work on this course just now.')
    return { read: given, usage: usage || { route: 'unmetered', micros: 0 } }
  }
  async function failed(id, error, usage) {
    await suggestions.updateOne({ _id: id }, { $set: { status: 'failed', purgeAt: new Date(now().getTime() + 7 * DAY), ...(usage && { usage }), outcome: { status: error?.status ?? 500, code: error?.code ?? 'failed' } } })
  }

  // ---- propose an outline -----------------------------------------------------------------------
  async function propose(principal, { projectId = null, topic = '', documentText = '', url = '', slateId = '', audience = '', minutes = 30 } = {}) {
    const wish = words(topic, BUILD_LIMITS.topic)
    const doc = typeof documentText === 'string' ? documentText.trim().slice(0, BUILD_LIMITS.documentText) : ''
    const address = url ? cleanSource(url) : null
    if (url && !address) throw problem(400, 'invalid_request', 'Give the address of a web page, starting with https://.')
    if ([doc, address, slateId].filter(Boolean).length > 1) throw problem(400, 'invalid_request', 'Build it from one thing: a document, a page or a slate.')
    if (!wish && !doc && !address && !slateId) throw problem(400, 'invalid_request', 'Say what the course is about, or give a document, a page or a slate to build it from.')
    // a slate the person may open (make a course from a slate): its modules, notes with their addresses, lines and the
    // slates its drill links open, read only (a recipe-kept slate is read, never changed)
    let slate = null
    if (slateId) {
      if (!readSlateSource) throw problem(501, 'not_available', 'Making a course from a slate is not available on this server.')
      if (typeof slateId !== 'string' || !ID.test(slateId)) throw problem(404, 'not_found', 'Slate not found or unavailable.')
      await signedIn(principal)
      slate = await readSlateSource(principal, slateId)
      if (!slate) throw problem(404, 'not_found', 'Slate not found or unavailable.')
      if (slate.reason === 'too_many_notes') throw problem(422, 'too_many_notes', TOO_MANY_FOR_A_COURSE)
      if (!slate.ok) throw problem(422, 'slate_empty', 'That slate has no notes to teach from yet.')
    }
    let driveId = null
    let who
    if (projectId) ({ who, drive: { _id: driveId } } = await editorOf(principal, projectId))
    else who = await signedIn(principal)
    // the named site, read first (understand first), as outside data
    let source = doc ? { text: doc, address: '' } : slate ? { text: slate.text, address: slate.address } : null
    if (address) {
      if (!readSource) throw problem(501, 'not_available', 'Reading a site is not available on this server.')
      const read = await readSource(address, principal)
      if (!read?.ok || !read.text) throw problem(422, 'source_unreadable', 'Slatebox could not read that page. Paste its text instead, or say what the course is about.')
      source = { text: String(read.text).slice(0, BUILD_LIMITS.documentText), address: read.address || address }
    }
    const id = newId()
    const input = { topic: wish, audience: words(audience, BUILD_LIMITS.audience), minutes: Number.isInteger(minutes) ? Math.max(5, Math.min(600, minutes)) : 30, ...(address && { url: address }), ...(doc && { documentChars: doc.length }), ...(slate && { slate: { shareId: slateId, title: slate.title, notes: slate.notes.length, children: slate.children.length, truncated: slate.truncated } }) }
    await claimDrafting(driveId ? `drive:${driveId}` : `user:${who.user._id}`, { _id: id, kind: 'outline', driveId, createdBy: who.user._id, input })
    let usage = null
    try {
      const asked = await ask(principal, outlineRequest({ topic: wish, audience: input.audience, minutes: input.minutes, source }),
        (answer) => cleanOutline(readToolInput(answer, ['modules', 'title']), { minutes: input.minutes, audience: input.audience }))
      usage = asked.usage
      let outline = asked.read
      // from a slate: each fact that cites a note keeps that note's id, so its exhibit points back at the real note
      if (slate) outline = { ...citeNoteFacts(outline, slate, appOrigin()).outline, from: { kind: 'slate', shareId: slateId, address: slate.address } }
      // (kept beside the outline, for the server alone: the slates made from it carry it)
      await suggestions.updateOne({ _id: id }, { $set: { status: 'proposed', outline, usage, ...(slate && { classCopy: strongest(slate.classCopy) }) } })
      return view(await suggestions.findOne({ _id: id }))
    } catch (error) {
      await failed(id, error, usage)
      throw asProblem(error)
    }
  }

  // ---- list and read ----------------------------------------------------------------------------
  async function list(principal, { projectId = null, suggestionId = null } = {}) {
    if (suggestionId) {
      const { row } = await load(principal, suggestionId)
      return { suggestions: [await toldTo(principal, row)] }
    }
    let selector
    let shut
    if (projectId) {
      const { drive } = await editorOf(principal, projectId)
      shut = await courses.shutFor(principal, drive)
      selector = { $or: [{ driveId: drive._id }, { 'applied.driveId': drive._id }] }
    } else {
      const who = await signedIn(principal)
      selector = { driveId: null, createdBy: who.user._id }
    }
    const rows = await suggestions.find({ ...selector, status: { $in: ['proposed', 'applied', 'undone', 'discarded'] } }, { sort: { created: -1 }, limit: BUILDER_LIMITS.history }).toArray()
    return { suggestions: rows.map((row) => view(row, now(), shut)) }
  }

  // ---- keep, discard, undo ----------------------------------------------------------------------
  async function claim(row, at) {
    const status = statusOf(row, at)
    if (status === 'expired') throw problem(409, 'suggestion_expired', 'This suggestion expired. Ask the agent again.')
    if (status === 'applying') throw problem(409, 'suggestion_busy', 'This suggestion is being kept right now.')
    if (status !== 'proposed') throw problem(409, 'suggestion_closed', 'This suggestion was already kept or discarded.')
    const claimed = await suggestions.updateOne({ _id: row._id, status: 'proposed' }, { $set: { status: 'applying', busy: { since: at } } })
    if (claimed && claimed.matchedCount === 0) throw problem(409, 'suggestion_closed', 'This suggestion was already kept or discarded.')
  }
  const release = (row) => suggestions.updateOne({ _id: row._id, status: 'applying' }, { $set: { status: 'proposed' }, $unset: { busy: '' } })

  async function discard(principal, suggestionId) {
    const { row } = await load(principal, suggestionId)
    const at = now()
    if (statusOf(row, at) !== 'proposed' && statusOf(row, at) !== 'expired') throw problem(409, 'suggestion_closed', 'This suggestion was already kept or discarded.')
    await suggestions.updateOne({ _id: row._id, status: 'proposed' }, { $set: { status: 'discarded', discardedAt: at, purgeAt: new Date(at.getTime() + 7 * DAY) } })
    return toldTo(principal, await suggestions.findOne({ _id: row._id }), at)
  }

  /** keep: 'all' or a list of refs (an outline's steps); a step draft is kept whole. An empty list discards it. */
  async function apply(principal, suggestionId, { keep = 'all' } = {}) {
    const access = await load(principal, suggestionId)
    const { row } = access
    if (Array.isArray(keep) && !keep.length) return discard(principal, suggestionId)
    const at = now()
    await claim(row, at)
    try {
      const applied = row.kind === 'outline' ? await applyOutline(principal, access, keep, at) : await applyStep(principal, access, at)
      await suggestions.updateOne({ _id: row._id }, { $set: { status: 'applied', applied, purgeAt: new Date(at.getTime() + 90 * DAY) }, $unset: { busy: '' } })
      return toldTo(principal, await suggestions.findOne({ _id: row._id }), at)
    } catch (error) {
      await release(row)
      throw asProblem(error)
    }
  }

  async function applyOutline(principal, { row, who }, keep, at) {
    const steps = keptSteps(row.outline, keep)
    if (!steps.length) throw problem(400, 'invalid_request', 'None of those steps is in this outline.')
    let driveId = row.driveId
    let driveCreated = false
    if (!driveId) {
      const made = await projectsCore.create(principal, { name: row.outline.title })
      driveId = made.projectId
      driveCreated = true
    }
    const drive = await projects.findOne({ _id: driveId })
    const prior = drive?.course ? structuredClone(drive.course) : null
    const priorBuild = await buildStore.findOne({ _id: driveId })
    const made = []
    // (an outline made from a slate before outlines kept it: unknown)
    const mark = row.classCopy ?? (row.outline.from?.kind === 'slate' ? 'unsure' : false)
    try {
      for (const step of steps) {
        const slate = await projectsCore.createSlate(principal, driveId, { name: step.title, source: 'learn-build', classChecked: true, ...(mark && { content: { classCopy: mark } }) })
        made.push({ ref: step.ref, slateId: slate.slateId, shareId: slate.shareId })
      }
      const { path, stepIds } = outlinePath(steps, Object.fromEntries(made.map((item) => [item.ref, item.slateId])), (prior?.path || []).map((step) => step.stepId))
      // a course with steps keeps its own title and badge; a new one (or one made a moment ago with no steps yet) takes
      // the outline's
      const fresh = { title: row.outline.title, summary: row.outline.summary, level: row.outline.level, minutes: row.outline.minutes, badge: { name: row.outline.badge.name, criteria: row.outline.badge.criteria, ...(row.outline.badge.alignment && { alignment: row.outline.badge.alignment }), ...(row.outline.badge.basedOn && { basedOn: row.outline.badge.basedOn }) }, ...(row.outline.language && { language: row.outline.language }), ...(row.outline.recertMonths && { recertMonths: row.outline.recertMonths }) }
      const course = prior?.path?.length ? { path: [...prior.path, ...path] } : { ...fresh, path: [...(prior?.path || []), ...path] }
      const out = await courses.setCourse(principal, { projectId: driveId, course, ...(prior && { rev: prior.rev ?? 0 }) })
      await writeBuild(driveId, (kept) => {
        for (const step of steps) kept[stepIds[step.ref]] = { goal: step.goal, facts: step.facts, ...(step.when && { when: step.when }), module: step.module, fromSuggestion: row._id }
        return kept
      })
      await record({ action: 'learn.course_changed', target: { type: 'project', id: driveId, name: out.course.title }, ...(drive?.orgId && { orgId: drive.orgId }), details: { projectId: driveId, count: steps.length, mode: 'outline kept' } })
      return {
        at, by: who.user._id, driveId, driveCreated, prior, priorBuild: priorBuild ? structuredClone(priorBuild.steps || {}) : null,
        courseRev: out.course.rev, problems: out.problems,
        steps: made.map((item) => ({ ...item, stepId: stepIds[item.ref] })),
      }
    } catch (error) {
      // nothing is left half made: the slates made for it, and the project when it was made for it
      for (const item of made) await slateIO.remove(principal, { _id: item.slateId, shareId: item.shareId }).catch(() => null)
      if (driveCreated) await removeEmptyDrive(principal, driveId).catch(() => null)
      if (error?.name === 'CourseError' || error?.code === 'slate_outside_project') throw problem(409, 'course_would_break', `That cannot be kept: ${error.message}`)
      throw error
    }
  }

  // The steps an undo takes out of the course, if the course is as the keep left it (then exactly what was there before),
  // or else only those steps (drill-ins under them come up a level), on the course's revision.
  async function takeStepsOut(driveId, applied, stepIds) {
    const drive = await projects.findOne({ _id: driveId })
    const course = drive?.course
    if (!course) return
    const gone = new Set(stepIds)
    let next
    if ('prior' in applied && course.rev === applied.courseRev) {
      next = applied.prior ? { ...structuredClone(applied.prior), rev: (course.rev || 0) + 1 } : null
    } else {
      const path = course.path.filter((step) => !gone.has(step.stepId)).map((step) => (step.parentStepId && gone.has(step.parentStepId) ? (({ parentStepId, ...rest }) => rest)(step) : step))
      next = !path.length && 'prior' in applied && !applied.prior ? null : { ...course, path, rev: (course.rev || 0) + 1 }
    }
    const result = next
      ? await projects.updateOne({ _id: driveId, 'course.rev': course.rev ?? 0 }, { $set: { course: next } })
      : await projects.updateOne({ _id: driveId, 'course.rev': course.rev ?? 0 }, { $unset: { course: '' } })
    if (!result.matchedCount) throw problem(409, 'stale', 'The course changed at the same moment. Undo again.')
  }

  // A project an outline's keep made goes with its undo only while it holds nothing (no folder, no slate, no course):
  // deleting a project deletes what is in it, so anything someone put there since keeps it.
  async function removeEmptyDrive(principal, driveId) {
    const drive = await projects.findOne({ _id: driveId })
    if (!drive || drive.course) return false
    if (await projects.countDocuments({ rootId: driveId, _id: { $ne: driveId } })) return false
    if (await slates.countDocuments({ projectId: driveId })) return false
    const out = await projectsCore.remove(principal, driveId)
    return Boolean(out?.deleted)
  }

  // A slate a keep made goes only while nobody has changed it since (its revision is still the one it was made or
  // written at); else it stays, named in left.
  async function removeMade(principal, items, left) {
    let removed = 0
    for (const item of items) {
      const slate = await slates.findOne({ _id: item.slateId })
      if (!slate) continue
      if ((slate.revision ?? 1) > (item.revision ?? 1)) { left.push({ shareId: item.shareId, code: 'changed_since' }); continue }
      try {
        await slateIO.remove(principal, slate)
        removed += 1
      } catch {
        left.push({ shareId: item.shareId, code: 'not_removed' })
      }
    }
    return removed
  }

  async function undo(principal, suggestionId) {
    const { row, who } = await load(principal, suggestionId)
    const at = now()
    if (row.status !== 'applied') throw problem(409, 'not_applied', 'Only a kept suggestion can be undone, once.')
    if (new Date(row.applied.at).getTime() + BUILDER_LIMITS.undoDays * DAY <= at.getTime()) throw problem(409, 'undo_expired', `A kept suggestion can be undone for ${BUILDER_LIMITS.undoDays} days.`)
    const claimed = await suggestions.updateOne({ _id: row._id, status: 'applied' }, { $set: { status: 'undoing' } })
    if (claimed && claimed.matchedCount === 0) throw problem(409, 'not_applied', 'Only a kept suggestion can be undone, once.')
    const left = []
    let removed = 0
    try {
      if (row.kind === 'outline') {
        const applied = row.applied
        await takeStepsOut(applied.driveId, applied, applied.steps.map((item) => item.stepId))
        removed = await removeMade(principal, applied.steps.map((item) => ({ ...item, revision: 1 })), left)
        // only the steps it added: what was kept for them before (none, unless a step of that id once was), never
        // what was kept since for the course's other steps
        await writeBuild(applied.driveId, (steps) => {
          for (const item of applied.steps) {
            if (applied.priorBuild && Object.hasOwn(applied.priorBuild, item.stepId)) steps[item.stepId] = applied.priorBuild[item.stepId]
            else delete steps[item.stepId]
          }
          return steps
        })
        if (applied.driveCreated) {
          const gone = await removeEmptyDrive(principal, applied.driveId).catch(() => false)
          if (!gone) left.push({ projectId: applied.driveId, code: 'project_kept' })
        }
      } else {
        ({ removed } = await undoStep(principal, row, left))
      }
    } catch (error) {
      await suggestions.updateOne({ _id: row._id, status: 'undoing' }, { $set: { status: 'applied' } })
      throw asProblem(error)
    }
    await suggestions.updateOne({ _id: row._id }, { $set: { status: 'undone', undone: { at, by: who.user._id, removed, left } } })
    return toldTo(principal, await suggestions.findOne({ _id: row._id }), at)
  }

  // ---- a step's draft ---------------------------------------------------------------------------
  // The facts a step's draft may use: a lesson's or overview's own (and the moments under it); a check's or exercise's,
  // every lesson's since the check before it.
  function factsFor(course, build, step) {
    const path = course.path || []
    const own = (id) => build.steps?.[id]?.facts || []
    if (step.kind === 'read' || step.kind === 'present') return [...own(step.stepId), ...path.filter((s) => s.parentStepId === step.stepId).flatMap((s) => own(s.stepId))]
    const at = path.indexOf(step)
    let from = 0
    for (let i = at - 1; i >= 0; i -= 1) if (path[i].kind === step.kind && !path[i].parentStepId) { from = i + 1; break }
    return path.slice(from, at).filter((s) => s.kind === 'read' || s.kind === 'present').flatMap((s) => own(s.stepId))
  }

  async function stepContext(principal, projectId, stepId) {
    const { who, drive } = await editorOf(principal, projectId)
    const course = drive.course
    if (!course) throw problem(404, 'no_course', 'This project is not a course yet. Ask the agent for an outline first.')
    const step = (course.path || []).find((item) => item.stepId === stepId)
    if (!step) throw problem(404, 'not_found', 'That step is not in this course.')
    const slate = await slates.findOne({ _id: step.slateId })
    if (!slate || (await courses.shutFor(principal, drive)).has(slate._id)) throw problem(409, 'course_would_break', 'That step\'s slate is not in this project any more. Put it back, or take the step out.')
    const build = await readBuild(drive._id)
    return { who, drive, course, step, slate, build }
  }

  function briefOf({ course, step, build, facts, slate }) {
    const mine = build.steps?.[step.stepId] || {}
    const at = course.path.indexOf(step)
    return {
      course: { title: course.title, summary: course.summary || '', level: course.level, audience: mine.audience || '' },
      step: {
        kind: step.kind, title: step.title || slate.options?.name || '', goal: mine.goal || '', ...(mine.when && { when: mine.when }),
        ...(step.exercise && { exercise: step.exercise }), n: at + 1, of: course.path.length,
        moments: course.path.filter((s) => s.parentStepId === step.stepId).map((s) => ({ title: s.title, ...(build.steps?.[s.stepId]?.when && { when: build.steps[s.stepId].when }) })),
      },
      facts: facts.map((fact) => ({ id: fact.id, text: fact.text, ...(fact.source && { source: fact.source }) })),
    }
  }

  async function draftWith(principal, ctx, { feedback = '', previous = null } = {}) {
    const { who, drive, step, slate } = ctx
    const facts = factsFor(ctx.course, ctx.build, step)
    if (step.kind === 'check' && !facts.some((fact) => fact.source)) {
      throw problem(422, 'no_facts', 'This check has no lesson facts with a source to ask about. Ask the agent for an outline with facts, or add sources to the lessons before it.')
    }
    const id = newId()
    await claimDrafting(`drive:${drive._id}`, { _id: id, kind: 'step', driveId: drive._id, createdBy: who.user._id, stepId: step.stepId, stepKind: step.kind, slateId: slate._id, shareId: slate.shareId, ...(previous && { revisedFrom: previous._id }) })
    let usage = null
    try {
      const asked = await ask(principal, stepRequest({ brief: briefOf({ ...ctx, facts }), draft: previous ? draftPreview(previous.stepKind, previous.draft) : null, feedback }), (answer) => {
        const draft = cleanStepDraft(step.kind, readToolInput(answer, ['notes', 'moments', 'questions', 'template', 'prompt', 'injects']), facts)
        if (step.kind !== 'check') return { draft, extra: {} }
        // built now, so a keep never fails on it: the board (no answers on it) and its answers, kept server-side
        const built = buildQuizBoard({ title: draft.title, mode: 'graded', questions: draft.questions.map(({ factId, ...q }) => q), by: 'Slatebox', at: now().toISOString() })
        return { draft, extra: { board: built.workshop, answers: built.keys } }
      })
      usage = asked.usage
      const { draft, extra } = asked.read
      // an earlier draft of the same step that nobody kept is put aside
      await suggestions.updateMany({ driveId: drive._id, kind: 'step', stepId: step.stepId, status: 'proposed' }, { $set: { status: 'discarded', discardedAt: now(), purgeAt: new Date(now().getTime() + 7 * DAY) } })
      await suggestions.updateOne({ _id: id }, { $set: { status: 'proposed', draft, ...extra, usage } })
      return view(await suggestions.findOne({ _id: id }))
    } catch (error) {
      await failed(id, error, usage)
      throw asProblem(error)
    }
  }

  async function draftStep(principal, { projectId, stepId }) {
    return draftWith(principal, await stepContext(principal, projectId, stepId))
  }

  /** revise_course_step: the step drafted again from its latest draft (kept or not), as the author asks. */
  async function revise(principal, { projectId, stepId, feedback }) {
    const wish = words(feedback, BUILD_LIMITS.feedback)
    if (!wish) throw problem(400, 'invalid_request', 'Say how the step should change.')
    const ctx = await stepContext(principal, projectId, stepId)
    const previous = (await suggestions.find({ driveId: ctx.drive._id, kind: 'step', stepId, status: { $in: ['proposed', 'applied', 'discarded'] } }, { sort: { created: -1 }, limit: 1 }).toArray())[0] || null
    return draftWith(principal, ctx, { feedback: wish, previous })
  }

  const linkTo = (shareId) => new URL(`/canvas/${shareId}`, appOrigin()).href

  // Child slates (drill-ins) for moments: each a slate of the project with its words, its trail parent the step's
  // slate, and a drill-in step under the step. → [{ stepId, slateId, shareId, title, when }]
  async function makeMoments(principal, ctx, moments, taken) {
    const out = []
    const mark = moments.length ? (await classCopyMark?.({ slateId: ctx.slate._id }))?.classCopy : false
    for (const [i, moment] of moments.entries()) {
      const made = await projectsCore.createSlate(principal, ctx.drive._id, { name: moment.title, source: 'learn-build', classChecked: true, ...(mark && { content: { classCopy: mark } }) })
      const child = await slates.findOne({ _id: made.slateId })
      let stepId = `${ctx.step.stepId}-m${i + 1}`.slice(0, 64)
      for (let n = 2; taken.has(stepId); n += 1) stepId = `${ctx.step.stepId}-m${i + 1}-${n}`.slice(0, 64)
      taken.add(stepId)
      const item = { stepId, slateId: made.slateId, shareId: made.shareId, title: moment.title, ...(moment.when && { when: moment.when }), revision: 1 }
      out.push(item)
      if (moment.text) {
        const saved = await slateIO.addNotes(principal, child, [{ text: moment.text }])
        item.revision = saved?.revision ?? item.revision
      }
      await slateIO.setParent(made.shareId, ctx.slate.shareId)
    }
    return out
  }

  async function applyStep(principal, { row, who, drive }, at) {
    const ctx = await stepContext(principal, drive._id, row.stepId)
    if (ctx.slate._id !== row.slateId) throw problem(409, 'course_would_break', 'That step now names another slate. Draft it again.')
    const snapshot = { nodes: structuredClone(ctx.slate.nodes || []), creative: ctx.slate.creative ? structuredClone(ctx.slate.creative) : null, revision: ctx.slate.revision ?? 0 }
    const draft = row.draft
    let children = []
    let keysPrior = null
    let buildPrior = null
    let revision = snapshot.revision
    const taken = new Set(ctx.course.path.map((step) => step.stepId))
    try {
      if (row.stepKind === 'read') {
        children = await makeMoments(principal, ctx, draft.moments || [], taken)
        const items = [
          ...draft.notes.map((note) => ({ text: note.text })),
          ...children.map((child) => ({ text: drillNoteText(child.title, child.when), link: linkTo(child.shareId) })),
        ]
        revision = (await slateIO.addNotes(principal, ctx.slate, items)).revision
      } else if (row.stepKind === 'present') {
        // each dated moment opens its own slate: the drill-ins already under the overview, in order, then new ones
        const existing = ctx.course.path.filter((step) => step.parentStepId === ctx.step.stepId)
        const shares = new Map((await slates.find({ _id: { $in: existing.map((step) => step.slateId) } }).toArray()).map((slate) => [slate._id, slate.shareId]))
        const linked = draft.moments.slice(0, existing.length).map((moment, i) => ({ ...moment, shareId: shares.get(existing[i].slateId) })).filter((moment) => moment.shareId)
        children = await makeMoments(principal, ctx, draft.moments.slice(existing.length), taken)
        const items = [...linked, ...children.map((child, i) => ({ ...draft.moments[existing.length + i], shareId: child.shareId }))]
          .map((moment) => ({ text: `${moment.text ? moment.text + '\n' : ''}${drillNoteText(moment.title, moment.when)}`, link: linkTo(moment.shareId) }))
        revision = (await slateIO.addNotes(principal, ctx.slate, items)).revision
        if (slateIO.present) await slateIO.present(principal, ctx.slate).catch(() => null)
      } else if (row.stepKind === 'check') {
        keysPrior = (await keys.boardKeys(ctx.slate._id, 'main')).keys
        revision = (await slateIO.setBoard(principal, ctx.slate, row.board)).revision
        await keys.set(ctx.slate._id, 'main', row.answers, { by: who.user._id })
      } else {
        const board = buildExerciseBoard(draft.template, { title: draft.title, roles: draft.roles, at: at.toISOString() })
        revision = (await slateIO.setBoard(principal, ctx.slate, board)).revision
        buildPrior = structuredClone(ctx.build.steps?.[ctx.step.stepId] || null)
        await writeBuild(drive._id, (steps) => ({ ...steps, [ctx.step.stepId]: { ...(steps[ctx.step.stepId] || {}), exercise: { template: draft.template, title: draft.title, prompt: draft.prompt, injects: draft.injects, roles: draft.roles } } }))
      }
      // the drill-ins join the course under the step (and the exercise's format follows its template), then the course
      // is checked: a path that would break is refused with a plain sentence
      // a lesson that is itself a drill-in keeps its moments as linked slates only: drill-ins go one level deep
      const inPath = !ctx.step.parentStepId
      for (const child of children) child.inPath = inPath
      const joining = inPath ? children : []
      let problems = []
      if (joining.length || (row.stepKind === 'exercise' && ctx.step.exercise?.format !== draft.template)) {
        const path = ctx.course.path.flatMap((step) => {
          const own = step.stepId === ctx.step.stepId && row.stepKind === 'exercise' ? { ...step, exercise: { ...(step.exercise || {}), format: draft.template } } : step
          if (step.stepId !== ctx.step.stepId) return [own]
          return [own, ...joining.map((child) => ({ stepId: child.stepId, kind: 'read', slateId: child.slateId, title: child.title, parentStepId: ctx.step.stepId }))]
        })
        // the new drill-ins sit after the step's own drill-ins
        const ordered = orderDrillIns(path, ctx.step.stepId)
        const out = await courses.updatePath(principal, { projectId: drive._id, path: ordered, rev: ctx.course.rev ?? 0 })
        problems = out.problems
        if (joining.length) {
          await writeBuild(drive._id, (steps) => {
            for (const child of joining) steps[child.stepId] = { goal: '', facts: [], ...(child.when && { when: child.when }) }
            return steps
          })
        }
      } else {
        problems = await courses.check(drive._id)
      }
      const fresh = await projects.findOne({ _id: drive._id })
      return {
        at, by: who.user._id, driveId: drive._id, slateId: ctx.slate._id, shareId: ctx.slate.shareId, revision, snapshot,
        children, keysPrior, buildPrior, courseRev: fresh?.course?.rev ?? null, problems,
      }
    } catch (error) {
      // a keep that stops part way leaves nothing half made: the slate as it was, the moments' slates gone
      await slateIO.restore(principal, (await slates.findOne({ _id: ctx.slate._id })) || ctx.slate, snapshot).catch(() => null)
      for (const child of children) await slateIO.remove(principal, { _id: child.slateId, shareId: child.shareId }).catch(() => null)
      if (keysPrior) await restoreKeys(ctx.slate._id, keysPrior, row.answers, who.user._id).catch(() => null)
      if (error?.name === 'CourseError') throw problem(409, 'course_would_break', `That cannot be kept: ${error.message}`)
      if (error?.code === 'board_cap') throw problem(409, 'slate_takes_no_board', `That cannot be kept on this slate: ${error.message} Put the step on a slate of its own.`)
      throw error
    }
  }

  async function restoreKeys(slateId, prior, added, by) {
    const back = {}
    for (const keyRef of Object.keys(added || {})) back[keyRef] = null
    for (const [keyRef, value] of Object.entries(prior || {})) back[keyRef] = value
    await keys.set(slateId, 'main', back, { by })
  }

  async function undoStep(principal, row, left) {
    const applied = row.applied
    const slate = await slates.findOne({ _id: applied.slateId })
    if (slate && (slate.revision ?? 0) !== applied.revision) {
      throw problem(409, 'changed_since', 'Someone changed this slate after the draft was kept, so undoing it would lose their work. Change it by hand instead.')
    }
    if (slate) await slateIO.restore(principal, slate, applied.snapshot)
    if (applied.keysPrior) await restoreKeys(applied.slateId, applied.keysPrior, row.answers, applied.by)
    const inPath = (applied.children || []).filter((child) => child.inPath !== false)
    if (inPath.length) await takeStepsOut(applied.driveId, { courseRev: -1 }, inPath.map((child) => child.stepId))
    const removed = await removeMade(principal, applied.children || [], left)
    if (row.stepKind === 'exercise' || (applied.children || []).length) {
      await writeBuild(applied.driveId, (steps) => {
        for (const child of applied.children || []) delete steps[child.stepId]
        if (row.stepKind === 'exercise') {
          if (applied.buildPrior) steps[row.stepId] = applied.buildPrior
          else delete steps[row.stepId]
        }
        return steps
      })
    }
    return { removed }
  }

  // ---- review -------------------------------------------------------------------------------------
  async function review(principal, { projectId }) {
    const { drive } = await editorOf(principal, projectId)
    if (!drive.course) throw problem(404, 'no_course', 'This project is not a course yet. Ask the agent for an outline first.')
    const course = drive.course
    const build = await readBuild(drive._id)
    const { slateFacts, keyFacts } = await courses.readFacts(drive)
    const shareOf = Object.fromEntries(Object.entries(slateFacts).map(([id, fact]) => [id, fact.shareId]))
    const links = {}
    const origin = appOrigin()
    for (const step of course.path.filter((item) => item.kind === 'present')) {
      const slate = await slates.findOne({ _id: step.slateId }, { projection: { 'nodes.options.link': 1 } })
      links[step.stepId] = (slate?.nodes || []).map((node) => slatePathOf(node?.options?.link, origin)).filter(Boolean).map((path) => path.split('/')[2].split(/[?#]/)[0])
    }
    const out = reviewCourse({ course, build, slateFacts, keyFacts, links, shareOf })
    return { projectId: drive._id, ok: out.ok, items: out.items, checkedAt: now().toISOString() }
  }

  /** The item a project course's slates are published under (options.learn.itemId: never a library item's id). */
  const courseItemOf = (driveId) => `project-${driveId}`

  /**
   * learn.build.slates: the course as slates. What the builder kept, compiled by the one course compiler and published
   * as real slates owned by the project's owner (a new version each time; the earlier ones stay as they were).
   * quick: the steps of its quick run, as the compiler picked them (course-quick.mjs; course-compile.mjs tour.quick).
   * → { projectId, version, root (share id), url, presentationId, slates, stops, quick, split, skipped, stats }
   */
  async function courseSlates(principal, { projectId }) {
    const { who, drive } = await editorOf(principal, projectId)
    if (!drive.course) throw problem(404, 'no_course', 'This project is not a course yet. Ask the agent for an outline first.')
    // the course slates open to anyone holding the address: the one sharing rule (sharing/sharing-refusal.mjs) asks
    // first. Last term's class opens to nobody new; a student account (Slatebox Classes) makes no links.
    const refusal = sharingRefusal({ user: who.user, board: { projectId: drive._id }, inArchive: isArchiveDrive(drive), kind: 'publicLink' })
    if (refusal) throw problem(refusal.status, refusal.code, refusal.message)
    if (!publisher) throw problem(501, 'not_available', 'Course slates are not available on this server.')
    const build = await readBuild(drive._id)
    // each step's kept draft: the latest applied one (its questions and answers stay on the server)
    const drafts = {}
    const rows = await suggestions.find({ driveId: drive._id, kind: 'step', status: 'applied' }, { sort: { created: -1 } }).toArray()
    for (const row of rows) if (row.stepId && !drafts[row.stepId] && row.draft) drafts[row.stepId] = row.draft
    const { entry, skipped } = buildCourseEntry({ projectId: drive._id, course: drive.course, build, drafts })
    if (!entry.steps.some((step) => step.kind !== 'check')) throw problem(409, 'course_not_ready', 'The course has no lesson to make into slates yet. Keep an outline and draft its lessons first.')
    let compiled
    try {
      compiled = compileCourse(scriptFromCourse(entry), { path: entry.steps })
    } catch (error) {
      throw problem(409, 'course_not_ready', `The course can't be made into slates yet: ${String(error?.message || error).replace(/^compileCourse:\s*/, '')}`)
    }
    const version = (Number(build.slates?.version) || 0) + 1
    const owner = { userId: drive.ownerId, ...(drive.orgId && { orgId: drive.orgId }) }
    const published = await publisher.publish({ compiled, itemId: courseItemOf(drive._id), version, owner, name: drive.course.title, readable: true, classCopy: await courseMark(drive.course) })
    const stats = { slates: compiled.stats.slates.map(({ key, notes, boards, steps }) => ({ key, notes, boards, steps })), split: compiled.stats.split }
    await buildStore.updateOne(
      { _id: drive._id },
      { $set: { slates: { version, at: now(), root: published.root, rootSlateId: published.rootSlateId, presentationId: published.presentationId, slates: published.slates, stops: compiled.tour.steps.length } } },
      { upsert: true },
    )
    await record({ action: 'learn.course_changed', target: { type: 'project', id: drive._id, name: drive.course.title }, ...(drive.orgId && { orgId: drive.orgId }), details: { projectId: drive._id, mode: 'course slates', revision: version } })
    return {
      projectId: drive._id, version, root: published.root, url: linkTo(published.root), presentationId: published.presentationId,
      slates: Object.keys(published.slates).length, stops: compiled.tour.steps.length, quick: [...(compiled.tour.quick || [])], split: compiled.stats.split !== 'none', skipped, stats,
    }
  }

  /** What the course's build record keeps for an exercise step (its injects stay here until a session reveals them). */
  async function exerciseOf(driveId, stepId) {
    return (await readBuild(driveId)).steps?.[stepId]?.exercise || null
  }

  /** What the course's slates carry: what its steps' slates do. */
  async function courseMark(course) {
    let mark = false
    for (const step of course.path || []) if (step.slateId) mark = strongest(mark, (await classCopyMark?.({ slateId: step.slateId }))?.classCopy)
    return mark
  }

  /** The project a suggestion is for, for somebody who may keep it: { projectId }, null in none yet. */
  const projectOf = async (principal, suggestionId) => {
    const { drive } = await load(principal, suggestionId)
    return drive ? { projectId: drive._id } : null
  }

  return Object.freeze({ propose, list, projectOf, apply, discard, undo, draftStep, revise, review, slates: courseSlates, exerciseOf, factsFor, view })
}

// Drill-ins come right after their parent, the ones already there first (path order otherwise kept).
function orderDrillIns(path, parentStepId) {
  const at = path.findIndex((step) => step.stepId === parentStepId)
  if (at < 0) return path
  const kids = path.filter((step) => step.parentStepId === parentStepId)
  const rest = path.filter((step) => step.parentStepId !== parentStepId)
  const index = rest.findIndex((step) => step.stepId === parentStepId)
  return [...rest.slice(0, index + 1), ...kids, ...rest.slice(index + 1)]
}
