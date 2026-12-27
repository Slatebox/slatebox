// After a team moved from this self-hosted server to Slatebox Cloud, its administrator may switch
// on a banner for everyone here pointing at Cloud (selfhost.movedBanner). Nothing is deleted or
// locked: the banner only says where the team works now. Hidden for the rest of the visit once closed.
//
// Before it, never beside it: one notice to the administrator who moved the team before the move named what it left out
// (selfhost.status left.notice), with the number and the slates they can open. Closed once, it never comes back.
import React from 'react'
import { Meteor } from 'meteor/meteor'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import CloseIcon from '@mui/icons-material/Close'
import { reasonsOffer } from '../../../api/common/selfhost-reasons.mjs'
import { leftNotice } from '../../../api/common/slates-again.mjs'
import { openMovePanel } from './reasonsSheetStore'
import useSelfhostStatus from './useSelfhostStatus'

// (an Alert given an action draws no X of its own)
function Notice({ onClose, action, children, ...rest }) {
  return (
    <Alert {...rest} action={<>{action}<IconButton size="small" color="inherit" aria-label="Close" onClick={onClose}><CloseIcon fontSize="small" /></IconButton></>}
      sx={{ position: 'fixed', left: '50%', transform: 'translateX(-50%)', bottom: 16, zIndex: (theme) => theme.zIndex.drawer + 3, width: 'max-content', maxWidth: 'min(640px, calc(100vw - 24px))', boxShadow: 3, '& .MuiAlert-message': { minWidth: 0 } }}>
      {children}
    </Alert>
  )
}

export default function MovedBanner() {
  const status = useSelfhostStatus()
  const [closed, setClosed] = React.useState(() => window.sessionStorage?.getItem('slatebox:moved-banner') === 'closed')
  const [told, setTold] = React.useState(false)
  const left = told ? null : leftNotice(status?.left)
  if (left) {
    const close = () => {
      setTold(true)
      Meteor.callAsync('selfhost.closeLeftNotice').catch(() => {})
    }
    const opens = reasonsOffer({ settings: Meteor.settings, signedIn: true, serverAdmin: true })
    return (
      <Notice severity="warning" data-testid="left-notice" onClose={close}>
        <b>{left.line}</b> {left.still}
        {left.names && <Box sx={{ mt: 0.5, maxHeight: '30vh', overflowY: 'auto', overflowWrap: 'anywhere' }}>{left.names}</Box>}
        {opens
          ? <Box><Button color="inherit" size="small" variant="outlined" onClick={() => { close(); openMovePanel() }} sx={{ mt: 1, textTransform: 'none' }}>{left.again}</Button></Box>
          : ' Open On Slatebox Cloud at the top to send again.'}
      </Notice>
    )
  }
  if (!status?.moved || closed) return null
  const close = () => {
    try { window.sessionStorage.setItem('slatebox:moved-banner', 'closed') } catch { /* storage full: closed on this page */ }
    setClosed(true)
  }
  return (
    <Notice severity="info" data-testid="moved-banner" onClose={close}
      action={<Button color="inherit" size="small" href={status.moved.url} target="_blank" rel="noopener">Open Slatebox Cloud</Button>}>
      {status.moved.teamName ? `${status.moved.teamName} moved` : 'This team moved'} to Slatebox Cloud. Work there from now on; this copy stays as it was.
    </Notice>
  )
}
