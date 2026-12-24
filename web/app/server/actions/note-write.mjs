// A stored note as an edit takes it back (imports/api/common/note-write.mjs), and which of its keys can be written back
// or taken off. Pure.
import { NODE_KEYS, validatePlan } from 'slateboxjs/operations'

export { readWritableNote, writableArtwork } from '../../imports/api/common/note-write.mjs'

/** Whether a read value of this key can be written back as it is (artwork read before it carried its markup cannot). */
export const writableValue = (key, value) => key !== 'artwork' || value === null || value === undefined || typeof value?.svg === 'string'

/**
 * The note keys an edit takes null for: null takes the value off again (a link, a glow, what a note is in 3D). Asked of
 * the engine's own check, once, so a key it learns to take off joins by itself. For any other key a value a note did not
 * have cannot be put back.
 */
export const NULLABLE_NOTE_KEYS = new Set(Object.keys(NODE_KEYS).filter((key) => {
  try {
    return validatePlan({ message: 'Take it off.', operations: [{ kind: 'update_nodes', target: { ids: ['a'] }, changes: { [key]: null } }] }, { nodes: [{ options: { id: 'a' } }] }).valid === true
  } catch { return false }
}))
