// Sharing a course badge (owner 2026-12-07, "make the badge worth showing"): the words and addresses every surface that
// shows an earned badge uses, the same on the server (/verify) and in the app (the certificate toast, Claim your badge,
// My courses, Badges earned). Pure: no Meteor, no React.
//
// - LinkedIn's Add to profile address, filled in (linkedInAddUrl), and the same fields as copyable text
//   (linkedInFields): LinkedIn's form may not fill itself in from the address (LinkedIn help a528030), so the person can
//   paste each field.
// - The share-to-feed post: LinkedIn's share-offsite address (it ignores pre-filled text, LinkedIn help 46687) and a short,
//   factual suggested post to copy.
// - The live README badge: its address and the Markdown that shows it.
// Plain links only: nothing is ever sent to LinkedIn by Slatebox, and nothing here posts anywhere.

/** Slatebox's LinkedIn company page: the issuer of Slatebox's own course certificates on a LinkedIn profile (Cloud). */
export const SLATEBOX_LINKEDIN_ORGANIZATION_ID = '10812745'

/** The size of the share-to-feed card (/verify/<id>/share.png): LinkedIn's large link preview. */
export const SHARE_CARD_SIZE = Object.freeze({ width: 1200, height: 627 })

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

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
  url.searchParams.set('name', view.badge?.name || view.course?.title || 'Course badge')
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

const monthYear = (year, month) => {
  const y = Number.parseInt(year, 10)
  const m = Number.parseInt(month, 10)
  return Number.isFinite(y) && m >= 1 && m <= 12 ? `${MONTHS[m - 1]} ${y}` : ''
}

/**
 * The fields of LinkedIn's certification form, read back from a filled-in Add to profile address, for the "If LinkedIn
 * didn't fill these in" panel: [{ key, label, value, hint? }] in the form's order. issuer: the issuer's name, for the
 * address that names Slatebox's page by its id. [] for anything that is not such an address.
 */
export function linkedInFields(addUrl, { issuer = 'Slatebox' } = {}) {
  let url
  try { url = new URL(String(addUrl || '')) } catch { return [] }
  if (url.hostname !== 'www.linkedin.com' || url.pathname !== '/profile/add') return []
  const q = url.searchParams
  const byPage = Boolean(q.get('organizationId'))
  const org = byPage ? (String(issuer || '').trim() || 'Slatebox') : (q.get('organizationName') || '')
  const out = [
    { key: 'name', label: 'Name', value: q.get('name') || '' },
    {
      key: 'organization',
      label: 'Issuing organization',
      value: org,
      ...(byPage ? { hint: `Pick ${org} from the list so the logo shows.` } : { hint: 'Type the name as it is here.' }),
    },
    { key: 'issued', label: 'Issue date', value: monthYear(q.get('issueYear'), q.get('issueMonth')) },
    { key: 'expires', label: 'Expiration date', value: monthYear(q.get('expirationYear'), q.get('expirationMonth')) || 'Does not expire', ...(q.get('expirationYear') ? {} : { hint: 'Leave the expiration date empty.' }) },
    { key: 'id', label: 'Credential ID', value: q.get('certId') || '' },
    { key: 'url', label: 'Credential URL', value: q.get('certUrl') || '' },
  ]
  return out.filter((field) => field.value)
}

/** LinkedIn's share-offsite address for a /verify page (the post's preview is the page's og:image card). */
export function linkedInShareUrl(verifyUrl) {
  const url = new URL('https://www.linkedin.com/sharing/share-offsite/')
  url.searchParams.set('url', String(verifyUrl || ''))
  return url.href
}

/** The host a badge is "verified at": slatebox.com for Slatebox Cloud's app, else the server's own host. */
export function verifiedAtHost(verifyUrl) {
  let host = ''
  try { host = new URL(String(verifyUrl || '')).host } catch { return '' }
  return /(^|\.)slatebox\.com$/i.test(host) ? 'slatebox.com' : host
}

/**
 * A short, factual post to copy into LinkedIn (which ignores pre-filled text): what was finished, who issued it, what it
 * is aligned to (the badge's own alignment, never "complies with"), and where anyone checks it. No hype.
 */
export function suggestedPost(record) {
  const course = String(record?.course?.title || record?.course || '').trim() || 'a course'
  const badge = String(record?.badge?.name || '').trim()
  const issuer = String(record?.issuedBy?.name || record?.issuer || 'Slatebox').trim()
  const aligned = (Array.isArray(record?.badge?.alignment) ? record.badge.alignment : [])
    .map((a) => [a?.targetFramework, a?.targetCode].filter(Boolean).join(' ')).filter(Boolean)
  const frameworks = [...new Set(aligned)].slice(0, 3)
  const lines = [
    `I finished "${course}" and earned ${badge && badge !== course ? `the "${badge}" badge` : 'its badge'}, issued by ${issuer}.`,
    frameworks.length ? `The course is aligned to ${frameworks.join('; ')}.` : null,
    `It is a signed Open Badges 3.0 credential. Anyone can check it here: ${record?.verifyUrl || ''}`,
  ]
  return lines.filter(Boolean).join('\n\n')
}

/** The live README badge's address (GET /badges/<id>.svg) on the server a /verify address is on. */
export function readmeBadgeUrl(verifyUrl) {
  try {
    const url = new URL(String(verifyUrl || ''))
    const id = url.pathname.split('/').filter(Boolean).pop()
    return new URL(`/badges/${id}.svg`, url.origin).href
  } catch {
    return ''
  }
}

/** The share-to-feed card's address (GET /verify/<id>/share.png). */
export const shareCardUrl = (verifyUrl) => (verifyUrl ? `${String(verifyUrl).replace(/\/$/, '')}/share.png` : '')

/** The Markdown for a README (GitHub, Hugging Face): the live badge, linking to its /verify page. */
export function readmeMarkdown(record) {
  const course = String(record?.course?.title || record?.course || 'course').replace(/[[\]\\]/g, '').trim() || 'course'
  return `[![Slatebox: ${course}, verified](${readmeBadgeUrl(record?.verifyUrl)})](${record?.verifyUrl || ''})`
}
