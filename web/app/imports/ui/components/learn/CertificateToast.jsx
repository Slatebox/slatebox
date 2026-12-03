// The moment a learner earns a course's certificate (Slatebox Learn U4): a short note at the foot of the screen with
// View certificate, which opens its /verify page (the page anyone checks it at, with the badge, Share and Add to
// LinkedIn). Shown when the server answers that the certificate was issued by that very call (credential.issuedNow).
import React from 'react'
import Snackbar from '@mui/material/Snackbar'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'

export default function CertificateToast({ credential, title = '', onClose }) {
  if (!credential?.verifyUrl) return null
  return (
    <Snackbar open anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }} autoHideDuration={15000} onClose={(_e, why) => { if (why !== 'clickaway') onClose?.() }}>
      <Alert severity="success" variant="filled" onClose={onClose} data-certificate-toast={credential.certificateId}
        action={<Button color="inherit" size="small" href={credential.verifyUrl} target="_blank" rel="noopener">View certificate</Button>}>
        {title ? `You earned the certificate for ${title}.` : 'You earned the certificate for this course.'}
      </Alert>
    </Snackbar>
  )
}
