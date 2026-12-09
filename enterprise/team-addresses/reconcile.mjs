// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The team-address reconciler: one pass every 10 minutes on one Cloud server (meteor.js holds the
// lease). Our database decides; Cloudflare is made to match it.
//
//   finish     claims left releasing, failed claims left needing cleanup, renames past 24 hours
//   status     lastSeen from Cloudflare's own tunnel status (installs never report their tunnel); more than
//              one connector client on a tunnel tells the owner (a copied token)
//   drift      an active claim's ingress and CNAME put back; a suspended one kept at 451
//   orphans    tunnels named sbx-<this instance>-… and records commented
//              slatebox-team-claim:<this instance>:… with no live claim here, older than an hour.
//              Another instance's names (prod and test share the account and zone) are never
//              touched; legacy unmarked ones (sbx-ta_…) are never reaped by anyone: one with no live
//              claim here is listed in report.legacy and logged for an administrator.
//   offline    (owner decision 2026-12-01) a name is never given to another account, so phones signed
//              in at it never send tokens to a stranger. Never connected within 24 hours of the
//              claim: released (nothing was ever served there; the name stays held for its owner).
//              Connected once, then offline 24 hours: paused (suspended, suspension.kind 'offline',
//              451 at the edge), held for its owner; it comes back by itself on the first pass that
//              sees its Slatebox connected. Paused 120 days: released, the name held for its owner
//              for good, and one email to the owner (mailReleased; nothing is sent where mail is off
//              or off the prod instance, see release-mail.mjs)
//   capacity   live claims at 90% of maxTunnels (Cloudflare's own limit is 1,000 tunnels an account):
//              logged every pass, and one alert a day to the alert address
//   zone       slatebox.team's settings checked (WebSockets on, SSL Full, Always Use HTTPS, TLS 1.2+);
//              reading them needs Zone Settings Read on the token
//
// A step that fails is kept in report.steps as { step, code, status } (Cloudflare's error codes
// and HTTP status, never a body or a header) and named in the pass's log line.
import { dnsCommentFor, parseDnsComment, parseTunnelName, tunnelTarget } from './cf.mjs'
import { DAY_MS, SUSPENDED_INGRESS, offlinePaused } from './claims.mjs'
import { LIVE } from './store.mjs'

export const REAP = Object.freeze({ neverConnectedMs: DAY_MS, offlineSuspendMs: DAY_MS, offlineReleaseMs: 120 * DAY_MS, orphanAgeMs: 3_600_000, multiAlertMs: DAY_MS, nearCapShare: 0.9, nearCapAlertMs: DAY_MS })
export const ZONE_EXPECT = Object.freeze({
  websockets: (value) => value === 'on',
  ssl: (value) => value === 'full' || value === 'strict',
  always_use_https: (value) => value === 'on',
  min_tls_version: (value) => typeof value === 'string' && Number(value) >= 1.2,
  email_obfuscation: (value) => value === 'off',
  rocket_loader: (value) => value === 'off',
})

