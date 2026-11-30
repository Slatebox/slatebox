// The header's Do more on a self-hosted install (owner, 2026-11-30), for this server's administrator
// only: it opens the Do more sheet (ReasonsSheet), two paths said plainly: stay on this server and
// switch on what it can do today, or move the team to Slatebox Cloud. Move your team in the sheet
// opens the move (MoveToCloudPanel, owner 2026-11-25). After a finished move the button reads On
// Slatebox Cloud and opens the move panel itself (its banner switch). A hint elsewhere (signed-off
// versions, Live) opens the same sheet on its reason. The sheet and the move panel are drawn by
// ReasonsSheetHost (mounted once in Main.jsx, on every signed-in page); this button only asks for them.
// A quiet button, never a sales pill; on a phone it collapses to an icon with its name for screen
// readers, so the header never overflows. Nothing on Slatebox Cloud, for guests, for members, or
// before the server says who is admin.
// Who sees it: imports/api/common/selfhost-options.mjs cloudMoveOffer (scripts/selfhost-options.test.mjs);
// its words: imports/api/common/selfhost-reasons.mjs (scripts/selfhost-reasons.test.mjs).
import React from 'react'
import { Meteor } from 'meteor/meteor'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import useMediaQuery from '@mui/material/useMediaQuery'
import RocketLaunchOutlinedIcon from '@mui/icons-material/RocketLaunchOutlined'
import CloudDoneOutlinedIcon from '@mui/icons-material/CloudDoneOutlined'
import { cloudMoveOffer } from '../../../api/common/selfhost-options.mjs'
import { DO_MORE_ARIA, headerLabel, headerOpens } from '../../../api/common/selfhost-reasons.mjs'
import useSelfhostStatus from './useSelfhostStatus'
import { openMovePanel, openReasonsSheet } from './reasonsSheetStore'

export default function MoveToCloudButton() {
  const status = useSelfhostStatus()
  const phone = useMediaQuery('(max-width:599px)')
  const offer = cloudMoveOffer({ settings: Meteor.settings, signedIn: Boolean(status), serverAdmin: status ? status.serverAdmin === true : null })
  const shown = offer.show !== 'none'
  if (!shown) return null
  const label = headerLabel(status)
  const moved = headerOpens(status) === 'move'
  const common = { onClick: () => (moved ? openMovePanel() : openReasonsSheet(null)), 'aria-haspopup': 'dialog', 'data-testid': 'header-move-to-cloud', 'data-opens': moved ? 'move' : 'sheet' }
  const Icon = moved ? CloudDoneOutlinedIcon : RocketLaunchOutlinedIcon
  const entry = phone ? (
    <IconButton {...common} aria-label={moved ? label : DO_MORE_ARIA} sx={{ color: 'shell.secondaryInk', flex: 'none' }}><Icon /></IconButton>
  ) : (
    <Button {...common} aria-label={moved ? label : DO_MORE_ARIA} startIcon={<Icon sx={{ fontSize: '18px !important' }} />}
      sx={{ color: 'shell.secondaryInk', fontWeight: 600, textTransform: 'none', flex: 'none', borderRadius: 999, px: 1.25 }}>
      {label}
    </Button>
  )
  return entry
}
