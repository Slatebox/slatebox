// What asking for 3D does to a presentation: one place for the 3D button, Ask Slatebox, and an agent's words (the server's
// presentations.setLift and the brief of create_presentation), so all of them choose the same steps and say the same.
import { cleanLift, liftedSteps, setOnLifts, turnLifts, withLifts } from '../../../api/common/presentation-lift.mjs'
import { liftPlan, liftWords } from './liftPlan.mjs'

/**
 * ask: { want, step?, move?, look? } (lift-ask.mjs liftAsk). steps: the deck's steps, as the player plays them
 * (playableDeck); slate: { options, nodes }; boards: see liftPlan.
 * → { lifts: [{ step, lift }] for withLifts, steps: the 0-based steps in 3D after it, say: one sentence, refused }
 */
export function applyLift({ ask, deck, slate, boards = [] }) {
  const { steps } = deck
  const after = (lifts, say) => {
    const now = liftedSteps(withLifts({ viewpoints: steps }, lifts).viewpoints)
    return { lifts, steps: now, say: say ?? (now.length ? liftWords(now, steps.length) : 'It plays flat.'), refused: false }
  }
  const refuse = (say) => ({ lifts: [], steps: liftedSteps(steps), say, refused: true })
  const at = Number.isInteger(ask.step) ? ask.step : null
  if (at !== null && !steps[at]) return refuse(`This presentation has ${steps.length} step${steps.length === 1 ? '' : 's'}.`)
  if (ask.want === 'off') {
    if (at === null) return after(turnLifts(steps, false), 'It plays flat.')
    const lift = cleanLift(steps[at].lift)
    return after(lift && !lift.off ? [{ step: at, lift: { ...lift, off: true, set: true } }] : [], `Step ${at + 1} plays flat.`)
  }
  if (at !== null) {
    if (boards.some((board) => meets(board, steps[at].box))) return refuse(`Step ${at + 1} plays on a board, which stays flat.`)
    if (ask.move === 'stand') return refuse(`Notes cannot stand up on their edge yet. Say "show step ${at + 1} in 3D" to raise them.`)
    const { off: _off, ...was } = cleanLift(steps[at].lift) || {}
    const planned = ask.move ? null : liftPlan({ deck, slate, boards }).lifts.get(at)
    return after([{ step: at, lift: { ...planned, ...was, ...(ask.move && { move: ask.move }) } }])
  }
  // everything else is about the talk: its steps in 3D, chosen now if none are
  const some = liftedSteps(steps).length > 0
  let lifts = some && ask.want !== 'on' ? [] : turnLifts(steps, true)
  const row = { viewpoints: steps }
  if (!liftedSteps(withLifts(row, lifts).viewpoints).length) {
    const plan = liftPlan({ deck, slate, boards })
    if (plan.why) return refuse(plan.why)
    lifts = [...plan.lifts].map(([step, lift]) => ({ step, lift }))
  }
  if (ask.want === 'calm' || ask.want === 'look') {
    const fields = ask.want === 'calm' ? { calm: ask.on !== false || undefined } : { look: ask.look }
    lifts = setOnLifts(withLifts(row, lifts).viewpoints, fields)
  }
  return after(lifts)
}

const meets = (a, b) => Boolean(a && b) && a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
/**
 * The same for a press on the step on screen (`here`, its index): it settles, or it rises. The first press chooses the
 * talk's other steps too. A title, or the first step, never rises by itself: the talk opens flat.
 */
export function applyLiftHere({ ask, here = null, deck, slate, boards = [] }) {
  if (here === null || ask.want === 'calm') return applyLift({ ask, deck, slate, boards })
  if (ask.want === 'off') return applyLift({ ask: { ...ask, step: here }, deck, slate, boards })
  const one = here === 0 || ['title', 'cover', 'finale'].includes(deck.steps[here]?.layout) ? null : applyLift({ ask: { ...ask, step: here }, deck, slate, boards })
  if (liftedSteps(deck.steps).length) return one || applyLift({ ask, deck, slate, boards })
  const all = applyLift({ ask, deck, slate, boards })
  if (!one || one.refused) return all
  const lifts = [...all.lifts.filter(({ step }) => step !== here), ...one.lifts]
  return { ...one, lifts, steps: lifts.map(({ step }) => step).sort((a, b) => a - b), say: liftWords(lifts.map(({ step }) => step), deck.steps.length) }
}

/** Whether what was done has to be said: asked in words, or a press on a step that stays flat, where nothing is seen to move. */
export const liftToSay = ({ ask, here = null, done }) => here === null || (ask.want !== 'off' && !done.steps.includes(here))
