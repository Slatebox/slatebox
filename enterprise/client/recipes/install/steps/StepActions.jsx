// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// A step's buttons: the primary one last. On a phone they stay at the bottom of the screen.
import React from 'react'
import PropTypes from 'prop-types'
import Box from '@mui/material/Box'

export default function StepActions({ children }) {
  return (
    <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center',
      position: { xs: 'sticky', sm: 'static' }, bottom: { xs: 0 }, bgcolor: 'background.paper', py: 1, zIndex: 1 }} data-install-actions="">
      {children}
    </Box>
  )
}
StepActions.propTypes = { children: PropTypes.node }
