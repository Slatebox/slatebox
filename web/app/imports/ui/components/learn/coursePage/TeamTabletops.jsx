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
      <Box component="p" sx={{ mt: 0.5 }}>10 scenarios · 30 minutes · 2+ contributors</Box>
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
      {!signedIn && <p>Sign in to create a project.</p>}
      <Box component="ol" sx={{ pl: 2.5, lineHeight: 1.5, '& li + li': { mt: 0.5 } }}>
        <li>Invite everyone to one project. Read the briefing, then join the exercise.</li>
        <li>Propose responses privately. Reveal them and vote on all four updates.</li>
        <li>Record the team’s decisions. At least two people must contribute and every update needs a vote. Submit your own idea or vote for credit. Agents can help with the discussion.</li>
      </Box>
      <Box component="details" sx={{ mb: 1 }}>
        <summary style={{ cursor: 'pointer' }}>Talk it through in a huddle</summary>
        <p>On desktop, use the exercise slate’s audio or video huddle where calls are enabled. Sign in and ask for comment or edit access to speak. Viewers can listen.</p>
      </Box>
      <Box component="details">
        <summary style={{ cursor: 'pointer' }}>Collect evidence for SOC 2 CC7.4 and CC7.5</summary>
        <p>Use a team project and have everyone sign in so the report can identify them. Record the decision and reason after each vote. In Team settings → Data → Compliance evidence, a team admin can add the scope, plan version, gaps, owners and due dates, then sign off and save the PDF or evidence ZIP.</p>
        A rehearsal documents practice. Keep technical test results and proof of fixes separately. Your auditor decides whether the evidence meets your controls.
      </Box>
      {failure && <Box role="alert" sx={{ color: 'error.main', mt: 1 }}>{failure}</Box>}
    </Box>
  )
}
