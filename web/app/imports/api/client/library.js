import { Meteor } from 'meteor/meteor'
import createAnonymousUser from './createAnonymousUser'

// The shared library from the browser: one thin wrapper per library.* action (server/actions/
// library-*.mjs), the same handlers and checks tokens, exec and the MCP server reach. Every
// wrapper answers the action's body; a refusal rejects with a Meteor.Error whose `error` is the
// action's code (not_found, category_locked, reviewer_required, sign_in_to_publish, ...) and whose
// reason is the sentence to show.

/**
 * @typedef {'component'|'slate'|'presentation'} LibraryKind
 * @typedef {'plan'|'decide'|'meetings'|'track'|'map'} LibraryCategory
 * @typedef {'draft'|'submitted'|'in_review'|'changes_requested'|'published'|'rejected'|'unpublished'} LibraryStatus
 * @typedef {{ itemId: string, version: number, title: string }} LibraryLink
 * @typedef {{
 *   id: string, slug: string, kind: LibraryKind, origin: 'builtin'|'user', title: string, summary: string,
 *   category?: LibraryCategory, authorName: string, publishedAt?: string,
 *   counts: { copies: number, adds: number, branches: number },
 *   provenance: { branchedFrom?: LibraryLink, forkedFrom?: LibraryLink, madeFor?: { kind: 'for-you', ideaId: string } },
 *   url: string, preview: { kind: LibraryKind, boardKind?: string, notes: number }
 * }} LibraryItemSummary
 * @typedef {LibraryItemSummary & {
 *   description?: string, synonyms: string[], license: string, categoryLocked: boolean, versionCount: number,
 *   publishedVersion?: number, status?: LibraryStatus, reviewStatus?: string, pendingVersion?: number,
 *   pendingMeta?: object, sourceShareId?: string, reviewShareId?: string, lastMessage?: { at: string, by: string, text: string }
 * }} LibraryItemDetail
 * @typedef {{ n: number, meta: object, content: { kind: LibraryKind, workshop?: object, slate?: object, deck?: object } }} LibraryVersion
 * @typedef {{ itemId: string, slug?: string, status: LibraryStatus, reviewStatus?: string|null, version?: number }} LibraryStatusResult
 */

const call = (method, input = {}) => Meteor.callAsync(method, input)

// A visitor who acts (uses or branches an item) becomes a guest first, as copying a slate does.
async function asSomeone() {
  if (!Meteor.userId()) await createAnonymousUser()
}

