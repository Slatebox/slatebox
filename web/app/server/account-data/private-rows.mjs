// What only the person of an account could ever see, outside their slates: it goes with the account, on every way an
// account ends (their own delete, a member removed, a team deleted with its owner's account, a roster student), through
// the accountRemoved hook (removal-hooks.mjs). meteor.js registers it; register.mjs says what becomes of every other
// collection. Never here: what other people see (a published library item, a team's shape, a course people take).
// Over raw MongoDB collections: collection(name) → the driver's collection.

import { createHeldSlates } from '../roster/held-slates.mjs'

// Rows found by the account alone: [collection, (userId) => selector, FILES?], one entry per collection. FILES: they may
// name uploaded files, which are released by the upload rules (upload-removal.js: removed after the wait when nothing
// else names them).
const FILES = 'files'
// The types of a notification; a chat line has another.
export const NOTICES = Object.freeze(['system', 'ai'])
export const PRIVATE_ROWS = Object.freeze([
  // My shapes; one shared with a team stays the team's
  ['shapes', (userId) => ({ ownerId: userId, visibility: 'private' })],
  // drawings asked for and not kept; teammates may still place one asked for in a team
  ['shapeGenerations', (userId) => ({ userId, teamId: null })],
  ['iconPacks', (userId) => ({ userId, visibility: 'private' }), FILES],
  // their notifications; a chat line is the slate's
  ['messages', (userId) => ({ userId, type: { $in: NOTICES } })],
  ['approvalRequests', (userId) => ({ userId })],
  ['pendingChatCards', (userId) => ({ userId })],
  ['execRuns', (userId) => ({ userId })],
  ['projectViewPrefs', (userId) => ({ _id: userId })],
  ['libraryCounters', (userId) => ({ userId })],
  ['apiLinks', (userId) => ({ userId })],
  ['voiceSessions', (userId) => ({ userId })],
  ['agentFirstActions', (userId) => ({ _id: userId })],
  ['videoHelpGuideLikes', (userId) => ({ userId })],
  // written by an earlier version of the app and opened by nothing now: copies of archived slates, each with its owner's
  // name and address (userId: the slate's owner), and a profile read from their LinkedIn page
  ['archivedSlates', (userId) => ({ userId }), FILES],
  ['userPersonalities', (userId) => ({ userId })],
  // what a course held in this account when another of the same student's had more of it (roster/join-accounts.mjs)
  ['rosterKeptCourses', (userId) => ({ userId })],
  // the _id a first launch agreed on (lti/first-account.mjs): the next account of that person gets another
  ['ltiFirstLaunches', (userId) => ({ userId })],
])

/** The collections removePrivateRows reads by a rule of its own (below). */
export const PRIVATE_BY_RULE = Object.freeze(['libraryItems', 'libraryVersions', 'libraryEvents', 'learnCoursePacks', 'courseResources', 'courseSuggestions', 'aiContent'])

// The entries of an item's history only its author writes. An item's first one is always here: made (created), brought in
// from a package (imported) or with a moved team (submitted).
const AUTHOR_EVENTS = ['created', 'imported', 'draft_saved', 'submitted', 'shared_with_team']
// The entries that made an item public: copies and courses taken from it may still read its versions.
const PUBLIC_EVENTS = ['approved', 'published', 'auto_published']
// What is kept beside an item, by its id.
const BESIDE_ITEMS = ['libraryVersions', 'learnCoursePacks', 'libraryEvents']

