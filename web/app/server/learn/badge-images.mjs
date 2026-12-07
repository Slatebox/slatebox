// The pictures an earned badge is shared with (owner 2026-12-07, "make the badge worth showing"):
//
// - The share-to-feed card, GET /verify/<id>/share.png, 1200 by 627: the og:image of the badge's /verify page, the large
//   preview LinkedIn (and a chat, or X) shows for a link to it. The badge's seal, the course, who issued it and where it
//   is verified, and the learner's name only when its holder turned that on (certificates.mjs setSharing). Drawn the way
//   course-og.mjs draws a course's card: words as paths in the app's own faces, so the PNG renderer needs no font.
// - The live README badge, GET /badges/<id>.svg: "Slatebox · <course> · verified" (or expired, or revoked), read fresh
//   (a short cache), for a GitHub or Hugging Face profile. Never a name unless the holder turned it on, and then only
//   in its tooltip.
// Pure given the record (certificates.mjs forPicture) and the faces; createShareCards keeps the drawn PNGs.
import { createHash } from 'node:crypto'
import { badgeColor, badgeLines } from './certificate-render.mjs'
import { loadFaces, measure, textPath, wrapTitle } from './course-og.mjs'
import { SHARE_CARD_SIZE, verifiedAtHost } from '../../imports/api/common/learn/badge-share.mjs'

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const monthOf = (iso) => {
  const at = new Date(iso)
  return Number.isNaN(at.getTime()) ? '' : `${MONTHS[at.getUTCMonth()]} ${at.getUTCFullYear()}`
}

// Black or white, whichever reads on the badge color (as the badge itself does).
function inkOn(color) {
  const n = Number.parseInt(color.slice(1), 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255]
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6 ? '#111827' : '#ffffff'
}

/** What state a certificate is in for its pictures: revoked, expired, or verified. */
export const badgeState = (record) => (record?.revoked ? 'revoked' : record?.expired ? 'expired' : 'verified')

/** The words under the title: who issued it and where anyone checks it ("issued by Slatebox · verified at slatebox.com"). */
export function cardFooter(record) {
  const issuer = String(record?.issuedBy?.name || record?.issuer || 'Slatebox').slice(0, 60)
  const host = verifiedAtHost(record?.verifyUrl)
  return `issued by ${issuer}${host ? ` · verified at ${host}` : ''}`
}

/**
 * The share card as an SVG document (1200 by 627). record: certificates.mjs view; name: the learner's name, given only
 * when the holder turned it on (null otherwise: then the card names nobody). faces: course-og.mjs loadFaces().
 */
