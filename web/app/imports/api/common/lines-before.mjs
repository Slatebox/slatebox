// The lines Slatebox once made up for a presentation it planned by itself ("Look closer at Find a room."). Nobody ever saw
// them without a style: the stage did not show a step's words then. It does now, so whoever opens such a presentation again
// gets it without them. They are known by where they come from: its direction says that Slatebox made it (`local`), and holds
// every line it made up, word for word. A line somebody typed is another one, and stays; so does one they saved as it was.
import { named } from './step-ids.mjs'

const said = (text) => String(text ?? '').replace(/\s+/g, ' ').trim()
const listOf = (steps) => (Array.isArray(steps) ? steps : [])
// (a push-in says what stands on the slate under its note: its own words)
const madeUp = (step) => step?.layout !== 'focus'

/**
 * A presentation without those lines: { viewpoints, deck?, direction? } → the fields that change, or {}. Only one kept before
 * its steps had names (step-ids.mjs), and none that plays a worn style, whose notes on the slate say its lines.
 */
export function withoutMadeUp({ viewpoints, deck, direction, viewpointsManuallyChanged } = {}) {
  if (direction?.local !== true || deck?.steps?.length || named(viewpoints) || named(direction.steps)) return {}
  const steps = listOf(direction.steps).filter(madeUp), lines = new Set([direction.closing, ...steps.flatMap((step) => [step?.caption, step?.detail?.caption])].map(said).filter(Boolean))
  for (const step of listOf(viewpointsManuallyChanged?.updated)) lines.delete(said(step?.narrative))
  if (!lines.size) return {}
  const blank = (one, key) => (lines.has(said(one?.[key])) ? { ...one, [key]: '' } : one)
  return {
    ...(Array.isArray(viewpoints) && { viewpoints: viewpoints.map((step) => (madeUp(step) ? blank(step, 'narrative') : step)) }),
    direction: { ...blank(direction, 'closing'), steps: listOf(direction.steps).map((step) => (madeUp(step) ? { ...blank(step, 'caption'), ...(step?.detail && { detail: blank(step.detail, 'caption') }) } : step)) },
  }
}
