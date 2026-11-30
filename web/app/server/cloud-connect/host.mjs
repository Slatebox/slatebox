// Where the MIT side and the enterprise side of Slatebox Cloud Connect meet on an install, without
// importing each other's Meteor code: the MIT pairing (meteor.js) puts itself here, and the enterprise
// broker (enterprise/server/connect) puts the hooks Disconnect and a removal on Cloud call (revoke
// every grant made through Cloud, or wipe them here). Either side may be absent: a build without
// enterprise code pairs for the model and listen relays only. MIT, pure.
let pairing = null
let grantHooks = {}

export const connectHost = Object.freeze({
  /** The running pairing (pairing.mjs createPairing), or null where Connect is off. */
  pairing: () => pairing,
  setPairing(value) {
    pairing = value || null
  },
  /** { revokeAll(client), wipeAll() } from the enterprise broker. */
  grantHooks: () => grantHooks,
  setGrantHooks(hooks) {
    grantHooks = hooks && typeof hooks === 'object' ? hooks : {}
  },
})
