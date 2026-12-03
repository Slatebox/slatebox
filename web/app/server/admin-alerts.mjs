/* eslint-disable no-await-in-loop, no-restricted-syntax */
// Alerts for this server's administrators: a notification in the bell for each of them (and the
// metering alert email, server/metering/meteor.js sendAlert). No Meteor import (unit-tested in
// scripts/admin-alerts.test.mjs).
//
// An alert is plain text, or { key, text, details, url }:
// - text    the headline, in plain words (no raw ids: those go in details)
// - details the ids and the rest, shown small under the headline
// - url     the app page that deals with it (a path, such as '/admin#unlinked-subscriptions')
// - key     what makes two alerts the same one (such as 'unlinked:pro:sub_123'). The same key within a
//           day bumps the one notification it already raised (newest text, moved to the top, a
//           count of how many times) instead of adding another; an admin who has read it is not
//           shown it as unread again until a day has passed since it was first raised.
import { createHash } from 'node:crypto'

export const ALERT_WINDOW_MS = 86_400_000

const clip = (value, max) => (typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null)

/** An alert in one shape: { text, key, details, url } (null where absent). Throws on no text. */
export function alertOf(input) {
  let given = input && typeof input === 'object' ? input : {}
  if (typeof input === 'string') given = { text: input }
  const text = clip(given.text, 500)
  if (!text) throw new Error('alertOf: an alert needs text')
  const url = typeof given.url === 'string' && given.url.startsWith('/') && !given.url.startsWith('//') ? given.url : null
  return { text, key: clip(given.key, 200), details: clip(given.details, 1000), url }
}

/** The one notification a keyed alert keeps per administrator: a fixed id, so two raised at once meet. */
export function alertMessageId(key, userId) {
  return `alert-${createHash('sha256').update(String(key)).digest('hex').slice(0, 24)}-${userId}`
}

/** The notification an alert makes for one administrator (messageTypes.system, the bell's list). */
export function alertMessage(alert, userId, now, { system = 'system', link = 'link' } = {}) {
  return {
    timestamp: now,
    userId,
    text: alert.text,
    read: false,
    priority: 10,
    type: system,
    ...(alert.details && { details: alert.details }),
    ...(alert.url && { action: { type: link, url: alert.url } }),
    ...(alert.key && { alertKey: alert.key }),
  }
}

function withoutId(doc) {
  const { _id, ...rest } = doc
  return rest
}

/**
 * Raises a keyed alert's notification in `messages` (a raw collection: updateOne/insertOne).
 * → 'new' (first time in the window: unread, count 1) | 'repeat' (bumped: newest words, moved to the
 * top, count + 1, read state kept).
 */
export async function raiseKeyed(messages, doc, now, windowMs = ALERT_WINDOW_MS) {
  const { _id } = doc
  const since = now - windowMs
  // seen before, but not within the window: it starts over as a new unread notification
  const fresh = { ...doc, details: doc.details ?? null, firstAt: now, repeats: 1, read: false }
  const restarted = await messages.updateOne({ _id, firstAt: { $lt: since } }, { $set: withoutId(fresh) })
  if (restarted.modifiedCount) return 'new'
  const bump = {
    $set: { text: doc.text, timestamp: now, details: doc.details ?? null, ...(doc.action && { action: doc.action }) },
    $inc: { repeats: 1 },
    $setOnInsert: { userId: doc.userId, type: doc.type, priority: doc.priority, read: false, firstAt: now, alertKey: doc.alertKey },
  }
  try {
    const out = await messages.updateOne({ _id }, bump, { upsert: true })
    return out.upsertedCount ? 'new' : 'repeat'
  } catch (error) {
    // two raised at the same moment both tried to make it: the second one bumps the first
    if (error?.code !== 11000) throw error
    await messages.updateOne({ _id }, { $set: bump.$set, $inc: bump.$inc })
    return 'repeat'
  }
}

/**
 * Raises one alert for every administrator. io: { admins() → [userId], messages (raw collection),
 * insertId() → string, kinds? { system, link }, firstInWindow?(key, now, windowMs) → boolean }.
 * → { alert, fresh } fresh: true when at least one administrator got it as new (send the email then,
 * never for a repeat within the window). With no administrator to hold the notification, a keyed
 * alert asks io.firstInWindow instead.
 */
export async function deliverAlert(io, input, now, windowMs = ALERT_WINDOW_MS) {
  const alert = alertOf(input)
  const admins = await io.admins()
  let fresh = false
  for (const userId of admins) {
    const doc = alertMessage(alert, userId, now, io.kinds)
    if (!alert.key) {
      await io.messages.insertOne({ _id: io.insertId(), ...doc })
      fresh = true
    } else if (await raiseKeyed(io.messages, { _id: alertMessageId(alert.key, userId), ...doc }, now, windowMs) === 'new') {
      fresh = true
    }
  }
  if (!admins.length) fresh = !alert.key || (io.firstInWindow ? await io.firstInWindow(alert.key, now, windowMs) : true)
  return { alert, fresh }
}
