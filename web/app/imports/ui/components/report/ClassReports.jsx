// /classes: reports of slates in the classes this person teaches (server/slate-reports forTeacher). They read it, then say
// it is fine or delete the slate as they would any in their class. Who reported it is never said, to a teacher neither.
import React from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { Link as RouterLink } from '../../router'
import { reasonLabel } from '../../../api/common/slate-reports/model.mjs'
import slateReportsApi from '../../../api/client/slateReports'

export default function ClassReports({ api = slateReportsApi }) {
  const [cases, setCases] = React.useState([])
  const [busy, setBusy] = React.useState(null)
  const [told, setTold] = React.useState('')
  const [problem, setProblem] = React.useState('')
  React.useEffect(() => {
    let live = true
    api.forTeacher().then((answer) => { if (live) setCases(answer?.cases || []) }).catch(() => {})
    return () => { live = false }
  }, [])
  async function decide(one, action) {
    setBusy(one.slateId)
    setProblem('')
    try {
      const out = await api.teacherDecide({ slateId: one.slateId, action })
      setCases((list) => list.filter((row) => row.slateId !== one.slateId))
      setTold(`${action === 'fine' ? `“${one.name}” stays as it is.` : `“${one.name}” is in the trash.`}${out?.waits ? ' An administrator looks at this one too.' : ''}`)
    } catch (error) {
      setProblem(error?.reason || 'That did not work. Try again in a moment.')
    } finally {
      setBusy(null)
    }
  }
  if (!cases.length && !told) return null
  return (
    <Box component="section" id="reported" aria-labelledby="class-reports-title" sx={{ mb: 4 }} data-class-reports="">
      <Typography id="class-reports-title" variant="h6" component="h2" sx={{ mb: 1.5 }}>Reported slates</Typography>
      <Typography role="status" variant="body2" sx={{ mb: told ? 1.5 : 0 }}>{told}</Typography>
      {problem && <Alert severity="error" sx={{ mb: 1.5 }}>{problem}</Alert>}
      <Box component="ul" sx={{ listStyle: 'none', p: 0, m: 0, display: 'grid', gap: 2 }}>
        {cases.map((one) => (
          <Box component="li" key={one.slateId} sx={{ border: 1, borderColor: 'divider', borderRadius: 2, p: 2 }}>
            <Typography sx={{ fontWeight: 650, overflowWrap: 'anywhere' }}>{one.name}</Typography>
            <Typography variant="body2" color="text.secondary">{[one.author && `Made by ${one.author}`, one.className].filter(Boolean).join(' · ')}</Typography>
            <Box component="ul" sx={{ m: 0, mt: 1, pl: 2.5 }}>
              {one.reports.map((row) => <li key={row.id}><Typography variant="body2" component="span" sx={{ overflowWrap: 'anywhere' }}>{reasonLabel(row.reason)}{row.note ? `: “${row.note}”` : ''}</Typography></li>)}
            </Box>
            {one.hidden
              ? <Typography variant="body2" sx={{ mt: 1.5 }}>It is closed while an administrator looks at it.</Typography>
              : (
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 1.5 }}>
                  <Button size="small" variant="outlined" component={RouterLink} to={`/canvas/${one.shareId}`}>Open it</Button>
                  <Button size="small" onClick={() => decide(one, 'fine')} disabled={busy !== null}>Nothing wrong</Button>
                  <Button size="small" color="error" onClick={() => decide(one, 'trash')} disabled={busy !== null}>Delete it</Button>
                </Box>
              )}
          </Box>
        ))}
      </Box>
    </Box>
  )
}
