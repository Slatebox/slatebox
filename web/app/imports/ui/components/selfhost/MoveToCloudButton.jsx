// The header's button on a self-hosted install, for this server's administrator only (cloudMoveOffer):
// nothing on Slatebox Cloud, for guests, for members, or before the server says who is admin.
//
// By default it is Do more (owner, 2026-11-30): it asks ReasonsSheetHost (Main.jsx) for the Do more
// sheet, or for the move panel after a move.
//
// With settings.public.selfhostDoMore false (see selfhost-reasons.mjs doMoreOn) it is Move to Cloud as
// before (owner, 2026-11-25): it opens the panel that moves the team to Slatebox Cloud in one click
// (MoveToCloudPanel), drawn here. After a finished move it reads On Slatebox Cloud and still opens it.
// Who sees it: imports/api/common/selfhost-options.mjs cloudMoveOffer (scripts/selfhost-options.test.mjs);
// what it says and opens: imports/api/common/selfhost-reasons.mjs headerEntry (scripts/selfhost-reasons.test.mjs).
import React from 'react'
import { Meteor } from 'meteor/meteor'
import useMediaQuery from '@mui/material/useMediaQuery'
import { cloudMoveOffer } from '../../../api/common/selfhost-options.mjs'
import { headerEntry } from '../../../api/common/selfhost-reasons.mjs'
import useSelfhostStatus from './useSelfhostStatus'
import HeaderMoveEntry from './HeaderMoveEntry'
import { openMovePanel, openReasonsSheet } from './reasonsSheetStore'
import { lazy } from '../../common/guarded'

const MoveToCloudPanel = lazy(() => import('./MoveToCloudPanel'))
MoveToCloudPanel.what = 'Move to Cloud'

export default function MoveToCloudButton() {
  const status = useSelfhostStatus()
  const [open, setOpen] = React.useState(false)
  const phone = useMediaQuery('(max-width:599px)')
  const offer = cloudMoveOffer({ settings: Meteor.settings, signedIn: Boolean(status), serverAdmin: status ? status.serverAdmin === true : null })
  if (offer.show === 'none') return null
  const entry = headerEntry({ settings: Meteor.settings, status })
  const onClick = () => {
    if (entry.opens === 'panel') setOpen(true)
    else if (entry.opens === 'move') openMovePanel()
    else openReasonsSheet(null)
  }
  return <>
    <HeaderMoveEntry entry={entry} phone={phone} onClick={onClick} />
    {open && entry.opens === 'panel' && (
      <React.Suspense fallback={null}>
        <MoveToCloudPanel open={open} onClose={() => setOpen(false)} status={status} />
      </React.Suspense>
    )}
  </>
}
