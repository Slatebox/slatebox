import React, { useEffect, useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import FormControlLabel from '@mui/material/FormControlLabel'
import Switch from '@mui/material/Switch'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import libraryApi from '../../../../api/client/library'
import { secretInputAttrs } from '/imports/ui/common/secretInput.mjs'

/**
 * Admin › Library: "Get more from the Slatebox library", the one switch for everything the library fetches from
 * app.slatebox.com (Community integrations too). Off, this server lists only the copy its image carries. An operator's
 * SLATEBOX_LIBRARY_SYNC wins. Below it, this server's Slatebox Cloud account: a Slatebox Cloud API token that copies
 * courses people made there (their packages carry answers, so Cloud gives them to a signed-in account only).
 */
export default function LibrarySyncCard() {
  const [sync, setSync] = useState(null)
  const [problem, setProblem] = useState('')
  const [token, setToken] = useState('')
  useEffect(() => {
    let live = true
    libraryApi.remoteCatalog({ kind: 'course' }).then((answer) => { if (live) setSync(answer.sync || null) }, () => {})
    return () => { live = false }
  }, [])
  if (!sync || sync.by === 'cloud') return null
  async function flip(event) {
    setProblem('')
    try {
      setSync(await libraryApi.setSync({ on: event.target.checked }))
    } catch (error) {
      setProblem(error?.reason || 'This could not be changed.')
    }
  }
  async function keepAccount(cloudToken) {
    setProblem('')
    try {
      setSync(await libraryApi.setSync({ cloudToken }))
      setToken('')
    } catch (error) {
      setProblem(error?.reason || 'This could not be saved.')
    }
  }
  const account = sync.account || {}
  return (
    <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 2, p: 2, mb: 3 }} data-library-sync-card="">
      <FormControlLabel control={<Switch checked={Boolean(sync.on)} onChange={flip} disabled={sync.locked} slotProps={{
        input: { 'data-library-sync': '' }
      }} />} label="Get more from the Slatebox library" />
      <Typography variant="body2" sx={{
        color: "text.secondary"
      }}>
        On, people here browse and copy everything in the public Slatebox library, fetched from app.slatebox.com only when they open it. Off, this server lists only the copy its image carries and fetches nothing.
      </Typography>
      {sync.locked && <Typography
        variant="body2"
        sx={{
          color: "text.secondary",
          mt: 1
        }}>Set by this server&apos;s operator ({sync.by === 'env' ? 'SLATEBOX_LIBRARY_SYNC' : 'settings'}).</Typography>}
      <Box sx={{ mt: 2 }} data-library-cloud-account={account.set ? 'set' : 'unset'}>
        <Typography variant="subtitle2">Slatebox Cloud account</Typography>
        <Typography variant="body2" sx={{
          color: "text.secondary"
        }}>
          Courses people made on Slatebox Cloud carry the answers to their checks, so Slatebox Cloud gives them to a signed-in account only. Add a Slatebox Cloud API token (Settings › API tokens on app.slatebox.com; read only is enough) and people here can copy them. It is used for nothing else.
        </Typography>
        {account.set && (
          <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', mt: 1 }}>
            <Typography variant="body2">{account.by === 'env' ? 'Signed in by this server\'s operator (SLATEBOX_LIBRARY_TOKEN).' : 'Signed in to Slatebox Cloud.'}</Typography>
            {!account.locked && <Button size="small" onClick={() => keepAccount(null)} data-library-cloud-forget="">Sign out</Button>}
          </Box>
        )}
        {!account.set && (
          <Box component="form" onSubmit={(event) => { event.preventDefault(); if (token.trim()) keepAccount(token.trim()) }} sx={{ display: 'flex', gap: 1, mt: 1, maxWidth: 520 }}>
            <TextField size="small" fullWidth type="password" label="Slatebox Cloud API token" value={token} onChange={(event) => setToken(event.target.value)} disabled={account.canSave === false} slotProps={{ htmlInput: { ...secretInputAttrs('cloud api token'), 'data-library-cloud-token': '' } }} />
            <Button type="submit" variant="outlined" disabled={!token.trim() || account.canSave === false}>Sign in</Button>
          </Box>
        )}
        {!account.set && account.canSave === false && <Typography
          variant="body2"
          sx={{
            color: "text.secondary",
            mt: 1
          }}>This server has no key to keep a token with. Its operator can set SLATEBOX_LIBRARY_TOKEN instead.</Typography>}
      </Box>
      {problem && <Alert severity="warning" sx={{ mt: 1 }}>{problem}</Alert>}
    </Box>
  );
}
