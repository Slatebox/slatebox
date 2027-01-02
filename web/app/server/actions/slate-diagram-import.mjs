// Import a diagram from another tool (server/diagram-import): a draw.io, Visio, Lucidchart, PowerPoint,
// Excalidraw, tldraw, Graphviz, PlantUML, Mermaid, XMind, FreeMind, OPML or Markdown outline file
// drawn as native notes, lines and frames, on a new private slate or beside what a slate holds.
// Pictures the file holds or links to come in as photo notes where they were drawn: cleaned and
// stored as a phone's photos are (diagram-import/pictures.mjs), removed again when the import is not
// saved, and released with the slate or the note like every photo (common/upload-removal.mjs).
// Free for everyone (MIT). The Miro board import (enterprise/server/miro) draws through
// drawImport too, so every import lands the same way.
// A picture (a whiteboard photo, a sketch, a screenshot) or a document (a PDF, a Word file, a written
// plan) is read by the agent instead (diagram-import/vision.mjs, deps.pictureReader): one agent request,
// on the free agent allowance, then Pro credits or the person's own key. planOnly answers the agent's
// plan and questions without drawing; draft draws a plan without reading the file again (no request).
// Drawn on a slate, what the agent read arrives as suggestions people keep or discard.
import { createHash } from 'node:crypto'
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { ownRightRequired } from './slate-access.mjs'
import { shareIdInput } from './slate-schemas.mjs'
import { applyAllInTurns, createImportedSlate, editableSlate, importRoute, placementOn, refuseOwnDrawing, saveIntoSlate, suggestInto } from './slate-import-core.mjs'
import { DiagramImportError, FORMAT_IDS, IMPORT_FORMATS, IMPORT_LIMITS, IMPORT_ORIGIN, importPlansBy, UNSUPPORTED } from '../diagram-import/index.mjs'
import { takeApart } from '../diagram-import/take-apart.mjs'
import { hasPictures, settlePictures } from '../diagram-import/pictures.mjs'
import { PICTURE_SOURCES } from '../diagram-import/sticky.mjs'
import { AGENT_FORMATS, VISION_LIMITS, agentFormatOf, draftOf, modelOf, planOf, readAnswer, readRequest, sourceOf } from '../diagram-import/vision.mjs'
import { refuseWhilePaused } from './slate-operations.mjs'
import { isLarge } from '../apart/diagrams.mjs'
import { ReadingError } from '../apart/readings.mjs'
import { diagramPlans } from '../../imports/api/common/mermaid/plan.mjs'
import { pictureHeader } from '../common/picture-header.mjs'
import { IMPORT_MAX_BYTES, fileTooLarge, pictureTooLong } from '../../imports/api/common/diagram-formats.mjs'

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
  if (error instanceof ReadingError) return problem(error.status, error.code, error.message)
  if (!(error instanceof DiagramImportError)) return error
  const status = error.code === 'diagram_too_large' ? 413 : error.code === 'diagram_unsupported' ? 415 : 422
  return problem(status, error.code, error.message)
}

// What somebody brings is read in a process of its own (deps.takeApart: apart/files.mjs); where there is none, here.
const filesOf = (deps) => deps.takeApart ?? (async (bytes, file) => takeApart(bytes, file))

// A large diagram is laid out in a process of its own (apart/diagrams.mjs), a small one here: the same plans either way.
const layIn = (deps, principal) => async (model, options) => {
  try {
    if (!deps.layOutDiagram || !isLarge(model)) return diagramPlans(model, options)
    return await deps.layOutDiagram({ source: { model }, options }, { person: principal.userId, plan: model.type === 'gantt' })
  } catch (error) {
    throw error?.code === 'mermaid_too_large' ? new DiagramImportError('diagram_too_large', error.message) : error
  }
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
    // (no fault of the diagram's: too many pictures are waiting, or reading one went wrong)
    .catch((error) => { throw error?.name === 'PhotoRefused' ? problem(error.status, error.code, error.message) : error })
}

