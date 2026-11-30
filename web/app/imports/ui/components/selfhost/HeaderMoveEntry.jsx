// What the header's self-host button looks like, drawn from headerEntry (selfhost-reasons.mjs): Move
// to Cloud by default, Do more only with settings.public.selfhostDoMore on. Prop-driven (no Meteor),
// so scripts/selfhost-reasons.test.mjs renders it both ways. A quiet button, never a sales pill; on a
// phone an icon with its name for screen readers, so the header never overflows.
import React from 'react'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import CloudUploadOutlinedIcon from '@mui/icons-material/CloudUploadOutlined'
import RocketLaunchOutlinedIcon from '@mui/icons-material/RocketLaunchOutlined'
import CloudDoneOutlinedIcon from '@mui/icons-material/CloudDoneOutlined'

const ICONS = { upload: CloudUploadOutlinedIcon, rocket: RocketLaunchOutlinedIcon, 'cloud-done': CloudDoneOutlinedIcon }

export default function HeaderMoveEntry({ entry, phone, onClick }) {
  const Icon = ICONS[entry.icon] || CloudUploadOutlinedIcon
  // Move to Cloud (the default) names itself by its visible words, as it always has.
  const aria = entry.opens === 'panel' ? {} : { 'aria-label': entry.aria }
  const common = { onClick, 'aria-haspopup': 'dialog', 'data-testid': 'header-move-to-cloud', 'data-opens': entry.opens }
  return phone ? (
    <IconButton {...common} aria-label={entry.aria} sx={{ color: 'shell.secondaryInk', flex: 'none' }}><Icon /></IconButton>
  ) : (
    <Button {...common} {...aria} startIcon={<Icon sx={{ fontSize: '18px !important' }} />}
      sx={{ color: 'shell.secondaryInk', fontWeight: 600, textTransform: 'none', flex: 'none', borderRadius: 999, px: 1.25 }}>
      {entry.label}
    </Button>
  )
}
