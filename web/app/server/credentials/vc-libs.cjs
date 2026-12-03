// The signing libraries (jsonld-signatures, Data Integrity, the eddsa-rdfc-2022 cryptosuite), loaded
// through Node's own package resolver: the Meteor module loader does not resolve ESM-only packages
// that publish only "exports" (as methods/ai/sdk-chat.cjs does for the AI SDK). In a Meteor bundle
// they load from programs/server/npm; in the tests, from web/app/node_modules.
const { createRequire } = require('node:module')
const { join } = require('node:path')

const load = createRequire(typeof __meteor_bootstrap__ === 'undefined'
  ? __filename : join(__meteor_bootstrap__.serverDir, 'npm', 'package.json'))

exports.jsigs = load('jsonld-signatures')
exports.DataIntegrityProof = load('@digitalbazaar/data-integrity').DataIntegrityProof
exports.cryptosuite = load('@digitalbazaar/eddsa-rdfc-2022-cryptosuite').cryptosuite