/**
 * A read diagram drawn on a new slate (input.shareId left out) or beside what input.shareId holds.
 * source: { format, label, fileName?, sha256?, sourceUrl? } (a new slate remembers it as importedFrom;
 * sourceUrl: where the original lives, a Miro board's https://miro.com/app/board/<id>/).
 * fetchVia: a connection's own fetcher for its linked pictures ({ miro }).
 * → the action's { status, body }
 */
export async function drawImport(principal, input, model, source, ctx, checked = {}, { fetchVia = {} } = {}) {
  const { deps, mode, now, idempotencyKey } = ctx
  const plansFor = async (options, settled) => {
    try {
      return await importPlansBy(layIn(deps, principal), settled, { ...options, label: source.format === 'outline' ? 'outline' : source.label })
    } catch (error) {
      throw importProblem(error)
    }
  }
  const told = (drawn) => ({ ...summary(source.label, drawn), format: source.format, ...(source.sha256 && { fileSha256: source.sha256 }) })
  // Who may draw where is settled before a picture is fetched or stored.
  const slate = input.shareId !== undefined ? checked.slate || (await editableSlate(principal, input.shareId, deps, { inPage: ctx.inPage })) : null
  if (slate) refuseOwnDrawing(slate, 'a diagram')
  const asked = slate ? await importRoute(principal, slate, ctx) : null
  const user = slate ? null : checked.user || (await deps.loadUser(principal.userId))
  if (!slate && (!user || user.isAnonymous)) throw problem(403, 'registration_required', 'Create an account to do this.')
  const pictures = await storePictures(principal, model, { deps, mode }, fetchVia)
  try {
    // suggest (Ask Slatebox's import cards, or an agent that wants a person's yes): drawn on the slate as
    // suggestions people keep or discard, nothing saved yet. Where suggestions are not available, saved as before.
    // An agent whose edits are suggestions there suggests its import too.
    if (slate && (asked || input.suggest === true)) {
      const suggested = await suggestOnto(principal, input, asked?.slate ?? slate, pictures.model, source, ctx, `${source.label}: {drawn}, suggested on the slate to keep or discard.`)
      if (suggested) return { ...suggested, body: { ...suggested.body, ...(source.sha256 && { fileSha256: source.sha256 }) } }
    }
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
    const drawn = await plansFor(placementOn(slate, { preset }))
    const url = new URL('/canvas/' + slate.shareId, deps.appOrigin()).href
    if (mode === 'preview') {
      await applyAllInTurns(deps, slate, drawn.plans, USER_MESSAGE)
      return { status: 200, body: { ...told(drawn), mode, shareId: slate.shareId, url, revision: slate.revision ?? 0 } }
    }
    const saved = await saveIntoSlate(principal, slate, drawn.plans, { deps, now, idempotencyKey, source: 'import-diagram', userMessage: USER_MESSAGE, warnings: drawn.warnings })
    return { status: 201, body: { ...told(drawn), mode, shareId: slate.shareId, url, revision: saved.revision } }
  }
  const drawn = await plansFor({ origin: IMPORT_ORIGIN, preset })
  const stem = String(source.fileName || '').replace(/(\.drawio)?\.[A-Za-z0-9]{1,10}$/, '').trim()
  const name = (input.name ?? drawn.title ?? (stem || null) ?? 'Imported diagram').toString().trim().slice(0, 200) || 'Imported diagram'
  const start = { options: { name, description: '', ...(drawn.mindMap && { mindMapMode: true }) }, nodes: [] }
  let content
  try {
    content = (await applyAllInTurns(deps, start, drawn.plans, USER_MESSAGE)).slate
  } catch (error) {
    throw problem(422, 'diagram_invalid', `The diagram could not be drawn: ${error.message}`)
  }
  if (mode === 'preview') return { status: 200, body: { ...told(drawn), mode, shareId: null, url: null, revision: 0 } }
  const importedFrom = { format: source.label, ...(source.fileName && { fileName: String(source.fileName).slice(0, 200) }), ...(source.sha256 && { sha256: source.sha256 }), ...(originalUrl(source.sourceUrl) && { sourceUrl: originalUrl(source.sourceUrl) }), at: new Date(now()) }
  const made = await createImportedSlate(principal, user, content, { deps, now, projectId: input.projectId, source: 'import-diagram', extra: { importedFrom }, warnings: drawn.warnings })
  return { status: 201, body: { ...told(drawn), mode, ...made } }
}

