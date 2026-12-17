/* eslint-disable no-console */
// The Meteor side of Slatebox Cloud Connect on a self-hosted install (pairing.mjs): the one-row
// collection, Slatebox Cloud's address, who administers this server, the activity log and the methods
// Admin › Slatebox Cloud Connect calls. Plain Meteor methods, not registry actions, on purpose: they act
// for this server from its administrator's own session, with nothing a token, an MCP tool or an exec
// call should reach (like selfhost.* beside them).
//
// Off unless settings.public.selfhost.cloudConnect is true (installConnectOn) or the paid upgrade is
// offered (upgradeOn: it pays through the pairing), and never on Slatebox
// Cloud: then every method answers not_found and nothing here contacts Cloud. An install that is not
// paired never contacts Cloud either.
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { check, Match } from 'meteor/check'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import { WebApp } from 'meteor/webapp'
import { Permissions } from '../../imports/api/common/models'
import CONSTANTS from '../../imports/api/common/constants'
import { CONNECT_PATHS, CONNECT_SERVICES, CONNECT_SURFACES, CONNECT_VENDORS, installConnectOn } from '../../imports/api/common/connect-protocol.mjs'
import { CLOUD_ORIGIN } from '../../imports/api/common/selfhost-options.mjs'
import { upgradeOn } from '../../imports/api/common/selfhost-upgrade.mjs'
import { installHost } from '../enterprise-license.mjs'
import { loadMasterKey } from '../metering/vault.mjs'
import { audit } from '../audit/recorder.mjs'
import { createCloudClient } from '../selfhost-options/cloud-client.mjs'
import { ConnectError, createPairing } from './pairing.mjs'
import { connectHost } from './host.mjs'

const ConnectState = new Mongo.Collection('connectState')
const cloudOrigin = () => Meteor.settings.cloud?.origin || process.env.SLATEBOX_CLOUD_URL || CLOUD_ORIGIN
// on with its own switch, or for the paid upgrade, which pays through this server's pairing
// (selfhost-upgrade.mjs upgradeOn; pairing alone turns no service on)
const on = () => installConnectOn(Meteor.settings) || upgradeOn(Meteor.settings)

const isServerAdmin = async (userId) =>
  Boolean(userId && (await Permissions.findOneAsync({ userId, claimId: CONSTANTS.claims.uberMensch._id }, { fields: { _id: 1 } })))

let pairing = null
function pairingNow() {
  if (pairing) return pairing
  const host = installHost({ settings: Meteor.settings, env: process.env })
  pairing = createPairing({
    cloud: createCloudClient({ origin: cloudOrigin(), userAgent: `slatebox-server (${host})` }),
    state: {
      get: () => ConnectState.findOneAsync({ _id: 'connect' }),
      put: ({ _id, ...doc }) => ConnectState.rawCollection().replaceOne({ _id: 'connect' }, doc, { upsert: true }),
    },
    master: loadMasterKey(),
    isServerAdmin,
    install: {
      label: Meteor.settings.public?.instanceName || host,
      origin: new URL(Meteor.absoluteUrl()).origin,
      version: Meteor.settings.selfHosted?.version || null,
    },
    // fixed codes and counts only (server/audit/events.mjs group cloudConnect)
    audit: ({ action, userId, details }) => audit.record({ action, actor: userId ? { kind: 'person', userId } : { kind: 'system' }, via: 'app', scope: 'server', target: { type: 'server', name: 'This server' }, ...(details && { details }) }),
    // the enterprise broker's hooks, read when used (a build without enterprise code has none)
    grants: {
      revokeAll: (client) => connectHost.grantHooks().revokeAll?.(client),
      wipeAll: () => connectHost.grantHooks().wipeAll?.(),
    },
    log: (message, fields) => console.error('[cloud-connect]', message, JSON.stringify(fields || {})),
  })
  connectHost.setPairing(pairing)
  return pairing
}

const guard = (fn) =>
  async function wrapped(...args) {
    if (!on()) throw new Meteor.Error('not_found', 'Slatebox Cloud Connect is not on for this server.')
    try {
      return await fn.call(this, ...args)
    } catch (error) {
      if (error instanceof Meteor.Error) throw error
      if (error instanceof ConnectError || (typeof error?.code === 'string' && (error?.status ?? 400) < 500)) throw new Meteor.Error(error.code, error.message)
      console.error('[cloud-connect]', error?.code || error?.name || 'error')
      throw new Meteor.Error('failed', 'Something went wrong on this server. Try again.')
    }
  }

const METHODS = {
  'cloudConnect.status': guard(async function status() {
    return pairingNow().status(this.userId)
  }),
  'cloudConnect.start': guard(async function start() {
    return pairingNow().start(this.userId)
  }),
  'cloudConnect.follow': guard(async function follow() {
    return pairingNow().follow(this.userId)
  }),
  'cloudConnect.cancel': guard(async function cancel() {
    return pairingNow().cancel(this.userId)
  }),
  'cloudConnect.disconnect': guard(async function disconnect() {
    return pairingNow().disconnect(this.userId)
  }),
  'cloudConnect.remote': guard(async function remote() {
    return pairingNow().remote(this.userId)
  }),
  'cloudConnect.setServices': guard(async function setServices(services) {
    check(services, Object.fromEntries(CONNECT_SERVICES.map((name) => [name, Match.Maybe(Boolean)])))
    return pairingNow().setServices(this.userId, services)
  }),
  'cloudConnect.setVendorSource': guard(async function setVendorSource(vendor, source) {
    check(vendor, Match.Where((v) => typeof v === 'string' && Object.hasOwn(CONNECT_VENDORS, v)))
    check(source, Match.OneOf('own', 'connect'))
    return pairingNow().setVendorSource(this.userId, vendor, source)
  }),
  'cloudConnect.bindRelay': guard(async function bindRelay(surface, options) {
    check(surface, Match.Where((s) => typeof s === 'string' && CONNECT_SURFACES.includes(s)))
    check(options, Match.Maybe({ fallback: Match.Maybe(String), on: Match.Maybe(Boolean) }))
    return pairingNow().bindRelay(this.userId, surface, { fallback: options?.fallback ?? null, on: options?.on !== false })
  }),
}
Meteor.methods(METHODS)

// The panel polls follow every second or two while signing in; everything else is a click.
DDPRateLimiter.addRule({ type: 'method', name: 'cloudConnect.follow', userId: () => true }, 120, 60_000)
DDPRateLimiter.addRule({ type: 'method', name: (name) => typeof name === 'string' && name.startsWith('cloudConnect.') && name !== 'cloudConnect.follow', userId: () => true }, 30, 60_000)

Meteor.startup(() => {
  if (!on()) return
  pairingNow()
  // This server's public signing keys, so Slatebox Cloud can confirm a public address is this server's
  // (only while pairing or paired; nothing secret, and nothing at all while Connect is off).
  WebApp.connectHandlers.use(CONNECT_PATHS.wellKnown, (req, res) => {
    const answer = (status, body) => {
      res.statusCode = status
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.setHeader('Cache-Control', 'no-store')
      res.end(JSON.stringify(body))
    }
    if (req.method !== 'GET' || !on()) return answer(404, { error: 'not_found' })
    pairingNow().wellKnown().then((keys) => answer(keys ? 200 : 404, keys || { error: 'not_found' }), () => answer(404, { error: 'not_found' }))
  })
  console.log('[cloud-connect] Slatebox Cloud Connect is on for this server (pairing is up to its administrator)')
})
