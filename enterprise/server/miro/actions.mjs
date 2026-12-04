// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Import from Miro as registry actions (miro.*). Connecting is a person's own, in this browser:
// miro.connect makes the sign-in flow the page's popup claims (signin.js followSignIn), and Allow
// on Miro finishes it (the callback, signin.mjs finish → miro.mjs finishInstall). A board is read
// as the person (their own rights in Miro) and drawn by the app's own import (slate-diagram-import.mjs
// drawImport, the MIT Miro reader), so it lands like any imported diagram.
import { createHash } from 'node:crypto'
import { defineAction } from '/server/actions/registry.mjs'
import { problem } from '/server/actions/errors.mjs'
import { shareIdInput } from '/server/actions/slate-schemas.mjs'
import { drawImport, importProblem, IMPORT_OUTPUT } from '/server/actions/slate-diagram-import.mjs'
import { miroBoardId, readMiroBoard } from '/server/diagram-import/readers/miro.mjs'
import { DiagramImportError } from '/server/diagram-import/common.mjs'
import { MiroRefused } from './miro.mjs'

const obj = (properties) => ({ type: 'object', properties })
const NONE = { type: 'object', properties: {}, additionalProperties: false }

const asProblem = (error) => (error instanceof MiroRefused ? problem(error.status, error.code, error.message, error.extra) : importProblem(error))

// A person's Miro boards are read by them or their own agents and tokens, never by an app connected
// to Slatebox (OAuth): granting an app slates:read or slates:write never lets it reach into Miro.
function refuseConnectedApp(principal) {
  if (principal?.oauth) throw problem(403, 'connected_app_refused', 'Miro boards are read only by you, your agents and your own tokens, not by apps connected to Slatebox.')
}

