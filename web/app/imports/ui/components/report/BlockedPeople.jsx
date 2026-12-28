// Profile: the people this person blocked (server/blocks), each by the slate it was about, with Undo. Never who: they saw
// no name when they blocked, and see none here. Nothing at all while nobody is blocked.
import React from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { AccountSection } from '../../common/AccountLayout'
import slateReportsApi from '../../../api/client/slateReports'

const day = (iso) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })

export default function BlockedPeople({ api = slateReportsApi }) {
  const [rows, setRows] = React.useState([])
  const [busy, setBusy] = React.useState(null)
  const [told, setTold] = React.useState('')
  const [problem, setProblem] = React.useState('')
  React.useEffect(() => {
    let live = true
    api.blocked().then((list) => { if (live) setRows(list || []) }).catch(() => {})
    return () => { live = false }
  }, [])
  async function undo(row) {
    setBusy(row.id)
    setProblem('')
    try {
      await api.unblock(row.id)
      setRows((list) => list.filter((one) => one.id !== row.id))
      setTold(`Undone. The person who made “${row.slate}” is not blocked any more.`)
    } catch (error) {
      setProblem(error?.reason || 'That did not work. Try again in a moment.')
    } finally {
      setBusy(null)
    }
  }
  if (!rows.length && !told) return null
  return (
    <AccountSection title="Blocked people" data-blocked-people="">
      <Typography variant="body2" color="text.secondary">Their slates don’t open for you, and they can’t invite or mention you. They are not told.</Typography>
      {rows.length > 0 && (
        <Box component="ul" sx={{ listStyle: 'none', p: 0, m: 0, mt: 1.5 }}>
          {rows.map((row) => (
            <Box component="li" key={row.id} sx={{ display: 'flex', alignItems: 'center', gap: 2, py: 1.25, borderTop: 1, borderColor: 'divider' }}>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography sx={{ overflowWrap: 'anywhere' }}>The person who made “{row.slate}”</Typography>
                <Typography variant="body2" color="text.secondary">Blocked {day(row.at)}</Typography>
              </Box>
              <Button size="small" variant="outlined" onClick={() => undo(row)} disabled={busy !== null} aria-label={`Undo the block on the person who made ${row.slate}`}>Undo</Button>
            </Box>
          ))}
        </Box>
      )}
      <Typography role="status" variant="body2" sx={{ mt: told ? 1.5 : 0 }}>{told}</Typography>
      {problem && <Alert severity="error" sx={{ mt: 1.5 }}>{problem}</Alert>}
    </AccountSection>
  )
}
