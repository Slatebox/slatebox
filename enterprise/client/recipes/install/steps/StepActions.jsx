// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// A step's buttons: the primary one last, at the end of the step at every width. (They used to stay at the foot of a
// phone's screen, over the cards above them and their buttons.)
import React from 'react'
import Box from '@mui/material/Box'

export default function StepActions({ children }) {
  return (
    <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center', py: 1 }} data-install-actions="">
      {children}
    </Box>
  )
}