// ---------- a picture or document, read by the agent ----------

// The Slatebox agent, drawing what a person asked it to read: its suggestions are filed under its own
// name on the slate (one agent per person there), for people to keep or discard.
const readerAgent = (principal) => ({
  kind: 'agent',
  userId: principal.userId,
  tokenId: 'agent:slatebox:picture:' + principal.userId,
  tokenName: 'Slatebox agent',
  scopes: ['slates:read', 'slates:write'],
  builtin: 'slatebox',
})

const readerOf = (deps) => {
  if (!deps.pictureReader) throw problem(501, 'not_available', 'Reading pictures and documents is not available on this server.')
  return deps.pictureReader
}

/**
 * What the agent read, checked (vision.mjs draftOf): from input.draft as it is (no request), else
 * one request to the agent with the file and/or the draft and the person's words. → { draft, cost }
 */
async function agentDraft(principal, input, source, deps, format) {
  const given = input.draft !== undefined ? draftOf(input.draft, { format }) : null
  if (given && !input.instructions) return { draft: given, cost: null }
  const { response, cost } = await readerOf(deps).read(principal, readRequest({ source, draft: given, instructions: input.instructions }), { usable: (answer) => draftOf(readAnswer(answer), { format }) })
  if (response?.abort) {
    const status = response.disabled ? 403 : Number.isInteger(response.status) ? response.status : 503
    throw problem(status, response.disabled ? 'feature_off' : response.code || 'agent_unavailable', response.abortMessage || 'The agent could not read this just now. Try again in a moment.')
  }
  return { draft: draftOf(readAnswer(response), { format }), cost }
}

/**
 * The agent's reading drawn on a slate as suggestions (Keep or Discard), one per plan, each built on
 * the ones before it; where suggestions are not available (no presence), saved as an import is.
 */
async function suggestOnto(principal, input, slate, model, source, ctx, said = null) {
  const { deps, mode } = ctx
  if (mode === 'preview' || !deps.suggestions || !deps.presence?.identify) return null
  let drawn
  try {
    drawn = await importPlansBy(layIn(deps, principal), model, { ...placementOn(slate), label: source.label })
  } catch (error) {
    throw importProblem(error)
  }
  const agent = principal.kind === 'agent' ? principal : readerAgent(principal)
  const who = await deps.presence.identify(agent, slate)
  const suggestions = await suggestInto(agent, slate, drawn.plans, ctx, { who, userMessage: USER_MESSAGE })
  const url = new URL('/canvas/' + slate.shareId, deps.appOrigin()).href
  return {
    status: 202,
    body: {
      ...summary(source.label, drawn),
      format: source.format,
      mode,
      shareId: slate.shareId,
      url,
      revision: slate.revision ?? 0,
      outcome: 'suggested',
      suggestions,
      message: said ? said.replace('{drawn}', `${plural(drawn.notes, 'note')} and ${plural(drawn.lines, 'line')}`) : `The agent drew ${AGENT_FORMATS[source.format]} as ${plural(drawn.notes, 'note')} and ${plural(drawn.lines, 'line')}, suggested on the slate for people to keep or discard.`,
    },
  }
}

/** What the agent reads of a file: a picture cleaned first (upright, at most 2560 pixels, no metadata), as every photo is. */
async function sourceFor(principal, format, bytes, deps) {
  // (how large the file may be is settled before this)
  const maxBytes = IMPORT_MAX_BYTES
  const header = format === 'picture' ? pictureHeader(bytes) : null
  const tooLong = header && pictureTooLong(header.width, header.height)
  if (tooLong) throw problem(413, 'diagram_too_large', tooLong)
  if (format !== 'picture') return (await filesOf(deps)(bytes, { document: true, maxBytes }, { person: principal.userId })).source
  if (!deps.pictureReader?.clean) return sourceOf(format, bytes, { maxBytes })
  let cleaned
  try {
    cleaned = await deps.pictureReader.clean(bytes, { who: principal.userId })
  } catch (error) {
    throw problem(Number.isInteger(error?.status) ? error.status : 415, error?.code || 'diagram_unsupported', error?.message || 'That picture could not be read.')
  }
  return sourceOf(format, cleaned.bytes, { maxBytes })
}

