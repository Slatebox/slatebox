// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Knowing when a SharePoint or OneDrive file a recipe reads changed, two ways:
//   push  Microsoft Graph change notifications. On SharePoint and OneDrive for work a subscription
//         can watch only a drive's root (/drives/{id}/root, changeType "updated"), so there is one
//         subscription per person and drive, made with that person's own token. Graph POSTs
//         /integrations/microsoft/notify with the subscription's id, its tenant and the clientState
//         Slatebox gave it (an HMAC of Slatebox's own row id under a server secret, checked in
//         constant time, and the tenant checked against the row's: a notification for one
//         organization never reaches another's recipes). A notification says only "something in
//         this drive changed", so each watched file's content tag (cTag) is read and compared: a new
//         one triggers its recipe. Before a subscription is made (and on every renewal) Graph checks
//         both addresses with a validationToken, echoed back as plain text. A subscription lasts at
//         most 42,300 minutes on drives: made for 28 days, renewed 3 days before it ends.
//         /integrations/microsoft/lifecycle hears reauthorizationRequired (renewed at once),
//         subscriptionRemoved (made again while a recipe needs it) and missed (every file checked).
//   poll  the fallback, and the whole story where Graph cannot reach this server (a self-hosted
//         install behind a firewall): every 5 minutes, one item read per file.
// Either way the recipe gets one debounced trigger, so a burst of edits is one run.
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import { parseRef } from './session.mjs'

export const NOTIFY_PATH = '/integrations/microsoft/notify'
export const LIFECYCLE_PATH = '/integrations/microsoft/lifecycle'
const DAY = 86400000
export const WATCH_LIMITS = Object.freeze({
  lifetimeMs: 28 * DAY, renewBeforeMs: 3 * DAY, pollMs: 5 * 60000, pollBatch: 50, notifications: 100, validationChars: 1024,
  // A POST naming subscriptions Slatebox doesn't know stops being looked up after this many.
  unknownLookups: 3,
  // Making a subscription: one process at a time per person and drive (a claim held this long), and
  // after Microsoft refuses one, wait 2, 4, 8 ... minutes, at most 6 hours, before the next try.
  claimMs: 2 * 60000, retryFirstMs: 2 * 60000, retryMaxMs: 6 * 3600000,
})

/** The clientState Graph echoes on every notification for a subscription row. */
export const clientStateOf = (secret, rowId) => createHmac('sha256', String(secret)).update('graph-subscription:' + rowId).digest('hex')

export function verifyClientState(secret, rowId, value) {
  if (!secret || typeof rowId !== 'string' || typeof value !== 'string') return false
  const want = Buffer.from(clientStateOf(secret, rowId))
  const got = Buffer.from(value)
  return want.length === got.length && timingSafeEqual(want, got)
}

/** Graph's validation request: the token to echo, or null (no token, or one Slatebox will not echo). */
export function validationTokenOf(req) {
  let token = req?.query?.validationToken
  if (typeof token !== 'string') {
    try {
      token = new URL(req?.url || '', 'http://x').searchParams.get('validationToken')
    } catch {
      token = null
    }
  }
  if (typeof token !== 'string' || !token || token.length > WATCH_LIMITS.validationChars || /[\u0000-\u001f\u007f<>]/.test(token)) return null
  return token
}

const reply = (res, status, body = '', type = null) => {
  res.statusCode = status
  if (type) res.setHeader('Content-Type', type)
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.end(body)
}

/**
 * store: { subs: { put(row), get(id), remove(id), bySubscription(subscriptionId), forOwnerDrive(ownerId, driveId),
 *                  forOwner(ownerId), expiring(before), all() }   (a row's end is endsAt: never expiresAt,
 *                  which the ledger's TTL index would delete at that moment)
 *          tags: { get(id), many(ids), put(id, row), removeFor(instanceId) },
 *          attempts: { claim(key, until, at) → bool (atomic: one process per key, and none before retryAt),
 *                      failed(key, retryAt, failures), done(key), get(key) } }
 * api(userId, method, path, body) → JSON (as the owner, Graph's v1.0 paths)
 * instances: { get(id), active() → [active instances reading Microsoft files], forOwnerDrive(ownerId, driveId) → [active instances] }
 * accountOf(userId) → { tenantId, status } (the owner's Microsoft account row)
 * trigger(instanceId, trigger), secret(), origin(), log, now
 */
