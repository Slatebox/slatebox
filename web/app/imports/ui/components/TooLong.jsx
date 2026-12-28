import React from 'react'
import Typography from '@mui/material/Typography'
import ReadableRed from '../common/ReadableRed'

/** Under a message box that holds more words than are read at once: by how much (words-limit.mjs tooLongLine). Always there, so a screen reader hears it come. */
export default function TooLong({ id, line }) {
  return <ReadableRed><Typography id={id} role="status" variant="body2" data-too-long={line ? '' : undefined} sx={{ color: 'error.main', ...(line && { mt: .75, px: .5 }) }}>{line}</Typography></ReadableRed>
}
