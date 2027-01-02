// Slatebox for schools: the rules the share dialog, the sign-in screens, the /schools page and the
// Integrations page's Education category share. No Meteor import: unit-tested with node
// (scripts/education.test.mjs). Docs: docs/education/.
//
// - Share to Classroom: a plain link to classroom.google.com/share (no Google script on the page, and
//   nothing waits on Google's "share finished" callback, which Google itself calls unreliable). It is
//   offered only for a slate with a link a student can open (unlisted or public), and it carries that
//   link and the slate's name, never who is sharing it.
// - Sign-in asks Google and Microsoft for openid, email and profile only. Wider Google access is asked
//   for only when a person connects an integration, on that integration's own consent, never at
//   sign-in: drive.file for Google Drive, Docs and Slides (enterprise/server/google/google.mjs), and
//   each Google agent's or recipe's own scopes (enterprise/server/oauth.mjs, recipes/vendors/google).
// - A school that has not approved Slatebox yet: Google's access_not_configured (accounts marked under
//   18 in Google Workspace for Education, blocked until the admin configures the app) and
//   admin_policy_enforced, and Microsoft's "needs admin approval" (AADSTS65001, 90094, 90095). Each
//   becomes a plain screen at /schools with a message to copy for the school's IT team.
import { PROVIDERS, SIGN_IN_SCOPES } from './social-signin-page.mjs'

// ---------- Share to Classroom ----------

export const CLASSROOM_SHARE = 'https://classroom.google.com/share'
const TITLE_MAX = 200

/**
 * The address of a slate's link a student can open, or null: an unlisted or public link with its
 * access key. A private slate, or one whose link is not made yet, has none.
 */
export function slateClassroomLink({ visibility, grant, origin } = {}) {
  if (!['unlisted', 'public'].includes(visibility)) return null
  if (!grant || grant.type !== visibility || typeof grant.accessKey !== 'string' || !/^[A-Za-z0-9_-]{4,200}$/.test(grant.accessKey)) return null
  try {
    const base = new URL(String(origin || ''))
    if (!['https:', 'http:'].includes(base.protocol)) return null
    return new URL(`/canvas/${grant.accessKey}`, base.origin).href
  } catch {
    return null
  }
}

/**
 * classroom.google.com/share?url=<link>&title=<name>. Only an http(s) link, without its query or
 * fragment (nothing about the person sharing rides along); the title is plain text, trimmed.
 * Null when there is no link to share.
 */
export function classroomShareUrl({ link, title = '' } = {}) {
  let target
  try {
    target = new URL(String(link || ''))
  } catch {
    return null
  }
  if (!['https:', 'http:'].includes(target.protocol) || target.username || target.password) return null
  target.search = ''
  target.hash = ''
  const params = new URLSearchParams({ url: target.href })
  const name = String(title || '').replace(/\s+/g, ' ').trim().slice(0, TITLE_MAX)
  if (name) params.set('title', name)
  return `${CLASSROOM_SHARE}?${params.toString()}`
}

export const CLASSROOM_WORDS = Object.freeze({
  heading: 'Share to Google Classroom',
  lede: 'Post this slate\'s link to a class as an announcement, assignment or material. Students open it with the link\'s access.',
  button: 'Share to Classroom',
  needsLink: 'To share with a class, first make a link students can open: open Unlisted above and choose Create link, or open Public and choose Make public.',
  editWarning: 'This link lets anyone who has it edit the slate. For a class, a view link is usually safer.',
})

// ---------- Sign-in scopes ----------

/** What Continue with Google and Continue with Microsoft ask for: who you are, nothing else. */
export { SIGN_IN_SCOPES }
/** What connecting Google on the Integrations page asks for, on its own consent: only files Slatebox made or the person picked. */
export const GOOGLE_INTEGRATION_SCOPES = Object.freeze(['https://www.googleapis.com/auth/drive.file'])

/**
 * The scopes a Google request asks for. purpose 'signIn' (the default, and what every student sees):
 * exactly openid, email and profile. 'integration': drive.file, asked only when a person connects
 * Google on the Integrations page.
 */
