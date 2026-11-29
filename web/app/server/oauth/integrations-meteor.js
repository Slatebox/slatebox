// The Meteor side of the automation services that sign in to Slatebox (integrations.mjs): their
// documents (oauthIntegrations), read by the OAuth server (oauth/meteor.js), /api/v1 (actions/mount.js)
// and Admin (actions/oauth-integrations.mjs), each change recorded in the AI control audit trail.
// Offered on Slatebox Cloud only: the published services sign in to app.slatebox.com.
import { Mongo } from 'meteor/mongo'
import { aiControlStore } from '../ai-control/index.mjs'
import { cloudOn } from '../cloud-lock-meteor'
import { createIntegrationClients } from './integrations.mjs'

export const OAuthIntegrations = new Mongo.Collection('oauthIntegrations')

const rows = {
  get: (id) => OAuthIntegrations.findOneAsync({ _id: id }),
  all: () => OAuthIntegrations.find({}).fetchAsync(),
  put: (id, { _id, ...doc }) => OAuthIntegrations.upsertAsync({ _id: id }, { $set: doc }),
}

export const integrationClients = createIntegrationClients({
  rows,
  available: () => cloudOn(),
  audit: (entry) => {
    // eslint-disable-next-line no-console
    console.log('[oauth]', JSON.stringify({ kind: entry.action, integration: entry.target.id, by: entry.actor?.userId ?? null, at: new Date().toISOString() }))
    return aiControlStore.record(entry)
  },
})
