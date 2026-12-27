// Public domain and CC0 pictures, found and put on a slate (server/pictures): pictures.search and slates.addPicture. The chat's
// card and an agent on the API call these two; the style bar's Picture and the slate's background use the same search and the
// same copy through images.search and images.use.
//   - Free to use: public domain or CC0 (the Art Institute of Chicago, the Cleveland Museum of Art, The Met, and Openverse
//     where the server has its own key). Never Google's results, which come with no license.
//   - Kept: slates.addPicture takes an id, never an address, copies the picture into this server's file store and
//     adds a picture note that carries its credit and license (the note's cite).
//   - An agent has both through exec, describe, REST and the typed client, and may use them only where the operator lets agents
//     (pictures/choice.mjs `agents`); their own tools wait (heldTool, scripts/held-tools.mjs).
import { photoNoteSize } from 'slateboxjs/operations'
import { citeWithPicture, creditLine } from '../../imports/api/common/picture-credit.mjs'
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { loadSlateForCaller } from './slate-access.mjs'
import { shareIdInput } from './slate-schemas.mjs'
import { canvasEdit, refuseWhilePaused, showAgent } from './slate-operations.mjs'
import { noteIdInput, pictureChange, pictureNote } from './photos.mjs'

const service = (deps) => {
  if (!deps.pictures) throw problem(503, 'unavailable', 'Picture search is not available on this server.')
  return deps.pictures
}

const STATUS = { register: [403, 'register'], invalid: [400, 'invalid_request'], 'too-many': [429, 'rate_limited'], 'not-configured': [503, 'pictures_off'], classroom_blocked: [403, 'classroom_blocked'], team_blocked: [403, 'team_blocked'], search_off: [403, 'search_off'], 'search-failed': [503, 'pictures_unavailable'] }
// The picture service refuses in words for the person (methods/images.js); the meter's refusals pass as they are (402).
async function said(work) {
  try {
    return await work()
  } catch (error) {
    const known = STATUS[error?.error]
    if (known && !error.details?.pay) throw problem(...known, error.reason || error.message)
    throw error
  }
}

const creditOut = {
  type: 'object',
  description: 'Where the picture is from and its license.',
  properties: {
    id: { type: 'string' }, title: { type: 'string' }, by: { type: 'string' }, date: { type: 'string' },
    source: { type: 'string' }, page: { type: 'string' }, license: { type: 'string' }, licenseUrl: { type: 'string' },
  },
}

export const picturesSearch = defineAction({
  id: 'pictures.search',
  title: 'Find pictures',
  description:
    'Find public domain and CC0 pictures from the Art Institute of Chicago, the Cleveland Museum of Art and The Metropolitan Museum of Art, and photographs from Openverse on a server set up for it. The works are free to use, also commercially; people and brands shown may have rights of their own. Use one to three plain English words, such as lighthouse. For agents it is off (pictures_off) until the server\'s administrator turns it on for them, and student accounts never have it. Agents then get only pictures whose museum labeled them with something plain, such as animals, plants, landscapes, buildings or maps, so many words find none. Each picture has an id for slates.addPicture and a credit with its license. Counted like other picture searches. Nothing but the search words is sent to a collection.',
  toolset: 'slates',
  heldTool: true,
  words: 'free stock photo photos image art museum painting illustration public domain',
  tool: { name: 'find_pictures', title: 'Find free pictures', description: 'Find public domain and CC0 pictures from museums, each with its credit and an id for add_picture.' },
  kind: 'read',
  scope: 'slates:read',
  principals: ['person', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/pictures', operationId: 'searchPictures' } },
  openWorld: true,
  input: {
    type: 'object',
    properties: {
      q: { type: 'string', minLength: 1, maxLength: 120, description: 'Words for what the picture shows.' },
      page: { type: 'integer', minimum: 0, maximum: 2, default: 0 },
      shareId: { ...shareIdInput, description: 'The slate the pictures are for. An agent names it: it finds none for a class slate.' },
      previews: { type: 'boolean', default: false, description: 'Send each picture\'s small preview too, as a data: URL of a few kilobytes.' },
    },
    required: ['q'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      pictures: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string', description: 'What slates.addPicture takes.' },
            title: { type: 'string' },
            width: { type: 'integer' },
            height: { type: 'integer' },
            preview: { type: 'string' },
            credit: creditOut,
          },
          required: ['id', 'title', 'credit'],
        },
      },
      more: { type: 'boolean' },
      notice: { type: 'string', description: 'Words to show with the pictures, when their source asks for it.' },
    },
    required: ['pictures', 'more'],
  },
  async handler(principal, input, { deps }) {
    const found = await said(() => service(deps).search(principal, { query: input.q, page: input.page ?? 0, shareId: slateFor(principal, input) }))
    return {
      pictures: found.items.map((item) => ({
        id: item.id, title: item.title || 'Untitled', credit: item.credit,
        ...(item.width && { width: item.width }), ...(item.height && { height: item.height }),
        ...(input.previews && item.thumbnail && { preview: item.thumbnail }),
      })),
      more: found.more,
      ...(found.notice && { notice: found.notice }),
    }
  },
})

// In the app's chat the slate is the one the chat is on, whatever the agent's program names (exec/conversation.mjs asked).
const slateFor = (principal, input) => principal.asked?.shareId ?? input.shareId ?? null

