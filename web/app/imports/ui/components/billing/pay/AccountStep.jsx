import React, { useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import KeyIcon from '@mui/icons-material/Key'
import Typography from '@mui/material/Typography'
import { Fine } from './SheetParts'
import { ACCOUNT_WORDS } from './account-first.mjs'
import { startProvider, useAccountActions, usePasskeysHere, useSignInProviders } from './account-signin'

// The pay sheet's account step (account-first.mjs), where Pay would be: Continue with Google (and any other provider
// this server set up), Sign in with a passkey, or the email form. onChosen runs first, from the person's own click:
// it keeps what they picked for after the sign-in (the sheet machine goes on to the payment once they are a member).
// onEmail: the account form opens over the page and the sheet steps aside until it is saved.
export default function AccountStep({ action, phone = false, onChosen, onEmail }) {
  const providers = useSignInProviders()
  const passkeys = usePasskeysHere()
  const actions = useAccountActions()
  const [waiting, setWaiting] = useState(false)
  const only = !providers.length && !passkeys

  const withProvider = provider => { onChosen(); startProvider(provider, { phone }) }
  const withPasskey = async event => {
    onChosen()
    setWaiting(true)
    try { await actions.passkey(event) } finally { setWaiting(false) }
  }
  const withEmail = () => { onChosen(); onEmail(); actions.email(ACCOUNT_WORDS.lead(action)) }

  const big = { borderRadius: 6, textTransform: 'none', fontWeight: 700, fontSize: 15, minHeight: 48 }
  return (
    <Box data-pay-account="" sx={{ display: 'grid', gap: 1.25 }}>
      <Box>
        <Typography component="h3" sx={{ fontSize: 15, fontWeight: 700 }}>{ACCOUNT_WORDS.heading}</Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.25 }} data-pay-account-lead="">{ACCOUNT_WORDS.lead(action)}</Typography>
      </Box>
      {providers.map((provider, i) => (
        <Button key={provider.service} type="button" fullWidth disableElevation size="large"
          variant={i === 0 ? 'contained' : 'outlined'} color={i === 0 ? 'primary' : 'inherit'}
          data-pay-account-provider={provider.service}
          onClick={() => withProvider(provider)}
          sx={{ ...big, ...(i > 0 && { borderColor: 'divider', fontWeight: 600 }) }}>
          {provider.label}
        </Button>
      ))}
      {passkeys && (
        <Button type="button" fullWidth disableElevation size="large" startIcon={<KeyIcon />}
          variant={providers.length ? 'outlined' : 'contained'} color="primary"
          data-pay-account-passkey="" disabled={waiting} onClick={withPasskey} sx={big}>
          {waiting ? ACCOUNT_WORDS.passkeyWaiting : ACCOUNT_WORDS.passkey}
        </Button>
      )}
      {only ? (
        <Button type="button" fullWidth disableElevation size="large" variant="contained" data-pay-account-email="" onClick={withEmail} sx={big}>
          {ACCOUNT_WORDS.emailOnly}
        </Button>
      ) : (
        <Button type="button" variant="text" color="primary" data-pay-account-email="" onClick={withEmail}
          sx={{ justifySelf: 'center', textTransform: 'none', fontWeight: 600 }}>
          {ACCOUNT_WORDS.email}
        </Button>
      )}
      <Fine>{ACCOUNT_WORDS.fine}</Fine>
    </Box>
  )
}
