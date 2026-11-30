// A vendor's logo tile (web/app/imports/api/common/vendor-logos.mjs): its own mark on a white tile
// (dark for a light brand color) in both themes, so every brand reads the way it was drawn; or, where
// Slatebox has no mark it may use, a neutral monogram tile with the vendor's initials. Same size and
// padding either way, so a row of vendors lines up. The mark is a vector file served by this app
// (never fetched from the vendor), crisp at any pixel density.
import React from 'react'
import PropTypes from 'prop-types'
import Box from '@mui/material/Box'
import { vendorMark } from '/imports/api/common/vendor-logos.mjs'

/** The neutral initials tile: Slatebox's own design, the vendor named for screen readers. */
export function MonogramTile({ title, initials, size = 34, radius = '10px', decorative = false, id = null }) {
  return (
    <Box data-vendor-monogram={id || title} role={decorative ? undefined : 'img'} aria-label={decorative ? undefined : title} aria-hidden={decorative ? 'true' : undefined}
      sx={(t) => ({
        width: size, height: size, borderRadius: radius, display: 'grid', placeItems: 'center', flexShrink: 0,
        bgcolor: '#eef1ea', color: '#34433a', boxShadow: 'inset 0 0 0 1px #dfe3d6',
        fontWeight: 700, fontSize: Math.round(size * (initials.length > 1 ? 0.36 : 0.44)), letterSpacing: initials.length > 1 ? '0.02em' : 0, lineHeight: 1, userSelect: 'none',
        ...t.applyStyles('dark', { bgcolor: '#2a332d', color: '#dfe6da', boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.18)' }),
      })}>
      {initials}
    </Box>
  )
}
MonogramTile.propTypes = { title: PropTypes.string.isRequired, initials: PropTypes.string.isRequired, size: PropTypes.number, radius: PropTypes.string, decorative: PropTypes.bool, id: PropTypes.string }

/** The vendor's mark tile. decorative: its name is written beside it, so screen readers skip the tile. */
export default function VendorLogo({ vendor, size = 34, mark = 20, radius = '10px', decorative = false, fallback = null }) {
  const found = vendorMark(vendor)
  if (!found) return fallback
  if (found.kind === 'monogram') return <MonogramTile id={found.id} title={found.title} initials={found.initials} size={size} radius={radius} decorative={decorative} />
  const dark = found.tile === 'dark'
  return (
    <Box data-vendor-logo={found.slug} aria-hidden={decorative ? 'true' : undefined}
      sx={(t) => ({
        width: size, height: size, borderRadius: radius, display: 'grid', placeItems: 'center', flexShrink: 0,
        bgcolor: dark ? '#1d2420' : '#ffffff', boxShadow: dark ? 'none' : 'inset 0 0 0 1px #dfe3d6',
        ...t.applyStyles('dark', { boxShadow: dark ? 'inset 0 0 0 1px rgba(255,255,255,0.18)' : 'none' }),
      })}>
      <Box component="img" src={found.src} alt={decorative ? '' : `${found.title} logo`} width={mark} height={mark} loading="lazy" decoding="async" draggable={false}
        sx={{ display: 'block', width: mark, height: mark, objectFit: 'contain' }} />
    </Box>
  )
}
VendorLogo.propTypes = {
  vendor: PropTypes.string,
  size: PropTypes.number,
  mark: PropTypes.number,
  radius: PropTypes.string,
  decorative: PropTypes.bool,
  fallback: PropTypes.node,
}

/** A vendor's name with its tile before it, as a heading or a row label. */
export function VendorName({ vendor, children, size = 28, mark = 16, gap = 1, sx = {} }) {
  return (
    <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap, ...sx }}>
      <VendorLogo vendor={vendor} size={size} mark={mark} radius="8px" decorative />
      <span>{children}</span>
    </Box>
  )
}
VendorName.propTypes = { vendor: PropTypes.string, children: PropTypes.node, size: PropTypes.number, mark: PropTypes.number, gap: PropTypes.number, sx: PropTypes.object }
