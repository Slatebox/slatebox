// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// live.status and live.usage, over injected dependencies (meteor.js gives the real ones; tests give
// plain functions). Read-only: nothing here takes a minute or changes a counter.
//   config()             liveConfig with the administrator's stored overrides, as it stands now
//   cloud                whether this server is Slatebox Cloud
//   person(userId)       → { user, org, members } (members: the team's joined members), user null if none
//   io                   the usage counters (store.mjs createLiveUsageIo)
//   listenReady()        → whether AI control resolves a speech-to-text provider for call.listen
//   canEdit(principal, shareId, ctx) → whether the person may edit that slate
//   switches?({ user, org, slate }) → null | { code }: the person's and the teams' own switches
//                        (team-settings.mjs), with the slate when shareId names one (findSlate)
//   gateOf?({ user, org }) → { manager, onTeam, proOnSale }: on Slatebox Cloud, which one action the
//                        upgrade notice offers a free account (enterprise/client/live/gate-model.mjs)
//   ownInstallUrl()      → this server's own Add Slatebox to Zoom address (<origin>/connectors/oauth/install/zoom)
//                        when its Zoom app is entered, else null: where the button goes when the
//                        administrator named no Marketplace page (zoom.installUrl)
//   now()
import { liveAccess } from './entitlement.mjs'
import { admitSession, allowanceFor, monthUsage } from './allowance.mjs'
import { liveMessage } from '../../common/live/words.mjs'
import { confirmedEmails, zoomFor } from '../../live/config.mjs'
import { monthKey } from '/server/metering/policy.mjs'

export function createLiveStatus({ config, cloud, settings = {}, person, io, listenReady = async () => true, canEdit = async () => true, gateOf = null, switches = async () => null, findSlate = async () => null, ownInstallUrl = async () => null, now = () => Date.now() }) {
  async function accessOf(principal, at) {
    const { user = null, org = null, members = 1 } = (principal?.userId && (await person(principal.userId))) || {}
    const access = liveAccess({ settings, user, org, members, now: at, cloud })
    return { access, user, org }
  }

  return {
    /**
     * → { available, plan, minutesLeft, minutesPerMonth, pool?, code?, message?, lapsed?, gate?, zoom: { rtms, panel, import, invite, installUrl } }
     * zoom is for this person (zoom.pilot turns rtms and panel on for some accounts first); invite says
     * whether they can invite Slatebox into a Zoom meeting: 'ready', 'waiting' (on Zoom's review of the
     * Slatebox app, Cloud) or 'off' (a self-hosted server that has not set Zoom up).
     * gate (Cloud, needs-plan): { manager, onTeam, proOnSale }, for the upgrade notice's action.
     * minutesLeft and minutesPerMonth are null where minutes are not counted (a self-hosted server).
     */
    async status(principal, { shareId = null } = {}, ctx = {}) {
      const at = now()
      const cfg = config()
      // the administrator's Marketplace page, else this server's own install address (Zoom set up)
      const installUrl = cfg.zoomInstallUrl ?? (await Promise.resolve().then(ownInstallUrl).catch(() => null)) ?? null
      const zoomOf = (user) => {
        const on = zoomFor(cfg, { userId: user?._id ?? null, emails: confirmedEmails(user) })
        return { rtms: on.rtms, panel: on.panel, import: on.import, invite: on.rtms && on.panel ? 'ready' : cloud ? 'waiting' : 'off', installUrl }
      }
      let zoom = zoomOf(null)
      const say = (code, extra = {}) => ({ available: false, code, message: liveMessage(code, { cloud, plan: extra.plan ?? null, lapsed: Boolean(extra.lapsed) }), zoom, minutesLeft: null, minutesPerMonth: null, plan: null, ...extra })
      // listening is off on this server: so is every Zoom piece, and inviting Slatebox is off, not waiting
      if (!cfg.enabled || cfg.on === false) {
        zoom = { rtms: false, panel: false, import: false, invite: 'off', installUrl: null }
        return say('turned-off')
      }
      const { access, user, org } = await accessOf(principal, at)
      zoom = zoomOf(user)
      if (!access.on) {
        // the upgrade notice's one action (Cloud only: a self-hosted server never names a plan)
        const gate = cloud && access.code === 'needs-plan' && gateOf ? await Promise.resolve(gateOf({ user, org })).catch(() => null) : null
        return say(access.code, { ...(access.lapsed && { lapsed: true }), ...(gate && { gate: { manager: Boolean(gate.manager), onTeam: Boolean(gate.onTeam), proOnSale: Boolean(gate.proOnSale) } }) })
      }
      const allowance = allowanceFor({ access, userId: user._id, config: cfg, now: at })
      const usage = await monthUsage(io, allowance)
      const minutes = usage.metered
        ? { minutesLeft: usage.minutesLeft, minutesPerMonth: usage.minutesPerMonth, ...(access.plan === 'business' && { pool: { members: access.pool.members, minutesUsed: usage.minutesUsed, yourMinutes: usage.yourMinutes } }) }
        : { minutesLeft: null, minutesPerMonth: null }
      const known = { plan: access.plan, ...minutes }
      if (shareId && !(await canEdit(principal, shareId, ctx))) return say('no-edit', known)
      const off = await switches({ user, org, slate: shareId ? await findSlate({ shareId }) : null })
      if (off) return say(off.code || 'turned-off', known)
      const admitted = await admitSession(io, { allowance, config: cfg, cloud, now: at })
      if (!admitted.ok) return say(admitted.code, known)
      if (!(await listenReady())) return say('no-provider', known)
      return { available: true, zoom, ...known }
    },

    /** The person's month: → { month, plan, metered, minutesPerMonth?, minutesUsed?, minutesLeft?, yourMinutes?, code? } */
    async usage(principal) {
      const at = now()
      const cfg = config()
      const { access, user } = await accessOf(principal, at)
      if (!access.on) return { month: monthKey(at), plan: null, metered: false, code: access.code }
      const usage = await monthUsage(io, allowanceFor({ access, userId: user._id, config: cfg, now: at }))
      const { metered, plan, ...rest } = usage
      return { month: monthKey(at), plan, metered, ...rest, ...(access.plan === 'business' && { members: access.pool.members }) }
    },
  }
}
