// A self-hosted server's weekly "still running" ping, the one part of the anonymous install count
// (server/installs/pings-core.mjs) that the server sends itself.
//
// Once every 7 days, Slatebox Cloud gets exactly this (heartbeatBody), and nothing else:
//   { event: 'active', version, method, os, arch, installId, seats }
// version is this server's release, method how it was started (npx, docker or compose: the
// installer and the compose file say so in SLATEBOX_INSTALL_METHOD), os and arch the container's,
// installId a random UUID this server made for itself (kept in its systemSettings row ROW_ID), and
// seats the people with an account here, as a bucket (1, 2-10, 11-50, 51+). No address, host name,
// email, team or slate.
//
// It is off when any of these says so: SLATEBOX_TELEMETRY=0 (or off) or DO_NOT_TRACK=1 when the
// container starts (settings.selfHosted.telemetry.on false: locked off, the admin page says why),
// an administrator in Admin › Registration (the row's off), or a development run. It never runs on
// Slatebox Cloud. A failed send is tried again a day later; it never stops or slows the server.
//
// Pure: the Meteor glue (telemetry-meteor.js) hands in fetch, the row, the seat count and the clock.
import { randomUUID } from 'node:crypto'
import { PING_PATH, seatBucket } from './pings-core.mjs'

export const ROW_ID = 'installTelemetry'
export const CENTRAL_ORIGIN = 'https://app.slatebox.com'
export const ACTIVE_EVERY_MS = 7 * 86_400_000
export const RETRY_AFTER_MS = 86_400_000
export const TIMEOUT_MS = 5_000
export const METHODS = Object.freeze(['npx', 'docker', 'compose'])

const OFF = /^(0|off|false|no)$/i
const ON = /^(1|true|yes)$/i

/** DO_NOT_TRACK as the convention reads it: any value but empty, 0 or false turns tracking off. */
export const doNotTrack = (value) => typeof value === 'string' && value.trim() !== '' && !/^(0|false)$/i.test(value.trim())

/** SLATEBOX_TELEMETRY: true when it says off (0, off, false, no). */
export const telemetryOffByValue = (value) => typeof value === 'string' && OFF.test(value.trim())
/** SLATEBOX_TELEMETRY: true when it says on explicitly (1, true, yes). */
export const telemetryOnByValue = (value) => typeof value === 'string' && ON.test(value.trim())

/**
 * Whether this server sends its weekly ping, and why not.
 * → { on, locked, why: null | 'cloud' | 'not-self-hosted' | 'development' | 'setting' | 'admin' }
 *   locked: the server's own settings turn it off (an administrator cannot turn it on here).
 */
export function telemetryState({ settings, row, env = {}, development = false, cloud = false, selfHosted = true }) {
  if (cloud) return { on: false, locked: true, why: 'cloud' }
  if (!selfHosted) return { on: false, locked: true, why: 'not-self-hosted' }
  const given = settings?.selfHosted?.telemetry
  if (given?.on === false || telemetryOffByValue(env.SLATEBOX_TELEMETRY) || doNotTrack(env.DO_NOT_TRACK)) return { on: false, locked: true, why: 'setting' }
  if (development && !telemetryOnByValue(env.SLATEBOX_TELEMETRY)) return { on: false, locked: true, why: 'development' }
  if (row?.off === true) return { on: false, locked: false, why: 'admin' }
  return { on: true, locked: false, why: null }
}

/** How this server was started, from settings.selfHosted.telemetry.method (docker when not said). */
export const methodOf = (settings) => (METHODS.includes(settings?.selfHosted?.telemetry?.method) ? settings.selfHosted.telemetry.method : 'docker')

/** Where the ping goes: Slatebox Cloud, or (a test install) another https origin from the settings. */
export function originOf(settings) {
  const given = settings?.selfHosted?.telemetry?.origin
  return typeof given === 'string' && /^https:\/\/[A-Za-z0-9.-]+(?::\d+)?\/?$/.test(given) ? given.replace(/\/$/, '') : CENTRAL_ORIGIN
}

/** The one body the server sends. */
export function heartbeatBody({ version, method, installId, seats, platform = process.platform, arch = process.arch }) {
  return { event: 'active', version: String(version), method, os: platform, arch, installId, seats: seatBucket(seats) }
}

/**
 * @param {object} o
 * @param {typeof fetch} o.fetch
 * @param {{ read(): Promise<object|null>, update(fields: object): Promise<void> }} o.row  the systemSettings row ROW_ID
 * @param {() => Promise<number>} o.seats   the people with an account here
 * @param {() => { on: boolean }} o.state   telemetryState for now
 * @param {string} o.version   this server's release
 * @param {() => object} o.settings   Meteor.settings
 */
export function createHeartbeat({ fetch, row, seats, state, version, settings, now = Date.now, timeoutMs = TIMEOUT_MS, platform = process.platform, arch = process.arch }) {
  let running = false
  return {
    /** Send the weekly ping if it is due. → 'off' | 'not-due' | 'sent' | 'failed' | 'busy'. Never throws. */
    async tick() {
      if (running) return 'busy'
      running = true
      try {
        const current = await row.read().catch(() => null)
        if (!state(current).on) return 'off'
        const t = now()
        if (current?.lastActiveAt && t - new Date(current.lastActiveAt).getTime() < ACTIVE_EVERY_MS) return 'not-due'
        if (current?.lastTriedAt && t - new Date(current.lastTriedAt).getTime() < RETRY_AFTER_MS) return 'not-due'
        const installId = typeof current?.installId === 'string' && current.installId ? current.installId : randomUUID()
        if (installId !== current?.installId) await row.update({ installId })
        const body = heartbeatBody({ version, method: methodOf(settings()), installId, seats: await seats().catch(() => 1), platform, arch })
        let ok = false
        try {
          const res = await fetch(`${originOf(settings())}${PING_PATH}`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'user-agent': `slatebox-server/${version}` },
            body: JSON.stringify(body),
            redirect: 'error',
            signal: AbortSignal.timeout(timeoutMs),
          })
          ok = res.status >= 200 && res.status < 300
        } catch { /* unreachable: tried again a day later */ }
        await row.update(ok ? { lastActiveAt: new Date(t), lastTriedAt: null } : { lastTriedAt: new Date(t) })
        return ok ? 'sent' : 'failed'
      } catch {
        return 'failed'
      } finally {
        running = false
      }
    },
  }
}

/** Admin › Registration's view of the install count on this server. */
export function telemetryView(st, current) {
  return {
    on: st.on,
    locked: st.locked,
    why: st.why,
    installId: typeof current?.installId === 'string' ? current.installId : '',
    lastActiveAt: current?.lastActiveAt ? new Date(current.lastActiveAt).toISOString() : null,
  }
}
