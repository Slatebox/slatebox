// Publish a compiled course (imports/api/common/learn/course-compile.mjs) as REAL slates: a course IS a slate. No Meteor.
//
// Each compiled slate becomes a slate document of its own, drawn by the engine's own applier (applyPlanToJSON, at most 50
// operations to a plan): the locked notes with the art baked in, the slate lines, the era's background, and every
// station's smart component board stored the way any slate stores its boards (slate-boards.mjs: the first one is the
// slate's board "main", the rest boards.<scope>), each board record naming the component it is (learn.componentId).
//   options.learn  { itemId, version, key, compiled: true, courseId, compileVersion }: which course version it plays
//   options.up     { shareId }: the slate it drills out to (the trail's parent, as slate-trail.js keeps it); none on the root
// The tour (a version 5 deck with the learn-mode step fields) is the root slate's presentation; each board's answers go
// to the key store (keys.mjs, by slate and componentId, read only on the server); what a learner is given once they
// answer (releases) stays with the version's secrets (course-pack.mjs).
//
// Who may do what (resolveSlateRole and the save core enforce it for every door):
//   - only the course's owner edits a course slate (a built-in Slatebox course has none: nobody edits it, a new
//     version is a new publish);
//   - anyone the course is shared with reads it: a published course's slates are unlisted with one general READ link
//     (anyone holding the address reads, nothing lists them); an unpublished course's slates go private.
// Every version gets slate documents of its own (their ids come from item, version and slate key, so a retried publish
// finds the ones it made instead of making more), so an enrollment pinned to its version keeps playing those slates
// while a newer version is published beside them.
import { COMPILE_VERSION, slateOperations } from '../../imports/api/common/learn/course-compile.mjs'
import { cleanBeats } from '../../imports/api/common/learn/course-journey.mjs'
import { leftOutOf } from '../../imports/api/common/left-out.mjs'
import { sharingRefusal } from '../sharing/sharing-refusal.mjs'
import { COURSE_MARK_FIELDS, courseSlateId, isCourseSlate } from './course-mark.mjs'

export { courseSlateId, isCourseSlate }

const OWN_FIELDS = { shareId: 1, userId: 1, 'options.learn': 1 }
const sameOwner = (row, owner) => (row.userId ?? null) === (owner?.userId ?? null)
/** Whether a slate found under a course slate's id is this owner's, made for this course, version and key. */
const ownSlate = (row, { itemId, version, key, owner }) => isCourseSlate(row) && sameOwner(row, owner) &&
  row.options.learn.itemId === itemId && row.options.learn.version === version && row.options.learn.key === key
/** The same of a tour: this owner's, of this course and version, on the root's share id. */
const ownTour = (row, { itemId, version, shareId, owner }) => sameOwner(row, owner) &&
  row.learn?.itemId === itemId && row.learn?.version === version && row.slateShareId === shareId
const placeTaken = (what, id) => Object.assign(
  new Error(`This course could not be published: the place of its ${what} is taken. Ask your administrator to remove what is there, then publish again.`),
  { status: 409, code: 'course_place_taken', id },
)

export const COURSE_SLATE_SOURCE = 'learn-publish'
const PLAN = 50
const SYSTEM_ACTOR = Object.freeze({ kind: 'system', userId: null })

/** The tour's presentation _id: one per root slate. */
export const courseTourId = (rootSlateId) => `${rootSlateId}-tour`
/** A board record's id on the slate (slate-boards.mjs: 1 to 12 lowercase letters and digits): the compiler's scope. */
const recordId = (board) => board.scope

/**
 * The operations that draw one compiled slate: its notes and lines (slateOperations), each door note's link to the slate
 * it opens (before the locks: the lock comes last), then the era's background.
 *   links  { [noteId]: url }
 */
export function courseSlatePlan(slate, links = {}) {
  const ops = slateOperations(slate)
  const firstLock = ops.findIndex((op) => op.kind === 'update_nodes' && op.changes?.locked === true)
  const linkOps = Object.entries(links).map(([id, link]) => ({ kind: 'update_nodes', target: { ids: [id] }, changes: { link } }))
  ops.splice(firstLock < 0 ? ops.length : firstLock, 0, ...linkOps)
  if (slate.background) ops.push({ kind: 'update_slate', changes: { background: { color: slate.background } } })
  return ops
}

