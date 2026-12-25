// What asking for 3D does to a presentation: one place for the 3D button, Ask Slatebox, and an agent's words (the server's
// presentations.setLift and the brief of create_presentation), so all of them choose the same steps and say the same.
import { cleanLift, liftedSteps, setOnLifts, turnLifts, withLifts } from '../../../api/common/presentation-lift.mjs'
import { stepKey } from '../../../api/common/speaker-notes.mjs'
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
 * presentation's other steps too, and on a title or the first step only those: it opens flat. Once steps are in 3D, a
 * press is about the step on screen, whichever it is.
 */
export function applyLiftHere({ ask, here = null, deck, slate, boards = [] }) {
  if (here === null || ask.want === 'calm') return applyLift({ ask, deck, slate, boards })
  if (ask.want === 'off') return applyLift({ ask: { ...ask, step: here }, deck, slate, boards })
  const one = applyLift({ ask: { ...ask, step: here }, deck, slate, boards })
  if (liftedSteps(deck.steps).length) return one
  const all = applyLift({ ask, deck, slate, boards })
  if (one.refused || here === 0 || ['title', 'cover'].includes(deck.steps[here]?.layout)) return all
  const lifts = [...all.lifts.filter(({ step }) => step !== here), ...one.lifts]
  return { ...one, lifts, steps: lifts.map(({ step }) => step).sort((a, b) => a - b), say: liftWords(lifts.map(({ step }) => step), deck.steps.length) }
}

/** Whether what was done has to be said: asked in words, or a press on a step that stays flat, where nothing is seen to move. */
export const liftToSay = ({ ask, here = null, done }) => here === null || (ask.want !== 'off' && !done.steps.includes(here))

const opens = (step) => ['title', 'cover', 'finale'].includes(step?.layout)
/** The change (presentation-lift.mjs, scenes) of a step that has a lift already: only what is asked for, the rest of it stays. */
function asked(own, lift, ask) {
  const set = {}, unset = own.set || ask.want === 'off' ? [] : ['set']
  if (ask.want === 'off') set.off = true
  if (ask.want === 'on') unset.push('off')
  if (ask.move) set.move = lift.move
  if (ask.want === 'look') { set.look = lift.look; unset.push('light') }
  if (ask.want === 'calm') { if (lift.calm) set.calm = true; else unset.push('calm') }
  return { set, unset }
}
/**
 * The same lifts for another deck of the same slate: each goes to the step that shows the same notes (of several, the one
 * at the same turn), never to a title or an ending in place of another step. from, onto: the steps of the two decks.
 * ask: what was asked for. here: the step it was pressed on; the others with a lift there stay as they are.
 * flat: the whole talk was asked to play flat, so every step of `onto` does.
 * → { changes: scenes of `onto` without their notes, for keyed(); missing: the steps of `from` it has none for }
 */
export function carryLifts({ lifts, from, onto, ask = { want: 'on' }, here = null, flat = false }) {
  if (flat) return { changes: turnLifts(onto, false).map(({ step, lift }) => ({ step, set: { off: true }, unset: lift.set ? [] : ['set'] })), missing: [] }
  const showing = (steps, key) => steps.flatMap((step, index) => (stepKey(step) === key ? [index] : []))
  const taken = new Map(), missing = []
  for (const { step, lift } of lifts) {
    const key = stepKey(from[step]), turn = showing(from, key).indexOf(step)
    const all = key ? showing(onto, key) : []
    const fits = (at) => at !== undefined && !taken.has(at) && (opens(from[step]) || !opens(onto[at]))
    const at = fits(all[turn]) ? all[turn] : all.findLast(fits)
    if (at === undefined) { missing.push(step); continue }
    const own = cleanLift(onto[at].lift)
    taken.set(at, !own ? { lift } : here === null || step === here ? asked(own, lift, ask) : null)
  }
  return { changes: [...taken].filter(([, change]) => change).sort(([a], [b]) => a - b).map(([step, change]) => ({ step, ...change })), missing }
}
/** What to say of the steps in 3D that the plan has none for; '' where nothing is missing there. count: of how many. */
export const missingWords = (missing, count) => {
  if (!missing) return ''
  if (missing < count) return `3D is kept for ${count - missing} of ${count} steps. Slatebox's plan, which plays next time, has no steps like the others.`
  return `${count === 1 ? 'This step is' : 'These steps are'} in 3D for now only. Slatebox's plan, which plays next time, has no ${count === 1 ? 'step like it' : 'steps like them'}: press Use it, then 3D.`
}

const idsOf = (step) => [step?.nodeIds ?? []].flat().map(String)
/**
 * Whether the kept deck is the one that is played, at the steps of `lifts`: as many steps, and there the same notes. A note
 * that is gone from the slate may be in the kept one still, and one added since is in none of its steps. A step with none
 * of its own notes left to compare says nothing: it is not the same one.
 */
export function sameSteps(kept, steps, lifts, nodes) {
  const own = kept.deck?.steps?.length ? kept.deck.steps : kept.viewpoints || []
  if (own.length !== steps.length) return false
  const known = new Set(own.flatMap(idsOf)), there = new Set((nodes || []).map((node) => String(node?.options?.id)))
  return lifts.every(({ step }) => {
    const [was, now] = [[own[step], there], [steps[step], known]].map(([one, other]) => ({ all: idsOf(one), left: idsOf(one).filter((id) => other.has(id)) }))
    return [was, now].every(({ all, left }) => left.length || !all.length) && stepKey({ nodeIds: was.left }) === stepKey({ nodeIds: now.left })
  })
}
