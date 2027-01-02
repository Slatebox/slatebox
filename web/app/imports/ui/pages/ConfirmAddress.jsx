// The page of an emailed link: the confirmation email (kind 'verify'), and a sign-in link or a Pro purchase
// (kind 'link'). Opening it changes nothing (mail scanners open links too): it asks the server what the link is
// for (confirmAddress.look), and acts at once only where nobody has to choose: the browser its account was made
// in, or a sign-in link to an address that is confirmed already. A change of address asks in every browser. The rules: server/confirm-address/core.mjs.
import React from 'react'
import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { useSetAtom } from 'jotai'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import Container from '@mui/material/Container'
import Divider from '@mui/material/Divider'
import Link from '@mui/material/Link'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { signOutHere } from '../../api/client/signOut'
import { Link as RouterLink, useNavigate, useParams } from '../router'
import CONSTANTS from '../../api/common/constants'
import { recalledLoginReturn, rememberedAt, untilPlaceCanBeChecked } from '../../api/common/login-return.mjs'
import { theirToo } from '../../api/common/start-top.mjs'
import { isMember } from '../../api/common/account-kind.mjs'
import { PROVIDERS } from '../../api/common/social-signin-page.mjs'
import { PASSWORD_MIN } from '../../api/common/confirm-address.mjs'
import { handOverGuest, sessionToHandOver } from '../../api/client/guest-handover'
import { finishProofAfterRedirect, proveWithProvider } from '../../api/client/connect-signin'
import { browserErrorText } from '../passkeys/passkey-copy.mjs'
import { isGesture } from '../passkeys/passkey-request.mjs'
import { passkeyForLink } from '../passkeys/passkeys'
import { globalMessage } from '../jotai/atoms'

const M = CONSTANTS.methods.confirmAddress
const dayOf = (date) => new Date(date).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
const TITLES = {
  gone: 'This link does not work any more', done: 'Your address is confirmed', confirmed: 'Your address is confirmed', declined: 'Nothing was changed',
  purchase: 'Move Slatebox Pro into your account', finish: 'Finish setting up your account', password: 'Choose a new password', ask: 'Confirm your address', question: 'Is this your account?',
}
const signIn = (token) => new Promise((resolve, reject) => { Meteor.loginWithToken(token, (error) => (error ? reject(error) : resolve())) })

