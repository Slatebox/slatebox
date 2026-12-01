// The Meteor side of discovery.mjs: this server's install key (made once, its private key sealed with
// SLATEBOX_KEY_ENCRYPTION_KEY in systemSettings 'installIdentity'), the version from the image's
// identity.json, and the phones state, for /.well-known/slatebox and /mobile.
import { readFileSync } from 'node:fs'
import { Meteor } from 'meteor/meteor'
import { SystemSettings } from '../../imports/api/common/models'
import { loadMasterKey } from '../metering/vault.mjs'
import { currentPhones } from './phones-meteor'
import { INSTALL_KEY_ID, mountMobileDiscovery as mount, newInstallKey, openInstallKey } from './discovery.mjs'

let version
function imageVersion() {
  if (version === undefined) {
    try {
      version = JSON.parse(readFileSync('/opt/slatebox/identity.json', 'utf8')).version || null
    } catch {
      version = null
    }
  }
  return version
}

let key
async function installKey() {
  if (key !== undefined) return key
  const master = loadMasterKey()
  if (!master) {
    key = null
    return key
  }
  let stored = await SystemSettings.findOneAsync({ _id: INSTALL_KEY_ID })
  if (!stored) {
    // Two processes starting together: the first insert wins and both read it back.
    await SystemSettings.rawCollection().updateOne({ _id: INSTALL_KEY_ID }, { $setOnInsert: newInstallKey({ master }) }, { upsert: true })
    stored = await SystemSettings.findOneAsync({ _id: INSTALL_KEY_ID })
  }
  key = openInstallKey({ master, stored })
  // eslint-disable-next-line no-console
  if (!key) console.error('[mobile] the install key does not open with this SLATEBOX_KEY_ENCRYPTION_KEY; /.well-known/slatebox leaves it out')
  return key
}

export function mountMobileDiscovery(app) {
  mount(app, {
    state: async () => ({ settings: Meteor.settings, phones: await currentPhones(), version: imageVersion(), key: await installKey() }),
  })
}
