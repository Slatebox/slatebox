/* eslint-disable no-console */
// The Meteor side of the header's Move to Cloud on a self-hosted install (service.mjs): the
// collections, Slatebox Cloud's address, who administers this server and the team, and the methods
// the panel calls. Plain Meteor methods, not registry actions, on purpose: they act for this server
// (its team leaving for Cloud) from its administrator's own session, with nothing a token, an MCP
// tool or an exec call should reach (like enterprise.status beside them).
//
// Slatebox Cloud's address: settings.cloud.origin, else SLATEBOX_CLOUD_URL (as the CLI reads it),
// else https://app.slatebox.com. On Slatebox Cloud itself every method but selfhost.status refuses.
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { check, Match } from 'meteor/check'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import { Organizations, Permissions, ProjectAccess, Projects, Slates, SystemSettings } from '../../imports/api/common/models'
import CONSTANTS from '../../imports/api/common/constants'
import { editionOf } from '../../imports/api/common/edition.mjs'
import { CLOUD_ORIGIN } from '../../imports/api/common/selfhost-options.mjs'
import { installHost, installLicenseKeys } from '../enterprise-license.mjs'
import { teamTransfer } from '../team-export/meteor'
import { createCloudClient } from './cloud-client.mjs'
import { createMoveService, MoveError, stillIn } from './service.mjs'
import { countServerSeats, createUpgradeService, notChargedOf, UpgradeError } from './upgrade.mjs'
import { upgradeOn } from '../../imports/api/common/selfhost-upgrade.mjs'
import { connectHost } from '../cloud-connect/host.mjs'
import { singleton } from '../singleton'
import { departedHolds } from '../roster/departed-meteor.js'
import { namedTeam } from '../teams/named-team.mjs'

const MoveFlows = new Mongo.Collection('selfhostFlows')
const MOVED_ROW = 'movedToCloud'
const UPGRADE_ROW = 'serverUpgrade'

const cloudOrigin = () => Meteor.settings.cloud?.origin || process.env.SLATEBOX_CLOUD_URL || CLOUD_ORIGIN
const onCloud = () => editionOf(Meteor.settings) === 'cloud'

const isServerAdmin = async (userId) =>
  Boolean(userId && (await Permissions.findOneAsync({ userId, claimId: CONSTANTS.claims.uberMensch._id }, { fields: { _id: 1 } })))
const isTeamAdmin = async (user) =>
  Boolean(user?.orgId && (await Permissions.findOneAsync({ userId: user._id, orgId: user.orgId, claimId: CONSTANTS.claims.admin._id }, { fields: { _id: 1 } })) && !(await departedHolds.heldTeam(user._id, user.orgId)))

const flows = {
  insert: (doc) => MoveFlows.insertAsync(doc),
  get: (id) => MoveFlows.findOneAsync({ _id: id }),
  set: (id, fields) => MoveFlows.updateAsync({ _id: id }, { $set: fields }),
  latest: (kind) => MoveFlows.findOneAsync({ kind }, { sort: { createdAt: -1 } }),
  moved: (userId) => MoveFlows.find({ kind: 'move', state: 'moved', userId }, { sort: { createdAt: -1 }, limit: 50 }).fetchAsync(),
}

// The one-click upgrade and the paid move (upgrade.mjs): every payment step goes to Slatebox Cloud
// through this server's Cloud Connect pairing (signed with its own key); this server holds no payment keys.
let upgrade = null
function upgradeNow() {
  if (upgrade) return upgrade
  upgrade = createUpgradeService({
    async connection() {
      const pairing = connectHost.pairing()
      if (!pairing) return null
      return { paired: Boolean(await pairing.current()), client: pairing.client }
    },
    isServerAdmin,
    countSeats: () => countServerSeats({ users: Meteor.users.rawCollection(), projectAccess: ProjectAccess.rawCollection(), projects: Projects.rawCollection() }),
    moveSeats: async (userId, teamId) => {
      const { seats, turnedOff } = await teamTransfer.preflight(userId, { inTeam: named(teamId) })
      return { seats: Math.max(1, seats), turnedOff }
    },
    store: {
      get: () => SystemSettings.findOneAsync({ _id: UPGRADE_ROW }),
      set: (fields) => SystemSettings.upsertAsync({ _id: UPGRADE_ROW }, { $set: fields }),
    },
    host: installHost({ settings: Meteor.settings, env: process.env }),
    // production keys only, unless this install's environment says it is paired with TEST Cloud on purpose
    keys: installLicenseKeys({ env: process.env }),
    log: (message, fields) => console.error('[selfhost-upgrade]', message, JSON.stringify(fields || {})),
  })
  return upgrade
}

