import { Meteor } from 'meteor/meteor'
import { SlateOperations } from 'slateboxjs'
import { noteLeast } from '../common/solids/flag.mjs'
import { drawnAsPlan, withTheirPrices } from '../common/design/price.mjs'
import { knowsFonts } from './planFonts.mjs'
import { stickyCanvas } from '../common/sticky-plan.mjs'

// The canvas, with `onDraw` called in the moment the plan begins to be drawn as this person's own step: the engine has taken it by then.
// (A plan it refuses draws nothing, and what was to go for it, a preview, stays.)
function drawingOn(canvas, onDraw) {
  const engine = canvas.v2
  if (!onDraw || typeof engine?.ownStep !== 'function') return canvas
  const ownStep = (draw) => { onDraw(); return engine.ownStep(draw) }
  return Object.create(canvas, { v2: { value: Object.create(engine, { ownStep: { value: ownStep } }) } })
}

// The engine's live applier. It resolves once every operation has reached the
// canvas, including those that wait for a note the plan made to be drawn.
export default async function executeSlateOperations({
  slate,
  plan,
  userMessage,
  replay = false,
  send = true,
  as,
  before = null,
  onDraw = null,
  laidOut = false,
}) {
  // A design's new look reaches the notes that wear it and its drawings in the same undo step (design-art/look.mjs). Another page's run has them in it.
  if (!replay && plan?.operations?.some((op) => op?.changes?.page?.look) && Meteor.settings.public?.design?.on === true)
    plan = (await import('../common/design-art/look.mjs')).withWholeLook(slate.nodes.allNodes, plan)
  // (a run made elsewhere has this in it too)
  if (!replay) plan = withTheirPrices(slate.nodes?.allNodes, plan)
  // `as`: whose undo step a saved run is on this page ("own" or "others", see SlateOperationListener).
  // A plan that says what a note is in a design waits for the engine's design part, which only such slates load.
  await Promise.all([knowsFonts(plan), SlateOperations.designReady?.(plan)])
  // before: what has to happen at the same moment as the plan is drawn (a color that was only tried on is put back, tryOn.mjs)
  before?.()
  // laidOut: a design's page this app laid out itself: the thin lines it rules a page with are lower than a note may be where 3D is off
  const result = drawnAsPlan(() => SlateOperations.applySlateOperations(drawingOn(stickyCanvas(slate), onDraw), plan, { ...noteLeast(laidOut || undefined), userMessage, replay, send, ...(as ? { as } : {}) }), plan, slate.nodes?.allNodes)
  await result.applied
  return result
}
