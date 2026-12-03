// What a course certificate looks like outside the app (Slatebox Learn U4): the badge as an SVG (and, through
// render-svg, a PNG), the certificate as a one-page PDF (evidence for a compliance tool) and the "Add to LinkedIn"
// address (LinkedIn's own profile/add link: no API, nothing sent to LinkedIn by Slatebox).
// Pure: the record in (certificates.mjs publicView), text or bytes out.
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { pdfSafe } from '../attestations/render.mjs'

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const HEX = /^#[0-9a-fA-F]{6}$/
export const DEFAULT_BADGE_COLOR = '#2d6cdf'

/** A badge color as given, else the default blue. */
export const badgeColor = (color) => (HEX.test(String(color || '')) ? color : DEFAULT_BADGE_COLOR)

// Black or white text, whichever reads on the badge color.
function inkOn(color) {
  const n = Number.parseInt(color.slice(1), 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255]
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6 ? '#111827' : '#ffffff'
}

// The badge name on at most three lines of about 16 characters.
export function badgeLines(name, width = 16, most = 3) {
  const words = String(name || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean)
  const lines = []
  let line = ''
  for (const word of words) {
    const next = line ? `${line} ${word}` : word
    if (next.length <= width || !line) line = next.length > width * 1.5 ? next.slice(0, width * 1.5 - 1) + '…' : next
    else {
      lines.push(line)
      line = word
    }
  }
  if (line) lines.push(line)
  if (lines.length > most) return [...lines.slice(0, most - 1), lines.slice(most - 1).join(' ').slice(0, width - 1) + '…']
  return lines.length ? lines : ['Course badge']
}

/**
 * The badge: a round seal in the course's color with its name, a tick, and "Slatebox" (or the team) under it.
 * A lapsed certificate's badge says so across its foot. → an SVG document (400 x 400).
 */
export function badgeSvg({ name, color, issuer = 'Slatebox', expired = false } = {}) {
  const fill = badgeColor(color)
  const ink = inkOn(fill)
  const lines = badgeLines(name)
  const top = 200 - (lines.length - 1) * 17
  const text = lines.map((line, i) => `<text x="200" y="${top + i * 34}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="28" font-weight="700" fill="${ink}">${esc(line)}</text>`).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400" role="img" aria-label="${esc(`Badge: ${lines.join(' ')}`)}">`
    + `<circle cx="200" cy="200" r="190" fill="${fill}"/>`
    + `<circle cx="200" cy="200" r="172" fill="none" stroke="${ink}" stroke-opacity="0.55" stroke-width="4" stroke-dasharray="6 8"/>`
    + `<path d="M170 98 l20 20 l42 -42" fill="none" stroke="${ink}" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>`
    + text
    + `<text x="200" y="318" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="18" fill="${ink}" fill-opacity="0.85">${esc(String(issuer || 'Slatebox').slice(0, 40))}</text>`
    + (expired ? '<rect x="60" y="336" width="280" height="34" rx="17" fill="#7a4b00"/><text x="200" y="359" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="17" font-weight="700" fill="#ffffff">Lapsed</text>' : '')
    + '</svg>'
}

/** Slatebox's LinkedIn company page: the issuer of Slatebox's own course certificates on a LinkedIn profile (Cloud). */
export const SLATEBOX_LINKEDIN_ORGANIZATION_ID = '10812745'

/**
 * LinkedIn's "Add licenses and certifications" address for a certificate, filled in (the person checks it on
 * LinkedIn and saves it there). A plain link: nothing is ever sent to LinkedIn by Slatebox.
 * https://www.linkedin.com/profile/add?startTask=CERTIFICATION_NAME&...
 * organizationId: the issuer's LinkedIn company page (Slatebox's on Cloud), else organizationName (a team's course).
 */
