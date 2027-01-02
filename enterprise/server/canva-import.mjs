// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Import from Canva (owner, 2026-12-03: "yes to both Canva projects"; "yes let's do canva's developer
// api"): pick one of your Canva designs and get it as notes you can edit. Through the person's own
// Canva connection on Canva's Connect API (./canva/canva.mjs: the integration Slatebox registers once,
// connected with one click on the Integrations page), never anything Canva counts as a change.
//   find:    their designs, by words or most recent (GET /v1/designs).
//   export:  the formats Canva can write the design as, then an export job (a copy of their own design
//            for Slatebox to read: it changes nothing in Canva), polled until done. PowerPoint first:
//            its text, shapes, lines and pictures come in as notes, lines and photo notes (the app's own
//            PowerPoint reader, server/diagram-import/readers/pptx.mjs). A design Canva cannot write as
//            PowerPoint comes in as one picture a page (PNG), and the answer says so.
//   fetch:   Canva's short-lived download address, only on canva.com, through the app's SSRF-safe fetch.
// The design lands like every import (drawImport): a new private slate that links back to it, or
// beside what a slate holds. Not set up on this server: the picker says "Canva isn't set up on this
// server yet", with no Connect button. Integrations are free everywhere: no plan check here.
import { createHash } from 'node:crypto'
import { defineAction } from '/server/actions/registry.mjs'
import { problem } from '/server/actions/errors.mjs'
import { shareIdInput } from '/server/actions/slate-schemas.mjs'
import { drawImport, importProblem, IMPORT_OUTPUT } from '/server/actions/slate-diagram-import.mjs'
import { DiagramImportError } from '/server/diagram-import/index.mjs'
import { takeApart as takeApartHere } from '/server/diagram-import/take-apart.mjs'
import { ReadingError } from '/server/apart/readings.mjs'
import { withBudget } from '/server/diagram-import/budget.mjs'
import { PICTURE_LIMITS, pictureKind, pictureTaker } from '/server/diagram-import/pictures.mjs'
import { safeFetch } from '/server/common/safe-fetch.mjs'
import { CANVA_NOT_SET_UP, CANVA_WORDS, CanvaRefused, canvaHost } from './canva/canva.mjs'

export const CANVA_IMPORT_LIMITS = Object.freeze({
  // A design as PowerPoint, as Canva writes it (pictures inside); what it unpacks to is bounded by the import's budget.
  pptxBytes: 25 * 1024 * 1024,
  // One page as a picture, and the pages brought in that way.
  pageBytes: 8 * 1024 * 1024,
  pages: 30,
  fetchMs: 30000,
  designs: 50,
})

const DESIGN_ID = /^D[A-Za-z0-9_-]{5,40}$/
/** A design's id from its id or its canva.com/design/<id>/... link, or null. */
export function canvaDesignId(value) {
  const text = String(value ?? '').trim()
  if (DESIGN_ID.test(text)) return text
  const match = /^https:\/\/(?:www\.)?canva\.com\/design\/(D[A-Za-z0-9_-]{5,40})(?:[/?#]|$)/.exec(text)
  return match ? match[1] : null
}

const clip = (value, n) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n)

// A PNG's size from its header, for a page brought in as a picture.
function pngSize(bytes) {
  if (pictureKind(bytes) !== 'png' || bytes.length < 24) return null
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }
}

/** Pages as pictures (Canva's PNG export): one frame a page, side by side, each holding its picture. */
export function picturePagesModel(files, { title = null } = {}) {
  const pictures = pictureTaker()
  const notes = []
  const pages = []
  let x = 0
  files.forEach((bytes, index) => {
    const size = pngSize(bytes) || { width: 1280, height: 720 }
    const scale = Math.min(1, 1280 / Math.max(1, size.width))
    const width = Math.max(40, Math.round(size.width * scale))
    const height = Math.max(40, Math.round(size.height * scale))
    const picture = pictures.take({ bytes })
    notes.push({ key: `slide:${index}`, text: `Page ${index + 1}`, shape: 'rectangle', x, y: 0, width, height, frame: true })
    if (!picture.missing) notes.push({ key: `p${index}`, picture, text: '', x, y: 0, width, height })
    pages.push({ page: index + 1, title: null, notes: 0, pictures: picture.missing ? 0 : 1, lines: 0, pictureOnly: true })
    x += width + 160
  })
  const warnings = ['Canva could not export this design as PowerPoint, so each page came in as one picture, with no text or shapes to edit.', ...pictures.warnings()]
  return { type: 'graph', title, notes, lines: [], warnings, positioned: true, pages }
}

