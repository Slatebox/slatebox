// The pictures an earned badge is shared with (owner 2026-12-07, "make the badge worth showing"):
//
// - The share-to-feed card, GET /verify/<id>/share.png, 1200 by 627: the og:image of the badge's /verify page, the large
//   preview LinkedIn (and a chat, or X) shows for a link to it. The badge's seal, the course, who issued it and where it
//   is verified, and the learner's name only when its holder turned that on (certificates.mjs setSharing). The course's
//   own cover (its palette, illustrated scene and display type, as course-og.mjs draws its card) with the course pages'
//   certificate seal over it (its medal, with the course's emblem); words as paths in the app's own faces, so the PNG renderer needs no font.
// - The live README badge, GET /badges/<id>.svg: "Slatebox · <course> · verified" (or expired, or revoked), read fresh
//   (a short cache), for a GitHub or Hugging Face profile. Never a name unless the holder turned it on, and then only
//   in its tooltip.
// Pure given the record (certificates.mjs forPicture) and the faces; createShareCards keeps the drawn PNGs.
import { createHash } from 'node:crypto'
import { badgeColor, emblemShapes, medalRound, ribbonTails, tones, writtenDate } from './certificate-look.mjs'
import { shapesSvg } from './certificate-render.mjs'
import { drawable } from '../common/letters.mjs'
import { loadFaces, measure, sceneIn, textPath, wrapTitle } from './course-og.mjs'
import { emblemFor } from '../../imports/api/common/learn/badge-emblems.mjs'
import { SCENES, findScenes } from '../../imports/api/common/infographics/kit/index.mjs'
import { readableOn } from '../../imports/api/common/infographics/compile.mjs'
import { cardPalette } from '../../imports/api/common/learn/public-catalog.mjs'
import { SHARE_CARD_SIZE, verifiedAtHost } from '../../imports/api/common/learn/badge-share.mjs'

