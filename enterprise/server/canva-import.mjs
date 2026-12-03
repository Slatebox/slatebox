// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Import from Canva (owner, 2026-12-03: "yes to both Canva projects"): pick one of your Canva designs
// and get it as notes you can edit. Through the person's own Canva connection (the gallery's canva
// card, Canva's hosted MCP server) and only through service.readOwnTools: their connected card, its
// tools as they allowed them, never a tool Canva or Slatebox counts as destructive, a few calls at most.
//   find:    search-designs (a lookup): their designs, by words or most recent.
//   export:  get-export-formats (a lookup) says what the design can be; export-design makes the file
//            in Canva (a copy of their own design for Slatebox to read: it changes nothing in Canva).
//            PowerPoint first: its text, shapes, lines and pictures come in as notes, lines and photo
//            notes (the app's own PowerPoint reader, server/diagram-import/readers/pptx.mjs). A design
//            Canva cannot write as PowerPoint comes in as one picture a page (PNG), and the answer says so.
//   fetch:   Canva's short-lived download address, only on canva.com, through the app's SSRF-safe fetch.
// The design lands like every import (drawImport): a new private slate that links back to it, or
// beside what a slate holds. Integrations are free everywhere: no plan check here.
import { createHash } from 'node:crypto'
import { defineAction } from '/server/actions/registry.mjs'
import { problem } from '/server/actions/errors.mjs'
import { shareIdInput } from '/server/actions/slate-schemas.mjs'
import { drawImport, importProblem, IMPORT_OUTPUT } from '/server/actions/slate-diagram-import.mjs'
import { DiagramImportError, readDiagram } from '/server/diagram-import/index.mjs'
import { withBudget } from '/server/diagram-import/budget.mjs'
import { pictureKind, pictureTaker } from '/server/diagram-import/pictures.mjs'
import { safeFetch } from '/server/common/safe-fetch.mjs'

const names = (tool) => [tool, tool.replace(/-/g, '_')]
export const CANVA_TOOLS = Object.freeze({
  search: names('search-designs'),
  design: names('get-design'),
  formats: names('get-export-formats'),
  export: names('export-design'),
})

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