// the team the panel shows, checked on the read each step makes of the person (teams/named-team.mjs)
const named = (teamId) => (current) => namedTeam(current, teamId, { here: true })

let service = null
function serviceNow() {
  if (service) return service
  const host = installHost({ settings: Meteor.settings, env: process.env })
  service = createMoveService({
    cloud: createCloudClient({ origin: cloudOrigin(), userAgent: `slatebox-server (${host})` }),
    flows,
    isServerAdmin,
    preflight: (userId, teamId) => teamTransfer.preflight(userId, { inTeam: named(teamId) }),
    async exportStream(userId, teamId, passphrase, onEnd) {
      const issued = await teamTransfer.startExport(userId, { inTeam: stillIn(teamId), apart: true }) // server to server: the passphrase is in no file
      const ticket = new URL(issued.downloadUrl).pathname.split('/').pop()
      const { stream } = await teamTransfer.openExport(ticket, passphrase, { onEnd })
      return stream
    },
    listSlates: (userId, teamId, options) => teamTransfer.listSlates(userId, { ...options, inTeam: stillIn(teamId) }),
    slatesStream: (userId, teamId, ids, passphrase, onEnd) => teamTransfer.openSlates(userId, ids, passphrase, { onEnd, inTeam: stillIn(teamId) }),
    teamOf: async (userId) => (await Meteor.users.findOneAsync({ _id: userId }, { fields: { orgId: 1 } }))?.orgId || null,
    teamsOfSlates: (ids) => Slates.rawCollection().distinct('orgId', { _id: { $in: ids } }),
    install: { label: Meteor.settings.public?.instanceName || host },
    // payment first (owner, 2026-12-16), unless the upgrade is switched off (settings.public.selfhostUpgrade false)
    paid: async () => (upgradeOn(Meteor.settings) ? upgradeNow().movePaid() : true),
    spent: async () => (upgradeOn(Meteor.settings) ? upgradeNow().moveSpent() : undefined),
    log: (message, fields) => console.error('[selfhost]', message, JSON.stringify(fields)),
  })
  return service
}

const signedIn = async () => {
  const userId = Meteor.userId()
  const user = userId ? await Meteor.users.findOneAsync(userId, { fields: { isAnonymous: 1, orgId: 1 } }) : null
  if (!user || user.isAnonymous) throw new Meteor.Error('sign_in_required', 'Sign in first.')
  return user
}
const selfHosted = () => {
  if (onCloud()) throw new Meteor.Error('cloud', 'This is Slatebox Cloud already.')
}
const upgradeSwitch = () => {
  if (!upgradeOn(Meteor.settings)) throw new Meteor.Error('not_found', 'Upgrades are switched off on this server.')
}
// The service's refusals reach the panel with their own code and words.
const asMeteor = (fn) =>
  async function wrapped(...args) {
    try {
      return await fn.apply(this, args)
    } catch (error) {
      if (error instanceof Meteor.Error) throw error
      if (error instanceof MoveError || error instanceof UpgradeError || (typeof error?.code === 'string' && error?.status < 500)) throw new Meteor.Error(error.code, error.message)
      console.error('[selfhost]', error?.stack || error)
      throw new Meteor.Error('failed', 'Something went wrong on this server. Try again.')
    }
  }
const flowId = Match.Where((value) => typeof value === 'string' && /^[a-f0-9]{24}$/.test(value))

