// The courses Slatebox puts in the library (imports/api/common/learn/library-courses), and what Preview and Start
// course do with one. No Meteor.
//
//   coursePackContent(entry)   → { content, secrets }: what the library publishes (kind course: the course record
//                                and each step's slate, drawn by the engine's own applier, the overview's deck) and
//                                what it never does (each check's answers, each exercise's injects)
//   seedCoursePack(deps)       publish or refresh them at every start: builtin-course-<slug>, a version only when the
//                              content, its answers or its compiled slates changed; the answers by version in their own
//                              store. A course with a guided script is also compiled (course-compile.mjs) and each new
//                              version published as REAL slates (course-publish.mjs: options.learn and options.up, the
//                              tour as the root slate's presentation, each board's answers in the key store). The
//                              version names its slates (version.compiled), so an enrollment pinned to its version
//                              keeps playing them while a newer version gets slates of its own.
//   createCourseStarter(deps)  library.fork for a course ("Copy this course to edit it"; taking a course enrolls instead:
//                              enrollments.mjs): preview (the path, nothing made) and start (a project of the
//                              person's own with every step's slate, the answers in the key store, the drill-in
//                              links and trail, the overview's deck, the facts for the review, the course published)
//
// A library version is read by everyone (library.get, the gallery, exports), so it holds no answer and no inject: the
// answers sit in the secrets store and reach the key store of the person who starts the course, where only the
// course's editors read them.
import { itemMark } from '../classroom/class-mark.mjs'
import { tabletopEntry } from './team-tabletops.mjs'
import { createHash } from 'node:crypto'
import { BUILTIN_AUTHOR, LIBRARY_LICENSE } from '../../imports/api/common/library-model.mjs'
import { LIBRARY_COURSES, LIBRARY_COURSE_CATALOG, WALKED_LIBRARY_VERSIONS } from '../../imports/api/common/learn/library-courses/index.mjs'
import { buildQuizBoard } from '../../imports/api/common/learn/quiz.mjs'
import { buildExerciseBoard } from '../../imports/api/common/learn/exercises.mjs'
import { cleanCourse } from '../../imports/api/common/learn/course-model.mjs'
import { compileCourse } from '../../imports/api/common/learn/course-compile.mjs'
import { GROUP_TYPES, scriptFromCourse, splitScript, validateScript } from '../../imports/api/common/learn/course-script.mjs'
import { groupMembers } from '../../imports/api/common/learn/course-stations.mjs'
import { poolProblems } from './check-guide.mjs'
import { DRAFT_NOTE, DRILL_NOTE_STYLE, drillNoteText } from '../../imports/api/common/learn/course-build.mjs'
import { checkSize, contentHash } from '../library/snapshot.mjs'
import { previewOf } from '../library/core.mjs'
import { insertOnce, insertVersionOnce, versionToWrite } from '../library/seed-insert.mjs'
import { courseSlateId } from './course-publish.mjs'
import { storedSlateLayout } from '../methods/presentationLayout.mjs'
import { sanitizeLayout } from '../methods/presentationRequest.mjs'
import { deckRecord } from '../methods/presentationDeck.mjs'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { chapterDirection, chapterViewpoints, exhibitOperations, factNoteText, overviewOperations, sourceLabel, withInsets } from './course-exhibits.mjs'
import 'slateboxjs/workshops/behaviour'
import { validateWorkshop } from 'slateboxjs/workshops/model'

const SYSTEM = { kind: 'system', userId: null, name: 'Slatebox' }
export const COURSE_PACK_PREFIX = 'builtin-course-'

/**
 * Whether a drive is one of Slatebox's own library courses, which Slatebox issues the certificates of (issuer
 * "Slatebox", its LinkedIn page). Only a server-side flag says so: drive.libraryCourse { itemId }, outside the course
 * record (learn.setCourse writes drive.course from what an editor sends; drive.libraryCourse is written by no action,
 * and projects take no writes from a browser), naming a course of this pack whose library item is still the built-in
 * one (origin builtin, kind course). Never the course's title, badge or content: anyone can type "Slatebox" there.
 * Start course (createCourseStarter below) never sets it: a started copy is its copier's course, and its certificates
 * name the copier (or their team).
 *   items  the library items collection (findOne)
 */