export function createGraphWatch({ store, api, instances, accountOf, trigger, secret, origin, log = () => {}, now = Date.now, uuid = randomUUID }) {
  const refsOn = (instance, driveId = null) => (instance.match?.microsoft?.items || []).filter((ref) => !driveId || parseRef(ref)?.driveId === driveId)
  const iso = (ms) => new Date(ms).toISOString()

  async function subscribe(ownerId, driveId) {
    const account = await accountOf(ownerId)
    if (!account?.tenantId || account.status !== 'active') throw Object.assign(new Error('not connected'), { code: 'needs_sign_in' })
    const id = uuid()
    const expiration = now() + WATCH_LIMITS.lifetimeMs
    const json = await api(ownerId, 'POST', '/subscriptions', {
      changeType: 'updated', resource: `/drives/${driveId}/root`, notificationUrl: origin() + NOTIFY_PATH, lifecycleNotificationUrl: origin() + LIFECYCLE_PATH,
      expirationDateTime: iso(expiration), clientState: clientStateOf(secret(), id),
    })
    if (typeof json?.id !== 'string' || !json.id) throw Object.assign(new Error('no subscription id'), { code: 'bad_answer' })
    const endsAt = Date.parse(json.expirationDateTime) || expiration
    await store.subs.put({ _id: id, ownerId, tenantId: account.tenantId, driveId, subscriptionId: json.id, endsAt: new Date(endsAt) })
    return id
  }
  /**
   * A subscription for this person and drive, unless one exists, another process is making it, or
   * Microsoft refused the last one too recently (backoff). → true when one was made now.
   */
  async function ensure(ownerId, driveId) {
    if ((await store.subs.forOwnerDrive(ownerId, driveId)).length) return false
    const key = `${ownerId}:${driveId}`
    if (!(await store.attempts.claim(key, new Date(now() + WATCH_LIMITS.claimMs), new Date(now())))) return false
    try {
      // made by another process between the look above and the claim
      if ((await store.subs.forOwnerDrive(ownerId, driveId)).length) {
        await store.attempts.done(key)
        return false
      }
      await subscribe(ownerId, driveId)
      await store.attempts.done(key)
      return true
    } catch (error) {
      const failures = ((await store.attempts.get(key))?.failures || 0) + 1
      const wait = Math.min(WATCH_LIMITS.retryFirstMs * 2 ** (failures - 1), WATCH_LIMITS.retryMaxMs)
      await store.attempts.failed(key, new Date(now() + wait), failures)
      throw error
    }
  }
  async function stop(row) {
    await store.subs.remove(row._id)
    await api(row.ownerId, 'DELETE', `/subscriptions/${encodeURIComponent(row.subscriptionId)}`).catch(() => {})
  }
  // Whether any active recipe of this person still reads a file on this drive.
  const needed = async (row, except = null) => (await instances.forOwnerDrive(row.ownerId, row.driveId)).some((i) => i._id !== except)

  /** Each watched file's content tag read; a new one (after the first) triggers its recipe. → files that changed */
  async function checkInstance(instance, driveId = null) {
    const changed = []
    for (const ref of refsOn(instance, driveId)) {
      const { driveId: d, itemId } = parseRef(ref)
      let meta
      try {
        meta = await api(instance.ownerId, 'GET', `/drives/${encodeURIComponent(d)}/items/${encodeURIComponent(itemId)}?$select=id,cTag,eTag`)
      } catch (error) {
        log({ kind: 'graph_check_failed', instanceId: instance._id, code: error?.code || null })
        continue
      }
      const tag = String(meta?.cTag || meta?.eTag || '')
      const id = `${instance._id}:${ref}`
      const seen = await store.tags.get(id)
      await store.tags.put(id, { instanceId: instance._id, tag, checkedAt: new Date(now()).toISOString() })
      if (seen?.tag && tag && seen.tag !== tag) changed.push(ref)
    }
    if (changed.length) await trigger(instance._id, { kind: 'vendor', event: 'microsoft.file_changed', items: changed })
    return changed.length
  }
  // A notification for a person's drive: only that person's recipes on that drive are checked.
  async function checkDrive(row) {
    let changed = 0
    for (const instance of await instances.forOwnerDrive(row.ownerId, row.driveId)) changed += await checkInstance(instance, row.driveId)
    return changed
  }

  /** The verified notifications of a POST: those whose subscription, clientState and tenant are all Slatebox's own. */
  async function verified(rawBody) {
    let body
    try {
      body = JSON.parse(Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody || ''))
    } catch {
      return null
    }
    const out = []
    const looked = new Map()
    let unknown = 0
    for (const n of (Array.isArray(body?.value) ? body.value : []).slice(0, WATCH_LIMITS.notifications)) {
      if (typeof n?.subscriptionId !== 'string' || !n.subscriptionId || typeof n.clientState !== 'string') continue
      // Each subscription looked up once; a POST full of made-up ones stops being looked up.
      const sid = n.subscriptionId.slice(0, 200)
      if (!looked.has(sid)) {
        if (unknown >= WATCH_LIMITS.unknownLookups) break
        const found = await store.subs.bySubscription(sid)
        if (!found) unknown++
        looked.set(sid, found)
      }
      const row = looked.get(sid)
      if (!row || !verifyClientState(secret(), row._id, n.clientState)) {
        log({ kind: 'graph_notify_unsigned' })
        continue
      }
      if (typeof n.tenantId !== 'string' || n.tenantId.toLowerCase() !== row.tenantId) {
        log({ kind: 'graph_notify_wrong_tenant', subscription: row._id })
        continue
      }
      out.push({ row, notification: n })
    }
    return out
  }

  async function renewOne(row) {
    const expiration = now() + WATCH_LIMITS.lifetimeMs
    try {
      const json = await api(row.ownerId, 'PATCH', `/subscriptions/${encodeURIComponent(row.subscriptionId)}`, { expirationDateTime: iso(expiration) })
      await store.subs.put({ ...row, endsAt: new Date(Date.parse(json?.expirationDateTime) || expiration) })
      return true
    } catch (error) {
      // Gone at Microsoft (deleted, or past its end): made again.
      if (error?.code === 'not_found' || error?.status === 404) {
        await store.subs.remove(row._id)
        await ensure(row.ownerId, row.driveId).catch((e) => log({ kind: 'graph_subscribe_refused', code: e?.code || null }))
        return true
      }
      log({ kind: 'graph_renew_failed', subscription: row._id, code: error?.code || null })
      return false
    }
  }

  return {
    /** Subscribe to each drive an instance reads files on (one per person and drive), and note each file's tag. */
    async watch(instance) {
      let started = 0
      const drives = [...new Set(refsOn(instance).map((ref) => parseRef(ref)?.driveId).filter(Boolean))]
      for (const driveId of drives) {
        try {
          if (await ensure(instance.ownerId, driveId)) started++
        } catch (error) {
          // No push for this drive (Microsoft refused, or cannot reach this server): the poll covers it.
          log({ kind: 'graph_subscribe_refused', instanceId: instance._id, code: error?.code || null })
        }
      }
      // a new subscription: each file's tag noted now, so the first change it hears is seen as one
      if (started) await checkInstance(instance)
      return started
    },
    /** An instance paused or deleted: the subscriptions no other active recipe of its owner needs are deleted. */
    async unwatch(instanceId) {
      const instance = await instances.get(instanceId)
      const rows = instance?.ownerId ? await store.subs.forOwner(instance.ownerId) : await store.subs.all()
      for (const row of rows) if (!(await needed(row, instanceId))) await stop(row)
    },
    /** An instance deleted: unwatched, and every file tag it kept forgotten. */
    async forget(instanceId) {
      await this.unwatch(instanceId)
      if (instanceId) await store.tags.removeFor(instanceId)
    },
    /** Subscriptions ending within 3 days renewed (PATCH); those nobody needs any more deleted. */
    async renew() {
      let renewed = 0
      for (const row of await store.subs.expiring(new Date(now() + WATCH_LIMITS.renewBeforeMs))) {
        if (!(await needed(row))) {
          await stop(row)
          continue
        }
        if (await renewOne(row)) renewed++
      }
      return renewed
    },
    /**
     * The poll: each active instance's files at most every 5 minutes, those waiting longest first, up
     * to 50 a minute per process (so every recipe is reached however many there are). → files that changed
     */
    async poll() {
      const active = await instances.active()
      const lasts = await store.tags.many(active.map((instance) => `${instance._id}:poll`))
      const at = (instance) => {
        const last = lasts.get(`${instance._id}:poll`)
        return last?.checkedAt ? Date.parse(last.checkedAt) || 0 : 0
      }
      const due = active.filter((instance) => now() - at(instance) >= WATCH_LIMITS.pollMs).sort((a, b) => at(a) - at(b)).slice(0, WATCH_LIMITS.pollBatch)
      let changed = 0
      for (const instance of due) {
        await store.tags.put(`${instance._id}:poll`, { instanceId: instance._id, checkedAt: new Date(now()).toISOString() })
        changed += await checkInstance(instance)
      }
      return changed
    },
    checkInstance,
    /** The routes Graph calls. Both answer validation at once; notifications are checked, answered 202, then handled. */
    routes() {
      const route = (path, handle) => ({
        method: 'POST',
        path,
        raw: true,
        async handler(req, res, extra = {}) {
          const token = validationTokenOf(req)
          if (token !== null) return reply(res, 200, token, 'text/plain; charset=utf-8')
          if (req?.query?.validationToken !== undefined) return reply(res, 400)
          const found = await verified(extra.rawBody ?? req.rawBody ?? req.body)
          if (found === null) return reply(res, 400)
          if (!found.length) return reply(res, 401)
          reply(res, 202)
          await handle(found).catch((error) => log({ kind: 'graph_notify_failed', code: error?.code || null }))
          return undefined
        },
      })
      return [
        route(NOTIFY_PATH, async (found) => {
          // one check per drive however many notifications named it
          const rows = new Map(found.map(({ row }) => [row._id, row]))
          for (const row of rows.values()) await checkDrive(row)
        }),
        route(LIFECYCLE_PATH, async (found) => {
          for (const { row, notification } of found) {
            const event = notification.lifecycleEvent
            if (event === 'reauthorizationRequired') await renewOne(row)
            else if (event === 'subscriptionRemoved') {
              await store.subs.remove(row._id)
              if (await needed(row)) await ensure(row.ownerId, row.driveId).catch((e) => log({ kind: 'graph_subscribe_refused', code: e?.code || null }))
            } else if (event === 'missed') await checkDrive(row)
          }
        }),
      ]
    },
  }
}

