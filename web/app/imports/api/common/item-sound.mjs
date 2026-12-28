// The sound of one of Slatebox's own library presentations, and what a slate's sound has of it when somebody makes a copy.
//   { piece, own, level, effects: { set, soft, dark, short }, cues? }
// piece  the piece from the bank (bank-pieces.mjs) for everybody who may hear one that was made
// own    the score of ours for everybody else, and for as long as the piece is on its way
// cues   what is special about the way into a step, by the step's id: CUES
// An entry writes the transition sounds as `steps`: a set's name, or a set with small changes to it. Small and pure.
import { cleanPiece, pieceOf } from './bank-pieces.mjs'
import { cleanSoundSet } from './sound-bank.mjs'

/** none: that way makes no sound; soft and strong: quieter and a little louder than the others; bell: a bell of the score as the camera is there. */
export const CUES = Object.freeze({ none: null, soft: { quiet: -6 }, strong: { quiet: 3 }, bell: { bell: true } })
/** So many of a presentation's steps can have one. */
const MOST = 60

/** One of our own scores by its id, or null. */
export const cleanOwn = (value) => (pieceOf(cleanPiece(value))?.by === 'ours' ? value : null)
export function cleanCues(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const kept = Object.entries(value).filter(([id, cue]) => /^[\w:.-]{1,64}$/.test(id) && Object.hasOwn(CUES, cue)).slice(0, MOST)
  return kept.length ? Object.fromEntries(kept) : null
}
/** Whatever an entry says of its sound, as something that can be played; null when it names no piece and no score. */
export function cleanItemSound(value) {
  const piece = cleanPiece(value?.piece), own = cleanOwn(value?.own) ?? cleanOwn(piece)
  if (!piece && !own) return null
  const steps = value.steps ?? value.effects, cues = cleanCues(value.cues), level = typeof value.level === 'number' && value.level >= -3 && value.level <= 2 ? Math.round(value.level) : 0
  return { piece: piece ?? own, own: own ?? pieceOf(piece)?.instead ?? 'first-light', level, effects: cleanSoundSet(typeof steps === 'string' ? { set: steps } : steps), ...(cues && { cues }) }
}
/** The same, as a slate keeps it (slate-sound.mjs): on, and heard by each person once they press for it. */
export const asSlateSound = (value) => { const sound = cleanItemSound(value); return sound && { on: true, music: pieceOf(sound.piece)?.by === 'ours' ? 'own' : 'bank', ...sound } }
