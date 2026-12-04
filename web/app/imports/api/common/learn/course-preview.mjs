// The course builder's preview (public courses u07): a drafted course's compiled slates (courses.build.preview, which
// never holds an answer) drawn in the browser as the slates a learner plays, so the author takes their own course in
// the presenter's learn mode before it is published. A course IS a slate: this draws each compiled slate exactly as
// the publisher stores it (server/learn/course-publish.mjs courseSlateDoc) and the course player reads it back
// (presentationStepSlateRead.mjs courseSlateCopy and courseSlateBoards), with the engine's own applier. Pure.
import { slateOperations } from './course-compile.mjs'

const PLAN = 50
const BOARD_LEAVES = Object.freeze(['footprint', 'plate', 'prompt'])

/** The operations that draw one compiled slate: its notes, lines and locks (slateOperations), then its background. */
export function previewSlatePlan(slate) {
  const ops = slateOperations(slate)
  if (slate.background) ops.push({ kind: 'update_slate', changes: { background: { color: slate.background } } })
  return ops
}

/**
 * One compiled slate as the course player mounts it: { json, boards }. json is the slate (its notes as drawn, the art
 * baked in, every note locked); boards are its smart components ({ id: componentId, model, origin, kind, role, need,
 * callout, ... }), the slate's first board first, as presentations.stepSlate answers for a published course slate.
 *   applyPlan  the engine's applyPlanToJSON; validate  the engine's validateWorkshop (optional)
 */
export function previewSlate(slate, { applyPlan, validate = (w) => w }) {
  if (typeof applyPlan !== 'function') throw new Error('previewSlate needs the engine\'s applyPlanToJSON')
  let json = { options: { name: slate.title, description: '' }, nodes: [] }
  const ops = previewSlatePlan(slate)
  for (let i = 0; i < ops.length; i += PLAN) {
    json = applyPlan(json, { message: 'Slatebox draws the course preview', operations: ops.slice(i, i + PLAN) }, { userMessage: 'Slatebox draws the course preview on its era background', requireMatches: true }).slate
  }
  const options = json.options || {}
  const nodes = (json.nodes || []).filter((node) => node?.options?.id != null)
  const out = {
    options: {
      name: String(slate.title || options.name || '').slice(0, 200),
      ...(options.viewPort ? { viewPort: { width: options.viewPort.width, height: options.viewPort.height } } : {}),
      ...(options.containerStyle ? { containerStyle: options.containerStyle } : {}),
    },
    nodes,
  }
  const boards = (slate.boards || []).map((board) => {
    const { model, origin, id, ...rest } = board
    for (const leave of BOARD_LEAVES) delete rest[leave]
    return { ...rest, id, model: validate(structuredClone(model)), ...(origin && { origin: { x: origin.x, y: origin.y } }) }
  })
  return { json: out, boards }
}

/** The compiled course's slate by key, or null. */
export const previewSlateOf = (course, key) => (course?.slates || []).find((s) => s.key === key) || null

/** The course's root slate key (the one no other slate drills out to). */
export const previewRootKey = (course) => (course?.slates || []).find((s) => !s.up)?.key || course?.slates?.[0]?.key || null
