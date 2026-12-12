// svgo, loaded through Node's own package resolver (Dependabot #81). svgo 4 publishes only "exports",
// no "main", and the Meteor server resolver reads "main" only: a plain `import { optimize } from 'svgo'`
// built, then died at boot with "Cannot find module 'svgo'" (small train 5, 2026-12-04). In a Meteor
// bundle svgo loads from programs/server/npm; under node --test, from web/app/node_modules (as
// credentials/vc-libs.cjs and methods/ai/sdk-chat.cjs do). Server code imports optimize from here,
// never from 'svgo' (scripts/svgo-loader.test.mjs).
const { createRequire } = require('node:module')
const { join } = require('node:path')

/* eslint-disable camelcase, no-undef */
const load = createRequire(typeof __meteor_bootstrap__ === 'undefined'
  ? __filename : join(__meteor_bootstrap__.serverDir, 'npm', 'package.json'))
/* eslint-enable camelcase, no-undef */

exports.optimize = load('svgo').optimize
