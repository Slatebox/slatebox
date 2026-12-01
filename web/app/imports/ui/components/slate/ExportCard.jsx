// One group of the Export dialog (SlateExport.jsx): a bordered card with its name as a heading, one
// plain line saying what it makes, and its own choices and download. The Google slot
// (enterprise/client/GoogleIntegration.jsx, "Save to") draws its card with this too, so every group
// looks the same and a screen reader lists each one as a region by its name.
import React, { useId } from 'react'
import PropTypes from 'prop-types'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'

export default function ExportCard({ title, description, children, wide = false, ...rest }) {
  const id = useId()
  return (
    <Box
      component="section"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-about`}
      sx={{
        border: 1,
        borderColor: 'divider',
        borderRadius: 2,
        p: 2,
        display: 'flex',
        flexDirection: 'column',
        gap: 1.25,
        minWidth: 0,
        ...(wide && { gridColumn: '1 / -1' }),
      }}
      {...rest}
    >
      <Box>
        <Typography id={`${id}-title`} component="h3" variant="subtitle1" sx={{ fontWeight: 700, lineHeight: 1.3 }}>{title}</Typography>
        <Typography id={`${id}-about`} variant="body2" color="text.secondary">{description}</Typography>
      </Box>
      {children}
    </Box>
  )
}

ExportCard.propTypes = {
  title: PropTypes.string.isRequired,
  description: PropTypes.node.isRequired,
  children: PropTypes.node,
  wide: PropTypes.bool,
}