export default function ConfirmAddress({ kind }) {
  const { token } = useParams()
  const navigate = useNavigate()
  const say = useSetAtom(globalMessage)
  const link = React.useMemo(() => ({ kind, token }), [kind, token])
  const [page, setPage] = React.useState(null)
  const [problem, setProblem] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [password, setPassword] = React.useState('')
  // the link acts once, also where React runs an effect twice
  const started = React.useRef(null)

  const onward = async () => {
    await untilPlaceCanBeChecked(window.localStorage, () => Meteor.user())
    navigate(Meteor.user()?.accountHold ? '/account-review' : theirToo(window.localStorage, window.sessionStorage, rememberedAt(window.localStorage), recalledLoginReturn(window.localStorage, Date.now(), Meteor.user())), { replace: true })
  }
  const attempt = async (fn) => {
    setBusy(true)
    setProblem('')
    try { await fn() } catch (error) {
      const text = error?.name === 'NotAllowedError' ? browserErrorText(error) : error?.reason || browserErrorText(error) || 'That did not work. Try again.'
      if (error?.error === 'gone' || error?.error === 'done') setPage({ state: error.error })
      else if (text) setProblem(text)
    } finally { setBusy(false) }
  }

  // What the server answered: signed in where it made a session, a guest's slates brought along, then on.
  const settled = async (result, guest) => {
    if (result.state === 'declined') {
      if (result.signOut) await signOutHere()
      return setPage(result)
    }
    if (result.token) {
      await signIn(result.token)
      const text = await handOverGuest(guest)
      if (text) say({ visible: true, text, severity: 'success', autoHide: 8000 })
    }
    if (result.moved === false) say({ visible: true, text: 'We could not move Slatebox Pro just now. Open the link again in a minute.', severity: 'error', autoHide: 10000 })
    if (!result.kept) return setPage({ state: 'password', review: result.review })
    return setPage({ state: 'confirmed' })
  }
  const prove = (proof) => attempt(async () => {
    const guest = sessionToHandOver()
    // every session of the account ends: this browser lets go of its own first
    if (proof.clear && isMember(Meteor.user())) await signOutHere()
    await settled(await Meteor.callAsync(M.confirm, { ...link, proof }), guest)
  })
  const useLink = () => attempt(async () => {
    const guest = sessionToHandOver()
    const session = await Meteor.callAsync(CONSTANTS.methods.users.attemptLoginWithLink, { token })
    if (!session) return setPage({ state: 'gone' })
    await signIn(session)
    const text = await handOverGuest(guest)
    say({ visible: true, text: text || "You're logged in! If you'd like to change your password, you can do so in your profile.", severity: text ? 'success' : 'info', autoHide: text ? 8000 : 5000 })
    return onward()
  })

  const look = async () => {
    const guest = sessionToHandOver()
    const proven = await finishProofAfterRedirect(link).catch((error) => { setProblem(error?.reason || ''); return null })
    if (proven) return settled(proven, guest)
    const answer = await Meteor.callAsync(M.look, link)
    if (answer.state === 'yours') return settled(await Meteor.callAsync(M.confirm, { ...link, proof: { session: true } }), null)
    if (answer.state === 'ready') return useLink()
    return setPage(answer)
  }
  React.useEffect(() => {
    if (started.current === token) return undefined
    started.current = token
    // the browser's own session first (it resumes as the page opens): whose browser this is decides what the page asks
    const begin = () => { look().catch((error) => setProblem(error?.reason || 'Slatebox could not check this link. Reload the page to try again.')) }
    if (!Meteor.loggingIn()) { begin(); return undefined }
    const timer = setInterval(() => { if (!Meteor.loggingIn()) { clearInterval(timer); begin() } }, 50)
    return undefined
  }, [token])

  const state = page?.state
  const submitPassword = (event) => {
    event.preventDefault()
    if (password) prove({ password: Accounts._hashPassword(password) }) // eslint-disable-line no-underscore-dangle
  }
  const choosePassword = (event) => {
    event.preventDefault()
    attempt(async () => { await Meteor.callAsync(M.setPassword, { password }); onward() })
  }

  return (
    <Container component="main" maxWidth="sm" sx={{ py: { xs: 3, sm: 7 }, px: { xs: 0, sm: 3 } }} data-confirm-address={state || 'checking'}>
      <Stack spacing={2.5}>
        <Typography component="h1" variant="h4" color="text.primary">{TITLES[state] || 'Checking your link…'}</Typography>
        {!page && !problem && <Box role="status" aria-label="Checking your link"><CircularProgress color="secondary" size={28} /></Box>}
        {problem && <Alert severity="error" role="alert">{problem}</Alert>}

        {state === 'gone' && <>
          <Typography>It was used, it is too old, or a newer one was sent. The newest email from Slatebox has the link that works.</Typography>
          <Link component={RouterLink} to="/login">Sign in or get a new link</Link>
        </>}
        {state === 'done' && <Typography><Link component={RouterLink} to="/login">Sign in</Link> to open your slates.</Typography>}
        {state === 'declined' && <Typography>That account keeps the address it had, and this link does not work any more.{page.signOut && ' You are signed out of it in this browser.'}</Typography>}
        {state === 'confirmed' && <>
          <Typography>You can close this window and go back to your slate, or go on here.</Typography>
          <Button variant="contained" onClick={onward} sx={{ alignSelf: 'flex-start' }}>Open Slatebox</Button>
        </>}
        {state === 'purchase' && <>
          <Typography>Slatebox Pro was bought with <strong>{page.address}</strong>. Move it into the account with that address and sign in.</Typography>
          <Button variant="contained" onClick={useLink} disabled={busy} sx={{ alignSelf: 'flex-start' }}>Move Slatebox Pro and sign in</Button>
        </>}
        {state === 'finish' && <>
          <Typography>Setting up the account of <strong>{page.address}</strong> again did not finish. Finish it now, then choose a new password.</Typography>
          <Button variant="contained" onClick={() => prove({ clear: true })} disabled={busy} sx={{ alignSelf: 'flex-start' }}>Finish</Button>
        </>}

        {(state === 'ask' || state === 'question') && <Ask page={page} busy={busy} password={password} setPassword={setPassword} onPassword={submitPassword} onMine={() => prove({ mine: true })}
          onPasskey={(event) => attempt(async () => { const guest = sessionToHandOver(); const passkey = await passkeyForLink(link, { gesture: isGesture(event) }); await settled(await Meteor.callAsync(M.confirm, { ...link, proof: { passkey } }), guest) })}
          onProvider={(service) => attempt(async () => {
            const guest = sessionToHandOver()
            const result = await proveWithProvider(service, link, window.location.pathname)
            if (result.status !== 'closed') await settled(result, guest)
          })}
          onClear={() => prove({ clear: true })} onDecline={() => prove({ decline: true })} />}

        {state === 'password' && <Stack component="form" spacing={2} onSubmit={choosePassword}>
          <Typography>Your address is confirmed and you are signed in. Everything that could sign in before has stopped working, so choose a new password. The slates and projects are all still here.</Typography>
          <TextField required fullWidth type="password" autoComplete="new-password" label="New password" id="new-password" value={password}
            onChange={(event) => setPassword(event.target.value)} helperText={`At least ${PASSWORD_MIN} characters`} />
          <Button type="submit" variant="contained" disabled={busy || password.length < PASSWORD_MIN} sx={{ alignSelf: 'flex-start' }}>Save password</Button>
        </Stack>}
      </Stack>
    </Container>
  )
}

