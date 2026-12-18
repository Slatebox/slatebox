// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// A diagram opened from a link (draw-link/read.mjs) as a slate: the same notes whether the page draws it before anything
// is saved or the server makes the slate a person keeps (server/methods/draw-link.js builds it again from the text: it
// never takes notes from the page). Pure: the same text always gives the same slate.
import { applyPlanToJSON } from 'slateboxjs/operations'
import { diagramPlans, OPERATIONS_PER_PLAN } from '../mermaid/plan.mjs'
import { sha1Hex } from '../mermaid/canonical.mjs'
import { DrawLinkError } from './read.mjs'
import { readDiagram } from './diagram.mjs'
import { arrange, FRAME_TITLE } from './arrange.mjs'
import { dressModel, iconsOf } from './look.mjs'

const ORIGIN = { x: 5000, y: 5000 }

/** The slate a link draws: { options, nodes }. Throws DrawLinkError. */
export function slateOfDraw(draw) {
  const { model, name } = readDiagram(draw)
  const { model: dressed, parts } = dressModel(model)
  let slate
  try {
    const drawn = diagramPlans(dressed, { origin: ORIGIN, ...(parts.length && { arrange }) })
    const apply = (at, plan) => applyPlanToJSON(at, plan, { requireMatches: true }).slate
    slate = drawn.plans.reduce(apply, { options: { name, description: '', ...(drawn.mindMap && { mindMapMode: true }) }, nodes: [] })
    // a note's id is made from its name, frames first then notes (mermaid/plan.mjs `created`)
    const ids = new Map((dressed.nodes ?? []).map((node, k) => [node.id, drawn.created[drawn.frames + k]]))
    const frames = parts.length && drawn.frames ? [{ kind: 'update_nodes', target: { ids: drawn.created.slice(0, drawn.frames) }, changes: { fontSize: FRAME_TITLE, shape: 'roundedrectangle' } }] : []
    const icons = parts.length ? iconsOf(parts, slate.nodes, (part) => ids.get(part)) : []
    icons.unshift(...frames)
    for (let at = 0; at < icons.length; at += OPERATIONS_PER_PLAN) slate = apply(slate, { message: 'Icons', operations: icons.slice(at, at + OPERATIONS_PER_PLAN) })
  } catch (error) {
    if (error instanceof DrawLinkError) throw error
    throw new DrawLinkError('diagram', error?.code?.startsWith?.('mermaid') ? error.message : 'This diagram could not be drawn.')
  }
  return slate
}

/** A diagram's own short name, the same for the same text: what makes a link opened twice one slate. */
export const drawKey = ({ mermaid, title = '' }) => sha1Hex(JSON.stringify([title, mermaid])).slice(0, 24)