export async function isLibraryCourseDrive(drive, { items }) {
  const itemId = drive?.libraryCourse?.itemId
  if (typeof itemId !== 'string' || !itemId.startsWith(COURSE_PACK_PREFIX)) return false
  if (!LIBRARY_COURSES.some((entry) => COURSE_PACK_PREFIX + entry.slug === itemId)) return false
  return Boolean(await items.findOne({ _id: itemId, origin: 'builtin', kind: 'course' }))
}
const fail = (status, code, message, details) => Object.assign(new Error(message), { status, code, ...(details && { details }) })
const BOARD_AT = Object.freeze({ x: 40, y: 40 })
const BELOW_NOTE = Object.freeze({ x: 40, y: 260 })

export { factNoteText, sourceLabel }

const note = (id, text, { x, y, width = DRAFT_NOTE.width, height = DRAFT_NOTE.height, style = null }) => ({
  kind: 'add_nodes', count: 1, ids: [id], shape: 'rectangle', text, x: Math.round(x), y: Math.round(y), width, height, ...(style && { style }),
})

/** Notes in rows of three (as a kept agent draft lays them out): [{ text, style? }]. */
function gridOperations(stepId, items, origin = { x: 200, y: 200 }) {
  const { width, height, gap, columns } = DRAFT_NOTE
  return items.map((item, i) => note(`${stepId}-${i + 1}`, item.text, {
    x: origin.x + (i % columns) * (width + gap), y: origin.y + Math.floor(i / columns) * (height + gap), style: item.style,
  }))
}

const draw = (title, operations) => applyPlanToJSON({ options: { name: title, description: '' }, nodes: [] }, { message: 'Slatebox', operations }, { userMessage: 'Slatebox', requireMatches: true }).slate
// a drawn exhibit or timeline: its notes in plans of at most 50 (the engine's operationsPerPlan), on the era's color
function drawMany(title, operations, background) {
  let slate = { options: { name: title, description: '' }, nodes: [] }
  const all = [...operations, { kind: 'update_slate', changes: { background: { color: background } } }]
  for (let i = 0; i < all.length; i += 50) slate = applyPlanToJSON(slate, { message: 'Slatebox: the course exhibit on its era background', operations: all.slice(i, i + 50) }, { userMessage: 'Slatebox draws the course exhibit on its era background', requireMatches: true }).slate
  return slate
}

/** A step's drill-ins: the read steps under it, in path order. */
const childrenOf = (entry, stepId) => entry.steps.filter((step) => step.parentStepId === stepId)

function readSlate(entry, step) {
  const kids = childrenOf(entry, step.stepId)
  const items = [
    ...(step.notes || []).map((text) => ({ text })),
    ...(step.facts || []).map((fact) => ({ text: factNoteText(fact), style: { link: fact.source } })),
    ...(step.after || []).map((text) => ({ text })),
    ...kids.map((kid) => ({ text: drillNoteText(kid.title, kid.when), style: { ...DRILL_NOTE_STYLE }, drill: kid.stepId })),
  ]
  const operations = gridOperations(step.stepId, items)
  const drills = Object.fromEntries(items.map((item, i) => [item.drill, operations[i].ids[0]]).filter(([kid]) => kid).map(([kid, id]) => [id, kid]))
  return { slate: draw(step.title, operations), drills }
}

// The overview: its words across the top, a column per era (its heading, then each moment as a "›" note that opens
// the moment's slate), and its closing words under the columns.
function overviewSlate(entry, step) {
  const { width, height, gap } = DRAFT_NOTE
  const kids = childrenOf(entry, step.stepId)
  const operations = [note(`${step.stepId}-intro`, step.intro, { x: 200, y: 40, width: width * 3 + gap * 2, height: 110 })]
  const drills = {}
  let bottom = 0
  step.eras.forEach((era, col) => {
    const x = 200 + col * (width + gap)
    operations.push(note(`${step.stepId}-${era.id}`, era.heading, { x, y: 190, height: 80 }))
    kids.filter((kid) => kid.era === era.id).forEach((kid, row) => {
      const id = `${step.stepId}-${kid.stepId}`
      const y = 310 + row * (height + gap)
      operations.push(note(id, `${kid.short}\n${drillNoteText(kid.title, kid.when)}`, { x, y, style: { ...DRILL_NOTE_STYLE } }))
      drills[id] = kid.stepId
      bottom = Math.max(bottom, y + height)
    })
  })
  operations.push(note(`${step.stepId}-closing`, step.closing, { x: 200, y: bottom + gap, width: width * 3 + gap * 2, height: 90 }))
  return { slate: draw(step.title, operations), drills }
}

