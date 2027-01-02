// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// SharePoint and OneDrive as registry actions (microsoft.*). Connecting is a person's own, in this
// browser: microsoft.connect makes the sign-in flow the page's popup claims (signin.js followSignIn),
// and Accept on Microsoft's page finishes it (the callback, signin.mjs finish → graph.mjs
// finishInstall). A file is read as the person (their own rights in Microsoft 365) and drawn by the
// app's own import (slate-diagram-import.mjs drawImport), so it lands like any imported diagram.
import { createHash } from 'node:crypto'
import { defineAction } from '/server/actions/registry.mjs'
import { problem } from '/server/actions/errors.mjs'
import { shareIdInput } from '/server/actions/slate-schemas.mjs'
import { drawImport, importProblem, IMPORT_OUTPUT } from '/server/actions/slate-diagram-import.mjs'
import { editableSlate, refuseOwnDrawing } from '/server/actions/slate-import-core.mjs'
import { DiagramImportError, IMPORT_FORMATS, UNSUPPORTED } from '/server/diagram-import/index.mjs'
import { takeApart } from '/server/diagram-import/take-apart.mjs'
import { ReadingError } from '/server/apart/readings.mjs'
import { MicrosoftRefused } from './graph.mjs'

const obj = (properties) => ({ type: 'object', properties })
const NONE = { type: 'object', properties: {}, additionalProperties: false }
const ID = { type: 'string', minLength: 3, maxLength: 300, pattern: '^[A-Za-z0-9!_.,\\-]+$' }

const asProblem = (error) => (error instanceof MicrosoftRefused ? problem(error.status, error.code, error.message, error.extra) : importProblem(error))

// A person's Microsoft files are looked through and read only by them, in their own Slatebox session
// (principals: ['person']): never by a token, an agent or an app connected to Slatebox. The Graph
// token can read whatever the person can open, so "only the file you pick" holds because nothing but
// the person's own click reaches browse and importFile.
function refuseConnectedApp(principal) {
  if (principal?.oauth) throw problem(403, 'connected_app_refused', 'SharePoint and OneDrive files are read only by you, in Slatebox, not by apps connected to Slatebox.')
}

// Plain words for a file the import does not read (a Word document, a spreadsheet, a PDF).
export const NOT_A_DIAGRAM = `${UNSUPPORTED} Word documents, spreadsheets and PDFs are not read yet.`

const ENTRY = obj({
  kind: { type: 'string', enum: ['file', 'folder', 'site', 'library'] }, name: { type: 'string' }, driveId: { type: 'string' }, itemId: { type: 'string' },
  siteId: { type: 'string' }, webUrl: { type: ['string', 'null'] }, modifiedAt: { type: ['string', 'null'] }, size: { type: ['integer', 'null'] }, importable: { type: 'boolean' },
})