export function googleScopesFor(purpose = 'signIn') {
  return purpose === 'integration' ? [...GOOGLE_INTEGRATION_SCOPES] : [...SIGN_IN_SCOPES]
}

// ---------- A school that has not approved Slatebox ----------

export const SCHOOL_PROBLEMS = Object.freeze(['google', 'microsoft'])
const GOOGLE_CODES = new Set(['access_not_configured', 'admin_policy_enforced'])
const MICROSOFT_CODES = /\bAADSTS(65001|90094|90095)\b/

/**
 * Which school screen a provider's error stands for, or null for any other error (a person who
 * pressed Cancel, a wrong setup). service: 'google' | 'microsoft'; query: the provider's answer
 * ({ error, error_subtype, error_description, error_codes }). Only the codes are read; the
 * description is never shown.
 */
export function schoolSignInProblem(service, query = {}) {
  const q = query && typeof query === 'object' ? query : {}
  const error = typeof q.error === 'string' ? q.error.trim().toLowerCase() : ''
  const subtype = typeof q.error_subtype === 'string' ? q.error_subtype.trim().toLowerCase() : ''
  if (service === 'google') return GOOGLE_CODES.has(error) || GOOGLE_CODES.has(subtype) ? 'google' : null
  if (service === 'microsoft') {
    const description = typeof q.error_description === 'string' ? q.error_description.slice(0, 2000) : ''
    const codes = typeof q.error_codes === 'string' ? q.error_codes : Array.isArray(q.error_codes) ? q.error_codes.join(',') : ''
    if (MICROSOFT_CODES.test(description) || /\b(65001|90094|90095)\b/.test(codes)) return 'microsoft'
    if (error === 'consent_required') return 'microsoft'
    return null
  }
  return null
}

/**
 * Where /_oauth/<service> sends a browser that came back from the provider with an answer about the
 * school, or null to leave the request to Meteor's sign-in. Microsoft's admin consent comes back here
 * too (admin_consent=True, no code): the admin lands on the /schools page that says it worked.
 */
export function schoolRedirectFor(service, query = {}) {
  const q = query && typeof query === 'object' ? query : {}
  // Microsoft's refusal carries admin_consent=True too, beside its error: the error decides.
  if (service === 'microsoft' && !q.code && typeof q.admin_consent === 'string') {
    return q.admin_consent.toLowerCase() === 'true' && !q.error ? '/schools?approved=microsoft' : '/schools?problem=microsoft'
  }
  // An admin who declines on the admin-consent page comes back with only an error: no code, and no
  // state, since that request never came from Meteor's sign-in (which always sends one).
  if (service === 'microsoft' && !q.code && !q.state && typeof q.error === 'string' && q.error) return '/schools?problem=microsoft'
  if (q.code) return null
  const problem = schoolSignInProblem(service, q)
  return problem ? `/schools?problem=${problem}` : null
}

/** The /schools page's ?problem= and ?approved=, read safely. */
export function readSchoolsPage(search = '') {
  const params = new URLSearchParams(String(search || '').replace(/^\?/, ''))
  const problem = params.get('problem')
  const approved = params.get('approved')
  return {
    problem: SCHOOL_PROBLEMS.includes(problem) ? problem : null,
    approved: approved === 'microsoft' ? 'microsoft' : null,
  }
}

/** What a school's administrator is asked to approve: what sign-in asks for, whatever else the app lists. */
export const SCHOOL_CONSENT_SCOPES = 'openid email profile'

/**
 * Microsoft's admin-consent address for this server's app: a Microsoft 365 admin opens it, signs in,
 * and approves Slatebox for the whole school. Null without a valid client id. The v2 address, with its
 * scopes named: the administrator is asked for those and no other. (The older one, /adminconsent with no
 * v2.0, asks for everything the app lists; learn.microsoft.com/entra/identity-platform/v2-admin-consent,
 * read 2026-12-22.)
 */
