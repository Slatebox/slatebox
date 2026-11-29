// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// What a session's listening costs, minute by minute, as voice/meter.mjs meters a voice session.
// Two separate counts:
//   the person's listening minutes   allowance.mjs nextMinute: one minute taken before it is heard
//                                    (Pro: their month; Business: the team's pool), or the session closes
//   Slatebox's spend                 on Slatebox Cloud, each minute is one meter action on the plan
//                                    route (policy.mjs PLAN_PAID_FEATURES: Slatebox pays from the
//                                    shared budget, never the person's own key, Pro credits or balance),
//                                    held before the minute and recorded at the speech-to-text model's
//                                    price per minute (metering/prices.mjs listenPrice) for the audio
//                                    actually heard; and Live's own Cloud-wide day (spendBudget)
// A self-hosted server counts neither (its administrator pays their own provider), but the session's
// row still notes what the minutes would cost at the model's price. Pure apart from the injected meter
// and io.
import { listenCostMicros } from '/server/metering/prices.mjs'
import { nextMinute, spendBudget } from './allowance.mjs'

export const LISTEN_FEATURE = 'call-listen'

/**
 * deps: {
 *   meter: meter-core's { enabled(), begin, record, finish } (installedMeter), or null
 *   cloud: whether this is Slatebox Cloud (the meter and the day's budget run only there)
 *   io: the usage counters (store.mjs), allowance: allowance.mjs allowanceFor's, config(): liveConfig now
 *   userId, sessionId, model, price (listenPrice)
 * }
 * Every call is serialized. → { start, heard(ms), tick, rest, resume, end({ heard }), minutes(), costMicros(), leftMinutes() }
 * start, tick and resume → { ok: true, leftMinutes } | { ok: false, close: 'budget' | 'plan', code? }
 * A paused session's minute boundary is rest(): what was heard is counted, and no minute is taken
 * while nothing is heard; resume() takes the minute it then listens in (once per pause).
 */
export function createListenMeter({ meter = null, cloud = false, io, allowance, config, userId, sessionId, model, price, now = Date.now }) {
  const metered = Boolean(cloud && meter?.enabled?.())
  let action = null
  let heardMs = 0
  let minutes = 0
  let cost = 0
  let seq = 0
  let left = null
  // a minute boundary passed while paused: the next minute is taken on resume
  let owed = false
  // when the minute being listened in now was taken (a move gives back what is left of it)
  let minuteAt = null
  let chain = Promise.resolve()
  const serial = (fn) => {
    const next = chain.then(fn, fn)
    chain = next.catch(() => {})
    return next
  }

  async function hold() {
    if (!metered) return { ok: true }
    try {
      action = await meter.begin({ feature: LISTEN_FEATURE, kind: 'ai', userId, countsAsDraft: false, planPaid: true })
      return { ok: true }
    } catch (error) {
      action = null
      return { ok: false, close: 'budget', code: error?.error || error?.code || 'ai-paused' }
    }
  }

  // the audio heard since the last count, at the model's price
  async function settle() {
    const ms = heardMs
    heardMs = 0
    const micros = listenCostMicros(ms / 60_000, price)
    if (ms > 0) {
      cost += micros
      if (metered && action) {
        seq += 1
        await meter.record(action, { ref: `live:${sessionId}:${seq}`, model, costMicros: micros, usage: { totalTokens: 0 } })
      }
      if (cloud) await spendBudget(io, { micros, now: now() })
    }
    if (metered && action) await meter.finish(action, { ok: true })
    action = null
  }

  async function minute() {
    const taken = await nextMinute(io, { allowance, config: config(), now: now() })
    if (!taken.ok) return { ok: false, close: taken.close === 'allowance' ? 'plan' : taken.close }
    minutes += 1
    minuteAt = now()
    left = taken.leftMinutes
    const held = await hold()
    if (!held.ok) return held
    return { ok: true, leftMinutes: left }
  }

  return {
    metered,
    start: () => serial(minute),
    heard: (ms) => { if (Number.isFinite(ms) && ms > 0) heardMs += ms },
    tick: () => serial(async () => {
      await settle()
      return minute()
    }),
    rest: () => serial(async () => {
      await settle()
      owed = true
      minuteAt = null
      return { ok: true, leftMinutes: left }
    }),
    resume: () => serial(async () => {
      if (!owed) return { ok: true, leftMinutes: left }
      owed = false
      return minute()
    }),
    // heard: false when the provider never came up, so nothing was listened to: the minutes taken
    // are given back. reason 'moving': the session carries on at the next server, which takes a
    // minute of its own as it starts, so what is left of this server's last minute is given back
    end: ({ heard = true, reason = null } = {}) => serial(async () => {
      await settle()
      const giveBack = async (milli) => {
        if (!(milli > 0)) return
        await io.add(allowance.key, { milli: -milli }, now())
        if (allowance.personKey) await io.add(allowance.personKey, { pooledMilli: -milli }, now())
      }
      if (!allowance?.metered) return { ok: true }
      if (!heard && minutes > 0) {
        await giveBack(minutes * 1000)
        minutes = 0
      } else if (reason === 'moving' && minuteAt !== null) {
        const used = Math.min(60_000, Math.max(0, now() - minuteAt))
        await giveBack(Math.floor(((60_000 - used) / 60_000) * 1000))
      }
      return { ok: true }
    }),
    minutes: () => minutes,
    costMicros: () => cost,
    leftMinutes: () => left,
  }
}