// A slate holding a board as its first board (as the library stores one), with optional notes above it.
function boardSlate(title, workshop, nodes = [], at = BOARD_AT) {
  const board = validateWorkshop(structuredClone(workshop))
  // (a lesson's board is drawn in the lesson's own look, never the studio look componentSet marks a new board with)
  return { options: { name: title, description: '', workshopOrigin: { x: at.x, y: at.y } }, nodes, nativeCanvasDrawing: true, creative: { revision: 0, model: { version: 1, kind: 'workshop', workshop: board } } }
}

// The deck Present plays for the overview, made without an agent: the app's own composer over the slate's notes.
function overviewDeck(title, slate, direction = null) {
  const { layout } = sanitizeLayout(storedSlateLayout(slate))
  const made = deckRecord({ layout, direction, name: title, scenes: [] })
  return { name: title, description: '', showNarrative: false, viewpoints: made.viewpoints, direction: made.direction, style: made.style, presentationData: layout }
}

const pathStep = (step) => ({
  stepId: step.stepId, kind: step.kind, title: step.title,
  ...(step.parentStepId && { parentStepId: step.parentStepId }),
  ...(step.required === false && { required: false }),
  ...(step.kind === 'check' && step.passMark !== undefined && { passMark: step.passMark }),
  ...(step.kind === 'exercise' && { exercise: { format: step.exercise.template, minPeople: step.exercise.minPeople ?? 2, mode: step.exercise.mode || 'live' } }),
})

// A course with a guided script (course v2) draws its moments as exhibits and its overview as a timeline in era bands.
function exhibitSlate(entry, step) {
  const script = entry.script
  const exhibits = script.steps.filter((s) => s.kind === 'exhibit')
  const exhibit = exhibits.find((s) => s.pathStepId === step.stepId)
  const era = script.eras.find((e) => e.id === exhibit.era)
  const videos = script.steps.filter((s) => s.kind === 'video' && s.slateRef === step.stepId)
  const { operations, insets } = exhibitOperations(step, exhibit, { era, index: exhibits.indexOf(exhibit) + 1, total: exhibits.length, videos })
  return { slate: withInsets(drawMany(step.title, operations, era.palette.bg), insets) }
}

/** The eras that hold moments (the opening era frames the course, not the timeline). */
const momentEras = (script) => script.eras.filter((era) => script.steps.some((s) => s.kind === 'exhibit' && s.era === era.id))

function timelineSlate(entry, step) {
  const { operations, insets, drills, chapters } = overviewOperations(entry, step, entry.script)
  const slate = withInsets(drawMany(step.title, operations, momentEras(entry.script)[0].palette.bg), insets)
  return { slate, drills, chapters }
}

/** The script as published: each chapter's deck viewpoints filled in from the deck that plays it. */
function scriptWithDeck(script, viewpoints) {
  // a chapter names its deck chapter (s.deck.chapter); one without (or with no such chapter in the deck) plays as is
  return { ...script, steps: script.steps.map((s) => (s.kind === 'chapter' && s.deck?.chapter && viewpoints[s.deck.chapter] ? { ...s, deck: { ...s.deck, viewpoints: [viewpoints[s.deck.chapter]] } } : s)) }
}

