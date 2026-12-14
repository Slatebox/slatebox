// "What's connected?": the person's integrations (integrations.list, the list_integrations tool) and
// which of them are on this slate (connectors.list), each with its logo, how many slates it is on,
// and whether it needs signing in again. Reads only; managing one is on the Integrations page.
import React, { useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import VendorLogo, { MonogramTile } from '../VendorLogo'
import { initialsOf } from '../../../api/common/vendor-logos.mjs'
import { connectedRows } from '../../../api/common/chat-intents/connect-card.mjs'
import { callAction, sayError } from './connect-shared'

export default function ConnectedListCard({ shareId = null }) {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let live = true
    Promise.all([callAction('integrations.list', {}), shareId ? callAction('connectors.list', { shareId }).catch(() => ({ connections: [] })) : { connections: [] }])
      .then(([list, here]) => { if (live) setRows(connectedRows(list, here?.connections)) })
      .catch((e) => { if (live) setError(sayError(e)) })
    return () => { live = false }
  }, [shareId])
  if (error) return <Typography variant="body2" role="alert" data-chat-card-error="">{error}</Typography>
  if (!rows) return (
    <Typography variant="body2" data-chat-card-loading="" sx={{
      color: "text.secondary"
    }}>Reading your integrations…</Typography>
  );
  return (
    <Box component="section" aria-label="Your integrations" data-chat-card="connected"
      sx={{ mt: 0.5, p: 1.25, border: '1px solid', borderColor: 'divider', borderRadius: '12px', bgcolor: 'background.paper', display: 'grid', gap: 0.75, maxWidth: 420 }}>
      {rows.length ? <Box component="ul" sx={{ listStyle: 'none', p: 0, m: 0, display: 'grid', gap: 0.75 }}>
        {rows.map((row) => <Box component="li" key={row.integrationId} data-connected-row={row.cardId || row.name} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <VendorLogo vendor={row.cardId || row.name} size={28} mark={16} radius="8px" decorative fallback={<MonogramTile title={row.name} initials={initialsOf(row.name)} size={28} radius="8px" decorative />} />
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="body2" sx={{ fontWeight: 600 }}>{row.name}</Typography>
            <Typography variant="caption" color={row.needsSignIn ? 'warning.main' : 'text.secondary'}>
              {row.needsSignIn ? 'Needs you to sign in again' : [row.here ? 'On this slate' : null, row.slateCount ? `on ${row.slateCount} ${row.slateCount === 1 ? 'slate' : 'slates'}` : 'on no slates yet'].filter(Boolean).join(', ')}
            </Typography>
          </Box>
        </Box>)}
      </Box> : <Typography variant="body2">Nothing is connected yet. Say &ldquo;connect GitHub&rdquo; (or any tool you use), or browse them all.</Typography>}
      <Box><Button size="small" component="a" href="/integrations" data-connected-manage="">{rows.length ? 'Manage in Integrations' : 'Browse integrations'}</Button></Box>
    </Box>
  )
}
