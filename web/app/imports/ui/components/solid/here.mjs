// What 3D's own parts of the page share: its one engine (one worker for the page's life, so going back and forth, the
// panel in 2D and a download do not each start 3D over), and how a change is made.
import executeSlateOperations from '../../../api/client/executeSlateOperations'
import { createSolidEngine } from '../../../api/client/solidEngine.mjs'

let engine = null
export const solidEngine = () => (engine ??= createSolidEngine())

/** One finished change: a plan of the slate's own operations, saved, shared and undone in one step like any other. */
export async function carryOut(slate, plan) {
  const history = (slate.v2 ?? slate).undoRedo
  history?.beginGesture?.()
  try {
    return await executeSlateOperations({ slate, plan, userMessage: plan.message ?? '' })
  } finally { history?.endGesture?.() }
}
