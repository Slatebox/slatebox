import React from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import TextField from '@mui/material/TextField'
import { TABLETOPS } from '../../../../api/common/learn/team-tabletops.mjs'

export default function TeamTabletops({ onCreate, busy, failure, signedIn }) {
  const [id, select] = React.useState(TABLETOPS[0].id)
  const scenario = TABLETOPS.find(s => s.id === id)
  return (
    <Box component="section" aria-labelledby="team-drills" sx={{ my: 3, p: { xs: 2, md: 3 }, border: 1, borderColor: 'divider', borderRadius: 2 }}>
      <Box component="h2" id="team-drills" sx={{ m: 0, fontSize: 23 }}>Run a live team tabletop</Box>
      <Box component="p" sx={{ mt: 0.5 }}>10 scenarios · 30 minutes each · 2 or more contributors</Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.5 }}>
        <TextField select label="Practice scenario" value={id} disabled={busy} onChange={e => select(e.target.value)}
          SelectProps={{ native: true }} sx={{ flex: '1 1 340px', minWidth: 0 }}>
          {TABLETOPS.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}
        </TextField>
        <Button variant="contained" disabled={busy} onClick={() => onCreate(id)}>Create exercise project</Button>
      </Box>
      <Box aria-live="polite" sx={{ mt: 2 }}>
        <strong>{scenario.objective}</strong>
        <Box sx={{ fontSize: 14, mt: 0.5 }}>{scenario.roles.join(' · ')}</Box>
      </Box>
      <Box component="p">{!signedIn && 'Sign in to create a project. '}Invite everyone to the same project. Read the briefing, join the exercise and vote on all four updates for participation credit. Give people comment or edit access to speak in an audio or video huddle. Viewers can listen where calls are available.</Box>
      <Box component="details">
        <summary style={{ cursor: 'pointer' }}>Collect evidence for SOC 2 CC7.4 and CC7.5</summary>
        <p>Run the exercise in your team’s project with your incident plan. In Compliance evidence, select the finished exercise and add your scope, plan version, decisions, gaps, owners and due dates. Review the record before signing off and saving the PDF or evidence ZIP.</p>
        A rehearsal documents practice. Keep technical test results and proof of fixes separately. Your auditor decides whether the evidence meets your controls.
      </Box>
      {failure && <Box role="alert" sx={{ color: 'error.main', mt: 1 }}>{failure}</Box>}
    </Box>
  )
}
