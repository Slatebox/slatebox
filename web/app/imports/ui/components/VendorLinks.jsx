// The links beside a Connect step (api/common/vendor-links.mjs): where at the vendor to make the key,
// token or address, and the vendor's own page about it. Each opens in a new tab with
// rel="noopener noreferrer"; anything that is not an https address is never rendered.
import React from 'react'
import Typography from '@mui/material/Typography'
import { NEW_TAB, safeVendorLinks } from '../../api/common/vendor-links.mjs'

/**
 * links: [{ label, href }]. lead: words before the links ("Make it here:"), optional.
 * Renders nothing when there is no safe link.
 */
export default function VendorLinks({ links, lead = null, vendor = null, sx = null }) {
  const safe = safeVendorLinks(links)
  if (!safe.length) return null
  return (
    <Typography
      variant="caption"
      component="p"
      data-vendor-links={vendor || ''}
      sx={{
        color: "text.secondary",
        m: 0,
        lineHeight: 1.5,
        ...sx
      }}>
      {lead && <>{lead}{' '}</>}
      {safe.map((l, i) => (
        <React.Fragment key={l.href}>
          {i > 0 && ' · '}
          <a href={l.href} target={NEW_TAB.target} rel={NEW_TAB.rel} style={{ color: 'inherit', fontWeight: 650 }}>
            {l.label}
            <span aria-hidden="true"> ↗</span>
            <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }}> (opens in a new tab)</span>
          </a>
        </React.Fragment>
      ))}
    </Typography>
  );
}
