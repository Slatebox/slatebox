import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { shareIdInput } from './slate-schemas.mjs'
import { mermaidProblem } from './slate-mermaid-export.mjs'
import { isOutsideAgent } from '../growth/adoption-core.mjs'
import { commentedNotes } from './slate-access.mjs'
import { applyAllInTurns, createImportedSlate, editableSlate, importRoute, placementOn, refuseOwnDrawing, saveIntoSlate, suggestInto } from './slate-import-core.mjs'
import { canonicalFromModel, diagramPlans, importOrigin, lockedWords, parseMermaid, syncMessage, KIND_NAME, MERMAID_MAX_LENGTH } from '../../imports/api/common/mermaid/index.mjs'
import { parseOutline } from '../../imports/api/common/mermaid/outline.mjs'
import { boardSlateContent, checkedBoard, saveBoardInto } from './mermaid-board.mjs'
import { isLarge } from '../apart/diagrams.mjs'
import { ReadingError } from '../apart/readings.mjs'

const USER_MESSAGE = 'Import Mermaid'
// touched (sync only): note ids, as many as a slate holds
const TOUCHED_ID = /^[A-Za-z0-9_-]{1,64}$/
const TOUCHED_MAX = 1000

const applyAll = (deps, target, plans) => applyAllInTurns(deps, target, plans, USER_MESSAGE)

// What the caller gave, as the layout beside the app reads it again (apart/diagram-reader.mjs).
const sourceOf = (input) => (input.outline !== undefined ? { outline: input.outline, title: input.name } : { mermaid: input.mermaid })

/**
 * A large diagram is laid out in a process of its own (apart/diagrams.mjs), a small one here: the same plans either way.
 * job: { options } to draw it, or { sync } to read it back onto its slate (base as its text); here() → those plans, made here.
 */
async function laidOut(deps, principal, input, model, job, here) {
  if (!deps.layOutDiagram || !isLarge(model)) return here()
  try {
    return await deps.layOutDiagram({ source: sourceOf(input), ...job }, { person: principal.userId, plan: model.type === 'gantt' })
  } catch (error) {
    throw error instanceof ReadingError ? problem(error.status, error.code, error.message) : error
  }
}

// Drawn as planned; a diagram the planner can't place is the caller's 4xx, never a retry.
async function planned(deps, principal, input, model, options) {
  try {
    return await laidOut(deps, principal, input, model, { options }, () => diagramPlans(model, options))
  } catch (error) {
    throw mermaidProblem(error)
  }
}

