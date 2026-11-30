// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Preview: from here what it was set up with is kept. The project (when new) and the draft are made now,
// once, and its first run is worked out on the real data (recipes.install.preview): nothing is saved or
// posted. It runs on its own when this step is reached; Change something goes back to the choices.
import React from 'react'
import PropTypes from 'prop-types'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import CircularProgress from '@mui/material/CircularProgress'
import recipesApi from '../../recipesApi'
import PreviewShown from './PreviewShown'
import StepActions from './StepActions'

export default function Preview({ view, busy, act, installId, preview, onChange }) {
  return (
    <Box sx={{ display: 'grid', gap: 2 }}>
      <Box aria-live="polite" sx={{ display: 'grid', gap: 2 }}>
        {busy === 'preview' && <Typography sx={{ display: 'flex', gap: 1, alignItems: 'center' }} color="text.secondary"><CircularProgress size={18} /> Working out what it makes. Nothing is saved yet…</Typography>}
        {view.previewed && <PreviewShown preview={preview} />}
      </Box>
      <StepActions>
        <Button onClick={onChange} disabled={Boolean(busy)}>Change something</Button>
        {!view.previewed && busy !== 'preview' && <Button variant="contained" disableElevation onClick={() => act('preview', () => recipesApi.install.preview({ installId }))}>Try again</Button>}
      </StepActions>
    </Box>
  )
}
Preview.propTypes = { view: PropTypes.object.isRequired, busy: PropTypes.string, act: PropTypes.func.isRequired, installId: PropTypes.string, preview: PropTypes.object, onChange: PropTypes.func.isRequired }