Meteor.methods({
  // What the header and the panel show: who is asking, the team, and the move under way.
  'selfhost.status': asMeteor(async function status() {
    const user = await signedIn()
    const edition = editionOf(Meteor.settings)
    const moved = await SystemSettings.findOneAsync({ _id: MOVED_ROW }, { fields: { url: 1, teamName: 1, banner: 1 } })
    const base = { edition, moved: moved?.banner ? { url: moved.url, teamName: moved.teamName || null } : null }
    if (edition === 'cloud') return { ...base, serverAdmin: false }
    const serverAdmin = await isServerAdmin(user._id)
    const teamAdmin = await isTeamAdmin(user)
    const org = user.orgId ? await Organizations.findOneAsync({ _id: user.orgId }, { fields: { name: 1 } }) : null
    if (!serverAdmin) return { ...base, serverAdmin: false, teamAdmin, team: org ? { name: org.name || '' } : null }
    const team = teamAdmin ? await teamTransfer.preflight(user._id).catch(() => null) : null
    return {
      ...base,
      serverAdmin: true,
      teamAdmin,
      team: team ? { name: team.team?.name || org?.name || '', members: team.seats, notCharged: notChargedOf(team.turnedOff), slates: team.slates, staysBehind: team.staysBehind ?? null } : org ? { name: org.name || '' } : null,
      cloudOrigin: new URL(cloudOrigin()).origin,
      move: await serviceNow().latest(user._id),
      // the slates that move left out, by the names of those this person can open
      left: teamAdmin ? await serviceNow().leftSlates(user._id).catch(() => null) : null,
      upgrade: upgradeOn(Meteor.settings) ? await upgradeNow().status(user._id).catch(() => null) : null,
      movedSaved: moved ? { url: moved.url, banner: Boolean(moved.banner) } : null,
    }
  }),
  'selfhost.startMove': asMeteor(async function startMove(options) {
    check(options, Match.Maybe({ replaceWaiting: Match.Maybe(Boolean), teamId: Match.Maybe(String) }))
    selfHosted()
    const user = await signedIn()
    return serviceNow().startMove(user._id, { replaceWaiting: Boolean(options?.replaceWaiting), teamId: options?.teamId })
  }),
  'selfhost.resumeMove': asMeteor(async function resumeMove(id, options) {
    check(id, flowId)
    check(options, Match.Maybe({ replaceWaiting: Match.Maybe(Boolean), teamId: Match.Maybe(String) }))
    selfHosted()
    const user = await signedIn()
    return serviceNow().resumeMove(user._id, id, { replaceWaiting: options?.replaceWaiting, teamId: options?.teamId })
  }),
  'selfhost.confirmMove': asMeteor(async function confirmMove(id, options) {
    check(id, flowId)
    check(options, Match.Maybe({ invite: Match.Maybe(Boolean) }))
    selfHosted()
    const user = await signedIn()
    const flow = await serviceNow().confirmMove(user._id, id, { invite: options?.invite !== false })
    return flow
  }),
  'selfhost.cancel': asMeteor(async function cancel(id) {
    check(id, flowId)
    selfHosted()
    const user = await signedIn()
    return serviceNow().cancel(user._id, id)
  }),
  'selfhost.follow': asMeteor(async function follow(id) {
    check(id, flowId)
    selfHosted()
    const user = await signedIn()
    const flow = await serviceNow().follow(user._id, id)
    // A move that went live: remembered for the banner the administrator may switch on.
    if (flow?.kind === 'move' && flow.state === 'moved' && flow.cloudUrl)
      await SystemSettings.upsertAsync({ _id: MOVED_ROW }, { $set: { url: flow.cloudUrl, teamName: flow.report?.team || flow.team?.name || null, at: new Date() }, $setOnInsert: { banner: false } })
    return flow
  }),
  // After a move: the slates it left out, sent once more to the same team there. Resumed, made live, canceled and followed by
  // the move's own methods above.
  'selfhost.leftSlates': asMeteor(async function leftSlates() {
    selfHosted()
    return serviceNow().leftSlates((await signedIn())._id)
  }),
  'selfhost.findSlates': asMeteor(async function findSlates(search) {
    check(search, Match.Where((value) => typeof value === 'string' && value.length <= 100))
    selfHosted()
    return serviceNow().findSlates((await signedIn())._id, search)
  }),
  'selfhost.sendSlates': asMeteor(async function sendSlates(ids) {
    check(ids, Match.Where((value) => Array.isArray(value) && value.length <= 500 && value.every((id) => typeof id === 'string' && id.length > 0 && id.length <= 64)))
    selfHosted()
    return serviceNow().startSlates((await signedIn())._id, ids)
  }),
  'selfhost.closeLeftNotice': asMeteor(async function closeLeftNotice() {
    selfHosted()
    await serviceNow().closeNotice((await signedIn())._id)
  }),
  // The one-click upgrade and the paid move: Stripe's amounts, a checkout for the sheet, and whether
  // it is paid (Slatebox Cloud says so; the browser's word is never taken).
  'selfhost.upgradePrices': asMeteor(async function upgradePrices() {
    selfHosted()
    upgradeSwitch()
    const user = await signedIn()
    return upgradeNow().prices(user._id)
  }),
  'selfhost.upgradeCheckout': asMeteor(async function upgradeCheckout(options) {
    check(options, { kind: Match.OneOf('server', 'move'), teamId: Match.Maybe(String), interval: Match.OneOf('month', 'year'), attemptId: String })
    selfHosted()
    upgradeSwitch()
    const user = await signedIn()
    return upgradeNow().checkout(user._id, options)
  }),
  'selfhost.upgradeConfirm': asMeteor(async function upgradeConfirm(options) {
    check(options, { kind: Match.OneOf('server', 'move'), sessionId: String })
    selfHosted()
    upgradeSwitch()
    const user = await signedIn()
    return upgradeNow().confirm(user._id, options)
  }),
  // After a move: a banner for everyone on this server, pointing at the team on Slatebox Cloud.
  // Nothing here is deleted or locked; the administrator switches it on and off.
  'selfhost.movedBanner': asMeteor(async function movedBanner(on) {
    check(on, Boolean)
    selfHosted()
    const user = await signedIn()
    if (!(await isServerAdmin(user._id))) throw new Meteor.Error('admin_required', 'Only an administrator of this server can do this.')
    const row = await SystemSettings.findOneAsync({ _id: MOVED_ROW })
    if (!row?.url) throw new Meteor.Error('not_moved', 'No team has moved to Slatebox Cloud from this server yet.')
    await SystemSettings.updateAsync({ _id: MOVED_ROW }, { $set: { banner: on } })
    return { banner: on }
  }),
})

