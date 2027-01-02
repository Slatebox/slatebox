// One person in the Share window: who they are, and beside it (children) what they may do. On a phone the choices stand
// under the name, so an email address has the row's whole width; one still too long for it breaks at its @ or a dot.
import React from 'react'
import TableCell from '@mui/material/TableCell'
import TableRow from '@mui/material/TableRow'

const PHONE_NAME = { '@media (max-width:599.95px)': { display: 'block', borderBottom: 0, pb: 0, pt: 1.5 } }

/** The words with a place to break after each @ and dot. */
export const breakable = (name) => String(name).match(/[^@.]*[@.]?/g).filter(Boolean).map((part, i) => <React.Fragment key={i}>{i > 0 && <wbr />}{part}</React.Fragment>) // eslint-disable-line react/no-array-index-key

export default function SharedWithRow({ name, shaded = false, children }) {
  return (
    <TableRow sx={{ display: { xs: 'block', sm: 'table-row' }, bgcolor: shaded ? 'shell.offset' : '' }}>
      <TableCell data-share-person="" sx={{ minWidth: 96, overflowWrap: 'anywhere', ...PHONE_NAME }}>
        {breakable(name)}
      </TableCell>
      <TableCell sx={{ display: { xs: 'block', sm: 'table-cell' } }}>{children}</TableCell>
    </TableRow>
  )
}