/** An entry's library content and its secrets. Throws when the course would not pass its own checks. */
export function coursePackContent(entry) {
  const steps = {}
  const secrets = { keys: {}, exercises: {} }
  let chapterAt = null
  for (const step of entry.steps) {
    const own = { ...(step.when && { when: step.when }), ...(step.facts?.length && { facts: step.facts.map(({ id, text, source }) => ({ id, text, source })) }) }
    if (step.kind === 'read' && entry.script?.steps?.some((s) => s.kind === 'exhibit' && s.pathStepId === step.stepId)) {
      Object.assign(own, exhibitSlate(entry, step))
    } else if (step.kind === 'read') {
      Object.assign(own, readSlate(entry, step))
    } else if (step.kind === 'present' && entry.script) {
      const { slate, drills, chapters } = timelineSlate(entry, step)
      Object.assign(own, { slate, drills })
      own.deck = overviewDeck(step.title, slate, chapterDirection(entry.script, chapters))
      chapterAt = chapterViewpoints(own.deck.viewpoints, chapters)
    } else if (step.kind === 'present') {
      Object.assign(own, overviewSlate(entry, step))
      own.deck = overviewDeck(step.title, own.slate)
    } else if (step.kind === 'check') {
      // a check's classic questions make its board and its keys, as always; a round 2 question (a timeline, an estimate,
      // a ranking, a tree, a pipeline: course-script.mjs GROUP_TYPES) is answered on a board of its own on the course
      // slate (a check group), and its keys are kept here by its place in the check: secrets.groups[stepId]
      const pool = step.questions.flatMap((q, i) => poolProblems(q, `${step.title}, question ${i + 1}`))
      if (pool.length) throw fail(500, 'invalid_course_script', `The ${entry.slug} course has problems: ${pool.join(' ')}`, { problems: pool.map((message) => ({ message })) })
      const classic = step.questions.filter((q) => !Object.hasOwn(GROUP_TYPES, String(q?.type)))
      if (classic.length) {
        const { workshop, keys } = buildQuizBoard({ title: step.title, mode: 'graded', questions: classic.map(({ factId: _f, ...question }) => question) })
        own.slate = boardSlate(step.title, workshop)
        secrets.keys[step.stepId] = keys
      }
      if (classic.length !== step.questions.length) {
        const members = groupMembers({ id: step.stepId, kind: 'eraCheck', title: step.title, questions: step.questions }, new Map())
        ;(secrets.groups ||= {})[step.stepId] = members.flatMap(({ step: m, build }, index) => {
          if (!Object.hasOwn(GROUP_TYPES, String(step.questions[index]?.type))) return []
          const built = build({})
          return [{ index, kind: m.kind, keys: built.keys, ...(built.release && { release: built.release }) }]
        })
      }
    } else {
      const { template, title, prompt, roles = [], injects = [] } = step.exercise
      const board = buildExerciseBoard(template, { title, roles })
      own.slate = boardSlate(step.title, board, draw(step.title, [note(`${step.stepId}-prompt`, prompt, { x: 40, y: 40, width: 700, height: 160 })]).nodes, BELOW_NOTE)
      secrets.exercises[step.stepId] = { ...(step.exercise.teamDrill && { teamDrill: true }), template, title, prompt, roles: [...roles], injects: injects.map((text, i) => ({ id: `i${i + 1}`, text })) }
    }
    if (own.drills && !Object.keys(own.drills).length) delete own.drills
    steps[step.stepId] = own
  }
  // the record as the course's own check reads it (each step's slate stands in by its stepId)
  const course = cleanCourse({ ...entry.course, path: entry.steps.map((step) => ({ ...pathStep(step), slateId: step.stepId })) })
  const record = {
    title: course.title, summary: course.summary, level: course.level, minutes: course.minutes, completion: { passMark: course.completion.passMark },
    badge: course.badge, recertMonths: course.recertMonths, path: entry.steps.map(pathStep),
  }
  const cover = entry.steps.find((step) => step.kind === 'present') || entry.steps[0]
  // what the guided course player plays (course-script.mjs): the entry's own script, else one made from the course;
  // its predict and check answers sit with the quiz keys, never in the version
  const played = entry.script ? scriptWithDeck(entry.script, chapterAt || {}) : scriptFromCourse(entry)
  for (const step of played.steps || []) if (step.kind === 'eraCheck' && Array.isArray(step.questions)) {
    const pool = step.questions.flatMap((q, n) => poolProblems(q, `${step.title}, question ${n + 1}`))
    if (pool.length) throw fail(500, 'invalid_course_script', `The ${entry.slug} course script has problems: ${pool.join(' ')}`, { problems: pool.map((message) => ({ message })) })
  }
  const checked = validateScript(played, record)
  if (!checked.ok) throw fail(500, 'invalid_course_script', `The ${entry.slug} course script has problems: ${checked.problems.map((p) => p.message).join(' ')}`, { problems: checked.problems })
  const split = splitScript(played)
  secrets.script = split.secrets
  // course slates are read-only to learners: the player shows them and Explore opens them view-only; Copy course edits
  return { content: { kind: 'course', course: record, steps, slate: steps[cover.stepId].slate, script: split.script, readOnly: true }, secrets }
}

