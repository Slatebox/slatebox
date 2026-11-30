// A vendor's logo tile (web/app/imports/api/common/vendor-logos.mjs): its own mark on a white tile
// (dark for a light brand color) in both themes, so every brand reads the way it was drawn; or, where
// Slatebox has no mark it may use, a neutral monogram tile with the vendor's initials. Same size and
// padding either way, so a row of vendors lines up. The mark is a file served by this app (never
// fetched from the vendor). Tiles are spans, so they sit inside a heading or a paragraph as valid HTML.
import React from 'react'
import PropTypes from 'prop-types'
import Box from '@mui/material/Box'
import { vendorMark } from '/imports/api/common/vendor-logos.mjs'

/** The neutral initials tile: Slatebox's own design, the vendor named for screen readers. */
export function MonogramTile({ title, initials, size = 34, radius = '10px', decorative = false, id = null }) {
  return (
    <Box component="span" data-vendor-monogram={id || title} role={decorative ? undefined : 'img'} aria-label={decorative ? undefined : title} aria-hidden={decorative ? 'true' : undefined}
      sx={(t) => ({
        width: size, height: size, borderRadius: radius, display: 'inline-grid', placeItems: 'center', flexShrink: 0, verticalAlign: 'middle',
        bgcolor: '#eef1ea', color: '#34433a', boxShadow: 'inset 0 0 0 1px #dfe3d6',
        fontWeight: 700, fontSize: Math.round(size * (initials.length > 1 ? 0.36 : 0.44)), letterSpacing: initials.length > 1 ? '0.02em' : 0, lineHeight: 1, userSelect: 'none',
        ...t.applyStyles('dark', { bgcolor: '#2a332d', color: '#dfe6da', boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.18)' }),
      })}>
      {initials}
    </Box>
  )
}
MonogramTile.propTypes = { title: PropTypes.string.isRequired, initials: PropTypes.string.isRequired, size: PropTypes.number, radius: PropTypes.string, decorative: PropTypes.bool, id: PropTypes.string }

/** A logo on its tile: white (dark for a light brand color, or the vendor's own approved color: tileHex) in both themes. */
export function LogoTile({ logo, size = 34, mark = 20, radius = '10px', decorative = false, dataAttr = 'data-vendor-logo' }) {
  const dark = logo.tile === 'dark'
  const bg = logo.tileHex ? `#${logo.tileHex}` : dark ? '#1d2420' : '#ffffff'
  const ring = logo.tileHex || dark ? 'none' : 'inset 0 0 0 1px #dfe3d6'
  return (
    <Box component="span" {...{ [dataAttr]: logo.slug }} aria-hidden={decorative ? 'true' : undefined}
      sx={(t) => ({
        width: size, height: size, borderRadius: radius, display: 'inline-grid', placeItems: 'center', flexShrink: 0, verticalAlign: 'middle',
        bgcolor: bg, boxShadow: ring,
        ...t.applyStyles('dark', { boxShadow: logo.tileHex || dark ? 'inset 0 0 0 1px rgba(255,255,255,0.18)' : 'none' }),
      })}>
      <Box component="img" src={logo.src} alt={decorative ? '' : `${logo.title} logo`} width={mark} height={mark} loading="lazy" decoding="async" draggable={false}
        sx={{ display: 'block', width: mark, height: mark, objectFit: 'contain' }} />
    </Box>
  )
}
LogoTile.propTypes = { logo: PropTypes.shape({ slug: PropTypes.string, src: PropTypes.string, title: PropTypes.string, tile: PropTypes.string, tileHex: PropTypes.string }).isRequired, size: PropTypes.number, mark: PropTypes.number, radius: PropTypes.string, decorative: PropTypes.bool, dataAttr: PropTypes.string }

/** The vendor's mark tile. decorative: its name is written beside it, so screen readers skip the tile. */
export default function VendorLogo({ vendor, size = 34, mark = 20, radius = '10px', decorative = false, fallback = null }) {
  const found = vendorMark(vendor)
  if (!found) return fallback
  if (found.kind === 'monogram') return <MonogramTile id={found.id} title={found.title} initials={found.initials} size={size} radius={radius} decorative={decorative} />
  return <LogoTile logo={found} size={size} mark={mark} radius={radius} decorative={decorative} />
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