// The panel follows a move every second or two.
DDPRateLimiter.addRule({ type: 'method', name: 'selfhost.follow', connectionId: () => true }, 90, 60 * 1000)
DDPRateLimiter.addRule({ type: 'method', name: 'selfhost.findSlates', connectionId: () => true }, 60, 60 * 1000)
for (const name of ['selfhost.startMove', 'selfhost.resumeMove', 'selfhost.confirmMove', 'selfhost.cancel', 'selfhost.movedBanner', 'selfhost.leftSlates', 'selfhost.sendSlates', 'selfhost.closeLeftNotice', 'selfhost.upgradePrices', 'selfhost.upgradeCheckout', 'selfhost.upgradeConfirm'])
  DDPRateLimiter.addRule({ type: 'method', name, connectionId: () => true }, 20, 60 * 1000)

Meteor.startup(async () => {
  await MoveFlows.rawCollection().createIndex({ kind: 1, createdAt: -1 }).catch(() => {})
  // An upgraded server keeps its license current (renewals) and its seats in step with its people, daily. Soon after a
  // start too: a server updated more often than daily never reaches its 24th hour (still once a day in all, singleton.js)
  if (!onCloud() && upgradeOn(Meteor.settings)) {
    singleton('selfhostUpgrade.refresh', 24 * 60 * 60_000, async () => {
      const service = upgradeNow()
      if (!(await service.plan())) return
      await service.syncPeople().catch((error) => console.error('[selfhost-upgrade] seats', error?.code || error?.message))
      await service.refresh().catch((error) => console.error('[selfhost-upgrade] refresh', error?.code || error?.message))
    }, { firstAfterMs: 10 * 60_000 })
  }
})
