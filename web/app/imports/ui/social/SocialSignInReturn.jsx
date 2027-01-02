// How a sign-in with Google, GitHub or Microsoft ended, said on whatever page it ended on; after a redirect, on to where the
// person was headed. Mounted once (client/main.jsx) and in every page's first load, with the login hooks it brings
// (api/client/social-signin.js): a provider sends people back to any page, and its login ends as soon as the page is up. The
// buttons that start one are SocialSignIn.jsx.
import { useEffect } from 'react'
import { useSetAtom } from 'jotai'
import { useNavigate } from '../router'
import { onSocialSignIn } from '../../api/client/social-signin'
import { globalMessage, registrationDetails } from '../jotai/atoms'
import { arrivedAt } from '../components/billing/pay/pay-url.mjs'

/** Mounted once inside the router: says how a provider's sign-in ended, and goes on after a redirect. */
export default function SocialSignInReturn() {
  const setGlobalMessage = useSetAtom(globalMessage)
  const setRegistration = useSetAtom(registrationDetails)
  const navigate = useNavigate()
  useEffect(() => onSocialSignIn((result) => {
    if (result.ok) {
      // the guest's Save your work dialog has nothing left to do
      setRegistration((current) => (current?.registrationOpen ? { ...current, registrationOpen: false, registrationMessage: '' } : current))
      if (result.next && !arrivedAt(result.next, `${window.location.pathname}${window.location.search}`)) navigate(result.next)
      setGlobalMessage(result.text ? { visible: true, text: result.text, severity: 'success', autoHide: 8000 } : { visible: false })
    } else if (result.text) {
      setGlobalMessage({ visible: true, text: result.text, severity: 'error', autoHide: 12000 })
    }
  }), [setGlobalMessage, setRegistration, navigate])
  return null
}