// A change of address in a browser that is signed in: whose account it is, by the address its person confirmed (never
// the name, which anyone in the account can set), and two equal answers. No button is focused and Enter answers nothing.
function Question({ page, busy, proof, onMine, onDecline }) {
  const choice = { minHeight: 48, justifyContent: 'center', flex: 1 }
  return (
    <>
      <Typography>{page.current ? 'You are signed in to the account that uses' : 'You are signed in to an account that opens from'}</Typography>
      <Typography variant="h5" component="p" sx={{ fontWeight: 700, overflowWrap: 'anywhere' }} data-confirm-current="">{page.current || page.schools.join(' and ')}</Typography>
      <Typography>{page.replaces ? <>If you confirm, it uses <strong>{page.address}</strong> instead.</> : <>If you confirm, it uses <strong>{page.address}</strong>{page.current ? ' too' : ''}.</>} Anyone who can sign in to this account now will still be able to.</Typography>
      {page.prove && proof}
      {page.prove && page.replaces && <Typography variant="body2" color="text.secondary">Open this link in the browser where you asked for the change, and you only have to say yes.</Typography>}
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
        {!page.prove && <Button type="button" variant="outlined" onClick={onMine} disabled={busy} sx={choice} data-confirm-mine="">Yes, it&rsquo;s my account</Button>}
        <Button type="button" variant="outlined" onClick={onDecline} disabled={busy} sx={choice} data-confirm-decline="">This isn&rsquo;t my account</Button>
      </Stack>
      <Typography variant="body2" color="text.secondary">If it isn&rsquo;t yours, nothing on the account changes, your address is not used for it, and this browser signs out of it.</Typography>
    </>
  )
}

