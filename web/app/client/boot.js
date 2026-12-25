/* eslint-disable global-require, import/no-dynamic-require, import/extensions */
// The browser's entry (package.json meteor.mainModule): the app's start in slices (imports/api/client/boot-slices.mjs).
// First what must come first: the build pin, before any import() (client/arch-pin.js), and the engine's stylesheet before
// the app's own (client/main.jsx says why). Then the first load's costly modules a few at a time
// (imports/api/client/boot-warm.mjs), and last client/main.jsx, the app itself. Meteor.startup waits for all of it.
// Plain CommonJS on purpose: the module's exports are the start itself (asMainModule).
require('./arch-pin')
// A browser that refuses the page a storage: a stand-in for as long as the page is open, before any module reads it.
require('../imports/api/client/page-storage.mjs').standInForStorage(window)
require('slateboxjs/dist/slateboxjs.css')
// Back from a sign-in at a provider: the page's address gets a project link's key back before any module reads it.
require('../imports/api/client/signin-return')
const { runInSlices, browserPause, asMainModule } = require('../imports/api/client/boot-slices.mjs')
const { BOOT_WARM } = require('../imports/api/client/boot-warm.mjs')

const now = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now())
const hidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden'

module.exports = asMainModule(runInSlices(
  BOOT_WARM.map((id) => () => require(id)),
  () => require('./main.jsx'),
  // (the first slice in a task of its own: the bundle's script is already the longest task, boot-slices.mjs pauseFirst)
  { now, pause: browserPause(typeof window !== 'undefined' ? window : undefined), hidden, ids: BOOT_WARM, pauseFirst: true },
))