const refusal = (status, code, message) => Object.assign(new Error(message), { status, code })
const asRefusal = (error) => (error instanceof CanvaRefused ? refusal(error.status, error.code, error.message) : error)

/**
 * The Canva import over the running Canva service (./canva/canva.mjs; null while it is not running).
 * fetchFile(url, { maxBytes, timeoutMs }) → { bytes, contentType }: the app's SSRF-safe fetch by default.
 * takeApart(bytes, file, { person }): reads the exported file (/server/apart/meteor.js, in a process of its own).
 */
export function createCanvaImport(canva, { fetchFile = (url, options) => safeFetch(url, { ...options, userAgent: 'Slatebox Canva import' }), takeApart = takeApartHere, audit = () => {} } = {}) {
  const running = async () => {
    const service = canva()
    if (!service || !(await service.configured())) throw refusal(409, 'not_configured', CANVA_NOT_SET_UP)
    return service
  }

  /** Their designs, by words (or most recent), with a continuation. Not set up or not connected: { connected: false, status, message }. */
  async function designs(principal, { query = '', continuation = null } = {}) {
    try {
      const found = await (await running()).designs(principal, { query: clip(query, 120), continuation })
      return { connected: true, status: 'active', designs: found.designs, continuation: found.continuation }
    } catch (error) {
      if (error?.status === 409 && CANVA_WORDS[error.code]) return { connected: false, status: error.code, message: CANVA_WORDS[error.code], designs: [], continuation: null }
      throw asRefusal(error)
    }
  }

  /** One design exported as PowerPoint (else a picture a page): { format, files: [Buffer], title, url }. */
  async function exportDesign(principal, designId) {
    const service = await running()
    let title = null
    let url = null
    let formats = null
    try {
      const design = await service.design(principal, designId).catch((error) => {
        if (error?.code === 'canva_not_found' || error?.status === 409) throw error
        return null
      })
      if (design) {
        title = design.title || null
        url = design.url || design.editUrl || null
      }
      formats = await service.exportFormats(principal, designId).catch((error) => {
        if (error?.status === 409) throw error
        return null
      })
    } catch (error) {
      throw asRefusal(error)
    }
    const order = formats ? ['pptx', 'png'].filter((f) => formats.includes(f)) : ['pptx', 'png']
    if (!order.length) throw refusal(422, 'canva_no_format', `Canva cannot export this design as PowerPoint or pictures${formats.length ? ` (it offers ${formats.slice(0, 4).join(', ')})` : ''}, so Slatebox cannot bring it in.`)
    let exported = null
    let last = null
    for (const format of order) {
      try {
        exported = await service.exportDesign(principal, designId, format)
        break
      } catch (error) {
        // A premium element, a design waiting on approval, or a connection that ended: no other format helps.
        if (['canva_license', 'canva_approval', 'canva_rate_limited'].includes(error?.code) || error?.status === 409 || error?.status === 404) throw asRefusal(error)
        last = error
      }
    }
    if (!exported) throw asRefusal(last) || refusal(502, 'canva_export_failed', 'Canva did not finish the export. Try again in a moment.')
    const files = []
    const urls = exported.format === 'pptx' ? exported.urls.slice(0, 1) : exported.urls.slice(0, CANVA_IMPORT_LIMITS.pages)
    let taken = 0
    for (const link of urls) {
      // Pages past what one import keeps as pictures are left out, not downloaded and then dropped.
      if (exported.format === 'png' && files.length && taken >= PICTURE_LIMITS.totalBytes) break
      // Only Canva's own download address (its redirects still checked as public by the fetch).
      if (!canvaHost(link)) throw refusal(502, 'canva_export_failed', 'Canva answered with a download address Slatebox does not fetch.')
      let fetched
      try {
        fetched = await fetchFile(link, { maxBytes: exported.format === 'pptx' ? CANVA_IMPORT_LIMITS.pptxBytes : CANVA_IMPORT_LIMITS.pageBytes, timeoutMs: CANVA_IMPORT_LIMITS.fetchMs })
      } catch (error) {
        throw refusal(/too large/i.test(String(error?.message)) ? 413 : 502, 'canva_download_failed', `The exported design could not be downloaded from Canva: ${clip(error?.message || 'no answer', 200)}`)
      }
      files.push(fetched.bytes)
      taken += fetched.bytes.length
    }
    return { format: exported.format, files, title, url, more: exported.format === 'png' && exported.urls.length > files.length ? exported.urls.length - files.length : 0 }
  }

  /** The design read into the model the import draws: { model, exported, title, url, sha256 }. */
  async function readDesign(principal, designId) {
    const got = await exportDesign(principal, designId)
    const sha256 = createHash('sha256')
    for (const file of got.files) sha256.update(file)
    let model
    try {
      model = got.format === 'pptx'
        ? (await takeApart(got.files[0], { format: 'pptx', maxBytes: CANVA_IMPORT_LIMITS.pptxBytes }, { person: principal.userId })).model
        : withBudget(() => picturePagesModel(got.files, { title: got.title }))
    } catch (error) {
      if (error instanceof DiagramImportError || error instanceof ReadingError) throw importProblem(error)
      throw error
    }
    if (got.more) model.warnings.push(`Only the first ${got.files.length} ${got.files.length === 1 ? 'page' : 'pages'} came in; ${got.more} more ${got.more === 1 ? 'was' : 'were'} left out.`)
    if (got.title) model.title = got.title
    audit({ kind: 'canva_import', userId: principal?.userId ?? null, exported: got.format, pages: model.pages?.length ?? 0 })
    return { model, exported: got.format, title: got.title, url: got.url || `https://www.canva.com/design/${designId}/view`, sha256: sha256.digest('hex') }
  }

  return { designs, exportDesign, readDesign }
}

