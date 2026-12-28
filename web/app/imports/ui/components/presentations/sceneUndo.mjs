// What the editor of scenes takes back: one entry for each time a hand let go, the last fifty. An entry is what saves the
// old values ({ scenes } or { addScene }: presentationScenes.mjs), and it says for each of them what has to be there still,
// so nothing somebody else changed since is written over. Pure.
import { cameFrom, cleanLift, patchedLift, sceneApplies, stepOfChange, undoOf, withLifts, withSceneAfter, withScenes } from '../../../api/common/presentation-lift.mjs'
import { changeSteps } from '../../../api/common/step-changes.mjs'
import { stepKey } from '../../../api/common/speaker-notes.mjs'
import { idField, stepId } from '../../../api/common/step-ids.mjs'

export const UNDO_MOST = 50

/** What takes these changes back, for those that change the row as it is here; null where none does. */
export const undoEntry = (row, scenes) => {
  const lift = ({ step }) => stepsOf(row)[step]?.lift
  const made = scenes.filter((change) => sceneApplies(lift(change), change) && JSON.stringify(cleanLift(lift(change))) !== JSON.stringify(patchedLift(lift(change), change)))
  return made.length ? { scenes: made.map((change) => undoOf(lift(change), change)) } : null
}
/** The undos the server answered for steps an entry (its `scenes`) does not hold: this page had not heard they were in 3D. */
export const unheard = (scenes, back) => (Array.isArray(back) ? back : []).filter(({ step }) => !(scenes || []).some((one) => one.step === step))
/** The steps of an entry that the server left as they were: somebody else had made them flat, or raised them, before. None
 * where it changed nothing at all (a change that arrived twice says so too, and its Undo must stay). */
export const leftAlone = (scenes, sent, back) => (Array.isArray(back) && back.length ? (scenes || []).map(({ step }) => step).filter((step) => !back.some((one) => one.step === step) && sent.some((one) => one.step === step && one.only)) : [])
export const pushed = (list, entry) => [...list, entry].slice(-UNDO_MOST)

const stepsOf = (row) => row?.deck?.steps?.length ? row.deck.steps : row?.viewpoints || []
const seen = (step) => JSON.stringify(cleanLift(step?.lift))
/**
 * The same talk made again (a style worn, taken off or put back, planned anew): `from`, which step each of its steps was
 * (cameFrom), and `to`, where each step it had is now, or -1 where it is gone or is not seen as it was. Null: nothing moved.
 */
export function movedTo(before, after) {
  const [old, steps] = [before, after].map(stepsOf)
  if (old.length === steps.length && old.every((step, k) => (stepId(step) && stepId(steps[k]) ? stepId(step) === stepId(steps[k]) : stepKey(step) === stepKey(steps[k])) && seen(step) === seen(steps[k]))) return null
  const from = cameFrom(old, steps)
  return { from, to: old.map((step, at) => { const k = from.indexOf(at); return k >= 0 && seen(steps[k]) === seen(step) ? k : -1 }) }
}
/** The undos of a talk for the same talk made again (to: movedTo): each on the step it was about, none on a step that only stands in its place. `of`: the entry it was. */
export function undosFor(list, to, after) {
  let steps = stepsOf(after), where = [...to]
  const out = []
  // from the last one back: an entry counts the steps as they are once all after it are taken back
  for (const entry of [...list].reverse()) {
    // (which steps there were before it cannot be counted back to here: it goes by their names, and those under it go)
    if (entry.steps) { out.unshift(entry); break }
    if (entry.addScene) {
      const { step } = entry.addScene, at = where[step] ?? -1
      const there = at > 0 && where[step - 1] === at - 1 && stepKey(steps[at]) === stepKey(steps[at - 1])
      where.splice(step, 1)
      if (!there) continue
      out.unshift({ addScene: { ...entry.addScene, step: at, ...idField(steps[at]) }, of: entry.of ?? entry })
      steps = steps.filter((_step, k) => k !== at)
      where = where.map((k) => (k > at ? k - 1 : k))
      continue
    }
    const scenes = entry.scenes.flatMap((one) => { const at = where[one.step] ?? -1; return at < 0 ? [] : [{ ...one, step: at, notes: stepKey(steps[at]), ...idField(steps[at]) }] })
    if (scenes.length) out.unshift({ scenes, of: entry.of ?? entry })
  }
  return out
}
/** The undos under one that was to take off an added step (`at`) and did not: it stays, so each of them that is about a later step is about one further on. */
export function undosPast(list, at) {
  let stays = at
  // (under a change of which steps there are, places cannot be counted on)
  const from = list.findLastIndex((entry) => entry.steps) + 1
  return [...list.slice(from)].reverse().map((entry) => {
    const on = (step) => (step >= stays ? step + 1 : step), of = entry.of ?? entry
    if (!entry.addScene) return { ...entry, scenes: entry.scenes.map((one) => ({ ...one, step: on(one.step) })), of }
    const { step } = entry.addScene
    const moved = { ...entry, addScene: { ...entry.addScene, step: on(step) }, of }
    if (stays > step) stays -= 1
    return moved
  }).reverse()
}
/**
 * What the page shows once the server has refused a change it had shown already: only scenes go back, never a word. What a
 * step says stays as it is now, for a line may have been hidden since, or written anew. sure: the row the server was last
 * known to have; made: the row with that change (`change`); now: as it is. → the row to show: with the scenes of `sure`, but
 * for steps changed again since, and in a talk made again meanwhile, on the step it is now. Null: nothing to put back
 */