// A course with no compiled slates hashes exactly as it always has (its version stays the one it was published as).
function versionHash(content, secrets, compiled = null) {
  const hash = createHash('sha256').update(contentHash(content)).update(JSON.stringify(secrets))
  if (compiled) hash.update(JSON.stringify(compiled))
  return hash.digest('hex')
}

/**
 * The course compiled to slates (a course IS a slate): its own guided script, else the script made from its course
 * (scriptFromCourse), the same script the version plays. Every course plays as slates; there is no other player.
 */
export const compiledCourse = (entry) => compileCourse(entry.script || scriptFromCourse(entry), { path: entry.steps, ...(WALKED.has(entry) && { callouts: true }) })
/** The walked library versions (what production seeded until the 2026-12-06 flip): compiled as they walked, callouts and all, byte for byte. */
const WALKED = new Set(Object.values(WALKED_LIBRARY_VERSIONS))

/** What a version records of its published slates (no answer): which slate each key is, its root, its tour. */
export const compiledRecord = (compiled, published) => ({
  v: compiled.v, root: published.root, rootSlateId: published.rootSlateId, presentationId: published.presentationId, slates: published.slates,
  split: compiled.stats.split, stops: compiled.tour.steps.length,
})

/**
 * Seed or refresh the library's courses. → { created, updated, unchanged, unpublished, skipped } (ids) and failed
 * ([{ id, message }]: a course that could not be refreshed this time, left as it was). With a publisher it also gives
 * whole: { have, want, broken } — of the `want` courses this seed is responsible for (not the skipped ones), `have`
 * end with a published record whose slates and tour resolve (publisher.problemsOf); broken lists the others' ids.
 * server/startup.js prints it as "[library] courses whole have/want", which the ship's seed check reads.
 * deps: items, versions, events, secrets (collections), newId, now (ms), courses (defaults to LIBRARY_COURSES),
 * publisher (course-publish.mjs createCoursePublisher: a compiled course's version is published as real slates; without
 * one, versions name no slates).
 */
