// Where an imported slate came from (its importedFrom, or a sign-off's imported): a file's format
// and name, or, for a board brought in from a connection (Miro), the way back to the original. The
// slate is a copy kept beside the board, not a move: "Imported from Miro · Open original".
import React from 'react'
import PropTypes from 'prop-types'
import Link from '@mui/material/Link'
import Typography from '@mui/material/Typography'

const httpsOnly = (value) => {
  try {
    return new URL(String(value ?? '')).protocol === 'https:' ? String(value) : null
  } catch {
    return null
  }
}

export default function ImportedFrom({ imported, sx }) {
  if (!imported?.format) return null
  const original = httpsOnly(imported.sourceUrl)
  return (
    <Typography variant="body2" color="text.secondary" data-imported-from={imported.format} sx={sx}>
      {original ? (
        <>Imported from {imported.format} · <Link href={original} target="_blank" rel="noopener noreferrer" data-imported-original="">Open original</Link></>
      ) : imported.fileName ? `Imported from the ${imported.format} file ${imported.fileName}.` : `Imported from ${imported.format}.`}
    </Typography>
  )
}

ImportedFrom.propTypes = {
  imported: PropTypes.shape({ format: PropTypes.string, fileName: PropTypes.string, sourceUrl: PropTypes.string }),
  sx: PropTypes.object,
}
