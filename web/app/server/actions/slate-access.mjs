// Loads the slate an action names and checks the caller may read it, or write it.
// The rule is the one authorizeTokenForSlate applies; it is not repeated per action.
// What the caller may do there (role, canEdit, isOwner ...) is left on ctx.access for the read.
import { problem } from './errors.mjs'
import { tokenLike } from './principal.mjs'

// A person in the app (Ask Slatebox) by the session's rule, an agent by its token's: the same slate either way.
// ctx.access carries canEdit and isOwner for the handler, as loadSlate leaves them for a token.
// byProjectLink: the action also takes the project link the page was opened with (ctx.projectKey, server/actions/ddp.mjs).
export const loadSlateForCaller = (write, { byProjectLink = false } = {}) => async (principal, input, ctx) => {
  if (principal.kind !== 'person') return loadSlate(write)(principal, input, ctx)
  const found = await ctx.deps.resolveSlateForUser(input.shareId, principal.userId, { projectKey: byProjectLink ? ctx.projectKey : null })
  if (!found?.slate || !found.canRead) throw problem(404, 'not_found', 'Slate not found or unavailable.')
  if (write && !found.canEdit) throw problem(403, 'forbidden', 'Slate not found or unavailable.')
  ctx.access = { canEdit: Boolean(found.canEdit), isOwner: found.slate.userId === principal.userId, role: found.canEdit ? 'EDIT' : found.role || 'VIEW' }
  return found.slate
}

export const loadSlate = (write) => async (principal, input, ctx) => {
  const { slate, authorized, access } = await ctx.deps.authorizeTokenForSlate(
    tokenLike(principal),
    input.shareId,
    write
  )
  if (authorized) {
    ctx.access = access
    return slate
  }
  // A visitor reads public slates only, and learns nothing about any other.
  if (principal.kind === 'visitor')
    throw problem(401, 'unauthorized', 'A valid Slatebox API token is required.')
  throw slate
    ? problem(403, 'forbidden', 'Slate not found or unavailable.')
    : problem(404, 'not_found', 'Slate not found or unavailable.')
}