export async function seedCoursePack({ items, versions, events, secrets, newId, now = Date.now, courses = LIBRARY_COURSES, publisher = null }) {
  const report = { created: [], updated: [], unchanged: [], unpublished: [], skipped: [], failed: [], repaired: [] }
  const at = () => new Date(now())
  const ids = new Set()
  // courses whose published record was just checked whole (the repair check below): the verdict need not read them again
  const checkedWhole = new Set()
  for (const [index, entry] of courses.entries()) {
    const _id = COURSE_PACK_PREFIX + entry.slug
    ids.add(_id)
    // one course that cannot be compiled or published (its script, the key store, a slate write) is reported and left
    // as it was; the other courses, and the unpublish pass below, still run
    try {
      const { content, secrets: hidden } = coursePackContent(entry)
      const sizeBytes = checkSize(content)
      // compiled only where it is published as slates (the app always is; a seed without a publisher hashes as before)
      const compiled = publisher ? compiledCourse(entry) : null
      const hash = versionHash(content, hidden, compiled)
      const meta = { title: entry.title, summary: entry.summary, description: entry.description, synonyms: [] }
      const fields = {
        kind: 'course', origin: 'builtin', slug: entry.slug, title: entry.title, summary: entry.summary, description: entry.description, synonyms: [],
        categoryLocked: false, authorId: null, authorName: BUILTIN_AUTHOR, status: 'published', reviewStatus: null,
        license: LIBRARY_LICENSE, catalogOrder: index, preview: previewOf(content),
      }
      // its place in the public course catalog (topic and tags), kept on the item beside what the catalog counts
      const catalog = LIBRARY_COURSE_CATALOG[entry.slug] || null
      const catalogSet = catalog ? { 'course.topic': catalog.topic, 'course.tags': [...catalog.tags] } : {}
      // a slug is unique: one another item already holds is left to it
      const holder = await items.findOne({ slug: entry.slug })
      if (holder && holder._id !== _id) {
        report.skipped.push(_id)
        continue
      }
      const existing = await items.findOne({ _id })
      const current = existing?.publishedVersion ? await versions.findOne({ itemId: _id, n: existing.publishedVersion }) : null
      // A published version whose slates no longer match its record (servers seeding side by side, 2026-12-08) is
      // published again, the same version: its slates, sharing, answers and tour made afresh, and the record rewritten.
      if (publisher && compiled && current?.compiled && current.contentHash === hash && existing.publishedVersion === current.n) {
        const problems = await publisher.problemsOf(current.compiled, { itemId: _id, version: current.n })
        if (!problems.length) checkedWhole.add(_id)
        if (problems.length) {
          const recorded = Object.values(current.compiled.slates || {}).map((ref) => ref.slateId)
          const ours = compiled.slates.map((slate) => courseSlateId(_id, current.n, slate.key))
          await publisher.removeSlates([...new Set([...recorded, ...ours])])
          const published = await publisher.publish({ compiled, itemId: _id, version: current.n, owner: null, name: entry.title })
          await versions.updateOne({ _id: current._id }, { $set: { compiled: compiledRecord(compiled, published) } })
          report.repaired.push({ id: _id, problems })
        }
      }
      const sameCatalog = !catalog || (existing?.course?.topic === catalog.topic && JSON.stringify(existing?.course?.tags || []) === JSON.stringify(catalog.tags))
      if (existing && current?.contentHash === hash && existing.status === 'published' && sameCatalog &&
        ['title', 'summary', 'description'].every((field) => existing[field] === meta[field])) {
        report.unchanged.push(_id)
        continue
      }
      const n = current?.contentHash === hash ? existing.publishedVersion : await versionToWrite({ items, versions, existing: existing ?? { _id }, current, hash })
      let wrote = false
      // a new version, or a published one that was never written (current is null)
      const write = !current || n !== existing.publishedVersion
      if (write) {
        // the answers first: a version is never published before its answers are kept (its slates' answers go to the key
        // store with the slates; what a learner is given once they answer stays here)
        await secrets.updateOne({ _id: `${_id}:${n}` }, { $set: { itemId: _id, n, ...structuredClone(hidden), ...(compiled && { releases: structuredClone(compiled.releases) }), updatedAt: at() } }, { upsert: true })
        // then its slates: a built-in course is Slatebox's, so nobody edits them (a change is a new version)
        const published = compiled && publisher ? await publisher.publish({ compiled, itemId: _id, version: n, owner: null, name: entry.title }) : null
        wrote = await insertVersionOnce(versions, {
          _id: `${_id}:${n}`, itemId: _id, n, source: 'builtin', createdAt: at(), createdBy: null, meta, content, contentHash: hash, sizeBytes,
          ...(published && { compiled: compiledRecord(compiled, published) }),
        })
      }
      if (!existing) {
        if (!(await insertOnce(items, { _id, ...fields, ...(catalog && { course: { topic: catalog.topic, tags: [...catalog.tags] } }), provenance: {}, versionCount: n, publishedVersion: n, publishedAt: at(), counts: { copies: 0, adds: 0, branches: 0 }, popularity: 0, createdAt: at(), updatedAt: at() }))) {
          // another server made it first (it seeds this course): nothing more to do here
          report.unchanged.push(_id)
          continue
        }
        await events.insertOne({ _id: newId(), itemId: _id, at: at(), actor: SYSTEM, type: 'created', version: n })
        report.created.push(_id)
        continue
      }
      const set = { ...fields, ...catalogSet, updatedAt: at() }
      if (write) {
        Object.assign(set, { versionCount: n, publishedVersion: n, publishedAt: existing.publishedAt ?? at() })
        if (wrote) await events.insertOne({ _id: newId(), itemId: _id, at: at(), actor: SYSTEM, type: 'approved', version: n, message: 'Updated with Slatebox.' })
      }
      await items.updateOne({ _id }, { $set: set })
      // published again: its slates (every version's) are read by anyone holding their address again
      if (publisher && existing.status !== 'published') await publisher.setReadable(_id, true)
      report.updated.push(_id)
    } catch (error) {
      report.failed.push({ id: _id, message: String(error?.message || error).slice(0, 300) })
    }
  }
  const stale = await items.find({ origin: 'builtin', kind: 'course', status: 'published' }).toArray()
  for (const item of stale) {
    if (ids.has(item._id)) continue
    await items.updateOne({ _id: item._id }, { $set: { status: 'unpublished', updatedAt: at() } })
    // an unpublished course's slates go private: nobody but its owner reads them (enrollments keep their answers)
    if (publisher) await publisher.setReadable(item._id, false)
    await events.insertOne({ _id: newId(), itemId: item._id, at: at(), actor: SYSTEM, type: 'unpublished', message: 'No longer part of Slatebox.' })
    report.unpublished.push(item._id)
  }
  if (publisher) report.whole = await wholeCourses({ items, versions, publisher, ids: [...ids].filter((id) => !report.skipped.includes(id)), checkedWhole })
  return report
}

