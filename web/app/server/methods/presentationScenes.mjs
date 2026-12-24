// Keeps what somebody changed about how steps are seen (presentation-lift.mjs scenes): only the fields that changed, each
// write held to the notes its step had, so two windows on one deck, or a person and their agent, never undo each other.
// Adding a step after another writes the lists of steps, so it holds to the lists it read and tries again.
import { sceneWrites, sceneFits, withSceneAfter } from '../../imports/api/common/presentation-lift.mjs'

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
  presentation_changed: 'This presentation changed somewhere else.',
  scene_changed: 'This scene was changed somewhere else since.',
  no_room: 'Another scene cannot go after this step.',
})
const LISTS = ['viewpoints', 'deck', 'direction', 'speakerNotes']

/**
 * find(): the row as it is now. update(where, change): → how many rows it wrote.
 * change: { scenes } or { addScene: { step, notes, gone? } }.
 * → { problem: null | a key of SCENE_PROBLEMS, row: as it was read }
 */
export async function saveScenes({ find, update }, { scenes, addScene }) {
  for (let go = 0; go < 3; go += 1) {
    const row = await find()
    if (!row) return { problem: 'presentation_changed', row: null }
    if (addScene) {
      const steps = row.deck?.steps?.length ? row.deck.steps : row.viewpoints
      if (!sceneFits(steps, addScene)) return { problem: 'presentation_changed', row }
      const set = withSceneAfter(row, addScene.step, { gone: addScene.gone === true })
      if (!set) return { problem: 'no_room', row }
      const where = Object.fromEntries(LISTS.filter((key) => key in set).map((key) => [key, row[key]]))
      if (await update(where, { $set: set })) return { problem: null, row }
      continue
    }
    const { set, unset, where, problem } = sceneWrites(row, scenes)
    if (problem) return { problem, row }
    if (!Object.keys(set).length && !unset.length) return { problem: null, row }
    const change = { ...(Object.keys(set).length && { $set: set }), ...(unset.length && { $unset: Object.fromEntries(unset.map((path) => [path, 1])) }) }
    if (await update(where, change)) return { problem: null, row }
  }
  return { problem: 'presentation_changed', row: null }
}
