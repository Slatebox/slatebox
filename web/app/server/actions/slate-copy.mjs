// Copy a slate the caller can open into a new private slate of theirs. The server builds the
// copy and stores it through the save core; no browser writes the slates collection.
import { withoutStyleMark } from '../../imports/api/common/style-mark.mjs'
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { shareIdInput } from './slate-schemas.mjs'
import { LEFT_OUT_OF_COPY } from '../../imports/api/common/copy-left-out.mjs'
import { slateBoards } from '../../imports/api/common/slate-boards.mjs'
import { copyAllowed } from '../../imports/api/common/viewer-copy.mjs'
import { holdsExplanations } from '../common/quiet-boards.mjs'
import { holdsWaiting } from '../common/slate-for-reader.mjs'
import { COPY_LEFT_OUT, slateForCopy } from '../common/copy-for-reader.mjs'
import { deckForReader } from '../methods/hidden-decks.mjs'
import { MAKERS_WORDS } from '../../imports/api/common/makers-words.mjs'

// Whether a quiz on the slate has a reason beside a question, which a reader's copy goes without.
const explained = (slate) => slateBoards(slate).some((board) => holdsExplanations(board.model.workshop))

// What belongs to the source, not to a copy: its identity, sharing, links, counters and history.
// `library` (a builder or review slate's mode) is the source's; `libraryOrigin` (the library item a
// slate was forked from) is not listed: it carries through every later copy, the provenance chain.
// `projectId` (the project the source sits in) is the source's: a copy goes where its maker puts it.
// So is who had the source before (`formerOwnerId`), or whom it is held for (roster/held-slates.mjs): a copy is its maker's.
// Whose class its words are from (`classCopyFrom`) is told anew for the copy (classroom/outside-search.mjs copyMark).
export const sourceOnly = ['_id', 'shareId', 'userId', 'orgId', 'created', 'lastSaved', 'revision', 'recentTouches', 'solidGone', 'roomTime', 'emptySaves',
  'sharingRevision', 'nativeConversationRevision', 'lastNativeCanvasProposal', 'livePresentation', 'archivedDate', 'library', 'projectId',
  'formerOwnerId', 'heldOwnerId', 'held', 'wentWithClass', 'classCopyFrom']
// The source's own sharing and search fields, and what belongs to its author's work on it: their own
// words to the agent and the files they gave it (makers-words.mjs), the address of their slate above it (up), the
// Google Doc it was last exported to with that export's rendered images, and the slate as it was before
// its first style (styleOriginal: it may hold notes its author deleted since; a copy's original is the
// copy as made, kept when the copy first wears a style).
export const sourceOnlyOptions = ['url_name', 'accessKey', 'allowCollaboration', 'allowCopy', 'isSharing', 'searchName', 'searchDescription', 'searchText',
  ...MAKERS_WORDS, 'up', 'lastSavedGoogleDocUrl', 'staticImage', 'staticImageTimestamp', 'staticFrameImage', 'styleOriginal',
  // a published course's slate mark (server/learn/course-publish.mjs): a copy is an ordinary slate its maker shares as
  // they like, never one capped at READ for everyone but its owner
  'learn']

// A copy is an ordinary slate: none of the retired template, community or featured flags, whatever its source had.
const templateOptions = ['isTemplate', 'templateApproved', 'templateMarkdown', 'templateTags', 'tags', 'basedOnTemplate', 'templateName', 'isCommunity', 'isFeatured']

/**
 * The security properties' changed is the source's revision they last changed at. A new slate
 * starts at revision 1, so a copy that kept it would refuse security.set's expectedRevision until
 * its own revision passed the source's: the copy's properties start without it.
 */
export function withoutSecurityRevision(copy) {
  if (copy.security && typeof copy.security === 'object') {
    copy.security = { ...copy.security }
    delete copy.security.changed
  }
  return copy
}

/** The new slate's document, before the save core stores it. */
export function copyDocument(source, { id, shareId, user, now, name, libraryOrigin, placement = null }) {
  const copy = structuredClone(source)
  for (const key of sourceOnly) delete copy[key]
  copy.options = { ...copy.options }
  for (const key of sourceOnlyOptions) delete copy.options[key]
  for (const key of templateOptions) delete copy.options[key]
  if (copy.options.style) copy.options.style = withoutStyleMark(copy.options.style)
  copy.nodes = Array.isArray(copy.nodes) ? copy.nodes : []
  withoutSecurityRevision(copy)
  if (copy.creative) copy.creative.revision = 0
  // Each further board starts over too (boards S4a): its revision from 0, without the source's Undo records
  // (which name the source's authors and revisions) or its trades, and the slate's counter for all boards
  // from 0. The board ids already given out (boardSeq) stay given out.
  if (copy.boards && typeof copy.boards === 'object') {
    for (const board of Object.values(copy.boards)) {
      if (!board || typeof board !== 'object') continue
      board.revision = 0
      delete board.undo
      delete board.trades
    }
  }
  if (copy.boardsRevision !== undefined) copy.boardsRevision = 0
  // A fork of a library item remembers it (and so does every later copy of the fork).
  if (libraryOrigin) copy.libraryOrigin = { ...libraryOrigin }
  if (name) copy.options.name = name
  Object.assign(copy.options, {
    id,
    // Sharing belongs to the source. The new owner shares the copy separately.
    isPrivate: true, isUnlisted: false, isPublic: false,
  })
  // In a project (placement, checked by place.mjs): the project's team's, as every slate in it.
  const orgId = placement?.projectId ? placement.orgId : user.orgId
  return {
    ...copy,
    _id: id,
    userId: user._id,
    ...(orgId && { orgId }),
    ...(placement?.projectId && { projectId: placement.projectId }),
    shareId,
    created: now,
    lastSaved: now,
  }
}

