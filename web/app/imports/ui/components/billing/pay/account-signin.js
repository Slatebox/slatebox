// The pay sheet's account step talks to the app's sign-in here, and only here (AccountStep.jsx): the providers this
// server set up (Continue with Google first), a passkey this device already has, and the account form. Every way
// ends in a member's login, which PaySheetHost.jsx sees and goes on to the payment from. The guest's slates come over
// as they do from the sign-in page (users.handOverGuest). The sheet's render test stands in for this file.
import { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useSetAtom } from 'jotai'
import { useSocialProviders } from '../../../social/SocialSignIn'
import { startSocialSignIn } from '../../../../api/client/social-signin'
import { handOverGuest, sessionToHandOver } from '../../../../api/client/guest-handover'
import createAnonymousUser from '../../../../api/client/createAnonymousUser'
import { passkeysAvailable, signInWithPasskey } from '../../../passkeys/passkeys'
import { browserErrorText } from '../../../passkeys/passkey-copy.mjs'
import { isGesture } from '../../../passkeys/passkey-request.mjs'
import { rememberSignedIn } from '../../../common/accountCopy.mjs'
import { globalMessage, registrationDetails } from '../../../jotai/atoms'
import { pendingPayQuery } from './account-first.mjs'
import { PAY_PARAMS, loginReturn } from './pay-url.mjs'

/** The providers to offer (reactive), Google first; none under single sign-on only. */
export const useSignInProviders = () => useSocialProviders()

/** Whether this browser and server can sign in with a passkey. */
export function usePasskeysHere() {
  const [here, setHere] = useState(false)
  useEffect(() => {
    let live = true
    passkeysAvailable().then(ok => { if (live) setHere(Boolean(ok)) }).catch(() => {})
    return () => { live = false }
  }, [])
  return here
}

const tabStorage = () => { try { return window.sessionStorage } catch { return null } }

// back to this same page (a phone's redirect), without any ?pay= link: the sheet reopens from what was kept
const herePath = () => {
  const params = new URLSearchParams(window.location.search)
  PAY_PARAMS.forEach(p => params.delete(p))
  const query = params.toString()
  return `${window.location.pathname}${query ? `?${query}` : ''}`
}

/** Continue with a provider: a popup on a computer, there and back on a phone. */
export const startProvider = (provider, { phone = false } = {}) => startSocialSignIn(provider, { next: herePath(), phone })

/** The hooks the step's buttons need beside the plain calls above (the page's message, the account form). */
export function useAccountActions() {
  const setMessage = useSetAtom(globalMessage)
  const setRegistration = useSetAtom(registrationDetails)
  return {
    // Sign in with a passkey this device has, from the person's own click. → true once signed in
    async passkey(event) {
      if (!isGesture(event)) return false
      const token = sessionToHandOver()
      try {
        if (!await signInWithPasskey({ gesture: true })) return false
      } catch (error) {
        const text = browserErrorText(error)
        if (text) setMessage({ visible: true, text, severity: 'error', autoHide: 10000 })
        return false
      }
      rememberSignedIn(globalThis.localStorage)
      const text = await handOverGuest(token)
      if (text) setMessage({ visible: true, text, severity: 'success', autoHide: 8000 })
      return true
    },
    // The account form (email with a password or a new passkey), over the page; the sheet reopens once it is saved.
    // An email that has an account already signs in on the sign-in page and comes back to the sheet from there
    // (Register.jsx handleExistingUser), with what they were buying in that page's query.
    async email(message) {
      if (!Meteor.userId()) await createAnonymousUser().catch(() => null)
      const query = pendingPayQuery(tabStorage())
      setRegistration({ type: 'registration', registrationOpen: true, returnAfterSave: true, registrationMessage: message,
        ...(query && { signInReturn: loginReturn(new URLSearchParams(query)), loginQuery: query }) })
    },
  }
}
