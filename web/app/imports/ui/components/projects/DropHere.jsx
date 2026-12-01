// The words on a drop target under the pointer that takes what is dragged (dropSx draws the rest).
import React from 'react'
import PropTypes from 'prop-types'
import Box from '@mui/material/Box'

export default function DropHere({ drop }) {
  if (!drop.over || !drop.ok) return null
  return (
    <Box component="span" data-drop-here="" aria-hidden="true"
      sx={{ flex: 'none', ml: 0.5, px: 0.75, py: 0.1, borderRadius: 1, bgcolor: 'primary.main', color: 'primary.contrastText', font: '600 11px/1.6 system-ui, sans-serif', whiteSpace: 'nowrap' }}>
      Drop here
    </Box>
  )
}

DropHere.propTypes = { drop: PropTypes.shape({ over: PropTypes.bool, ok: PropTypes.bool }).isRequired }