export function linkedInAddUrl(view, { organizationId = null } = {}) {
  const issued = new Date(view.issuedAt)
  const url = new URL('https://www.linkedin.com/profile/add')
  url.searchParams.set('startTask', 'CERTIFICATION_NAME')
  url.searchParams.set('name', view.badge?.name || view.course.title)
  if (organizationId && /^\d{1,20}$/.test(String(organizationId))) url.searchParams.set('organizationId', String(organizationId))
  else url.searchParams.set('organizationName', view.issuer || 'Slatebox')
  url.searchParams.set('issueYear', String(issued.getUTCFullYear()))
  url.searchParams.set('issueMonth', String(issued.getUTCMonth() + 1))
  if (view.expiresAt) {
    const until = new Date(view.expiresAt)
    url.searchParams.set('expirationYear', String(until.getUTCFullYear()))
    url.searchParams.set('expirationMonth', String(until.getUTCMonth() + 1))
  }
  url.searchParams.set('certUrl', view.verifyUrl)
  url.searchParams.set('certId', view.certificateId)
  return url.href
}

const day = (iso) => new Date(iso).toISOString().slice(0, 10)
// an author's certificate (not a library course's) says who verified it: the server it is checked on
const verifiedByOf = (view) => {
  if (view.issuedBy?.verifiedBy) return view.issuedBy.verifiedBy
  if (view.issuedBy?.library !== false) return null
  try {
    return new URL(view.verifyUrl).host || null
  } catch {
    return null
  }
}

/**
 * The certificate as a one-page PDF: who earned it, the course and its version, the score, the dates, the record's
 * hash and where to check it. What a compliance tool keeps as evidence of a person's training.
 */
export async function certificatePdf(view) {
  const pdf = await PDFDocument.create()
  const at = new Date(view.issuedAt)
  pdf.setTitle(pdfSafe(`Certificate: ${view.course.title}`))
  pdf.setSubject('A course certificate issued in Slatebox')
  pdf.setProducer('Slatebox')
  pdf.setCreator('Slatebox')
  pdf.setCreationDate(at)
  pdf.setModificationDate(at)
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const mono = await pdf.embedFont(StandardFonts.Courier)
  const page = pdf.addPage([792, 612])
  const ink = rgb(0.12, 0.16, 0.2)
  const quiet = rgb(0.35, 0.4, 0.45)
  const n = Number.parseInt(badgeColor(view.badge?.color).slice(1), 16)
  const accent = rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255)
  page.drawRectangle({ x: 24, y: 24, width: 744, height: 564, borderColor: accent, borderWidth: 3 })
  const center = (text, y, size, f = font, color = ink) => {
    const safe = pdfSafe(text).slice(0, 90)
    page.drawText(safe, { x: (792 - f.widthOfTextAtSize(safe, size)) / 2, y, size, font: f, color })
  }
  center('Certificate of completion', 520, 28, bold, accent)
  center('This certifies that', 470, 13, font, quiet)
  center(view.learner.name, 432, 26, bold)
  center('finished the course', 398, 13, font, quiet)
  center(view.course.title, 362, 20, bold)
  center(`Version ${view.course.version}${view.score?.max ? ` · Score ${view.score.score} of ${view.score.max} (${view.score.percent}%)` : ''}`, 334, 12, font, quiet)
  if (view.badge?.name) center(`Badge: ${view.badge.name}`, 306, 12)
  center(`Issued ${day(view.issuedAt)} by ${view.issuer}${verifiedByOf(view) ? ` · verified by ${verifiedByOf(view)}` : ''}${view.expiresAt ? ` · Valid until ${day(view.expiresAt)}` : ''}`, 270, 12)
  if (view.expired) center('This certificate has lapsed. Take the course again to renew it.', 248, 11, bold, rgb(0.48, 0.29, 0))
  center(`Certificate ${view.certificateId}`, 120, 10, mono, quiet)
  center(`Record SHA-256 ${view.entryHash}`, 104, 8, mono, quiet)
  center(`Check it: ${view.verifyUrl}`, 84, 10, font, quiet)
  return Buffer.from(await pdf.save({ useObjectStreams: false }))
}
