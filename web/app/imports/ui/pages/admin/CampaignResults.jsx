// Compare the same tagged links across outcomes. A small post can bring a team
// in even when another link accounts for most of the landings.
import React, { useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import MenuItem from '@mui/material/MenuItem'
import Select from '@mui/material/Select'
import Typography from '@mui/material/Typography'
import { ACTIVATED_NOTES, rate } from '../../../api/common/growth.mjs'
import { MetricSwitch, Track } from './AdminCharts'
import { count } from './overview-format.mjs'

const metrics = [
  ['signup', 'Signups', 'People who signed up. Expand a row to see how many edited or shared a slate.'],
  ['activated', 'Hands-on edits', `Accounts that edited their own board cards or made a change by hand leaving at least ${ACTIVATED_NOTES} notes.`],
  ['together', 'Joined live', 'Slates where a second person joined while someone else was there. Each slate counts once under its owner’s campaign.'],
  ['return', 'Returned', 'Accounts that came back to the app on a later day.'],
  ['pro', 'New Pro', 'Active customer Pro subscriptions started in this period. Trials, complimentary access and personal keys are excluded.'],
  ['landing', 'Tagged opens', 'App arrivals with the campaign tag. The same browser can open a link more than once.'],
  ['visit', 'First visits', 'First visits to the app attributed to this campaign.'],
  ['first-input', 'First interaction', 'Accounts that used a key, pointer, touch or scroll in the app.'],
  ['slate', 'First slates', 'Accounts that made their first slate.'],
  ['share', 'First shares', 'Accounts that shared a slate or gave someone access.'],
  ['invite', 'Invited a teammate', 'Accounts that sent a team invitation.'],
  ['paid', 'Plan, credits or key', 'A plan, credit purchase, grant or personal key can all count here. See New Pro for active customer subscriptions.'],
]
// The most opened ones, until someone asks for the rest (of very many the server sends the most opened).
const SHORT = 10
const campaignCount = n => Number.isFinite(n) ? count(n) : 'Unavailable'
const number = { fontVariantNumeric: 'tabular-nums', fontWeight: 700 }

function SignupOutcomes({ cohort }) {
  if (!cohort || !cohort.accounts) {
    return <Typography variant="body2" sx={{ mb: 1.5 }}>
      {cohort ? 'No signup records are available for this campaign and period.' : 'Signup details are unavailable.'}
    </Typography>
  }
  const { accounts, edited, shared } = cohort
  const share = value => `${count(value)} of ${count(accounts)} (${rate(value, accounts)}%)`
  return (
    <Box sx={{ my: 1.5 }}>
      <Typography variant="body2" component="h3" sx={{ fontWeight: 700 }}>Among accounts that signed up in this period</Typography>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 3, rowGap: 0.5, my: 0.75 }}>
        <Typography variant="body2">Edited by hand <b>{share(edited)}</b></Typography>
        <Typography variant="body2">Shared a slate <b>{share(shared)}</b></Typography>
      </Box>
      <Typography variant="body2" color="text.secondary">
        Includes guest work. These figures use current account records. The signup total counts each person once.
      </Typography>
    </Box>
  )
}

