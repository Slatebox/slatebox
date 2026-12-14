// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Preview: from here what it was set up with is kept. The project (when new) and the draft are made now,
// once, and its first run is worked out on the real data (recipes.install.preview): nothing is saved or
// posted. It runs on its own when this step is reached by a click on this page; from a link alone it
// waits on Show what it makes. Change something goes back to the choices.
import React from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import CircularProgress from '@mui/material/CircularProgress'
import recipesApi from '../../recipesApi'
import PreviewShown from './PreviewShown'
import StepActions from './StepActions'
import RunNote from './RunNote'

export default function Preview({ view, busy, act, installId, preview, onChange, error = '', errorAction = null }) {
  const githubUrl = (view.connect || []).find((c) => c.vendor === 'github')?.url || null
  return (
    <Box sx={{ display: 'grid', gap: 2 }}>
      <Box aria-live="polite" sx={{ display: 'grid', gap: 2 }}>
        {!view.previewed && busy !== 'preview' && !error && <Typography sx={{
          color: "text.secondary"
        }}>See what it makes before anything is saved or posted.</Typography>}
        {busy === 'preview' && <Typography
          sx={{
            color: "text.secondary",
            display: 'flex',
            gap: 1,
            alignItems: 'center'
          }}><CircularProgress size={18} /> Working out what it makes. Nothing is saved yet…</Typography>}
        {view.previewed && <PreviewShown preview={preview} githubUrl={githubUrl} />}
        {!view.previewed && error && errorAction && <RunNote action={errorAction} githubUrl={githubUrl} />}
      </Box>
      <StepActions>
        <Button onClick={onChange} disabled={Boolean(busy)}>Change something</Button>
        {!view.previewed && busy !== 'preview' && <Button variant="contained" disableElevation onClick={() => act('preview', () => recipesApi.install.preview({ installId }))} data-install-show="">{error ? 'Try again' : 'Show what it makes'}</Button>}
      </StepActions>
    </Box>
  );
}