/** A picture or document read by the agent: its plan (planOnly), or drawn on a new slate or as suggestions on one. */
async function readByAgent(principal, input, { format, bytes, fileName }, ctx, checked) {
  if (checked.byLink) throw ownRightRequired()
  const source = bytes ? await sourceFor(principal, format, bytes, ctx.deps) : null
  const { draft, cost } = await agentDraft(principal, input, source, ctx.deps, format)
  const sha256 = bytes ? createHash('sha256').update(bytes).digest('hex') : undefined
  const told = { format, label: format, fileName, ...(sha256 && { sha256 }) }
  const extra = { draft, ...(cost && { cost }) }
  if (input.planOnly) {
    const plan = planOf(draft)
    return {
      status: 200,
      body: {
        ok: true, shareId: input.shareId ?? null, url: null, revision: 0, format, notes: plan.notes, frames: plan.frames, lines: plan.lines,
        created: [], warnings: [], ...(sha256 && { fileSha256: sha256 }), plan, ...extra,
        message: `The agent read ${AGENT_FORMATS[format]}: ${plan.title}, ${plural(plan.notes, 'note')} and ${plural(plan.lines, 'line')}.${plan.questions.length ? ` It asks: ${plan.questions.join(' ')}` : ''} Draw it by sending this draft back (with instructions to change it first).`,
      },
    }
  }
  const model = modelOf(draft)
  if (checked.slate) {
    const suggested = await suggestOnto(principal, input, checked.slate, model, told, ctx)
    if (suggested) return { ...suggested, body: { ...suggested.body, ...extra, ...(sha256 && { fileSha256: sha256 }) } }
  }
  const answer = await drawImport(principal, input, model, told, ctx, checked)
  const body = answer.body
  return {
    ...answer,
    body: { ...body, ...extra, message: `The agent drew ${AGENT_FORMATS[format]} as ${plural(body.notes, 'note')} and ${plural(body.lines, 'line')}${body.frames ? ` in ${plural(body.frames, 'frame')}` : ''}.` },
  }
}

const PICTURE_INPUT_RULE = 'planOnly, draft and instructions are for a picture or a document the agent reads; this file is a diagram Slatebox reads as it is.'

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
    outcome: { type: 'string', enum: ['suggested'], description: 'suggested: what the agent read is on the slate as suggestions people keep or discard (nothing saved yet).' },
    suggestions: { type: 'array', items: { type: 'object' }, description: 'The suggestions made, as list_suggestions gives them: keep or discard them with suggestions.decide.' },
    plan: {
      type: 'object',
      description: 'planOnly: what the agent would draw (its title, summary, counts, the first notes) and its questions for you.',
      properties: { title: { type: 'string' }, summary: { type: 'string' }, layout: { type: 'string' }, notes: { type: 'integer' }, frames: { type: 'integer' }, lines: { type: 'integer' }, outline: { type: 'array', items: { type: 'string' } }, questions: { type: 'array', items: { type: 'string' } } },
    },
    draft: { type: 'object', description: 'A picture or document: what the agent read. Send it back as draft to draw it without reading the file again.' },
    cost: { type: 'object', properties: { route: { type: 'string', description: 'allowance (free agent requests), credits, balance, byok (your own key) or unmetered.' }, micros: { type: 'integer' } } },
  },
  required: ['ok', 'mode', 'shareId', 'format', 'notes', 'lines', 'message'],
}

