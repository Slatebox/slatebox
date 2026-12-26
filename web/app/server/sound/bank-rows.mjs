// The made pieces of the bank as rows of the database, and the words of a slate that one is picked by. Pure.
//
// The rows are like those of a piece that was made for a slate, but belong to no slate and no account: { bank: true, slateId: null }. So
// nothing that deletes a slate or an account ever finds them, and only a row that says `bank` is ever handed out as one.
import { cleanListed, MADE_WITH } from '../../imports/api/common/bank-pieces.mjs'
import { withoutTheseNotes } from '../../imports/api/common/hidden-copy.mjs'
import { quotingArt, waitingNotes } from '../../imports/api/common/waiting-notes.mjs'
import { sampleId, sampleOf } from './sample.mjs'

export const bankId = (piece) => `bank-${piece}`
/** A row of the database stays far under its limit, and a part is one answer to the page. */
export const PART_BYTES = 768 * 1024

/**
 * One piece as the bank's folder has it (bank.json and its .pack, made by scripts/sound-bank-make.mjs) → { track, parts }: the rows, or an
 * error in words. What the piece is comes with it (cleanListed): one that neither the app nor the folder describes, or one that is ours,
 * has no business in the database. Its last part is the few seconds it is chosen by (sample.mjs);
 * `cut: false` leaves that out, for whoever only looks whether the piece is good.
 */
export function rowsOf(entry, data, { size = PART_BYTES, now = new Date(), cut = true } = {}) {
  const { id, track, sha256, bytes, source = {} } = entry, piece = cleanListed({ ...entry, bpm: entry.bpm ?? track.bpm })
  if (!piece) throw new Error(`${id}: this is no made piece of the bank: Slatebox has none of that name, and its folder does not say what it is.`)
  if (data.length !== bytes) throw new Error(`${id}: ${data.length} bytes, not ${bytes}.`)
  if (track.bpm !== piece.bpm) throw new Error(`${id}: ${track.bpm} beats a minute, not ${piece.bpm}.`)
  const pieces = Math.ceil(data.length / size), own = { bank: true, slateId: null }, sample = cut ? sampleOf({ track, data }) : null
  return {
    track: { _id: bankId(id), ...own, userId: null, createdAt: now, name: piece.name, piece: { ...piece }, wish: '', provider: 'google', model: source.model ?? null, by: MADE_WITH, sha256, track, bytes, pieces },
    parts: [
      ...Array.from({ length: pieces }, (_, index) => ({ _id: `${bankId(id)}:${index}`, trackId: bankId(id), ...own, index, data: Buffer.from(data.subarray(index * size, (index + 1) * size)) })),
      ...(sample ? [{ _id: sampleId(bankId(id)), trackId: bankId(id), ...own, index: 'try', data: Buffer.from(sample) }] : []),
    ],
  }
}

/** What a slate says, for picking: its name, and its notes without those its boards still hide. A pick must not tell what nobody may see. */
export function wordsOf(slate) {
  let seen = slate
  try { const hidden = waitingNotes(slate); if (hidden.size) seen = withoutTheseNotes(slate, new Set([...hidden, ...quotingArt(slate.nodes, hidden)])) } catch { seen = { ...slate, nodes: [] } }
  return { title: String(slate?.options?.name ?? ''), texts: (Array.isArray(seen?.nodes) ? seen.nodes : []).filter((node) => node && !node.isComment && !node.options?.isComment).map((node) => String(node.options?.text ?? '')).filter(Boolean) }
}
