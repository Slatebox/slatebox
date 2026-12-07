// The moment a learner earns a course's certificate (Slatebox Learn U4): a short note at the foot of the screen with
// View certificate, which opens its /verify page (the page anyone checks it at, with the badge, Share and Add to
// LinkedIn), and Add to LinkedIn itself with the fields to copy if LinkedIn's form opens empty (AddToLinkedIn). Shown when the server answers that the certificate was issued by that very call (credential.issuedNow).
// In a course it sits above the player's Back and Next, never over them (useClearOfLearnChrome); on a phone its words
// take the full width and View certificate with the close X (a finger's 44px) go on a row under them.
import React from 'react'
import Snackbar from '@mui/material/Snackbar'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import CloseIcon from '@mui/icons-material/Close'
import { clearStyle, useClearOfLearnChrome } from './learnChromeClear.mjs'
import AddToLinkedIn from './AddToLinkedIn'

/** The toast's own layout: one row from 600px up; under it, the words over a row of View certificate and the X. */
const TOAST_SX = Object.freeze({
  flexWrap: { xs: 'wrap', sm: 'nowrap' },
  alignItems: 'center',
  '& .MuiAlert-message': { flex: { xs: '1 1 calc(100% - 34px)', sm: '0 1 auto' } },
  '& .MuiAlert-action': { width: { xs: '100%', sm: 'auto' }, flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center', gap: 0.5, pt: 0, pl: { xs: 0, sm: 2 }, ml: { xs: 0, sm: 'auto' }, mr: { xs: -1, sm: -1 } },
})

export default function CertificateToast({ credential, title = '', onClose }) {
  const bottom = useClearOfLearnChrome(Boolean(credential?.verifyUrl))
  if (!credential?.verifyUrl) return null
  return (
    <Snackbar open anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }} autoHideDuration={15000} onClose={(_e, why) => { if (why !== 'clickaway') onClose?.() }}
      style={clearStyle(bottom)} data-certificate-toast-bar="">
      <Alert severity="success" variant="filled" onClose={onClose} data-certificate-toast={credential.certificateId} sx={TOAST_SX}
        // an Alert with an action draws no close X of its own: it is in the action, so a phone can clear it at once (the
        // pointer over it pauses the 15 s, so it could otherwise stay)
        action={<>
          <Button color="inherit" size="small" href={credential.verifyUrl} target="_blank" rel="noopener" sx={{ whiteSpace: 'nowrap', minHeight: 44, px: 1.5 }}>View certificate</Button>
          {credential.linkedInUrl && <AddToLinkedIn linkedInUrl={credential.linkedInUrl} issuer={credential.issuer || 'Slatebox'} color="inherit" buttonSx={{ minHeight: 44 }} />}
          <IconButton color="inherit" aria-label="Close" onClick={() => onClose?.()} data-certificate-toast-close="" sx={{ width: 44, height: 44 }}><CloseIcon fontSize="small" /></IconButton>
        </>}>
        {title ? `You earned the certificate for ${title}.` : 'You earned the certificate for this course.'}
      </Alert>
    </Snackbar>
  )
}
