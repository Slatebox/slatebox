/* eslint-disable no-console */
// The Meteor side of Slatebox Cloud's license keys for self-hosted servers (issuer.mjs, routes.mjs):
// the collections, Cloud's signing key from its server-side settings, the device sign-in's token
// check, and the route. Answers only on Slatebox Cloud (its own key) with settings.licenses.signer set.
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { Random } from 'meteor/random'
import { createPrivateKey } from 'node:crypto'
import { Audit, Organizations } from '../../imports/api/common/models'
import apiTokenService from '../api-token-auth.mjs'
import { cloudOn } from '../cloud-lock-meteor'
import { licenseSignerProblem, signLicense } from '../enterprise-license.mjs'
import { createWindowCounter, LICENSE_SCOPE } from '../oauth/device.mjs'
import { device } from '../oauth/meteor'
import { createLicenseIssuer, ensureLicenseIndexes, licenseIssuerConfigured, trialDaysFrom } from './issuer.mjs'
import { createHostProver } from './host-proof.mjs'
import { mountLicenseRoutes } from './routes.mjs'
import { createServerUpgrade } from './server-upgrade.mjs'
import { stripeClient } from '../methods/wallet'
import { businessDeps } from '../methods/business'
import { afterBusinessSync, syncBusinessSubscription } from '../business-billing.mjs'

export const Licenses = new Mongo.Collection('enterpriseLicenses')
const LicenseCounters = new Mongo.Collection('enterpriseLicenseCounters')

// licenseIssuerConfigured refuses a signer that is not allowed here (a production key off the production
// root URL): then nothing is issued, neither trials nor bought keys, and startup says why.
const gate = () => cloudOn() && licenseIssuerConfigured(Meteor.settings, process.env)

let issuer = null
const issuerNow = () => {
  if (issuer) return issuer
  const { kid, privateKey } = Meteor.settings.licenses.signer
  const key = createPrivateKey(privateKey)
  issuer = createLicenseIssuer({
    licenses: Licenses.rawCollection(),
    sign: (payload) => signLicense(payload, { kid, privateKey: key }),
    counter: createWindowCounter({ collection: LicenseCounters.rawCollection() }),
    // A trial's host proves it is the asker: https://<host>/.well-known/slatebox-license-proof/<id>.
    prover: createHostProver(),
    trialDays: trialDaysFrom(Meteor.settings),
    audit: (entry) => Audit.insertAsync({ ...entry, created: Date.now() }),
    newId: () => Random.id(),
  })
  return issuer
}

// The one-click upgrade of a self-hosted server (server-upgrade.mjs), sold through the signed routes of
// Slatebox Cloud Connect (enterprise/server/connect-hub/routes.mjs): on Cloud, with the signing key and a Stripe
// secret key. The browser on the server gets Cloud's publishable key (public by design) with each session.
const upgradeGate = () => gate() && Boolean(Meteor.settings.stripePrivateKey)
let upgrade = null
export function serverUpgradeNow() {
  if (!upgradeGate()) return null
  if (upgrade) return upgrade
  const { kid, privateKey } = Meteor.settings.licenses.signer
  const key = createPrivateKey(privateKey)
  upgrade = createServerUpgrade({
    stripe: stripeClient(),
    licenses: Licenses.rawCollection(),
    sign: (payload) => signLicense(payload, { kid, privateKey: key }),
    settings: () => Meteor.settings,
    publishableKey: () => Meteor.settings.public?.stripe?.publishableKey || null,
    // the Cloud team the server is paired with: its owner pays (their address on the receipt)
    async teamOf(orgId) {
      if (!orgId) return null
      const org = await Organizations.findOneAsync({ _id: orgId }, { fields: { name: 1, business: 1 } })
      const owner = await Meteor.users.findOneAsync({ orgId, isOrgOwner: true }, { fields: { emails: 1 } })
      return { name: org?.name || '', business: org?.business || null, email: owner?.emails?.[0]?.address || null, userId: owner?._id || null }
    },
    // a paid move: Business is written for the team at once (the webhook does it again, harmlessly)
    async syncBusiness(subscriptionId, orgId) {
      const deps = businessDeps()
      await afterBusinessSync(deps, await syncBusinessSubscription(deps, subscriptionId, { orgId }))
    },
    audit: (entry) => Audit.insertAsync({ ...entry, created: Date.now() }),
  })
  return upgrade
}

/** A live on-prem license bought for this Cloud team's paired server: its seats, for the shared allowance. */
export async function onpremSeats(orgId) {
  if (!orgId) return 0
  const today = new Date().toISOString().slice(0, 10)
  const rows = await Licenses.rawCollection().find({ orgId, source: 'purchase', kind: 'on-prem', revokedAt: null, expiresAt: { $gte: today } }, { projection: { seats: 1 } }).toArray()
  return rows.reduce((most, row) => Math.max(most, Number.isInteger(row.seats) ? row.seats : 0), 0)
}

/** The Cloud teams with a live on-prem license bought for a paired server. */
export async function onpremOrgs() {
  const today = new Date().toISOString().slice(0, 10)
  const ids = await Licenses.rawCollection().distinct('orgId', { source: 'purchase', kind: 'on-prem', revokedAt: null, expiresAt: { $gte: today } })
  return new Set(ids.filter((id) => typeof id === 'string'))
}

async function authenticate(req) {
  const found = await apiTokenService.authenticateApiRequest(req, { audience: device.resourceFor('slatebox-server', 'license') })
  if (!found || !found.token.scopes?.includes(LICENSE_SCOPE)) return null
  const user = await Meteor.users.findOneAsync(found.account._id, { fields: { emails: 1 } })
  return { _id: found.account._id, email: user?.emails?.[0]?.address || null, deviceGrantId: found.token.deviceGrantId ?? null }
}

export function mountLicenses(app) {
  mountLicenseRoutes(app, {
    gate,
    issuer: issuerNow,
    authenticate,
    offer: () => ({ trialDays: trialDaysFrom(Meteor.settings) }),
    report: (caller, outcome) => (caller?.deviceGrantId ? device.report({ grantId: caller.deviceGrantId, userId: caller._id, ...outcome }) : undefined),
    log: (line) => console.error('[licenses]', line),
  })
}

Meteor.startup(async () => {
  await LicenseCounters.rawCollection().createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }).catch(() => {})
  const refused = licenseSignerProblem({ settings: Meteor.settings, env: process.env })
  if (refused) console.error(`[licenses] NOT issuing license keys: settings.licenses.signer is refused here (${refused}); a production key signs only on the production root URL`)
  if (!gate()) return
  await ensureLicenseIndexes(Licenses.rawCollection()).catch((error) => console.error('[licenses] indexes', error?.message))
  console.log(`[licenses] issuing enterprise license keys to self-hosted servers (trials ${trialDaysFrom(Meteor.settings)} days)`)
})
