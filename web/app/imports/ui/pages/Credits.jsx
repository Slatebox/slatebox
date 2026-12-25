// Credits and licenses (/credits): the icon sets Slatebox carries, each with its owner, license,
// source and the trademark notice its owner asks for, and the sets read but not carried. Public: no
// sign-in. The words come from vendor-icons/info.mjs, the same record the icons' credits use.
import React from 'react'
import Box from '@mui/material/Box'
import Link from '@mui/material/Link'
import Typography from '@mui/material/Typography'
import AppPage from '../common/AppPage'
import { VENDOR_PACK_INFO, VENDOR_SETS_NOT_CARRIED } from '../../api/common/vendor-icons/info.mjs'

const h2 = { component: 'h2', sx: { fontWeight: 700, fontSize: 22, mt: 4, mb: 1 } }
const h3 = { component: 'h3', sx: { fontWeight: 700, fontSize: 18, mt: 3, mb: 0.5 } }
const body = { variant: 'body2', sx: { mb: 1, maxWidth: 720 } }

export default function Credits() {
  return (
    <AppPage component="main" title="Credits and licenses" titleId="credits-title" aria-labelledby="credits-title">
      <Typography {...body}>
        Slatebox is open source under the MIT License. The icon sets below are not: each keeps the terms its owner
        gives it. The icons are shown exactly as their owners publish them, never redrawn.
      </Typography>

      <Typography {...h2}>Cloud and Kubernetes icons</Typography>
      {VENDOR_PACK_INFO.map((p) => (
        <Box key={p.id} component="section" data-credit-set={p.id} aria-labelledby={`credit-${p.id}`}>
          <Typography id={`credit-${p.id}`} {...h3}>{p.setName}</Typography>
          <Typography {...body}><strong>By</strong> {p.owner}. <strong>License:</strong> <Link href={p.licenseUrl} target="_blank" rel="noopener">{p.license}</Link>. <strong>Source:</strong> <Link href={p.sourceUrl} target="_blank" rel="noopener">{p.sourceUrl}</Link></Typography>
          <Typography {...body}>{p.terms}</Typography>
          <Box component="ul" sx={{ mt: 0, mb: 1, pl: 3, maxWidth: 720 }}>
            {p.rules.map((r) => <Typography key={r} component="li" variant="body2">{r}</Typography>)}
          </Box>
          <Typography {...body}><strong>Credit shown with each icon:</strong> {p.credit}.</Typography>
          <Typography {...body}><strong>Trademarks:</strong> {p.trademark}</Typography>
        </Box>
      ))}

      {VENDOR_SETS_NOT_CARRIED.length > 0 && <Typography {...h3}>Not included</Typography>}
      {VENDOR_SETS_NOT_CARRIED.map((s) => (
        <Typography key={s.name} {...body}>
          <strong>{s.name}</strong> (<Link href={s.sourceUrl} target="_blank" rel="noopener">{s.sourceUrl}</Link>): {s.why} Their services
          are still found by name and drawn with Slatebox&apos;s own vendor-neutral cloud shapes.
        </Typography>
      ))}

      <Typography {...h2}>Other icons</Typography>
      <Typography {...body}>
        The cloud shape pack and Living architecture use public domain (CC0) icons from{' '}
        <Link href="https://thenounproject.com" target="_blank" rel="noopener">Noun Project</Link>, each credited where it is used.
        Icon search shows each Noun Project icon with the credit its creator asks for.
      </Typography>
      <Typography {...body}>
        Every other third-party component and its license is listed in{' '}
        <Link href="https://github.com/Slatebox/slatebox/blob/main/THIRD_PARTY.md" target="_blank" rel="noopener">THIRD_PARTY.md</Link>.
      </Typography>
      <Typography {...body}>
        Product names are trademarks of their owners. Naming a service, or showing its icon, does not mean its owner
        endorses Slatebox.
      </Typography>
    </AppPage>
  )
}