const https = (value) => (typeof value === 'string' && /^https:\/\/[^\s"<>]{1,2000}$/.test(value) ? value : null)
const canvaHost = (value) => {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && /(^|\.)canva\.com$/i.test(url.hostname) && !url.username && !url.password
  } catch {
    return false
  }
}

// An answer's JSON: its structured content, else its text when that is JSON.
function answerJson({ text = '', data = null } = {}) {
  if (data && typeof data === 'object') return data
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

const clip = (value, n) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n)

/** search-designs' answer as designs: [{ id, title, url, thumbnail? }] and its continuation. */
export function designsOf(answer) {
  const json = answerJson(answer)
  const list = Array.isArray(json?.results) ? json.results : Array.isArray(json?.items) ? json.items : Array.isArray(json?.designs) ? json.designs : Array.isArray(json) ? json : []
  const designs = []
  for (const item of list) {
    const id = typeof item?.id === 'string' && DESIGN_ID.test(item.id) ? item.id : null
    if (!id || designs.some((d) => d.id === id)) continue
    const url = https(item.url) || https(item.urls?.view_url) || https(item.urls?.edit_url)
    // Shown as a picture in the persons browser: only from Canvas own hosts (no tracking pixel from elsewhere).
    const thumbnail = https(item.thumbnail?.url)
    designs.push({ id, title: clip(item.title || item.name, 200) || 'Untitled design', ...(url && canvaHost(url) && { url }), ...(thumbnail && canvaHost(thumbnail) && { thumbnail }) })
    if (designs.length >= CANVA_IMPORT_LIMITS.designs) break
  }
  const continuation = typeof json?.continuation === 'string' && json.continuation.length <= 2000 ? json.continuation : null
  return { designs, continuation }
}

/** get-export-formats' answer: { pptx: pages|null, png: pages|null, ... } (null pages: every page), or null when it says nothing. */
export function formatsOf(answer) {
  const json = answerJson(answer)
  const formats = json?.formats && typeof json.formats === 'object' ? json.formats : null
  if (!formats) return null
  const out = {}
  for (const [key, value] of Object.entries(formats)) {
    const pages = Array.isArray(value?.page_numbers) ? value.page_numbers.filter((n) => Number.isInteger(n) && n > 0) : null
    out[key.toLowerCase()] = pages
  }
  return out
}

/** The download addresses in export-design's answer (job.urls), on canva.com only. */
export function exportUrlsOf(answer) {
  const json = answerJson(answer)
  const job = json?.job || json
  const listed = Array.isArray(job?.urls) ? job.urls : typeof job?.url === 'string' ? [job.url] : []
  const found = listed.length ? listed : String(answer?.text || '').match(/https:\/\/[^\s"'<>)\]]+/g) || []
  return [...new Set(found.map((u) => String(u).replace(/[.,;:!?]+$/, '')).filter((u) => https(u) && canvaHost(u)))]
}

/** What export-design said went wrong, in plain words (license_required: a premium element). */
export function exportProblemOf(answer) {
  const json = answerJson(answer)
  const job = json?.job || json
  const code = String(job?.error?.code || json?.error?.code || '').toLowerCase()
  const text = `${code} ${answer?.text || ''}`
  if (/license_required/i.test(text)) return { code: 'canva_license', message: 'Canva will not export this design: it holds premium elements your Canva plan does not include. Remove them in Canva, or use a design without them.' }
  if (job?.status && !/success/i.test(job.status) && !exportUrlsOf(answer).length) return { code: 'canva_export_failed', message: `Canva did not finish the export (${clip(job.status, 40)}). Try again in a moment.` }
  return null
}

/** Arguments from a tool's own input schema: the design's id, the format (a name or { type }), and a plain intent where it asks for one. */
export function canvaArgs(schema, { designId, format = null, query = null, continuation = null, intent }) {
  const props = schema && typeof schema === 'object' && schema.properties && typeof schema.properties === 'object' ? schema.properties : {}
  const keys = Object.keys(props)
  const args = {}
  if (designId) {
    const key = keys.find((k) => /^(design_?id|designId|id|design)$/i.test(k)) || 'design_id'
    args[key] = designId
  }
  if (format) {
    const key = keys.find((k) => /^(format|export_?format|type)$/i.test(k)) || 'format'
    args[key] = props[key]?.type === 'object' ? { type: format } : format
  }
  if (query !== null) {
    const key = keys.find((k) => /^(query|search|q|keywords?)$/i.test(k))
    if (key && query) args[key] = query
  }
  if (continuation) {
    const key = keys.find((k) => /^(continuation|cursor|page_?token)$/i.test(k))
    if (key) args[key] = continuation
  }
  for (const k of Array.isArray(schema?.required) ? schema.required : []) {
    if (k in args) continue
    if (/intent|reason|purpose/i.test(k) && (props[k]?.type === 'string' || !props[k]?.type)) args[k] = intent
  }
  return args
}

const find = (tools, list) => tools.find((t) => list.includes(t.name)) || null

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
const CONNECT = { not_connected: 'Connect Canva on the Integrations page first.', needs_sign_in: 'Canva needs you to connect again on the Integrations page.', tools_changed: 'Canva\'s tools changed since you connected it. Look at them on the Integrations page first.', tool_off: 'Turn on Canva\'s search and export tools for Slatebox on the Integrations page.' }

/**
 * The Canva import over the running connector service (null while invited agents are off).
 * fetchFile(url, { maxBytes, timeoutMs }) → { bytes, contentType }: the app's SSRF-safe fetch by default.
 */
export function createCanvaImport(service, { fetchFile = (url, options) => safeFetch(url, { ...options, userAgent: 'Slatebox Canva import' }), audit = () => {} } = {}) {
  const read = async (principal, { run, exports = [] }) => {
    const running = service()
    if (!running?.readOwnTools) throw refusal(409, 'not_connected', CONNECT.not_connected)
    try {
      return (await running.readOwnTools(principal, { ref: 'canva', run, exports })).result
    } catch (error) {
      if (CONNECT[error?.code]) throw refusal(409, error.code, CONNECT[error.code])
      throw error
    }
  }

  /** Their designs, by words (or most recent), with a continuation. Not connected: { connected: false, status }. */
  async function designs(principal, { query = '', continuation = null } = {}) {
    try {
      const result = await read(principal, {
        run: async ({ tools, call }) => {
          const tool = find(tools, CANVA_TOOLS.search)
          if (!tool) return { missing: true }
          const answer = await call(tool.name, canvaArgs(tool.inputSchema, { query: clip(query, 120), continuation, intent: 'Find the person\'s Canva designs to pick one to import into Slatebox.' }))
          if (answer.isError) return { failed: clip(answer.text, 300) }
          return designsOf(answer)
        },
      })
      if (result.missing) return { connected: true, status: 'tool_off', message: CONNECT.tool_off, designs: [], continuation: null }
      if (result.failed) throw refusal(502, 'canva_unavailable', `Canva did not list your designs: ${result.failed}`)
      return { connected: true, status: 'active', designs: result.designs, continuation: result.continuation }
    } catch (error) {
      if (error?.status === 409 && CONNECT[error.code]) return { connected: false, status: error.code, message: CONNECT[error.code], designs: [], continuation: null }
      throw error
    }
  }

  /** One design exported as PowerPoint (else a picture a page): { format, files: [Buffer], title, url }. */
  async function exportDesign(principal, designId) {
    const result = await read(principal, {
      exports: CANVA_TOOLS.export,
      run: async ({ tools, call }) => {
        const exportTool = find(tools, CANVA_TOOLS.export)
        if (!exportTool) return { missing: true }
        const intent = 'Export the person\'s own Canva design so Slatebox can bring it in as editable notes.'
        let title = null
        let url = null
        const designTool = find(tools, CANVA_TOOLS.design)
        if (designTool) {
          const answer = await call(designTool.name, canvaArgs(designTool.inputSchema, { designId, intent }))
          const design = answerJson(answer)?.design
          if (!answer.isError && design) {
            title = clip(design.title, 200) || null
            const link = https(design.urls?.view_url) || https(design.urls?.edit_url)
            url = link && canvaHost(link) ? link : null
          }
        }
        let formats = null
        const formatsTool = find(tools, CANVA_TOOLS.formats)
        if (formatsTool) {
          const answer = await call(formatsTool.name, canvaArgs(formatsTool.inputSchema, { designId, intent }))
          if (!answer.isError) formats = formatsOf(answer)
        }
        const order = formats ? ['pptx', 'png'].filter((f) => Object.hasOwn(formats, f)) : ['pptx', 'png']
        if (!order.length) return { noFormat: formats ? Object.keys(formats) : [] }
        let last = null
        for (const format of order) {
          const answer = await call(exportTool.name, canvaArgs(exportTool.inputSchema, { designId, format, intent }))
          const trouble = answer.isError ? exportProblemOf(answer) || { code: 'canva_export_failed', message: `Canva did not export the design: ${clip(answer.text, 300)}` } : exportProblemOf(answer)
          if (trouble?.code === 'canva_license') return { trouble }
          const urls = trouble ? [] : exportUrlsOf(answer)
          if (urls.length) return { format, urls, title, url }
          last = trouble || { code: 'canva_export_failed', message: 'Canva answered with no file to download. Try again in a moment.' }
        }
        return { trouble: last }
      },
    })
    if (result.missing) throw refusal(409, 'tool_off', CONNECT.tool_off)
    if (result.noFormat) throw refusal(422, 'canva_no_format', `Canva cannot export this design as PowerPoint or pictures${result.noFormat.length ? ` (it offers ${result.noFormat.slice(0, 4).join(', ')})` : ''}, so Slatebox cannot bring it in.`)
    if (result.trouble) throw refusal(502, result.trouble.code, result.trouble.message)
    const files = []
    const urls = result.format === 'pptx' ? result.urls.slice(0, 1) : result.urls.slice(0, CANVA_IMPORT_LIMITS.pages)
    for (const link of urls) {
      // Only Canva's own download address (its redirects still checked as public by the fetch).
      if (!canvaHost(link)) throw refusal(502, 'canva_export_failed', 'Canva answered with a download address Slatebox does not fetch.')
      let fetched
      try {
        fetched = await fetchFile(link, { maxBytes: result.format === 'pptx' ? CANVA_IMPORT_LIMITS.pptxBytes : CANVA_IMPORT_LIMITS.pageBytes, timeoutMs: CANVA_IMPORT_LIMITS.fetchMs })
      } catch (error) {
        throw refusal(/too large/i.test(String(error?.message)) ? 413 : 502, 'canva_download_failed', `The exported design could not be downloaded from Canva: ${clip(error?.message || 'no answer', 200)}`)
      }
      files.push(fetched.bytes)
    }
    return { format: result.format, files, title: result.title, url: result.url, more: result.format === 'png' && result.urls.length > urls.length ? result.urls.length - urls.length : 0 }
  }

  /** The design read into the model the import draws: { model, exported, title, url, sha256 }. */
  async function readDesign(principal, designId) {
    const got = await exportDesign(principal, designId)
    const sha256 = createHash('sha256')
    for (const file of got.files) sha256.update(file)
    let model
    try {
      model = got.format === 'pptx'
        ? readDiagram('pptx', got.files[0], { maxBytes: CANVA_IMPORT_LIMITS.pptxBytes })
        : withBudget(() => picturePagesModel(got.files, { title: got.title }))
    } catch (error) {
      if (error instanceof DiagramImportError) throw importProblem(error)
      throw error
    }
    if (got.more) model.warnings.push(`Only the first ${CANVA_IMPORT_LIMITS.pages} pages came in; ${got.more} more ${got.more === 1 ? 'was' : 'were'} left out.`)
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

/** The actions, over a getter for the Canva import (createCanvaImport) or null while invited agents are off. */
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
      description: 'Your Canva designs, through your own Canva connection (Canva\'s search-designs): their ids, titles and links, matching query (else the most recent), up to 50, with a continuation for more. To pick one to import (canva.importDesign). Not connected: connected false and what to do (connect Canva on the Integrations page). Reads only.',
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
          status: { type: 'string', description: 'active, not_connected, needs_sign_in, tools_changed or tool_off.' },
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
      description: 'Bring one of your Canva designs in as notes you can edit, through your own Canva connection: Canva exports it as PowerPoint (its export-design; nothing in Canva changes) and Slatebox reads it as it reads any PowerPoint file. Every page becomes a frame, side by side; its text boxes and shapes become notes with their words and colors, its connectors lines with their arrows and dashes, its tables one note of their rows, and its pictures photo notes where they sit. A page Canva holds as one picture comes in as that picture, and pages says so (pictureOnly). A design Canva cannot write as PowerPoint comes in as one picture a page (exported png). design is the design\'s id or its canva.com/design/... link (canva.designs lists yours). With shareId the design is drawn beside what that slate holds; without, it becomes a new private slate named after the design that links back to it in Canva. You need Canva connected on the Integrations page, with its search and export tools on. Canva refuses designs with premium elements your Canva plan does not include (canva_license). mode "preview" says what would be drawn without saving.',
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
