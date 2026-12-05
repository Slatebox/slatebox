// The growth funnel's library steps from the item page (growth tick 56; imports/api/common/growth.mjs LIBRARY_STEPS):
// the page opened and a copy made, each as '<screen>-<item kind>' ('phone' or 'wide'), so a read can tell phone visitors
// who open a library item and get their own copy from wide screens. Slatebox Cloud only; nothing with Do Not Track or
// Global Privacy Control, nothing from a crawler or headless browser (unless it is our own probe). The page's open is
// sent once per item in a tab (sessionStorage), a copy each time one is made (the server keeps an account's once).
import { Meteor } from 'meteor/meteor'
import CONSTANTS from '../../../api/common/constants'
import { growthOn, libraryStepKind, privacySignal, readRemembered, uncountedBrowser } from '../../../api/common/growth.mjs'

const seenKey = (itemId) => `sb-library-open:${itemId}`

export default function reportLibraryStep(step, item, { phone = false } = {}) {
  try {
    const kind = libraryStepKind(`${phone ? 'phone' : 'wide'}-${item?.kind}`)
    if (!kind || !item?.id || !growthOn(Meteor.settings) || privacySignal()) return
    const remembered = readRemembered()
    if (uncountedBrowser({ location: window.location, remembered })) return
    if (step === 'open') {
      try {
        if (sessionStorage.getItem(seenKey(item.id))) return
        sessionStorage.setItem(seenKey(item.id), '1')
      } catch { /* blocked storage: sent for this load */ }
    }
    Meteor.callAsync(CONSTANTS.methods.growth.library, {
      step, kind, source: remembered?.s ?? null, campaign: remembered?.c ?? null, probe: remembered?.p === 1,
    }).catch(() => {})
  } catch { /* never in the person's way */ }
}
