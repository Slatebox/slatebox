import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ALERT_WINDOW_MS, alertMessageId, alertOf, deliverAlert, raiseKeyed } from '../web/app/server/admin-alerts.mjs'

// Admin alerts in the bell (owner 2026-12-02, screenshot 267: 14 unread alerts, the same subscription
// several times within seconds, and "Mark all as read" off screen at the bottom of the list).
// The same alert key within a day bumps one notification; the header always shows Mark all as read.

const NOW = Date.UTC(2026, 11, 2, 12)
const read = path => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')

// An in-memory messages collection with the operators admin-alerts.mjs uses ($set, $inc,
// $setOnInsert, $lt on a field, upsert) and Mongo's duplicate-key error on a second insert of an _id.
function memoryMessages({ raceOnce = false } = {}) {
  const docs = new Map()
  let race = raceOnce
  const matches = (doc, filter) => Object.entries(filter).every(([field, want]) => {
    if (want && typeof want === 'object' && '$lt' in want) return typeof doc[field] === 'number' && doc[field] < want.$lt
    return doc[field] === want
  })
  const apply = (doc, modifier, inserting) => {
    Object.assign(doc, modifier.$set || {})
    for (const [field, by] of Object.entries(modifier.$inc || {})) doc[field] = (doc[field] || 0) + by
    if (inserting) Object.assign(doc, modifier.$setOnInsert || {})
  }
  return {
    docs,
    async insertOne(doc) {
      if (docs.has(doc._id)) throw Object.assign(new Error('E11000'), { code: 11000 })
      docs.set(doc._id, structuredClone(doc))
    },
    async updateOne(filter, modifier, { upsert = false } = {}) {
      const doc = docs.get(filter._id)
      if (doc && matches(doc, filter)) {
        apply(doc, modifier, false)
        return { modifiedCount: 1, upsertedCount: 0 }
      }
      if (!doc && upsert) {
        if (race) {
          // another server made it a moment before this upsert: Mongo answers with a duplicate key
          race = false
          const other = { _id: filter._id }
          apply(other, modifier, true)
          docs.set(filter._id, other)
          throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 })
        }
        const made = { _id: filter._id }
        apply(made, modifier, true)
        docs.set(filter._id, made)
        return { modifiedCount: 0, upsertedCount: 1 }
      }
      return { modifiedCount: 0, upsertedCount: 0 }
    },
  }
}

function io({ admins = ['admin1', 'admin2'], messages = memoryMessages(), mail = [] } = {}) {
  let n = 0
  return {
    admins: async () => admins,
    messages,
    insertId: () => 'm' + (++n),
    kinds: { system: 'system', link: 'link' },
    async firstInWindow(key) { mail.push(key); return mail.filter(k => k === key).length === 1 },
  }
}

const orphan = (sub = 'sub_1') => ({
  key: `unlinked:business:${sub}`,
  text: 'A paid Slatebox Business subscription is not linked to any team.',
  details: `Subscription ${sub} · customer cus_9`,
  url: '/admin#unlinked-subscriptions',
})

test('alertOf: plain text stays as it was; an object keeps key, details and an app path only', () => {
  assert.deepEqual(alertOf('Half of this month\'s shared budget is spent.'), { text: 'Half of this month\'s shared budget is spent.', key: null, details: null, url: null })
  assert.deepEqual(alertOf(orphan()), { ...orphan() })
  assert.equal(alertOf({ text: 'x', url: 'https://evil.example/' }).url, null, 'never a link off the app')
  assert.equal(alertOf({ text: 'x', url: '//evil.example/' }).url, null)
  assert.throws(() => alertOf({ key: 'k' }), /needs text/)
  assert.throws(() => alertOf(''), /needs text/)
})

test('the same key three times within seconds: one notification per admin, bumped, emailed once', async () => {
  const world = io()
  const first = await deliverAlert(world, orphan(), NOW)
  const second = await deliverAlert(world, orphan(), NOW + 2000)
  const third = await deliverAlert(world, { ...orphan(), details: 'Subscription sub_1 · status past_due' }, NOW + 4000)
  assert.equal(first.fresh, true)
  assert.equal(second.fresh, false, 'a repeat within the window is not emailed again')
  assert.equal(third.fresh, false)
  assert.equal(world.messages.docs.size, 2, 'one notification for each of the two admins, not six')
  const mine = world.messages.docs.get(alertMessageId(orphan().key, 'admin1'))
  assert.equal(mine.userId, 'admin1')
  assert.equal(mine.type, 'system')
  assert.equal(mine.repeats, 3)
  assert.equal(mine.timestamp, NOW + 4000, 'moved to the top')
  assert.equal(mine.firstAt, NOW)
  assert.equal(mine.details, 'Subscription sub_1 · status past_due', 'the newest details')
  assert.deepEqual(mine.action, { type: 'link', url: '/admin#unlinked-subscriptions' })
  assert.equal(mine.read, false)
})

test('a repeat keeps the read state; a day later the same key is a new unread notification', async () => {
  const world = io({ admins: ['admin1'] })
  await deliverAlert(world, orphan(), NOW)
  const id = alertMessageId(orphan().key, 'admin1')
  world.messages.docs.get(id).read = true
  const again = await deliverAlert(world, orphan(), NOW + 3_600_000)
  assert.equal(again.fresh, false)
  assert.equal(world.messages.docs.get(id).read, true, 'read stays read within the day')
  assert.equal(world.messages.docs.get(id).repeats, 2)
  const later = await deliverAlert(world, orphan(), NOW + ALERT_WINDOW_MS + 1)
  assert.equal(later.fresh, true, 'emailed again after a day')
  const doc = world.messages.docs.get(id)
  assert.equal(doc.read, false)
  assert.equal(doc.repeats, 1)
  assert.equal(doc.firstAt, NOW + ALERT_WINDOW_MS + 1)
  assert.equal(world.messages.docs.size, 1)
})

