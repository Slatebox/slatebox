// Manage team: requests to join the team (server/join-requests), for its owner and admins. People ask from
// a Living architecture slate anyone with the link opens; each request is approved (they join the team) or
// denied (they are told nothing by email). A switch turns asking off.
import React, { useCallback, useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import FormControlLabel from '@mui/material/FormControlLabel'
import Switch from '@mui/material/Switch'
import Typography from '@mui/material/Typography'
import CONSTANTS from '../../../api/common/constants'

export default function JoinRequestsCard({ orgId, cardSx, say }) {
  const [state, setState] = useState(null)
  const [busy, setBusy] = useState(null)

  const load = useCallback(() => {
    if (!orgId) return
    Meteor.callAsync(CONSTANTS.methods.joinRequests.list, orgId).then(setState, () => setState(null))
  }, [orgId])
  useEffect(load, [load])

  async function decide(row, decision) {
    setBusy(row.requestId)
    try {
      await Meteor.callAsync(CONSTANTS.methods.joinRequests.decide, row.requestId, decision)
      say?.(decision === 'approve' ? `${row.name || row.email} joined the team.` : 'Request declined.', 'success')
    } catch (error) {
      say?.(error?.reason || 'That did not work.', 'error')
    } finally {
      setBusy(null)
      load()
    }
  }

  async function setOpen(open) {
    try {
      await Meteor.callAsync(CONSTANTS.methods.joinRequests.setOpen, orgId, open)
      load()
    } catch (error) {
      say?.(error?.reason || 'That did not change.', 'error')
    }
  }

  if (!state) return null
  return (
    <Box component="section" aria-labelledby="team-requests-title" data-team-join-requests="" sx={cardSx}>
      <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1, px: { xs: 1.75, sm: 2 }, pt: 1.75, pb: 1.25 }}>
        <Typography id="team-requests-title" variant="h6" component="h2" sx={{ fontWeight: 700, flex: 1, fontSize: 18 }}>Requests to join</Typography>
        <FormControlLabel control={<Switch checked={state.open} onChange={(e) => setOpen(e.target.checked)} slotProps={{
          input: { 'data-team-join-open': '' }
        }} />}
          label="People can ask to join" />
      </Box>
      {state.requests.length === 0 && (
        <Typography
          variant="body2"
          sx={{
            color: "text.secondary",
            px: 2,
            pb: 2
          }}>
          {state.open ? 'No one is waiting. People who open your architecture from GitHub can ask to join here.' : 'Asking to join is off: people join only when you invite them.'}
        </Typography>
      )}
      <Box component="ul" sx={{ m: 0, p: 0, listStyle: 'none' }}>
        {state.requests.map((row) => (
          <Box component="li" key={row.requestId} data-join-request={row.requestId}
            sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1, px: 2, py: 1.25, borderTop: '1px solid', borderColor: 'divider' }}>
            <Box sx={{ flex: 1, minWidth: 200 }}>
              <Typography sx={{ fontWeight: 650 }}>{row.name || row.email}</Typography>
              <Typography variant="body2" sx={{
                color: "text.secondary"
              }}>
                {[row.name ? row.email : null, row.emailVerified ? null : 'email not confirmed', row.via ? `from the architecture of ${row.via}` : null, new Date(row.createdAt).toLocaleDateString()].filter(Boolean).join(' · ')}
              </Typography>
              {row.note && <Typography variant="body2">{row.note}</Typography>}
            </Box>
            <Button size="small" variant="contained" disableElevation disabled={busy === row.requestId} onClick={() => decide(row, 'approve')} data-join-approve="">Approve</Button>
            <Button size="small" disabled={busy === row.requestId} onClick={() => decide(row, 'deny')} data-join-deny="">Deny</Button>
          </Box>
        ))}
      </Box>
    </Box>
  );
}
