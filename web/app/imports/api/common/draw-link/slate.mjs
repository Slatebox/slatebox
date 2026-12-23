// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// A diagram opened from a link (draw-link/read.mjs) as a slate: the same notes whether the page draws it before anything
// is saved or the server makes the slate a person keeps (server/methods/draw-link.js builds it again from the text: it
// never takes notes from the page). Pure: the same text always gives the same slate.
import { applyPlanToJSON } from 'slateboxjs/operations'
import { stickyApply } from '../sticky-plan.mjs'
import { diagramPlans, FRAME_STYLE, OPERATIONS_PER_PLAN } from '../mermaid/plan.mjs'
import { sha1Hex } from '../mermaid/canonical.mjs'
import { DrawLinkError } from './read.mjs'
import { readDiagram } from './diagram.mjs'
import { arrange, FRAME_TITLE } from './arrange.mjs'
import { dressModel, iconsOf } from './look.mjs'

const ORIGIN = { x: 5000, y: 5000 }
/** FRAME_STYLE's fill, as a tint of white. */
const FRAME_TINT = 'rgba(110, 144, 190, 0.085)'

// The slate a link draws, a step at a time: a page gives its thread back between steps (slateOfDrawInTurns).
function* drawSteps(draw) {
  const { model, name } = readDiagram(draw)
  let slate
  try {
    const { model: dressed, parts } = dressModel(model)
    yield
    const drawn = diagramPlans(dressed, { origin: ORIGIN, ...(parts.length && { arrange }) })
    const apply = (at, plan) => stickyApply(applyPlanToJSON)(at, plan, { requireMatches: true }).slate
    yield
    slate = { options: { name, description: '', ...(drawn.mindMap && { mindMapMode: true }) }, nodes: [] }
    for (const plan of drawn.plans) slate = apply(slate, plan)
    yield
    // a note's id is made from its name, frames first then notes (mermaid/plan.mjs `created`)
    const ids = new Map((dressed.nodes ?? []).map((node, k) => [node.id, drawn.created[drawn.frames + k]]))
    const frames = parts.length && drawn.frames ? [{ kind: 'update_nodes', target: { ids: drawn.created.slice(0, drawn.frames) }, changes: { fontSize: FRAME_TITLE, shape: 'roundedrectangle' } }] : []
    // a frame nobody colored is a tint of what is behind it: a solid pale one hid its lines on a dark canvas
    const tinted = drawn.created.slice(0, drawn.frames).filter((id) => slate.nodes.some(({ options: o }) => o.id === id && o.backgroundColor === FRAME_STYLE.backgroundColor))
    if (tinted.length) frames.push({ kind: 'update_nodes', target: { ids: tinted }, changes: { backgroundColor: FRAME_TINT } })
    const icons = parts.length ? iconsOf(parts, slate.nodes, (part) => ids.get(part)) : []
    icons.unshift(...frames)
    for (let at = 0; at < icons.length; at += OPERATIONS_PER_PLAN) slate = apply(slate, { message: 'Icons', operations: icons.slice(at, at + OPERATIONS_PER_PLAN) })
  } catch (error) {
    if (error instanceof DrawLinkError) throw error
    throw new DrawLinkError('diagram', error?.code?.startsWith?.('mermaid') ? error.message : 'This diagram could not be drawn.')
  }
  return slate
}

/** The slate a link draws: { options, nodes }. Throws DrawLinkError. */
export function slateOfDraw(draw) {
  const steps = drawSteps(draw)
  let step = steps.next()
  while (!step.done) step = steps.next()
  return step.value
}

/** The same, in tasks of its own: pause() gives the thread back (client/boot-slices.mjs browserPause; null: all at once). */
export async function slateOfDrawInTurns(draw, pause) {
  const steps = drawSteps(draw)
  let step = steps.next()
  while (!step.done) {
    await pause?.()
    step = steps.next()
  }
  return step.value
}

/** A diagram's own short name, the same for the same text: what makes a link opened twice one slate. */
export const drawKey = ({ mermaid, title = '' }) => sha1Hex(JSON.stringify([title, mermaid])).slice(0, 24)