export default defineAction({
  id: 'slates.copy',
  title: 'Copy slate',
  description:
    'Make a private copy of a slate you may edit, a public slate, or a slate whose presentation is published publicly. Someone who may only view a private slate cannot copy it, nor a public one whose owner turned copying off. The copy is an ordinary private slate, in none of your projects unless projectId names one you can edit. A published presentation of the slate is copied with it as a private presentation of the copy. To use something from the library, fork it (library.fork).',
  toolset: 'slates',
  kind: 'write',
  scope: 'slates:write',
  principals: ['person', 'guest', 'agent'],
  // A retried copy answers the first copy instead of making another.
  idempotency: 'optional',
  // A token copies by its account's rule, the one the app applies (resolveSlateForUser).
  mounts: { ddp: true, http: { method: 'POST', path: '/slates/{shareId}/copy', operationId: 'copySlate' } },
  tool: { name: 'copy_slate', title: 'Copy a slate', description: 'Make a private copy of a slate the person may edit, or of a public slate (such as a template to start from), and return the copy\'s id.' },
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      name: { type: 'string', minLength: 1, maxLength: 200 },
      projectId: { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$', description: 'Put the copy in this project or folder (you need to be an editor of it).' },
    },
    required: ['shareId'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: { shareId: { type: 'string' }, revision: { type: 'integer', minimum: 1 } },
    required: ['shareId', 'revision'],
  },
  async load(principal, input, { deps, inPage }) {
    // in a page, an edit link of the slate's project copies too, as an edit link of the slate itself does
    const found = await deps.resolveSlateForUser(input.shareId, principal.userId, { inPage: inPage === true })
    if (!found?.canRead) throw problem(404, 'not_found', 'Slate not found or unavailable.')
    const presentation = await deps.publishedPresentation(found.slate.shareId)
    // Who may copy: an editor (the owner and team admins included), anyone for a public slate or
    // a slate whose presentation is public. A view invitation alone has never allowed a copy. The
    // owner copies their own slate out of a read-only archive (last term's class) too: it is theirs.
    // An owner who turned copying off (options.allowCopy false, slateAccess.setCopy) leaves the copy to those who may edit.
    const owner = Boolean(principal.userId) && found.slate.userId === principal.userId
    if (!found.canEdit && !owner && found.slate.options?.isPublic !== true && presentation?.isPublic !== true)
      throw problem(404, 'not_found', 'Slate not found or unavailable.')
    if (!found.canEdit && !owner && !copyAllowed(found.slate.options))
      throw problem(403, 'copy_off', 'The owner of this slate turned off copying.')
    // (their own presentation of it as they left it, published or not; else the one its link plays)
    const mine = found.canEdit || owner ? await deps.ownPresentationToCopy?.(found.slate.shareId, principal.userId) : null
    if (found.canEdit || owner) return { source: found.slate, presentation: mine ?? presentation, whole: true }
    // Anyone else copies what a reader of it is given, the talk with it: what a board hides by now stays with the slate, a
    // course's check being as every learner starts it. When that can't be told, there is no copy.
    try {
      const stored = deps.checkCopies ? await deps.checkCopies.start(found.slate) : found.slate, source = slateForCopy(stored)
      return { source, presentation: presentation && deckForReader(presentation, stored), whole: false, leftOut: [...(source !== stored ? [COPY_LEFT_OUT] : []), ...(explained(found.slate) ? [LEFT_OUT_OF_COPY.explanations] : [])] }
    } catch { throw problem(503, 'try_again', 'This slate could not be copied. Try again in a moment.') }
  },
  async handler(principal, input, { deps, now, resource: { source, presentation, whole, leftOut } }) {
    const user = await deps.loadUser(principal.userId)
    if (!user) throw problem(404, 'not_found', 'Slate not found or unavailable.')
    const placement = input.projectId !== undefined ? await deps.placeSlate(user, input.projectId, { token: principal.kind === 'agent' }) : null
    const shareId = await deps.generateShareId()
    const id = deps.newId()
    const row = copyDocument(source, {
      id, shareId, user, now: now(),
      name: input.name,
      placement,
    })
    // a copy of a class slate says so, for the server alone: the agent looks for no pictures or icons there either
    Object.assign(row, await deps.classCopyMark?.({ slateId: source._id }))
    const made = await deps.saveCore.create({ row, actor: principal, source: 'copy', classChecked: true })
    await deps.forgetOpened?.(source) // (a blank slate someone copied shows in My slates: server/slates-opened)
    // A slate's presentation goes with it (load), as a private presentation of the copier's. A
    // workshop's presentation is a snapshot of its own workshop and is copied by its own route.
    if (presentation && !presentation.workshop)
      await deps.copyPresentation(presentation, { shareId, sourceShareId: source.shareId, user, now: now(), whole })
    // whoever copied it without its hidden notes, or the reasons of its quiz, is told so; an agent, what a whole copy holds that the slate still hides
    const warnings = leftOut?.length ? leftOut : principal.kind === 'agent' ? holdsWaiting(source) : []
    return { shareId, revision: made.revision, ...(warnings.length && { warnings }) }
  },
})
