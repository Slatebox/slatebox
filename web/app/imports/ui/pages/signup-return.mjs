// Where an account made from the sign-in page goes once made (SignUp.jsx): what the sign-in page's query asked for (an
// MCP app's consent, the pay sheet, a room), or null to stay on My slates. Join by phone's own page is not the app's:
// null. Google, GitHub and Microsoft come back there (SocialSignIn next); an email and password go on from Register,
// and an address that already has an account signs in with the same query (Register handleExistingUser). Pure.
import { loginDestination, outsideApp } from '../../api/common/login-return.mjs'
import { loginReturn } from '../components/billing/pay/pay-url.mjs'

export function signupReturn(query) {
  const place = loginDestination(query)
  const back = place !== '/' ? place : loginReturn(query)
  return back && !outsideApp(back) ? back : null
}
