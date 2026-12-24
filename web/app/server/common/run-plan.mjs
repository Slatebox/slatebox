// What a saved run stores of its plan, for the pages that draw it: run.plan is what a page opened before this version can
// draw, since its engine refuses a whole plan over one name it does not know, and run.fullPlan the plan as it was, only
// where the two differ (runPlan, imports/api/common/slate-operation-runs.mjs). New to such a page: what a note is in 3D
// and a note under 20 units (solid-fields.mjs), the design studio's pages (design-fields.mjs) and its fonts
// (run-fonts.mjs). Pure.
import { splitRunDesign } from './design-fields.mjs'
import { splitRunFonts } from './run-fonts.mjs'
import { splitRunPlan } from './solid-fields.mjs'

/** slate: as it is after the plan. → { plan } or { plan, fullPlan } */
export function splitRun(plan, slate) {
  const { plan: known } = splitRunFonts(splitRunDesign(splitRunPlan(plan, slate).plan).plan)
  return known === plan ? { plan } : { plan: known, fullPlan: plan }
}
