// The one place the Do more sheet and the move panel are drawn on a self-hosted install, for this
// server's administrator only, unless settings.public.selfhostDoMore is false (reasonsOffer; on by
// default: switched off this draws nothing and the header's Move to Cloud draws its own panel). Mounted once in Main.jsx for every signed-in page,
// outside the header (the canvas has its own toolbar), so the header's Do more and every hint
// (ReasonHint) open the same sheet wherever they are. Draws nothing until asked.
// The sheet's one button, Upgrade this server, opens its payment in place (UpgradeCheckout.jsx, lazy:
// the payment SDK loads only then); Move your team opens the move panel with its payment first.
import React from 'react'
import { Meteor } from 'meteor/meteor'
import { useNavigate } from '../../router'
import { reasonsOffer } from '../../../api/common/selfhost-reasons.mjs'
import useSelfhostStatus, { refreshSelfhostStatus } from './useSelfhostStatus'
import { onReasonsSheetRequest } from './reasonsSheetStore'
import { lazy, lazyInside } from '../../common/guarded'

const MoveToCloudPanel = lazy(() => import('./MoveToCloudPanel'))
MoveToCloudPanel.what = 'Move to Cloud'
const ReasonsSheet = lazy(() => import('./ReasonsSheet'))
ReasonsSheet.what = 'Business for this server'
const UpgradeCheckout = lazyInside(() => import('./UpgradeCheckout'))
UpgradeCheckout.what = 'The payment form'

export default function ReasonsSheetHost() {
  const status = useSelfhostStatus()
  const navigate = useNavigate()
  // What is open: null, { sheet: true, focus } or { move: true, pay: true }.
  const [open, setOpen] = React.useState(null)
  const [paying, setPaying] = React.useState(false)
  const [plan, setPlan] = React.useState(null)
  const upgrade = status?.upgrade || null
  React.useEffect(() => { if (!open?.sheet) setPaying(false) }, [open])
  const shown = reasonsOffer({ settings: Meteor.settings, signedIn: Boolean(status), serverAdmin: status ? status.serverAdmin === true : null })
  React.useEffect(() => (shown ? onReasonsSheetRequest(setOpen) : undefined), [shown])
  if (!shown || !open) return null
  return (
    <React.Suspense fallback={null}>
      {open.sheet && (
        <ReasonsSheet open onClose={() => setOpen(null)} focus={open.focus} onMove={() => setOpen({ move: true, pay: true })}
          onNavigate={(path) => { setOpen(null); navigate(path) }}
          plan={plan || upgrade?.plan || null}
          onUpgrade={upgrade ? () => setPaying(true) : undefined}
          checkout={paying && upgrade ? (
            <React.Suspense fallback={null}>
              <UpgradeCheckout kind="server" paired={upgrade.paired} seats={upgrade.seats}
                onPaid={(answer) => { setPaying(false); setPlan(answer?.plan || { active: true }); refreshSelfhostStatus() }}
                onCancel={() => setPaying(false)} />
            </React.Suspense>
          ) : null} />
      )}
      {open.move && <MoveToCloudPanel open onClose={() => setOpen(null)} status={status} pay={Boolean(open.pay)} />}
    </React.Suspense>
  )
}
