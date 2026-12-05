// The moment a learner earns a course's certificate (Slatebox Learn U4): a short note at the foot of the screen with
// View certificate, which opens its /verify page (the page anyone checks it at, with the badge, Share and Add to
// LinkedIn). Shown when the server answers that the certificate was issued by that very call (credential.issuedNow).
//
// It sits above the course's own Back and Next (the learn controls, livePresenter.mjs .sbp-learn-controls: 44 px tall,
// clamp(12px, 2.4vh, 24px) from the foot), never over them: on a phone (390 px) a Snackbar at its usual 8 px from the
// foot lay across Back and Next for its 15 seconds. It has a close button beside View certificate (an Alert's own close
// X is dropped once it has an action, so the action carries both).
import React from 'react'
import Snackbar from '@mui/material/Snackbar'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import CloseIcon from '@mui/icons-material/Close'

/** How far from the foot of the screen the note sits: clear of the learn controls (their foot gap, 44 px, 20 px air). */
export const ABOVE_LEARN_CONTROLS = 'calc(clamp(12px, 2.4vh, 24px) + 64px)'

export default function CertificateToast({ credential, title = '', onClose }) {
  if (!credential?.verifyUrl) return null
  return (
    <Snackbar open anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }} autoHideDuration={15000} onClose={(_e, why) => { if (why !== 'clickaway') onClose?.() }}
      data-certificate-snackbar="" sx={{ bottom: { xs: ABOVE_LEARN_CONTROLS, sm: ABOVE_LEARN_CONTROLS } }}>
      <Alert severity="success" variant="filled" data-certificate-toast={credential.certificateId} sx={{ alignItems: 'center' }}
        action={(
          <>
            <Button color="inherit" size="small" href={credential.verifyUrl} target="_blank" rel="noopener">View certificate</Button>
            <IconButton color="inherit" size="small" aria-label="Close" title="Close" onClick={() => onClose?.()} data-certificate-close="" sx={{ ml: 0.5 }}>
              <CloseIcon fontSize="small" />
            </IconButton>
          </>
        )}>
        {title ? `You earned the certificate for ${title}.` : 'You earned the certificate for this course.'}
      </Alert>
    </Snackbar>
  )
}
