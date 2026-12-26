// A stored note as an edit takes it back (imports/api/common/note-write.mjs), and which of its keys can be written back
// or taken off. Pure.
import { NODE_KEYS, validatePlan } from 'slateboxjs/operations'
import { namesOutline } from '../../imports/api/common/note-write.mjs'

const takes = (key, value) => {
  try {
    return validatePlan({ message: 'Asked.', operations: [{ kind: 'update_nodes', target: { ids: ['a'] }, changes: { [key]: value } }] }, { nodes: [{ options: { id: 'a' } }] }).valid === true
  } catch { return false }
}
const takesNull = (key) => takes(key, null)
/**
 * The note keys a kept, undone or repeated edit compares and writes: the contract's, and the note's picture. The picture
 * is not a described key (hosts send it through their own photo action), so it is named here; an engine from before
 * update_nodes took one refuses it, and it is left out.
 */
export const STEP_KEYS = Object.freeze([...Object.keys(NODE_KEYS), ...(takesNull('photo') ? ['photo'] : [])])

export { namesOutline, readWritableNote, writableArtwork } from '../../imports/api/common/note-write.mjs'

/**
 * Whether a read value of this key can be written back as it is. Artwork read before it carried its markup cannot, nor an
 * outline read as its name alone, nor one an edit refuses (an old note's open line).
 */
export function writableValue(key, value) {
  if (value === null || value === undefined) return true
  if (key === 'artwork') return typeof value.svg === 'string'
  if (key === 'shape') return typeof value === 'object' ? takes('shape', value) : !namesOutline(value)
  return true
}

/**
 * The note keys an edit takes null for: null takes the value off again (a link, a glow, a picture, what a note is in 3D or
 * in a design). Asked of the engine's own check, once, so a key it learns to take off joins by itself. For any other key a
 * value a note did not have cannot be put back.
 */
export const NULLABLE_NOTE_KEYS = new Set(STEP_KEYS.filter(takesNull))
