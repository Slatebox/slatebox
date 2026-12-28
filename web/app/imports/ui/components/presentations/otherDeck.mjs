// What somebody changes about the scenes of the talk on screen while another deck of the same slate is the one that is kept:
// Slatebox's plan is ready and waits to be used, or a plan has taken the deck's place since. Each change goes to the step
// there that shows the same notes, and nothing else of that deck changes. Pure, but for the calls saveCarried is given.
import { stepKey } from '../../../api/common/speaker-notes.mjs'
import { cameFrom, oneTalk } from '../../../api/common/presentation-lift.mjs'
import { haveIds, idField, placeOfId, stepId } from '../../../api/common/step-ids.mjs'
import { changedRow } from './sceneUndo.mjs'

const stepsOf = (row) => (row?.deck?.steps?.length ? row.deck.steps : row?.viewpoints || [])
const idsOf = (step) => [step?.nodeIds ?? []].flat().map(String)
const opens = (step) => ['title', 'cover', 'finale'].includes(step?.layout)
const about = ({ scenes, addScene }) => (addScene ? [addScene.step] : [...new Set((scenes || []).map(({ step }) => step))])
/** The steps a change puts in 3D. */
const raised = ({ scenes }) => [...new Set((scenes || []).filter((one) => one.lift || one.set?.chosen === '3d').map(({ step }) => step))]

/**
 * A change ({ scenes } or { addScene }: useSceneEdits.jsx) made to the steps `from`, for another deck's steps `onto`: each
 * step's goes to the step that shows the same notes (of several, the one at the same turn), never to a title or an ending in
 * place of another step. Every step of the talk put in 2D puts every step there in 2D.
 * → { change: the same for `onto`, or null where it has none of the steps, missing: the steps of `from` it has none for }
 */
export function carryScenes(change, from, onto) {
  const { scenes, addScene } = change, steps = about(change)
  if (scenes?.length && steps.length === from.length && scenes.every(({ set }) => set?.off)) {
    return { change: { scenes: onto.map((step, index) => ({ step: index, notes: stepKey(step), ...idField(step), set: { off: true }, mark: false, only: 'lifted' })) }, missing: [] }
  }
  const showing = (list, key) => list.flatMap((step, index) => (stepKey(step) === key ? [index] : []))
  const taken = new Map(), missing = []
  for (const step of steps) {
    // (the same step, by its name)
    const named = placeOfId(onto, stepId(from[step]))
    if (named >= 0) { taken.set(step, named); continue }
    const key = stepKey(from[step]), all = key ? showing(onto, key) : [], used = [...taken.values()]
    const fits = (at) => at !== undefined && !used.includes(at) && (opens(from[step]) || !opens(onto[at]))
    const same = all[showing(from, key).indexOf(step)], at = fits(same) ? same : all.findLast(fits)
    if (at === undefined) missing.push(step); else taken.set(step, at)
  }
  const there = ({ sid: _here, ...one }) => { const at = taken.get(one.step); return { ...one, step: at, notes: stepKey(onto[at]), ...idField(onto[at]) } }
  if (addScene) return { change: taken.size ? { addScene: there(addScene) } : null, missing }
  return { change: taken.size ? { scenes: scenes.filter(({ step }) => taken.has(step)).map(there) } : null, missing }
}

/** What to say of the steps in 3D that the plan has none for; '' where nothing is missing there. count: of how many. */
export const missingWords = (missing, count) => {
  if (!missing) return ''
  if (missing < count) return `3D is kept for ${count - missing} of ${count} steps. Slatebox's plan, which plays next time, has no steps like the others.`
  return `${count === 1 ? 'This step is' : 'These steps are'} in 3D for now only. Slatebox's plan, which plays next time, has no ${count === 1 ? 'step like it' : 'steps like them'}: press Use it, then 3D.`
}
const NOT_ADDED = 'The step you added is here for now only. Slatebox\'s plan, which plays next time, has no step like the one before it.'
const missed = (change, missing) => {
  if (change.addScene) return missing.length && !change.addScene.gone ? NOT_ADDED : ''
  const up = raised(change)
  return missingWords(missing.filter((step) => up.includes(step)).length, up.length)
}

/**
 * Whether step `index` of the kept deck is the one that is played there: the same notes. A note that is gone from the slate
 * may be in the kept one still, and one added since is in none of its steps. A step with none of its own notes left to
 * compare says nothing: it is not the same one. there: the ids of the slate's notes; known: those of the kept deck's.
 */
function sameStep(was, now, there, known) {
  const [a, b] = [[was, there], [now, known]].map(([one, other]) => ({ all: idsOf(one), left: idsOf(one).filter((id) => other.has(id)) }))
  return [a, b].every(({ all, left }) => left.length || !all.length) && stepKey({ nodeIds: a.left }) === stepKey({ nodeIds: b.left })
}
/** The played steps, each named by its notes as the server has them where the kept deck shows the same step there, else as
 * it is played. nodes: the slate's notes. */
