// Send feedback: one text box, in every Slatebox (Slatebox Cloud and every self-hosted install).
// Pure, so the dialog, the Ask Slatebox route, the server (server/feedback) and the tests read the
// same rules.
//
// Where it goes:
//   Slatebox Cloud           to the Slatebox team's private queue (Admin > Feedback on Cloud)
//   a self-hosted install    to this install's admin (Admin > Feedback here), or, only when the person
//                            picks "Send to Slatebox", to the Slatebox team at Slatebox Cloud. The
//                            install's admin can turn sending to Slatebox off.
// Nothing is posted anywhere automatically. A screenshot of the slate goes only when the person
// ticks "Attach a picture of this slate", and contact details only when they tick "OK to contact me".
//
// The text rules come from the site's contact form (slatebox-home functions/contact.ts): oneLine,
// bodyText and countLinks, ported here.

export const KINDS = Object.freeze(['idea', 'problem', 'question'])
export const KIND_LABELS = Object.freeze({ idea: 'Idea', problem: 'Problem', question: 'Question' })
export const STATUSES = Object.freeze(['new', 'planned', 'done', 'wont'])
export const STATUS_LABELS = Object.freeze({ new: 'New', planned: 'Planned', done: 'Done', wont: "Won't do" })
// cloud: sent on Slatebox Cloud; selfhost: sent to Slatebox from a self-hosted install; local: sent to
// a self-hosted install's own admin.
export const SOURCES = Object.freeze(['cloud', 'selfhost', 'local'])
export const SOURCE_LABELS = Object.freeze({ cloud: 'Slatebox Cloud', selfhost: 'A self-hosted install', local: 'This server' })
export const PAGES = Object.freeze(['canvas', 'home', 'admin', 'other'])
export const VIAS = Object.freeze(['app', 'chat', 'agent'])
export const DESTINATIONS = Object.freeze(['slatebox', 'admin'])

export const LIMITS = Object.freeze({
  text: 4000,
  email: 254,
  tags: 8,
  tag: 32,
  // the screenshot's bytes (a JPEG), before base64
  shotBytes: 1_000_000,
  links: 5,
  reply: 4000,
  browser: 80,
  // the request body the intake and the action take: 1.5 MB (the screenshot as base64 is about 1.34 MB),
  // in whole kilobytes, the form every bodyLimit is written in (instance/describe.mjs reads it)
  body: '1536kb',
  bodyBytes: 1_572_864,
})

export const INTAKE_PATH = '/api/v1/feedback-intake'
// Nothing leaves a self-hosted server unless a person sends it there, in the app.
export const AGENT_ADMIN_ONLY = 'On a self-hosted server an agent sends feedback to the admin only. To send it to Slatebox, use Send feedback in the app.'
export const CENTRAL_ORIGIN = 'https://app.slatebox.com'
export const INTAKE_VERSION = 1

// How long it is kept: items 24 months, screenshots 12 (deleted sooner on request).
export const RETENTION_MONTHS = 24
export const SHOT_RETENTION_MONTHS = 12
const DAY = 86_400_000
export const RETENTION_MS = RETENTION_MONTHS * 30.4375 * DAY
export const SHOT_RETENTION_MS = SHOT_RETENTION_MONTHS * 30.4375 * DAY

// The words the dialog and the admin page use (one place, so the tests read them).
export const FEEDBACK_WORDS = Object.freeze({
  title: 'Send feedback',
  placeholder: 'An idea, a problem, or a question. What would make Slatebox better for you?',
  toSlatebox: 'Send to Slatebox',
  toAdmin: 'Send to my admin',
  selfHostLine: 'This goes to the Slatebox team, not your admin.',
  shot: 'Attach a picture of this slate',
  contact: 'OK to contact me',
  unreachable: "Couldn't reach Slatebox. Send it to your admin instead?",
  thanks: 'Thanks. Your feedback was sent.',
  thanksSlatebox: 'Thanks. Sent to the Slatebox team.',
  thanksAdmin: 'Thanks. Sent to your admin.',
  thanksKept: 'Saved in Admin > Feedback on this server.',
  adminLine: 'Send to my admin: it stays on this server, in Admin > Feedback.',
  keepHere: 'Keep it here',
  shotGoes: 'The picture goes too.',
  installGoes: "This server's install id goes with it, because this install is registered with Slatebox.",
  notFeedback: 'No, do it on the slate',
})

