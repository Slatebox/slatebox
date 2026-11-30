import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { shareIdInput } from './slate-schemas.mjs'
import { mermaidProblem } from './slate-mermaid-export.mjs'
import { applyAll as applyPlans, createImportedSlate, editableSlate, placementOn, refuseOwnDrawing, saveIntoSlate } from './slate-import-core.mjs'
import { canonicalFromModel, diagramPlans, importOrigin, parseMermaid, MERMAID_MAX_LENGTH } from '../../imports/api/common/mermaid/index.mjs'
import { parseOutline } from '../../imports/api/common/mermaid/outline.mjs'

const USER_MESSAGE = 'Import Mermaid'

const applyAll = (deps, target, plans) => applyPlans(deps, target, plans, USER_MESSAGE)

const summary = (drawn, { outline = false } = {}) => ({
  ok: true,
  kind: drawn.kind,
  notes: drawn.notes,
  frames: drawn.frames,
  lines: drawn.lines,
  created: drawn.created,
  warnings: drawn.warnings,
  message: `${outline ? 'Drew the outline as a mind map' : `Imported a Mermaid ${{ flowchart: 'flowchart', mindmap: 'mind map', gantt: 'Gantt chart' }[drawn.kind]}`}: ${drawn.notes} note${drawn.notes === 1 ? '' : 's'}, ${drawn.lines} line${drawn.lines === 1 ? '' : 's'}${drawn.frames ? `, ${drawn.frames} frame${drawn.frames === 1 ? '' : 's'}` : ''}.`,
})

const syncSummary = (drawn) => ({
  ok: true,
  kind: 'flowchart',
  notes: drawn.created.length,
  frames: 0,
  lines: drawn.connected.length,
  created: drawn.created,
  updated: drawn.updated,
  deleted: drawn.deleted,
  disconnected: drawn.disconnected,
  kept: drawn.kept,
  warnings: drawn.warnings,
  message: drawn.plans[0]?.message ?? 'The slate already says what the diagram says.',
})

// Sync: the diagram read back onto this slate, changing only what it changed (mermaid/sync.mjs).
// Notes named in base (the diagram as last synced) that the diagram drops are deleted; nothing is moved.
function syncDrawn(slate, model, input) {
  let base = null
  if (input.base !== undefined) {
    try {
      base = canonicalFromModel(parseMermaid(input.base))
    } catch (error) {
      throw mermaidProblem(error)
    }
  }
  try {
    return diagramPlans(model, { sync: { current: slate, base } })
  } catch (error) {
    if (error?.code === 'mermaid_unsupported') throw problem(422, 'mermaid_unsupported', error.message)
    throw error
  }
}

async function importInto(principal, input, model, { deps, mode, now, idempotencyKey }) {
  const slate = await editableSlate(principal, input.shareId, deps)
  refuseOwnDrawing(slate, 'Mermaid')
  const drawn = input.sync ? syncDrawn(slate, model, input) : diagramPlans(model, placementOn(slate))
  const url = new URL('/canvas/' + slate.shareId, deps.appOrigin()).href
  const told = input.sync ? syncSummary : (made) => summary(made, { outline: input.outline !== undefined })
  if (mode === 'preview' || (input.sync && !drawn.plans.length)) {
    applyAll(deps, slate, drawn.plans)
    return { status: 200, body: { ...told(drawn), shareId: slate.shareId, url, revision: slate.revision ?? 0 } }
  }
  const saved = await saveIntoSlate(principal, slate, drawn.plans, { deps, now, idempotencyKey, source: 'mermaid', userMessage: USER_MESSAGE })
  return { status: 201, body: { ...told(drawn), shareId: slate.shareId, url, revision: saved.revision } }
}

async function importNew(principal, input, model, { deps, mode, now }) {
  const user = await deps.loadUser(principal.userId)
  if (!user || user.isAnonymous) throw problem(403, 'registration_required', 'Create an account to do this.')
  const drawn = diagramPlans(model, { origin: importOrigin([]) })
  const name = (input.name ?? drawn.title ?? 'Imported diagram').toString().trim().slice(0, 200) || 'Imported diagram'
  const start = { options: { name, description: '', ...(drawn.mindMap && { mindMapMode: true }) }, nodes: [] }
  const { slate: content } = applyAll(deps, start, drawn.plans)
  const outline = { outline: input.outline !== undefined }
  if (mode === 'preview') return { status: 200, body: { ...summary(drawn, outline), shareId: null, url: null, revision: 0 } }
  const made = await createImportedSlate(principal, user, content, { deps, now, projectId: input.projectId, source: 'mermaid' })
  return { status: 201, body: { ...summary(drawn, outline), ...made } }
}