/** A board's record as a slate stores it, with what the course knows about it (never an answer). */
function boardRecord(board, now) {
  const { model, origin, ...learn } = board
  return {
    revision: 0,
    model: { version: 1, kind: 'workshop', workshop: model },
    origin: { x: origin.x, y: origin.y },
    createdAt: now,
    learn: { componentId: board.id, ...structuredClone(learn) },
  }
}

/**
 * One compiled slate as the slate document it is stored as. Pure.
 *   ids     { slateId, shareId }        this slate's
 *   up      { shareId } | null          the slate it drills out to
 *   links   { [noteId]: url }           door notes' links
 *   owner   { userId, orgId? } | null   the course's owner (null: a built-in course, nobody edits)
 *   applyPlan, validate                 the engine's applyPlanToJSON and validateWorkshop
 */
export function courseSlateDoc(slate, { ids, up = null, links = {}, itemId, version, courseId = '', owner = null, readable = true, now, applyPlan, validate = (w) => w, compiledVersion = null }) {
  let json = { options: { name: slate.title, description: '' }, nodes: [] }
  const ops = courseSlatePlan(slate, links)
  for (let i = 0; i < ops.length; i += PLAN) {
    json = applyPlan(json, { message: 'Slatebox publishes the course slate', operations: ops.slice(i, i + PLAN) }, { userMessage: 'Slatebox publishes the course slate on its era background', requireMatches: true }).slate
  }
  const boards = slate.boards.map((board) => ({ ...board, model: validate(structuredClone(board.model)) }))
  const doc = {
    ...json,
    _id: ids.slateId,
    shareId: ids.shareId,
    userId: owner?.userId ?? null,
    ...(owner?.orgId ? { orgId: owner.orgId } : {}),
    created: now,
    lastSaved: now,
    nativeCanvasDrawing: true,
    options: {
      ...json.options,
      id: ids.slateId,
      name: String(slate.title || 'Course').slice(0, 200),
      isPrivate: !readable,
      isPublic: false,
      isUnlisted: readable,
      // the compile it came from: 2 for a course with camera journeys (course-compile.mjs CAMERA_COMPILE_VERSION)
      learn: { itemId, version, key: slate.key, compiled: true, courseId, compileVersion: compiledVersion ?? COMPILE_VERSION },
      ...(up ? { up: { shareId: up.shareId } } : {}),
    },
  }
  if (boards.length) {
    const [main, ...rest] = boards
    const first = boardRecord(main, now)
    doc.creative = { revision: 0, model: first.model, learn: first.learn }
    doc.options.workshopOrigin = first.origin
    if (rest.length) {
      doc.boards = Object.fromEntries(rest.map((board) => [recordId(board), boardRecord(board, now)]))
      doc.boardSeq = 1
      doc.boardsRevision = 0
    }
  }
  return doc
}

/** Learn-mode step fields, version 5 deck fields: what the tour carries beyond a worn style's deck. */
export const TOUR_STEP_FIELDS = Object.freeze(['id', 'slate', 'era', 'kind', 'title', 'via', 'drill', 'explore', 'gate', 'effect', 'pathStepId', 'map', 'boards', 'beats', 'narrow'])

/**
 * The tour as the root slate's presentation deck: a version 5 deck whose steps keep their learn-mode fields, the
 * player's own defaults filled in (as sanitizeBakedDeck keeps a deck), and which slate each key is.
 *   shareIds  { [slateKey]: shareId }
 */
