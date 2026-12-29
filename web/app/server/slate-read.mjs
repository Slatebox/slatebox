// readSlate: the one read of a slate, for every surface that reads one (GET /api/v1/slates/{id},
// and through it the MCP get_slate tool and `slatebox read`). The canvas part is the engine's
// readSlate (slateboxjs/operations), built from the write contract's key tables, so an agent
// reads every key it can write. Around it: who may do what here, where the slate lives, its
// comments, its conversation and, on a workshop, the workshop read.
//
// An agent reads what a person in the same role sees, and nothing more: the share link's role
// is the owner's (the Share dialog is), and the
// stored row never leaves (include=full returns the engine's document, without visibility
// flags, access keys or comment markers).
import { withoutStyleMark } from '../imports/api/common/style-mark.mjs'
import { backgroundOf, readSlate as readCanvas, toSlateDocument } from 'slateboxjs/operations'
import { withoutPictureCredits } from '../imports/api/common/picture-credit.mjs'
import { slatePreview } from '../imports/api/common/slate-preview.mjs'
import { canvasStarters } from '../imports/api/common/native-canvas-conversation.mjs'
import { workshopStarters } from '../imports/api/common/workshop-starters.mjs'
import { boardCan } from '../imports/api/common/library.mjs'
import { slateVisibility } from './methods/slate-role.mjs'
import { summarizeWorkshop } from './workshop-operation-api.mjs'
import { boardSummary, firstBoard, slateAsBoard, slateBoards } from '../imports/api/common/slate-boards.mjs'
import { boardEmbed } from '../imports/api/common/slate-embed.mjs'
import { designHere } from '../imports/api/common/design/flag.mjs'
import { readableFont } from '../imports/api/common/offered-font.mjs'
import { leftOutOfRead, readerNotices } from './common/slate-for-reader.mjs'
import { slateForReader } from '../imports/api/common/makers-words.mjs'
import { solidsHere } from '../imports/api/common/solids/flag.mjs'
import { space3dOf } from './common/solid-fields.mjs'
import { drawnDocument } from './common/drawn-document.mjs'

const LIST = /^[^,]+(,[^,]+)*$/
export const SELECTION_INPUT = {
  fields: {
    type: 'string',
    pattern: LIST.source,
    description:
      'Comma-separated note keys to return (id always comes): any key a write sets, and image and comments.',
  },
  ids: { type: 'string', pattern: LIST.source, description: 'Comma-separated note IDs: only these notes.' },
  within: {
    type: 'string',
    pattern: '^-?[0-9.]+,-?[0-9.]+,[0-9.]+,[0-9.]+$',
    description: 'x,y,width,height: only notes lying wholly inside this rectangle.',
  },
  groupId: { type: 'string', minLength: 1, description: 'Only the notes of this group.' },
  q: {
    type: 'string',
    minLength: 1,
    maxLength: 10000,
    description:
      'Notes whose whole text is this, ignoring case and extra spaces: the notes a write naming this text would change.',
  },
  match: { type: 'string', enum: ['exact', 'contains'], description: 'With q: contains searches inside the text.' },
  limit: { type: 'integer', minimum: 1, maximum: 500, description: 'Notes per page (default 100). A page also stops at a size ceiling.' },
  cursor: { type: 'string', minLength: 1, maxLength: 2000, description: 'nextCursor from the page before.' },
}

const list = (value) => (value === undefined ? undefined : value.split(',').map((item) => item.trim()))

/** The engine's selection from the HTTP input; `comments` is the app's own note field. */
/**
 * The slate without the original it keeps from before its first style (options.styleOriginal), and its style without that
 * record's mark: an agent reads the style as it may send it back (update_slate takes no other field).
 */
export function withoutStyleOriginal(slate) {
  if (!slate?.options || (slate.options.styleOriginal === undefined && slate.options.style?.mark === undefined)) return slate
  const { styleOriginal: _kept, ...options } = slate.options
  if (options.style) options.style = withoutStyleMark(options.style)
  return { ...slate, options }
}

