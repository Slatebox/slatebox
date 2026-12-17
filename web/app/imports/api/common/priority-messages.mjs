// Priority messages: a system message with priority 10 or more and a title opens a dialog for its
// person (MessageListener.jsx, PriorityMessageDialog.jsx) once, and is marked read when they close
// it. Everything else (mentions, library notices, admin alerts: no title) stays in the bell only.
// Made by an administrator (messages.sendPriority) and by the app itself ("Email verified").
// No Meteor import (unit-tested in scripts/priority-messages.test.mjs).

export const PRIORITY_DIALOG = 10
export const TITLE_MAX = 120
export const TEXT_MAX = 1000
// An unread priority message older than this stays in the bell: a dialog about something long past
// (an email verified weeks ago) would only confuse.
export const DIALOG_FRESH_MS = 7 * 86_400_000

const inApp = (url) => typeof url === 'string' && url.startsWith('/') && !url.startsWith('//') && !/[\s\\]/.test(url)
const words = (value, max) => (typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : '')

/** The client's query for a person's unread priority messages (the rest is decided by opensDialog). */
export function priorityQuery(userId, system = 'system') {
  return { userId, type: system, read: false, priority: { $gte: PRIORITY_DIALOG } }
}

/** True when this message opens a dialog: unread, priority 10+, a title, raised within DIALOG_FRESH_MS. */
export function opensDialog(message, now) {
  return Boolean(message &&
    message.read === false &&
    Number(message.priority) >= PRIORITY_DIALOG &&
    words(message.title, TITLE_MAX) &&
    Number.isFinite(message.timestamp) &&
    now - message.timestamp <= DIALOG_FRESH_MS)
}

/** The oldest message that opens a dialog and was not closed in this page already (shown: Set of ids). */
export function nextPriorityMessage(messages, shown, now) {
  const open = (Array.isArray(messages) ? messages : [])
    .filter((m) => opensDialog(m, now) && !shown?.has(m._id))
    .sort((a, b) => a.timestamp - b.timestamp)
  return open[0] || null
}

/** What the dialog shows: { title, text, url } (url: a page of the app, or null). */
export function priorityDialog(message) {
  const url = message?.action?.type === 'link' ? message.action.url : message?.onOK
  return {
    title: words(message?.title, TITLE_MAX),
    text: words(message?.text, TEXT_MAX),
    url: inApp(url) ? url : null,
  }
}

/**
 * The message an administrator sends one person: { title, text, url? } checked and clipped.
 * Throws an Error whose message says what is missing.
 */
export function priorityMessageOf(input, userId, now, { system = 'system', link = 'link', by = null } = {}) {
  const title = words(input?.title, TITLE_MAX)
  const text = words(input?.text, TEXT_MAX)
  if (!title) throw new Error('A priority message needs a title.')
  if (!text) throw new Error('A priority message needs words.')
  if (input?.url != null && input.url !== '' && !inApp(input.url)) throw new Error('The link must be a page of this app, such as /slates.')
  return {
    timestamp: now,
    userId,
    title,
    text,
    read: false,
    priority: PRIORITY_DIALOG,
    type: system,
    ...(inApp(input?.url) && { action: { type: link, url: input.url } }),
    ...(by && { sentBy: by }),
  }
}

// ---------------------------------------------------------------- Admin › Messages (pages/admin/Messages.jsx)
// An administrator sends one priority message to an audience: everyone with an account here, the members of one
// team, or one person (account id or email). The server writes one message per recipient, all carrying the send's
// id (sendId), and one audit row per send; the sent list counts how many of them are read.

export const AUDIENCES = Object.freeze(['everyone', 'team', 'person'])
export const AUDIENCE_ID_MAX = 200

/** The audience an administrator picked: { kind, id? } checked. Throws an Error that says what is wrong. */
export function audienceOf(input) {
  const kind = input?.kind
  if (!AUDIENCES.includes(kind)) throw new Error('Choose who gets it: everyone, a team, or one person.')
  if (kind === 'everyone') return { kind }
  const id = typeof input?.id === 'string' ? input.id.trim() : ''
  if (!id) throw new Error(kind === 'team' ? 'Enter the team id.' : 'Enter the person\'s account id or email.')
  if (id.length > AUDIENCE_ID_MAX || /\s/.test(id)) throw new Error(kind === 'team' ? 'That is not a team id.' : 'That is not an account id or email.')
  return { kind, id }
}

/** What the confirm step and the sent list say about an audience: "Everyone", "Team Acme", "ada@example.com". */
export function audienceLabel(audience, name = '') {
  if (audience?.kind === 'everyone') return 'Everyone'
  if (audience?.kind === 'team') return `Team ${name || audience.id}`
  return name || audience?.id || 'One person'
}

/** "1 person" / "1,234 people". */
export const peopleCount = (n) => `${Number(n || 0).toLocaleString('en-US')} ${n === 1 ? 'person' : 'people'}`

/** One row of the sent list from its audit row and its counts: what the page shows. */
export function sentRow(audit, { read = 0 } = {}) {
  const recipients = Number(audit?.recipients ?? 1) || 0
  return {
    id: audit?.sendId || audit?.messageId || audit?._id,
    title: audit?.title || '',
    audience: audit?.label || (audit?.to ? audit.to : 'One person'),
    sentAt: Number(audit?.created) || null,
    recipients,
    read: Math.min(Number(read) || 0, recipients),
    stopped: audit?.stopped === true,
  }
}