// ------------------------------------------------------------------ text rules

/** One line: control characters and line breaks become spaces. */
// eslint-disable-next-line no-control-regex -- control characters are what this removes
export const oneLine = (value) => String(value ?? '').replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim()
/** Body text keeps its line breaks and tabs, and nothing else below space. */
// eslint-disable-next-line no-control-regex -- control characters are what this removes
export const bodyText = (value) => String(value ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim()
export const countLinks = (text) => (String(text ?? '').match(/(?:\bhttps?:\/\/|(?<![\w/.])www\.)[^\s<>"]+/gi) ?? []).length
const EMAIL = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/
export const isEmail = (value) => typeof value === 'string' && value.length <= LIMITS.email && EMAIL.test(value)
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/

/** The bytes a base64 string stands for. */
export const base64Bytes = (data) => {
  const text = String(data || '')
  const pad = text.endsWith('==') ? 2 : text.endsWith('=') ? 1 : 0
  return Math.floor((text.length * 3) / 4) - pad
}

/** A tag as the queue keeps it: lower case, one line, at most LIMITS.tag characters. */
export const cleanTag = (value) => oneLine(value).toLowerCase().replace(/[^a-z0-9 _.-]/g, '').trim().slice(0, LIMITS.tag)
export function cleanTags(list) {
  const out = []
  for (const tag of Array.isArray(list) ? list : []) {
    const clean = cleanTag(tag)
    if (clean && !out.includes(clean)) out.push(clean)
  }
  return out.slice(0, LIMITS.tags)
}

/**
 * What a person sent, checked. body: { text, kind?, email?, screenshot?: { type, data }, page?, browser? }.
 * → { ok: true, value: { text, kind, email, screenshot, page, browser } } or { ok: false, fields: { name: why } }.
 */
export function validateFeedback(body) {
  const fields = {}
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, fields: { body: 'Send the fields as one JSON object.' } }
  const text = typeof body.text === 'string' ? bodyText(body.text) : ''
  if (!text) fields.text = 'Write what you would like to tell us.'
  else if (text.length > LIMITS.text) fields.text = `Use at most ${LIMITS.text} characters.`
  else if (countLinks(text) > LIMITS.links) fields.text = `Use at most ${LIMITS.links} links.`
  const kind = body.kind === undefined || body.kind === null ? null : body.kind
  if (kind !== null && !KINDS.includes(kind)) fields.kind = `Pick one of ${KINDS.join(', ')}, or none.`
  let email = null
  if (body.email !== undefined && body.email !== null && body.email !== '') {
    email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    if (!isEmail(email)) fields.email = 'Enter an email address, like you@example.com.'
  }
  let screenshot = null
  if (body.screenshot !== undefined && body.screenshot !== null) {
    const shot = body.screenshot
    if (!shot || typeof shot !== 'object' || shot.type !== 'image/jpeg' || typeof shot.data !== 'string' || !BASE64.test(shot.data))
      fields.screenshot = 'The picture is a JPEG, as base64.'
    else if (base64Bytes(shot.data) > LIMITS.shotBytes) fields.screenshot = 'The picture is larger than 1 MB.'
    else screenshot = { type: 'image/jpeg', data: shot.data }
  }
  const page = PAGES.includes(body.page) ? body.page : 'other'
  const browser = oneLine(body.browser).slice(0, LIMITS.browser) || 'Unknown browser'
  if (Object.keys(fields).length) return { ok: false, fields }
  return { ok: true, value: { text, kind, email, screenshot, page, browser } }
}

// ------------------------------------------------------------------ Ask Slatebox

// Messages that are feedback, said in plain words. Only clear openers: in Ask Slatebox "you" is the agent
// and "it" or "this" is the slate, so "I wish it had more color" or "Feedback: survey results as a mind map"
// is a request for the slate, never feedback. "idea:", "bug:" and a bare "feedback:" count only when no
// drawing follows them ("Idea: a mind map of our launch plan" is a drawing). Whoever is taken for feedback
// by mistake has "No, do it on the slate" on the card, which asks again without this check.
const FOR_THE_SLATE = /\b(?:draw|diagram|mind\s*-?map|map|flow\s*-?chart|flow|board|boards|brainstorm|cluster|clusters|group|groups|sort|chart|lanes?|columns?|kanban|timeline|outline|retro|matrix|swot|table|template|slate|canvas|as\s+(?:a|an)|into)\b/i
const FEEDBACK_PATTERNS = [
  { re: /^(?:send|give|leave|share)\s+(?:some\s+)?feedback\s*:\s*/i, strip: true, kind: null },
  { re: /^feedback\s+(?:for|to)\s+(?:the\s+)?slatebox(?:\s+team)?\s*[:\-–—]?\s*/i, strip: true, kind: null },
  { re: /^feedback\s*:\s*/i, strip: true, kind: null, plain: true },
  { re: /^feature\s+request\s*:\s*/i, strip: true, kind: 'idea' },
  { re: /^bug\s+report\s*:\s*/i, strip: true, kind: 'problem' },
  { re: /^idea\s*:\s*/i, strip: true, kind: 'idea', plain: true },
  { re: /^bug\s*:\s*/i, strip: true, kind: 'problem', plain: true },
  { re: /^report\s+(?:a\s+)?(?:bug|problem)\b\s*[:\-–—]?\s*/i, strip: true, kind: 'problem' },
  { re: /^i\s+wish\s+slatebox\s+(?:could|would|had|did|let|supported|was|were)\b/i, strip: false, kind: 'idea' },
  { re: /^it\s+would\s+be\s+(?:nice|great)\s+if\s+slatebox\b/i, strip: false, kind: 'idea' },
]
// Asking to send feedback, with nothing more said: Send feedback opens, empty.
const ASK_TO_SEND = /^(?:(?:can|could|may)\s+i\s+|i(?:\s+want|\s+would\s+like|'d\s+like|’d\s+like)\s+to\s+|let\s+me\s+|how\s+do\s+i\s+)?(?:send|give|leave|share)\s+(?:you\s+|slatebox\s+)?(?:some\s+)?feedback\s*[.!?]?$|^i(?:\s+have|'ve\s+got|’ve\s+got)\s+(?:some\s+)?feedback(?:\s+for\s+(?:you|slatebox))?\s*[.!?]?$|^feedback\s*[.!?]?$/i

const patternOf = (message) => {
  const words = String(message ?? '').trim()
  if (!words) return null
  if (ASK_TO_SEND.test(words)) return { ask: true, kind: null }
  const pattern = FEEDBACK_PATTERNS.find((each) => each.re.test(words))
  if (!pattern) return null
  if (pattern.plain && FOR_THE_SLATE.test(words.replace(pattern.re, ''))) return null
  return pattern
}

/** Whether a message in Ask Slatebox is feedback for the Slatebox team (no agent call). */
export const isFeedbackRequest = (message) => Boolean(patternOf(message))

/**
 * The feedback a message stands for: { text, kind }, its opener taken off ("feedback:", "bug:"). Asking to
 * send feedback with nothing more ("send feedback", "I have some feedback") is { text: '', kind: null }:
 * the dialog opens, empty.
 */
export function feedbackDraft(message) {
  const words = bodyText(message)
  const pattern = patternOf(words)
  if (!pattern) return { text: words, kind: null }
  if (pattern.ask) return { text: '', kind: null }
  const text = pattern.strip ? words.replace(pattern.re, '').trim() : words
  return { text: text.slice(0, LIMITS.text), kind: pattern.kind }
}

// ------------------------------------------------------------------ the install's proof

/**
 * What a registered self-hosted install signs with its removal token (HMAC-SHA256, base64url):
 * the install id, the time it was sent and the SHA-256 (hex) of the text.
 */
export const proofMessage = (installId, ts, textSha256) => `feedback:${installId}:${ts}:${textSha256}`

// ------------------------------------------------------------------ the weekly digest

const time = (value) => {
  const t = value instanceof Date ? value.getTime() : new Date(value).getTime()
  return Number.isFinite(t) ? t : 0
}
const tally = (rows, pick, keys) => {
  const out = Object.fromEntries(keys.map((key) => [key, 0]))
  for (const row of rows) {
    const key = pick(row)
    out[key] = (out[key] || 0) + 1
  }
  return out
}
export const excerpt = (text, max = 140) => {
  const line = oneLine(text)
  return line.length > max ? `${line.slice(0, max - 1)}…` : line
}

/**
 * Admin > Feedback's weekly card, from the rows of the last two weeks and the open ones:
 * this week against last, this week's counts by kind, status and source, the top tags, and the
 * oldest items still new.
 */
export function weeklyDigest(rows, now = Date.now()) {
  const t = time(now)
  // each item once (the oldest new ones may also be among the last two weeks')
  const ids = new Set()
  const list = (Array.isArray(rows) ? rows : []).filter((row) => row && !(row._id !== undefined && ids.has(row._id)) && (ids.add(row._id), true))
  const week = list.filter((row) => time(row.createdAt) > t - 7 * DAY && time(row.createdAt) <= t)
  const before = list.filter((row) => time(row.createdAt) > t - 14 * DAY && time(row.createdAt) <= t - 7 * DAY)
  const tags = new Map()
  for (const row of week) for (const tag of row.tags || []) tags.set(tag, (tags.get(tag) || 0) + 1)
  const oldestNew = list
    .filter((row) => row.status === 'new')
    .sort((a, b) => time(a.createdAt) - time(b.createdAt))
    .slice(0, 5)
    .map((row) => ({ id: row._id, kind: row.kind || null, excerpt: excerpt(row.text), createdAt: new Date(time(row.createdAt)).toISOString() }))
  return {
    from: new Date(t - 7 * DAY).toISOString(),
    to: new Date(t).toISOString(),
    thisWeek: week.length,
    lastWeek: before.length,
    change: week.length - before.length,
    byKind: tally(week, (row) => row.kind || 'none', [...KINDS, 'none']),
    byStatus: tally(week, (row) => row.status || 'new', STATUSES),
    bySource: tally(week, (row) => row.source || 'cloud', SOURCES),
    topTags: [...tags].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag)).slice(0, 5),
    oldestNew,
  }
}

/** The digest as one sentence for the top of the card. */
export function digestLine(digest) {
  if (!digest) return ''
  const n = digest.thisWeek
  const was = digest.lastWeek
  const what = `${n} ${n === 1 ? 'item' : 'items'} this week`
  if (!n && !was) return 'Nothing new this week or last.'
  return `${what}, ${was} the week before.`
}

/** "Copy for GitHub Discussions": the text and its kind, never who sent it or how to reach them. */
export function discussionText(item) {
  const kind = item?.kind ? KIND_LABELS[item.kind] : 'Feedback'
  return `${kind} from Slatebox feedback\n\n${bodyText(item?.text)}\n`
}
export const DISCUSSIONS_URL = 'https://github.com/Slatebox/slatebox/discussions/new?category=ideas'
