// A few seconds of a packed piece, to choose by: its calm part and then its full one, joined at a bar line, as loud as a talk has them. It
// is one small answer to the page (about 0.3 MB), where the piece itself is 3 MB. Made once, when the piece is, and kept beside its
// parts under a name of its own (sampleId). Pure.
//
//   sampleOf({ track, data }) → the bytes, packed as the piece is (every two sides take one byte a frame), or null when it has no such parts
import { packSound, unpackSound } from '../../imports/api/common/sound-pack.mjs'

export const sampleId = (id) => `${id}:try`
/** Seconds of each, about: whole bars, as near to this as they come. */
const CALM = 4, FULL = 5
/** Seconds the two run into each other, all of it before the bar line, and what it comes in and goes out with. */
const LAP = 0.08, IN = 0.03, OUT = 0.6

export function sampleOf({ track, data }) {
  const bar = 240 / track.bpm, calm = track.parts.find(({ kind }) => kind === 'calm'), full = track.parts.find(({ kind }) => kind === 'full') ?? track.parts.find(({ kind }) => kind === 'lift')
  if (!calm || !full || !(bar > 0)) return null
  let whole
  try { whole = unpackSound(data, track.frames) } catch { return null }
  const { rate } = whole, bars = (part, seconds) => Math.max(1, Math.min(part.bars, Math.round(seconds / bar))), first = Math.round(bars(calm, CALM) * bar * rate), more = Math.round(bars(full, FULL) * bar * rate), lap = Math.round(LAP * rate)
  const loud = [calm, full].map(({ gain = 0 }) => 10 ** (gain / 20)), from = [calm, full].map(({ at }) => Math.round(at * rate)), size = (first + more) & ~1
  const side = (read) => Float32Array.from({ length: size }, (_, i) => {
    const u = Math.min(1, Math.max(0, (i - first + lap) / lap)), a = u < 1 ? (read[from[0] + i] ?? 0) * loud[0] * Math.cos((u * Math.PI) / 2) : 0, b = u > 0 ? (read[from[1] + i - first] ?? 0) * loud[1] * Math.sin((u * Math.PI) / 2) : 0
    return (a + b) * Math.min(1, i / (IN * rate)) * Math.min(1, (size - i) / (OUT * rate))
  })
  const cut = { left: side(whole.left), right: side(whole.right), rate }
  let most = 0
  for (const one of [cut.left, cut.right]) for (const v of one) most = Math.max(most, Math.abs(v))
  if (most > 0.98) for (const one of [cut.left, cut.right]) for (let i = 0; i < one.length; i += 1) one[i] *= 0.98 / most
  const work = packSound(cut)
  let step = work.next()
  while (!step.done) step = work.next()
  return step.value.data
}