const esc = (value) => drawable(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

/** A server with no signing key gives a record, never something that reads as a verifiable badge (as its page says). */
const isRecord = (record) => record?.kind === 'completion-record'
/** What state a certificate is in for its pictures: revoked, expired, or verified (a record's: completed). */
export const badgeState = (record) => (record?.revoked ? 'revoked' : record?.expired ? 'expired' : isRecord(record) ? 'completed' : 'verified')

/** The card's foot: who issued it ("issued by Slatebox"; where it is verified is on the card's Verified line). */
export function cardFooter(record) {
  return `issued by ${String(record?.issuedBy?.name || record?.issuer || 'Slatebox').slice(0, 60)}`
}

/** The certificate's own medal with its ribbon and the course's emblem, its middle at (x, y) and `r` round. */
function medal(record, { x, y, r }) {
  const color = record?.badge?.color
  const emblem = emblemFor({ title: record?.course?.title, badge: record?.badge?.name, projectId: record?.course?.projectId })
  return shapesSvg([...ribbonTails({ x, y, r, color }), ...medalRound({ x, y, r, color }), ...emblemShapes(emblem, { x, y, size: r * 0.88, color: tones(color).gold, weight: 5 })])
}

/**
 * The course's cover, as its course card wears it (course-og.mjs): { palette, scene }. cover: the public catalog's card
 * for a library course (public-catalog.mjs courseCard), else the deep palette and the scene the title's words pick.
 */
export function shareCover(record, cover = null) {
  const palette = cardPalette(cover?.palette)
  const title = String(record?.course?.title || record?.badge?.name || '')
  const scene = (cover?.scene && SCENES[cover.scene] ? cover.scene : null) || findScenes(title, 1)[0] || 'road-ahead'
  return { palette, scene: SCENES[scene] ? scene : 'road-ahead' }
}

/**
 * The share card as an SVG document (1200 by 627): the course's own cover (its palette, its illustrated scene, its
 * display type, as course-og.mjs draws the course's card), the certificate's medal in the badge's color, "Certificate of
 * completion", the course title, "Earned by <name>" (only when the holder turned that on: name is null otherwise), the
 * date, and "Verified · Open Badges 3.0 · <host>" (Open Badges only for a signed credential; a record says that it is no verifiable badge). An author's badge never
 * leads with Slatebox (cardFooter). cover: shareCover's input; faces: course-og.mjs loadFaces().
 */
export function shareCardSvg(record, { name = null, faces = {}, cover = null } = {}) {
  const { width: W, height: H } = SHARE_CARD_SIZE
  const LEFT = 72
  const { palette: p, scene } = shareCover(record, cover)
  const under = [p.bg, p.bg2]
  const ink = readableOn(under, [p.ink, '#ffffff', '#111111'])
  const muted = readableOn(under, [p.muted, ink])
  const accent = readableOn(under, [p.accent, p.accent2, ink], 3)
  const color = badgeColor(record?.badge?.color)
  const lapsed = badgeState(record) === 'expired'
  const course = String(record?.course?.title || record?.badge?.name || 'Course')
  const kicker = `${isRecord(record) ? 'RECORD' : 'CERTIFICATE'} OF COMPLETION${lapsed ? ' · LAPSED' : ''}`
  const title = wrapTitle(faces.display, course, { sizes: [66, 58, 50], width: 640, most: 3 })
  const lineHeight = Math.round(title.size * 1.08)
  const titleTop = 186 + title.size * 0.2
  const titleSvg = title.lines.map((line, i) => textPath(faces.display, { text: line, x: LEFT, y: Math.round(titleTop + i * lineHeight), size: title.size, fill: ink, family: 'Georgia, serif', weight: 800 })).join('')
  let y = Math.round(titleTop + (title.lines.length - 1) * lineHeight + 64)
  const lines = []
  const who = typeof name === 'string' && name.trim() ? name.trim().slice(0, 60) : null
  if (who) { lines.push(textPath(faces.strong, { text: `Earned by ${who}`, x: LEFT, y, size: 32, fill: ink, family: 'sans-serif', weight: 800 })); y += 46 }
  const issued = writtenDate(record?.issuedAt)
  if (issued) { lines.push(textPath(faces.text, { text: `${issued}${lapsed ? ' · lapsed' : ''}`, x: LEFT, y, size: 28, fill: muted, family: 'sans-serif', weight: 600 })); y += 44 }
  const host = verifiedAtHost(record?.verifyUrl)
  const verified = [isRecord(record) ? 'Not a verifiable badge' : 'Verified', record?.credential ? 'Open Badges 3.0' : null, host || null].filter(Boolean).join(' · ')
  // (the tick stands for the check: a record has none)
  if (!isRecord(record)) lines.push(`<path d="M${LEFT} ${y - 9} l7 7 l13 -15" fill="none" stroke="${accent}" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>`)
  lines.push(textPath(faces.text, { text: verified, x: isRecord(record) ? LEFT : LEFT + 30, y, size: 26, fill: accent, family: 'sans-serif', weight: 600 }))
  const footer = cardFooter(record)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`
    + `<defs><linearGradient id="sc-bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${p.bg}"/><stop offset="1" stop-color="${p.bg2}"/></linearGradient>`
    + `<linearGradient id="sc-fade" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${p.bg}" stop-opacity="1"/><stop offset="0.42" stop-color="${p.bg}" stop-opacity="1"/><stop offset="0.56" stop-color="${p.bg}" stop-opacity="0.8"/><stop offset="0.8" stop-color="${p.bg}" stop-opacity="0"/></linearGradient>`
    + `<radialGradient id="sc-glow" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="${p.bg}" stop-opacity="0.55"/><stop offset="1" stop-color="${p.bg}" stop-opacity="0"/></radialGradient></defs>`
    + `<rect width="${W}" height="${H}" fill="url(#sc-bg)"/>`
    + sceneIn(scene, p, { x: 400, y: 0, w: 800, h: H })
    + `<rect width="${W}" height="${H}" fill="url(#sc-fade)"/>`
    // the seal over the art, with a soft pool of the background behind it so it reads on any scene
    + `<circle cx="975" cy="290" r="260" fill="url(#sc-glow)"/>`
    + medal(record, { x: 975, y: 270, r: 168 })
    + `<rect x="${LEFT}" y="86" width="44" height="6" rx="3" fill="${color}"/>`
    + textPath(faces.mono, { text: kicker, x: LEFT + 60, y: 96, size: 22, fill: accent, tracking: 2.5, family: 'monospace', weight: 700 })
    + titleSvg
    + lines.join('')
    // Slatebox's name leads only on Slatebox's own (library) badges: an author's badge never borrows it
    + (record?.issuedBy?.library
      ? textPath(faces.strong, { text: 'Slatebox', x: LEFT, y: 572, size: 30, fill: ink, family: 'sans-serif', weight: 800 })
        + textPath(faces.text, { text: footer, x: LEFT + measure(faces.strong, 'Slatebox ', 30) + 6, y: 572, size: 24, fill: muted, family: 'sans-serif', weight: 600 })
      : textPath(faces.text, { text: footer.charAt(0).toUpperCase() + footer.slice(1), x: LEFT, y: 572, size: 26, fill: muted, family: 'sans-serif', weight: 600 }))
    + '</svg>'
}

// the live badge's colors by state (a README badge reads at a glance: green, amber, red)
const STATE_COLORS = Object.freeze({ verified: '#2e7d32', completed: '#1f5f99', expired: '#9a6700', revoked: '#b42318' })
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
 * render(svg) → PNG bytes. coverFor(record) → the course's catalog card ({ palette, scene }) or null (a library course's,
 * public-catalog.mjs forPicture). → { card(id) → { png, etag } | null (no such certificate, or revoked) }; fails with the code
 * 'changed' when its holder's name was shown or hidden meanwhile (a new ask has the new card)
 */