export function selectionFrom(input) {
  const fields = list(input.fields)
  const within = input.within === undefined ? undefined : input.within.split(',').map(Number)
  return {
    wantComments: !fields || fields.includes('comments'),
    selection: {
      ...(fields && { fields: fields.filter((field) => field !== 'comments') }),
      ...(input.ids !== undefined && { ids: list(input.ids) }),
      ...(within && { within: { x: within[0], y: within[1], width: within[2], height: within[3] } }),
      ...(input.groupId !== undefined && { groupId: input.groupId }),
      ...(input.q !== undefined && { q: input.q }),
      ...(input.match !== undefined && { match: input.match }),
      ...(input.limit !== undefined && { limit: input.limit }),
      ...(input.cursor !== undefined && { cursor: input.cursor }),
    },
  }
}

// The engine's read, with note key solid left out while 3D is off, and note keys page and design while the design studio
// is: from the notes, and from the words that refuse a field and list the ones there are.
const STUDIO_FIELDS = ['page', 'design']
function readWith(slate, selection, { solids, design }) {
  const off = [...(solids ? [] : ['solid']), ...(design ? [] : STUDIO_FIELDS)]
  if (!off.length) return readCanvas(slate, selection)
  const refused = (field) => (off.includes(field) ? `${field} (${field === 'solid' ? '3D' : 'the design studio'} is off)` : field)
  try {
    const read = readCanvas(slate, { ...selection, ...(selection.fields && { fields: selection.fields.map(refused) }) })
    return { ...read, nodes: read.nodes.map((note) => Object.fromEntries(Object.entries(note).filter(([key]) => !off.includes(key)))) }
  } catch (error) {
    if (typeof error?.message === 'string') error.message = off.reduce((said, key) => said.replace(new RegExp(`, ${key}(?=[,.])`), ''), error.message)
    throw error
  }
}

const isWorkshop = (slate) => slate.creative?.model?.kind === 'workshop'

// The address a reader opens the slate at: the slate's own address for its owner and on a
// public slate, the reader's own invitation otherwise (the users.getSlateAccessUrl rule).
function addressFor(slate, access, origin) {
  const key = !access.isOwner && slateVisibility(slate) !== 'public' && access.grantKey ? access.grantKey : slate.shareId
  return new URL('/canvas/' + key, origin).href
}

const NO_EMBED = Object.freeze({ embedUrl: null, oembedUrl: null })

/**
 * stores: listComments(slateOptionsId) -> [{nodeId, resolved}], findPresentation(selector) -> row,
 * appOrigin() and embedOrigin() -> origins, now() -> ms, embedOf(slate) -> { embedUrl, oembedUrl }: the live
 * embed of the slate's own address when anyone with it may open it signed out, else nulls (server/oembed).
 * solids() -> whether 3D is on here: off, a read says nothing of note key solid or slate key space3d.
 * design() -> whether the design studio is on: off, a read says nothing of note keys page and design.
 */
