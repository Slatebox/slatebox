// What was on the account already when its address was confirmed: each thing kept or removed, or all kept at
// once (server/account-review). Recipes, webhooks, integrations and an own AI connection wait until then.
import React from 'react'
import { Meteor } from 'meteor/meteor'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import Container from '@mui/material/Container'
import Link from '@mui/material/Link'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import { Link as RouterLink, useNavigate } from '../router'
import CONSTANTS from '../../api/common/constants'
import { LINK_CARD_WORDS } from '../../api/common/shared-links/link-view.mjs'

const M = CONSTANTS.methods.accountReview
const GROUPS = [
  ['recipe', 'Recipes'], ['webhook', 'Webhooks'], ['integration', 'Integrations'], ['ownAI', 'Your own agent connections'],
  ['team', 'Teams'], ['teamAdmin', 'People who run your team'], ['teamInvitation', 'Invitations you sent'], ['projectShare', 'Shared projects'], ['slateShare', 'Shared slates'], ['sharedLink', LINK_CARD_WORDS.title],
]

export default function AccountReview() {
  const navigate = useNavigate()
  const [items, setItems] = React.useState(null)
  const [problem, setProblem] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const run = async (name, ...args) => {
    setBusy(true)
    setProblem('')
    try {
      const answer = await Meteor.callAsync(name, ...args)
      setItems(answer.items)
      if (name === M.keepAll) navigate('/', { replace: true })
    } catch (error) {
      setProblem(error?.reason || 'That did not work. Try again.')
    } finally { setBusy(false) }
  }
  React.useEffect(() => { run(M.list) }, [])
  const waits = items?.some((item) => item.waits)

  return (
    <Container component="main" maxWidth="md" sx={{ py: { xs: 3, sm: 6 }, px: { xs: 0, sm: 3 } }} data-account-review={items ? items.length : 'loading'}>
      <Typography component="h1" variant="h4" sx={{ mb: 1.5 }}>What is on this account</Typography>
      {problem && <Alert severity="error" sx={{ mb: 2 }}>{problem}</Alert>}
      {!items && !problem && <CircularProgress color="secondary" size={28} aria-label="Loading" />}
      {items?.length === 0 && <>
        <Typography sx={{ mb: 2 }}>There is nothing left to look at.</Typography>
        <Button variant="contained" component={RouterLink} to="/">Open Slatebox</Button>
      </>}
      {items?.length > 0 && <>
        <Typography sx={{ mb: 2.5, maxWidth: 640 }}>
          These were here before you confirmed your address. Keep what you know and remove the rest. Your slates and projects stay either way.
          {waits && ' Anything marked Paused starts again when you keep it all, or when you have been through the list.'}
        </Typography>
        <Stack spacing={3.5}>
          {GROUPS.map(([kind, title]) => [title, items.filter((item) => item.kind === kind)]).filter(([, rows]) => rows.length).map(([title, rows]) => (
            <Box component="section" key={title}>
              <Typography component="h2" variant="h6" sx={{ mb: 1 }}>{title}</Typography>
              <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0, border: 1, borderColor: 'divider', borderRadius: 2, bgcolor: 'background.paper' }}>
                {rows.map((item) => (
                  <Box component="li" key={item.id} sx={{ display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, alignItems: { sm: 'center' }, gap: 1.5, p: 2, '& + &': { borderTop: 1, borderColor: 'divider' } }}>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{item.title}</Typography>
                      <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
                        {item.waits && 'Paused. '}{item.detail} {item.href && <Link component={RouterLink} to={item.href}>Open the team page</Link>}
                      </Typography>
                    </Box>
                    <Box sx={{ display: 'flex', gap: 1, '& .MuiButton-root': { minHeight: 44, flex: { xs: 1, sm: 'none' }, minWidth: 92 } }}>
                      <Button variant="outlined" disabled={busy} aria-label={`Keep ${item.title}`} onClick={() => run(M.decide, { kind: item.kind, id: item.id, keep: true })}>Keep</Button>
                      {item.removable && <Button variant="outlined" color="error" disabled={busy} aria-label={`Remove ${item.title}`} onClick={() => run(M.decide, { kind: item.kind, id: item.id, keep: false })}>Remove</Button>}
                    </Box>
                  </Box>
                ))}
              </Box>
            </Box>
          ))}
        </Stack>
        <Button variant="outlined" color="inherit" onClick={() => run(M.keepAll)} disabled={busy} sx={{ mt: 3.5, minHeight: 44 }} data-review-keep-all="">Keep all</Button>
      </>}
    </Container>
  )
}