/** The actions, over a getter for the running Microsoft service (set at server start). */
export function microsoftActions(service) {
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
      id: 'microsoft.status',
      title: 'Microsoft connection',
      description: 'Whether SharePoint and OneDrive work on this server and for you: set up or not (an admin adds the Microsoft app once), connected or not, your Microsoft account and organization, and the link a Microsoft 365 admin uses to approve Slatebox for everyone. Never a token.',
      toolset: 'connectors',
      kind: 'read',
      scope: 'slates:read',
      principals: ['person', 'agent'],
      mounts: { ddp: true },
      input: NONE,
      output: obj({
        enabled: { type: 'boolean' }, configured: { type: 'boolean' }, connected: { type: 'boolean' }, status: { type: 'string' }, account: { type: ['string', 'null'] },
        organization: { type: ['string', 'null'] }, scopes: { type: 'array', items: { type: 'string' } }, sites: { type: 'boolean' }, adminConsentUrl: { type: ['string', 'null'] },
      }),
      handler: run('status'),
    }),
    defineAction({
      id: 'microsoft.connect',
      title: 'Connect Microsoft',
      description: 'Starts connecting Microsoft 365 to open SharePoint and OneDrive files: a sign-in on Microsoft\'s own page, in a window this browser opens (or in the same tab: with installId, back to the recipe install wizard; with shareId, back to Ask Slatebox on that slate). Microsoft lets Slatebox read files you can open; Slatebox reads only the files you pick in Slatebox or give a recipe. People only.',
      toolset: 'connectors',
      kind: 'write',
      idempotency: 'optional',
      changesNoSlate: true,
      openWorld: true,
      scope: 'slates:write',
      principals: ['person'],
      mounts: { ddp: true },
      input: { type: 'object', properties: { installId: { type: 'string', pattern: '^[A-Za-z0-9_-]{22,64}$' }, shareId: { ...shareIdInput, description: 'Begun from Ask Slatebox on this slate: the same tab comes back to its chat.' } }, additionalProperties: false },
      output: obj({ flowId: { type: 'string' }, authHost: { type: 'string' } }),
      handler: run('connect'),
    }),
    defineAction({
      id: 'microsoft.disconnect',
      title: 'Disconnect Microsoft',
      description: 'Forgets Slatebox\'s access to your SharePoint and OneDrive files. Microsoft has no way for Slatebox to end the sign-in itself: manageUrl is where you remove Slatebox from your account. Slates already imported stay as they are. People only.',
      toolset: 'connectors',
      kind: 'write',
      idempotency: 'optional',
      changesNoSlate: true,
      openWorld: true,
      scope: 'slates:write',
      principals: ['person'],
      mounts: { ddp: true },
      input: NONE,
      output: obj({ disconnected: { type: 'boolean' }, revoked: { type: 'boolean' }, manageUrl: { type: 'string' } }),
      handler: run('disconnect'),
    }),
    defineAction({
      id: 'microsoft.browse',
      title: 'SharePoint and OneDrive files',
      description: 'What to pick a file from, as you: where "recent" (your recent files), "mine" (your OneDrive), "search" (query: files across SharePoint and OneDrive), "sites" (query: SharePoint sites; without it, the sites you follow), "site" (siteId: its document libraries) or "folder" (driveId, and itemId for a folder inside it). Each entry names its kind, its ids and whether Slatebox can draw it (importable). Up to 50 entries. People only, in their own session.',
      toolset: 'connectors',
      kind: 'read',
      openWorld: true,
      scope: 'slates:read',
      principals: ['person'],
      mounts: { ddp: true },
      input: {
        type: 'object',
        properties: {
          where: { type: 'string', enum: ['recent', 'mine', 'search', 'sites', 'site', 'folder'] },
          query: { type: 'string', maxLength: 120 },
          driveId: ID,
          itemId: ID,
          siteId: ID,
        },
        additionalProperties: false,
      },
      output: obj({ where: { type: 'string' }, entries: { type: 'array', items: ENTRY } }),
      handler: run('browse'),
    }),
    defineAction({
      id: 'microsoft.importFile',
      title: 'Import from SharePoint or OneDrive',
      description: 'Draw a diagram file from SharePoint or OneDrive as real notes, lines and frames you can edit: Visio (.vsdx), draw.io, Mermaid, PlantUML, Graphviz, XMind, FreeMind, OPML, Excalidraw, tldraw, a Lucidchart CSV or a Markdown or text outline, as any imported diagram is drawn. The file is read as you (your own access in Microsoft 365), at most 5 MB. Give link (the file\'s SharePoint or OneDrive link) or driveId and itemId (microsoft.browse lists them). With shareId the diagram is drawn beside what that slate holds (with suggest, as suggestions to keep or discard, as Ask Slatebox\'s picker card asks); without, it becomes a new private slate named after the file that links back to it. You need to have connected Microsoft (microsoft.connect). mode "preview" says what would be drawn without saving. Everyone who can see the slate sees what is drawn, even without access to the file. People only, in their own session.',
      toolset: 'slates',
      kind: 'write',
      openWorld: true,
      scope: 'slates:write',
      principals: ['person'],
      mounts: { ddp: true },
      modes: ['save', 'preview'],
      idempotency: 'optional',
      input: {
        type: 'object',
        properties: {
          link: { type: 'string', minLength: 12, maxLength: 2000, description: 'The file\'s SharePoint or OneDrive link (https://….sharepoint.com/…).' },
          driveId: { ...ID, description: 'The file\'s drive (microsoft.browse).' },
          itemId: { ...ID, description: 'The file (microsoft.browse).' },
          shareId: { ...shareIdInput, description: 'Draw beside what this slate holds. Leave out to make a new private slate.' },
          suggest: { type: 'boolean', description: 'With shareId: draw it as suggestions people keep or discard on the slate (outcome suggested), nothing saved until they keep it.' },
          name: { type: 'string', minLength: 1, maxLength: 200, description: 'The new slate\'s name (without shareId; else the file\'s name).' },
          projectId: { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$', description: 'Make the new slate in this project or folder (without shareId).' },
        },
        additionalProperties: false,
      },
      output: IMPORT_OUTPUT,
      failure: { code: 'microsoft_import_failed', message: 'The file could not be imported. Try again.' },
      async handler(principal, input, ctx) {
        if (input.shareId !== undefined && input.projectId !== undefined) throw problem(400, 'invalid_request', 'projectId is for a new slate: leave out shareId.')
        const byLink = input.link !== undefined
        const byId = input.driveId !== undefined || input.itemId !== undefined
        if (byLink === byId || (byId && (input.driveId === undefined || input.itemId === undefined))) throw problem(400, 'invalid_request', 'Give link, or driveId and itemId.')
        refuseConnectedApp(principal)
        // Who may draw where is settled before the file is read: reading is the costly part, and it
        // counts against the person's allowance.
        const checked = {}
        if (input.shareId !== undefined) {
          checked.slate = await editableSlate(principal, input.shareId, ctx.deps)
          refuseOwnDrawing(checked.slate, 'a diagram')
        } else {
          checked.user = await ctx.deps.loadUser(principal.userId)
          if (!checked.user || checked.user.isAnonymous) throw problem(403, 'registration_required', 'Create an account to do this.')
        }
        let read
        let format
        let model
        try {
          read = await service().readFile(principal, byLink ? { link: input.link } : { driveId: input.driveId, itemId: input.itemId })
          ;({ format, model } = await (ctx.deps.takeApart ?? takeApart)(read.bytes, { fileName: read.name, name: input.name }, { person: principal.userId }))
          if (!format) throw problem(415, 'diagram_unsupported', NOT_A_DIAGRAM)
        } catch (error) {
          if (error instanceof MicrosoftRefused || error instanceof DiagramImportError || error instanceof ReadingError) throw asProblem(error)
          throw error
        }
        const sha256 = createHash('sha256').update(read.bytes).digest('hex')
        // The new slate links back to the file in SharePoint or OneDrive (importedFrom.sourceUrl: "Open original").
        return drawImport(principal, input, model, { format, label: IMPORT_FORMATS[format].label, fileName: read.name, sha256, sourceUrl: read.webUrl }, ctx, checked)
      },
    }),
  ]
}