// Refused before anything is fetched: half a position, or a position for a note that has one.
function askedPlace(input) {
  if ((input.x === undefined) !== (input.y === undefined)) throw problem(400, 'invalid_request', 'Send x and y together, or neither.')
  if (input.noteId && input.x !== undefined) throw problem(400, 'invalid_request', 'A note keeps its place when its picture changes. Send noteId, or x and y, not both.')
}

export const slatesAddPicture = defineAction({
  id: 'slates.addPicture',
  title: 'Add a found picture',
  description:
    'Add a picture from pictures.search to a slate you can edit, as a picture note. It is copied into this server\'s file store, so it stays when the collection changes, and the note keeps its credit and license. x and y place its top-left corner; without them it goes beside the slate\'s notes. noteId puts it in a note that is there instead, which keeps its place, size, shape, words and lines. A new note is 320 on its longer side. One save, like slates.applyOperations; mode "preview" stores nothing. Added by an agent, the note is a live suggestion (202, outcome "suggested") for people on the slate to keep or discard, unless a person lets that agent edit directly.',
  toolset: 'slates',
  heldTool: true,
  words: 'free stock photo image art museum painting insert replace swap',
  tool: { name: 'add_picture', title: 'Add a found picture', description: 'Add a picture from find_pictures to a slate, or put it in a note that is there. It is copied and keeps its credit.' },
  kind: 'write',
  scope: 'slates:write',
  principals: ['person', 'agent'],
  mounts: { ddp: true, http: { method: 'POST', path: '/slates/{shareId}/pictures', operationId: 'addPictureNote' } },
  modes: ['save', 'preview'],
  idempotency: 'optional',
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      pictureId: { type: 'string', minLength: 5, maxLength: 80, description: 'A picture\'s id from pictures.search, such as met:437329. An agent can add only what its own search may show, where it is on for agents.' },
      noteId: noteIdInput,
      x: { type: 'number', minimum: -1000000, maximum: 1000000, description: 'The note\'s left edge, in canvas units. Send with y.' },
      y: { type: 'number', minimum: -1000000, maximum: 1000000, description: 'The note\'s top edge, in canvas units. Send with x.' },
    },
    required: ['shareId', 'pictureId'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      ok: { type: 'boolean' },
      mode: { type: 'string' },
      shareId: { type: 'string' },
      revision: { type: 'integer' },
      message: { type: 'string' },
      nodeId: { type: 'string', description: 'The picture note\'s id.' },
      url: { type: 'string', description: 'The stored picture\'s address.' },
      width: { type: 'integer' },
      height: { type: 'integer' },
      credit: creditOut,
      outcome: { type: 'string', enum: ['saved', 'suggested'], description: 'suggested: added by an agent, the note is shown live on the slate for a person to keep or discard; nothing is saved yet.' },
      suggestion: { type: 'object', description: 'outcome suggested: the suggestion (actionId, items) as list_suggestions gives it.' },
      report: { type: 'object' },
    },
    required: ['ok', 'shareId', 'message', 'url', 'width', 'height', 'credit'],
  },
  load: loadSlateForCaller(true),
  // An agent's call refused here is never held for its person first; every call is checked again in the handler.
  precheck: (_principal, input) => askedPlace(input),
  async handler(principal, input, ctx) {
    askedPlace(input)
    await refuseWhilePaused(principal, ctx)
    const { deps, resource: slate } = ctx
    const pictures = service(deps)
    const preview = ctx.mode === 'preview'
    const into = input.noteId ? pictureNote(slate, input.noteId) : null
    const picture = await said(() => pictures.take(principal, { id: input.pictureId, shareId: slateFor(principal, input), dryRun: preview }))
    const { url, width, height, credit } = picture
    const photo = { url, width, height, alt: credit.title.slice(0, 300) }
    const size = photoNoteSize(width, height)
    let result
    try {
      result = await canvasEdit(principal, {
        shareId: input.shareId,
        plan: {
          message: `Added ${credit.title === 'Untitled' ? 'a picture' : `"${credit.title.slice(0, 80)}"`}. ${credit.source}, ${credit.license}.`,
          operations: [into ? pictureChange(into, photo, citeWithPicture(into.cite, url, credit)) : { kind: 'add_nodes', count: 1, photo, width: size.width, height: size.height, ...(input.x !== undefined && { x: input.x, y: input.y }), style: { cite: citeWithPicture(null, url, credit) } }],
        },
        userMessage: `Add picture: ${creditLine(credit)}`.slice(0, 200),
        // Adding a note never conflicts, so it is made on the revision as read.
        expectedRevision: slate.revision ?? 0,
      }, ctx)
    } catch (error) {
      // Nothing points at a picture whose note was not saved.
      if (!preview) await pictures.remove(picture.key).catch(() => {})
      throw error
    }
    const body = result.body
    if (!preview && principal.kind === 'agent' && result.status === 201) await showAgent(principal, slate, body, deps)
    return {
      status: result.status,
      body: {
        ok: true, mode: ctx.mode, shareId: body.shareId, revision: body.revision, message: body.message,
        nodeId: into?.id ?? body.report?.created?.[0] ?? body.suggestion?.items?.find((item) => item.kind === 'add')?.nodeId,
        url, width, height, credit,
        ...(!preview && { outcome: body.outcome || 'saved' }),
        ...(body.suggestion && { suggestion: body.suggestion }),
        report: body.report,
      },
    }
  },
})

export default [picturesSearch, slatesAddPicture]
