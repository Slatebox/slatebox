// From the bytes of a finished piece to what a slate keeps of it: read, measured, cut at its bars and packed. Pure, and a
// generator: a server lets others through at each `yield`.
//
//   makeTrack(wav, { bpm, sections }) → { ok: true, track: { bpm, parts, frames, loud, seconds }, data } | { ok: false, why }
import { packSound } from '../../imports/api/common/sound-pack.mjs'
import { cutTrack } from './cut.mjs'
import { measure } from './measure.mjs'
import { readWav } from './wav.mjs'

export function* makeTrack(wav, order) {
  const sound = readWav(wav)
  if (!sound || sound.rate !== 48000) return { ok: false, why: 'sound' }
  yield
  const said = yield* measure(sound, order)
  if (!said.ok) return said
  yield
  const { parts, bpm, ...cut } = cutTrack(sound, said.track)
  // nothing over the top: what was made is as loud as it can be, and packing has to have room
  let most = 0
  for (const side of [cut.left, cut.right]) for (let i = 0; i < side.length; i += 1) most = Math.max(most, Math.abs(side[i]))
  const down = most > 0.94 ? 0.94 / most : 1
  if (down < 1) for (const side of [cut.left, cut.right]) for (let i = 0; i < side.length; i += 1) side[i] *= down
  yield
  const { data, frames } = yield* packSound(cut)
  return { ok: true, track: { bpm, parts, frames, loud: Math.round((said.track.loud + 20 * Math.log10(down)) * 10) / 10, seconds: Math.round(frames / 32) / 1000 }, data, measured: said.track }
}
/** All of it at one go. */
export function madeTrack(wav, order) { const work = makeTrack(wav, order); let step = work.next(); while (!step.done) step = work.next(); return step.value }