/** The actions, over a getter for the running Miro service (set at server start). */
export function miroActions(service) {
  const run = (name) => async (principal, input) => {
    refuseConnectedApp(principal)
    try {
      return { status: 200, body: await service()[name](principal, input) }
    } catch (error) {
      throw asProblem(error)
    }
  }
  return [
    defineAction({
      id: 'miro.status',
      title: 'Miro connection',
      description: 'Whether importing Miro boards works on this server and for you: set up or not (an admin adds the Miro app once), connected or not, and your Miro team. Never a token.',
      toolset: 'connectors',
      kind: 'read',
      scope: 'slates:read',
      principals: ['person', 'agent'],
      mounts: { ddp: true, http: { method: 'GET', path: '/miro/status', operationId: 'getMiroStatus' } },
      input: NONE,
      tool: { name: 'miro_status', title: 'Check the Miro connection', description: 'Check whether the person can import Miro boards here: set up on this server, and connected to their Miro.' },
      output: obj({ enabled: { type: 'boolean' }, configured: { type: 'boolean' }, connected: { type: 'boolean' }, status: { type: 'string' }, team: { type: ['string', 'null'] }, scopes: { type: 'array', items: { type: 'string' } } }),
      handler: run('status'),
    }),
    defineAction({
      id: 'miro.connect',
      title: 'Connect Miro',
      description: 'Starts connecting Miro to import boards: a sign-in on Miro\'s own page, in a window this browser opens. Slatebox asks to read boards only. People only.',
      toolset: 'connectors',
      kind: 'write',
      idempotency: 'optional',
      changesNoSlate: true,
      openWorld: true,
      scope: 'slates:write',
      principals: ['person'],
      mounts: { ddp: true },
      input: NONE,
      output: obj({ flowId: { type: 'string' }, authHost: { type: 'string' } }),
      handler: run('connect'),
    }),
    defineAction({
      id: 'miro.disconnect',
      title: 'Disconnect Miro',
      description: 'Ends Slatebox\'s access to your Miro boards and forgets it. Slates already imported stay as they are. People only.',
      toolset: 'connectors',
      kind: 'write',
      idempotency: 'optional',
      changesNoSlate: true,
      openWorld: true,
      scope: 'slates:write',
      principals: ['person'],
      mounts: { ddp: true },
      input: NONE,
      output: obj({ disconnected: { type: 'boolean' }, revoked: { type: 'boolean' } }),
      handler: run('disconnect'),
    }),
    defineAction({
      id: 'miro.boards',
      title: 'Miro boards',
      description: 'Your Miro boards, most recently changed first (up to 50), optionally matching query: their ids, names and links, to pick one to import. Listed up to 20 times an hour and 60 a day per person (your page, agents and tokens together; 429 miro_limit with retryAfter past that).',
      toolset: 'connectors',
      kind: 'read',
      openWorld: true,
      scope: 'slates:read',
      principals: ['person', 'agent'],
      mounts: { ddp: true, http: { method: 'GET', path: '/miro/boards', operationId: 'listMiroBoards' } },
      tool: { name: 'list_miro_boards', title: 'List the person\'s Miro boards', description: 'List the person\'s Miro boards (most recently changed first), to pick one to import.' },
      input: { type: 'object', properties: { query: { type: 'string', maxLength: 60 } }, additionalProperties: false },
      output: obj({ boards: { type: 'array', items: obj({ id: { type: 'string' }, name: { type: 'string' }, modifiedAt: { type: ['string', 'null'] }, url: { type: 'string' } }) } }),
      handler: run('boards'),
    }),
    defineAction({
      id: 'miro.importBoard',
      title: 'Import from Miro',
      description: 'Draw a Miro board as real notes, lines and frames you can edit: sticky notes, shapes, text and cards where they sit, with their colors; connectors as lines with their captions, ends and dashes; frames as frames. Images come in as photo notes where they sit (read as you from Miro, cleaned and stored as photos are); one that cannot be fetched is left out and named in warnings. board is the board\'s link or id (miro.boards lists yours). With shareId the board is drawn beside what that slate holds; without, it becomes a new private slate named after the board that links back to it on Miro. One board at a time: up to 5 boards an hour and 20 a day per person (your page, agents and tokens together; 429 miro_limit with retryAfter past that). You need to have connected Miro (miro.connect). mode "preview" says what would be drawn without saving, and counts as an import.',
      toolset: 'slates',
      kind: 'write',
      openWorld: true,
      scope: 'slates:write',
      principals: ['person', 'agent'],
      mounts: { ddp: true, http: { method: 'POST', path: '/slates/miro', operationId: 'importMiroBoard' } },
      tool: { name: 'import_miro_board', title: 'Import a Miro board', description: 'Draw one of the person\'s Miro boards as real notes, lines and frames on a new private slate, or beside what a slate holds.' },
      modes: ['save', 'preview'],
      idempotency: 'optional',
      input: {
        type: 'object',
        properties: {
          board: { type: 'string', minLength: 6, maxLength: 300, description: 'The board\'s link (https://miro.com/app/board/…/) or id.' },
          shareId: { ...shareIdInput, description: 'Draw beside what this slate holds. Leave out to make a new private slate.' },
          suggest: { type: 'boolean', description: 'With shareId: draw it as suggestions people keep or discard on the slate (outcome suggested), nothing saved until they keep it.' },
          name: { type: 'string', minLength: 1, maxLength: 200, description: 'The new slate\'s name (without shareId; else the board\'s name).' },
          projectId: { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$', description: 'Make the new slate in this project or folder (without shareId).' },
        },
        required: ['board'],
        additionalProperties: false,
      },
      output: IMPORT_OUTPUT,
      failure: { code: 'miro_import_failed', message: 'The board could not be imported. Try again.' },
      async handler(principal, input, ctx) {
        if (input.shareId !== undefined && input.projectId !== undefined)
          throw problem(400, 'invalid_request', 'projectId is for a new slate: leave out shareId.')
        refuseConnectedApp(principal)
        const boardId = miroBoardId(input.board)
        if (!boardId) throw problem(400, 'invalid_request', 'Paste a Miro board link: it looks like https://miro.com/app/board/uXjV…=/')
        let read
        let model
        try {
          read = await service().readBoard(principal, boardId)
          model = readMiroBoard(read)
        } catch (error) {
          if (error instanceof MiroRefused || error instanceof DiagramImportError) throw asProblem(error)
          throw error
        }
        const sha256 = createHash('sha256').update(JSON.stringify({ items: read.items, connectors: read.connectors })).digest('hex')
        // An image item's picture is fetched as the person, from Miro (service.pictureOf), never as a plain link.
        const fetchVia = { miro: (url, options) => service().pictureOf(principal, url, options) }
        // The new slate links back to its board on Miro (importedFrom.sourceUrl: "Open original").
        return drawImport(principal, input, model, { format: 'miro', label: 'Miro', fileName: read.board.name || `Miro board ${boardId}`, sha256, sourceUrl: read.url }, ctx, {}, { fetchVia })
      },
    }),
  ]
}
