// The slate's icon credits in its settings panel: every vendor icon set the slate shows (AWS,
// Azure, Google Cloud, Kubernetes) with its credit, license address and trademark notice. Shown
// whether or not the slate keeps its credit legend note (a person may delete that note).
// slate: the currentSlate atom's value (the slate as Canvas exports it after every change, its own
// and, for notes, a collaborator's: pages/Canvas.jsx contextuallySetSlate), or an engine slate.
// The panel stays mounted; it reads the sets again whenever that value changes, and only then.
import React from 'react'
import Link from '@mui/material/Link'
import Typography from '@mui/material/Typography'
import { creditLines, vendorPacksOn } from '../../../api/common/vendor-icons/legend.mjs'

/** The notes of a slate as the atom holds it (nodes: [{ options }]) or as the engine does. */
const notesOf = (slate) => (Array.isArray(slate?.nodes) ? slate.nodes : slate?.nodes?.allNodes ?? [])

export default function IconCredits({ slate }) {
  const nodes = notesOf(slate)
  const packs = React.useMemo(() => vendorPacksOn(nodes.map((n) => n?.options ?? n)), [nodes])
  if (!packs.length) return null
  return (
    <section aria-labelledby="slate-icon-credits" data-icon-credits={packs.join(' ')}>
      <Typography id="slate-icon-credits" variant="subtitle2" sx={{ mt: 1 }}>Icon credits</Typography>
      {creditLines(packs).map((line) => (
        <Typography
          key={line}
          variant="body2"
          sx={{
            color: "text.secondary",
            mb: 0.5
          }}>{line}</Typography>
      ))}
      <Link href="/credits" target="_blank" rel="noopener" variant="body2">Credits and licenses</Link>
    </section>
  );
}
