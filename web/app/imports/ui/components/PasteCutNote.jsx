import React from 'react'
import Snackbar from '@mui/material/Snackbar'

/** Said for a few seconds when a field could not hold all that was pasted into it (common/pasteCut.mjs). */
export default function PasteCutNote({ line, onClose }) {
  return <Snackbar open autoHideDuration={8000} onClose={(event, why) => { if (why !== 'clickaway') onClose() }} anchorOrigin={{ vertical: 'top', horizontal: 'center' }} data-paste-cut="" message={line} />
}
