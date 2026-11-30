// One quiet line where a Do more reason naturally comes up on a self-hosted install (owner,
// 2026-11-30): beside signed-off versions (audit), Admin › Listening to calls (meetings) and Admin ›
// Recipes (workforce). For this server's administrator only, never on Slatebox Cloud. Its button opens
// the header's sheet on that reason (reasonsSheetStore); × dismisses it for good for that
// administrator (remembered in this browser per account; private browsing may show it again). It
// never blocks anything and never opens by itself.
// The words and the rules: imports/api/common/selfhost-reasons.mjs (scripts/selfhost-reasons.test.mjs).
import React from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import Typography from '@mui/material/Typography'
import CloseIcon from '@mui/icons-material/Close'
import RocketLaunchOutlinedIcon from '@mui/icons-material/RocketLaunchOutlined'
import { HINTS, dismissHint, hintShows } from '../../../api/common/selfhost-reasons.mjs'
import useSelfhostStatus from './useSelfhostStatus'
import { openReasonsSheet } from './reasonsSheetStore'

const storage = () => { try { return window.localStorage } catch { return null } }

export default function ReasonHint({ reason, sx }) {
  const status = useSelfhostStatus()
  const userId = useTracker(() => Meteor.userId())
  const [gone, setGone] = React.useState(false)
  const shows = !gone && hintShows({
    settings: Meteor.settings, signedIn: Boolean(status), serverAdmin: status ? status.serverAdmin === true : null, userId, reason, storage: storage(),
  })
  if (!shows) return null
  const hint = HINTS[reason]
  return (
    <Box role="note" data-testid={`reason-hint-${reason}`}
      sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', borderRadius: 2, border: '1px solid rgba(141,122,69,.35)', bgcolor: 'rgba(242,207,135,.18)', px: 1.5, py: 0.75, ...sx }}>
      <RocketLaunchOutlinedIcon aria-hidden="true" sx={{ fontSize: 18, color: '#8d7a45', flex: 'none' }} />
      <Typography variant="body2" sx={{ flex: '1 1 240px', minWidth: 0 }}>{hint.text}</Typography>
      <Button size="small" onClick={() => openReasonsSheet(reason)} data-testid="reason-hint-open" sx={{ textTransform: 'none', fontWeight: 700, color: 'shell.ink', flex: 'none' }}>{hint.action}</Button>
      <IconButton size="small" aria-label="Dismiss" data-testid="reason-hint-dismiss" sx={{ flex: 'none' }}
        onClick={() => { dismissHint({ userId, reason, storage: storage() }); setGone(true) }}>
        <CloseIcon sx={{ fontSize: 16 }} />
      </IconButton>
    </Box>
  )
}