export function courseTourDeck(compiled, { itemId, version, shareIds }) {
  return {
    version: 5,
    style: null,
    decor: [],
    steps: compiled.tour.steps.map((step) => ({
      layout: 'group',
      box: { ...step.box },
      lit: step.lit === 'all' ? 'all' : [...(step.lit || [])],
      own: [],
      hide: [],
      ...(step.deep ? { deep: true } : {}),
      camera: { fill: step.camera?.fill ?? 0.86, roll: 0 },
      reveal: 'fade',
      duration: 3200,
      kicker: String(step.kicker || '').slice(0, 120),
      narrative: '',
      nodeIds: [],
      ...Object.fromEntries(TOUR_STEP_FIELDS.filter((field) => step[field] !== undefined).map((field) => [field, field === 'beats' ? cleanBeats(step.beats) : structuredClone(step[field])])),
    })),
    // which course version it plays and which slate each key is (presentationDeck.mjs keeps learn-mode fields only then)
    learn: { itemId, version, courseId: compiled.courseId || '', root: compiled.slates.find((s) => !s.up)?.key || compiled.slates[0]?.key, slates: { ...shareIds } },
    // the quick run's steps (course-quick.mjs; course-compile.mjs tour.quick): the player's ?run=quick plays them
    ...(Array.isArray(compiled.tour.quick) && compiled.tour.quick.length && { quick: [...compiled.tour.quick] }),
  }
}

/**
 * The publisher over the real stores.
 *   saveCore        the slate save core (create): a slate is made at revision 1 with its event row, as any slate is
 *   slates          the slates collection (findOne, updateMany, deleteMany)
 *   access          the slate sharing rows (updateOne upsert, updateMany, deleteMany)
 *   presentations   the slate presentations collection (updateOne upsert, deleteMany)
 *   keys            the key store (keys.mjs: set, remove)
 *   boardChanges    who changed which card (board-changes/core.mjs; deleteMany): an owner's changes on a course slate go with it
 *   receipts        what is kept of agents' edits (server/edit-receipts.mjs; deleteMany): they go with it too
 *   generateShareId () → a new share id
 *   applyPlan, validate  the engine's applyPlanToJSON and validateWorkshop
 *   linkTo          (shareId) → the address (http or https) a door note opens; without it doors carry no link
 *   newKey          () → a sharing link key
 *   loadUser        (userId) → the account with its classroom field, or null: a course slate owned by a student account
 *                   (Slatebox Classes) is never made readable by address (sharing/sharing-refusal.mjs, kind publicLink),
 *                   whichever door asked; the doors refuse first in their own words. Without it nothing is checked here.
 */
