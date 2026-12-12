// slates.remove (the Slates page's Delete, the canvas and slate menus' Delete): a batch of the
// slates.delete action, once per slate, so the web deletes by the one rule the API, MCP, exec and
// Ask Slatebox delete by (actions/slate-delete.mjs: the slate's owner, or the owner of its project).
// Runs without Meteor: methods/slates.js passes the registry, the session's principal and the rows.
import { problem } from '../actions/errors.mjs'

// What the page shows when nothing was deleted: who may delete, in the words the mixed-batch warning uses.
export const NOT_DELETABLE = 'Only a slate\'s owner, or the owner of its project, can delete it.'

const isId = (value) => typeof value === 'string' && value.length > 0 && value.length <= 128

// slateRows(ids) -> [{ _id, shareId }]: the slates those ids name. Answers { deleted: n } when at
// least one was deleted; a batch that deleted nothing (signed out, nobody's slate, none deletable)
// is refused with a 403, never answered as a success.
export async function removeSlates({ registry, slateRows }, principal, slateIds) {
  const ids = Array.isArray(slateIds) ? [...new Set(slateIds.filter(isId))] : []
  let deleted = 0
  if (principal && ids.length > 0) {
    for (const row of await slateRows(ids)) {
      if (!isId(row?.shareId)) continue
      try {
        const result = await registry.run(principal, 'slates.delete', { shareId: row.shareId })
        if (result?.body?.deleted) deleted += 1
      } catch (error) {
        // A slate the person may not delete is skipped; a failure of this server is not.
        if (!(error?.status >= 400 && error.status < 500)) throw error
      }
    }
  }
  if (deleted === 0) throw problem(403, 'forbidden', NOT_DELETABLE)
  return { deleted }
}
