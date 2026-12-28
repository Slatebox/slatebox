// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Outbound webhooks: what a recipe did, sent to the addresses its owner (or a project manager)
// added, signed (sign.mjs), at least once.
//   emit(event)     one delivery per matching hook (the instance's own, and the project's), written
//                   at once; nothing is sent while the run waits
//   deliverDue()    the delivery worker: each due delivery is taken with a lease, POSTed through the
//                   same guarded fetch outside agents use (https, public addresses only, 10 s, a
//                   64 KB body), and marked delivered on a 2xx; otherwise tried again at 1 m, 5 m,
//                   30 m, 2 h, 6 h and 24 h, then dead. A hook that fails 8 times in a row is turned
//                   off and its owner told. A 410 Gone is the receiver saying the subscription is over
//                   (REST hooks: Zapier answers it for a deleted Zap): the hook is turned off at once
//                   (disabledReason 'gone'), its deliveries are not tried again, and nobody is told.
// Receivers dedupe on Slatebox-Delivery. A delivery body never holds a secret, a token or note text.
import { validate } from '/server/actions/schema.mjs'
import { ENVELOPE_LIMITS, envelope, eventSchema } from '../../../common/recipes/events.mjs'
import { DELIVERY_HEADER, EVENT_HEADER, SIGNATURE_HEADER, liveSecrets, signatureHeader } from './sign.mjs'
import { RETENTION, docOf } from '../store.mjs'

export const DELIVERY_LIMITS = Object.freeze({
  timeoutMs: 10000, bodyBytes: ENVELOPE_LIMITS.bodyBytes, backoffMs: [60e3, 300e3, 1800e3, 7200e3, 21600e3, 86400e3],
  failuresToDisable: 8, leaseMs: 30000, batch: 25, hooksPerScope: 10,
})

export class EventRefused extends Error {
  constructor(message) {
    super(message)
    this.name = 'EventRefused'
    this.code = 'bad_event'
  }
}

const HELD_MS = 10 * 60_000
// how long a delivery waits for its person at most: as long as the run it tells about is kept
const HELD_FOR_MS = RETENTION.runsDays * 86400e3

/**
 * deps: { store, clock, fetch (createMcpFetch), sealer: { open(hookId, sealed) }, randomId, notify(ownerId, message), log,
 *         hookAllowed(hook, instance) → boolean (authority.mjs),
 *         mayTell(hook, instance, run) → boolean: its person may open the slates the recipe is about (sight.mjs),
 *         held(userId, hook) → boolean: what this person has going out waits (their account is under review or turned off, or
 *         they are turned off in the webhook's team), over(hook) → boolean: they have no right to the webhook any more }
 */
// The events that name no slate, and no file of one: what each holds that goes only to who may open the slates. Every other
// event, one added later too, goes only to them (mayTell).
const NAMELESS = Object.freeze({
  'run.started': [], 'run.finished': ['slatesChanged'], 'run.failed': [], 'recipe.paused': [], 'recipe.resumed': [],
  'repo.synced': [], 'repo.sync_held': [], 'repo.sync_failed': [], ping: [],
})

