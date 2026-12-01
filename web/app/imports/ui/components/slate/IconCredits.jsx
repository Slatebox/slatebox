// The slate's icon credits in its settings panel: every vendor icon set the slate shows (AWS,
// Azure, Google Cloud, Kubernetes) with its credit, license address and trademark notice. Shown
// whether or not the slate keeps its credit legend note (a person may delete that note).
import React from 'react'
import Link from '@mui/material/Link'
import Typography from '@mui/material/Typography'
import { creditLines, vendorPacksOn } from '../../../api/common/vendor-icons/legend.mjs'

export default function IconCredits({ nodes }) {
  const packs = vendorPacksOn((nodes || []).map((n) => n?.options ?? n))
  if (!packs.length) return null
  return (
    <section aria-labelledby="slate-icon-credits" data-icon-credits={packs.join(' ')}>
      <Typography id="slate-icon-credits" variant="subtitle2" sx={{ mt: 1 }}>Icon credits</Typography>
      {creditLines(packs).map((line) => (
        <Typography key={line} variant="body2" color="text.secondary" sx={{ mb: 0.5 }}>{line}</Typography>
      ))}
      <Link href="/credits" target="_blank" rel="noopener" variant="body2">Credits and licenses</Link>
    </section>
  )
}
