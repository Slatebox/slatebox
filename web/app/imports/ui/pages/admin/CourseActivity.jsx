import React, { useEffect, useState } from 'react'
import { Track } from './AdminCharts'
import { Meteor } from 'meteor/meteor'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Link from '@mui/material/Link'
import MenuItem from '@mui/material/MenuItem'
import Select from '@mui/material/Select'
import Skeleton from '@mui/material/Skeleton'
import TableSortLabel from '@mui/material/TableSortLabel'
import Typography from '@mui/material/Typography'
import CONSTANTS from '../../../api/common/constants'

const columns = [
  ['title','Course'], ['starts','Starts'], ['unopened','No stop yet'], ['quick','Quick starts'],
  ['continued','Quick to full'], ['completed','Completed'], ['certificates','Certificates'],
]

export default function CourseActivity({ refresh }) {
  const [data, setData] = useState(null)
  const [days, setDays] = useState(1)
  const [all, setAll] = useState(false)
  const [sort, setSort] = useState({ key:'starts', dir:'desc' })
  useEffect(() => {
    let current = true
    Meteor.callAsync(CONSTANTS.methods.admin.growth, { report:'courses' })
      .then(result => { if (current) setData(result) })
      .catch(() => { if (current) setData({ failed:true }) })
    return () => { current = false }
  }, [refresh])
  if (!data) return <Skeleton variant="rounded" height={120} />
  if (data.on === false) return null
  const period = data.periods?.find(p => p.days === days)
  if (!period) return <Alert severity="warning">Course activity is unavailable. Refresh to try again.</Alert>
  const totals = key => period.rows.reduce((sum,row) => sum + row[key],0)
  const rows = period.rows.filter(r => r.starts || all).sort((a,b) => {
    const names = a.title.localeCompare(b.title)
    const order = sort.key === 'title' ? names : a[sort.key] - b[sort.key]
    return (sort.dir === 'asc' ? order : -order) || names
  })
  const maxStarts = rows.reduce((n,r)=>Math.max(n,r.starts),0)
  return <Box component="section" data-course-activity="" sx={{ gridColumn:'1 / -1', minWidth:0, p:{ xs:1.5, sm:2.5 },
    bgcolor:'background.paper', border:'1px solid', borderColor:'divider', borderRadius:'14px' }}>
    <Box sx={{ display:'flex', alignItems:'center', flexWrap:'wrap', gap:1.5, mb:1 }}>
      <Box sx={{ flex:'1 1 270px' }}>
        <Typography variant="subtitle1" component="h2" sx={{ fontWeight:700 }}>Course activity</Typography>
        <Typography variant="body2" color="text.secondary">
          {totals('starts')} starts · {period.learners} learner accounts · {totals('completed')} full completions · {totals('certificates')} certificates
        </Typography>
      </Box>
      <Select size="small" value={days} onChange={e => setDays(Number(e.target.value))} inputProps={{ 'aria-label':'Course start dates' }}>
        <MenuItem value={1}>Today (CT)</MenuItem>
        <MenuItem value={7}>Last 7 days</MenuItem>
        <MenuItem value={30}>Last 30 days</MenuItem>
      </Select>
    </Box>
    <Box sx={{ overflowX:'auto' }}>
      {rows.length ? <Box component="table" aria-label="Course enrollments by start date" sx={{
        width:'100%', borderCollapse:'collapse', fontVariantNumeric:'tabular-nums',
        '& td, & th':{ fontSize:14, textAlign:'right', py:1, px:1, whiteSpace:'nowrap' },
        '& tr > :first-child':{ textAlign:'left', pl:0, whiteSpace:'normal', minWidth:175, maxWidth:330 },
        '& thead th':{ color:'text.secondary', fontWeight:600 },
        '& tbody tr':{ borderTop:'1px solid', borderColor:'divider', '&:hover':{ bgcolor:'action.hover' } },
      }}>
        <thead><tr>{columns.map(([key,label]) => <th key={key} scope="col"
          aria-sort={sort.key === key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
          <TableSortLabel active={sort.key === key} direction={sort.key === key ? sort.dir : key === 'title' ? 'asc' : 'desc'}
            onClick={() => setSort({ key, dir:sort.key === key ? (sort.dir === 'asc' ? 'desc' : 'asc') : key === 'title' ? 'asc' : 'desc' })}>
            {label}
          </TableSortLabel>
        </th>)}</tr></thead>
        <tbody>{rows.map(r => <tr key={r.slug}>
          <th scope="row"><Link href={'/library/' + encodeURIComponent(r.slug)} underline="hover" sx={{ fontWeight:600 }}>{r.title}</Link></th>
          {columns.slice(1).map(([key]) => <td key={key}>{r[key]}
            {maxStarts > 0 && ['starts','completed'].includes(key) && <Track percent={100*r[key]/maxStarts} height={4} />}
          </td>)}
        </tr>)}</tbody>
      </Box> : <Typography variant="body2" sx={{ py:1 }}>No courses started in this period.</Typography>}
    </Box>
    <Button size="small" onClick={() => setAll(!all)} sx={{ my:0.5 }}>{all ? 'Show courses with starts' : 'Show all ' + period.rows.length + ' courses'}</Button>
    <Typography variant="body2" color="text.secondary">
      Each start is one public course enrollment, including guests. “No stop yet” means the player has recorded no activity. “Quick to full” counts switches to the full course. Project copies are separate.
    </Typography>
    <Typography variant="body2" color="text.secondary" sx={{ mt:0.5 }}>
      Quick runs finished during this period (tracked separately) · {period.quickFinales}. Quick runs alone don’t earn certificates. Dates use Central time.
    </Typography>
  </Box>
}
