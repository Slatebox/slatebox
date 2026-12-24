// A new real size, as the plans that set it. Apart from page.mjs, which comes with every slate: this asks for the engine's 3D.
import { loadSolids } from 'slateboxjs/solid'

/** The most operations one save takes (slateboxjs/operations operationsPerPlan). */
const PER_PLAN = 50

/**
 * slate: the stored slate; next: { v: 1, mmPerUnit, unit }; keep: 'thickness' (what is set stays as it measures) or
 * 'proportions' (it grows with the drawing). → plans, in order. Rejects with the engine's refusal, whose message says
 * why, when a thickness would go past what a slate can hold.
 */
export async function sizePlans(slate, next, keep) {
  const { rescaleOperations } = await loadSolids()
  const operations = rescaleOperations(slate, next, { keep }), plans = []
  for (let i = 0; i < operations.length; i += PER_PLAN) plans.push({ message: 'Set the real size', operations: operations.slice(i, i + PER_PLAN) })
  return plans
}