export function putBack({ sure, made, now, change = null }) {
  // (what steps there are goes back by their names; a word written or hidden since stays as it is now)
  if (change?.steps) {
    const back = change.gone ? changeSteps(now, { put: change.gone.id }, change.gone).set : movedTo(made, now) ? null : { viewpoints: sure.viewpoints, deck: sure.deck, direction: sure.direction }
    return back ? { ...now, ...back } : null
  }
  const added = change?.addScene, there = added && stepsOf(sure).length !== stepsOf(made).length
  if (there && !movedTo(made, now)) {
    // an added scene that is not there goes; one that was taken off and is there still comes back, as the step before it says it now
    const back = withSceneAfter(now, added.gone ? added.step - 1 : added.step + 1, { gone: !added.gone })
    return back && { ...now, ...back, ...(added.gone && withLifts({ ...now, ...back }, [{ step: added.step, lift: stepsOf(sure)[added.step]?.lift ?? null }])) }
  }
  const [old, mine] = [sure, made].map(stepsOf), to = movedTo(made, now)?.to
  if (old.length !== mine.length) return null
  const lifts = mine.flatMap((step, k) => { const at = to ? to[k] : k; return at >= 0 && seen(step) !== seen(old[k]) ? [{ step: at, lift: old[k].lift ?? null }] : [] })
  return lifts.length ? { ...now, ...withLifts(now, lifts) } : null
}
/** A row after a change ({ scenes }, { addScene } or { steps }: step-changes.mjs): the fields that hold steps, or null where it cannot be. */
export const changedRow = (row, { scenes, addScene, steps, kept }) => (steps ? changeSteps(row, steps, kept).set ?? null : addScene ? withSceneAfter(row, stepOfChange(stepsOf(row), addScene), { gone: addScene.gone === true, ...(addScene.as && { sid: addScene.as }) }) : withScenes(row, scenes))

/**
 * Saves, one after another in the order they were made. send(change) → a promise. told({ waiting, failed }): after each.
 * What could not be sent is kept: again() sends it first, drop() forgets it (another talk is on the page).
 */
export function saveLine(send, told = () => {}) {
  let line = Promise.resolve(), waiting = 0, failed = []
  const say = (error = null) => told({ waiting, failed: failed.length, error })
  const go = (change) => {
    waiting += 1
    say()
    line = line.then(async () => {
      let error = null
      // after one that failed, the rest wait with it: they were made on top of it
      if (failed.length) failed.push(change)
      else try { await send(change) } catch (problem) { error = problem; if (!settled(problem)) failed.push(change) }
      waiting -= 1
      say(error)
      return !error && !failed.length
    })
    return line
  }
  return { save: go, again() { const all = failed; failed = []; all.forEach(go); return line }, drop() { failed = [] } }
}
/**
 * What the server decided, so that sending it again would not help, and what was made after it goes on: every answer with
 * a name of its own. What has none is a line that broke or a server that fell over; what is told to wait may go later.
 */
export const settled = ({ error: code } = {}) => (typeof code === 'string' ? !['too-many-requests', 'invocation-failed'].includes(code) : code >= 400 && code < 500 && ![401, 408, 429].includes(code))
