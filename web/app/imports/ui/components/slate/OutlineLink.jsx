import React from 'react'
import { useSetAtom } from 'jotai'
import Box from '@mui/material/Box'
import { isSlateDrawerOpen, whichSlatePanelIsExpanded } from '../../jotai/atoms'

/** Before the notes for whoever comes with the Tab key, out of sight until then: the whole slate as a list (SlateOutline). */
export default function OutlineLink() {
  const open = useSetAtom(isSlateDrawerOpen), choose = useSetAtom(whichSlatePanelIsExpanded)
  return (
    <Box component="button" type="button" data-open-outline="" onClick={() => { choose('outline'); open(true) }}
      sx={{ position: 'absolute', top: 12, left: 12, zIndex: 1100, minHeight: 44, px: 2, border: 0, borderRadius: 1, bgcolor: 'background.paper', color: 'text.primary', font: 'inherit', fontWeight: 600, boxShadow: 3, cursor: 'pointer',
        outline: '2px solid', outlineColor: 'primary.main', '&:not(:focus-visible)': { clipPath: 'inset(50%)', pointerEvents: 'none' } }}>
      Open the outline
    </Box>
  )
}