export function createCoursePublisher({ saveCore, slates, access, presentations, keys, boardChanges = null, receipts = null, snapshots = null, generateShareId, applyPlan, validate = (w) => w, linkTo = null, newKey, loadUser = null, now = () => Date.now() }) {
  if (!saveCore || !slates || !access || !presentations || !keys || !generateShareId || !applyPlan || !newKey) throw new Error('createCoursePublisher needs its stores')

  // the one sharing rule, for an owner whose slates would open to anyone holding the address
  async function ownerRefusal(userId) {
    if (!userId || !loadUser) return null
    return sharingRefusal({ user: await loadUser(userId), kind: 'publicLink' })
  }

  /**
   * Publish one version's compiled course. → { root, slates: { [key]: { slateId, shareId, up } }, presentationId }.
   * Idempotent for the same item and version: slates already made are kept as they are (they are that version's).
   *   compiled  compileCourse()'s whole output (its keys go to the key store, never onto a slate)
   *   owner     { userId, orgId? } | null
   *   classCopy it was made from a class slate: its slates say so, for the server alone (classroom/outside-search.mjs)
   */
  async function publish({ compiled, itemId, version, owner = null, name = '', readable = true, classCopy = false }) {
    const refusal = readable ? await ownerRefusal(owner?.userId) : null
    if (refusal) throw Object.assign(new Error(refusal.message), refusal)
    const at = now()
    const ordered = [...compiled.slates].sort((a, b) => (a.up ? 1 : 0) - (b.up ? 1 : 0))
    const made = {}
    const fresh = []
    let left = false
    try {
      // every slate's ids first (an existing one keeps its share id), so a door can link to a slate made after it
      for (const slate of ordered) {
        const slateId = courseSlateId(itemId, version, slate.key)
        const had = await slates.findOne({ _id: slateId }, { projection: OWN_FIELDS })
        // one a publish did not make for this owner is somebody's own: it is never taken as the course's
        if (had && !ownSlate(had, { itemId, version, key: slate.key, owner })) throw placeTaken('slate', slateId)
        made[slate.key] = { slateId, shareId: had?.shareId || (await generateShareId()), up: slate.up || null, existed: Boolean(had) }
      }
      // the tour's place too, before anything is written
      const rootKey = compiled.slates.find((s) => !s.up)?.key || compiled.slates[0].key
      const root = made[rootKey]
      const presentationId = courseTourId(root.slateId)
      const tourIsOwn = async () => {
        const tour = await presentations.findOne({ _id: presentationId }, { projection: { slateShareId: 1, userId: 1, learn: 1 } })
        if (tour && !ownTour(tour, { itemId, version, shareId: root.shareId, owner })) throw placeTaken('tour', presentationId)
      }
      await tourIsOwn()
      for (const slate of ordered) {
        const ids = made[slate.key]
        if (!ids.existed) {
          // a door note on this slate opens the slate it leads to
          const links = {}
          for (const step of linkTo ? compiled.tour.steps : []) {
            if (step.drill && !step.drill.exit && step.drill.from === slate.key && made[step.drill.to]) links[step.drill.note] = linkTo(made[step.drill.to].shareId)
          }
          const row = courseSlateDoc(slate, {
            ids, up: slate.up ? made[slate.up] : null, links, itemId, version, courseId: compiled.courseId || '', owner, readable, now: at, applyPlan, validate, compiledVersion: compiled.v ?? null,
          })
          if (classCopy) row.classCopy = classCopy
          const out = await saveCore.create({ row, actor: owner?.userId ? { kind: 'person', userId: owner.userId } : SYSTEM_ACTOR, source: COURSE_SLATE_SOURCE, classChecked: true })
          if (leftOutOf(out?.refused)) left = true
          if (out?.created) fresh.push(ids.slateId)
          else {
            // Another publisher (another server at start) made this slate after we looked. Its share id, not the one we
            // picked, is the slate's: a version recording ours would point at nothing. Stop here, and keep every slate
            // (ours too): the other publisher may already link to them. The caller tries again later, when this
            // publish finds them all made and keeps them as they are.
            const stored = await slates.findOne({ _id: ids.slateId }, { projection: OWN_FIELDS })
            if (stored && !ownSlate(stored, { itemId, version, key: slate.key, owner })) throw placeTaken('slate', ids.slateId)
            if (stored?.shareId !== ids.shareId) {
              fresh.length = 0
              throw Object.assign(new Error('Another server is publishing this course version. It is published by that server.'), { code: 'course_publish_raced' })
            }
          }
        }
        // anyone holding the address reads it, nobody but the owner edits it (resolveSlateRole caps course slates at READ)
        await access.updateOne(
          { _id: ids.slateId },
          { $setOnInsert: { slateId: ids.slateId, owningUserId: owner?.userId ?? null, ...(owner?.orgId ? { orgId: owner.orgId } : {}), accessKey: newKey(), type: 'unlisted', slateAccessPermissionId: 'READ' } },
          { upsert: true },
        )
      }
      // each board's answers, by slate and componentId (keys.mjs merges, so a retry writes the same)
      for (const [key, boards] of Object.entries(compiled.keys || {})) {
        if (!made[key]) continue
        for (const [componentId, entry] of Object.entries(boards)) await keys.set(made[key].slateId, componentId, entry, { by: owner?.userId ?? null })
      }
      const shareIds = Object.fromEntries(Object.entries(made).map(([key, ids]) => [key, ids.shareId]))
      const deck = courseTourDeck(compiled, { itemId, version, shareIds })
      await presentations.updateOne(
        { _id: presentationId },
        {
          $setOnInsert: {
            slateShareId: root.shareId,
            userId: owner?.userId ?? null,
            ...(owner?.orgId ? { orgId: owner.orgId } : {}),
            name: String(name || compiled.slates.find((s) => s.key === rootKey)?.title || 'Course').slice(0, 200),
            description: '',
            version: 1,
            showNarrative: false,
            deck,
            viewpoints: deck.steps.map(({ nodeIds, narrative, duration }) => ({ nodeIds, narrative, duration })),
            isPublished: false,
            isPublic: false,
            learn: { itemId, version, compiled: true },
            created: new Date(at),
          },
        },
        { upsert: true },
      )
      await tourIsOwn()
      return {
        root: root.shareId,
        rootSlateId: root.slateId,
        presentationId,
        ...(left && { left }),
        slates: Object.fromEntries(Object.entries(made).map(([key, { slateId, shareId, up }]) => [key, { slateId, shareId, up }])),
      }
    } catch (error) {
      // nothing is left half made: the slates this call made, their sharing, answers and tour
      await removeSlates(fresh).catch(() => null)
      throw error
    }
  }

  async function removeSlates(ids) {
    if (!ids.length) return
    const rows = await slates.find({ _id: { $in: ids } }, { projection: COURSE_MARK_FIELDS }).toArray()
    // a slate in one of these places that is no course's keeps all it has: its sharing and its answers too
    const others = new Set(rows.filter((row) => !isCourseSlate(row)).map((row) => row._id))
    const slateIds = ids.filter((id) => !others.has(id))
    await presentations.deleteMany({ _id: { $in: slateIds.map(courseTourId) }, 'learn.compiled': true })
    await access.deleteMany({ slateId: { $in: slateIds } })
    for (const id of slateIds) await keys.remove(id)
    await slates.deleteMany({ _id: { $in: slateIds }, 'options.learn.compiled': true })
    await boardChanges?.deleteMany({ slateId: { $in: slateIds } })
    await receipts?.deleteMany({ slateId: { $in: slateIds } })
    await snapshots?.deleteMany({ slateId: { $in: slateIds } })
    return rows.length - others.size
  }

  /**
   * A course published again or unpublished: its slates (every version's) unlisted to anyone holding the address, or
   * private (only the owner). → the number of slates changed.
   */
  async function setReadable(itemId, readable) {
    const marked = { 'options.learn.itemId': itemId, 'options.learn.compiled': true, 'options.isUnlisted': !readable }
    // only the course's own slates: another slate may carry its mark (one that was moved here before a move took it off)
    let own = (await slates.find(marked, { projection: { userId: 1, ...COURSE_MARK_FIELDS } }).toArray()).filter(isCourseSlate)
    if (readable && loadUser) {
      // a student owner's course slates stay private: made readable, they would open to anyone holding the address
      const kept = new Set()
      for (const userId of new Set(own.map((row) => row.userId).filter(Boolean))) if (await ownerRefusal(userId)) kept.add(userId)
      own = own.filter((row) => !kept.has(row.userId))
    }
    if (!own.length) return 0
    const out = await slates.updateMany(
      { ...marked, _id: { $in: own.map((row) => row._id) } },
      // made private: whoever has one open is asked again (link-protection/live-recheck.mjs)
      { $set: { 'options.isUnlisted': readable, 'options.isPrivate': !readable, 'options.isPublic': false }, ...(!readable && { $inc: { sharingRevision: 1 } }) },
    )
    return out?.modifiedCount ?? 0
  }

  /**
   * What no longer holds in a published version's record (compiledRecord): each slate stored under its id with the
   * share id the record names, and the tour on the root's share id. → [] when the record is whole, else the problems.
   * A record can break when servers publish the same version side by side (one server's share ids recorded, another's
   * slates stored, or slates removed by a publish that failed after another server had linked to them).
   * of: { itemId, version, owner? }: each must be that version's own as well, as publish asks.
   */
  async function problemsOf(record, of = null) {
    if (!record?.slates || !Object.keys(record.slates).length) return ['no slates recorded']
    const problems = []
    for (const [key, ref] of Object.entries(record.slates)) {
      const row = await slates.findOne({ _id: ref.slateId }, { projection: OWN_FIELDS })
      if (!row) problems.push(`${key}: slate missing`)
      else if (of && !ownSlate(row, { ...of, key })) problems.push(`${key}: not this course's slate`)
      else if (row.shareId !== ref.shareId) problems.push(`${key}: slate has another share id`)
    }
    const tour = record.presentationId ? await presentations.findOne({ _id: record.presentationId }, { projection: { slateShareId: 1, userId: 1, learn: 1 } }) : null
    if (!tour) problems.push('tour missing')
    else if (of && !ownTour(tour, { ...of, shareId: tour.slateShareId })) problems.push('not this course\'s tour')
    else if (tour.slateShareId !== record.root) problems.push('tour on another share id')
    return problems
  }

  return { publish, setReadable, removeSlates, problemsOf }
}