const NONE_CONNECTED_APP = 'Canva designs are read only by you, your agents and your own tokens, not by apps connected to Slatebox.'
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`

/** What came in, page by page, in one sentence ("3 pages: 12 notes, 2 lines, 1 picture; page 2 came in as a picture"). */
export function canvaMessage(title, exported, body, pages = []) {
  const flat = pages.filter((p) => p.pictureOnly).map((p) => p.page)
  const parts = [plural(body.notes, 'note'), plural(body.lines, 'line'), ...(body.photos ? [plural(body.photos, 'picture')] : [])]
  const pictured = exported === 'png'
    ? ' Canva could not export it as PowerPoint, so each page is one picture.'
    : flat.length ? ` ${flat.length === 1 ? `Page ${flat[0]} came` : `Pages ${flat.join(', ')} came`} in as a picture.` : ''
  return `Imported the Canva design${title ? ` "${clip(title, 80)}"` : ''}: ${plural(pages.length || body.frames || 1, 'page')} as frames, ${parts.join(', ')}.${pictured}`
}

const PAGES_OUTPUT = {
  type: 'array',
  description: 'What came in, page by page: its notes, pictures and lines, and pictureOnly when the page came in as one picture (no text or shapes to edit).',
  items: { type: 'object', properties: { page: { type: 'integer' }, title: { type: ['string', 'null'] }, notes: { type: 'integer' }, pictures: { type: 'integer' }, lines: { type: 'integer' }, pictureOnly: { type: 'boolean' } } },
}

/** The actions, over a getter for the Canva import (createCanvaImport) or null while enterprise code is starting. */
export function canvaImportActions(canva) {
  const refuseConnectedApp = (principal) => {
    if (principal?.oauth) throw problem(403, 'connected_app_refused', NONE_CONNECTED_APP)
  }
  const asProblem = (error) => (Number.isInteger(error?.status) && error.code ? problem(error.status, error.code, error.message) : error)
  const running = () => {
    const found = canva()
    if (!found) throw problem(409, 'starting', 'Outside agents are starting. Try again in a moment.')
    return found
  }
  return [
    defineAction({
      id: 'canva.designs',
      title: 'Canva designs',
      description: 'Your Canva designs, through your own Canva connection: their ids, titles and links, matching query (else the most recent), up to 50, with a continuation for more. To pick one to import (canva.importDesign). Not connected: connected false and what to do (status not_connected or needs_sign_in: connect Canva on the Integrations page; not_configured: Canva is not set up on this server). Reads only.',
      toolset: 'connectors',
      kind: 'read',
      openWorld: true,
      scope: 'slates:read',
      principals: ['person', 'agent'],
      mounts: { ddp: true, http: { method: 'GET', path: '/canva/designs', operationId: 'listCanvaDesigns' } },
      tool: { name: 'list_canva_designs', title: 'List the person\'s Canva designs', description: 'List the person\'s Canva designs (by words, else most recent) through their own Canva connection, to pick one to import as editable notes.' },
      input: { type: 'object', properties: { query: { type: 'string', maxLength: 120 }, continuation: { type: 'string', maxLength: 2000 } }, additionalProperties: false },
      output: {
        type: 'object',
        properties: {
          connected: { type: 'boolean' },
          status: { type: 'string', description: 'active, not_connected, needs_sign_in or not_configured (Canva is not set up on this server).' },
          message: { type: 'string' },
          designs: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, title: { type: 'string' }, url: { type: 'string' }, thumbnail: { type: 'string' } } } },
          continuation: { type: ['string', 'null'] },
        },
        required: ['connected', 'status', 'designs'],
      },
      async handler(principal, input) {
        refuseConnectedApp(principal)
        try {
          return { status: 200, body: await running().designs(principal, input) }
        } catch (error) {
          throw asProblem(error)
        }
      },
    }),
    defineAction({
      id: 'canva.importDesign',
      title: 'Import from Canva',
      description: 'Bring one of your Canva designs in as notes you can edit, through your own Canva connection: Canva exports it as PowerPoint (an export job; nothing in Canva changes) and Slatebox reads it as it reads any PowerPoint file. Every page becomes a frame, side by side; its text boxes and shapes become notes with their words and colors, its connectors lines with their arrows and dashes, its tables one note of their rows, and its pictures photo notes where they sit. A page Canva holds as one picture comes in as that picture, and pages says so (pictureOnly). A design Canva cannot write as PowerPoint comes in as one picture a page (exported png). design is the design\'s id or its canva.com/design/... link (canva.designs lists yours). With shareId the design is drawn beside what that slate holds; without, it becomes a new private slate named after the design that links back to it in Canva. You need Canva connected on the Integrations page (not_configured: Canva is not set up on this server). Canva refuses designs with premium elements your Canva plan does not include (canva_license). mode "preview" says what would be drawn without saving.',
      toolset: 'slates',
      kind: 'write',
      openWorld: true,
      scope: 'slates:write',
      principals: ['person', 'agent'],
      mounts: { ddp: true, http: { method: 'POST', path: '/slates/canva', operationId: 'importCanvaDesign' } },
      tool: { name: 'import_canva_design', title: 'Import a Canva design', description: 'Bring one of the person\'s Canva designs in as editable notes, lines and frames (one frame a page) on a new private slate, or beside what a slate holds.' },
      modes: ['save', 'preview'],
      idempotency: 'optional',
      audit: { inside: 'the save core records the slate created or edited (server/audit/slate-entries.mjs)' },
      input: {
        type: 'object',
        properties: {
          design: { type: 'string', minLength: 6, maxLength: 300, description: 'The design\'s id (D...) or its link (https://www.canva.com/design/D.../...).' },
          shareId: { ...shareIdInput, description: 'Draw beside what this slate holds. Leave out to make a new private slate.' },
          suggest: { type: 'boolean', description: 'With shareId: draw it as suggestions people keep or discard on the slate (outcome suggested), nothing saved until they keep it.' },
          name: { type: 'string', minLength: 1, maxLength: 200, description: 'The new slate\'s name (without shareId; else the design\'s title).' },
          projectId: { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$', description: 'Make the new slate in this project or folder (without shareId).' },
        },
        required: ['design'],
        additionalProperties: false,
      },
      output: { ...IMPORT_OUTPUT, properties: { ...IMPORT_OUTPUT.properties, exported: { type: 'string', enum: ['pptx', 'png'], description: 'How Canva exported the design: pptx (editable) or png (one picture a page).' }, pages: PAGES_OUTPUT, designUrl: { type: ['string', 'null'] } } },
      failure: { code: 'canva_import_failed', message: 'The design could not be imported. Try again.' },
      async handler(principal, input, ctx) {
        if (input.shareId !== undefined && input.projectId !== undefined)
          throw problem(400, 'invalid_request', 'projectId is for a new slate: leave out shareId.')
        refuseConnectedApp(principal)
        const designId = canvaDesignId(input.design)
        if (!designId) throw problem(400, 'invalid_request', 'Pick a design, or paste its link from Canva: it looks like https://www.canva.com/design/DAF.../edit')
        let read
        try {
          read = await running().readDesign(principal, designId)
        } catch (error) {
          throw asProblem(error)
        }
        const answer = await drawImport(principal, input, read.model, { format: 'canva', label: 'Canva', fileName: read.title || `Canva design ${designId}`, sha256: read.sha256, sourceUrl: read.url }, ctx)
        const pages = read.model.pages || []
        return { ...answer, body: { ...answer.body, exported: read.exported, pages, designUrl: read.url, message: canvaMessage(read.title, read.exported, answer.body, pages) } }
      },
    }),
  ]
}
