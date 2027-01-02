// What GET /mcp/view answers with (slate-view.mjs createViewHandler), over the server's own rules.
import { checkCopies } from '../learn/check-copy-meteor.js'
import { slateForView } from '../actions/slate-view.mjs'
import { slateViewModel } from './slate-view.mjs'

export const mcpViewsOf = (deps) => ({
  views: deps.slateViews,
  // as the token that showed it may read it now, in its own team
  readSlate: async (userId, shareId, tokenId) => {
    const { slate, authorized, access } = await deps.authorizeTokenForSlate({ _id: tokenId ?? null, userId, name: null }, shareId, false)
    return authorized ? checkCopies.forReader(slate, access) : null
  },
  draw: (slate) => slateViewModel(slateForView(slate)),
})
