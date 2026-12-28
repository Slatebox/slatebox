// Keeps what somebody changed about how steps are seen (presentation-lift.mjs scenes): only the fields that changed, each
// write held to the notes its step had, so two windows on one deck, or a person and their agent, never undo each other.
// Adding a step after another writes the lists of steps, so it holds to the lists it read and tries again.
import { cleanLift, madeAs, patchedLift, sceneApplies, sceneFits, sceneWrites, stepOfChange, undoOf, withSceneAfter, workedOn } from '../../imports/api/common/presentation-lift.mjs'
import { STEP_PROBLEMS, changeSteps, keptBack, keptGone, madeAlready } from '../../imports/api/common/step-changes.mjs'
import { stepKey } from '../../imports/api/common/speaker-notes.mjs'
import { haveIds, idField, newStepId, placeOfId, stepId } from '../../imports/api/common/step-ids.mjs'

/** The lists of a deck a scene's change writes to, whole, as presentations.js saveDeck keeps them. row: as the change was made for; change: { $set, $unset } by path. */
export function wholeLists(row, { $set = {}, $unset = {} }) {
  const keys = [...new Set([...Object.keys($set), ...Object.keys($unset)].map((path) => path.split('.')[0]))]
  const out = Object.fromEntries(keys.map((key) => [key, structuredClone(row[key])]))
  const at = (path) => { const parts = path.split('.'), last = parts.pop(); let on = out; for (const part of parts) on = on[part] ??= {}; return [on, last] }
  for (const [path, value] of Object.entries($set)) { const [on, last] = at(path); on[last] = value }
  for (const path of Object.keys($unset)) { const [on, last] = at(path); delete on[last] }
  return out
}

export const SCENE_PROBLEMS = Object.freeze({
  ...STEP_PROBLEMS,
  presentation_changed: 'This presentation changed somewhere else.',
  scene_changed: 'This scene was changed somewhere else since.',
  no_room: 'Another scene cannot go after this step.',
  step_worked_on: 'Somebody has written on this step since. Delete it yourself if you don\'t need it.',
})
const takenBack = (row, scenes) => {
  const steps = row.deck?.steps?.length ? row.deck.steps : row.viewpoints, lift = ({ step }) => steps[step].lift
  const made = scenes.map((change) => ({ ...change, step: stepOfChange(steps, change) })).filter((change) => sceneApplies(lift(change), change) && JSON.stringify(cleanLift(lift(change))) !== JSON.stringify(patchedLift(lift(change), change)))
  return made.map((change) => undoOf(lift(change), change))
}
/** What takes an added step off again. */
const addedBack = (row, step) => { const one = (row.deck?.steps?.length ? row.deck.steps : row.viewpoints)[step]; return { step, notes: stepKey(one), ...idField(one), gone: true, was: madeAs(row, step) } }
const LISTS = ['viewpoints', 'deck', 'direction', 'speakerNotes']

/**
 * find(): the row as it is now. update(where, change): → how many rows it wrote. words(was): what a scene was made as, with the
 * words of a line that went out blank because a board hides it.
 * change: { scenes } or { addScene: { step, notes, sid?, as?, gone?, was? } }. A step is the one of its name (sid) where the change has one. as: the
 * name the added step gets, chosen by the page, so its next change can name it before this one is answered. gone: an undo of one added, which takes it off only while
 * nobody has worked on it since (was: what it was made as).
 * → { problem: null | a key of SCENE_PROBLEMS, row: as it was read, back: what takes it back: the changed scenes (also of steps
 *     the one who asked had not heard were in 3D), or the added one }
 */
export async function saveScenes({ find, update, words = (was) => was }, { scenes, addScene }) {
  for (let go = 0; go < 3; go += 1) {
    const row = await find()
    if (!row) return { problem: 'presentation_changed', row: null }
    if (addScene) {
      const steps = row.deck?.steps?.length ? row.deck.steps : row.viewpoints
      // (taken off already: sent again, for the answer never came, or somebody else took it off)
      if (addScene.gone === true && stepId(addScene) && haveIds(steps) && placeOfId(steps, addScene.sid) < 0) return { problem: null, row }
      if (!sceneFits(steps, addScene)) return { problem: 'presentation_changed', row }
      const gone = addScene.gone === true, step = stepOfChange(steps, addScene), as = stepId({ sid: addScene.as })
      // (sent again, for the answer never came: it is there)
      if (as && !gone && placeOfId(steps, as) >= 0) return { problem: null, row, back: [addedBack(row, placeOfId(steps, as))] }
      const set = withSceneAfter(row, step, { gone, sid: as || newStepId() })
      if (!set) return { problem: 'no_room', row }
      if (gone && workedOn(row, step, addScene.was && await words(addScene.was))) return { problem: 'step_worked_on', row }
      const where = Object.fromEntries(LISTS.filter((key) => key in set).map((key) => [key, row[key]]))
      // speaker notes written at this moment on the step that goes: read again
      if (gone) where.speakerNotes = row.speakerNotes ?? null
      if (await update(where, { $set: set })) return { problem: null, row, ...(!gone && { back: [addedBack({ ...row, ...set }, step + 1)] }) }
      continue
    }
    const { set, unset, where, problem } = sceneWrites(row, scenes)
    if (problem) return { problem, row }
    if (!Object.keys(set).length && !unset.length) return { problem: null, row, back: [] }
    const change = { ...(Object.keys(set).length && { $set: set }), ...(unset.length && { $unset: Object.fromEntries(unset.map((path) => [path, 1])) }) }
    if (await update(where, change)) return { problem: null, row, back: takenBack(row, scenes) }
  }
  return { problem: 'presentation_changed', row: null }
}

/** Which steps the row has been given by hand, so that no new plan is made over them (presentationPlan.mjs changedByHand). */
function byHand(row, { take, make, show }) {
  const were = row.viewpointsManuallyChanged ?? {}, { deleted = [], updated = [] } = were, steps = row.deck?.steps?.length ? row.deck.steps : row.viewpoints
  const now = make ?? show
  return { ...were,
    deleted: [...deleted, ...(take?.steps ?? []).map((one) => ({ nodeIds: steps[stepOfChange(steps, one)].nodeIds ?? [] }))].slice(-200),
    updated: [...updated, ...(now ? [{ nodeIds: now.nodeIds.map(String), duration: 3200, narrative: '' }] : [])].slice(-200) }
}
/**
 * Which steps there are, changed by hand (step-changes.mjs): some taken off, one more, other notes on one, or one of those taken
 * back. find(): → { row, gone }, the row as it is now and what was taken off it before (GONE_STEPS). update(where, change) as above.
 * One that was made already is answered as made, and nothing is written.
 * → { problem: null | a key of SCENE_PROBLEMS, row }
 */
export async function saveSteps({ find, update }, change, { field }) {
  for (let go = 0; go < 3; go += 1) {
    const { row, gone } = await find()
    if (!row) return { problem: 'presentation_changed', row: null }
    if (madeAlready(gone, change)) return { problem: null, row }
    const kept = 'put' in change ? (gone ?? []).find((one) => one.id === change.put) : null
    const { problem, set, gone: goes } = changeSteps(row, change, kept)
    if (problem) return { problem, row }
    const $set = { ...set, automatic: false, ...(goes ? { [field]: keptGone(gone, goes), viewpointsManuallyChanged: byHand(row, change) } : { [field]: keptBack(gone, change.put) }) }
    if (await update(null, { $set })) return { problem: null, row }
  }
  return { problem: 'presentation_changed', row: null }
}
