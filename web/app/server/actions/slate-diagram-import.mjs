// Import a diagram from another tool (server/diagram-import): a draw.io, Visio, Lucidchart,
// Excalidraw, tldraw, Graphviz, PlantUML, Mermaid, XMind, FreeMind, OPML or Markdown outline file
// drawn as native notes, lines and frames, on a new private slate or beside what a slate holds.
// Pictures the file holds or links to come in as photo notes where they were drawn: cleaned and
// stored as a phone's photos are (diagram-import/pictures.mjs), removed again when the import is not
// saved, and released with the slate or the note like every photo (common/upload-removal.mjs).
// Free for everyone (MIT). The Miro board import (enterprise/server/miro) draws through
// drawImport too, so every import lands the same way.
import { createHash } from 'node:crypto'
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { shareIdInput } from './slate-schemas.mjs'
import { applyAll, createImportedSlate, editableSlate, placementOn, refuseOwnDrawing, saveIntoSlate } from './slate-import-core.mjs'
import { DiagramImportError, FORMAT_IDS, IMPORT_FORMATS, IMPORT_LIMITS, IMPORT_ORIGIN, formatOf, importPlans, readDiagram, UNSUPPORTED } from '../diagram-import/index.mjs'
import { hasPictures, settlePictures } from '../diagram-import/pictures.mjs'

