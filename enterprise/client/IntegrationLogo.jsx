// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// An integration's logo on its tile (enterprise/common/integration-logos.mjs), or the neutral mark
// the caller gives when it has none (a Community card, a pasted address, a vendor whose mark is not
// used). The mark is a vector file, so it is crisp at any pixel density; its tile is white (dark for
// a light brand color) in both themes, so every brand color reads the way the brand drew it.
import React from 'react'
import PropTypes from 'prop-types'
import Box from '@mui/material/Box'
import { logoFor } from '../common/integration-logos.mjs'

// decorative: the name is written beside it, so the tile is hidden from screen readers (no repeated name).
export default function IntegrationLogo({ card, size = 34, mark = 20, radius = '10px', fallback = null, decorative = false }) {
  const logo = logoFor(card)
  if (!logo) return fallback
  const dark = logo.tile === 'dark'
  return (
    <Box data-integration-logo={logo.slug} aria-hidden={decorative ? 'true' : undefined}
      sx={(t) => ({
        width: size, height: size, borderRadius: radius, display: 'grid', placeItems: 'center', flexShrink: 0,
        bgcolor: dark ? '#1d2420' : '#ffffff', boxShadow: dark ? 'none' : 'inset 0 0 0 1px #dfe3d6',
        ...t.applyStyles('dark', { boxShadow: dark ? 'inset 0 0 0 1px rgba(255,255,255,0.18)' : 'none' }),
      })}>
      <Box component="img" src={logo.src} alt={decorative ? '' : `${logo.title} logo`} width={mark} height={mark} loading="lazy" decoding="async" draggable={false}
        sx={{ display: 'block', width: mark, height: mark, objectFit: 'contain' }} />
    </Box>
  )
}
IntegrationLogo.propTypes = {
  card: PropTypes.oneOfType([PropTypes.string, PropTypes.object]),
  size: PropTypes.number,
  mark: PropTypes.number,
  radius: PropTypes.string,
  fallback: PropTypes.node,
  decorative: PropTypes.bool,
}
