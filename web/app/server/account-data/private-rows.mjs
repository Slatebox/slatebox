// What only the person of an account could ever see, outside their slates: it goes with the account, on every way an
// account ends (their own delete, a member removed, a team deleted with its owner's account, a roster student), through
// the accountRemoved hook (removal-hooks.mjs). meteor.js registers it; register.mjs says what becomes of every other
// collection. Never here: what other people see (a published library item, a team's shape, a course people take).
// Over raw MongoDB collections: collection(name) → the driver's collection.

// Rows found by the account alone, one entry per collection. files: they may name uploaded files, which are released by
// the upload rules (upload-removal.js: removed after the wait when nothing else names them).
export const PRIVATE_ROWS = Object.freeze([
  // My shapes; one shared with a team stays the team's
  { collection: 'shapes', of: (userId) => ({ ownerId: userId, visibility: 'private' }) },
  // drawings asked for and not kept; teammates may still place one asked for in a team
  { collection: 'shapeGenerations', of: (userId) => ({ userId, teamId: null }) },
  { collection: 'iconPacks', of: (userId) => ({ userId, visibility: 'private' }), files: true },
  // what they gave a course builder to work from; a page a published course cites stays (cited)
  { collection: 'courseResources', of: (userId) => ({ userId, cited: { $ne: true } }), files: true },
  // course outlines suggested before there was a project; one in a project is the project's
  { collection: 'courseSuggestions', of: (userId) => ({ createdBy: userId, driveId: null }) },
  // their notifications; a chat line is the slate's
  { collection: 'messages', of: (userId) => ({ userId, type: { $in: ['system', 'ai'] } }) },
  { collection: 'approvalRequests', of: (userId) => ({ userId }) },
  { collection: 'pendingChatCards', of: (userId) => ({ userId }) },
  { collection: 'execRuns', of: (userId) => ({ userId }) },
  { collection: 'projectViewPrefs', of: (userId) => ({ _id: userId }) },
  { collection: 'libraryCounters', of: (userId) => ({ userId }) },
  { collection: 'apiLinks', of: (userId) => ({ userId }) },
  { collection: 'voiceSessions', of: (userId) => ({ userId }) },
  { collection: 'agentFirstActions', of: (userId) => ({ _id: userId }) },
  { collection: 'videoHelpGuideLikes', of: (userId) => ({ userId }) },
])

/** The collections removePrivateRows reads by a rule of its own (below). */
export const PRIVATE_BY_RULE = Object.freeze(['libraryItems', 'libraryVersions', 'libraryEvents', 'learnCoursePacks', 'aiContent'])

// The entries of an item's history only its author writes, first of all its first one.
const AUTHOR_EVENTS = ['created', 'draft_saved', 'submitted', 'shared_with_team']

export function createPrivateRemoval({ collection, releaseUploadsOfDocs, log = console }) {
  const idsOf = (rows) => rows.map((row) => row._id)
  const read = (name, selector, projection) => collection(name).find(selector, projection ? { projection } : {}).toArray()

  // The versions, history and hidden parts of library items that are no more, with the files they name.
  async function forgetItems(ids, items = []) {
    if (!ids.length) return
    const ofItems = { itemId: { $in: ids } }
    const [versions, packs] = await Promise.all([read('libraryVersions', ofItems), read('learnCoursePacks', ofItems)])
    await releaseUploadsOfDocs([...items, ...versions, ...packs])
    for (const name of ['libraryVersions', 'learnCoursePacks', 'libraryEvents']) await collection(name).deleteMany(ofItems)
  }

  /**
   * Library drafts: an item of theirs still a draft (one saved from a start page included), never published. One shared
   * with a team stays while there is such a team. Published, waiting for review or taken down after it was public: stays.
   */
  async function libraryDrafts(userId) {
    const theirs = { authorId: userId, status: 'draft', origin: { $ne: 'builtin' }, publishedVersion: null }
    const drafts = await read('libraryItems', theirs)
    const teamOf = (item) => (item.team?.version ? item.team.orgId : null)
    const orgIds = [...new Set(drafts.map(teamOf).filter(Boolean))]
    const teams = new Set(orgIds.length ? idsOf(await read('organizations', { _id: { $in: orgIds } }, { _id: 1 })) : [])
    const going = drafts.filter((item) => !teams.has(teamOf(item)))
    if (!going.length) return 0
    await forgetItems(idsOf(going), going)
    await collection('libraryItems').deleteMany({ ...theirs, _id: { $in: idsOf(going) } })
    return going.length
  }

  /** What is left of a draft they threw away before: its versions and history, with no item to open them from. */
  async function discardedDrafts(userId) {
    const events = await read('libraryEvents', { type: { $in: AUTHOR_EVENTS }, 'actor.userId': userId }, { itemId: 1 })
    const ids = [...new Set(events.map((row) => row.itemId).filter(Boolean))]
    if (!ids.length) return 0
    const there = new Set(idsOf(await read('libraryItems', { _id: { $in: ids } }, { _id: 1 })))
    const left = ids.filter((id) => !there.has(id))
    await forgetItems(left)
    return left.length
  }

  /**
   * What they asked the agent, and its answers: kept by the slate it was asked on, which whoever reads that slate may
   * read. With no such slate any more (their own are deleted before this) only they could.
   */
  async function agentRequests(userId) {
    const rows = await read('aiContent', { userId }, { slateShareId: 1 })
    if (!rows.length) return 0
    const shareIds = [...new Set(rows.map((row) => row.slateShareId).filter(Boolean))]
    const there = []
    for (const name of shareIds.length ? ['slates', 'slateTrash'] : [])
      there.push(...(await read(name, { shareId: { $in: shareIds } }, { shareId: 1 })).map((slate) => slate.shareId))
    return (await collection('aiContent').deleteMany({ userId, slateShareId: { $nin: there } })).deletedCount
  }

  async function rowsOf({ collection: name, of, files = false }, userId) {
    const selector = of(userId)
    if (files) await releaseUploadsOfDocs(await read(name, selector))
    return (await collection(name).deleteMany(selector)).deletedCount
  }

  /** An account is gone: everything above that is theirs. One part that fails is logged and the others go on. */
  return async function removePrivateRows(userId) {
    if (typeof userId !== 'string' || !userId) return {}
    const removed = {}
    const parts = [
      ['libraryItems', () => libraryDrafts(userId)],
      ['libraryVersions', () => discardedDrafts(userId)],
      ['aiContent', () => agentRequests(userId)],
      ...PRIVATE_ROWS.map((entry) => [entry.collection, () => rowsOf(entry, userId)]),
    ]
    for (const [name, run] of parts) {
      try {
        removed[name] = await run()
      } catch (error) {
        log.warn(`[account-data] ${name} not removed`, error?.message)
      }
    }
    return removed
  }
}
