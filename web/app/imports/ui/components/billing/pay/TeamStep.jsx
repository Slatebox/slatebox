import React, { useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import CONSTANTS from '../../../../api/common/constants'
import { PayAlert, SheetBody, SheetFooter } from './SheetParts'
import BusinessPrice from './BusinessPrice'
import { TEAM_STEP } from './pay-copy.mjs'
import { wallAccount } from '../../teams/business-wall.mjs'
import { teamAllows } from '../../teams/team-verify.mjs'

// The Business pane's first step for a person without a team (a Pro subscriber on their own, the
// site's "Get Slatebox Business"): name the team here, in the sheet, then pay. organizations.create
// makes the caller its owner and admin; onMade goes on to the Business choice. Like the team page, anyone
// with an account makes their team here at once; an email not confirmed yet waits only for paying
// (team-verify.mjs: BusinessPane shows the way on). A guest never reaches this step (the sheet signs them in).
export default function TeamStep({ onMade, onClose }) {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState(null)
  const allowed = useTracker(() => teamAllows(wallAccount(Meteor.user())).makeTeam, [])

  const make = async e => {
    e?.preventDefault()
    if (!name.trim()) { setProblem(TEAM_STEP.empty); return }
    setBusy(true)
    setProblem(null)
    try {
      // the new team's id: the payment that follows is for this team
      onMade(await Meteor.callAsync(CONSTANTS.methods.organizations.create, { name: name.trim() }))
    } catch (err) {
      setProblem(err?.reason || 'The team could not be made. Try again.')
      setBusy(false)
    }
  }

  return (
    <Box component="form" onSubmit={make} data-business-team-step="" sx={{ display: 'contents' }}>
      <SheetBody>
        <BusinessPrice />
        <Typography component="h3" sx={{ fontWeight: 700, fontSize: 16, mb: 0.75 }}>{TEAM_STEP.title}</Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary', mb: 2 }}>{TEAM_STEP.lead}</Typography>
        {allowed ? (
          <TextField
            label={TEAM_STEP.label}
            value={name}
            onChange={e => setName(e.target.value)}
            disabled={busy}
            fullWidth
            autoComplete="organization"
            inputProps={{ maxLength: 120, 'data-business-team-name': '' }}
          />
        ) : <Typography variant="body2">{TEAM_STEP.saveFirst}</Typography>}
        {problem && <Box sx={{ mt: 1.5 }}><PayAlert>{problem}</PayAlert></Box>}
      </SheetBody>
      <SheetFooter>
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <Button variant="text" onClick={onClose} disabled={busy}>Close</Button>
          {allowed && <Button type="submit" variant="contained" disabled={busy} data-business-team-make="">{TEAM_STEP.button}</Button>}
        </Box>
      </SheetFooter>
    </Box>
  )
}
