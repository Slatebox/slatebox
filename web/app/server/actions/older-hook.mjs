// The diagram round trip's hooks (packages/slatebox-mcp/src/roundtrip/hook.mjs) stay as they were installed on people's
// computers. Those before "roundtrip/2" read a 404 as "the owner deleted this slate" and give the diagram up; a 403 they word as
// "You can no longer edit this slate" and look again. So a slate they can't open is a 403 to them, and stays 404 where it waits
// in the person's own trash.
import { ActionError, problem } from './errors.mjs'
import { SAME_ANSWER_MS, sameTime } from './slate-access.mjs'

const OLDER = /^slatebox-mcp\/\S+ roundtrip$/

/** The refusal as this caller reads it. began: when the request came. trash: { lookup } (server/trash/core.mjs). */
export async function refusalForHook(error, { req, principal, began, trash = null }) {
  const shareId = req.params?.shareId ?? req.body?.shareId
  if (principal?.kind !== 'agent' || typeof shareId !== 'string' || !OLDER.test(req.get('user-agent') || '')) return error
  if (!(error instanceof ActionError) || error.status !== 404 || error.code !== 'not_found') return error
  const waiting = await trash?.lookup?.({ userId: principal.userId, kind: 'user' }, shareId).catch(() => null)
  await sameTime(began, 2 * SAME_ANSWER_MS)
  return waiting?.mayRestore ? error : problem(403, 'forbidden', 'You can no longer edit this slate on Slatebox.')
}
