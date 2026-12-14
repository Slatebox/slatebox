// Profile › Sign-in › Connected sign-ins: connect Google, GitHub or Microsoft to your own account (any
// address), see which are connected, and remove one. Never the last way in; "Confirm it's you" first when
// this session signed in more than 15 minutes ago. Rules: imports/api/common/signin-methods.mjs and
// server/social-signin/connect-core.mjs. Nothing shows under "SSO only" or when no provider is set up here
// (no dead controls).
import React from 'react'
import { useTheme } from '@mui/material'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import List from '@mui/material/List'
import ListItem from '@mui/material/ListItem'
import ListItemText from '@mui/material/ListItemText'
import TextField from '@mui/material/TextField'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import confirmService from '../../common/confirm'
import { AccountSection, FinePrint } from '../../common/AccountLayout'
import { CONNECT_WORDS, connectDate, connectErrorText, connectResultText } from '../../../api/common/signin-methods.mjs'
import {
  confirmWithPassword, connectProvider, disconnectProvider, emailConfirmLink, finishConnectAfterRedirect, listSignInMethods, mergeEmptyAccount,
} from '../../../api/client/connect-signin'
import { configuredProviders } from '../../../api/client/social-signin'
import { browserHasPasskeys, confirmWithPasskey } from '../../passkeys/passkeys'
import { browserErrorText } from '../../passkeys/passkey-copy.mjs'
import { isGesture } from '../../passkeys/passkey-request.mjs'

const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

