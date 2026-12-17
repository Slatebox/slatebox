// Where an account made from the sign-in page goes once made (SignUp.jsx): what the sign-in page's query asked for (an
// MCP app's consent, the pay sheet, a room), or null when nothing was asked for: then NEW_ACCOUNT_PLACE. Join by phone's own page is not the app's:
// null. Google, GitHub and Microsoft come back there (SocialSignIn next); an email and password go on from Register,
// and an address that already has an account signs in with the same query (Register handleExistingUser). Pure.
import { loginDestination, outsideApp } from '../../api/common/login-return.mjs'
import { loginReturn } from '../components/billing/pay/pay-url.mjs'

export function signupReturn(query) {
  const place = loginDestination(query)
  const back = place !== '/' ? place : loginReturn(query)
  return back && !outsideApp(back) ? back : null
}

// A new account that asked for no place goes on to /new (feat/activation-1213), never an empty My slates: SignUp marks the
// tab as saving (first-slate-route.mjs markStartSave), so /new takes it to the slate it made as a guest, or to the start
// page (the jobs, Tell Slatebox what you need, the courses) when it has none (creationRoute 'saved', StartSaveReturn).
// PROD 2026-12-05..13: 6 of 13 new accounts left with nothing of their own from an empty, covered-up My slates.
export const NEW_ACCOUNT_PLACE = '/new'

// The account form's line for a new account an MCP app's consent page sent here (/signup?oauth=): the form opens over
// My slates, so it says where it goes next. '' otherwise.
export function signupNote(back) {
  return typeof back === 'string' && back.startsWith('/oauth/consent?') ? 'Then you go back to finish connecting the app.' : ''
}
