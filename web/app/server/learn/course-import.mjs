// Courses in library packages (server/library/package.mjs), from the outside of the course pack: what a published
// course version was made from (courseSource: its entry, the source the course pack compiles), and a course brought in
// from a package (importCourse), published here as this server's own course would be: compiled again by this server's
// compiler, its answers kept apart in the course packs' store, its slates real slates its importer owns
// (course-publish.mjs), exactly as public-publish.mjs publishes a person's course. Nothing here changes the course
// player or compiler. No Meteor: tested in scripts/library-package-import.test.mjs.
//
// An entry is the course's source: { title, summary, description, course, steps, script } (library-courses/*.mjs, a
// course builder's draft). It holds the answers, so it travels only inside a package (library.package), never in a
// catalog list or a library version.
import { createHash } from 'node:crypto'
import { libraryError, slugify } from '../../imports/api/common/library-model.mjs'
import { COMPILE_VERSION } from '../../imports/api/common/learn/course-compile.mjs'
import { LIBRARY_COURSES, WALKED_LIBRARY_VERSIONS } from '../../imports/api/common/learn/library-courses/index.mjs'
import { checkSize, contentHash } from '../library/snapshot.mjs'
import { canonicalJson } from '../team-export/format.mjs'
import { unsafeKeyPath } from '../common/document-keys.mjs'
import { inWords } from '../../imports/api/common/learn/opaque-chips.mjs'
import { compiledCourse, compiledRecord, coursePackContent } from './course-pack.mjs'
import { answerableRecord } from './component-answers.mjs'

const fail = libraryError
const ENTRY_FIELDS = ['title', 'summary', 'description', 'course', 'steps', 'script']
// Whether an entry makes exactly a published version: its whole course content (path, steps, slates, script), as the
// course pack writes it, equal to the version's (its compiled boards aside). Never the script alone: a course with no
// script, or a builder draft edited since it was published, would otherwise go out as the published version. The checks
// are compared in their words (opaque-chips.mjs inWords), since a version may have been stored while their chips had other
// names, and with their answers where the version's are kept (`keys`, by step): a board says nothing of those.
const inWordsOf = (content, keys) => {
  const answers = {}, steps = { ...content.steps }
  for (const [stepId, step] of Object.entries(steps)) {
    const board = step?.slate?.creative?.model?.workshop
    if (!board?.quiz) continue
    const said = inWords(board, keys?.[stepId])
    steps[stepId] = { ...step, slate: { ...step.slate, creative: { ...step.slate.creative, model: { ...step.slate.creative.model, workshop: said.workshop } } } }
    if (keys) answers[stepId] = said.answers
  }
  return canonicalJson({ content: { ...content, steps }, answers })
}
const sameContent = (entry, slug, version, keys = null) => {
  if (!version?.content) return false
  try {
    const { compiled: _compiled, ...published } = version.content
    const now = coursePackContent({ ...entry, slug })
    return inWordsOf(now.content, keys && now.secrets.keys) === inWordsOf(published, keys)
  } catch {
    return false
  }
}

/** An entry with only the fields a course is made from (nothing of a builder's draft or a seed's bookkeeping). */
export function cleanEntry(entry) {
  if (!entry || typeof entry !== 'object') return null
  const out = {}
  for (const field of ENTRY_FIELDS) if (entry[field] !== undefined) out[field] = structuredClone(entry[field])
  return out.course && Array.isArray(out.steps) ? out : null
}

/**
 * The source a published course version was made from, or null when this server can't say for sure: a built-in course's
 * library entry (its newest or the walked one), a course brought in or published by a person (kept with the version's
 * answers since packages began), else the author's builder draft. Only an entry that compiles to the version's own
 * content, byte for byte, is answered: never one that changed since.
 *   secrets  the course packs' store; drafts  the course builder's drafts (optional)
 */
