/* eslint-disable consistent-return */
import React from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { useSetAtom } from 'jotai'
import Container from '@mui/material/Container'
import Button from '@mui/material/Button'
import TextField from '@mui/material/TextField'
import Link from '@mui/material/Link'
import { Link as RouterLink, Navigate, useNavigate, useParams, useSearchParams } from '../router'
import Typography from '@mui/material/Typography'
import Box from '@mui/material/Box'
import Divider from '@mui/material/Divider'
import { keyframes } from '@mui/material/styles'
import CONSTANTS from '../../api/common/constants'
import { globalMessage } from '../jotai/atoms'
import { signInLinkRefusedWords, signInRefusedWords } from '../common/sign-in-refused.mjs'
import { loginDestination, outsideApp, rememberLoginReturn, signupPath, withRememberedLink, withTypedWords } from '../../api/common/login-return.mjs'
import { asStartPage, signInWordsHere } from '../../api/common/start-top.mjs'
import { savingFromStart } from '../../api/client/start-arrival.mjs'
import { accountKind } from '../../api/common/account-kind.mjs'
import { handOverGuest, sessionToHandOver } from '../../api/client/guest-handover'
import BrandBar from '../common/BrandBar'
import AuthTakeOver from '../common/AuthTakeOver'
import { providersKnown } from '../../api/client/social-signin'
import { useSso } from '../sso/sso'
import { SsoForAddress, SsoSignIn } from '../sso/sso-sign-in'
import { arrivedAt, loginReturn } from '../components/billing/pay/pay-url.mjs'
import { invitationAsked } from '../../api/common/invitation-link.mjs'
import { INVITED_WELCOME, loginWelcome, rememberSignedIn, signedInBefore } from '../common/accountCopy.mjs'
import { connectLoginWelcome } from '../../api/common/oauth-connect-copy.mjs'
import PasskeySignIn from '../passkeys/PasskeySignIn'
import SocialSignIn from '../social/SocialSignIn'
import SchoolSignInButtons from '../classes/SchoolSignInButtons'
import { focusOnLoad } from '../passkeys/passkey-request.mjs'
import { togetherWelcome } from '../../api/common/together.mjs'
import BusinessWall, { useBusinessWall } from '../components/teams/BusinessWall'

// The button pressed, while the server answers: the same ring at its edge as on the page the server paints (auth-shell.mjs).
const turn = keyframes({ to: { transform: 'rotate(1turn)' } })
const BUSY = { '&[aria-busy]::after': { content: '""', position: 'absolute', right: 16, top: '50%', width: 16, height: 16, mt: '-8px', boxSizing: 'border-box',
  border: '2px solid currentColor', borderRightColor: 'transparent', borderRadius: '50%', animation: `${turn} 1s linear infinite`,
  '@media (prefers-reduced-motion: reduce)': { animation: 'none' } } }

const CONSENT_REQUEST = /^[0-9a-f]{32}$/

// The name of the app a consent request (?oauth=) is for, once known; null without one, or when it has ended.
function useConnectingApp(requestId) {
  const [name, setName] = React.useState(null)
  React.useEffect(() => {
    if (!CONSENT_REQUEST.test(requestId || '')) return undefined
    let live = true
    Meteor.callAsync(CONSTANTS.methods.oauth.describe, { requestId })
      .then((found) => { if (live && found && !found.update && !found.client?.verified) setName(found.client?.name || null) })
      .catch(() => {})
    return () => { live = false }
  }, [requestId])
  return name
}