export default defineAction({
  id: 'slates.importMermaid',
  title: 'Draw Mermaid',
  description:
    'Draw a Mermaid flowchart, mind map or Gantt chart as real notes and lines, laid out in the diagram\'s direction (subgraphs and Gantt sections become frames). With shareId the diagram is added beside what that slate holds (it needs edit access; everyone on the slate sees it drawn); without, it becomes a new private slate of yours named name (or the diagram\'s title). Mermaid in a Markdown ```mermaid block is read too. Instead of mermaid, outline takes plain lines (one item per line, indented for children; bullets, numbers and # headings are read) and draws them as a mind map with each item\'s words exactly as written. Another kind of diagram is refused with 422 mermaid_unsupported; a mistake with 400 mermaid_invalid naming its line; a diagram past a slate\'s limits (1,000 notes counting frames, 5,000 lines, frames 50 deep, or a subgraph too big for one frame) with 422 mermaid_too_large. mode "preview" shows what would be drawn without saving.',
  toolset: 'slates',
  kind: 'write',
  scope: 'slates:write',
  principals: ['person', 'agent'],
  mounts: { ddp: true, http: { method: 'POST', path: '/slates/mermaid', operationId: 'importMermaid' } },
  modes: ['save', 'preview'],
  idempotency: 'optional',
  replay: 'stored',
  // 100,000 characters of Mermaid fit; text past that is refused with 413 payload_too_large.
  bodyLimit: '128kb',
  input: {
    type: 'object',
    properties: {
      mermaid: {
        type: 'string',
        minLength: 1,
        maxLength: MERMAID_MAX_LENGTH,
        description: 'Mermaid source (flowchart/graph, mindmap or gantt), or Markdown holding a ```mermaid block. Give this or outline.',
      },
      outline: {
        type: 'string',
        minLength: 1,
        // Longer than OUTLINE_MAX_LENGTH is refused by the reader with 422 mermaid_too_large, as a diagram past a slate's limits is.
        maxLength: MERMAID_MAX_LENGTH,
        description: 'Instead of mermaid: an outline, one item per line, indented (spaces or tabs) for children; leading bullets and numbers are dropped and # headings nest by level. Drawn as a mind map (up to 20,000 characters and 1,000 items), each item\'s words kept exactly as written. Several items at the top go around a central idea named by name (or "Outline").',
      },
      shareId: { ...shareIdInput, description: 'Add to this slate. Leave out to make a new private slate.' },
      name: { type: 'string', minLength: 1, maxLength: 200, description: 'The new slate\'s name (without shareId).' },
      projectId: { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$', description: 'Make the new slate in this project or folder (without shareId; you need to be an editor of it).' },
      sync: {
        type: 'boolean',
        description:
          'With shareId: read a flowchart back onto the slate it came from (canonical export, format names = note ids) instead of drawing it beside: new names are drawn, changed text and shapes updated, lines connected, disconnected or relabeled; nothing is moved. Notes and lines named in base that the diagram drops are deleted; notes added on the slate since are never touched.',
      },
      base: { type: 'string', minLength: 1, maxLength: MERMAID_MAX_LENGTH, description: 'With sync: the diagram as last synced (what the slate and the file last agreed on). Only what it names may be deleted.' },
    },
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      ok: { type: 'boolean' },
      mode: { type: 'string', enum: ['save', 'preview'] },
      shareId: { type: ['string', 'null'] },
      url: { type: ['string', 'null'] },
      revision: { type: 'integer', minimum: 0 },
      kind: { type: 'string', enum: ['flowchart', 'mindmap', 'gantt'] },
      notes: { type: 'integer' },
      frames: { type: 'integer' },
      lines: { type: 'integer' },
      created: { type: 'array', items: { type: 'string' }, description: 'The ids of the notes drawn (frames first).' },
      updated: { type: 'array', items: { type: 'string' }, description: 'With sync: the notes and lines changed.' },
      deleted: { type: 'array', items: { type: 'string' }, description: 'With sync: the notes removed.' },
      disconnected: { type: 'array', items: { type: 'string' }, description: 'With sync: the lines removed.' },
      kept: { type: 'array', items: { type: 'string' }, description: 'With sync: notes a person changed that the diagram would have changed, left as they are.' },
      warnings: { type: 'array', items: { type: 'string' } },
      message: { type: 'string' },
    },
    required: ['ok', 'mode', 'shareId', 'kind', 'notes', 'lines', 'message'],
  },
  failure: { code: 'mermaid_import_failed', message: 'The diagram could not be drawn. Retry with the same key.' },
  tool: { name: 'import_mermaid', title: 'Draw a mind map, flowchart or Gantt plan', description: 'Draw an editable mind map, brainstorm, flowchart or project plan (Gantt chart) on a shared slate, from an outline written in Mermaid (flowchart/graph, mindmap or gantt), on a new slate or beside what an existing slate holds. Returns the slate link, where the team edits it live and can present it.', annotations: { destructiveHint: true } },
  handler(principal, input, ctx) {
    if (input.shareId !== undefined && input.projectId !== undefined)
      throw problem(400, 'invalid_request', 'projectId is for a new slate: leave out shareId, or move the slate with projects.moveSlate.')
    if ((input.mermaid === undefined) === (input.outline === undefined))
      throw problem(400, 'invalid_request', 'Give either mermaid or outline, not both.')
    if (input.outline !== undefined && (input.sync || input.base !== undefined))
      throw problem(400, 'invalid_request', 'sync reads a Mermaid diagram back onto its slate: give mermaid, not outline.')
    let model
    try {
      model = input.outline !== undefined ? parseOutline(input.outline, { title: input.name }) : parseMermaid(input.mermaid)
    } catch (error) {
      throw mermaidProblem(error)
    }
    if (input.shareId === undefined && (input.sync || input.base !== undefined))
      throw problem(400, 'invalid_request', 'sync reads a diagram back onto the slate it came from: give that slate\'s shareId.')
    if (input.base !== undefined && !input.sync) throw problem(400, 'invalid_request', 'base goes with sync: true.')
    return input.shareId === undefined ? importNew(principal, input, model, ctx) : importInto(principal, input, model, ctx)
  },
})