export function createCourseSource({ secrets, drafts = null, courses = [...LIBRARY_COURSES, ...Object.values(WALKED_LIBRARY_VERSIONS)] }) {
  return async function courseSource(item, version) {
    if (item?.kind !== 'course' || !version) return null
    const candidates = []
    if (item.origin === 'builtin') candidates.push(...courses.filter((entry) => entry.slug === item.slug))
    const kept = await secrets.findOne({ _id: `${item._id}:${version.n}` }, { projection: { entry: 1, keys: 1 } })
    if (kept?.entry) candidates.push(kept.entry)
    if (!kept?.entry && drafts && item.provenance?.draftId) {
      const draft = await drafts.findOne({ _id: item.provenance.draftId }, { projection: { entry: 1 } })
      if (draft?.entry) candidates.push(draft.entry)
    }
    for (const entry of candidates) {
      for (const slug of [entry.slug, item.slug, 'draft'].filter(Boolean)) {
        if (sameContent(entry, slug, version, entry === kept?.entry ? null : kept?.keys)) return cleanEntry(entry)
      }
    }
    return null
  }
}

/**
 * Bring a course in: its entry compiled again here, its version 1 written with its compiled boards (what a learner
 * answers), its answers and the entry in the course packs' store, its slates published as its importer's.
 * deps: versions, secrets, publisher (course-publish.mjs), now. → (principal, { entry, itemId, title, compilerVersion,
 * readable }) → { version: 1, content, left: whether pictures or drawings on its slates were not kept }
 */
export function createCourseImporter({ versions, secrets, publisher, now = Date.now }) {
  const at = () => new Date(now())
  return async function importCourse(principal, { entry, itemId, title, compilerVersion = 1, readable = false, classCopy = false }) {
    if (Number.isInteger(compilerVersion) && compilerVersion > COMPILE_VERSION) throw fail(422, 'update_server', 'This course was made by a newer Slatebox. Update this server to bring it in.')
    const clean = cleanEntry(entry)
    if (!clean) throw fail(400, 'invalid_package', 'This course package does not hold a course.')
    const course = { ...clean, title: title || clean.title, slug: slugify(title || clean.title || 'course', itemId) }
    let pack
    let compiled
    try {
      pack = coursePackContent(course)
      compiled = compiledCourse(course)
    } catch (error) {
      throw fail(400, 'invalid_package', `This course does not hold together as a course: ${String(error?.message || 'it could not be compiled').slice(0, 300)}`, { problems: error?.details?.problems || [] })
    }
    const answerable = answerableRecord(compiled)
    const content = { ...pack.content, compiled: answerable.content }
    // a course's ids name fields of what is stored: one that can't be a field's name is no id
    if (unsafeKeyPath([content, pack.secrets, compiled, answerable.secrets, clean])) throw fail(400, 'invalid_package', 'This course has an id this server does not store.')
    const sizeBytes = checkSize(content)
    const n = 1
    const hash = createHash('sha256').update(contentHash(pack.content)).update(JSON.stringify(compiled)).digest('hex')
    // the answers first: a version is never written before its answers are kept (as course-pack and public-publish do)
    await secrets.updateOne({ _id: `${itemId}:${n}` }, { $set: { itemId, n, ...structuredClone(pack.secrets), releases: structuredClone(compiled.releases || {}), compiled: answerable.secrets, entry: clean, updatedAt: at() } }, { upsert: true })
    const published = publisher ? await publisher.publish({ compiled, itemId, version: n, owner: { userId: principal.userId }, name: course.title, readable, classCopy }) : null
    await versions.insertOne({
      _id: `${itemId}:${n}`, itemId, n, source: 'import', createdAt: at(), createdBy: principal.userId,
      meta: { title: course.title, summary: course.summary || '', description: course.description || '', synonyms: [] },
      content, contentHash: hash, sizeBytes, ...(published && { compiled: compiledRecord(compiled, published) }),
    })
    return { version: n, content, left: published?.left === true }
  }
}

export { COMPILE_VERSION }
