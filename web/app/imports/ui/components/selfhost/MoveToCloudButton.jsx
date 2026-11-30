// The header's Do more on a self-hosted install (owner, 2026-11-30), for this server's administrator
// only: it opens the Do more sheet (ReasonsSheet), two paths said plainly: stay on this server and
// switch on what it can do today, or move the team to Slatebox Cloud. Move your team in the sheet
// opens the move (MoveToCloudPanel, owner 2026-11-25). After a finished move the button reads On
// Slatebox Cloud and opens the move panel itself (its banner switch). A hint elsewhere (signed-off
// versions, Live, recipes) asks this button to open the sheet on its reason (reasonsSheetStore).
// A quiet button, never a sales pill; on a phone it collapses to an icon with its name for screen
// readers, so the header never overflows. Nothing on Slatebox Cloud, for guests, for members, or
// before the server says who is admin.
// Who sees it: imports/api/common/selfhost-options.mjs cloudMoveOffer (scripts/selfhost-options.test.mjs);
// its words: imports/api/common/selfhost-reasons.mjs (scripts/selfhost-reasons.test.mjs).
import React from 'react'
import { Meteor } from 'meteor/meteor'
import { useNavigate } from 'react-router-dom'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import useMediaQuery from '@mui/material/useMediaQuery'
import RocketLaunchOutlinedIcon from '@mui/icons-material/RocketLaunchOutlined'
import CloudDoneOutlinedIcon from '@mui/icons-material/CloudDoneOutlined'
import { cloudMoveOffer } from '../../../api/common/selfhost-options.mjs'
import { DO_MORE_ARIA, headerLabel, headerOpens } from '../../../api/common/selfhost-reasons.mjs'
import useSelfhostStatus from './useSelfhostStatus'
import { onReasonsSheetRequest } from './reasonsSheetStore'

const MoveToCloudPanel = React.lazy(() => import('./MoveToCloudPanel'))
const ReasonsSheet = React.lazy(() => import('./ReasonsSheet'))

export default function MoveToCloudButton() {
  const status = useSelfhostStatus()
  const navigate = useNavigate()
  // What is open: null, { sheet: true, focus } or { move: true }.
  const [open, setOpen] = React.useState(null)
  const phone = useMediaQuery('(max-width:599px)')
  const offer = cloudMoveOffer({ settings: Meteor.settings, signedIn: Boolean(status), serverAdmin: status ? status.serverAdmin === true : null })
  const shown = offer.show !== 'none'
  React.useEffect(() => (shown ? onReasonsSheetRequest((focus) => setOpen({ sheet: true, focus })) : undefined), [shown])
  if (!shown) return null
  const label = headerLabel(status)
  const moved = headerOpens(status) === 'move'
  const common = { onClick: () => setOpen(moved ? { move: true } : { sheet: true, focus: null }), 'aria-haspopup': 'dialog', 'data-testid': 'header-move-to-cloud', 'data-opens': moved ? 'move' : 'sheet' }
  const Icon = moved ? CloudDoneOutlinedIcon : RocketLaunchOutlinedIcon
  const entry = phone ? (
    <IconButton {...common} aria-label={moved ? label : DO_MORE_ARIA} sx={{ color: 'shell.secondaryInk', flex: 'none' }}><Icon /></IconButton>
  ) : (
    <Button {...common} aria-label={moved ? label : DO_MORE_ARIA} startIcon={<Icon sx={{ fontSize: '18px !important' }} />}
      sx={{ color: 'shell.secondaryInk', fontWeight: 600, textTransform: 'none', flex: 'none', borderRadius: 999, px: 1.25 }}>
      {label}
    </Button>
  )
  return <>
    {entry}
    {open?.sheet && (
      <React.Suspense fallback={null}>
        <ReasonsSheet open onClose={() => setOpen(null)} focus={open.focus} onMove={() => setOpen({ move: true })}
          onNavigate={(path) => { setOpen(null); navigate(path) }} />
      </React.Suspense>
    )}
    {open?.move && (
      <React.Suspense fallback={null}>
        <MoveToCloudPanel open onClose={() => setOpen(null)} status={status} />
      </React.Suspense>
    )}
  </>
}
