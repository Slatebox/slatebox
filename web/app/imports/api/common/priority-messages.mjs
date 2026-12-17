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
