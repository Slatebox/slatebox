// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// An integration's side sheet on the Integrations page: everything about one vendor in one place
// (its connection for recipes, its agent on slates, the recipes it powers). A drawer from the right
// on a wide screen (480px); a bottom sheet nearly the screen's height on a phone, with a grip and a
// back arrow. Esc closes it and focus goes back to the tile (the drawer restores it). The page
// fills it (IntegrationsPage); this is its frame and its title row.
import React, { useRef } from 'react'
import Box from '@mui/material/Box'
import Drawer from '@mui/material/Drawer'
import IconButton from '@mui/material/IconButton'
import Typography from '@mui/material/Typography'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import CloseIcon from '@mui/icons-material/Close'
import { StatusPill } from './IntegrationsOverview'

const TITLE_ID = 'integration-sheet-title'

/** A titled part of the sheet ("On slates", "Recipes it powers" …). */
export function SheetSection({ title, children, ...props }) {
  return (
    <Box component="section" sx={{ display: 'grid', gap: 1, pt: 2, borderTop: '1px solid', borderColor: 'divider', '&:first-of-type': { borderTop: 0, pt: 0 } }}
      // eslint-disable-next-line react/jsx-props-no-spreading
      {...props}>
      {title && <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 700 }}>{title}</Typography>}
      {children}
    </Box>
  )
}

export default function IntegrationSheet({ tile: current, open, phone, logo: currentLogo, onClose, children }) {
  // While it slides away the page has already let go of the tile: keep its title row until it is gone.
  const last = useRef({ tile: null, logo: null })
  if (current) last.current = { tile: current, logo: currentLogo }
  const { tile, logo } = current ? { tile: current, logo: currentLogo } : last.current
  return (
    <Drawer anchor={phone ? 'bottom' : 'right'} open={open} onClose={onClose}
      slotProps={{
        paper: {
          role: 'dialog',
          'aria-modal': true,
          'aria-labelledby': TITLE_ID,
          'data-integration-sheet': tile?.id || '',
          sx: phone
            ? { height: 'calc(100dvh - 16px)', borderRadius: '16px 16px 0 0', display: 'flex', flexDirection: 'column', bgcolor: 'background.paper', backgroundImage: 'none' }
            : { width: 480, maxWidth: '100vw', display: 'flex', flexDirection: 'column', bgcolor: 'background.paper', backgroundImage: 'none' },
        }
      }}>
      {phone && <Box aria-hidden sx={{ width: 36, height: 4, borderRadius: 2, bgcolor: 'divider', mx: 'auto', mt: 1 }} />}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, px: 2, py: 1.5, borderBottom: '1px solid', borderColor: 'divider' }}>
        {phone && <IconButton onClick={onClose} aria-label="Back to integrations" edge="start" data-integration-sheet-close="" sx={{ width: 44, height: 44 }}><ArrowBackIcon /></IconButton>}
        {logo}
        <Typography id={TITLE_ID} variant="h6" component="h2" sx={{ fontWeight: 750, flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{tile?.name}</Typography>
        {tile && <StatusPill tile={tile} />}
        {!phone && <IconButton onClick={onClose} aria-label="Close" data-integration-sheet-close="" sx={{ width: 44, height: 44 }}><CloseIcon /></IconButton>}
      </Box>
      <Box sx={{ flex: 1, overflowY: 'auto', p: 2, display: 'grid', alignContent: 'start', gap: 2 }}>
        {children}
      </Box>
    </Drawer>
  );
}
