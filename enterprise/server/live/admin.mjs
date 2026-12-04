// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Admin › Listening to calls (live.admin.get, live.admin.set): a server administrator's switches for
// Slatebox Live, stored in SystemSettings 'live' over the settings file (config.mjs STORED_KEYS), read
// by every server within a minute (this one at once):
//   on                the install's switch: off refuses new calls and closes running ones within a minute
//   hold              'none', 'new-sessions' or 'all' (stop every call at the end of its current minute)
//   limits            sessionMinutes and perPod
//   retentionDays     the most any team keeps transcripts (0 to 30)
//   zoom              rtms, panel, import: each can be turned off here; one is on only where the
//                     settings file turned it on (once Zoom turned it on for the Slatebox app), which
//                     the status line says. pilot: the accounts that have rtms and panel before
//                     everyone (config.mjs zoom.pilot); installUrl: where Add Slatebox to Zoom goes
//   Slatebox Cloud only (a self-hosted server shows and takes no money and no allowance):
//   allowances        proMinutesPerMonth, businessMinutesPerSeatPerMonth, tryMinutes (a free account's one try; 0: none)
//   dailyBudgetMicros what all listening and building may cost Slatebox Cloud in a day
// and what it reads: today's minutes and calls (liveSessions), and on Cloud today's spend (Live's own
// budget counter) and the meter's plan route today (MeterTotals global:<day> planMicros). The
// provider is AI control's (Listening to calls): this page links there.
// Every change is recorded live.settings.changed in the server's log (the action's audit spec).
import { LIVE_HOLDS, ZOOM_FLAGS, liveConfig } from '../../live/config.mjs'
import { LiveError } from './open.mjs'

export const ADMIN_RETENTION_MAX = 30
export const AI_CONTROL_LINK = '/admin/ai?tab=bindings'
const MONEY_KEYS = Object.freeze(['allowances', 'dailyBudgetMicros'])
const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const zoomStatus = (file, on) => (on ? 'on' : file ? 'off-here' : 'waiting')

/**
 * deps: {
 *   settings, cloud
 *   stored  { get() → the stored document | null, set(doc, byUserId) }
 *   refresh() → liveConfig with the new stored document (this server's at once)
 *   isServerAdmin(userId) → bool
 *   today(now) → { minutes, sessions, spentMicros?, planMicros? }
 *   listen() → { ready, label } (AI control's call.listen binding)
 *   now()
 * }
 */