export function createOutbound({ store, clock = Date.now, fetch, sealer, randomId, notify = async () => {}, log = () => {}, limits = DELIVERY_LIMITS, hookAllowed = async () => true, mayTell = async () => true, held = async () => false, over = async () => false }) {
  const { hooks, deliveries } = store
  const newId = randomId || (() => Math.random().toString(36).slice(2, 14))

  /** The outbound hooks this event goes to. */
  async function hooksFor(instance, type) {
    const list = await hooks.find({
      direction: 'outbound', state: 'active',
      $or: [{ 'scope.instanceId': instance._id }, { 'scope.projectId': instance.projectId }],
    }, { limit: limits.hooksPerScope * 2 }).toArray()
    const out = []
    for (const hook of list) {
      if (!(hook.events?.includes('*') || hook.events?.includes(type))) continue
      // a hook whose person lost the right to add it hears nothing more (authority.mjs)
      if (await hookAllowed(hook, instance)) out.push(hook)
    }
    return out
  }

  /**
   * Records an event for delivery. data is checked against the event's schema (common, or the
   * recipe's own events: ids, counts and short codes only). → the deliveries written.
   */
  async function emit({ type, instance, run = null, data = {}, manifest = null, hookId = null }) {
    const schema = eventSchema(type, manifest)
    if (!schema) throw new EventRefused(`The recipe does not send ${type}.`)
    const invalid = validate(schema, data)
    if (invalid) throw new EventRefused(`${type}: ${invalid.message}`)
    // a test ping goes to its one hook, whatever events it listens for
    let targets = hookId ? [await hooks.findOne({ _id: hookId, direction: 'outbound', state: 'active' })].filter(Boolean) : await hooksFor(instance, type)
    if (!targets.length) return []
    // an event is for a hook whose person may open the slates the recipe is about, unless it is known to name none
    const may = hookId ? null : await Promise.all(targets.map((hook) => mayTell(hook, instance, run)))
    const untold = new Set(targets.filter((_, i) => may && !may[i]))
    if (!Object.hasOwn(NAMELESS, type)) targets = targets.filter((hook) => !untold.has(hook))
    if (!targets.length) return []
    const eventId = `evt_${newId()}`
    const at = clock()
    const bodyOf = (told) => {
      const body = JSON.stringify(envelope({ id: eventId, type, at, instance, run, data: told }))
      return Buffer.byteLength(body) > limits.bodyBytes ? JSON.stringify(envelope({ id: eventId, type, at, instance, run, data: { truncated: true } })) : body
    }
    const whole = bodyOf(data)
    const part = targets.some((hook) => untold.has(hook)) ? bodyOf(Object.fromEntries(Object.entries(data).filter(([key]) => !NAMELESS[type].includes(key)))) : null
    const now = new Date(clock())
    const written = []
    for (const hook of targets) {
      const doc = { _id: `${eventId}.${hook._id}`, eventId, hookId: hook._id, ownerId: hook.ownerId, event: type, body: untold.has(hook) ? part : whole, attempt: 0, nextAt: now, state: 'pending', responseCode: null, durationMs: null, leaseUntil: null, created: now }
      await deliveries.insertOne(doc)
      written.push(doc)
    }
    return written
  }

  async function take(now) {
    return docOf(await deliveries.findOneAndUpdate(
      { state: 'pending', nextAt: { $lte: new Date(now) }, $or: [{ leaseUntil: null }, { leaseUntil: { $lt: new Date(now) } }] },
      { $set: { leaseUntil: new Date(now + limits.leaseMs) } },
      { sort: { nextAt: 1 }, returnDocument: 'after' }
    ))
  }

  /** Sends one delivery now. → { ok, status } */
  async function deliver(delivery) {
    const hook = await hooks.findOne({ _id: delivery.hookId })
    const now = clock()
    if (!hook || hook.state !== 'active' || !hook.url) {
      await deliveries.updateOne({ _id: delivery._id }, { $set: { state: 'dead', leaseUntil: null, responseCode: null } })
      return { ok: false, status: null }
    }
    // its person has yet to look at what is on the account, or the account is turned off: the delivery stays, untried, and is
    // looked at again later. The wait is not part of the days a delivery is kept (they count from created); queuedAt keeps
    // when it was written
    if (await held(hook.ownerId, hook)) {
      const queuedAt = delivery.queuedAt || delivery.created
      const waits = queuedAt && now - queuedAt < HELD_FOR_MS && { queuedAt, created: new Date(+delivery.created + HELD_MS) }
      await deliveries.updateOne({ _id: delivery._id }, { $set: { leaseUntil: null, nextAt: new Date(now + HELD_MS), ...waits } })
      return { ok: false, status: null, held: true }
    }
    // (asked after the wait: the right may not have come back with them)
    if (await over(hook)) {
      await deliveries.updateOne({ _id: delivery._id }, { $set: { state: 'dead', leaseUntil: null, responseCode: null } })
      return { ok: false, status: null }
    }
    const secrets = liveSecrets(hook.secrets, now).map((s) => ({ plain: sealer.open(hook._id, s.sealed) })).filter((s) => s.plain)
    const started = clock()
    let status = null
    try {
      if (!secrets.length) throw Object.assign(new Error('no secret'), { code: 'no_secret' })
      const t = Math.floor(now / 1000)
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), limits.timeoutMs)
      try {
        const response = await fetch(hook.url, {
          method: 'POST',
          headers: { 'content-type': 'application/json', [SIGNATURE_HEADER]: signatureHeader(secrets, delivery.body, t), [EVENT_HEADER]: delivery.event, [DELIVERY_HEADER]: delivery._id },
          body: delivery.body,
          signal: controller.signal,
        })
        status = response.status
        await response.body?.cancel?.().catch(() => {})
      } finally {
        clearTimeout(timer)
      }
    } catch (error) {
      log('warn', 'delivery_error', error?.code || 'network')
    }
    const durationMs = Math.max(0, clock() - started)
    const ok = Number.isInteger(status) && status >= 200 && status < 300
    const attempt = (delivery.attempt || 0) + 1
    if (status === 410) {
      await deliveries.updateOne({ _id: delivery._id }, { $set: { state: 'dead', attempt, responseCode: status, durationMs, leaseUntil: null } })
      await hooks.updateOne({ _id: hook._id, state: 'active' }, { $set: { state: 'disabled', disabledAt: new Date(clock()), disabledReason: 'gone', lastDelivery: { at: new Date(clock()), status: 'gone', code: status } } })
      return { ok, status }
    }
    if (ok) {
      await deliveries.updateOne({ _id: delivery._id }, { $set: { state: 'delivered', attempt, responseCode: status, durationMs, leaseUntil: null, deliveredAt: new Date(clock()) } })
      await hooks.updateOne({ _id: hook._id }, { $set: { failures: 0, lastDelivery: { at: new Date(clock()), status: 'delivered', code: status } } })
      return { ok, status }
    }
    const delay = attempt <= limits.backoffMs.length ? limits.backoffMs[attempt - 1] : null
    await deliveries.updateOne({ _id: delivery._id }, {
      $set: delay === null
        ? { state: 'dead', attempt, responseCode: status, durationMs, leaseUntil: null }
        : { state: 'pending', attempt, responseCode: status, durationMs, leaseUntil: null, nextAt: new Date(clock() + delay) },
    })
    const after = docOf(await hooks.findOneAndUpdate({ _id: hook._id }, { $inc: { failures: 1 }, $set: { lastDelivery: { at: new Date(clock()), status: 'failed', code: status } } }, { returnDocument: 'after' }))
    if (after && after.failures >= limits.failuresToDisable && after.state === 'active') {
      await hooks.updateOne({ _id: hook._id }, { $set: { state: 'disabled', disabledAt: new Date(clock()), disabledReason: 'failures' } })
      await notify(hook.ownerId, { code: 'hook_disabled', hookId: hook._id, text: `A recipe webhook to ${hostOf(hook.url)} failed ${limits.failuresToDisable} times in a row and was turned off.` }).catch(() => {})
    }
    return { ok, status }
  }

  /** The delivery worker's pass: up to `batch` due deliveries. → how many were tried. */
  async function deliverDue() {
    let tried = 0
    for (; tried < limits.batch; tried += 1) {
      const delivery = await take(clock())
      if (!delivery) break
      await deliver(delivery)
    }
    return tried
  }

  return { emit, deliver, deliverDue, hooksFor }
}

export const hostOf = (url) => {
  try {
    return new URL(url).host
  } catch {
    return 'an address'
  }
}