// The team's note look (its default preset's colours and type), when the team chose one; never a reason to fail.
async function teamLook(deps, orgId) {
  try {
    return orgId ? (await deps.teamNoteLook?.(orgId)) ?? undefined : undefined
  } catch {
    return undefined
  }
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`
// A kanban or quadrant chart is a board: the library's component it became, and its lanes and cards.
const COMPONENT_NAME = { 'team-board': 'team board', 'impact-effort': 'impact × effort board' }
const boardSaid = (drawn) =>
  `Imported a Mermaid ${KIND_NAME[drawn.kind]} as a ${COMPONENT_NAME[drawn.board.component]}: ${drawn.lanes ? `${plural(drawn.lanes, 'lane')}, ` : ''}${plural(drawn.cards, 'card')}.`

const summary = (drawn, { outline = false } = {}) => ({
  ok: true,
  kind: drawn.kind,
  notes: drawn.notes,
  frames: drawn.frames,
  lines: drawn.lines,
  created: drawn.created,
  warnings: drawn.warnings,
  ...(drawn.board && { board: { component: drawn.board.component, title: drawn.board.workshop.title, lanes: drawn.board.workshop.lanes.length, cards: drawn.cards } }),
  message: drawn.board
    ? boardSaid(drawn)
    : `${outline ? 'Drew the outline as a mind map' : `Imported a Mermaid ${KIND_NAME[drawn.kind]}`}: ${plural(drawn.notes, 'note')}, ${plural(drawn.lines, 'line')}${drawn.frames ? `, ${plural(drawn.frames, 'frame')}` : ''}.`,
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
  message: drawn.plans.length || drawn.locked.length ? syncMessage(drawn) : 'The slate already says what the diagram says.',
})

// Notes somebody locked between the read and the save: they stayed, so the answer says so, as it does for one that was
// locked before (mermaid/sync.mjs).
function withStayed(drawn, skipped, slate) {
  const ids = [...new Set((skipped ?? []).filter(({ kind }) => kind === 'update_nodes' || kind === 'delete_nodes').map(({ id }) => id))]
  if (!ids.length) return drawn
  const stayed = new Set(ids)
  const changed = (list) => list.filter((id) => !stayed.has(id))
  const textOf = (id) => slate.nodes?.find((node) => node?.options?.id === id)?.options.text
  return {
    ...drawn,
    updated: changed(drawn.updated),
    deleted: changed(drawn.deleted),
    kept: [...new Set([...drawn.kept, ...ids])],
    locked: [...new Set([...drawn.locked, ...ids])],
    warnings: [...drawn.warnings, ...ids.map((id) => lockedWords(id, textOf(id)))],
  }
}

// Sync: the diagram read back onto this slate, changing only what it changed (mermaid/sync.mjs).
// Notes named in base (the diagram as last synced) that the diagram drops are deleted; nothing is moved.
// touched (a coding agent's round trip, slatebox-mcp connect): notes the person changed since base keep
// their text or shape, and one the person deleted is not drawn again. A note somebody has an open comment on is never deleted.
async function syncDrawn(deps, principal, slate, model, input) {
  if (!['flowchart', 'mindmap', 'gantt'].includes(model.type)) throw problem(422, 'mermaid_unsupported', `sync reads a flowchart back onto its slate; this is a ${KIND_NAME[model.type] ?? 'diagram of another kind'}. Leave out sync to draw it beside.`)
  let base = null
  if (input.base !== undefined) {
    try {
      base = canonicalFromModel(parseMermaid(input.base))
    } catch (error) {
      throw mermaidProblem(error)
    }
  }
  try {
    const touched = input.touched ?? null, commented = Object.fromEntries(await commentedNotes(deps, slate, principal))
    return await laidOut(deps, principal, input, model, { sync: { current: slate, base: input.base ?? null, touched, commented } }, () => diagramPlans(model, { sync: { current: slate, base, touched, commented } }))
  } catch (error) {
    if (error?.code === 'mermaid_unsupported') throw problem(422, 'mermaid_unsupported', error.message)
    throw mermaidProblem(error)
  }
}

async function importInto(principal, input, model, ctx) {
  const { deps, mode, now, idempotencyKey, inPage } = ctx
  const slate = await editableSlate(principal, input.shareId, deps, { inPage })
  refuseOwnDrawing(slate, 'Mermaid')
  // A repository or a coding agent keeping its own diagram up to date (sync) on its person's own slate saves, as it says
  // it does; everything else an agent draws here lands as its edits do.
  const route = await importRoute(principal, slate, ctx)
  const asked = input.sync && slate.userId === principal.userId ? null : route
  const on = asked?.slate ?? slate
  const drawn = input.sync ? await syncDrawn(deps, principal, on, model, input) : await planned(deps, principal, input, model, placementOn(on, { preset: await teamLook(deps, slate.orgId) }))
  const url = new URL('/canvas/' + slate.shareId, deps.appOrigin()).href
  if (drawn.board) {
    const workshop = checkedBoard(drawn.board)
    if (mode === 'preview') return { status: 200, body: { ...summary(drawn), shareId: slate.shareId, url, revision: slate.revision ?? 0 } }
    const saved = await saveBoardInto(principal, slate, workshop, { deps })
    const body = summary(drawn)
    return { status: 201, body: { ...body, board: { ...body.board, boardId: saved.boardId }, shareId: slate.shareId, url, revision: saved.revision } }
  }
  const told = input.sync ? syncSummary : (made) => summary(made, { outline: input.outline !== undefined })
  if (mode === 'preview' || (input.sync && !drawn.plans.length)) {
    await applyAll(deps, on, drawn.plans)
    return { status: 200, body: { ...told(drawn), shareId: slate.shareId, url, revision: slate.revision ?? 0 } }
  }
  if (asked) {
    const suggestions = await suggestInto(principal, slate, drawn.plans, ctx, { who: asked.who, userMessage: USER_MESSAGE })
    const body = told(drawn)
    return { status: 202, body: { ...body, shareId: slate.shareId, url, revision: slate.revision ?? 0, outcome: 'suggested', suggestions, message: `${body.message} Suggested on the slate for a person to keep or discard: nothing is saved until then.` } }
  }
  const saved = await saveIntoSlate(principal, slate, drawn.plans, { deps, now, idempotencyKey, source: 'mermaid', userMessage: USER_MESSAGE, warnings: drawn.warnings, savedAtOnce: Boolean(route) && !asked })
  return { status: 201, body: { ...told(input.sync ? withStayed(drawn, saved.skipped, slate) : drawn), shareId: slate.shareId, url, revision: saved.revision } }
}

async function importNew(principal, input, model, { deps, mode, now }) {
  const user = await deps.loadUser(principal.userId)
  if (!user || user.isAnonymous) throw problem(403, 'registration_required', 'Create an account to do this.')
  const drawn = await planned(deps, principal, input, model, { origin: importOrigin([]), preset: await teamLook(deps, user.orgId), byKind: isOutsideAgent(principal) && !principal.apps })
  const name = (input.name ?? drawn.title ?? 'Imported diagram').toString().trim().slice(0, 200) || 'Imported diagram'
  if (drawn.board) {
    const workshop = checkedBoard(drawn.board)
    if (mode === 'preview') return { status: 200, body: { ...summary(drawn), shareId: null, url: null, revision: 0 } }
    const { content, extra } = boardSlateContent(workshop, name)
    const made = await createImportedSlate(principal, user, content, { deps, now, projectId: input.projectId, source: 'mermaid', extra, warnings: drawn.warnings })
    const body = summary(drawn)
    return { status: 201, body: { ...body, board: { ...body.board, boardId: 'main' }, ...made } }
  }
  const start = { options: { name, description: '', ...(drawn.mindMap && { mindMapMode: true }) }, nodes: [] }
  const { slate: content } = await applyAll(deps, start, drawn.plans)
  const outline = { outline: input.outline !== undefined }
  if (mode === 'preview') return { status: 200, body: { ...summary(drawn, outline), shareId: null, url: null, revision: 0 } }
  const made = await createImportedSlate(principal, user, content, { deps, now, projectId: input.projectId, source: 'mermaid', warnings: drawn.warnings })
  return { status: 201, body: { ...summary(drawn, outline), ...made } }
}

export default defineAction({
  id: 'slates.importMermaid',
  title: 'Draw Mermaid',
  description:
    'Draw Mermaid as real notes and lines, laid out in the diagram\'s direction. Reads flowchart/graph, mindmap, gantt, classDiagram (each class one note: its name, then its members as rows; relation kinds and cardinality as words on the line, such as "extends" or "part of [1 → many]"), stateDiagram (start and end as small circles, choice and fork as marks, composite states as frames), erDiagram (each entity one note with its fields as rows; cardinality as words on the line), C4Context/C4Container/C4Component/C4Dynamic/C4Deployment and architecture-beta (parts in Living architecture\'s shapes and colors: people, services, databases, queues; boundaries and groups as frames), kanban (a team board: columns as lanes, items as cards; 2 to 5 columns and up to 24 cards, else frames of notes) and quadrantChart (an impact × effort board: each point a card at its x and y as scores 0 to 10; up to 40). Subgraphs, sections, namespaces, boundaries and groups become frames. With shareId the diagram is added beside what that slate holds (it needs edit access; everyone on the slate sees it drawn); without, it becomes a new private slate of yours named name (or the diagram\'s title). Mermaid in a Markdown ```mermaid block is read too. Instead of mermaid, outline takes plain lines (one item per line, indented for children; bullets, numbers and # headings are read) and draws them as a mind map with each item\'s words exactly as written. Sequence, pie, journey and other kinds are refused with 422 mermaid_unsupported; a mistake with 400 mermaid_invalid naming its line; a diagram past a slate\'s limits (1,000 notes counting frames, 5,000 lines, frames 50 deep, or a subgraph too big for one frame) with 422 mermaid_too_large; a board on a slate that holds 8 with 409 component_opens_new_slate. mode "preview" shows what would be drawn without saving.',
  toolset: 'slates',
  kind: 'write',
  scope: 'slates:write',
  // A guest (from their page only: a token is never a guest's) adds to a slate they may edit; importNew refuses them a new one.
  principals: ['person', 'guest', 'agent'],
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
        description: 'Mermaid source (flowchart/graph, mindmap, gantt, classDiagram, stateDiagram, erDiagram, kanban, quadrantChart, C4Context and the other C4 kinds, or architecture-beta), or Markdown holding a ```mermaid block. Give this or outline.',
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
      touched: {
        type: 'object',
        maxProperties: 1000,
        propertyNames: { pattern: '^[A-Za-z0-9_-]{1,64}$' },
        additionalProperties: { type: 'array', items: { type: 'string', enum: ['text', 'shape', 'deleted'] }, maxItems: 3, uniqueItems: true },
        description: 'With sync: notes a person changed since base; their text/shape is kept, and a note marked deleted is not drawn again (listed in kept).',
      },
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
      kind: { type: 'string', enum: ['flowchart', 'mindmap', 'gantt', 'class', 'state', 'er', 'c4', 'architecture', 'kanban', 'quadrant'] },
      notes: { type: 'integer' },
      frames: { type: 'integer' },
      lines: { type: 'integer' },
      created: { type: 'array', items: { type: 'string' }, description: 'The ids of the notes drawn (frames first).' },
      board: {
        type: 'object',
        description: 'A kanban or quadrant chart: the board it became (boardId names it in workshop operations; main for a slate\'s first board).',
        properties: {
          component: { type: 'string', enum: ['team-board', 'impact-effort'] },
          title: { type: 'string' },
          boardId: { type: 'string' },
          lanes: { type: 'integer' },
          cards: { type: 'integer' },
        },
        required: ['component', 'title', 'lanes', 'cards'],
      },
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
  // destructiveHint stays true (agent surface audit 2026-12-14, C6, checked): drawing new or beside only adds, but sync
  // reads a diagram back onto its slate and deletes the notes and lines the diagram dropped (deleted, disconnected), and
  // one tool carries one set of hints. scripts/agent-parity.test.mjs ties the hint to the sync input.
  tool: { name: 'import_mermaid', core: true, title: 'Draw a mind map, flowchart, plan or other Mermaid diagram', description: 'Draw an editable flowchart, mind map, Gantt plan, class, state, ER, C4 or architecture diagram on a shared slate from Mermaid text (flowchart/graph, mindmap, gantt, classDiagram, stateDiagram, erDiagram, C4Context and the rest, architecture-beta), on a new slate or beside what an existing slate holds. A kanban becomes a team board and a quadrantChart an impact × effort board, with cards people drag. Sequence, pie and journey are not drawn. Returns the slate link, where the team edits it live and can present it; show_slate shows it in the conversation. The result names the link that opens it in Slatebox.', annotations: { destructiveHint: true } },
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
    if (input.touched !== undefined && !input.sync) throw problem(400, 'invalid_request', 'touched goes with sync: true.')
    // the schema reader checks neither propertyNames nor maxProperties: the note ids are checked here
    if (input.touched !== undefined) {
      const named = Object.keys(input.touched)
      if (named.length > TOUCHED_MAX || named.some((id) => !TOUCHED_ID.test(id)))
        throw problem(400, 'invalid_request', `touched names notes by id (letters, digits, _ and -, up to 64 characters), at most ${TOUCHED_MAX.toLocaleString('en-US')} of them.`)
    }
    return input.shareId === undefined ? importNew(principal, input, model, ctx) : importInto(principal, input, model, ctx)
  },
})