const age = (value, now) => {
  const at = typeof value === 'string' ? Date.parse(value) : Number(value)
  return Number.isFinite(at) ? now - at : Infinity
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
// Cloudflare may answer the stored ingress with extra defaults; compare the parts we set.
const shape = (config) => ({
  ingress: (config?.ingress || []).map((rule) => ({ hostname: rule.hostname || null, service: rule.service })),
})

// mailReleased({ userId, host, days }): the owner's email when an address paused 120 days is released
// (release-mail.mjs builds it; null sends nothing).
export function createReconciler({ store, cf, service, now = Date.now, log = () => {}, notify = () => {}, mailReleased = null }) {
  const system = { kind: 'system' }
  const say = (line) => log(`[team-addresses] reconcile: ${line}`)
  const tell = async (message) => {
    try {
      await notify(message)
    } catch {
      // A notice that cannot be sent never stops the pass.
    }
  }
  const fixed = (claim, what, report) => {
    report.fixed.push(`${claim?._id || '-'}: ${what}`)
    return service.audit({ actor: system, action: 'reconcile_fix', claim, error: { code: what } })
  }

  // The step's name and a code for the log: Cloudflare's error codes and status, else the error's
  // own code or name. Never a message from a response body, never a header.
  const codeOf = (error) => {
    const cfCodes = Array.isArray(error?.errors) ? error.errors.map((entry) => entry.code).filter(Boolean) : []
    if (cfCodes.length) return cfCodes.join('+')
    if (error?.status) return `http_${error.status}`
    return `${error?.code || error?.name || 'error'}`.replace(/[^A-Za-z0-9_.+-]/g, '').slice(0, 40) || 'error'
  }
  async function step(report, label, fn) {
    try {
      await fn()
    } catch (error) {
      report.errors.push(`${label}: ${error?.message || error}`)
      report.steps.push({ step: label, code: codeOf(error), ...(error?.status && { status: error.status }) })
    }
  }

  async function run() {
    const t = now()
    const report = { fixed: [], reaped: [], suspended: [], resumed: [], mailed: [], noticed: [], zone: [], errors: [], steps: [], legacy: [], live: 0 }
    const instance = service.settings().instance

    // ---- finish what was left half-done --------------------------------------------------
    for (const doc of await store.claims.inStatuses(['releasing'])) await step(report, `release ${doc._id}`, () => service.release(doc, { actor: system }))
    for (const doc of await store.claims.needingCleanup()) await step(report, `cleanup ${doc._id}`, async () => {
      if (await service.compensate(doc)) await fixed(doc, 'cleaned_up', report)
    })
    for (const doc of await store.claims.inStatuses(['active', 'suspended']))
      if (doc.previousNames?.some((entry) => entry.until <= t)) await step(report, `rename ${doc._id}`, async () => {
        await service.finishRename(doc)
        await fixed(doc, 'rename_finished', report)
      })

    // ---- each live claim: status, drift, reaping --------------------------------------------
    const live = await store.claims.inStatuses(['pending', 'active', 'suspended'])
    report.live = live.length
    for (const doc of live) {
      await step(report, `claim ${doc._id}`, async () => {
        if (!doc.cf?.tunnelId) {
          if (age(doc.createdAt, t) > REAP.neverConnectedMs) {
            await service.release(doc, { actor: system })
            report.reaped.push(doc._id)
          }
          return
        }
        const tunnel = await cf.getTunnel(doc.cf.tunnelId)
        if (!tunnel) {
          say(`claim ${doc._id} lost its tunnel`)
          report.errors.push(`claim ${doc._id}: tunnel missing at Cloudflare`)
          report.steps.push({ step: `claim ${doc._id}`, code: 'tunnel_missing' })
          return
        }
        const connections = Array.isArray(tunnel.connections) ? tunnel.connections.length : 0
        const lastSeen = { at: t, connections, connectedAt: connections > 0 ? t : doc.lastSeen?.connectedAt ?? null }
        await store.claims.update(doc._id, { lastSeen })
        doc.lastSeen = lastSeen

        // Offline first: a claim about to be paused or released needs no repair.
        if (doc.status !== 'suspended') {
          if (!lastSeen.connectedAt && age(doc.createdAt, t) > REAP.neverConnectedMs) {
            await service.release(doc, { actor: system })
            report.reaped.push(doc._id)
            return
          }
          if (doc.status === 'active' && lastSeen.connectedAt && connections === 0 && age(lastSeen.connectedAt, t) > REAP.offlineSuspendMs) {
            Object.assign(doc, await service.suspendOffline(doc, { at: t }))
            report.suspended.push(doc._id)
            return
          }
        } else if (offlinePaused(doc)) {
          if (connections > 0) {
            Object.assign(doc, await service.resumeOffline(doc, { actor: system }))
            report.resumed.push(doc._id)
          } else if (age(doc.suspension?.at, t) > REAP.offlineReleaseMs) {
            const host = service.hostOf(doc.name)
            await service.release(doc, { actor: system })
            report.reaped.push(doc._id)
            // One email, even if Cloudflare leaves the release for the next pass.
            if (mailReleased && !doc.releaseMailAt) {
              await store.claims.update(doc._id, { releaseMailAt: t })
              try {
                if (await mailReleased({ userId: doc.ownerId, host, days: Math.round(REAP.offlineReleaseMs / DAY_MS) })) report.mailed.push(doc._id)
              } catch (error) {
                say(`release email for ${doc._id} not sent: ${error?.message || error}`)
              }
            }
            return
          }
        }

        // More than one connector client: someone else may hold a copy of the token.
        if (connections > 0 && doc.status === 'active') {
          const clients = await cf.listConnections(doc.cf.tunnelId)
          const distinct = new Set(clients.map((client) => client.id || client.client_id).filter(Boolean))
          if (distinct.size > 1 && age(doc.multiAlertAt || 0, t) > REAP.multiAlertMs) {
            await tell({ userId: doc.ownerId, subject: `More than one computer is serving ${service.hostOf(doc.name)}`, text: `${distinct.size} connectors are serving ${service.hostOf(doc.name)}. If you run only one Slatebox, run "slatebox address rotate" on it now: that stops every other copy.` })
            await store.claims.update(doc._id, { multiAlertAt: t })
            await fixed(doc, 'multiple_connectors_alerted', report)
          }
        }

        // Drift: what the tunnel serves, and the name's record.
        const hosts = [service.hostOf(doc.name), ...(doc.previousNames || []).map((entry) => service.hostOf(entry.name))]
        const want = doc.status === 'suspended' ? SUSPENDED_INGRESS : service.ingress(hosts)
        if (doc.status !== 'pending') {
          const have = await cf.getConfig(doc.cf.tunnelId)
          if (!same(shape(have), shape(want))) {
            await cf.putConfig(doc.cf.tunnelId, want)
            await fixed(doc, 'ingress_reset', report)
          }
          const record = await cf.findCname(hosts[0])
          if (!record) {
            const made = await cf.createCname({ name: hosts[0], content: tunnelTarget(doc.cf.tunnelId), comment: dnsCommentFor(instance, doc._id) })
            await store.claims.update(doc._id, { 'cf.dnsRecordId': made?.id || null })
            await fixed(doc, 'dns_recreated', report)
          } else if (record.content !== tunnelTarget(doc.cf.tunnelId)) {
            report.errors.push(`claim ${doc._id}: its DNS record points elsewhere`)
            report.steps.push({ step: `claim ${doc._id}`, code: 'dns_elsewhere' })
          }
        }
      })
    }

    // ---- orphans at Cloudflare ----------------------------------------------------------------
    // Only names that carry this instance are ever deleted. Another instance's are skipped without
    // a lookup; a legacy (unmarked) one is kept, and listed when no live claim here owns it.
    await step(report, 'orphan tunnels', async () => {
      for (const tunnel of await cf.listTunnels()) {
        const parsed = parseTunnelName(tunnel?.name)
        if (!parsed || (parsed.instance !== null && parsed.instance !== instance) || age(tunnel.created_at, t) < REAP.orphanAgeMs) continue
        const claim = await store.claims.get(parsed.claimId)
        if (claim && LIVE.includes(claim.status) && claim.cf?.tunnelId === tunnel.id) continue
        if (parsed.instance === null) {
          report.legacy.push(`tunnel ${tunnel.name} (${tunnel.id})`)
          continue
        }
        await cf.deleteConnections(tunnel.id)
        await cf.deleteTunnel(tunnel.id)
        await fixed(claim, 'orphan_tunnel_deleted', report)
      }
    })
    await step(report, 'orphan records', async () => {
      for (const record of await cf.listDns()) {
        const parsed = parseDnsComment(record?.comment)
        if (!parsed || (parsed.instance !== null && parsed.instance !== instance) || age(record.created_on, t) < REAP.orphanAgeMs) continue
        const claim = await store.claims.get(parsed.claimId)
        const ours = claim && LIVE.includes(claim.status) && (claim.cf?.dnsRecordId === record.id || (claim.previousNames || []).some((entry) => entry.dnsRecordId === record.id))
        if (ours) continue
        if (parsed.instance === null) {
          report.legacy.push(`record ${record.name} (${record.id})`)
          continue
        }
        await cf.deleteDns(record.id)
        await fixed(claim, 'orphan_record_deleted', report)
      }
    })

    // ---- the zone's own settings ----------------------------------------------------------------
    await step(report, 'zone', async () => {
      for (const [id, ok] of Object.entries(ZONE_EXPECT)) {
        const value = await cf.zoneSetting(id)
        if (!ok(value)) report.zone.push(`${id}=${value}`)
      }
    })

    const settings = service.settings()
    if (report.live >= settings.alertTunnels) say(`alert: ${report.live} live claims (alert at ${settings.alertTunnels}, cap ${settings.maxTunnels})`)
    // Near the cap: new claims stop at maxTunnels, and Cloudflare allows 1,000 tunnels an account.
    const nearCap = Math.ceil(settings.maxTunnels * REAP.nearCapShare)
    if (report.live >= nearCap) {
      say(`alert: ${report.live} live claims is ${Math.round((report.live / settings.maxTunnels) * 100)}% of the cap ${settings.maxTunnels}`)
      await step(report, 'capacity alert', async () => {
        const last = await store.flags.get('nearCapAlertAt')
        if (age(last || 0, t) <= REAP.nearCapAlertMs) return
        await store.flags.set('nearCapAlertAt', t, 'reconciler')
        await tell({ userId: null, subject: 'Team addresses near the tunnel cap', text: `${report.live} live team-address claims, ${Math.round((report.live / settings.maxTunnels) * 100)}% of the cap of ${settings.maxTunnels} (Cloudflare allows 1,000 tunnels an account). New claims stop at the cap. Raise cloudflare.teamClaims.maxTunnels only after Cloudflare raises the account's limit.` })
        report.noticed.push('capacity')
      })
    }
    if (report.zone.length) say(`zone settings drifted: ${report.zone.join(', ')}`)
    if (report.steps.some((entry) => entry.step === 'zone' && entry.status === 403)) say('zone settings unreadable (403): the Cloudflare token needs Zone Settings Read on the zone')
    if (report.legacy.length) say(`${report.legacy.length} unmarked team-address name(s) at Cloudflare with no live claim on this ${instance} server, kept (never reaped; an administrator decides): ${report.legacy.slice(0, 10).join(', ')}`)
    if (report.errors.length) {
      const failed = report.steps.slice(0, 10).map((entry) => `${entry.step} (${entry.code})`).join(', ')
      say(`${report.errors.length} step(s) failed; the next pass tries again: ${failed}`)
    }
    return report
  }

  return { run }
}
