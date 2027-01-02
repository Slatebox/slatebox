// A new slate from the words it was asked for with: a pasted Mermaid diagram as its importer draws it (the Mermaid window's own
// reader and layout), typed steps as native-diagram-brief.mjs draws them. For what makes a slate at once: the start page's own
// words, create_slate, a #brief link. Pure: where a diagram is laid out is the caller's (server/pasted-layout.mjs).
import { applyPlanToJSON } from 'slateboxjs/operations'
import { nativeFlowchartFromBrief } from './native-diagram-brief.mjs'
import { boardAsFrames, boardOfChart, importOrigin, parseMermaid } from './mermaid/index.mjs'
import { pastedDiagram, pastedStopped } from './pasted-diagram.mjs'
import { stickyApply } from './sticky-plan.mjs'

const BOARDS = ['kanban', 'quadrant']
const lineOf = (text) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, 120)
const nowhere = () => { throw new Error('This diagram cannot be laid out here.') }

/** A read diagram's notes on a new slate, named after its title or its first note. (others are answered between two plans) */
async function slateOfModel(model, layOut) {
  const drawn = await layOut(model, { origin: importOrigin([]) })
  let slate = { options: { name: 'Diagram', description: '', ...(drawn.mindMap && { mindMapMode: true }) }, nodes: [] }
  for (const [at, plan] of drawn.plans.entries()) {
    if (at) await new Promise((resolve) => { setTimeout(resolve, 0) })
    slate = stickyApply(applyPlanToJSON)(slate, plan, { requireMatches: true }).slate
  }
  slate.options.name = lineOf(drawn.title ?? model.title) || lineOf(model.nodes?.[0]?.text) || 'Diagram'
  return slate
}

/**
 * Pasted Mermaid read, nothing laid out yet: { workshop } for a kanban or quadrant chart a board holds, else { model }; and
 * warnings, what it could not keep. frames: always notes. Throws one sentence that names the line it stopped at (diagram-unread).
 */
export function readPastedMermaid(found, { frames = false } = {}) {
  try {
    const model = parseMermaid(found.source)
    // the line they wrote above it names one that brings no title of its own
    if (found.title && !model.title) model.title = found.title
    if (!BOARDS.includes(model.type)) return { model, warnings: model.warnings ?? [] }
    const board = frames ? { frames: boardAsFrames(model) } : boardOfChart(model)
    return board.workshop ? { workshop: board.workshop, warnings: board.warnings ?? [] } : { model: board.frames, warnings: board.frames.warnings ?? [] }
  } catch (error) { throw Object.assign(new Error(pastedStopped(found, error.message)), { code: 'diagram-unread' }) }
}

/**
 * The same, drawn: { workshop } or { slate }, and warnings. layOut(model, options) → diagramPlans' answer.
 * A diagram that is read and cannot be laid out throws that reason (diagram-not-drawn).
 */
export async function drawPastedMermaid(found, { frames = false, layOut = nowhere } = {}) {
  const { model, ...read } = readPastedMermaid(found, { frames })
  if (!model) return read
  try { return { ...read, slate: await slateOfModel(model, layOut) } } catch (error) { throw Object.assign(new Error(error.message), { code: 'diagram-not-drawn', status: error.status }) }
}

/** nativeFlowchartFromBrief, but a brief that is a Mermaid diagram is drawn as that diagram. */
export async function slateFromBrief(input, source = null, { layOut, ...options } = {}) {
  const found = source === null ? pastedDiagram(input) : null
  if (found?.kind !== 'mermaid') return nativeFlowchartFromBrief(input, source, options)
  const { slate } = await drawPastedMermaid(found, { frames: true, layOut })
  if (typeof options.name === 'string' && options.name.trim()) slate.options.name = options.name.trim().slice(0, 120)
  slate.options.creationBrief = String(input).trim()
  return slate
}