const libraryApi = {
  /** @param {{kind?: LibraryKind, category?: LibraryCategory, q?: string, sort?: 'new'|'popular', origin?: 'builtin'|'user', cursor?: string, limit?: number}} [input]
   *  @returns {Promise<{items: LibraryItemSummary[], next?: string, total: number}>} published items (signed out too) */
  list: (input) => call('library.list', input),
  /** @param {{itemId: string, version?: number}} input  id or slug
   *  @returns {Promise<{item: LibraryItemDetail, version: LibraryVersion}>} */
  get: (input) => call('library.get', input),
  /** @returns {Promise<{components: {builtin: number, community: number, total: number}, slates: number, presentations: number, categories: object, updatedAt?: string}>} */
  stats: () => call('library.stats', {}),
  /** A smart component as its page plays it (server/library/board-play-method.mjs, a method of the page's own). @param {{itemId: string}} input @returns {Promise<{presentation: object|null}>} */
  play: (input) => call('library.play', input),
  /** @param {{status?: LibraryStatus}} [input]
   *  @returns {Promise<{items: Array<LibraryItemDetail & {events: object[]}>}>} the caller's own items */
  mine: (input) => call('library.mine', input),
  /** Before publishing a slate or infographic: its presentation, if any, and whether it is already published (library.mine with shareId).
   *  @param {{shareId: string}} input
   *  @returns {Promise<{presentation: {steps: number, published: boolean}|null}>} */
  presentationOffer: ({ shareId }) => call('library.mine', { shareId }).then((answer) => ({ presentation: answer.presentation ?? null })),
  /** Use an item: a slate or presentation as a new private slate; a component on a new slate or beside a slate's boards.
   *  @param {{itemId: string, version?: number, name?: string, targetShareId?: string, expectedRevision?: number, topic?: string, mode?: 'save'|'preview'}} input
   *  @returns {Promise<{shareId: string|null, revision?: number, boardId?: string, itemId: string, version: number, canvas?: {workshop: object, origin: {x: number, y: number}}}>} */
  fork: async (input) => {
    await asSomeone()
    return call('library.fork', input)
  },
  /** A builder slate: a copy of a component to change, or an empty one (itemId 'new').
   *  @param {{itemId?: string, version?: number}} [input]
   *  @returns {Promise<{shareId: string, revision: number}>} */
  branch: async ({ itemId = 'new', version } = {}) => {
    await asSomeone()
    return call('library.branch', { itemId, ...(version && { version }) })
  },
  /** @param {{shareId: string, boardId?: string, itemId?: string, title: string, summary: string, category?: LibraryCategory, synonyms?: string[], description?: string}} input
   *  @returns {Promise<LibraryStatusResult>} */
  saveDraft: (input) => call('library.saveDraft', input),
  /** @param {{kind: LibraryKind, itemId?: string, shareId?: string, title?: string, summary?: string, description?: string, category?: LibraryCategory, synonyms?: string[], note?: string}} input
   *  @returns {Promise<LibraryStatusResult>} */
  submit: (input) => call('library.submit', input),
  /** @param {{itemId: string}} input @returns {Promise<LibraryStatusResult>} */
  withdraw: (input) => call('library.withdraw', input),
  /** @param {{itemId: string}} input @returns {Promise<{itemId: string, discarded: true}>} */
  discard: (input) => call('library.discard', input),
  /** @param {{itemId: string, message: string}} input @returns {Promise<{itemId: string, eventId: string}>} */
  comment: (input) => call('library.comment', input),
  // ---- library packages (server/library/package.mjs): Download package, Upload, Copy into my install ----
  /** One published item as a library package (a portable .slatebox.json). @param {{itemId: string, version?: number}} input */
  package: (input) => call('packages.get', input),
  /** Bring a package in: an uploaded one, or an item of the Slatebox library (remote.itemId); copy makes your own copy at once.
   *  @param {{package?: object, remote?: {itemId: string, version?: number}, copy?: boolean, publish?: boolean}} input
   *  @returns {Promise<{itemId: string, slug: string, kind: string, status: string, signature: string, copy?: {shareId: string|null, projectId?: string}}>} */
  importPackage: (input) => call('packages.import', input),
  /** The Slatebox library as this server reaches it (live, a kept copy, or the snapshot the image carries).
   *  @param {{kind?: string, q?: string, cursor?: string}} [input] */
  remoteCatalog: (input = {}) => call('packages.remote', input),
  /** Admin › Library: getting more from the Slatebox library on or off, and this server's Slatebox Cloud account (a
   *  Slatebox Cloud API token, or null to forget it). @param {{on?: boolean, cloudToken?: string|null}} input */
  setSync: (input) => call('packages.setSync', input),
  review: {
    /** @param {{status?: 'waiting'|'submitted'|'in_review'|'changes_requested'|'rejected'|'published'|'all', kind?: LibraryKind, source?: 'migration', cursor?: string}} [input] */
    queue: (input) => call('library.review.queue', input),
    /** @param {{itemId: string}} input @returns {Promise<{itemId: string, reviewShareId: string, status: string, reviewStatus: string|null, version: number}>} */
    open: (input) => call('library.review.open', input),
    /** @param {{itemId: string, message: string, history?: Array<{role: 'user'|'assistant', text: string}>, mode?: 'save'|'preview'}} input
     *  @returns {Promise<{itemId: string, reply: string, proposal: {meta: object, edits: object[], check: string[]}, diff: {meta?: object, rules?: string[]}, kept?: boolean}>} */
    refine: (input) => call('library.review.refine', input),
    /** @param {{itemId: string, title?: string, summary?: string, description?: string, category?: LibraryCategory, synonyms?: string[]}} input */
    update: (input) => call('library.review.update', input),
    /** @param {{itemId: string, message?: string}} input @returns {Promise<{itemId: string, status: 'published', publishedVersion: number, url: string}>} */
    approve: (input) => call('library.review.approve', input),
    /** @param {{itemId: string, message: string}} input */
    requestChanges: (input) => call('library.review.requestChanges', input),
    /** @param {{itemId: string, message: string}} input */
    reject: (input) => call('library.review.reject', input),
    /** @param {{itemId: string, message: string}} input */
    unpublish: (input) => call('library.review.unpublish', input),
    /** A public course: @param {{itemId: string, action: 'index'|'staff_pick'|'unindex'|'hide'|'restore', message?: string}} input */
    // a course, presentation or infographic published at once: index, staff pick, hide, restore, list, keep link only
    feature: (input) => call('library.review.feature', input),
  },
}

export default libraryApi
export { libraryApi }