/** Watch stores in memory (tests). */
export function memoryGraphWatchStores() {
  const subs = new Map()
  const tags = new Map()
  const attempts = new Map()
  return {
    subs: {
      put: async (row) => subs.set(row._id, { ...row }),
      get: async (id) => subs.get(id) || null,
      remove: async (id) => subs.delete(id),
      bySubscription: async (subscriptionId) => [...subs.values()].find((r) => r.subscriptionId === subscriptionId) || null,
      forOwnerDrive: async (ownerId, driveId) => [...subs.values()].filter((r) => r.ownerId === ownerId && r.driveId === driveId),
      forOwner: async (ownerId) => [...subs.values()].filter((r) => r.ownerId === ownerId),
      expiring: async (before) => [...subs.values()].filter((r) => r.endsAt < before),
      all: async () => [...subs.values()],
      _rows: subs,
    },
    tags: {
      get: async (id) => tags.get(id) || null,
      many: async (ids) => new Map(ids.filter((id) => tags.has(id)).map((id) => [id, tags.get(id)])),
      put: async (id, row) => tags.set(id, row),
      removeFor: async (instanceId) => {
        for (const [id, row] of tags) if (row.instanceId === instanceId) tags.delete(id)
      },
      _rows: tags,
    },
    attempts: {
      get: async (key) => attempts.get(key) || null,
      claim: async (key, until, at) => {
        const row = attempts.get(key)
        if (row && ((row.leaseUntil && row.leaseUntil > at) || (row.retryAt && row.retryAt > at))) return false
        attempts.set(key, { ...row, leaseUntil: until })
        return true
      },
      failed: async (key, retryAt, failures) => attempts.set(key, { retryAt, failures, leaseUntil: null }),
      done: async (key) => attempts.delete(key),
      _rows: attempts,
    },
  }
}