function CampaignRow({ item, metric, peak }) {
  return (
    <Box component="details" sx={{ borderTop: 1, borderColor: 'divider' }}>
      <Box component="summary" sx={{
        py: 1.25, px: 0.75, cursor: 'pointer', display: 'list-item', listStylePosition: 'outside', ml: 2,
        '&:focus-visible': { outline: '2px solid currentColor', outlineOffset: -2 },
      }}>
        <Box component="span" sx={{ display: 'inline-grid', width: '100%', verticalAlign: 'middle',
          gridTemplateColumns: { xs: '1fr auto', md: 'minmax(0, 1fr) minmax(90px, 1fr) auto' },
          columnGap: 2, rowGap: 0.75, alignItems: 'center' }}>
          <Box component="span" sx={{ overflowWrap: 'anywhere', minWidth: 0 }}>
            <Typography variant="body2" component="span" sx={{ fontWeight: 650 }}>{item.campaign}</Typography>
            <Typography variant="caption" color="text.secondary" component="span" sx={{ display: 'block' }}>{item.source}</Typography>
          </Box>
          <Box component="span" sx={{ gridRow: { xs: 2, md: 1 }, gridColumn: { xs: '1 / -1', md: 2 } }}>
            <Track percent={peak ? 100 * item[metric] / peak : 0} />
          </Box>
          <Typography component="span" variant="body2" sx={{ ...number, textAlign: 'right', minWidth: '3ch' }}>{campaignCount(item[metric])}</Typography>
        </Box>
      </Box>
      <SignupOutcomes cohort={item.cohort} />
      <Box component="dl" sx={{ display: 'grid', gap: 1.25, gridTemplateColumns: 'repeat(auto-fit, minmax(min(106px, 100%), 1fr))',
        overflowWrap: 'anywhere',
        bgcolor: 'action.hover', m: 0, mb: 1.5, p: 1.5, borderRadius: '10px' }}>
        {metrics.map(([key, name]) => (
          <Box key={key}>
            <Typography component="dt" variant="caption" color="text.secondary">{name}</Typography>
            <Typography component="dd" variant="body1" sx={{ ...number, m: 0 }}>{campaignCount(item[key])}</Typography>
          </Box>
        ))}
      </Box>
    </Box>
  )
}

export default function CampaignResults({ activity }) {
  const [scope, setScope] = useState('all')
  const [metric, setMetric] = useState('signup')
  const [all, setAll] = useState(false)
  const { total, rows: every } = activity[scope]
  const rows = all ? every : every.slice(0, SHORT)
  const [, name, meaning] = metrics.find(([id]) => id === metric)
  const ranked = [...rows].sort((a, b) => b[metric] - a[metric])
  const unavailable = metric === 'pro' && rows.length > 0 && rows[0].pro == null
  return (
    <Box data-campaign-results="">
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center', justifyContent: 'space-between', my: 1.5 }}>
        <MetricSwitch label="Campaign source" options={[[ 'all', 'All sources' ], [ 'facebook', 'Facebook' ]]} value={scope} onChange={setScope} />
        {rows.length > 0 && <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1, minWidth: 0 }}>
          <Typography variant="body2">Compare by</Typography>
          <Select size="small" value={metric} onChange={event => setMetric(event.target.value)}
            inputProps={{ 'aria-label': 'Compare campaigns by' }} sx={{ fontSize: 14, maxWidth: '100%' }}>
            {metrics.map(([id, label]) => <MenuItem key={id} value={id}>{label}</MenuItem>)}
          </Select>
        </Box>}
      </Box>
      {!rows.length ? (
        <Typography role="status" variant="body2">
          {scope === 'facebook'
            ? 'No tagged Facebook campaigns reached the app in this period. Use utm_source=facebook and a different utm_campaign for each post.'
            : 'No tagged campaigns reached the app in this period. Give each link a source and a campaign name.'}
        </Typography>
      ) : <>
        <Typography role="status" variant="body2" sx={{ mb: 0.75 }}>
          {unavailable ? 'Subscription data is unavailable. Try refreshing the report.' : meaning}
        </Typography>
        {(scope === 'facebook' || total > rows.length || metric !== 'signup') && <Typography color="text.secondary" variant="body2" sx={{ mb: 1.5 }}>
          {scope === 'facebook' && 'Links tagged utm_source=facebook. '}
          {total > rows.length && `Showing the ${rows.length} most opened campaigns of ${count(total)}. `}
          {metric !== 'signup' && 'Open a campaign to see all its counts.'}
        </Typography>}
        <Box role="group" aria-label={`${name} by campaign`}>
          {ranked.map(item => <CampaignRow key={`${item.source}|${item.campaign}`} item={item} metric={metric} peak={ranked[0][metric]} />)}
        </Box>
        {every.length > SHORT && <Button size="small" color="inherit" aria-expanded={all} onClick={() => setAll(!all)} sx={{ mt: 1 }}>
          {all ? `Show the ${SHORT} most opened` : `Show ${total > every.length ? '' : 'all '}${count(every.length)}`}
        </Button>}
      </>}
    </Box>
  )
}