function Ask({ page, busy, password, setPassword, onPassword, onMine, onPasskey, onProvider, onClear, onDecline }) {
  const { offers, clear } = page
  const question = page.state === 'question'
  const change = question || page.change
  const schools = page.schools || []
  const any = offers.password || offers.passkey || offers.providers.length > 0
  const choice = { minHeight: 48, justifyContent: 'center' }
  // the proofs the account takes; for a change of address Enter answers nothing, only a button does
  const proof = (
    <Stack spacing={1.5}>
      <Typography component="h2" variant="h6">{question ? 'Yes, and I can show it' : change ? 'Is this your account?' : 'Did you create this account?'}</Typography>
      {offers.password && (
        <Stack component="form" spacing={1.5} onSubmit={change ? (event) => event.preventDefault() : onPassword}>
          <Typography variant="body2" id="password-note">
            Only enter a password you chose yourself. If someone gave it to you, choose &ldquo;{change ? 'This isn’t my account' : 'I didn’t create this account'}&rdquo;.
          </Typography>
          <TextField fullWidth type="password" autoComplete="current-password" label="The password you chose" id="account-password" value={password}
            onChange={(event) => setPassword(event.target.value)} slotProps={{ htmlInput: { 'aria-describedby': 'password-note' } }} />
          <Button type={change ? 'button' : 'submit'} onClick={change ? onPassword : undefined} variant={question ? 'outlined' : 'contained'} disabled={busy || !password} sx={choice}>Confirm with my password</Button>
        </Stack>
      )}
      {offers.passkey && <Button variant={offers.password || question ? 'outlined' : 'contained'} onClick={onPasskey} disabled={busy} sx={choice}>Confirm with my passkey</Button>}
      {offers.providers.map((service) => (
        <Button key={service} variant="outlined" onClick={() => onProvider(service)} disabled={busy} sx={choice}>Confirm with {PROVIDERS[service]?.name || service}</Button>
      ))}
    </Stack>
  )
  if (question) return <Question page={page} busy={busy} proof={proof} onMine={onMine} onDecline={onDecline} />
  return (
    <>
      <Typography>
        {change ? <>A Slatebox account wants to use <strong>{page.address}</strong> as its address.</> : <>A Slatebox account was made with <strong>{page.address}</strong>.</>}
        {page.createdAt && <> The account was made on {dayOf(page.createdAt)}.</>}
        {page.changedAt && <> {change ? 'The change was asked for' : 'Its address was last changed'} on {dayOf(page.changedAt)}.</>}
      </Typography>
      {any && proof}
      {(any || clear) && <Typography variant="body2" color="text.secondary" data-confirm-elsewhere="">Still signed in on another device? Open this link there{change ? '' : ' and nothing changes'}.</Typography>}
      {!any && !clear && <Typography variant="body2">Is it yours? Sign in to that account first, with a link to the address it has now, then open this link in the same browser.</Typography>}
      {schools.length > 0 && (
        <Typography variant="body2" data-confirm-schools="">
          This account opens from {schools.join(' and ')}. To keep that, open this link in the browser where you are signed in to it. {any ? 'If you choose a new password here instead' : 'If you set a password here'}, {schools.join(' and ')} no longer opens it until you sign in once more from there.
        </Typography>
      )}
      {any && <Divider>or</Divider>}
      {clear && (
        <Stack spacing={1.5}>
          {!any && <Typography component="h2" variant="h6">Make this account yours</Typography>}
          <Button variant="contained" color={any ? 'inherit' : 'primary'} onClick={onClear} disabled={busy} sx={choice} data-confirm-clear="">
            {any ? `${change ? 'This isn’t my account' : 'I didn’t create this account'}${offers.password ? ', or I forgot the password' : ''}` : 'Confirm and set a password'}
          </Button>
          <Typography variant="body2" color="text.secondary">
            {any ? 'You choose a new password next, and everything else that can sign in stops working.' : 'You choose a password next. Browsers that are signed in to the account now are signed out.'} Slates and projects stay.
          </Typography>
        </Stack>
      )}
      {change && (
        <Stack spacing={1.5}>
          <Button variant={clear ? 'text' : 'contained'} color="inherit" onClick={onDecline} disabled={busy} sx={choice} data-confirm-decline="">
            {clear ? 'Don’t use my address for this account' : 'This isn’t my account'}
          </Button>
          <Typography variant="body2" color="text.secondary">
            {clear ? 'The account keeps the address it had.' : 'The account keeps the address it had. Forgot the password? Reset it from that address, then ask for the change again.'}
          </Typography>
        </Stack>
      )}
    </>
  )
}
