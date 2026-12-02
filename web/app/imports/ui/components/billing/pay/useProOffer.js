import { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import CONSTANTS from '../../../../api/common/constants'
import { paymentsHere } from './pay-env'

// What Slatebox Pro brings on this server (meter.proOffer: { credits } or null), for a surface with no meter summary to
// read it from: a guest's pay sheet and account menu. Asked once a page; a failed ask is asked again next time.
let proOfferAsk = null
export function useProOffer(needed = true) {
  const [offer, setOffer] = useState(null)
  useEffect(() => {
    if (!needed || !paymentsHere()) return undefined
    let mounted = true
    proOfferAsk ||= Promise.resolve().then(() => Meteor.callAsync(CONSTANTS.methods.meter.proOffer)).catch(() => { proOfferAsk = null; return null })
    proOfferAsk.then(next => { if (mounted) setOffer(next || null) })
    return () => { mounted = false }
  }, [needed])
  return offer
}
