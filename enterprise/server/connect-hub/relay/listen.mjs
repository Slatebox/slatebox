// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The listen relay's session core: speech to text for a paired install's Slatebox Live, on Cloud's own
// speech-to-text binding (Deepgram with mip_opt_out=true), paid by the Cloud team a minute at a time.
// Pure: the socket (opened by the install, outbound WSS, its upgrade carrying an assertion) and the
// provider stream are given to it.
//   in    PCM16 frames from the install
//   out   the events enterprise/server/live/stt/index.mjs already emits: ready, segment, speech,
//         closed, error; and closing { reason: 'cap' } when a minute can't be held (the install's
//         session then marks the gap on the slate, as it already does, and falls back to its own
//         binding if one is set)
// Metering follows server/voice/meter.mjs: each minute is held before it starts and charged on the
// tick. Caps: 2 streams per server, 4 per team (limits.mjs streamFits; staff may change both).
// Audio and transcripts stay in memory only: nothing here writes either anywhere.
import { randomBytes } from 'node:crypto'
import { HubError } from '../store.mjs'
import { streamFits } from '../limits.mjs'

export const MINUTE_MS = 60_000

/**
 * @param {object} deps
 * @param {ReturnType<import('../meter.mjs').createConnectMeter>} deps.meter
 * @param {(onEvent: (event) => void) => { audio(frame: Buffer): void, finish(): void, close(): void }} deps.openStt
 * @param {() => number} deps.minuteMicros   Cloud's listening price per minute (prices.mjs LISTEN_PRICES)
 * @param {{ setInterval, clearInterval }} [deps.timers]
 */
export function createListenRelay({ meter, openStt, minuteMicros, timers = globalThis, newRef = () => 'cl_' + randomBytes(10).toString('hex') }) {
  const open = new Map() // sessionId → { installId, orgId }
  const count = (match) => [...open.values()].filter((s) => Object.entries(match).every(([k, v]) => s[k] === v)).length

  /**
   * Opens one stream for a paired install. send(event) goes to the install's socket; close() ends it.
   * → { id, audio(frame), end(), done: Promise }
   */
  async function start({ install, subject = null, send, close }) {
    if (!streamFits({ install: count({ installId: install._id }), team: count({ orgId: install.orgId }), limits: { streamsPerInstall: install.limits?.streams ?? undefined } }))
      throw new HubError(429, 'connect_cap', 'This server has as many listening streams open as Slatebox Cloud allows.')
    const id = newRef()
    let held = null
    let minutes = 0
    let ended = false
    let resolveDone
    const done = new Promise((resolve) => {
      resolveDone = resolve
    })
    const holdMinute = async () => {
      const price = minuteMicros()
      const next = await meter.hold({ orgId: install.orgId, install, estimateMicros: price, ceilingMicros: price })
      return next.ok ? next : null
    }
    const charge = async (h) => {
      if (!h) return
      minutes += 1
      await meter.settle(h, { ref: `${id}:${minutes}`, kind: 'listen', surface: 'live.listen', subject, units: 1, costMicros: minuteMicros() })
    }
    held = await holdMinute()
    if (!held) throw new HubError(402, 'plan_required', 'Your Slatebox Cloud team\'s allowance is used up.')
    open.set(id, { installId: install._id, orgId: install.orgId })
    const stt = openStt((event) => {
      if (!ended && event && ['ready', 'segment', 'speech', 'closed', 'error'].includes(event.type)) send(event)
    })
    const finish = async (reason) => {
      if (ended) return
      ended = true
      timers.clearInterval(timer)
      open.delete(id)
      try {
        stt.finish()
      } catch {}
      // the minute under way was held before it started: it is charged
      await charge(held)
      held = null
      if (reason) send({ type: 'closing', reason })
      try {
        close()
      } catch {}
      resolveDone({ minutes })
    }
    const nextMinute = async () => {
      if (ended) return
      await charge(held)
      held = await holdMinute()
      if (!held) await finish('cap')
    }
    const timer = timers.setInterval(() => {
      nextMinute().catch(() => finish('error'))
    }, MINUTE_MS)
    return {
      id,
      audio(frame) {
        if (!ended && Buffer.isBuffer(frame) && frame.length && frame.length <= 64 * 1024) stt.audio(frame)
      },
      end: () => finish(null),
      done,
      minutes: () => minutes,
    }
  }

  return { start, openCount: count }
}