// A plan's draft sent back (vision.mjs draftOf checks every part of it again).
const DRAFT_INPUT = {
  type: 'object',
  description: 'The draft a planOnly answer gave: draws it without reading the file again (no agent request), or with instructions the agent changes it first.',
  properties: {
    title: { type: 'string', maxLength: 200 },
    summary: { type: 'string', maxLength: 1000 },
    layout: { type: 'string', maxLength: 40 },
    source: { type: 'string', enum: PICTURE_SOURCES, description: 'whiteboard (every note drawn as a sticky note), diagram or document.' },
    shapes: { type: 'array', minItems: 1, maxItems: VISION_LIMITS.shapes, items: { type: 'object' } },
    lines: { type: 'array', maxItems: VISION_LIMITS.lines, items: { type: 'object' } },
    questions: { type: 'array', maxItems: VISION_LIMITS.questions, items: { type: 'string', maxLength: 500 } },
  },
  required: ['shapes'],
}

export default defineAction({
  id: 'slates.importDiagram',
  title: 'Import',
  description:
    'Draw a diagram from another tool as real notes, lines and frames you can edit: draw.io (.drawio, .xml, .drawio.svg, .drawio.png; compressed or not), Visio (.vsdx), Lucidchart (its CSV export, or .vsdx), PowerPoint (.pptx: every slide a frame, its text boxes and shapes as notes, connectors as lines, tables as one note of their rows), Excalidraw (.excalidraw), tldraw (.tldr), Graphviz (.dot, .gv), PlantUML (.puml: component, use case, deployment, state, simple activity, mind maps and work breakdowns), Mermaid (.mmd, or Markdown with a ```mermaid block), XMind (.xmind), FreeMind and Freeplane (.mm), OPML (.opml) and Markdown or text outlines (.md, .txt). Shapes keep where they were drawn, with their colors; connectors become lines with their labels, arrows and dashes; containers, frames, swimlanes and clusters become frames; files with no positions (Graphviz, PlantUML, Lucid CSV, outlines) are laid out again. Pictures come in as photo notes where they were drawn, their size: a PNG, JPEG, GIF or WebP the file holds (draw.io image shapes, Excalidraw files, tldraw assets, Visio media, PowerPoint pictures, XMind images) or links to over https (fetched from public addresses only), cleaned as photos are (no metadata, at most 2560 pixels) and stored once however often the file uses it; up to 50 pictures and 16 MB of them per import. An SVG, another kind of file, or a picture past those limits is left out and named in warnings. The format comes from fileName, else from what the file holds (format names it outright). Give the file as data (base64), or a text format as text. With shareId the diagram is drawn beside what that slate holds (edit access; everyone on it sees it drawn); without, it becomes a new private slate named name (else the diagram\'s title, else the file name) that remembers the file\'s name and SHA-256. A picture (a whiteboard photo, a sketch or a screenshot: PNG, JPEG, GIF or WebP) or a document (a PDF or Word .docx; with format "document", text such as a Markdown plan) is read by the agent instead: one agent request (your free agent requests, then Pro credits or your own key), its model the one your administrator chooses. On a whiteboard photo every note is drawn as a sticky note (one size, words centered, each in the sticky color the photo shows: yellow, orange, pink, purple, blue or green, else yellow), its arrows as lines and the areas drawn around notes as frames. planOnly answers its plan (what it would draw, and up to three questions) and the draft, drawing nothing; send that draft back to draw it (no request), with instructions to have the agent change it first. On a slate, what the agent read arrives as suggestions people keep or discard (outcome suggested). Give a picture or document as data or as url (a public https address). Refused with 415 diagram_unsupported for another kind of file (an older Visio .vsd names what to do), 413 diagram_too_large past 5 MB or a slate\'s limits (1,000 notes, 5,000 lines), 422 diagram_invalid for a damaged file, 422 diagram_empty for one with nothing to draw, 402 when no agent requests are left. mode "preview" says what would be drawn without saving.',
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
      format: { type: 'string', enum: [...FORMAT_IDS, ...Object.keys(AGENT_FORMATS)], description: 'The format, when the file name does not say it. picture or document: the agent reads it (a picture or PDF is found from its bytes without this).' },
      url: { type: 'string', minLength: 9, maxLength: 2000, pattern: '^https://', description: 'A picture or document at a public https address, instead of data.' },
      planOnly: { type: 'boolean', description: 'A picture or document: answer the agent\'s plan and questions and the draft, drawing nothing.' },
      draft: DRAFT_INPUT,
      instructions: { type: 'string', minLength: 1, maxLength: VISION_LIMITS.instructionsChars, description: 'A picture or document: what to draw, or your answers to the plan\'s questions, in your words.' },
      shareId: { ...shareIdInput, description: 'Draw beside what this slate holds. Leave out to make a new private slate.' },
      suggest: { type: 'boolean', description: 'With shareId: draw it as suggestions people keep or discard on the slate (outcome suggested), nothing saved until they keep it.' },
      projectId: { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$', description: 'Make the new slate in this project or folder (without shareId; you need to be an editor of it).' },
    },
    additionalProperties: false,
  },
  output: IMPORT_OUTPUT,
  failure: { code: 'diagram_import_failed', message: 'The diagram could not be imported. Retry with the same key.' },
  tool: {
    name: 'import_diagram',
    // A public URL makes the server fetch a document from a third-party host.
    annotations: { openWorldHint: true },
    title: 'Import a diagram file, or a picture or document the agent reads',
    description: 'Turn a diagram file from another tool (draw.io, Visio, Lucidchart, PowerPoint, Excalidraw, tldraw, Graphviz, PlantUML, Mermaid, XMind, FreeMind, OPML, Markdown outline) into editable notes, lines and frames on a slate, keeping where its shapes were drawn, its pictures as photo notes. A whiteboard photo, sketch, screenshot, PDF or Word document is read by the agent (planOnly first for its plan and questions). Returns the slate link.',
  },
  async handler(principal, input, ctx) {
    if (input.shareId !== undefined && input.projectId !== undefined)
      throw problem(400, 'invalid_request', 'projectId is for a new slate: leave out shareId, or move the slate with projects.moveSlate.')
    // (ctx.file: the file as bytes, from the person's own page, diagram-import/road.mjs)
    const given = [...['data', 'text', 'url', 'draft'].filter((field) => input[field] !== undefined), ...(ctx.file ? ['file'] : [])]
    if (given.length !== 1) throw problem(400, 'invalid_request', 'Give the file as data (base64), text or url, or a plan\'s draft: one of them.')
    if (input.data !== undefined && !/^[A-Za-z0-9+/=\s]+$/.test(input.data)) throw problem(400, 'invalid_request', 'data is the file as base64.', { details: { field: 'data' } })
    if (input.draft !== undefined && input.planOnly && !input.instructions) throw problem(400, 'invalid_request', 'A draft is already a plan: send it without planOnly to draw it, or with instructions to change it.')
    // Who may draw where is settled before the file is read: reading is the costly part.
    const checked = {}
    if (input.shareId !== undefined) {
      checked.slate = await editableSlate(principal, input.shareId, ctx.deps, { inPage: ctx.inPage })
      refuseOwnDrawing(checked.slate, 'a diagram')
      await refuseWhilePaused(principal, { ...ctx, resource: checked.slate })
      // Someone here by the project's link alone brings in diagram files; what the agent reads (every url is that) asks for a right of their own.
      checked.byLink = ctx.inPage === true && !(await ctx.deps.resolveSlateForUser(input.shareId, principal.userId))?.canEdit
      if (checked.byLink && input.url !== undefined) throw ownRightRequired()
    } else {
      checked.user = await ctx.deps.loadUser(principal.userId)
      if (!checked.user || checked.user.isAnonymous) throw problem(403, 'registration_required', 'Create an account to do this.')
    }
    const draw = (bytes, linkedMarkdown = false) => drawFrom(principal, input, { bytes, linkedMarkdown }, ctx, checked)
    if (input.url !== undefined) return fromLink(principal, input.url, ctx.deps, draw)
    const bytes = ctx.file ?? (input.data !== undefined ? Buffer.from(input.data, 'base64') : input.text !== undefined ? Buffer.from(input.text, 'utf8') : null)
    // What came as text in a message is at most 5 MB, as its schema says; a file from the page may be larger (the page's road,
    // diagram-import/road.mjs, had a place for it before it was read).
    if (ctx.file && bytes.length > IMPORT_MAX_BYTES) throw problem(413, 'diagram_too_large', fileTooLarge(bytes.length))
    if (!ctx.file && bytes?.length > IMPORT_LIMITS.bytes) throw problem(413, 'diagram_too_large', `${fileTooLarge(bytes.length, IMPORT_LIMITS.bytes)} In Slatebox, Import a diagram takes a file up to ${IMPORT_MAX_BYTES / 1024 / 1024} MB.`)
    return draw(bytes)
  },
})