export function shareCardSvg(record, { name = null, faces = {} } = {}) {
  const { width: W, height: H } = SHARE_CARD_SIZE
  const LEFT = 72
  const color = badgeColor(record?.badge?.color)
  const sealInk = inkOn(color)
  const ink = '#0f172a'
  const muted = '#475569'
  const lapsed = badgeState(record) === 'expired'
  const course = String(record?.course?.title || record?.badge?.name || 'Course')
  const kicker = lapsed ? 'COURSE BADGE · LAPSED' : 'COURSE BADGE'
  const title = wrapTitle(faces.display, course, { sizes: [60, 52, 44], width: 590, most: 3 })
  const lineHeight = Math.round(title.size * 1.1)
  const titleTop = 196 + title.size * 0.2
  const titleSvg = title.lines.map((line, i) => textPath(faces.display, { text: line, x: LEFT, y: Math.round(titleTop + i * lineHeight), size: title.size, fill: ink, family: 'Georgia, serif', weight: 800 })).join('')
  let y = Math.round(titleTop + (title.lines.length - 1) * lineHeight + 62)
  const lines = []
  const who = typeof name === 'string' && name.trim() ? name.trim().slice(0, 60) : null
  if (who) { lines.push(textPath(faces.strong, { text: `Earned by ${who}`, x: LEFT, y, size: 30, fill: ink, family: 'sans-serif', weight: 800 })); y += 44 }
  const issued = monthOf(record?.issuedAt)
  if (issued) lines.push(textPath(faces.text, { text: `Issued ${issued}${lapsed ? ' · lapsed' : ''}`, x: LEFT, y, size: 26, fill: muted, family: 'sans-serif', weight: 600 }))
  // the seal: the badge's color, its dashed ring, the tick and its name (as badgeSvg draws it, in paths)
  const cx = 930
  const cy = 300
  const badgeName = badgeLines(record?.badge?.name || course, 14, 3)
  const nameSize = 34
  const nameTop = cy + 18 - ((badgeName.length - 1) * (nameSize + 6)) / 2
  const nameSvg = badgeName.map((line, i) => {
    const width = measure(faces.strong, line, nameSize)
    return textPath(faces.strong, { text: line, x: Math.round(cx - width / 2), y: Math.round(nameTop + i * (nameSize + 6)), size: nameSize, fill: sealInk, family: 'sans-serif', weight: 800 })
  }).join('')
  const seal = `<circle cx="${cx}" cy="${cy}" r="210" fill="${color}"/>`
    + `<circle cx="${cx}" cy="${cy}" r="190" fill="none" stroke="${sealInk}" stroke-opacity="0.55" stroke-width="5" stroke-dasharray="8 10"/>`
    + `<path d="M${cx - 34} ${cy - 112} l22 22 l46 -46" fill="none" stroke="${sealInk}" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/>`
    + nameSvg
  const footer = cardFooter(record)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`
    + `<defs><linearGradient id="sc-bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f8fafc"/><stop offset="1" stop-color="#e8edf4"/></linearGradient></defs>`
    + `<rect width="${W}" height="${H}" fill="url(#sc-bg)"/>`
    + `<rect width="16" height="${H}" fill="${color}"/>`
    + `<rect x="${LEFT}" y="92" width="44" height="6" rx="3" fill="${color}"/>`
    + textPath(faces.mono, { text: kicker, x: LEFT + 60, y: 102, size: 22, fill: muted, tracking: 2.5, family: 'monospace', weight: 700 })
    + titleSvg
    + lines.join('')
    + seal
    // Slatebox's name leads only on Slatebox's own (library) badges: an author's badge never borrows it
    + (record?.issuedBy?.library
      ? textPath(faces.strong, { text: 'Slatebox', x: LEFT, y: 566, size: 30, fill: ink, family: 'sans-serif', weight: 800 })
        + textPath(faces.text, { text: footer, x: LEFT + measure(faces.strong, 'Slatebox ', 30) + 6, y: 566, size: 22, fill: muted, family: 'sans-serif', weight: 600 })
      : textPath(faces.text, { text: footer.charAt(0).toUpperCase() + footer.slice(1), x: LEFT, y: 566, size: 24, fill: muted, family: 'sans-serif', weight: 600 }))
    + '</svg>'
}

// the live badge's colors by state (a README badge reads at a glance: green, amber, red)
const STATE_COLORS = Object.freeze({ verified: '#2e7d32', expired: '#9a6700', revoked: '#b42318' })
// Verdana 11px, as README badges are drawn: an average advance per letter, wide enough that nothing is cut
const textWidth = (text) => Math.ceil(Array.from(String(text)).length * 6.6) + 12

/**
 * The live README badge (an SVG of two parts, as README badges look): "Slatebox · <course>" and verified, expired or
 * revoked. name: the learner's name, only when its holder turned that on, and then only in the tooltip (title).
 */
export function liveBadgeSvg(record, { name = null } = {}) {
  const state = badgeState(record)
  let course = String(record?.course?.title || record?.badge?.name || 'course').replace(/\s+/g, ' ').trim()
  if (Array.from(course).length > 48) course = Array.from(course).slice(0, 47).join('') + '…'
  const label = `Slatebox · ${course}`
  const left = textWidth(label)
  const right = textWidth(state)
  const width = left + right
  const who = typeof name === 'string' && name.trim() ? `${name.trim().slice(0, 60)}: ` : ''
  const title = `${who}${label} · ${state}${state === 'verified' ? ' (Open Badges 3.0, check it on its page)' : ''}`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="20" viewBox="0 0 ${width} 20" role="img" aria-label="${esc(`${label} · ${state}`)}">`
    + `<title>${esc(title)}</title>`
    + '<linearGradient id="s" x2="0" y2="100%"><stop offset="0" stop-color="#bbb" stop-opacity=".1"/><stop offset="1" stop-opacity=".1"/></linearGradient>'
    + `<clipPath id="r"><rect width="${width}" height="20" rx="3" fill="#fff"/></clipPath>`
    + `<g clip-path="url(#r)"><rect width="${left}" height="20" fill="#24292f"/><rect x="${left}" width="${right}" height="20" fill="${STATE_COLORS[state]}"/><rect width="${width}" height="20" fill="url(#s)"/></g>`
    + '<g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11">'
    + `<text x="${left / 2}" y="14">${esc(label)}</text>`
    + `<text x="${left + right / 2}" y="14">${esc(state)}</text>`
    + '</g></svg>'
}

/**
 * The share cards: drawn once per certificate and state (and name shown or not), kept in memory (the newest `keep`); a
 * card asked for while it is being drawn waits for that drawing. pictures: certificates.mjs ({ forPicture(id) }).
 * render(svg) → PNG bytes. → { card(id) → { png, etag } | null (no such certificate, or revoked) }
 */
export function createShareCards({ pictures, render, faces = null, keep = 200 }) {
  let loaded = faces
  const kept = new Map()
  const drawing = new Map()
  return {
    async card(id) {
      const found = await pictures.forPicture(id)
      if (!found || found.record.revoked) return null
      const svg = shareCardSvg(found.record, { name: found.name, faces: (loaded ||= loadFaces()) })
      const key = createHash('sha256').update(svg).digest('base64url').slice(0, 24)
      if (kept.has(key)) return kept.get(key)
      if (drawing.has(key)) return drawing.get(key)
      const job = (async () => {
        const out = { png: await render(svg), etag: `"sc-${key}"` }
        kept.set(key, out)
        if (kept.size > keep) kept.delete(kept.keys().next().value)
        return out
      })().finally(() => drawing.delete(key))
      drawing.set(key, job)
      return job
    },
  }
}