export default function Login() {
  const navigate = useNavigate()
  // Join by phone's page (/j/<CODE>) is not the app's: signedIn loads it in full once a guest is handed over.
  // (nor twice: a member is sent on below, and the pay sheet may have opened there already)
  const history = (to) => (outsideApp(to) || arrivedAt(to, `${window.location.pathname}${window.location.search}`) ? undefined : navigate(to))

  const [search] = useSearchParams()
  // What they had typed on the start page before they pressed Sign in there, in this tab: read once, it is gone from there on.
  const [waiting] = React.useState(() => signInWordsHere(globalThis.localStorage, globalThis.sessionStorage))
  const query = React.useMemo(() => withTypedWords(search, waiting), [search, waiting])
  // A workshop room being joined, an app's consent page (?oauth=), or the pay sheet a &pay= link
  // asked for (billing/pay/pay-url.mjs), else home.
  // (Save your work, with an address that has an account already: /new knows that road in this tab and opens the slate made as
  // a guest, or the start page when there is none. Words that wait are first, as for a new account.)
  const asked = !waiting && savingFromStart() ? loginDestination(query) : asStartPage(loginDestination(query))
  // read once: a reset or a sign-in link may take the remembered place while this page is open
  const [linked] = React.useState(() => ({ asked, place: withRememberedLink(asked, globalThis.localStorage, Date.now()) }))
  const signedInPlace = linked.asked === asked ? linked.place : asked
  const destination = signedInPlace !== '/' ? signedInPlace : loginReturn(query) || '/'
  // Sent here by "Get Slatebox Business" (?pay=business, growth tick 64): the plan picked and its price, before signing in.
  const businessWall = useBusinessWall({ pay: query.get('pay'), plan: query.get('plan'), account: 'signed-out' })
  const { email } = useParams()
  const setGlobalMessage = useSetAtom(globalMessage)
  // A first visit is greeted as one; a browser that has been signed in before says Welcome back.
  const [greeting] = React.useState(() => togetherWelcome(query) || loginWelcome(signedInBefore(globalThis.localStorage)))
  // Opened from an MCP app's consent page (?oauth=<request id>): say what is being connected, "Connect Slatebox to
  // Claude" (the app's own name, from the request), instead of a plain welcome.
  const connecting = useConnectingApp(query.get('oauth'))
  const invited = query.get('to') === 'invitations' || invitationAsked(query) ? INVITED_WELCOME : greeting
  const welcome = connecting ? connectLoginWelcome(connecting) : invited
  const sso = useSso()
  // No field takes focus on load on a touch device: a focused webauthn field raised iOS's passkey
  // sheet uninvited in the app's sign-in sheet (passkeys/passkey-request.mjs).
  const [focusFirst] = React.useState(() => focusOnLoad())
  // The address typed so far: when a team requires single sign-on for it, the password is not asked.
  const [typed, setTyped] = React.useState(email || '')
  const [ssoRequired, setSsoRequired] = React.useState(false)
  // A password is sent once: a second press while the server answers is the same press.
  const sending = React.useRef(false)
  const [signingIn, setSigningIn] = React.useState(false)
  // A guest's session from before the sign-in: their slates come with them once it is done.
  const [guestSession] = React.useState(() => sessionToHandOver())
  // Only a member already signed in goes on: a guest (or an account still arriving) signs in here.
  const kind = useTracker(() => accountKind({ userId: Meteor.userId(), loggingIn: Meteor.loggingIn(), user: Meteor.user() }), [])
  // Join by phone's page (/j/<CODE>) is its own page, not the app's: a full load.
  React.useEffect(() => {
    if (kind === 'member' && outsideApp(destination)) globalThis.location.replace(destination)
  }, [kind, destination])
  if (kind === 'member' && outsideApp(destination)) return null
  if (kind === 'member') return <Navigate replace to={destination} />

  async function generateLoginToken(eml) {
    let attempt = null
    try {
      attempt = await Meteor.callAsync(CONSTANTS.methods.users.generateSpecialUseLoginToken, { email: eml, asEmail: true })
    } catch (error) {
      setGlobalMessage({ visible: true, text: signInLinkRefusedWords(error), severity: 'error', autoHide: 10000 })
      return
    }
    if (!attempt) {
      setGlobalMessage({
        visible: true,
        text: `We couldn’t send a sign-in link to that address. Check the email and try again.`,
        severity: 'error',
        autoHide: 10000,
      })
    } else {
      setGlobalMessage({
        visible: true,
        text: `Check your inbox: the link in our email signs you in to Slatebox.`,
        severity: 'info',
        autoHide: 10000,
      })
    }
  }

  const oneTimeSignIn = (e) => {
    e.preventDefault()
    const em = document.getElementById('email').value
    if (em) {
      rememberLoginReturn(localStorage, destination, Date.now(), em)
      generateLoginToken(em)
    } else {
      setGlobalMessage({
        visible: true,
        text: `Enter your email address and we’ll send you a sign-in link.`,
        severity: 'error',
        autoHide: 10000,
      })
    }
  }

  // A passkey sign-in (the button or the email field's autofill) lands where a password one does.
  const signedIn = async (token) => {
    rememberSignedIn(globalThis.localStorage)
    // signed in and on the way there: a place remembered for a mail is not kept for whoever comes next
    rememberLoginReturn(globalThis.localStorage, '/', Date.now())
    history(destination)
    setGlobalMessage({ visible: false })
    const text = await handOverGuest(token)
    if (outsideApp(destination)) {
      globalThis.location.assign(destination)
      return
    }
    if (text) setGlobalMessage({ visible: true, text, severity: 'success', autoHide: 8000 })
  }
  const passkeySignedIn = () => signedIn(guestSession)
  // (the next try brings the guest along as this one did)
  const passkeyFailed = (text) => { sessionToHandOver(); setGlobalMessage({ visible: true, text, severity: 'error', autoHide: 10000 }) }

  const performLogin = (e) => {
    e.preventDefault()
    if (ssoRequired || sending.current) return
    const em = document.getElementById('email').value
    const pwd = document.getElementById('password').value
    sending.current = true
    setSigningIn(true)
    const token = sessionToHandOver() || guestSession
    Meteor.loginWithPassword(em, pwd, (err) => {
      sending.current = false
      setSigningIn(false)
      if (err) {
        sessionToHandOver() // (a passkey next brings the guest along too)
        setGlobalMessage({
          visible: true,
          text: signInRefusedWords(err),
          severity: 'error',
          autoHide: 10000,
        })
      } else {
        signedIn(token)
      }
    })
  }

  const quiet = { color: 'text.secondary', textTransform: 'none', fontWeight: 600 }
  return (
    <Box data-auth-root="" sx={{ minHeight: '100svh', bgcolor: 'background.default', pb: 6 }}>
      <BrandBar />
      <Container component="main" maxWidth="xs" sx={{ width: '100%', pt: { xs: 5, md: 8 } }}>
        <Typography component="h1" sx={{ fontFamily: '"Archivo Narrow", "Archivo Narrow Wait", Arial, sans-serif', fontWeight: 700,
          fontSize: { xs: 44, md: 56 }, lineHeight: 1.02, letterSpacing: '-.01em', mb: 1.5, textAlign: 'center' }}>
          {welcome.heading}
        </Typography>
        <Typography sx={{ color: 'text.secondary', textAlign: 'center', fontSize: 17, lineHeight: 1.45, mb: 3 }}>
          {welcome.lede}
        </Typography>
        {businessWall && <Box sx={{ mb: 3 }}><BusinessWall wall={businessWall} compact /></Box>}
        <SsoSignIn next={destination} />
        {/* Under "SSO only" there are no guests and no passwords: single sign-on is the way in. */}
        {sso.only ? null : <>
        {/* Log in with Clever / ClassLink, for each one this server has set up (Slatebox Classes) */}
        <SchoolSignInButtons />
        {/* Continue with Google / GitHub / Microsoft, for each one this server has set up */}
        <SocialSignIn next={destination} divider="or with email" email={typed} />
        <form onSubmit={performLogin} style={{ width: '100%' }} noValidate>
          <TextField
            variant="outlined"
            margin="normal"
            size="small"
            required
            fullWidth
            id="email"
            label="Email address"
            name="email"
            // "webauthn" lets the browser offer this site's passkeys here (autofill, PasskeySignIn).
            autoComplete="username webauthn"
            defaultValue={email}
            onChange={(e) => setTyped(e.target.value)}
            autoFocus={focusFirst && !email}
          />
          <SsoForAddress email={typed} next={destination} onRequired={setSsoRequired} />
          {ssoRequired ? null : <>
          <TextField
            variant="outlined"
            margin="normal"
            size="small"
            required
            fullWidth
            name="password"
            label="Password"
            type="password"
            id="password"
            autoComplete="current-password"
            autoFocus={focusFirst && !!email}
          />
          <Button type="submit" fullWidth color="primary" variant="contained" disableElevation size="large"
            aria-busy={signingIn || undefined} sx={{ mt: 2, mb: 1, borderRadius: 6, ...BUSY }}>
            Sign in
          </Button>
          <PasskeySignIn onSignedIn={passkeySignedIn} onError={passkeyFailed} />
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
            <Button sx={quiet} component={RouterLink} to="/recover" state={{ back: destination }} size="small" data-auth="forgot">Forgot password?</Button>
            <Button sx={quiet} type="button" size="small" onClick={oneTimeSignIn} data-auth="link">Email me a sign-in link</Button>
          </Box>
          </>}
        </form>
        <Divider sx={{ my: 3, color: 'text.secondary', fontSize: 14 }}>New to Slatebox?</Divider>
        <Box sx={{ display: 'grid', gap: 1.25 }}>
          <Button fullWidth variant="outlined" color="primary" size="large" component={RouterLink} to={signupPath(query)} data-auth="create" sx={{ borderRadius: 6 }}>
            Create an account
          </Button>
          <Button fullWidth variant="text" color="primary" component={RouterLink} to="/start" data-auth="start" sx={{ borderRadius: 6, fontWeight: 600 }}>
            Start a slate, no account needed
          </Button>
        </Box>
        </>}
        <Box sx={{ pt: 4, textAlign: 'center' }}>
          <Typography variant="caption" color="text.secondary" sx={{ lineHeight: 1.6 }}>
            By signing in or creating an account, you agree to the{' '}
            <Link href="https://slatebox.com/terms/" target="_blank" rel="noopener" sx={{ color: 'text.primary' }}>Terms of Service</Link>
            {' '}and{' '}
            <Link href="https://slatebox.com/privacy/" target="_blank" rel="noopener" sx={{ color: 'text.primary' }}>Privacy Policy</Link>.
          </Typography>
        </Box>
      </Container>
      {/* The server painted this same page first (server/first-load/auth-shell.mjs): what was typed and pressed there comes here */}
      <AuthTakeOver page="login" within="[data-auth-root]" ready={() => sso.only || providersKnown()} />
    </Box>
  )
}