// leftovers: leftovers.mjs, where a part that failed is written down for the next run (none: it is only logged)
export function createPrivateRemoval({ collection, releaseUploadsOfDocs, leftovers = null, log = console, holdPresentations = null }) {
  const idsOf = (rows) => rows.map((row) => row._id)
  const heldSlates = createHeldSlates({
    slates: collection('slates'), slateTrash: collection('slateTrash'), slateAccess: collection('slateAccess'), presentations: collection('slatePresentations'), projects: collection('projects'), holdPresentations,
  })
  const read = (rows, selector, projection) => rows.find(selector, projection ? { projection } : {}).toArray()

  // The versions, history and hidden parts of library items that are no more, with the files they name.
  async function forgetItems(ids, items = []) {
    if (!ids.length) return
    const ofItems = { itemId: { $in: ids } }
    const [versions, packs] = await Promise.all([read(collection('libraryVersions'), ofItems), read(collection('learnCoursePacks'), ofItems)])
    await releaseUploadsOfDocs([...items, ...versions, ...packs])
    for (const name of BESIDE_ITEMS) await collection(name).deleteMany(ofItems)
  }

  /**
   * Library drafts: an item of theirs still a draft (one saved from a start page included), never published. One shared
   * with a team stays while there is such a team. Published, waiting for review or taken down after it was public: stays.
   */
  async function libraryDrafts(userId) {
    const theirs = { authorId: userId, status: 'draft', origin: { $ne: 'builtin' }, publishedVersion: null }
    const drafts = await read(collection('libraryItems'), theirs)
    const teamOf = (item) => (item.team?.version ? item.team.orgId : null)
    const orgIds = [...new Set(drafts.map(teamOf).filter(Boolean))]
    const teams = new Set(orgIds.length ? idsOf(await read(collection('organizations'), { _id: { $in: orgIds } }, { _id: 1 })) : [])
    const going = drafts.filter((item) => !teams.has(teamOf(item)))
    if (!going.length) return 0
    await forgetItems(idsOf(going), going)
    await collection('libraryItems').deleteMany({ ...theirs, _id: { $in: idsOf(going) } })
    return going.length
  }

  /**
   * What is left of a draft they threw away before: its versions and history, with no item to open them from. One that
   * was published once stays, as a published item does.
   */
  async function discardedDrafts(userId) {
    const events = await read(collection('libraryEvents'), { type: { $in: AUTHOR_EVENTS }, 'actor.userId': userId }, { itemId: 1 })
    const ids = [...new Set(events.map((row) => row.itemId).filter(Boolean))]
    if (!ids.length) return 0
    const there = new Set(idsOf(await read(collection('libraryItems'), { _id: { $in: ids } }, { _id: 1 })))
    const gone = ids.filter((id) => !there.has(id))
    const once = new Set(gone.length ? (await read(collection('libraryEvents'), { itemId: { $in: gone }, type: { $in: PUBLIC_EVENTS } }, { itemId: 1 })).map((row) => row.itemId) : [])
    const left = gone.filter((id) => !once.has(id))
    await forgetItems(left)
    return left.length
  }

  /**
   * What they gave a course builder to work from. A text, file or slate that a course in the library cites stays: its
   * source page (learn/public-builder-meteor.js) is part of the course. The course itself is asked, not the mark on the
   * row (cited), which is set before a publish is accepted. A link is cited at its own address, so what was read from it
   * goes. Run after libraryDrafts: a draft of theirs keeps nothing.
   */
  async function courseSources(userId) {
    const rows = await read(collection('courseResources'), { userId })
    const pages = rows.filter((row) => row.kind !== 'url').map((row) => row._id)
    const kept = new Set()
    if (pages.length) {
      const page = new RegExp(`/courses/sources/(${pages.map((id) => String(id).replace(/[^\w-]/g, '\\$&')).join('|')})$`)
      const courses = await read(collection('libraryItems'), { kind: 'course', 'course.basedOn.url': { $regex: page.source } }, { 'course.basedOn.url': 1 })
      for (const { url } of courses.flatMap((item) => item.course?.basedOn || [])) kept.add(page.exec(String(url))?.[1])
    }
    const going = rows.filter((row) => !kept.has(row._id))
    if (!going.length) return 0
    await releaseUploadsOfDocs(going)
    return (await collection('courseResources').deleteMany({ userId, _id: { $in: idsOf(going) } })).deletedCount
  }

  /**
   * Course outlines they asked for that belong to no project: one never kept, or one whose project is gone. One in a
   * project is the project's: made for it (driveId), or kept as it (applied.driveId, learn/builder.mjs applyOutline).
   */
  async function courseOutlines(userId) {
    const rows = await read(collection('courseSuggestions'), { createdBy: userId }, { driveId: 1, 'applied.driveId': 1 })
    const projectOf = (row) => row.applied?.driveId || row.driveId || null
    const projectIds = [...new Set(rows.map(projectOf).filter(Boolean))]
    const there = new Set(projectIds.length ? idsOf(await read(collection('projects'), { _id: { $in: projectIds } }, { _id: 1 })) : [])
    const going = rows.filter((row) => !there.has(projectOf(row)))
    if (!going.length) return 0
    return (await collection('courseSuggestions').deleteMany({ createdBy: userId, _id: { $in: idsOf(going) } })).deletedCount
  }

  /**
   * What they asked the agent, and its answers: kept by the slate it was asked on, which whoever reads that slate may
   * read. With no such slate any more (their own are deleted before this) only they could.
   */
  async function agentRequests(userId) {
    const rows = await read(collection('aiContent'), { userId }, { slateShareId: 1 })
    if (!rows.length) return 0
    const shareIds = [...new Set(rows.map((row) => row.slateShareId).filter(Boolean))]
    const kept = shareIds.length ? await Promise.all([collection('slates'), collection('slateTrash')].map((slates) => read(slates, { shareId: { $in: shareIds } }, { shareId: 1 }))) : []
    const there = kept.flat().map((slate) => slate.shareId)
    return (await collection('aiContent').deleteMany({ userId, slateShareId: { $nin: there } })).deletedCount
  }

  /** The _id a school's row holds for an account being made (roster/service.mjs accountOf): the next account gets another. The row is the school's. */
  const idsHeld = async (userId) => (await collection('rosterIdentities').updateMany({ newAccountId: userId }, { $unset: { newAccountId: '' } })).modifiedCount

  /**
   * What was handed over to somebody else stays with whoever has it now, and forgets who had it before (formerOwnerId).
   * So do the team roles a class's project keeps for its teacher before (projects/core.mjs handOver: given back to them only),
   * the class slates held for them (roster/held-slates.mjs), and presentations and library items made from a slate of theirs
   * before December 2026 (sourceOwnerId: nothing reads it, and nothing writes it any more).
   */
  async function formerOwner(userId) {
    const forget = async (rows, field) => (await rows.updateMany({ [field]: userId }, { $unset: { [field]: '' } })).modifiedCount
    // slates before and after the trash: one that goes in or comes out meanwhile (trash/core.mjs) is found on one side or the other
    const cleared = [
      await forget(collection('slates'), 'formerOwnerId'),
      await forget(collection('slateTrash'), 'slate.formerOwnerId'),
      await forget(collection('slates'), 'formerOwnerId'),
      await forget(collection('projects'), 'formerOwnerId'),
      await heldSlates.forgetOwner(userId),
      // names they put on a slate that has another owner now: whoever is named keeps their place
      (await collection('slateAccess').updateMany({ owningUserId: userId }, { $set: { owningUserId: null } })).modifiedCount,
      await forget(collection('slatePresentations'), 'sourceOwnerId'),
      await forget(collection('libraryItems'), 'sourceOwnerId'),
    ]
    await collection('projects').updateMany({ 'teamGrantsBefore.ownerId': userId }, { $pull: { teamGrantsBefore: { ownerId: userId } } })
    return cleared.reduce((sum, one) => sum + one, 0)
  }

  async function rowsOf(rows, selector, files) {
    if (files) await releaseUploadsOfDocs(await read(rows, selector))
    return (await rows.deleteMany(selector)).deletedCount
  }

  /**
   * An account is gone: everything above that is theirs. One part that fails is logged and the others go on, and it is
   * written down (leftovers.mjs) so the next run finishes it; one done then is taken off.
   */
  return async function removePrivateRows(userId) {
    if (typeof userId !== 'string' || !userId) return {}
    const removed = {}
    const parts = [
      ['libraryItems', () => libraryDrafts(userId)],
      ['libraryVersions', () => discardedDrafts(userId)],
      ['courseResources', () => courseSources(userId)],
      ['courseSuggestions', () => courseOutlines(userId)],
      ['aiContent', () => agentRequests(userId)],
      ['rosterIdentities', () => idsHeld(userId)],
      ['formerOwner', () => formerOwner(userId)],
      ...PRIVATE_ROWS.map(([name, of, files]) => [name, () => rowsOf(collection(name), of(userId), files)]),
    ]
    const done = {}
    for (const [name, run] of parts) {
      try {
        removed[name] = await run()
        done[name] = true
      } catch (error) {
        done[name] = false
        log.warn(`[account-data] ${name} not removed`, error?.message)
      }
    }
    await leftovers?.settle(userId, done)
    return removed
  }
}
