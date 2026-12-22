// The very copy of @xmldom/xmldom that @node-saml/node-saml parses with: found from there, through Node's own resolver
// (as native.cjs does), from the server bundle's node_modules under Meteor and from the app's under node --test.
const { createRequire } = require('node:module')
const { join } = require('node:path')

/* eslint-disable camelcase, no-undef */
const load = createRequire(typeof __meteor_bootstrap__ === 'undefined'
  ? __filename : join(__meteor_bootstrap__.serverDir, 'npm', 'package.json'))
/* eslint-enable camelcase, no-undef */

module.exports = createRequire(load.resolve('@node-saml/node-saml'))('@xmldom/xmldom')