export function microsoftAdminConsentUrl({ clientId, origin } = {}) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(clientId || ''))) return null
  let base
  try {
    base = new URL(String(origin || ''))
  } catch {
    return null
  }
  const params = new URLSearchParams({ client_id: clientId, scope: SCHOOL_CONSENT_SCOPES, redirect_uri: `${base.origin}/_oauth/microsoft` })
  return `https://login.microsoftonline.com/organizations/v2.0/adminconsent?${params.toString()}`
}

const GOOGLE_ID = /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/

// Slatebox Cloud's file store (pictures and files on slates); a self-hosted server keeps its own.
const CLOUD_APP = 'app.slatebox.com'
const CLOUD_FILES = 'files.slatebox.com'

/**
 * The hosts a school network or web filter must allow for this server: its own address, its live
 * editing relay (public wsUrl), Cloud's file store, video calls (public dailyBaseUrl), and the sign-in
 * and Classroom hosts. Each row: { host, why }.
 */
export function allowlistFor({ origin, wsUrl = '', videoUrl = '' } = {}) {
  const host = (value) => {
    try { return new URL(String(value)).host } catch { return '' }
  }
  const app = host(origin) || CLOUD_APP
  const relay = host(wsUrl)
  const video = host(videoUrl)
  const rows = [
    { host: app, why: 'Slatebox itself: pages, sign-in and live updates (HTTPS and WebSocket).' },
    relay && relay !== app && { host: relay, why: 'Live editing together (WebSocket).' },
    app === CLOUD_APP && { host: CLOUD_FILES, why: 'Pictures and files on slates.' },
    video && { host: video, why: 'Video calls (huddles), only when someone starts one.' },
    { host: 'accounts.google.com', why: 'Continue with Google.' },
    { host: 'login.microsoftonline.com', why: 'Continue with Microsoft.' },
    { host: 'classroom.google.com', why: 'Share to Classroom.' },
  ].filter(Boolean)
  return rows
}

/** The words of each school screen: a title, what happened, and what to do. */
export const SCHOOL_WORDS = Object.freeze({
  google: Object.freeze({
    title: 'Your school needs to approve Slatebox',
    what: 'Google stopped the sign-in because your school has not approved Slatebox yet. Schools must approve each app before students under 18 can use their school Google account with it.',
    todo: 'Send the message below to your school\'s IT team or Google Workspace admin. Once they approve Slatebox, sign in again.',
  }),
  microsoft: Object.freeze({
    title: 'Your school\'s Microsoft admin needs to approve Slatebox',
    what: 'Microsoft said Slatebox needs admin approval. Your school lets only apps its admin has approved use school Microsoft accounts.',
    todo: 'Send the message below to your school\'s IT team or Microsoft 365 admin. Once they approve Slatebox, sign in again.',
  }),
  approvedMicrosoft: 'Slatebox is approved for your school\'s Microsoft accounts. Teachers and students can now use Continue with Microsoft.',
})

/**
 * The message a teacher or student copies for IT. service: 'google' | 'microsoft'. clientId: this
 * server's OAuth client id for that provider (public), included when known. origin: this server.
 */