/**
 * What a link leads to, read and drawn. Nothing is fetched before there is a place for it (diagram-import/places.mjs): one up to
 * 5 MB has a light one. A larger one is let go of as soon as that is known, and fetched when this server has the memory to read it.
 */
async function fromLink(principal, url, deps, draw) {
  const who = principal.userId
  const reader = readerOf(deps)
  const place = deps.importPlace
  const link = place?.link ?? (async (_who, fetch, work) => work(await fetch()))
  const tooLarge = (size) => problem(413, 'diagram_too_large', fileTooLarge(size, place ? IMPORT_MAX_BYTES : IMPORT_LIMITS.bytes))
  const upTo = (maxBytes) => async () => {
    try {
      const got = await reader.fetch(url, { maxBytes })
      return got.bytes.length > maxBytes ? { size: got.bytes.length } : got
    } catch (error) {
      if (error?.tooLarge) return { size: error.size ?? null }
      if (error?.status && error?.code) throw error
      throw problem(422, 'url_unreadable', `That address could not be read: ${String(error?.message || 'no answer').slice(0, 200)}`)
    }
  }
  // A link to Markdown (served as text/markdown, or a .md/.markdown path) is a document the agent reads.
  const drawn = ({ bytes, contentType }) => draw(bytes, contentType === 'text/markdown' || /\.(md|markdown)$/i.test(new URL(url).pathname))
  const first = await link({ who }, upTo(IMPORT_LIMITS.bytes), async (got) => (got.bytes ? { answer: await drawn(got) } : got))
  if (first.answer) return first.answer
  if (!place || first.size > IMPORT_MAX_BYTES) throw tooLarge(first.size)
  const size = first.size ?? IMPORT_MAX_BYTES
  return place({ who, size, waitMs: 60_000 }, async () => {
    const got = await upTo(size)()
    if (!got.bytes) throw tooLarge(got.size)
    return drawn(got)
  })
}

