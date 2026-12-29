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
//   switches?({ user, org, slate }) → null | { code, message? }: the person's and the teams' own switches
//                        (team-settings.mjs), with the slate when shareId names one (findSlate)
//   gateOf?({ user, org }) → { manager, onTeam, proOnSale }: on Slatebox Cloud, which one action the
//                        upgrade notice offers a free account (enterprise/client/live/gate-model.mjs)
//   ownInstallUrl()      → this server's own Add Slatebox to Zoom address (<origin>/connectors/oauth/install/zoom)
//                        when its Zoom app is entered, else null: where the button goes when the
//                        administrator named no Marketplace page (zoom.installUrl)
//   now()
import { liveAccess } from './entitlement.mjs'
import { admitSeat, monthUsage } from './allowance.mjs'
import { liveMessage } from '../../common/live/words.mjs'
import { confirmedEmails, zoomFor } from '../../live/config.mjs'
import { monthKey } from '/server/metering/policy.mjs'

export function createLiveStatus({ config, cloud, settings = {}, person, io, listenReady = async () => true, canEdit = async () => true, gateOf = null, switches = async () => null, findSlate = async () => null, ownInstallUrl = async () => null, now = () => Date.now() }) {
  async function accessOf(principal, at, cfg = config(), slate = null) {
    const { user = null, org = null, members = 1, pools = null } = (principal?.userId && (await person(principal.userId, slate))) || {}
    const ask = (who) => liveAccess({ settings, user: who, org, members, pools, now: at, cloud, tryMinutes: cloud ? cfg.allowances?.tryMinutes ?? 0 : 0 })
    const access = ask(user)
    // the paid plan that would have listening once the address is confirmed, by the same rule: never told to try it free
    let waiting = null
    if (cloud && user && user.isDisabled !== true && ['needs-account', 'needs-confirmed-email'].includes(access.code)) {
      const then = ask({ ...user, isAnonymous: false, emails: [{ ...user.emails?.[0], verified: true }] })
      if (then.on && then.plan !== 'try') waiting = then.plan
    }
    return { access, user, org, pools, waiting }
  }

  return {
    /**
     * → { available, plan, minutesLeft, minutesPerMonth, pool?, code?, message?, lapsed?, gate?, zoom: { rtms, panel, import, invite, installUrl } }
     * zoom is for this person (zoom.pilot turns rtms and panel on for some accounts first); invite says
     * whether they can invite Slatebox into a Zoom meeting: 'ready', 'waiting' (on Zoom's review of the
     * Slatebox app, Cloud) or 'off' (a self-hosted server that has not set Zoom up).
     * gate (Cloud, needs-plan, or a free account's try used up): { manager, onTeam, proOnSale, proMinutes }, for the
     * upgrade notice's action and Pro's price line (proMinutes: the listening Pro includes a month).
     * minutesLeft and minutesPerMonth are null where minutes are not counted (a self-hosted server).
     * tryMinutes (Cloud, growth tick 31): how long a free account's one try of listening is. With plan 'try', minutesLeft
     * is what is left of it (minutesPerMonth null: it never comes back); with needs-account or needs-confirmed-email, it
     * is the try that signing up or confirming the email address opens (absent when the try is off). With those two codes,
     * plan is the paid plan they already have, whose listening waits only for a confirmed address (then no tryMinutes).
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
      const say = (code, extra = {}) => ({ available: false, code, message: liveMessage(code, { cloud, plan: extra.plan ?? null, lapsed: Boolean(extra.lapsed), tryMinutes: extra.tryMinutes ?? null }), zoom, minutesLeft: null, minutesPerMonth: null, plan: null, ...extra })
      // listening is off on this server: so is every Zoom piece, and inviting Slatebox is off, not waiting
      if (!cfg.enabled || cfg.on === false) {
        zoom = { rtms: false, panel: false, import: false, invite: 'off', installUrl: null }
        return say('turned-off')
      }
      const on = shareId ? await findSlate({ shareId }) : null
      const { access: may, user, org, pools, waiting } = await accessOf(principal, at, cfg, on)
      zoom = zoomOf(user)
      const tryMinutes = cloud && cfg.allowances?.tryMinutes > 0 ? cfg.allowances.tryMinutes : null
      // the upgrade notice's one action (Cloud only: a self-hosted server never names a plan)
      const gateFor = async () => {
        const gate = gateOf ? await Promise.resolve(gateOf({ user, org })).catch(() => null) : null
        // proMinutes: the listening Slatebox Pro includes a month, for the notice's price line (growth tick 45)
        const proMinutes = Number.isInteger(cfg.allowances?.proMinutesPerMonth) ? { proMinutes: cfg.allowances.proMinutesPerMonth } : {}
        return gate ? { gate: { manager: Boolean(gate.manager), onTeam: Boolean(gate.onTeam), proOnSale: Boolean(gate.proOnSale), ...proMinutes } } : {}
      }
      if (!may.on) {
        const access = may
        if (waiting) return say(access.code, { plan: waiting })
        // a guest or an unconfirmed address is told the try that signing up (or confirming) opens
        if (tryMinutes && (access.code === 'needs-account' || access.code === 'needs-confirmed-email')) return say(access.code, { tryMinutes })
        const gate = cloud && access.code === 'needs-plan' ? await gateFor() : {}
        return say(access.code, { ...(access.lapsed && { lapsed: true }), ...gate })
      }
      // whose hours, as live.open takes them: the same question, so the page never says no where Start would work
      const { access, allowance, admitted } = await admitSeat(io, { access: may, pools, userId: user._id, config: cfg, cloud, now: at })
      const usage = await monthUsage(io, allowance)
      const minutes = !usage.metered
        ? { minutesLeft: null, minutesPerMonth: null }
        : access.plan === 'try'
          ? { minutesLeft: usage.minutesLeft, minutesPerMonth: null, tryMinutes: usage.minutesPerMonth }
          : { minutesLeft: usage.minutesLeft, minutesPerMonth: usage.minutesPerMonth, ...(access.plan === 'business' && { pool: { members: access.pool.members, minutesUsed: usage.minutesUsed, yourMinutes: usage.yourMinutes } }) }
      const known = { plan: access.plan, ...minutes }
      if (shareId && !(await canEdit(principal, shareId, ctx))) return say('no-edit', known)
      const off = await switches({ user, org, slate: on })
      if (off) return { ...say(off.code || 'turned-off', known), ...(off.message && { message: off.message }) }
      // a free account's try used up: the paid plans' notice, with its one action (the honest upgrade moment)
      if (!admitted.ok) return say(admitted.code, { ...known, ...(cloud && access.plan === 'try' && admitted.code === 'allowance-used' ? await gateFor() : {}) })
      if (!(await listenReady())) return say('no-provider', known)
      return { available: true, zoom, ...known }
    },

    /** The person's month: → { month, plan, metered, minutesPerMonth?, minutesUsed?, minutesLeft?, yourMinutes?, code? } */
    async usage(principal) {
      const at = now()
      const cfg = config()
      const { access: may, user, pools } = await accessOf(principal, at, cfg)
      if (!may.on) return { month: monthKey(at), plan: null, metered: false, code: may.code }
      const { access, allowance } = await admitSeat(io, { access: may, pools, userId: user._id, config: cfg, cloud, now: at })
      const usage = await monthUsage(io, allowance)
      const { metered, plan, ...rest } = usage
      // a free account's one try: not a month's amount (it never comes back)
      if (plan === 'try') return { month: monthKey(at), plan, metered, ...rest, minutesPerMonth: null, tryMinutes: usage.minutesPerMonth }
      return { month: monthKey(at), plan, metered, ...rest, ...(access.plan === 'business' && { members: access.pool.members }) }
    },
  }
}