/**
 * The verdict after a seed: each course's published record read back (its slates stored on the share ids it names, its
 * tour on the root). A course with no published compiled record, or one that cannot be read, is broken; one that
 * failed to refresh is judged by the record it was left with ("courses not refreshed" reports the failure). → { have, want, broken }
 */
async function wholeCourses({ items, versions, publisher, ids, checkedWhole }) {
  const broken = []
  for (const _id of ids) {
    if (checkedWhole.has(_id)) continue
    try {
      const item = await items.findOne({ _id })
      const version = item?.publishedVersion ? await versions.findOne({ itemId: _id, n: item.publishedVersion }) : null
      if (item?.status !== 'published' || (await publisher.problemsOf(version?.compiled, { itemId: _id, version: version?.n })).length) broken.push(_id)
    } catch {
      broken.push(_id)
    }
  }
  return { have: ids.length - broken.length, want: ids.length, broken }
}

/** What Preview tells about a course: its record and path, nothing made. */
export const coursePreview = (content) => {
  const { course } = content
  return {
    title: course.title, summary: course.summary, level: course.level, minutes: course.minutes, badge: course.badge, recertMonths: course.recertMonths,
    path: course.path.map((step) => ({ stepId: step.stepId, kind: step.kind, title: step.title, ...(step.parentStepId && { parentStepId: step.parentStepId }), ...(step.required === false && { required: false }) })),
  }
}

/**
 * library.fork for a course.
 *   projectsCore     caller, create (a project), createSlate (with content), remove
 *   courses          server/learn/courses.mjs (setCourse, publish)
 *   keys             the key store; buildStore  the learnBuild collection; secrets  the course pack's answers
 *   slateIO          server/learn/slate-io.mjs (linkNotes, setParent, remove)
 *   copyPresentation (deck, { shareId, sourceShareId, user, now })  the overview's deck as the person's own
 *   loadUser(userId) → the user as copyPresentation takes it
 */