const USER_MESSAGE = 'Import a diagram'
// Where an imported slate's original lives (a connection's own source, never a file): https only.
const originalUrl = (value) => {
  try {
    const url = new URL(String(value ?? ''))
    return url.protocol === 'https:' && url.href.length <= 300 ? url.href : null
  } catch {
    return null
  }
}
const hash = { type: 'string', pattern: '^[0-9a-f]{64}$' }
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`

/** A reader's refusal as the API's answer: 413 too large, 415 another kind of file, 422 not a diagram. */
export function importProblem(error) {
  if (!(error instanceof DiagramImportError)) return error
  const status = error.code === 'diagram_too_large' ? 413 : error.code === 'diagram_unsupported' ? 415 : 422
  return problem(status, error.code, error.message)
}

const summary = (label, drawn) => ({
  ok: true,
  notes: drawn.notes,
  frames: drawn.frames ?? 0,
  lines: drawn.lines,
  created: drawn.created,
  warnings: drawn.warnings,
  photos: drawn.photos ?? 0,
  message: `Imported ${/^[aeiou]/i.test(label) ? 'an' : 'a'} ${label} ${drawn.mindMap ? 'mind map' : 'diagram'}: ${plural(drawn.notes, 'note')}, ${plural(drawn.lines, 'line')}${drawn.frames ? `, ${plural(drawn.frames, 'frame')}` : ''}${drawn.photos ? `, ${plural(drawn.photos, 'picture')}` : ''}.`,
})

/**
 * The model's pictures stored as photo notes (none to store: the model as it is). A linked picture
 * is fetched by the app's SSRF-safe fetcher (deps.fetchPicture, common/safe-fetch.mjs), or by a
 * connection's own (fetchVia.miro: Miro's API as the person). → { model, stored }
 */
async function storePictures(principal, model, { deps, mode }, fetchVia = {}) {
  if (!hasPictures(model)) return { model, stored: [] }
  const fetchLink = (url, { via, maxBytes, timeoutMs }) => {
    const fetcher = via ? fetchVia[via] : deps.fetchPicture
    if (!fetcher) throw new Error('No fetcher for this picture.')
    return fetcher(url, { maxBytes, timeoutMs })
  }
  return settlePictures(model, { photos: deps.photos, userId: principal.userId, fetchLink, dryRun: mode === 'preview' })
}

/**
 * A read diagram drawn on a new slate (input.shareId left out) or beside what input.shareId holds.
 * source: { format, label, fileName?, sha256?, sourceUrl? } (a new slate remembers it as importedFrom;
 * sourceUrl: where the original lives, a Miro board's https://miro.com/app/board/<id>/).
 * fetchVia: a connection's own fetcher for its linked pictures ({ miro }).
 * → the action's { status, body }
 */
export async function drawImport(principal, input, model, source, { deps, mode, now, idempotencyKey }, checked = {}, { fetchVia = {} } = {}) {
  const plansFor = (options, settled) => {
    try {
      return importPlans(settled, { ...options, label: source.format === 'outline' ? 'outline' : source.label })
    } catch (error) {
      throw importProblem(error)
    }
  }
  const told = (drawn) => ({ ...summary(source.label, drawn), format: source.format, ...(source.sha256 && { fileSha256: source.sha256 }) })
  // Who may draw where is settled before a picture is fetched or stored.
  const slate = input.shareId !== undefined ? checked.slate || (await editableSlate(principal, input.shareId, deps)) : null
  if (slate) refuseOwnDrawing(slate, 'a diagram')
  const user = slate ? null : checked.user || (await deps.loadUser(principal.userId))
  if (!slate && (!user || user.isAnonymous)) throw problem(403, 'registration_required', 'Create an account to do this.')
  const pictures = await storePictures(principal, model, { deps, mode }, fetchVia)
  try {
    return await drawOnto(principal, input, pictures.model, source, { deps, mode, now, idempotencyKey }, { slate, user, plansFor, told })
  } catch (error) {
    // Nothing points at a picture whose import was not saved.
    await Promise.all(pictures.stored.map((key) => deps.photos.remove(key).catch(() => {})))
    throw error
  }
}

async function drawOnto(principal, input, model, source, { deps, mode, now, idempotencyKey }, { slate, user, plansFor: plansOf, told }) {
  const plansFor = (options) => plansOf(options, model)
  // The team's note look (its preset), for notes with no note of the slate's own to take after.
  let preset
  try { preset = (await deps.teamNoteLook?.(slate ? slate.orgId : user?.orgId)) ?? undefined } catch { preset = undefined }
  if (slate) {
    const drawn = plansFor(placementOn(slate, { preset }))
    const url = new URL('/canvas/' + slate.shareId, deps.appOrigin()).href
    if (mode === 'preview') {
      applyAll(deps, slate, drawn.plans, USER_MESSAGE)
      return { status: 200, body: { ...told(drawn), mode, shareId: slate.shareId, url, revision: slate.revision ?? 0 } }
    }
    const saved = await saveIntoSlate(principal, slate, drawn.plans, { deps, now, idempotencyKey, source: 'import-diagram', userMessage: USER_MESSAGE })
    return { status: 201, body: { ...told(drawn), mode, shareId: slate.shareId, url, revision: saved.revision } }
  }
  const drawn = plansFor({ origin: IMPORT_ORIGIN, preset })
  const stem = String(source.fileName || '').replace(/(\.drawio)?\.[A-Za-z0-9]{1,10}$/, '').trim()
  const name = (input.name ?? drawn.title ?? (stem || null) ?? 'Imported diagram').toString().trim().slice(0, 200) || 'Imported diagram'
  const start = { options: { name, description: '', ...(drawn.mindMap && { mindMapMode: true }) }, nodes: [] }
  let content
  try {
    content = applyAll(deps, start, drawn.plans, USER_MESSAGE).slate
  } catch (error) {
    throw problem(422, 'diagram_invalid', `The diagram could not be drawn: ${error.message}`)
  }
  if (mode === 'preview') return { status: 200, body: { ...told(drawn), mode, shareId: null, url: null, revision: 0 } }
  const importedFrom = { format: source.label, ...(source.fileName && { fileName: String(source.fileName).slice(0, 200) }), ...(source.sha256 && { sha256: source.sha256 }), ...(originalUrl(source.sourceUrl) && { sourceUrl: originalUrl(source.sourceUrl) }), at: new Date(now()) }
  const made = await createImportedSlate(principal, user, content, { deps, now, projectId: input.projectId, source: 'import-diagram', extra: { importedFrom } })
  return { status: 201, body: { ...told(drawn), mode, ...made } }
}

export const IMPORT_OUTPUT = {
  type: 'object',
  properties: {
    ok: { type: 'boolean' },
    mode: { type: 'string', enum: ['save', 'preview'] },
    shareId: { type: ['string', 'null'] },
    url: { type: ['string', 'null'] },
    revision: { type: 'integer', minimum: 0 },
    format: { type: 'string' },
    notes: { type: 'integer' },
    frames: { type: 'integer' },
    lines: { type: 'integer' },
    photos: { type: 'integer', description: 'The pictures brought in as photo notes.' },
    created: { type: 'array', items: { type: 'string' }, description: 'The ids of the notes drawn (frames first).' },
    fileSha256: { ...hash, description: 'SHA-256 of the file read.' },
    warnings: { type: 'array', items: { type: 'string' }, description: 'What was left out (an SVG or linked picture that could not be fetched, free-hand strokes, lines with a loose end) and why.' },
    message: { type: 'string' },
  },
  required: ['ok', 'mode', 'shareId', 'format', 'notes', 'lines', 'message'],
}

export default defineAction({
  id: 'slates.importDiagram',
  title: 'Import',
  description:
    'Draw a diagram from another tool as real notes, lines and frames you can edit: draw.io (.drawio, .xml, .drawio.svg, .drawio.png; compressed or not), Visio (.vsdx), Lucidchart (its CSV export, or .vsdx), Excalidraw (.excalidraw), tldraw (.tldr), Graphviz (.dot, .gv), PlantUML (.puml: component, use case, deployment, state, simple activity, mind maps and work breakdowns), Mermaid (.mmd, or Markdown with a ```mermaid block), XMind (.xmind), FreeMind and Freeplane (.mm), OPML (.opml) and Markdown or text outlines (.md, .txt). Shapes keep where they were drawn, with their colors; connectors become lines with their labels, arrows and dashes; containers, frames, swimlanes and clusters become frames; files with no positions (Graphviz, PlantUML, Lucid CSV, outlines) are laid out again. Pictures come in as photo notes where they were drawn, their size: a PNG, JPEG, GIF or WebP the file holds (draw.io image shapes, Excalidraw files, tldraw assets, Visio media, XMind images) or links to over https (fetched from public addresses only), cleaned as photos are (no metadata, at most 2560 pixels) and stored once however often the file uses it; up to 50 pictures and 16 MB of them per import. An SVG, another kind of file, or a picture past those limits is left out and named in warnings. The format comes from fileName, else from what the file holds (format names it outright). Give the file as data (base64), or a text format as text. With shareId the diagram is drawn beside what that slate holds (edit access; everyone on it sees it drawn); without, it becomes a new private slate named name (else the diagram\'s title, else the file name) that remembers the file\'s name and SHA-256. Refused with 415 diagram_unsupported for another kind of file (an older Visio .vsd names what to do), 413 diagram_too_large past 5 MB or a slate\'s limits (1,000 notes, 5,000 lines), 422 diagram_invalid for a damaged file, 422 diagram_empty for one with nothing to draw. mode "preview" says what would be drawn without saving.',
  toolset: 'slates',
  kind: 'write',
  scope: 'slates:write',
  principals: ['person', 'agent'],
  mounts: { ddp: true, http: { method: 'POST', path: '/slates/import-diagram', operationId: 'importDiagram' } },
  modes: ['save', 'preview'],
  idempotency: 'optional',
  replay: 'stored',
  bodyLimit: '8mb',
  input: {
    type: 'object',
    properties: {
      data: { type: 'string', minLength: 1, maxLength: 7_000_000, description: 'The file, base64 (at most 5 MB). Give this or text.' },
      text: { type: 'string', minLength: 1, maxLength: 1_000_000, description: 'A text format (Graphviz, PlantUML, Mermaid, an outline, draw.io XML, OPML ...) as plain text, instead of data.' },
      name: { type: 'string', minLength: 1, maxLength: 200, description: 'The new slate\'s name (without shareId).' },
      fileName: { type: 'string', minLength: 1, maxLength: 200, description: 'The file\'s name; its extension names the format when format is left out. Without either, the format comes from what the file holds.' },
      format: { type: 'string', enum: FORMAT_IDS, description: 'The format, when the file name does not say it.' },
      shareId: { ...shareIdInput, description: 'Draw beside what this slate holds. Leave out to make a new private slate.' },
      projectId: { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$', description: 'Make the new slate in this project or folder (without shareId; you need to be an editor of it).' },
    },
    additionalProperties: false,
  },
  output: IMPORT_OUTPUT,
  failure: { code: 'diagram_import_failed', message: 'The diagram could not be imported. Retry with the same key.' },
  tool: {
    name: 'import_diagram',
    title: 'Import a draw.io, Visio, Lucid, Excalidraw, PlantUML or other diagram',
    description: 'Turn a diagram file from another tool (draw.io, Visio, Lucidchart, Excalidraw, tldraw, Graphviz, PlantUML, Mermaid, XMind, FreeMind, OPML, Markdown outline) into editable notes, lines and frames on a slate, keeping where its shapes were drawn, its pictures as photo notes. Returns the slate link.',
  },
  async handler(principal, input, ctx) {
    if (input.shareId !== undefined && input.projectId !== undefined)
      throw problem(400, 'invalid_request', 'projectId is for a new slate: leave out shareId, or move the slate with projects.moveSlate.')
    if ((input.data === undefined) === (input.text === undefined)) throw problem(400, 'invalid_request', 'Give the file as data (base64) or text, not both.')
    if (input.data !== undefined && !/^[A-Za-z0-9+/=\s]+$/.test(input.data)) throw problem(400, 'invalid_request', 'data is the file as base64.', { details: { field: 'data' } })
    const bytes = input.data !== undefined ? Buffer.from(input.data, 'base64') : Buffer.from(input.text, 'utf8')
    if (bytes.length > IMPORT_LIMITS.bytes) throw problem(413, 'diagram_too_large', 'The file is larger than 5 MB.')
    // Who may draw where is settled before the file is read: reading is the costly part.
    const checked = {}
    if (input.shareId !== undefined) {
      checked.slate = await editableSlate(principal, input.shareId, ctx.deps)
      refuseOwnDrawing(checked.slate, 'a diagram')
    } else {
      checked.user = await ctx.deps.loadUser(principal.userId)
      if (!checked.user || checked.user.isAnonymous) throw problem(403, 'registration_required', 'Create an account to do this.')
    }
    let format
    let model
    try {
      format = formatOf(input.fileName ?? '', bytes, input.format)
      if (!format) throw problem(415, 'diagram_unsupported', UNSUPPORTED)
      model = readDiagram(format, bytes, { name: input.name })
    } catch (error) {
      throw importProblem(error)
    }
    const sha256 = createHash('sha256').update(bytes).digest('hex')
    return drawImport(principal, input, model, { format, label: IMPORT_FORMATS[format].label, fileName: input.fileName, sha256 }, ctx, checked)
  },
})
