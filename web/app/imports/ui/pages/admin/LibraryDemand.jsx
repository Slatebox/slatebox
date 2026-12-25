// Admin › Library review › Demand: each library item's views, plays, completes, copies and shares over the last 14 days
// and its completion rate (server/library/demand.mjs table, read by admin.libraryDemand for administrators only), most
// played and copied first. Counts only: each person or browser once per item, event and day; staff, probes, crawlers
// and authors left out. On a self-hosted server the counts are this server's own.
import { ChartPanel, Ranking } from './AdminCharts'
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { Link as RouterLink } from '../../router'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Link from '@mui/material/Link'
import Skeleton from '@mui/material/Skeleton'
import Typography from '@mui/material/Typography'
import Refresh from '@mui/icons-material/Refresh'
import CONSTANTS from '../../../api/common/constants'
import { FinePrint, SPACE } from '../../common/AccountLayout'
import { DEMAND_COLUMNS, DEMAND_FINE, demandKindLabel, demandRate } from './library-demand-view.mjs'

const num = (n) => (Number(n) || 0).toLocaleString('en-US')
const tableSx = {
  width: '100%', borderCollapse: 'collapse', minWidth: 640,
  '& th, & td': { py: 0.75, px: 1, textAlign: 'right', fontSize: 14, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' },
  '& tr > :first-of-type': { textAlign: 'left', pl: 0, whiteSpace: 'normal', minWidth: 200 },
  '& thead th': { color: 'text.secondary', fontWeight: 600 },
  '& tbody tr, & tfoot tr': { borderTop: '1px solid', borderColor: 'divider' },
  '& tfoot td': { fontWeight: 700 },
}

export default function LibraryDemand() {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const load = async () => {
    setBusy(true)
    try {
      setData(await Meteor.callAsync(CONSTANTS.methods.admin.libraryDemand, { days: 14 }))
      setError(null)
    } catch (e) {
      setError(e.reason || e.message || 'The demand could not be read.')
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => { load() }, [])
  const rows = data?.rows || []
  return (
    <Box component="section" data-testid="library-demand" sx={{ mt: SPACE.group }}>
      <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap', mb: 1 }}>
        <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 700 }}>Demand, last 14 days</Typography>
        <Button size="small" startIcon={<Refresh />} onClick={load} disabled={busy}>Refresh</Button>
      </Box>
      {error && <Alert severity="error">{error}</Alert>}
      {!error && !data && <Skeleton variant="rounded" height={160} />}
      {data && rows.length === 0 && <Typography color="text.secondary">Nobody has opened a library item in the last 14 days.</Typography>}
      {rows.length > 0 && <ChartPanel>
        <Ranking title="Leading library items" note="Top six in the results below"
          metrics={DEMAND_COLUMNS.slice(1,-1).map(c=>[c.id,c.label])}
          rows={rows.map(r=>({...r,label:r.title,id:r.itemId}))} />
      </ChartPanel>}
      {rows.length > 0 && (
        <Box sx={{ overflowX: 'auto' }}>
          <Box component="table" sx={tableSx} aria-label="Library demand, last 14 days">
            <thead>
              <tr>{DEMAND_COLUMNS.map((column) => <th key={column.id} scope="col">{column.label}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.itemId} data-demand-row={row.itemId}>
                  <td>
                    {row.slug ? <Link component={RouterLink} to={`/library/${row.slug}`}>{row.title}</Link> : row.title}
                    <Typography component="span" variant="body2" color="text.secondary"> · {demandKindLabel(row.kind)}</Typography>
                  </td>
                  <td>{num(row.views)}</td>
                  <td>{num(row.plays)}</td>
                  <td>{num(row.completes)}</td>
                  <td>{num(row.copies)}</td>
                  <td>{num(row.shares)}</td>
                  <td>{demandRate(row.completionRate)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>All items</td>
                <td>{num(data.totals.views)}</td>
                <td>{num(data.totals.plays)}</td>
                <td>{num(data.totals.completes)}</td>
                <td>{num(data.totals.copies)}</td>
                <td>{num(data.totals.shares)}</td>
                <td>{demandRate(data.totals.completionRate)}</td>
              </tr>
            </tfoot>
          </Box>
        </Box>
      )}
      <FinePrint>{DEMAND_FINE}</FinePrint>
    </Box>
  )
}