export function createShareCards({ pictures, render, coverFor = async () => null, faces = null, keep = 200, keepMs = 60 * 60 * 1000, now = () => Date.now() }) {
  let loaded = faces
  const kept = new Map()
  const drawing = new Map()
  return {
    // asker: who it is drawn for, given on to render
    async card(id, asker = {}) {
      // a card is kept an hour at most: one of a certificate erased since (or whose holder hid their name) leaves memory
      // on every server within it (it is never served again: each ask reads the record first)
      const old = now() - keepMs
      for (const [key, entry] of kept) { // eslint-disable-line no-restricted-syntax
        if (entry.at > old) break
        kept.delete(key)
      }
      const found = await pictures.forPicture(id)
      if (!found || found.record.revoked) return null
      const cover = await Promise.resolve(coverFor(found.record)).catch(() => null)
      const svg = shareCardSvg(found.record, { name: found.name, cover, faces: (loaded ||= loadFaces()) })
      const key = createHash('sha256').update(svg).digest('base64url').slice(0, 24)
      const draw = async () => {
        const out = { png: await render(svg, asker), etag: `"sc-${key}"`, at: now() }
        kept.set(key, out)
        if (kept.size > keep) kept.delete(kept.keys().next().value)
        return out
      }
      if (!kept.has(key) && !drawing.has(key)) drawing.set(key, draw().finally(() => drawing.delete(key)))
      const card = kept.get(key) ?? await drawing.get(key)
      // the cover and the drawing took their time: a certificate revoked or erased meanwhile has no card, and none has a name hidden since
      const still = await pictures.forPicture(id)
      if (!still || still.record.revoked) return null
      if (still.name !== found.name) throw Object.assign(new Error('The name on this card has changed. Ask again.'), { code: 'changed' })
      return card
    },
  }
}
