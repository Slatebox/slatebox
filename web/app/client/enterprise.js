// The browser side of the enterprise loader (imports/api/client/enterprise-slots.mjs). Where the
// server says enterprise code runs (Slatebox Cloud, and every self-hosted install whose build carries
// it) it requests the enterprise chunk after start; elsewhere it requests nothing.
// On a page that opens a slate, "after start" means once the slate has drawn (or at the first key or click):
// the chunk is large and no first slate needs it, so it never shares a slow link with the canvas
// (imports/api/client/first-load.mjs afterFirstSlate).
import { Meteor } from 'meteor/meteor'
import { loadEnterpriseClient } from '../imports/api/client/enterprise-slots.mjs'
import { enterpriseState } from '../imports/api/common/edition.mjs'
import { afterFirstSlate } from '../imports/api/client/first-load.mjs'

Meteor.startup(() => {
  const load = () => loadEnterpriseClient({ settings: Meteor.settings, load: () => import('/enterprise/client') }).catch((error) =>
    console.warn('[enterprise]', error)
  )
  // Where it is locked nothing is fetched, so the slots settle at once.
  if (!enterpriseState(Meteor.settings).unlocked) load()
  else afterFirstSlate(window, load)
})
