// Loads the slate an action names and checks the caller may read it, or write it.
// The rule is the one authorizeTokenForSlate applies; it is not repeated per action.
// What the caller may do there (role, canEdit, isOwner ...) is left on ctx.access for the read, and the slate as it is stored on
// ctx.stored, for what the server works out of it alone (grading an answer: learn.mjs); nobody is answered with it.
import { problem } from './errors.mjs'
import { tokenLike } from './principal.mjs'
import { slateForReader } from '../common/slate-for-reader.mjs'
import { openComments, whoOf } from '../../imports/api/common/open-comments.mjs'

// What a page is given of a slate it has open: whole, for its canvas shows a note its board keeps back once this person has
// answered; or, on a course's knowledge check they have not answered, without those notes (learn/check-copy.mjs, as
// slates.open gives it). For every action that finds a page's slate itself. found: deps.resolveSlateForUser's answer.
export const slateForPage = async (found, principal, { deps }) =>
  (found.canEdit || !deps.checkCopies ? found.slate : (await deps.checkCopies.open(found.slate, { _id: principal.userId, isAnonymous: principal.kind === 'guest' })).slate)

// What a read that is no page's is given: without the notes a board keeps back, and a course's knowledge check as every learner
// starts it (learn/check-copy.mjs). access: { canEdit, isOwner }.
export const slateForRead = async (slate, access, { deps }) => (deps.checkCopies ? deps.checkCopies.forReader(slate, access) : slateForReader(slate, access))

// A person in the app (Ask Slatebox) by the session's rule, an agent by its token's: the same slate either way.
// ctx.access carries canEdit and isOwner for the handler, as loadSlate leaves them for a token.
// byProjectLink: the action also takes the project link the page was opened with (ctx.projectKey, server/actions/ddp.mjs).
export const loadSlateForCaller = (write, { byProjectLink = false } = {}) => async (principal, input, ctx) => {
  if (principal.kind !== 'person') return loadSlate(write)(principal, input, ctx)
  const began = performance.now()
  const found = await ctx.deps.resolveSlateForUser(input.shareId, principal.userId, { projectKey: byProjectLink ? ctx.projectKey : null, inPage: byProjectLink && ctx.inPage === true })
  if (!found?.slate || !found.canRead) {
    await sameTime(began)
    throw problem(...NOT_THERE)
  }
  if (write && !found.canEdit) throw problem(403, 'forbidden', 'Slate not found or unavailable.')
  ctx.access = { canEdit: Boolean(found.canEdit), isOwner: found.slate.userId === principal.userId, role: found.canEdit ? 'EDIT' : found.role || 'VIEW', ...(found.canEdit && { cameBy: input.shareId }) }
  if (ctx.inPage !== true) return slateForRead(found.slate, ctx.access, ctx)
  return slateForPage(found, principal, ctx)
}

// What asks the Slatebox agent, asked by someone who has the slate open by a project's link and no right of their own on it.
export const ownRightRequired = () => problem(403, 'own_right_required', 'Only people this project is shared with by name can ask Slatebox for this.')

// How long a refusal takes at least: finding no slate is quicker than finding one and asking who may open it.
export const SAME_ANSWER_MS = 150
export const sameTime = (began, ms = SAME_ANSWER_MS) => new Promise((resolve) => setTimeout(resolve, Math.max(0, ms - (performance.now() - began))))
const NOT_THERE = [404, 'not_found', 'Slate not found or unavailable.']

/**
 * The slate a caller may read, or write: { slate, access }. Refused, everybody reads one answer after the same time for a slate
 * they can't open. Where they may read the slate and only not change it, 403.
 */
export async function slateForToken(principal, shareId, write, deps) {
  const began = performance.now()
  const { slate, authorized, access } = await deps.authorizeTokenForSlate(tokenLike(principal), shareId, write)
  if (authorized) return { slate, access }
  if (slate && access?.role) throw problem(403, 'forbidden', 'Slate not found or unavailable.')
  await sameTime(began)
  // A visitor reads public slates only, and is asked for a token for any other.
  if (principal.kind === 'visitor') throw problem(401, 'unauthorized', 'A valid Slatebox API token is required.')
  throw problem(...NOT_THERE)
}

export const loadSlate = (write) => async (principal, input, ctx) => {
  const { slate, access } = await slateForToken(principal, input.shareId, write, ctx.deps)
  ctx.access = access
  ctx.stored = slate
  return slateForRead(slate, access, ctx)
}

/**
 * loadSlate(false) for what makes a file of a slate, and also whoever may edit it by a link, which a token never carries:
 * the page offers them the file (Ask Slatebox's Download card), so it is made. Someone who only views or comments by a link
 * is refused as before. ctx.access.cameBy: the address somebody who may edit it came by, for the file's own address
 * (export-files.mjs); loadSlateForCaller says it too.
 */
export const loadSlateForFile = async (principal, input, ctx) => {
  const began = performance.now()
  try {
    return await loadSlate(false)(principal, input, ctx)
  } catch (refused) {
    if (principal.kind !== 'person' || ![403, 404].includes(refused?.status) || !ctx.deps.resolveSlateForUser) throw refused
    const found = await ctx.deps.resolveSlateForUser(input.shareId, principal.userId)
    if (!found?.slate || !found.canEdit) {
      await sameTime(began, 2 * SAME_ANSWER_MS)
      throw refused
    }
    ctx.access = { canEdit: true, isOwner: found.slate.userId === principal.userId, role: 'EDIT', cameBy: input.shareId }
    return slateForRead(found.slate, ctx.access, ctx)
  }
}

/**
 * This slate's notes with an open comment by a person, for what would take notes away unasked (an undo, a sync): those stay, and are
 * named. → Map(noteId → 'Ben commented on it'), the names as this caller may read them.
 */
export async function commentedNotes(deps, slate, principal) {
  const rows = (await deps.comments?.list?.({ slateId: slate._id, slate, readerId: principal.userId, unresolved: true, all: true })) ?? []
  return new Map([...openComments(rows)].map(([id, names]) => [id, `${whoOf(names)} commented on it`]))
}
