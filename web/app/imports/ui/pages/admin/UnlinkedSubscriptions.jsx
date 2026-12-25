// Admin › Unlinked subscriptions (/admin#unlinked-subscriptions): paid Pro or Business subscriptions
// Slatebox could not place on an account or team (server/admin/unlinked-meteor.js). The alert in the
// bell links here. Each one: open it in Stripe, cancel and refund it, or mark it handled.
import React from 'react'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Link from '@mui/material/Link'
import Typography from '@mui/material/Typography'
import { useTheme } from '@mui/material/styles'
import CONSTANTS from '../../../api/common/constants'
import confirmService from '../../common/confirm'
import { AccountSection, FinePrint } from '../../common/AccountLayout'

const WHAT = { pro: 'Slatebox Pro, no account', business: 'Slatebox Business, no team' }

export default function UnlinkedSubscriptions() {
  const theme = useTheme()
  const [rows, setRows] = React.useState(null)
  const [failure, setFailure] = React.useState('')
  const [told, setTold] = React.useState('')
  const load = React.useCallback(() => Meteor.callAsync(CONSTANTS.methods.admin.unlinked.list)
    .then(answer => { setFailure(''); setRows(answer) }, err => { setRows(null); setFailure(err?.reason || 'Could not read the list.') }), [])
  React.useEffect(() => { load() }, [load])

  const cancel = async (row) => {
    const sure = await confirmService.show({
      theme,
      title: 'Cancel and refund this subscription?',
      message: `Stripe ends ${row.subscriptionId} now and refunds its latest payment in full. Nobody is charged for it again.`,
      actionItems: [{ key: 'cancel', label: 'Cancel and refund', return: true }, { key: 'keep', label: 'Keep it', return: false }],
    })
    if (!sure) return
    try {
      const out = await Meteor.callAsync(CONSTANTS.methods.admin.unlinked.cancel, { id: row.id })
      let words = 'Cancelled. There was no payment to refund.'
      if (out.refunded) words = 'Cancelled and refunded.'
      else if (out.alreadyRefunded) words = 'Cancelled. Its payment was already refunded.'
      setTold(words)
    } catch (err) { setTold(err.reason || 'Could not cancel it. Try again.') }
    load()
  }
  const resolve = async (row) => {
    try {
      await Meteor.callAsync(CONSTANTS.methods.admin.unlinked.resolve, { id: row.id })
      setTold('Marked handled.')
    } catch (err) { setTold(err.reason || 'Could not mark it handled. Try again.') }
    load()
  }

  return (
    <AccountSection title="Unlinked subscriptions" id="unlinked-subscriptions" data-admin-unlinked="" sx={{ scrollMarginTop: 80 }}>
      {failure && <Box role="alert">{failure} <Button onClick={load}>Retry</Button></Box>}
      {rows === null && !failure && <Typography color="text.secondary">Reading…</Typography>}
      {rows?.length === 0 && <Typography>Every paid subscription is linked to an account or a team.</Typography>}
      {rows?.length > 0 && (
        <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          {rows.map((row) => (
            <Box component="li" key={row.id} data-unlinked-row={row.id}
              sx={{ border: 1, borderColor: 'divider', borderRadius: 1, p: 1.5, display: 'flex', flexDirection: 'column', gap: .75 }}>
              <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
                <Typography sx={{ fontWeight: 700 }}>{WHAT[row.kind] || row.kind}</Typography>
                {!row.livemode && <Chip size="small" label="Stripe test mode" color="warning" variant="outlined" />}
                {row.status && <Chip size="small" label={row.status.replace('_', ' ')} variant="outlined" />}
              </Box>
              <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
                <code>{row.subscriptionId}</code>{row.customerId && <> · customer <code>{row.customerId}</code></>}
                {row.startedBy && <> · started by account <code>{row.startedBy}</code></>}
                {row.orgId && <> · for team <code>{row.orgId}</code></>}
                {row.lastSeenAt && <> · last seen {new Date(row.lastSeenAt).toLocaleString()}</>}
              </Typography>
              <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                <Button size="small" variant="outlined" component={Link} href={row.stripeUrl} target="_blank" rel="noopener noreferrer">Open in Stripe</Button>
                <Button size="small" variant="contained" color="error" onClick={() => cancel(row)} data-unlinked-cancel="">Cancel and refund</Button>
                <Button size="small" onClick={() => resolve(row)} data-unlinked-resolve="">Mark handled</Button>
              </Box>
            </Box>
          ))}
        </Box>
      )}
      <Typography role="status" aria-live="polite" variant="body2">{told}</Typography>
      <FinePrint>A paid subscription lands here when its account or team no longer exists (or never did), so someone may be charged for nothing. One that is linked later leaves the list by itself.</FinePrint>
    </AccountSection>
  )
}
