// The browser side of the enterprise loader (imports/api/client/enterprise-slots.mjs). Where the
// server says enterprise code runs (Slatebox Cloud, and every self-hosted install whose build carries
// it) it requests the enterprise chunk after start; elsewhere it requests nothing.
// On a page that opens a slate, "after start" means once the slate has drawn (or at the first key or click):
// the chunk is large and no first slate needs it, so it never shares a slow link with the canvas
// (imports/api/client/first-load.mjs afterFirstSlate). Its modules are evaluated in slices (imports/api/client/sliced-import.mjs):
// one go was 0.5 s of a phone's main thread on the public pages.
import { Meteor } from 'meteor/meteor'
import { Tracker } from 'meteor/tracker'
import { loadEnterpriseClient } from '../imports/api/client/enterprise-slots.mjs'
import { enterpriseState } from '../imports/api/common/edition.mjs'
import { outsideAppsFor } from '../imports/api/client/outside-apps.mjs'
import { afterFirstSlate, startPage } from '../imports/api/client/first-load.mjs'
import { slicedImport } from '../imports/api/client/sliced-import-meteor'

Meteor.startup(() => {
  Tracker.autorun(() => outsideAppsFor(Meteor.user({ fields: { classroom: 1 } })))
  const load = () => loadEnterpriseClient({ settings: Meteor.settings, load: () => slicedImport(module, '/enterprise/client', () => import('/enterprise/client')) }).catch((error) =>
    console.warn('[enterprise]', error)
  )
  // Where it is locked nothing is fetched, so the slots settle at once. On the start page the canvas follows the page itself,
  // and this chunk stays behind the canvas, and behind the slate somebody opens meanwhile: that one's own later imports
  // would wait for this chunk (first-load.mjs startLine).
  if (!enterpriseState(Meteor.settings).unlocked) load()
  else afterFirstSlate(window, () => startPage.slate().then((came) => (came ? afterFirstSlate(window, load, { press: false }) : load())))
})
