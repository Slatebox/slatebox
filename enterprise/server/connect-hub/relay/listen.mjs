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
// tick, from the team's voice minutes first (meter.mjs kind 'listen'), else its balance. Every hold is
// settled or released exactly once: a stream ended while the next minute is being held gives that
// hold back, a provider that fails to open gives back the first one and the stream's place.
// Caps: 2 streams per server, 4 per team (limits.mjs streamFits; staff may change both), the place
// taken before anything is awaited so streams started together can't pass them. The counts live in
// this process (Cloud runs one hub process; more would need them in Mongo).
// Removing or pausing a server closes its streams here at once (closeInstall), and every tick asks
// whether the server is still active, so a stream elsewhere closes within a minute.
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
 * @param {(installId: string) => Promise<boolean>} [deps.stillActive]   the server is still paired and not paused
 * @param {{ setInterval, clearInterval }} [deps.timers]
 */
export function createListenRelay({ meter, openStt, minuteMicros, stillActive = async () => true, timers = globalThis, newRef = () => 'cl_' + randomBytes(10).toString('hex') }) {
  const open = new Map() // sessionId → { installId, orgId, finish }
  const count = (match) => [...open.values()].filter((s) => Object.entries(match).every(([k, v]) => s[k] === v)).length

  /**
   * Opens one stream for a paired install. send(event) goes to the install's socket; close() ends it.
   * → { id, audio(frame), end(), done: Promise<{ minutes }>, minutes() }
   */
  async function start({ install, subject = null, send, close }) {
    if (!streamFits({ install: count({ installId: install._id }), team: count({ orgId: install.orgId }), limits: { streamsPerInstall: install.limits?.streams ?? undefined } }))
      throw new HubError(429, 'connect_cap', 'This server has as many listening streams open as Slatebox Cloud allows.')
    const id = newRef()
    // the place is taken now, before any await, and given back if the stream does not open
    const slot = { installId: install._id, orgId: install.orgId, finish: null }
    open.set(id, slot)
    let held = null
    let minutes = 0
    let ended = false
    let tick = null
    let stt = null
    let timer = null
    let resolveDone
    const done = new Promise((resolve) => {
      resolveDone = resolve
    })
    const holdMinute = async () => {
      const price = minuteMicros()
      const next = await meter.hold({ orgId: install.orgId, install, estimateMicros: price, ceilingMicros: price, kind: 'listen' })
      return next.ok ? next : null
    }
    // a minute counts only once it is recorded
    const charge = async (h) => {
      if (!h) return
      const settled = await meter.settle(h, { ref: `${id}:${minutes + 1}`, kind: 'listen', surface: 'live.listen', subject, units: 1, costMicros: minuteMicros() })
      if (settled) minutes += 1
    }
    try {
      held = await holdMinute()
      if (!held) throw new HubError(402, 'plan_required', 'Your Slatebox Cloud team\'s allowance is used up.')
      stt = openStt((event) => {
        if (!ended && event && ['ready', 'segment', 'speech', 'closed', 'error'].includes(event.type)) send(event)
      })
    } catch (error) {
      open.delete(id)
      if (held) await meter.release(held).catch(() => {})
      if (error instanceof HubError) throw error
      throw new HubError(502, 'upstream', 'Speech to text did not start. Try again.')
    }

    async function finish(reason) {
      if (ended) return
      ended = true
      timers.clearInterval(timer)
      open.delete(id)
      try {
        stt.finish()
      } catch {}
      // a tick under way settles its minute (or gives back the next one) before the stream closes
      if (tick) await tick.catch(() => {})
      // the minute under way was held before it started: it is charged
      const last = held
      held = null
      await charge(last).catch(() => {})
      if (reason) send({ type: 'closing', reason })
      try {
        close()
      } catch {}
      resolveDone({ minutes })
    }
    slot.finish = finish

    // One minute ends: it is charged, and the next one held. → 'cap' | 'removed' | null
    async function nextMinute() {
      const current = held
      held = null
      await charge(current)
      if (!(await stillActive(install._id))) return 'removed'
      const next = await holdMinute()
      if (ended) {
        if (next) await meter.release(next)
        return null
      }
      if (!next) return 'cap'
      held = next
      return null
    }
    timer = timers.setInterval(() => { // per-pod: this relay connection's minute
      if (ended || tick) return
      tick = nextMinute().then(
        (outcome) => {
          tick = null
          if (outcome) return finish(outcome)
        },
        () => {
          tick = null
          return finish('error')
        },
      )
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

  /** A server removed or paused on Cloud: its streams here close now. → how many. */
  async function closeInstall(installId, reason = 'removed') {
    const closing = [...open.values()].filter((s) => s.installId === installId && s.finish)
    await Promise.all(closing.map((s) => s.finish(reason)))
    return closing.length
  }

  return { start, closeInstall, openCount: count }
}