export function createSlateReader({ listComments, findPresentation, appOrigin, embedOrigin, embedOf = async () => NO_EMBED, now = Date.now, solids = solidsHere, design = designHere }) {
  async function commentCounts(slate) {
    const rows = (slate.options?.id ? await listComments(slate.options.id) : []).filter((row) => !leftOutOfRead(slate, row.nodeId))
    const byNote = new Map()
    let unresolved = 0
    for (const row of rows) {
      const counts = byNote.get(row.nodeId) ?? { count: 0, unresolved: 0 }
      counts.count += 1
      if (!row.resolved) {
        counts.unresolved += 1
        unresolved += 1
      }
      byNote.set(row.nodeId, counts)
    }
    return { byNote, total: { count: rows.length, unresolved } }
  }

  // The published picture of a slate (a slate with a workshop included), which the embed address serves.
  async function canvasEmbed(slate) {
    const row = await findPresentation({ slateShareId: slate.shareId, isPublished: true })
    if (!row) return null
    return boardEmbed(embedOrigin(), slate.shareId)
  }

  // The live slate in a frame (oEmbed): what a page or a wiki shows of its address.
  async function liveEmbed(slate) {
    const found = await embedOf(slate)
    return { embedUrl: found?.embedUrl ?? null, oembedUrl: found?.oembedUrl ?? null }
  }

  /**
   * slate: the stored row. access: {role, canEdit, isOwner, linkRole, grantKey} from the token
   * service (role null for a visitor's read of a public slate reads as READ).
   */
  return async function readSlate(stored, access, input = {}) {
    // The slate as it was before its first style (options.styleOriginal) is the author's to go back
    // to in the browser, never read: it may hold notes deleted since, and is a second copy of each note.
    // The words it was made from are for its owner and whoever may edit it (brief is null for anyone else).
    const whole = slateForReader(withoutStyleOriginal(stored), { isOwner: access.isOwner === true, canEdit: access.canEdit === true })
    // Nor are the pictures' credits one of its notes (they stay in `document`, a copy of the slate, and in every export).
    const slate = withoutPictureCredits(whole)
    const credited = slate !== whole
    const { selection, wantComments } = selectionFrom(input)
    const workshop = isWorkshop(slate)
    // A workshop's lanes and cards are drawn as notes beside the slate's own; read them where
    // the canvas draws them.
    const canvas = readWith(workshop ? slatePreview(slate) : slate, selection, { solids: solids(), design: design() })
    const comments = await commentCounts(slate)
    // A note made without a font holds the engine's default stack ('Arial, sans-serif'): it reads as the
    // font it draws in, so an agent that copies what it read writes a font the operations take.
    const fonts = canvas.nodes.map((node) => (typeof node.fontFamily === 'string' ? { ...node, fontFamily: readableFont(node.fontFamily) } : node))
    const nodes = wantComments
      ? fonts.map((node) => ({ ...node, comments: comments.byNote.get(node.id) ?? { count: 0, unresolved: 0 } }))
      : fonts
    const role = access.role ?? 'READ'
    const conversationAvailable = access.canEdit && (!slate.creative || Boolean(slate.nativeCanvasDrawing))
    const body = {
      shareId: slate.shareId,
      revision: slate.revision ?? 0,
      name: canvas.name,
      description: canvas.description,
      url: addressFor(slate, access, appOrigin()),
      embed: await canvasEmbed(slate),
      ...(await liveEmbed(slate)),
      access: {
        visibility: slateVisibility(slate),
        yourRole: role,
        isOwner: access.isOwner === true,
        canEdit: access.canEdit === true,
        ...(access.isOwner && { linkRole: access.linkRole ?? null }),
        ...(access.isOwner && typeof access.othersCanEdit === 'boolean' && { othersCanEdit: access.othersCanEdit }),
      },
      brief: slate.options?.creationBrief || null,
      background: backgroundOf(slate.options?.containerStyle),
      ...(solids() && { space3d: space3dOf(slate) }),
      // (what is drawn there still takes room)
      bounds: credited ? readCanvas(workshop ? slatePreview(whole) : whole, selection).bounds : canvas.bounds,
      nodeCount: canvas.nodeCount,
      nodes,
      connections: canvas.connections,
      nextCursor: canvas.nextCursor,
      comments: comments.total,
      conversation: {
        available: workshop ? access.canEdit === true : conversationAvailable,
        // A row whose notes are not a list reads as a slate with none, as the engine reads it.
        starters: workshop ? [] : canvasStarters(Array.isArray(slate.nodes) ? slate.nodes : []),
      },
    }
    const notices = readerNotices(slate)
    if (notices.length) body.warnings = notices
    // The board a reader with no board id reads: the first one still on the slate (its first may be deleted: slate-boards.mjs).
    const first = workshop ? firstBoard(slate) : null
    if (first) {
      try {
        body.workshop = summarizeWorkshop(slateAsBoard(slate, first.id), { now: now() })
      } catch {
        throw Object.assign(new Error('This saved workshop could not be read.'), { status: 422, code: 'invalid_workshop' })
      }
      // summarizeWorkshop has validated the model.
      body.conversation.starters = workshopStarters(first.model.workshop)
      // What this board takes, in plain words, each with a phrase that does it (the gear's "What else
      // can this board do?"): for an agent changing the board as a person in focus on it would.
      body.workshop = { ...body.workshop, can: boardCan(first.model.workshop) }
      // Every board on the slate (main first), each read as workshop is: what a workshop operation names by boardId.
      body.boards = slateBoards(slate).map((board) => {
        const view = slateAsBoard(slate, board.id)
        let read
        try { read = board.id === first.id ? body.workshop : { ...summarizeWorkshop(view, { now: now() }), can: boardCan(board.model.workshop) } }
        catch { return { ...boardSummary(board), origin: board.origin, revision: board.revision ?? 0, unreadable: true } }
        return { ...boardSummary(board), origin: board.origin, ...read, revision: board.revision ?? 0 }
      })
    }
    if (input.include === 'full') body.document = toSlateDocument(whole)
    // (a picture of the slate, never the slate: its boards' notes are the boards', and nothing takes it back)
    if (input.drawn === true) body.drawing = drawnDocument(whole)
    return body
  }
}
