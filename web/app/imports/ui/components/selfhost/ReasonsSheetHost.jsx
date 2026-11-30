// The one place the Do more sheet and the move panel are drawn on a self-hosted install, for this
// server's administrator only, and only with settings.public.selfhostDoMore on (reasonsOffer; OFF by
// default: with it off this draws nothing and the header's Move to Cloud draws its own panel). Mounted once in Main.jsx for every signed-in page,
// outside the header (the canvas has its own toolbar), so the header's Do more and every hint
// (ReasonHint) open the same sheet wherever they are. Draws nothing until asked.
import React from 'react'
import { Meteor } from 'meteor/meteor'
import { useNavigate } from 'react-router-dom'
import { reasonsOffer } from '../../../api/common/selfhost-reasons.mjs'
import useSelfhostStatus from './useSelfhostStatus'
import { onReasonsSheetRequest } from './reasonsSheetStore'

const MoveToCloudPanel = React.lazy(() => import('./MoveToCloudPanel'))
const ReasonsSheet = React.lazy(() => import('./ReasonsSheet'))

export default function ReasonsSheetHost() {
  const status = useSelfhostStatus()
  const navigate = useNavigate()
  // What is open: null, { sheet: true, focus } or { move: true }.
  const [open, setOpen] = React.useState(null)
  const shown = reasonsOffer({ settings: Meteor.settings, signedIn: Boolean(status), serverAdmin: status ? status.serverAdmin === true : null })
  React.useEffect(() => (shown ? onReasonsSheetRequest(setOpen) : undefined), [shown])
  if (!shown || !open) return null
  return (
    <React.Suspense fallback={null}>
      {open.sheet && (
        <ReasonsSheet open onClose={() => setOpen(null)} focus={open.focus} onMove={() => setOpen({ move: true })}
          onNavigate={(path) => { setOpen(null); navigate(path) }} />
      )}
      {open.move && <MoveToCloudPanel open onClose={() => setOpen(null)} status={status} />}
    </React.Suspense>
  )
}