export function createLiveAdmin({ settings = {}, cloud = false, stored, refresh, isServerAdmin, today = async () => ({ minutes: 0, sessions: 0 }), listen = async () => ({ ready: false, label: null }), now = Date.now }) {
  async function admin(principal) {
    if (principal?.kind !== 'person' || !principal.userId || !(await isServerAdmin(principal.userId))) throw new LiveError('forbidden', 'Only an administrator of this server can see and change this.', 403)
  }

  async function view(cfg) {
    const t = await today(now())
    const provider = await listen()
    const zoom = {
      ...Object.fromEntries(ZOOM_FLAGS.map((name) => [name, { on: cfg.zoom[name], status: zoomStatus(cfg.zoomFile[name], cfg.zoom[name]) }])),
      // who has Zoom's in-meeting pieces before everyone, and where Add Slatebox to Zoom goes
      pilot: [...(cfg.zoomPilot?.list || [])],
      installUrl: cfg.zoomInstallUrl ?? null,
    }
    return {
      cloud,
      on: cfg.on,
      hold: cfg.hold,
      limits: { sessionMinutes: cfg.limits.sessionMinutes, perPod: cfg.limits.perPod },
      retentionDays: Math.min(ADMIN_RETENTION_MAX, cfg.retentionDays),
      zoom,
      provider: { ready: Boolean(provider?.ready), label: provider?.label ?? null, link: AI_CONTROL_LINK },
      today: { minutes: Math.max(0, Math.round(t.minutes || 0)), sessions: Math.max(0, t.sessions || 0) },
      ...(cloud && {
        allowances: { proMinutesPerMonth: cfg.allowances.proMinutesPerMonth, businessMinutesPerSeatPerMonth: cfg.allowances.businessMinutesPerSeatPerMonth, tryMinutes: cfg.allowances.tryMinutes },
        dailyBudgetMicros: cfg.dailyBudgetMicros,
        spend: { todayMicros: Math.max(0, t.spentMicros || 0), planTodayMicros: Math.max(0, t.planMicros || 0) },
      }),
    }
  }

  // the change over the stored document, checked strictly (a value liveConfig would not take is refused)
  function merged(current, change) {
    const doc = isObject(current) ? structuredClone(current) : {}
    delete doc._id
    const refuse = (message) => { throw new LiveError('invalid', message, 400) }
    for (const key of MONEY_KEYS) if (change[key] !== undefined && !cloud) refuse('This server counts no listening minutes and has no budget.')
    if (change.on !== undefined) {
      if (typeof change.on !== 'boolean') refuse('on is true or false.')
      doc.on = change.on
    }
    if (change.hold !== undefined) {
      if (!LIVE_HOLDS.includes(change.hold)) refuse(`hold is one of ${LIVE_HOLDS.join(', ')}.`)
      doc.hold = change.hold
    }
    if (change.retentionDays !== undefined) {
      if (!Number.isInteger(change.retentionDays) || change.retentionDays < 0 || change.retentionDays > ADMIN_RETENTION_MAX) refuse(`Transcripts are kept 0 to ${ADMIN_RETENTION_MAX} days.`)
      doc.retentionDays = change.retentionDays
    }
    if (change.limits !== undefined) {
      if (!isObject(change.limits) || Object.keys(change.limits).some((k) => !['sessionMinutes', 'perPod'].includes(k))) refuse('limits takes sessionMinutes and perPod.')
      doc.limits = { ...(isObject(doc.limits) ? doc.limits : {}), ...change.limits }
    }
    if (change.zoom !== undefined) {
      const known = (k, v) => (ZOOM_FLAGS.includes(k) && typeof v === 'boolean') || (k === 'pilot' && Array.isArray(v)) || (k === 'installUrl' && (v === null || typeof v === 'string'))
      if (!isObject(change.zoom) || Object.entries(change.zoom).some(([k, v]) => !known(k, v))) refuse(`zoom takes ${ZOOM_FLAGS.join(', ')} (each true or false), pilot (a list of email addresses or account ids) and installUrl.`)
      doc.zoom = { ...(isObject(doc.zoom) ? doc.zoom : {}), ...change.zoom }
    }
    if (change.allowances !== undefined) {
      if (!isObject(change.allowances) || Object.keys(change.allowances).some((k) => !['proMinutesPerMonth', 'businessMinutesPerSeatPerMonth', 'tryMinutes'].includes(k))) refuse('allowances takes proMinutesPerMonth, businessMinutesPerSeatPerMonth and tryMinutes.')
      doc.allowances = { ...(isObject(doc.allowances) ? doc.allowances : {}), ...change.allowances }
    }
    if (change.dailyBudgetMicros !== undefined) doc.dailyBudgetMicros = change.dailyBudgetMicros
    // the same checks every server runs on it: a value they would not take is refused here
    const problems = liveConfig(settings, doc).problems.filter((line) => line.startsWith('stored live:'))
    if (problems.length) refuse(problems[0].replace('stored live: ', ''))
    return doc
  }

  return {
    async get(principal) {
      await admin(principal)
      return view(liveConfig(settings, await stored.get()))
    },
    async set(principal, change = {}) {
      await admin(principal)
      const doc = merged(await stored.get(), change)
      await stored.set(doc, principal.userId)
      const cfg = await refresh()
      return { ...(await view(cfg || liveConfig(settings, doc))), changed: Object.keys(change).sort().join(' ').slice(0, 120) }
    },
  }
}