test('different subscriptions are different notifications', async () => {
  const world = io({ admins: ['admin1'] })
  await deliverAlert(world, orphan('sub_1'), NOW)
  await deliverAlert(world, orphan('sub_2'), NOW)
  assert.equal(world.messages.docs.size, 2)
})

test('two raised at the same moment on two servers meet in one notification', async () => {
  const messages = memoryMessages({ raceOnce: true })
  const id = alertMessageId('k', 'admin1')
  const out = await raiseKeyed(messages, { _id: id, userId: 'admin1', type: 'system', priority: 10, text: 't', alertKey: 'k' }, NOW)
  assert.equal(out, 'repeat')
  assert.equal(messages.docs.size, 1)
  assert.equal(messages.docs.get(id).repeats, 2)
})

test('an alert with no key is a new notification each time, as before', async () => {
  const world = io({ admins: ['admin1'] })
  await deliverAlert(world, 'Today\'s free spend reached the daily ceiling.', NOW)
  const again = await deliverAlert(world, 'Today\'s free spend reached the daily ceiling.', NOW + 1)
  assert.equal(again.fresh, true)
  assert.equal(world.messages.docs.size, 2)
})

test('no administrator: a keyed alert is emailed once per window, an unkeyed one every time', async () => {
  const mail = []
  const world = io({ admins: [], mail })
  assert.equal((await deliverAlert(world, orphan(), NOW)).fresh, true)
  assert.equal((await deliverAlert(world, orphan(), NOW + 1)).fresh, false)
  assert.equal((await deliverAlert(world, 'plain', NOW)).fresh, true)
})

test('sendAlert goes through deliverAlert and emails only a fresh alert, with its details and link', () => {
  const meter = read('server/metering/meteor.js')
  const body = meter.slice(meter.indexOf('async function sendAlert'), meter.indexOf('export const alert ='))
  assert.match(body, /deliverAlert\(alertIo, input, now\)/)
  assert.match(body, /if \(!fresh\) return/)
  assert.match(body, /details: alert\.details/)
  assert.match(body, /alert\.url \|\| '\/admin'/)
  // through the Meteor collection, so an open bell updates at once
  assert.match(meter, /Messages\.upsertAsync\(filter, modifier\)/)
})

// ---------- the bell ----------

test('the bell: Mark all as read sits in the header beside the unread count, before the list, and stays in view', () => {
  const source = read('imports/ui/components/MessagesMenu.jsx')
  const header = source.indexOf('data-notifications-header')
  const button = source.indexOf('data-mark-all-read')
  const list = source.indexOf('component="ul"', header)
  assert.ok(header > 0 && button > header && list > button, 'header, then the button, then the list')
  assert.equal((source.match(/>\s*Mark all as read\s*</g) || []).length, 1, 'one Mark all as read button, not another at the bottom')
  assert.ok(source.indexOf('unread</Typography>', header) < button, 'beside the unread count')
  // only the list scrolls: the paper does not, so the header cannot scroll away
  assert.match(source, /overflow: 'hidden'/)
  assert.match(source, /overflowY: 'auto'/)
  // a 320px phone: the header wraps (the button moves under the count) instead of clipping the button
  const headerBox = source.slice(header, source.indexOf('>', header))
  assert.match(headerBox, /flexWrap: 'wrap'/)
  // keyboard: a real button; focus goes to the heading once it is gone, and a status line says so
  assert.match(source, /<Button size="small" onClick=\{markAllRead\}/)
  assert.match(source, /ref=\{heading\} tabIndex=\{-1\}/)
  assert.match(source, /heading\.current\?\.focus\(\)/)
  assert.match(source, /role="status" aria-live="polite"/)
  // one server write, not one per message from the browser
  assert.match(source, /Meteor\.callAsync\(CONSTANTS\.methods\.messages\.markAllRead\)/)
  // an alert's ids show small under its plain headline
  assert.match(source, /data-message-details/)
})

test('messages.markAllRead marks only the caller\'s own unread notifications, through the Meteor collection', () => {
  const source = read('server/methods/messages.js')
  const body = source.slice(source.indexOf('method[CONSTANTS.methods.messages.markAllRead]'))
  assert.match(body, /if \(!this\.userId\) throw/)
  assert.match(body, /\{ userId: this\.userId, type: CONSTANTS\.messageTypes\.system, read: false \}/)
  assert.match(body, /Messages\.updateAsync\(/)
  assert.match(body, /\{ multi: true \}/)
  assert.match(read('imports/api/common/constants.js'), /markAllRead: 'messages\.markAllRead'/)
})

test('messageNote: the details, and how often it was raised, under the headline', async () => {
  // MessagesMenu.jsx is JSX; its pure helper is checked by its source (the bundle builds it)
  const source = read('imports/ui/components/MessagesMenu.jsx')
  assert.match(source, /export function messageNote\(message\)/)
  assert.match(source, /Raised \$\{message\.repeats\} times since/)
})