/** The file (or a plan's draft) read and drawn: who may, and how large it may be, is settled. */
async function drawFrom(principal, input, { bytes, linkedMarkdown }, ctx, checked) {
  let format
  let model
  try {
    // A picture or a document the agent reads (a draft is one already read); any other file a reader takes as it is.
    const agentFormat = bytes ? agentFormatOf(bytes, input.format ?? (linkedMarkdown ? 'document' : undefined)) : Object.hasOwn(AGENT_FORMATS, input.format) ? input.format : 'picture'
    if (agentFormat) return await readByAgent(principal, input, { format: agentFormat, bytes, fileName: input.fileName }, ctx, checked)
    if (input.url !== undefined) throw problem(415, 'diagram_unsupported', 'A url is for a picture or a document. Send a diagram file as data or text.')
    if (input.planOnly || input.instructions !== undefined) throw problem(400, 'invalid_request', PICTURE_INPUT_RULE)
    ;({ format, model } = await filesOf(ctx.deps)(bytes, { format: input.format, fileName: input.fileName, name: input.name, maxBytes: IMPORT_MAX_BYTES }, { person: principal.userId }))
    if (!format) throw problem(415, 'diagram_unsupported', UNSUPPORTED)
  } catch (error) {
    throw importProblem(error)
  }
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  return drawImport(principal, input, model, { format, label: IMPORT_FORMATS[format].label, fileName: input.fileName, sha256 }, ctx, checked)
}
