import React, { useEffect, useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import FormControlLabel from '@mui/material/FormControlLabel'
import Switch from '@mui/material/Switch'
import Typography from '@mui/material/Typography'
import libraryApi from '../../../../api/client/library'

/**
 * Admin › Library: "Get more from the Slatebox library", the one switch for everything the library fetches from
 * app.slatebox.com. Off, this server lists only the copy its image carries. An operator's SLATEBOX_LIBRARY_SYNC wins.
 */
export default function LibrarySyncCard() {
  const [sync, setSync] = useState(null)
  const [problem, setProblem] = useState('')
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
  return (
    <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 2, p: 2, mb: 3 }} data-library-sync-card="">
      <FormControlLabel control={<Switch checked={Boolean(sync.on)} onChange={flip} disabled={sync.locked} inputProps={{ 'data-library-sync': '' }} />} label="Get more from the Slatebox library" />
      <Typography variant="body2" color="text.secondary">
        On, people here browse and copy everything in the public Slatebox library, fetched from app.slatebox.com only when they open it. Off, this server lists only the copy its image carries and fetches nothing.
      </Typography>
      {sync.locked && <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>Set by this server&apos;s operator ({sync.by === 'env' ? 'SLATEBOX_LIBRARY_SYNC' : 'settings'}).</Typography>}
      {problem && <Alert severity="warning" sx={{ mt: 1 }}>{problem}</Alert>}
    </Box>
  )
}
