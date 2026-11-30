// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// An integration's logo on its tile (enterprise/common/integration-logos.mjs); for a listed vendor
// whose mark is not used, its monogram tile (the vendor's initials on Slatebox's neutral tile); else
// the neutral mark the caller gives (a Community card, a pasted address). The mark is a vector file, so it is crisp at any pixel density; its tile is white (dark for
// a light brand color) in both themes, so every brand color reads the way the brand drew it.
import React from 'react'
import PropTypes from 'prop-types'
import { LogoTile, MonogramTile } from '/imports/ui/components/VendorLogo.jsx'
import { markFor } from '../common/integration-logos.mjs'

// decorative: the name is written beside it, so the tile is hidden from screen readers (no repeated name).
// markFor: a gallery card by its id, an integration Slatebox connects itself by its kind (Miro, Vanta,
// Microsoft …), through the one shared registry; null (the caller's fallback) for Community cards and pasted addresses.
export default function IntegrationLogo({ card, size = 34, mark = 20, radius = '10px', fallback = null, decorative = false }) {
  const found = markFor(card)
  if (!found) return fallback
  if (found.kind === 'monogram') return <MonogramTile id={found.id} title={found.title} initials={found.initials} size={size} radius={radius} decorative={decorative} />
  return <LogoTile logo={found} size={size} mark={mark} radius={radius} decorative={decorative} dataAttr="data-integration-logo" />
}
IntegrationLogo.propTypes = {
  card: PropTypes.oneOfType([PropTypes.string, PropTypes.object]),
  size: PropTypes.number,
  mark: PropTypes.number,
  radius: PropTypes.string,
  fallback: PropTypes.node,
  decorative: PropTypes.bool,
}