function ConfirmDialog({ open, state, email, onClose, onConfirmed, say }) {
  const [password, setPassword] = React.useState('')
  const [problem, setProblem] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  React.useEffect(() => { if (open) { setPassword(''); setProblem('') } }, [open])

  const done = () => { say(CONNECT_WORDS.confirmed, 'success'); onConfirmed() }
  const withPassword = async () => {
    if (!password) return
    setBusy(true)
    try {
      await confirmWithPassword(password)
      done()
    } catch (error) {
      setProblem(connectErrorText(error))
    } finally {
      setBusy(false)
    }
  }
  const withPasskey = async (event) => {
    setBusy(true)
    try {
      await confirmWithPasskey({ gesture: isGesture(event) })
      done()
    } catch (error) {
      const text = browserErrorText(error)
      if (text) setProblem(text)
    } finally {
      setBusy(false)
    }
  }
  const withEmail = async () => {
    setBusy(true)
    try {
      await emailConfirmLink(email)
      say(CONNECT_WORDS.confirmEmailSent(email), 'info')
      onClose()
    } catch (error) {
      setProblem(connectErrorText(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onClose={onClose} aria-labelledby="confirm-it-is-you" data-testid="confirm-it-is-you" maxWidth="xs" fullWidth>
      <DialogTitle id="confirm-it-is-you">{CONNECT_WORDS.confirmTitle}</DialogTitle>
      <DialogContent>
        <Typography
          sx={{
            color: "text.secondary",
            mb: 2
          }}>{CONNECT_WORDS.confirmLede}</Typography>
        {state?.password ? (
          <form onSubmit={(event) => { event.preventDefault(); withPassword() }}>
            <TextField
              type="password"
              label="Password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => { setPassword(event.target.value); setProblem('') }}
              error={Boolean(problem)}
              helperText={problem || ' '}
              fullWidth
              autoFocus
            />
            <Button type="submit" variant="contained" color="secondary" disabled={busy || !password} sx={{ mt: 1 }}>{CONNECT_WORDS.confirmPassword}</Button>
          </form>
        ) : problem ? <Typography color="error" role="alert">{problem}</Typography> : null}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 16 }}>
          {state?.passkeys > 0 && browserHasPasskeys() ? <Button variant="outlined" onClick={withPasskey} disabled={busy}>{CONNECT_WORDS.confirmPasskey}</Button> : null}
          {state?.emailLink && email ? <Button variant="outlined" onClick={withEmail} disabled={busy}>{CONNECT_WORDS.confirmEmail}</Button> : null}
        </div>
        <Typography
          variant="body2"
          data-testid="confirm-sign-in-again"
          sx={{
            color: "text.secondary",
            mt: 2
          }}>{CONNECT_WORDS.confirmSignInAgain}</Typography>
      </DialogContent>
      <DialogActions>
        <Button color="inherit" onClick={onClose}>Cancel</Button>
      </DialogActions>
    </Dialog>
  );
}

export default function ConnectedSignIns({ user, onMessage, onChanged = () => {} }) {
  const theme = useTheme()
  const [state, setState] = React.useState(null)
  const [busy, setBusy] = React.useState(null)
  const [confirming, setConfirming] = React.useState(false)
  const email = user?.emails?.[0]?.address || ''
  const say = (text, severity = 'info') => onMessage({ visible: true, text, severity, autoHide: 10000 })

  const refresh = React.useCallback(async () => {
    try {
      const next = await listSignInMethods()
      setState(next)
      return next
    } catch (error) {
      say(connectErrorText(error), 'error')
      return null
    }
  }, [])

  const settle = async (result, service) => {
    if (!result) return
    if (result.status === 'closed') { say(CONNECT_WORDS.closed(service), 'info'); return }
    if (result.status === 'merge-offer') {
      const yes = await confirmService.show({
        theme,
        title: CONNECT_WORDS.mergeTitle,
        message: escapeHtml(CONNECT_WORDS.mergeMessage(service, result.createdAt ? connectDate(result.createdAt) : '')),
        actionItems: [
          { label: CONNECT_WORDS.mergeButton(service), return: true },
          { label: 'Cancel', return: false },
        ],
      })
      if (!yes) return
      result = await mergeEmptyAccount(result.token)
    }
    const words = connectResultText(result, service)
    if (words) say(words.text, words.severity)
    await refresh()
    onChanged()
  }

  React.useEffect(() => {
    // back from a provider by redirect (a phone, an installed app): finish what this tab started
    finishConnectAfterRedirect()
      .then((result) => (result ? settle(result, result.service) : null))
      .catch((error) => say(connectErrorText(error), 'error'))
      .finally(() => refresh())
    // back from the emailed sign-in link's tab (a fresh sign-in counts as recent): read it again
    const onFocus = () => { refresh() }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [])

  // The providers set up here (with their login style), reactive like the sign-in page's buttons.
  const providers = configuredProviders()

  const connect = (row) => {
    if (!state?.recent) { setConfirming(true); return }
    const provider = providers.find((entry) => entry.service === row.service) || { service: row.service, loginStyle: 'auto' }
    setBusy(row.service)
    // no await before this call: the provider's window opens on the click itself
    connectProvider(provider)
      .then((result) => settle(result, row.service))
      .catch((error) => {
        if (error?.blocked) say(CONNECT_WORDS.blocked(row.service), 'error')
        else if (error?.error === 'confirm-first') { setConfirming(true); refresh() } else say(connectErrorText(error), 'error')
      })
      .finally(() => setBusy(null))
  }

  const remove = async (row) => {
    if (!state?.recent) { setConfirming(true); return }
    const yes = await confirmService.show({
      theme,
      title: CONNECT_WORDS.removeTitle(row.service),
      message: escapeHtml(CONNECT_WORDS.removeMessage(row.service)),
      actionItems: [
        { label: CONNECT_WORDS.remove(row.service), return: true },
        { label: 'Cancel', return: false },
      ],
    })
    if (!yes) return
    setBusy(row.service)
    try {
      await disconnectProvider(row.service)
      say(CONNECT_WORDS.removed(row.service), 'success')
      await refresh()
      onChanged()
    } catch (error) {
      if (error?.error === 'confirm-first') { setConfirming(true); refresh() } else say(connectErrorText(error), 'error')
    } finally {
      setBusy(null)
    }
  }

  if (!state || state.ssoOnly || state.sso || !state.providers.length) return null
  return (
    <AccountSection title={CONNECT_WORDS.title} data-testid="connected-sign-ins">
      <Typography
        sx={{
          color: "text.secondary",
          maxWidth: 560
        }}>{CONNECT_WORDS.lede}</Typography>
      <List dense sx={{ maxWidth: 560 }} aria-label={CONNECT_WORDS.title}>
        {state.providers.map((row) => (
          <ListItem
            key={row.service}
            disableGutters
            data-testid={`connected-${row.service}`}
            secondaryAction={row.connected ? (
              <Tooltip title={row.removable ? '' : CONNECT_WORDS.lastWayIn}>
                <span>
                  <Button size="small" color="inherit" variant="outlined" disabled={!row.removable || busy === row.service} onClick={() => remove(row)}>
                    {CONNECT_WORDS.remove(row.service)}
                  </Button>
                </span>
              </Tooltip>
            ) : row.configured ? (
              <Button size="small" color="secondary" variant="contained" disabled={Boolean(busy)} onClick={() => connect(row)}>
                {CONNECT_WORDS.connect(row.service)}
              </Button>
            ) : null}
          >
            <ListItemText
              primary={row.name}
              secondary={row.connected ? [row.email, row.connectedAt ? CONNECT_WORDS.connectedOn(connectDate(row.connectedAt)) : ''].filter(Boolean).join(' · ') : CONNECT_WORDS.notConnected}
            />
          </ListItem>
        ))}
      </List>
      {state.providers.some((row) => row.connected && !row.removable) ? <FinePrint>{CONNECT_WORDS.lastWayIn}</FinePrint> : null}
      <ConfirmDialog
        open={confirming}
        state={state}
        email={email}
        say={say}
        onClose={() => setConfirming(false)}
        onConfirmed={() => { setConfirming(false); refresh() }}
      />
    </AccountSection>
  );
}
