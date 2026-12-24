import React from 'react'
import Box from '@mui/material/Box'
import IconButton from '@mui/material/IconButton'
import CloseIcon from '@mui/icons-material/Close'

/** What the words are about, in front of them: a kind that was picked (art), or what is selected (thumb), with its own ×. */
export default function MakeTag({ art = null, thumb = null, children, onClear, clearLabel = 'Pick something else', ...rest }) {
  return <Box {...rest} data-make-tag="" sx={{ display: 'inline-flex', alignItems: 'center', gap: .75, flex: 'none', maxWidth: '100%', minHeight: 36, pl: .5, pr: .25, boxSizing: 'border-box', borderRadius: 2,
    bgcolor: 'shell.selected', color: 'shell.selectedInk', fontSize: 14, fontWeight: 600, lineHeight: 1.2 }}>
    {(art || thumb) && <Box aria-hidden="true" sx={{ width: 46, aspectRatio: '16 / 9', flex: 'none', borderRadius: '5px', overflow: 'hidden', lineHeight: 0 }}>{art || thumb}</Box>}
    <Box component="span" sx={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{children}</Box>
    {onClear && <IconButton size="small" aria-label={clearLabel} onClick={onClear} sx={{ color: 'inherit', width: 32, height: 32, flex: 'none' }}><CloseIcon sx={{ fontSize: 17 }} /></IconButton>}
  </Box>
}
