// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Pictures in an outside agent's answer, landed on the slate as photo notes (claims audit 2026-12-11:
// "pictures from agents come in a later update" was the last gap). The same path a diagram import's
// pictures take (server/diagram-import/pictures.mjs), so the rules are the same ones:
//   - only what the answer itself carries: an MCP image block, or an embedded resource whose blob is an
//     image (base64 in the result). Nothing is ever fetched from an address an agent names, so there is
//     no way to reach a private address through an answer (links stay links, results.mjs);
//   - told by its first bytes, never by the type the agent names: a PNG, JPEG, GIF or WebP comes in.
//     An SVG (which can carry script) and anything else is left out and named;
//   - at most AGENT_PICTURE_LIMITS: 8 MB a picture, 12 an answer, 16 MB in all;
//   - cleaned as a phone's photo is (common/photo-clean.mjs: upright, at most 2560 pixels and
//     40 megapixels, written again with no metadata) and stored in the app's one file store under the
//     asker's upload names (u_<userId>_...), so the photo note's deletion releases it as it releases
//     any photo. The same picture twice is one note.
// What is left out is said in plain sentences, one per reason, in the answer's "left out" lines.
import { photoNoteSize } from 'slateboxjs/operations'
import { pictureTaker, settlePictures } from '/server/diagram-import/pictures.mjs'

export const AGENT_PICTURE_LIMITS = Object.freeze({ count: 12, bytes: 8 * 1024 * 1024, totalBytes: 16 * 1024 * 1024, links: 0, linksAtOnce: 1, linkMs: 0 })

const pictures = (n, what = 'picture') => `${n} ${what}${n === 1 ? ' was' : 's were'}`
export const AGENT_LEFT_OUT = Object.freeze({
  svg: (n) => `${pictures(n, 'SVG picture')} left out: Slatebox brings in PNG, JPEG, GIF and WebP pictures, never SVG (it can carry script).`,
  kind: (n) => `${pictures(n)} left out: not a PNG, JPEG, GIF or WebP.`,
  large: (n) => `${pictures(n)} left out: larger than 8 MB.`,
  pixels: (n) => `${pictures(n)} left out: more than 40 megapixels.`,
  unreadable: (n) => `${pictures(n)} left out: damaged or cut short.`,
  count: (n) => `${pictures(n)} left out: one answer brings in up to ${AGENT_PICTURE_LIMITS.count} pictures.`,
  total: (n) => `${pictures(n)} left out: one answer brings in up to 16 MB of pictures.`,
  noStore: (n) => `${pictures(n)} left out: there is no file store here to keep ${n === 1 ? 'it' : 'them'} in.`,
  missing: (n) => `${pictures(n)} left out.`,
  later: (n) => `${pictures(n)} left out: Slatebox could not read ${n === 1 ? 'it' : 'them'} just now. Ask again to get ${n === 1 ? 'it' : 'them'}.`,
})

const sentences = (counts) => Object.entries(counts).filter(([, n]) => n > 0).map(([reason, n]) => (AGENT_LEFT_OUT[reason] || AGENT_LEFT_OUT.missing)(n))

/** Whether any answer carries a picture (or a picture left out, to be said). */
export const anyPictures = (entries) => (entries || []).some((entry) => !entry?.result?.isError && entry?.result?.pictures?.length)

/**
 * The pictures of an answer's quarantined results (results.mjs quarantine: { dataUrl, alt? } or
 * { left: reason, n? }), stored as photos.
 * photos: the app's photo service (server/actions/mount.js: cleanPicture or clean, store, remove).
 * → { notes: [{ key, text, photo: { url, width, height, alt? }, size: { width, height } }], stored: [keys], left: [sentences] }
 * A failure part way removes what this call stored before it throws.
 */
export async function settleAgentPictures(entries, { photos, userId, dryRun = false, limits = AGENT_PICTURE_LIMITS } = {}) {
  const taker = pictureTaker(limits)
  const holders = []
  const seen = new Set()
  for (const entry of entries || []) {
    if (entry?.result?.isError) continue
    for (const kept of entry?.result?.pictures || []) {
      if (kept?.left) {
        for (let k = 0; k < Math.max(1, Math.min(1000, Number(kept.n) || 1)); k++) taker.leaveOut(kept.left)
        continue
      }
      const picture = taker.take({ dataUrl: kept?.dataUrl })
      if (picture.missing) continue
      // The same picture twice: one note.
      if (seen.has(picture.sha256)) continue
      seen.add(picture.sha256)
      holders.push({ key: 'p' + holders.length, picture: kept.alt ? { ...picture, alt: kept.alt } : picture })
    }
  }
  if (!holders.length) return { notes: [], stored: [], left: sentences(taker.counts) }
  let settled
  try {
    settled = await settlePictures({ type: 'graph', notes: holders }, { photos, userId, fetchLink: null, dryRun, limits })
  } catch (error) {
    // Too many pictures at once, or a reading that went wrong: the rest of the answer, already paid for, still lands.
    if (error?.name !== 'PhotoRefused' || error.status !== 503) throw error
    return { notes: [], stored: [], left: sentences({ ...taker.counts, later: holders.length }) }
  }
  const counts = { ...taker.counts }
  for (const [reason, n] of Object.entries(settled.counts || {})) counts[reason] = (counts[reason] || 0) + n
  // Each photo note the size a photo note is (its long side PHOTO_NOTE_LONG_SIDE), the picture's own shape.
  const notes = holders.filter((holder) => holder.photo).map((holder) => ({
    key: holder.key,
    text: holder.photo.alt || 'Picture',
    photo: holder.photo,
    size: photoNoteSize(holder.photo.width, holder.photo.height),
  }))
  return { notes, stored: settled.stored, left: sentences(counts) }
}
