// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// What a preview showed: the slates it will make (still pictures on a computer, names and counts on a
// phone), what it would post and any pull request it would open. Announced as it arrives.
import React from 'react'
import PropTypes from 'prop-types'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import SnapSlate from '/imports/ui/components/SnapSlate'
import usePhoneView from '/imports/ui/common/usePhoneView'
import { previewSummary } from '../../recipesModel.mjs'

const counts = (s) => [s.counts?.notes && `${s.counts.notes} notes`, s.counts?.connectors && `${s.counts.connectors} connectors`, s.counts?.cards && `${s.counts.cards} cards`].filter(Boolean).join(' · ') || 'Empty for now'

export default function PreviewShown({ preview }) {
  const phone = usePhoneView()
  if (!preview) return null
  const slates = preview.slates || []
  return (
    <Box sx={{ display: 'grid', gap: 1.5 }} data-recipe-preview="">
      <Typography>{previewSummary(preview)}</Typography>
      {preview.partial && <Typography variant="body2" color="text.secondary">Part of it was left out to stay within its budget: {preview.partial}.</Typography>}
      {phone
        ? (
          <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
            {slates.map((s) => <li key={`${s.role}:${s.key || s.name}`}><Typography variant="body2"><b>{s.name}</b> · {counts(s)}</Typography></li>)}
          </Box>
        )
        : (
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
            {slates.map((s) => (
              <Box key={`${s.role}:${s.key || s.name}`} sx={{ display: 'grid', gap: 0.5 }}>
                <Box role="img" aria-label={s.name} sx={{ height: 160, border: 1, borderColor: 'divider', borderRadius: 1, overflow: 'hidden' }}>
                  <Box inert="" sx={{ width: '100%', height: '100%' }}><SnapSlate slate={s.slate} allowDrag={false} allowZoom={false} /></Box>
                </Box>
                <Typography fontWeight={650} noWrap>{s.name}</Typography>
                <Typography variant="caption" color="text.secondary">{counts(s)}</Typography>
              </Box>
            ))}
          </Box>
        )}
      {(preview.wouldWrite || []).map((w) => <Typography key={`${w.kind}:${w.target}`} variant="body2">{w.kind === 'github.pull_request' ? 'Would open a pull request: ' : 'Would post: '}“{w.text}”</Typography>)}
    </Box>
  )
}
PreviewShown.propTypes = { preview: PropTypes.object }
