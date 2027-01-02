import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { loadSlate } from './slate-access.mjs'
import { shareIdInput } from './slate-schemas.mjs'
import { withoutStyleOriginal } from '../slate-read.mjs'
import { waitingNotes, withoutWaitingNotes } from '../../imports/api/common/waiting-notes.mjs'
import { waitingWords } from '../../imports/api/common/waiting-words.mjs'
import { picturedSlate } from '../common/drawn-document.mjs'
import { slateBoards } from '../../imports/api/common/slate-boards.mjs'
import { slatePreview } from '../../imports/api/common/slate-preview.mjs'
import { withoutPlaceWords } from '../../imports/api/common/design/empty-place.mjs'
import { VIEWER_URI, VIEW_PATH, slateViewModel } from '../mcp/slate-view.mjs'

/**
 * The slate as the canvas draws it for a reader: a workshop's lanes and cards as notes, a plan or a tree as its own drawing
 * (common/drawn-document.mjs), never the pre-style copy, and no
 * note that a board shows only once it is answered. hidden: the ids to leave out, when not only the ones that wait now.
 */
export function drawnSlate(slate, hidden = waitingNotes(slate), how) {
  const own = withoutStyleOriginal(slate), boards = slate?.creative?.model?.kind === 'workshop' || slateBoards(slate).length > 0
  return withoutWaitingNotes(boards ? picturedSlate(own, how) : own, slate, hidden, boards && hidden.size ? slatePreview(own).nodes : undefined)
}
/** The same for a file that leaves Slatebox: a design's place that still waits for a photo is there without "Put your photo here". */
export const slateForFile = (slate) => withoutPlaceWords(drawnSlate(slate))
/** The same for a file of another diagram tool, which holds notes and lines and no drawings: a tree's branches and a plan's arrows are lines there. */
export const slateForDiagram = (slate) => withoutPlaceWords(drawnSlate(slate, undefined, { asLines: true, ground: 'none' }))
/** The same for a view inside a conversation, which shows the slate's background color and neither its gradient nor its photo. */
export const slateForView = (slate) => drawnSlate(slate, undefined, { ground: 'color' })

// show_slate: the slate drawn inside the conversation (an MCP Apps view, server/mcp/slate-view.mjs).
// The read check is get_slate's (loadSlate). The view token it mints is read-only, for this slate
// and this account, and lapses in 15 minutes; on the show_slate tool an MCP host keeps it (and the
// picture) out of the model's context. Asking again mints a fresh one. A script run in this
// server's sealed runner (principal.runId) gets no token: a script's result goes to the model as
// text. The show_slate tool's own run (principal.typedTool, set by server/mcp/endpoint.mjs) does.
// The slatebox-mcp package's runner ('local') keeps the token for its own show_slate and removes it
// from its exec tool's results itself (packages/slatebox-mcp/src/exec/result.js).
export default defineAction({
  id: 'slates.view',
  // One word: the exec description lists every slates method in full within its 3,500 characters.
  title: 'Show',
  description:
    'Show a slate you can open to the person: its name, address (url), revision, note count and whether you may edit it, and the picture the view draws (picture: notes and lines). On an MCP host that draws views, the slate appears in the conversation and keeps itself up to date.',
  toolset: 'slates',
  kind: 'read',
  scope: 'slates:read',
  principals: ['agent'],
  mounts: { http: { method: 'GET', path: '/slates/{shareId}/view', operationId: 'getSlateView' } },
  input: { type: 'object', properties: { shareId: shareIdInput }, required: ['shareId'], additionalProperties: false },
  output: {
    type: 'object',
    properties: {
      shareId: { type: 'string' },
      name: { type: 'string' },
      url: { type: 'string', format: 'uri', description: 'The address you open the slate at.' },
      revision: { type: 'integer', minimum: 0 },
      nodeCount: { type: 'integer', minimum: 0 },
      canEdit: { type: 'boolean' },
      view: {
        type: 'object',
        description: 'What the view refreshes with. Not given to an exec script.',
        properties: {
          token: { type: 'string', description: 'The view token: a credential, never log it or show it.' },
          expiresAt: { type: 'integer', description: 'When the token lapses, ms since the epoch.' },
          url: { type: 'string', format: 'uri', description: 'GET it with Authorization: Bearer <token> for the picture as it is now.' },
        },
        required: ['token', 'expiresAt', 'url'],
      },
      picture: {
        type: 'object',
        description: 'What the view draws: name, background, nodes [{id, x, y, w, h, text, shape, fill, stroke, color, ...}], lines [{from, to, label, ...}], truncated.',
      },
    },
    required: ['shareId', 'name', 'url', 'revision', 'nodeCount', 'canEdit', 'picture'],
  },
  load: loadSlate(false),
  tool: {
    name: 'show_slate',
    title: 'Show a slate',
    description: 'Show a slate (a diagram, mind map, plan or board) to the person in the conversation, with a link that opens it in Slatebox. Use it after creating or editing a slate.',
    ui: VIEWER_URI,
    // Core: a host that draws the slate in the conversation (MCP Apps) finds this tool in the default list.
    core: true,
  },
  async handler(principal, input, { deps, resource: slate, access }) {
    if (!deps.slateViews || !deps.appOrigin) throw problem(503, 'unavailable', 'This server cannot show slates in a conversation.')
    const read = await deps.readSlate(slate, access, { limit: 1, fields: 'text' })
    // (the picture leaves the notes a board hides out for everyone; whoever only reads is told by the read already)
    const drawn = slateForView(slate), warnings = [...(read.warnings || []), ...waitingWords(drawn.waiting)]
    const shown = {
      shareId: read.shareId,
      name: read.name,
      url: read.url,
      revision: read.revision,
      nodeCount: read.nodeCount,
      canEdit: Boolean(read.access?.canEdit),
      picture: slateViewModel(drawn),
      ...(warnings.length && { warnings }),
    }
    // A script's result is text the model reads: no credential goes into it.
    if (principal.runId && principal.typedTool !== 'show_slate' && principal.execSurface !== 'local') return shown
    const { token, expiresAt } = await deps.slateViews.mint({
      userId: principal.userId, tokenId: principal.tokenId ?? null, slateId: slate._id ?? null, shareId: slate.shareId,
    })
    return { ...shown, view: { token, expiresAt, url: new URL(VIEW_PATH, deps.appOrigin()).href } }
  },
})