export function createCourseStarter({ projectsCore, courses, keys, buildStore, secrets, slateIO, copyPresentation = null, loadUser, appOrigin = () => '', now = () => Date.now() }) {
  const linkTo = (shareId) => new URL(`/canvas/${shareId}`, appOrigin()).href

  async function start(principal, { item, version, name, tabletop }) {
    if (!principal?.userId || principal.kind === 'guest') throw fail(403, 'sign_in_to_use', 'Sign up to copy this course and edit it. You can take the course without an account.')
    // starting one makes a project: an agent's token needs projects:write too (library.fork itself asks only slates:write)
    if (principal.kind === 'agent' && !principal.scopes?.includes('projects:write'))
      throw fail(403, 'insufficient_scope', 'Starting a course makes a project. This access token needs the projects:write scope.', { requiredScope: 'projects:write' })
    const who = await projectsCore.caller(principal)
    if (who.user?.isAnonymous) throw fail(403, 'sign_in_to_use', 'Sign up to copy this course and edit it. You can take the course without an account.')
    const drill = tabletop ? coursePackContent(tabletopEntry(item, tabletop)) : null
    const content = drill?.content || version.content
    const hidden = drill?.secrets || await secrets.findOne({ _id: `${item._id}:${version.n}` })
    if (content?.kind !== 'course' || !hidden) throw fail(409, 'course_unavailable', 'This course can’t be started just now. Try again in a moment.')
    const origin = { itemId: item._id, version: version.n, kind: 'course', title: drill ? content.course.title : item.title, ...(item.authorName && { authorName: item.authorName }) }
    const made = await projectsCore.create(principal, { name: (name || content.course.title).slice(0, 120) })
    const projectId = made.projectId
    const slates = {}
    try {
      const ofClass = await itemMark(item)
      for (const step of content.course.path) {
        const own = content.steps[step.stepId]
        const slate = structuredClone(own.slate)
        slate.options = { ...slate.options, name: step.title }
        const out = await projectsCore.createSlate(principal, projectId, { name: step.title, source: 'library', classChecked: true, content: { ...slate, libraryOrigin: origin, ...(ofClass && { classCopy: ofClass }) } })
        slates[step.stepId] = { _id: out.slateId, shareId: out.shareId, revision: out.revision, projectId }
      }
      for (const step of content.course.path) {
        const own = content.steps[step.stepId]
        const slate = slates[step.stepId]
        if (own.drills) await slateIO.linkNotes(principal, slate, Object.fromEntries(Object.entries(own.drills).map(([nodeId, kid]) => [nodeId, linkTo(slates[kid].shareId)])))
        if (step.parentStepId) await slateIO.setParent(slate.shareId, slates[step.parentStepId].shareId)
        if (hidden.keys?.[step.stepId]) await keys.set(slate._id, 'main', hidden.keys[step.stepId], { by: principal.userId })
        if (own.deck && copyPresentation) {
          const user = await loadUser(principal.userId)
          await copyPresentation({ ...structuredClone(own.deck), isPublished: false, isPublic: false, libraryCopy: true }, { shareId: slate.shareId, sourceShareId: null, user, now: now() })
        }
      }
      // each step's goal, facts, date and exercise, as the course builder keeps them (the review and the exercises read them)
      const kept = {}
      for (const step of content.course.path) {
        const own = content.steps[step.stepId]
        const exercise = hidden.exercises?.[step.stepId]
        kept[step.stepId] = { goal: '', facts: structuredClone(own.facts || []), ...(own.when && { when: own.when }), ...(exercise && { exercise: structuredClone(exercise) }), fromLibrary: item._id }
      }
      await buildStore.insertOne({ _id: projectId, steps: kept, rev: 1, updatedAt: new Date(now()) })
      const { path, ...record } = content.course
      await courses.setCourse(principal, { projectId, course: { ...record, path: path.map((step) => ({ ...step, slateId: slates[step.stepId]._id })) } })
      await courses.publish(principal, { projectId })
    } catch (error) {
      // nothing is left half made: the slates made for it, then the project
      for (const slate of Object.values(slates)) await slateIO.remove(principal, slate).catch(() => null)
      await projectsCore.remove(principal, projectId).catch(() => null)
      throw error
    }
    const first = content.course.path[0]
    return { shareId: slates[first.stepId].shareId, projectId, name: content.course.title }
  }

  return {
    preview: (principal, { item, version, tabletop }) => {
      const content = tabletop ? coursePackContent(tabletopEntry(item, tabletop)).content : version.content
      return { shareId: null, name: content.course.title, course: coursePreview(content) }
    },
    start,
  }
}
