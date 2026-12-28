// /shared-links — every link anyone can open to this person's slates (server/shared-links), and the presentations they
// published, each with what it opens, who shared it, when, how often it was opened, and Turn off. links.list and
// links.turnOff, the same actions their agent uses.
import React, { useCallback, useEffect, useState } from 'react'
import { useTheme } from '@mui/material/styles'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import Link from '@mui/material/Link'
import Typography from '@mui/material/Typography'
import { Link as RouterLink } from '../router'
import AppPage from '../common/AppPage'
import EmptyState from '../components/EmptyState'
import confirmService from '../common/confirm'
import { myLinks, turnOffLink } from '../../api/client/sharedLinks'
import { LINK_CARD_WORDS, aboutLink, partsWords } from '../../api/common/shared-links/link-view.mjs'

const day = (iso) => new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })

export default function SharedLinks() {
  const theme = useTheme()
  const [rows, setRows] = useState(null)
  const [failed, setFailed] = useState('')
  const [busy, setBusy] = useState(null)
  const [note, setNote] = useState('')

  const load = useCallback(async () => {
    try {
      setRows(await myLinks())
      setFailed('')
    } catch (error) {
      setFailed(error.reason || 'Your links could not be read. Try again.')
    }
  }, [])
  useEffect(() => { load() }, [load])

  async function copy(row) {
    try {
      await navigator.clipboard.writeText(row.url)
      setNote(`Copied the link to ${row.name}.`)
    } catch {
      setNote(row.url)
    }
  }
  async function turnOff(row) {
    const sure = await confirmService.show({
      theme,
      title: `Turn off the link to ${row.name}?`,
      message: 'It stops working for everyone who has it. The slate stays as it is.',
      actionItems: [{ key: 'off', label: 'Turn off', return: true }, { key: 'keep', label: LINK_CARD_WORDS.keep, return: false }],
    })
    if (!sure) return
    setBusy(row.linkId)
    setNote('')
    try {
      await turnOffLink(row.linkId)
      setNote(`The link to ${row.name} is turned off.`)
    } catch (error) {
      setNote(error.reason || 'The link could not be turned off. Try again.')
    } finally {
      setBusy(null)
      await load()
    }
  }

  return (
    <AppPage title="Shared links" subtitle="Anyone with one of these links can open it without an account, until you turn it off.">
      {note && <Typography role="status" sx={{ mb: 2, overflowWrap: 'anywhere' }}>{note}</Typography>}
      {failed && <Typography role="alert" color="error" sx={{ mb: 2 }}>{failed}</Typography>}
      {!rows && !failed && <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}><CircularProgress aria-label="Reading your links" /></Box>}
      {rows && rows.length === 0 && (
        <EmptyState title="No shared links" body="Open a slate, press Share and choose Link for anyone. It is listed here until you turn it off." action={{ label: 'Open My slates', to: '/' }} />
      )}
      {rows && rows.length > 0 && (
        <Box component="ul" aria-label="Shared links" sx={{ listStyle: 'none', p: 0, m: 0, display: 'grid', gap: 1 }}>
          {rows.map((row) => (
            <Box component="li" key={row.linkId} data-shared-link={row.kind}
              sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.5, p: 1.5, border: 1, borderColor: 'divider', borderRadius: 2 }}>
              <Box sx={{ flex: '1 1 260px', minWidth: 0 }}>
                <Link component={RouterLink} to={`/canvas/${row.shareId}`} color="inherit" underline="hover" sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{row.name}</Link>
                <Typography variant="body2" color="text.secondary">
                  {row.kind === 'presentation' ? 'Published presentation' : partsWords(row.forms)}{row.copy ? ' · People can copy it' : ''}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {row.kind === 'presentation' ? (row.updatedAt ? `Published on ${day(row.updatedAt)}` : '') : aboutLink(row)}
                </Typography>
                {row.outdated && <Typography variant="body2" color="text.secondary">{LINK_CARD_WORDS.outdated}</Typography>}
              </Box>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                <Button variant="outlined" component="a" href={row.url} target="_blank" rel="noopener" aria-label={`Open the link to ${row.name}`}>Open</Button>
                <Button variant="outlined" onClick={() => copy(row)} aria-label={`Copy the link to ${row.name}`}>Copy link</Button>
                <Button variant="outlined" color="error" disabled={Boolean(busy)} onClick={() => turnOff(row)} aria-label={`Turn off the link to ${row.name}`}>Turn off</Button>
              </Box>
            </Box>
          ))}
        </Box>
      )}
    </AppPage>
  )
}