export function asKeptThere(kept, steps, nodes) {
  const own = stepsOf(kept)
  if (own.length !== steps.length) return steps
  const known = new Set(own.flatMap(idsOf)), there = new Set((nodes || []).map((node) => String(node?.options?.id)))
  return steps.map((step, index) => (sameStep(own[index], step, there, known) ? own[index] : step))
}

/**
 * The sequence the browser made of the slate ({ viewpoints, look }) with the lasting names its steps have in the kept deck
 * (`kept`: the row the server answered), so what is changed in one is changed in the other. Null where the kept one has other steps.
 */
export function namedAsKept({ viewpoints, look }, kept) {
  const own = kept?.viewpoints
  if (!haveIds(own) || !Array.isArray(viewpoints) || own.length !== viewpoints.length || cameFrom(own, viewpoints).some((at, k) => at !== k)) return null
  const steps = viewpoints.map((step, k) => ({ ...step, sid: own[k].sid }))
  const row = oneTalk({ viewpoints: steps, ...(look?.deck && { deck: look.deck }), ...(look?.direction && { direction: look.direction }) }, { wrote: true })
  return { viewpoints: steps, look: look && { ...look, ...(row.deck && { deck: row.deck }), ...(row.direction && { direction: row.direction }) } }
}

const CHANGED = 'presentation_changed'
/**
 * Saves a change where the kept deck may be another one than the talk on screen.
 * change, from: as useSceneEdits.jsx sends them. plan: the plan that waits ({ viewpoints, deck, direction }), or null; kept:
 * the kept deck as the page knows it. backs: a list that is the page's, what takes back each change that went to another deck.
 * save(change, id?): sends it. read(): the kept deck as it is now ({ presentationId, …, steps? as it is played }), or null.
 * onPlan(next): the plan that waits with the change in it. say(words). → the server's answer
 */
export async function saveCarried({ change, from, plan = null, kept = null, backs, save, read, onPlan, say }) {
  const undoes = change.addScene ? change.addScene.gone === true : change.scenes.every((one) => 'was' in one)
  const talk = change.addScene && !undoes ? from.flatMap((step, k) => (k === change.addScene.step ? [step, step] : [step])) : from
  const tag = JSON.stringify([talk.map(stepKey), change.addScene ? 'add' : 'scenes', about(change).map((step) => (change.addScene && !undoes ? step + 1 : step))])
  // (it stays in the list until it is saved: with the connection gone the same Undo is sent again)
  const held = undoes ? backs.findLast((one) => one.tag === tag) : null, back = held?.change ?? null
  const used = () => { if (held) backs.splice(backs.indexOf(held), 1) }
  const carried = (row, played) => {
    const steps = stepsOf(row)
    // (a kept step does not say that it is a title or an ending: the deck as it is played does)
    return back ? { change: back, missing: [] } : carryScenes(change, from, steps.map((step, k) => ({ ...step, layout: step.layout ?? (played?.length === steps.length ? played[k]?.layout : undefined) })))
  }
  const onto = async (row, played, id, refused = null) => {
    const { change: there, missing } = carried(row, played)
    // (nothing to change there: the page goes on alone, or says why it can't)
    if (!there && refused) throw refused
    const reply = there ? await save(there, id) : null
    used()
    if (!undoes && reply?.back?.length) backs.push({ tag, change: change.addScene ? { addScene: reply.back[0] } : { scenes: reply.back } })
    const words = missed(change, missing)
    if (words) say(words)
    // (what the server says takes it back counts that deck's steps, not these)
    return { saved: true }
  }
  let inPlan = null
  if (plan) {
    const there = carried(plan, plan.viewpoints).change, steps = stepsOf(plan)
    const named = there && (there.addScene ? { addScene: { ...there.addScene, notes: stepKey(steps[there.addScene.step]) } } : { scenes: there.scenes.map((one) => ({ ...one, notes: stepKey(steps[one.step]) })) })
    inPlan = named && changedRow(plan, named)
    if (inPlan) onPlan({ ...plan, ...inPlan })
  }
  try {
    if (plan) return await onto(kept ?? plan, plan.viewpoints)
    if (back) { await save(back); used(); return { saved: true } }
    return await save(change)
  } catch (problem) {
    let final = problem
    // Another deck has taken its place since (the agent's plan): read again, and kept there once more, on the steps with the
    // same notes. Where it has none of them, nothing is written. (It is the same row with another plan in it. The page plays
    // on what it had, and a later change goes this way again until it is opened anew.)
    if (problem?.error === CHANGED && !back) {
      const fresh = await read()
      if (fresh) try { return await onto(fresh, fresh.steps, fresh.presentationId, problem) } catch (again) { final = again }
    }
    if (inPlan) onPlan(plan)
    throw final
  }
}
