// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// What a preview showed: the slates it will make (still pictures on a computer, names and counts on a
// phone), what it would post and any pull request it would open. Announced as it arrives.
import React, { Suspense } from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import usePhoneView from '/imports/ui/common/usePhoneView'
import { previewCaption, previewCards, previewSummary } from '../../recipesModel.mjs'
import RunNote from './RunNote'
import { lazyInside as lazy } from '/imports/ui/common/guarded'

// The slate pictures draw with the engine: it loads when a preview first shows one, never with the enterprise chunk
// (which loads on pages that carry no engine, such as the library).
const SnapSlate = lazy(() => import('/imports/ui/components/SnapSlate'))
SnapSlate.what = 'This preview'

export default function PreviewShown({ preview, inbound = false, githubUrl = null }) {
  const phone = usePhoneView()
  if (!preview) return null
  // each slate drawn into its own picture (previewCards: a preview's slates have no shareId of their own)
  const slates = previewCards(preview)
  return (
    <Box sx={{ display: 'grid', gap: 1.5 }} data-recipe-preview="">
      <Typography>{previewSummary(preview, { inbound })}</Typography>
      {preview.note?.text && <RunNote text={preview.note.text} action={preview.note.action} githubUrl={githubUrl} />}
      {phone
        ? (
          <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
            {slates.map((s) => <li key={`${s.role}:${s.key || s.name}`}><Typography variant="body2"><b>{s.name}</b> · {previewCaption(s)}</Typography></li>)}
          </Box>
        )
        : (
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
            {slates.map((s, i) => (
              <Box key={`${s.role}:${s.key || s.name}`} sx={{ display: 'grid', gap: 0.5 }}>
                <Box role="img" aria-label={s.name} sx={{ height: 160, border: 1, borderColor: 'divider', borderRadius: 1, overflow: 'hidden' }}>
                  <Box inert sx={{ width: '100%', height: '100%' }}><Suspense fallback={null}><SnapSlate slate={s.slate} allowDrag={false} allowZoom={false} index={i} /></Suspense></Box>
                </Box>
                <Typography fontWeight={650} noWrap>{s.name}</Typography>
                <Typography variant="caption" color="text.secondary">{previewCaption(s)}</Typography>
              </Box>
            ))}
          </Box>
        )}
      {(preview.wouldWrite || []).map((w) => <Typography key={`${w.kind}:${w.target}`} variant="body2">{w.kind === 'github.pull_request' ? 'Would open a pull request: ' : 'Would post: '}“{w.text}”</Typography>)}
    </Box>
  )
}
