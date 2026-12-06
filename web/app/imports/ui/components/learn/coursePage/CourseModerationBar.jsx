import React from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import { queueCourseActions, queueCourseChips } from './courseModeration.mjs'

/**
 * A public course's row in Library review (the Reported and New courses tabs): what moderation knows as chips, and the
 * decisions that apply to it now (courses.feature): Index, Staff pick, Stop indexing, Mark as checked, Hide or
 * Restore. onFeature(action) runs one.
 */
export default function CourseModerationBar({ item, busy = false, onFeature }) {
  const chips = queueCourseChips(item)
  const notes = item?.moderation?.catalogRequest?.notes || []
  return (
    <Box data-course-moderation="" sx={{ display: 'grid', gap: 0.75 }}>
      {notes.length > 0 && (
        <Box component="ul" data-catalog-notes="" sx={{ m: 0, pl: 2.5, fontSize: '0.8125rem', color: 'text.secondary' }}>
          {notes.map((note) => <li key={note}>{note}</li>)}
        </Box>
      )}
      {chips.length > 0 && (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
          {chips.map((chip) => <Chip key={chip.label} size="small" color={chip.color} variant={chip.color === 'default' ? 'outlined' : 'filled'} label={chip.label} />)}
        </Box>
      )}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
        {queueCourseActions(item).map((entry) => (
          <Button key={entry.action + entry.label} size="small" variant={entry.action === 'index' || entry.action === 'restore' || entry.action === 'list' ? 'contained' : 'text'}
            color={entry.color || 'primary'} disabled={busy} onClick={() => onFeature(entry.action)} data-course-feature={entry.action}>
            {entry.label}
          </Button>
        ))}
      </Box>
    </Box>
  )
}