export function itMessage(service, { clientId = '', origin = 'https://app.slatebox.com' } = {}) {
  let site
  try { site = new URL(String(origin)).origin } catch { site = 'https://app.slatebox.com' }
  const page = `${site}/schools`
  if (service === 'google') {
    const id = GOOGLE_ID.test(String(clientId || '')) ? clientId : ''
    return [
      'Hello,',
      '',
      'I tried to sign in to Slatebox (a whiteboard for classes) with my school Google account, and Google said our school has not approved it yet (access_not_configured).',
      '',
      'To approve it in the Google Admin console:',
      '1. Go to Security > Access and data control > API controls > Manage Third-Party App Access.',
      `2. Click Configure new app and search for ${id ? `this OAuth client ID: ${id}` : 'Slatebox'}.`,
      '3. Choose the organizational units or groups for teachers and students.',
      '4. Set access to Trusted (or Specific Google data) and click Finish.',
      '',
      `Slatebox asks Google for name, email address and profile picture only (openid, email, profile). The sites to allow and Slatebox's student privacy terms are at ${page}.`,
      '',
      'Thank you!',
    ].join('\n')
  }
  if (service === 'microsoft') {
    const consent = microsoftAdminConsentUrl({ clientId, origin: site })
    return [
      'Hello,',
      '',
      'I tried to sign in to Slatebox (a whiteboard for classes) with my school Microsoft account, and Microsoft said it needs admin approval.',
      '',
      'To approve it for our school:',
      // Never "Grant admin consent" in Entra: it approves everything the app lists, not only sign-in.
      ...(consent ? [`1. Open this link as a Microsoft 365 admin and click Accept: ${consent}`, `2. Or sign in at ${site} with Continue with Microsoft as a Microsoft 365 admin and tick "Consent on behalf of your organization".`]
        : [`1. Sign in at ${site} with Continue with Microsoft as a Microsoft 365 admin and tick "Consent on behalf of your organization".`]),
      '',
      `Slatebox asks Microsoft for name, email address and profile only (openid, email, profile). The sites to allow and Slatebox's student privacy terms are at ${page}.`,
      '',
      'Thank you!',
    ].join('\n')
  }
  return ''
}

// ---------- The Integrations page's Education category ----------

/**
 * The Education tiles: only what works on this server today, each with a real action. signIn: the
 * sign-in services set up here ('google', 'microsoft'); google: the Google Drive and Docs tile is on
 * this server (Integrations page, google.enabled and configured); classroom: Google Classroom is set up
 * here for this person (classroom.status available: server/classroom). Share to Classroom needs nothing
 * set up. Each tile: { id, name, logoCard, job, keywords, action }.
 * action.kind 'href' (an address in the app) or 'tile' (opens that tile's sheet).
 */
export function educationTiles({ signIn = [], google = false, classroom = false } = {}) {
  const on = new Set(Array.isArray(signIn) ? signIn : [])
  const tiles = []
  if (on.has('google')) {
    tiles.push({
      id: 'edu:google-signin', name: 'Google sign-in for schools', logoCard: 'googledrive',
      job: `Teachers and students sign in with their school Google account. Asks for ${PROVIDERS.google.scopes.join(', ')} only.`,
      keywords: ['google', 'workspace for education', 'school', 'students', 'sign in'],
      action: { label: 'How schools approve it', kind: 'href', href: '/schools#google' },
    })
  }
  if (on.has('microsoft')) {
    tiles.push({
      id: 'edu:microsoft-signin', name: 'Microsoft sign-in for schools', logoCard: 'microsoft',
      job: `Teachers and students sign in with their school Microsoft account. Asks for ${PROVIDERS.microsoft.scopes.join(', ')} only.`,
      keywords: ['microsoft', 'office 365', 'entra', 'school', 'students', 'sign in'],
      action: { label: 'How schools approve it', kind: 'href', href: '/schools#microsoft' },
    })
  }
  tiles.push({
    id: 'edu:classroom', name: 'Share to Google Classroom', logoCard: null,
    job: 'Post a slate\'s link to a class from its Share dialog. No sign-in to connect.',
    keywords: ['google classroom', 'class', 'assignment', 'students', 'share'],
    action: { label: 'How to share', kind: 'href', href: '/schools#classroom' },
  })
  if (classroom) {
    tiles.push({
      id: 'edu:google-classroom', name: 'Google Classroom', logoCard: null,
      job: 'See your classes and post slates and Learn courses to them as assignments. Google asks once per job.',
      keywords: ['google classroom', 'class', 'roster', 'assignment', 'grades', 'coursework'],
      action: { label: 'Open', kind: 'href', href: '/classroom' },
    })
  }
  if (google) {
    tiles.push({
      id: 'edu:google-drive', name: 'Google Drive, Docs and Slides', logoCard: 'googledrive',
      job: 'Save slates to Drive, export to Docs and Slides, and bring a Doc in. Only files you pick or Slatebox made.',
      keywords: ['drive', 'docs', 'slides', 'school'],
      action: { label: 'Open', kind: 'tile', tile: 'google' },
    })
  }
  return tiles
}
