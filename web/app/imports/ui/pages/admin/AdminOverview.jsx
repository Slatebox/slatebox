// Admin › Overview: payments from Stripe (read only) and people, plans and agent usage from this
// server's database, in cards (server/admin/dashboard-core.mjs builds it; admin.dashboard, for
// administrators only, kept a minute). Each card shows its own problem; one failure never blanks
// the page. Billing addresses stay masked. The directory loads separately, on demand.
import React from 'react'
import { Meteor } from 'meteor/meteor'
import { Link as RouterLink } from '../../router'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Link from '@mui/material/Link'
import LinearProgress from '@mui/material/LinearProgress'
import { Breakdown, MetricSwitch, Timeline, Track } from './AdminCharts'
import { loadOverview } from './overview-loader.mjs'
import Typography from '@mui/material/Typography'
import OpenInNew from '@mui/icons-material/OpenInNew'
import Search from '@mui/icons-material/Search'
import UserDirectory from './UserDirectory'
import Refresh from '@mui/icons-material/Refresh'
import { AppPageHeader } from '../../common/AppPage'
import CourseActivity from './CourseActivity'
import CONSTANTS from '../../../api/common/constants'
import { PLAN_ROWS, besides, count, day, micros, moneyTotals } from './overview-format.mjs'
import { KindTitle } from '../../components/library/libraryCopy.mjs'
import ShareOfVoiceCard from './ShareOfVoiceCard'
import { BROKE_KINDS, REFUSED_REASONS, VIDEO_LENGTHS, VIDEO_REASONS, VIDEO_SIZES } from '../../../api/common/own-counts.mjs'
import { NEW_PEOPLE_DEVICES } from '../../../api/common/new-people.mjs'

// the card the new settings pages share (Team settings, Integrations): warm paper, a soft border
const cardSx = (theme) => ({
  bgcolor: '#fffef8', border: '1px solid #e1e3d6', borderRadius: '14px', p: { xs: 2, sm: 2.5 }, minWidth: 0,
  ...theme.applyStyles('dark', { bgcolor: '#23362d', borderColor: '#3a5244' }),
})
const grid = { display: 'grid', gap: 2, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, max(296px, 30%)), 1fr))' }

function StripeLink({ url = null }) {
  if (!url) return null
  return (
    <Link href={url} target="_blank" rel="noopener noreferrer" underline="hover" variant="body2"
      sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, fontWeight: 600 }}>
      Open in Stripe <OpenInNew sx={{ fontSize: 14 }} aria-hidden />
    </Link>
  )
}

function Card({ title, data = null, wide = false, children = null, action = null }) {
  return (
    <Box component="section" sx={(theme) => ({ ...cardSx(theme), ...(wide && { gridColumn: '1 / -1' }) })} data-admin-card={title}>
      <Box sx={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 1, mb: 1.25, flexWrap: 'wrap' }}>
        <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 700, lineHeight: 1.3 }}>{title}</Typography>
        {data?.ok !== false && (action || <StripeLink url={data?.url} />)}
      </Box>
      {!data ? <Typography role="status" variant="body2" color="text.secondary">Loading {title.toLowerCase()}…</Typography>
        : data.ok === false
        ? <Alert severity="warning" variant="outlined" sx={{ py: 0 }}>{data.error}</Alert>
        : children}
    </Box>
  )
}

function Big({ value, label }) {
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography sx={{ fontSize: { xs: 22, sm: 26 }, overflowWrap: 'anywhere', letterSpacing: '-.03em', fontWeight: 750, lineHeight: 1.15, fontVariantNumeric: 'tabular-nums' }}>{value}</Typography>
      <Typography variant="body2" color="text.secondary">{label}</Typography>
    </Box>
  )
}

function Row({ label, value, percent, note = '' }) {
  return (
    <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, py: 0.75, borderTop: '1px solid', borderColor: 'divider', '&:first-of-type': { borderTop: 0 } }}>
      <Box sx={{ minWidth:0, flex:1 }}>
        <Typography variant="body2" color="text.secondary" sx={{overflowWrap:'anywhere'}}>{label}</Typography>
        {note && <Typography variant="caption" color="text.secondary" component="div">{note}</Typography>}
        {Number.isFinite(percent) && <Box sx={{mt:0.6}}><Track percent={percent} height={5} /></Box>}
      </Box>
      <Typography variant="body2" sx={{ fontWeight: 600, textAlign: 'right', fontVariantNumeric: 'tabular-nums', flex: 'none' }}>{value}</Typography>
    </Box>
  )
}

const Pair = ({ children }) => <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 116px), 1fr))', gap: 2 }}>{children}</Box>

function Subscriptions({ data = null }) {
  const cols = [['active', 'Active'], ['trialing', 'Trialing'], ['past_due', 'Past due'], ['canceled', 'Canceled'], ['members', 'Members']]
  return (
    <Card title="Subscriptions" data={data} wide>
      {data?.totals && <Box sx={{ mb:2 }}><Breakdown title="Subscriptions by status"
        rows={Object.entries(data.totals).map(([key,value])=>({label:({active:'Active',trialing:'Trialing',past_due:'Past due',canceled:'Canceled',other:'Other'})[key],value}))}
        empty="No subscriptions yet." /></Box>}
      <Box sx={{ overflowX: 'auto' }}>
        <Box component="table" sx={{ width: '100%', borderCollapse: 'collapse', minWidth: 480, '& th, & td': { py: 0.75, px: 1, textAlign: 'right', fontSize: 14, fontVariantNumeric: 'tabular-nums' },
          '& tr > :first-child': { textAlign: 'left', pl: 0 }, '& thead th': { color: 'text.secondary', fontWeight: 600 }, '& tbody tr': { borderTop: '1px solid', borderColor: 'divider' } }}>
          <thead><tr><th scope="col">Plan</th>{cols.map(([id, label]) => <th scope="col" key={id}>{label}</th>)}</tr></thead>
          <tbody>
            {PLAN_ROWS.map(([id, label]) => (
              <tr key={id}><th scope="row" style={{ fontWeight: 600 }}>{label}</th>{cols.map(([c]) => <td key={c}>{count(data?.byPlan?.[id]?.[c])}</td>)}</tr>
            ))}
          </tbody>
        </Box>
      </Box>
      {data?.capped && <Typography variant="caption" color="text.secondary">Counted from the newest 2,000 subscriptions.</Typography>}
    </Card>
  )
}

function Payments({ payments = null }) {
  if (!payments) return null
  if (payments.ok === false) return <Alert severity="warning">Could not read Stripe: {payments.error}</Alert>
  if (!payments.on) {
    return (
      <Box sx={cardSx} data-admin-payments-off="">
        <Typography sx={{ fontWeight: 700 }}>{payments.words}</Typography>
        <Typography variant="body2" color="text.secondary">Stripe is used only on Slatebox Cloud with its license and a Stripe key. Nothing is read from Stripe here.</Typography>
      </Box>
    )
  }
  const { customers, revenue, invoices, refunds, failed, topUps } = payments
  return (
    <Box sx={{ display: 'grid', gap: 2 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        <Typography variant="h6" component="h2" sx={{ fontWeight: 750 }}>Payments</Typography>
        <Chip size="small" label={payments.mode === 'test' ? 'Stripe test mode' : 'Stripe live mode'} color={payments.mode === 'test' ? 'warning' : 'success'} variant="outlined" />
        <Typography variant="body2" color="text.secondary">Read only. Last {payments.days} days where noted.</Typography>
      </Box>
      <Box sx={grid}>
        <Card title="Customers" data={customers}>
          <Pair><Big value={count(customers?.count, customers?.capped)} label="customers" /><Big value={count(customers?.recent)} label={`new in ${payments.days} days`} /></Pair>
          {customers?.newest?.length > 0 && (
            <Box component="details" sx={{ mt:1.5 }}>
              <Typography component="summary" variant="body2" sx={{ cursor:'pointer', fontWeight:650, mb:0.5 }}>Newest customers</Typography>
              {customers.newest.map((c, i) => <Row key={`${c.email}-${c.created}-${i}`} label={c.email || 'No email'} value={day(c.created)} />)}
            </Box>
          )}
          {customers?.count === 0 && <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>No customers yet.</Typography>}
        </Card>
        <Card title="Recurring revenue (estimate)" data={revenue}>
          <Pair><Big value={moneyTotals(revenue?.mrr)} label="MRR" /><Big value={moneyTotals(revenue?.arr)} label="ARR" /></Pair>
          <Typography variant="caption" color="text.secondary" sx={{ mt: 1, display: 'block' }}>Active and past-due subscriptions at list price; trials and discounts left out.</Typography>
        </Card>
        <Card title={`Paid invoices, ${payments.days} days`} data={invoices}>
          <Pair><Big value={moneyTotals(invoices?.total)} label="collected" /><Big value={count(invoices?.count, invoices?.capped)} label="invoices" /></Pair>
        </Card>
        <Card title={`Top-ups, ${payments.days} days`} data={topUps}>
          <Pair><Big value={moneyTotals(topUps?.total)} label="credits bought" /><Big value={count(topUps?.count, topUps?.capped)} label="purchases" /></Pair>
        </Card>
        <Card title={`Refunds, ${payments.days} days`} data={refunds}>
          <Pair><Big value={moneyTotals(refunds?.total)} label="refunded" /><Big value={count(refunds?.count, refunds?.capped)} label="refunds" /></Pair>
        </Card>
        <Card title={`Failed payments, ${payments.days} days`} data={failed}>
          <Pair><Big value={moneyTotals(failed?.total)} label="declined" /><Big value={count(failed?.count, failed?.capped)} label="attempts" /></Pair>
        </Card>
        <Subscriptions data={payments.subscriptions} />
      </Box>
    </Box>
  )
}

const shareOfPeak = (rows, key) => {
  const peak = (rows || []).reduce((n,r)=>Math.max(n,r[key] || 0),0)
  return n => peak && n > 0 ? n / peak * 100 : undefined
}

function Usage({ data = null }) {
  if (data?.ok !== false && data && !data.meterOn) {
    return <Card title="Agent usage this month" data={data} wide><Typography variant="body2" color="text.secondary">Agent and call use is not recorded on this server.</Typography></Card>
  }
  const byModel = shareOfPeak(data?.byModel, 'costMicros')
  const byFeature = shareOfPeak(data?.byFeature, 'costMicros')
  const granted = data?.granted || {}
  const spent = data?.spent || {}
  return (
    <Card title={`Agent usage, ${data?.month || 'this month'}`} data={data} wide>
      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' } }}>
        <Big value={micros(granted.proAllowanceMicros)} label={`included with Pro (${count(granted.proPeople)} people)`} />
        <Big value={micros(granted.topUpMicros)} label="bought as top-ups" />
        <Big value={micros(spent.includedMicros)} label="spent from included credits" />
        <Big value={micros(spent.balanceMicros)} label="spent from balances" />
      </Box>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }} data-admin-absorbed="">
        Failed provider attempts, and infographics that made nothing: {micros(spent.absorbedMicros || 0)}, we paid, not charged.
      </Typography>
      <Box sx={{ display: 'grid', gap: 2, mt: 2, gridTemplateColumns: { xs: '1fr', md: 'repeat(3, minmax(0, 1fr))' } }}>
        <Box>
          <Typography variant="body2" sx={{ fontWeight: 650, mb: 0.5 }}>By model</Typography>
          {data?.byModel?.length ? data.byModel.map((m) => <Row key={m.name} percent={byModel(m.costMicros)} label={`${m.name} (${count(m.uses)})`} value={micros(m.costMicros)} />)
            : <Typography variant="body2" color="text.secondary">Nothing yet this month.</Typography>}
        </Box>
        <Box>
          <Typography variant="body2" sx={{ fontWeight: 650, mb: 0.5 }}>By feature</Typography>
          {data?.byFeature?.length ? data.byFeature.map((m) => <Row key={m.name} percent={byFeature(m.costMicros)} label={`${m.name} (${count(m.uses)})`} value={micros(m.costMicros)} />)
            : <Typography variant="body2" color="text.secondary">Nothing yet this month.</Typography>}
        </Box>
        <Box>
          <Typography variant="body2" sx={{ fontWeight: 650, mb: 0.5 }}>Top spenders</Typography>
          {data?.topSpenders?.length ? data.topSpenders.map((s, i) => <Row key={`${s.who}-${i}`} label={s.who} value={micros(s.costMicros)} />)
            : <Typography variant="body2" color="text.secondary">Nobody yet this month.</Typography>}
          <Typography variant="body2" sx={{ fontWeight: 650, mt: 1.5, mb: 0.5 }}>Calls on Daily</Typography>
          <Row label="Voice participant-minutes" value={count(data?.calls?.voiceMinutes)} />
          <Row label="Video participant-minutes" value={count(data?.calls?.videoMinutes)} />
        </Box>
      </Box>
      <Typography variant="caption" color="text.secondary" sx={{ mt: 1, display: 'block' }}>Provider cost as the meter recorded it; balances show what people were charged.</Typography>
    </Card>
  )
}

// Which agent clients reach this server (server/agent-reach/usage-core.mjs): counts only.
function Agents({ data = null }) {
  if (!data) return null
  const calls = shareOfPeak(data.clients, 'calls')
  const uses = shareOfPeak(data.tools, 'calls')
  const accounts = shareOfPeak(data.newAccounts?.byClient, 'accounts')
  const t = data.totals || {}
  const change = (now, before) => (before ? ` (${now >= before ? '+' : ''}${Math.round(((now - before) / before) * 100)}% on the week before)` : '')
  return (
    <Card title="Agents, last 7 days" data={data} wide>
      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' } }}>
        <Big value={count(t.connections)} label="connections" />
        <Big value={count(t.calls)} label={`tool calls${change(t.calls || 0, t.prevCalls || 0)}`} />
        <Big value={count(data.clients?.length)} label="agent clients" />
        <Big value={`${count(data.newAccounts?.viaAgent)} of ${count(data.newAccounts?.total)}`} label="new accounts that came by an agent" />
      </Box>
      <Box sx={{ display: 'grid', gap: 2, mt: 2, gridTemplateColumns: { xs: '1fr', md: 'repeat(3, minmax(0, 1fr))' } }}>
        <Box>
          <Typography variant="body2" sx={{ fontWeight: 650, mb: 0.5 }}>Tool calls by client</Typography>
          {data.clients?.length ? data.clients.map((c) => (
            <Row key={c.client} percent={calls(c.calls)} label={`${c.client} · ${c.surfaces.join(', ')}`} value={`${count(c.connections)} conn · ${count(c.calls)} calls`} />
          )) : <Typography variant="body2" color="text.secondary">No agent has connected this week.</Typography>}
        </Box>
        <Box>
          <Typography variant="body2" sx={{ fontWeight: 650, mb: 0.5 }}>Top tools</Typography>
          {data.tools?.length ? data.tools.map((tool) => <Row key={tool.tool} percent={uses(tool.calls)} label={tool.tool} value={count(tool.calls)} />)
            : <Typography variant="body2" color="text.secondary">No tool calls this week.</Typography>}
        </Box>
        <Box>
          <Typography variant="body2" sx={{ fontWeight: 650, mb: 0.5 }}>New accounts by agent</Typography>
          {data.newAccounts?.byClient?.length ? data.newAccounts.byClient.map((c) => <Row key={c.client} percent={accounts(c.accounts)} label={c.client} value={count(c.accounts)} />)
            : <Typography variant="body2" color="text.secondary">None this week.</Typography>}
        </Box>
      </Box>
      <Typography variant="caption" color="text.secondary" sx={{ mt: 1, display: 'block' }}>
        Since {data.since}. mcp is the hosted /mcp endpoint, api is /api/v1 (the slatebox-mcp package, the CLI and scripts). Counts only: never what an agent asked or got back. A new account came by an agent when its first recorded action was an agent&apos;s.
      </Typography>
    </Card>
  )
}

const Under = ({ title, children }) => <Box sx={{ mt: 1.5 }}><Typography variant="body2" sx={{ fontWeight: 650, mb: 0.5 }}>{title}</Typography>{children}</Box>
const classRows = (classes, counts) => classes.filter(([name]) => counts?.[name] > 0).map(([name, , words]) => <Row key={name} label={words[0].toUpperCase() + words.slice(1)} value={count(counts[name])} />)
const TOP = 6

// What this server counts for itself, by the day (server/growth/own-readout.mjs): never who, which slate or a word of it.
function OwnCounts({ data = null, selfHosted = false }) {
  if (!data) return null
  if (data.ok !== false && data.on === false) return <Card title="Videos, copies and Ask Slatebox" data={data} wide><Typography variant="body2" color="text.secondary">Not counted on this server.</Typography></Card>
  const { videos, copies, chat, broke, people } = data.month || {}, week = data.week
  const shapes = [['wide', 'wide'], ['tall', 'tall'], ['square', 'square']].filter(([name]) => videos?.shapes[name] > 0).map(([name, words]) => `${count(videos.shapes[name])} ${words}`).join(', ')
  return (
    <>
      <Card title="Videos, last 30 days" data={data}>
        <Pair><Big value={count(videos?.finished)} label="made" /><Big value={count(videos?.failed)} label="failed" /></Pair>
        <Box sx={{ mt: 1 }}>
          <Row label="Made, last 7 days" value={count(week?.videos.finished)} />
          <Row label="Started" value={count(videos?.started)} />
          <Row label="Stopped by the person" value={count(videos?.stopped)} />
          {shapes && <Row label="Shape" value={shapes} />}
        </Box>
        {videos?.reasons.length > 0 && <Under title="Why they failed">{videos.reasons.map(({ reason, n }) => <Row key={reason} label={VIDEO_REASONS[reason]} value={count(n)} />)}</Under>}
        {videos?.finished > 0 && <Under title="Length">{classRows(VIDEO_LENGTHS, videos.lengths)}</Under>}
        {videos?.finished > 0 && <Under title="File size">{classRows(VIDEO_SIZES, videos.sizes)}</Under>}
      </Card>
      <Card title="Presentation copies, last 30 days" data={data}>
        <Pair><Big value={count(copies?.n)} label="opened" /><Big value={count(week?.copies.n)} label="last 7 days" /></Pair>
        <Box sx={{ mt: 1 }}>
          <Row label="From the library" value={count(copies?.doors.library)} />
          <Row label="From the shared slate" value={count(copies?.doors.link)} />
        </Box>
        {!selfHosted && copies?.sources.length > 0 && <Under title="Where those people first came from">{copies.sources.slice(0, TOP).map(({ source, n }) => <Row key={source} label={source} value={count(n)} percent={100 * n / copies.n} />)}</Under>}
      </Card>
      <Card title="Ask Slatebox, last 30 days" data={data}>
        <Pair><Big value={count(chat?.kept)} label="kept" /><Big value={count(chat?.discarded)} label="discarded" /></Pair>
        <Box sx={{ mt: 1 }}>
          <Row label="Kept, last 7 days" value={count(week?.chat.kept)} />
          <Row label="Refused or not answered" value={count(chat?.refused)} />
          <Row label="Pages that broke" value={count(broke?.n)} />
        </Box>
        {chat?.reasons.length > 0 && <Under title="Why nothing was made">{chat.reasons.map(({ reason, n }) => <Row key={reason} label={REFUSED_REASONS[reason]} value={count(n)} />)}</Under>}
        {broke?.n > 0 && <Under title="What broke">{Object.entries(BROKE_KINDS).filter(([kind]) => broke.kinds[kind] > 0).map(([kind, words]) => <Row key={kind} label={words} value={count(broke.kinds[kind])} />)}</Under>}
      </Card>
      {people && <Card title="New people, last 30 days" data={data} wide>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>Only browsers that allow counting, so fewer than in Daily signups.</Typography>
        <Box sx={{ display: 'grid', columnGap: 4, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))' }}>
          {[['accounts', 'accounts'], ['guests', 'guests']].map(([side, words]) => [
            <Box key={`${side}-device`} sx={{ minWidth: 0, mb: 1 }}>
              <Big value={count(people[side].n)} label={words} />
              {people[side].n > 0 && <Under title="Device">{people[side].devices.map(({ device, n }) => <Row key={device} label={NEW_PEOPLE_DEVICES[device]} value={count(n)} percent={100 * n / people[side].n} />)}</Under>}
            </Box>,
            people[side].n > 0 && <Box key={`${side}-source`} sx={{ minWidth: 0, mb: 1 }}><Under title={`Where ${words} came from`}>{people[side].sources.slice(0, TOP).map(({ source, n }) => <Row key={source} label={source} value={count(n)} percent={100 * n / people[side].n} />)}</Under></Box>,
          ])}
        </Box>
      </Card>}
    </>
  )
}

function PeopleTotals({ people }) {
  if (!Number.isInteger(people?.verified7)) return <>
    <Row label="Sign-ups, last 7 days" value={count(people?.signups7)} note={besides(people?.throwaway7)} />
    <Row label="Sign-ups, last 30 days" value={count(people?.signups30)} note={besides(people?.throwaway30)} />
  </>
  const groups = [
    ['Verified', people.verified7, people.verified30],
    ['Unverified', people.signups7 - people.verified7, people.signups30 - people.verified30],
    ['Test or disposable', people.throwaway7, people.throwaway30],
    ['Total', people.signups7 + people.throwaway7, people.signups30 + people.throwaway30],
  ]
  return (
    <Box component="table" aria-label="Rolling new account counts" sx={{
      mt: 1, width: '100%', fontSize: 14, fontVariantNumeric: 'tabular-nums', borderCollapse: 'collapse',
      '& th, & td': { textAlign: 'right', py: 0.65, pl: 1 },
      '& th:first-of-type': { textAlign: 'left', pl: 0 },
      '& th': { fontWeight: 600 }, '& thead': { color: 'text.secondary' },
      '& tbody tr': { borderTop: 1, borderColor: 'divider' }, '& tr:last-child td': { fontWeight: 700 },
    }}>
      <thead><tr><th scope="col">New accounts</th><th scope="col">7 days</th><th scope="col">30 days</th></tr></thead>
      <tbody>{groups.map(([title, week, month]) => <tr key={title}>
        <th scope="row">{title}</th><td>{count(week)}</td><td>{count(month)}</td>
      </tr>)}</tbody>
    </Box>
  )
}

function Signups({ daily, inspect }) {
  const [days, setDays] = React.useState(30)
  const [view, setView] = React.useState('verified')
  if (!daily?.length) return null
  // The old server may still be answering while a release rolls out.
  const known = daily.every(item => Number.isInteger(item.verified))
  const verified = known && view === 'verified'
  const points = daily.slice(-days).map(item => {
    const tests = item.throwaway || 0
    const total = item.signups + tests
    const label = day(item.day)
    const parts = known ? [
      verified ? null : `${count(item.verified)} verified`,
      `${count(item.signups - item.verified)} unverified`,
      `${count(tests)} test or disposable`,
      verified ? `${count(total)} total` : null,
    ].filter(Boolean) : []
    return {
      day: item.day, label: label.split(',')[0], detail: label,
      value: verified ? item.verified : item.signups, apart: verified ? 0 : tests,
      total: verified ? item.verified : total, also: parts.join(' · '),
    }
  })
  const note = verified
    ? 'By creation date in UTC, using current email status. Test and disposable addresses are counted separately.'
    : 'Accounts created each UTC day. The lighter part shows test and disposable addresses.'
  return <Box sx={cardSx}>
    <Timeline key={days} title="Daily signups" note={known ? note : 'New accounts by calendar day in UTC.'}
      points={points} unit={verified ? 'verified accounts' : 'accounts'}
      onInspect={known ? point => inspect({ initialDay: point.day, initialKind: verified ? 'verified' : 'all' }) : null}
      controls={<Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
        {known && <MetricSwitch label="Signup counts" options={[[ 'verified', 'Verified' ], [ 'all', 'All accounts' ]]} value={view} onChange={setView} />}
        <MetricSwitch label="Signup period" options={[[7,'7 days'],[30,'30 days']]} value={days} onChange={setDays} />
      </Box>} />
  </Box>
}

export default function AdminOverview() {
  const [state, setState] = React.useState({ loading:true, data:null, error:null })
  const [directory, openDirectory] = React.useState(null)
  const revision = React.useRef(0)
  const load = React.useCallback((refresh = false) => {
    revision.current += 1
    const sequence = revision.current
    const userId = Meteor.userId()
    setState(s=>({ ...s, loading:true, error:null }))
    loadOverview(
      section=>Meteor.callAsync(CONSTANTS.methods.admin.dashboard, { refresh, section }),
      setState, ()=>revision.current === sequence && Meteor.userId() === userId)
  }, [])
  React.useEffect(() => {
    load(false)
    return () => { revision.current += 1 }
  }, [load])
  const { data, loading, error } = state

  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 3 }} data-admin-overview="">
      <AppPageHeader title="Server admin" sx={{ mb: 0 }}
        subtitle={data?.generatedAt
          ? `Account figures at ${new Date(data.generatedAt).toLocaleTimeString('en-US')} · ${loading ? 'Loading more figures…' : 'Cached for one minute'}`
          : 'Payments, accounts and usage on this server.'}
        actions={<>
          <Button variant="contained" disableElevation startIcon={<Search />} onClick={() => openDirectory({})}>Find users</Button>
          <Button variant="outlined" startIcon={<Refresh />} onClick={() => load(true)} disabled={loading}>Refresh</Button>
        </>}
      />
      {directory && <UserDirectory {...directory} onClose={() => openDirectory(null)} />}
      {error && <Alert severity="error">{error}</Alert>}
      {!data && loading && <Box role="status">
        <Typography variant="body2" color="text.secondary" sx={{mb:1}}>Loading accounts and signups…</Typography>
        <LinearProgress aria-label="Loading overview" />
      </Box>}
      {data && (
        <>
          <Signups daily={data.people?.daily} inspect={openDirectory} />
          <Box sx={{ display: 'grid', gap: 2 }}>
            <Box sx={grid}>
              <Card title="People" data={data.people}>
                <Pair><Big value={count(data.people?.members)} label="accounts" /><Big value={count(data.people?.guests)} label="guests" /></Pair>
                <PeopleTotals people={data.people} />
              </Card>
              {!data.selfHosted && <Card title="Plans" data={data.plans}>
                <Pair><Big value={count(data.plans?.pro?.active)} label="Pro people" /><Big value={count(data.plans?.business?.teams)} label="Business teams" /></Pair>
                <Box sx={{ mt: 1 }}>
                  <Row label="Pro trialing" value={count(data.plans?.pro?.trialing)} />
                  <Row label="Pro past due" value={count(data.plans?.pro?.pastDue)} />
                  <Row label="Business members" value={count(data.plans?.business?.members)} />
                </Box>
              </Card>}
              <Card title="Library" data={data.library}
                action={<Link component={RouterLink} to="/admin/library" underline="hover" variant="body2" sx={{ fontWeight: 600 }}>Review queue</Link>}>
                <Big value={count(data.library?.waiting)} label="waiting for review" />
                {!!data.library?.byKind?.length && <Box sx={{mt:1.25}}>
                  {data.library.byKind.map(row=><Row key={row.kind} label={KindTitle(row.kind) || 'Other'}
                    value={count(row.count)} percent={100*row.count/data.library.waiting} />)}
                </Box>}
              </Card>
            </Box>
            <Payments payments={data.payments} />
            <Box sx={grid}>
              {!data.selfHosted && <CourseActivity refresh={data.generatedAt} />}
              <Usage data={data.usage} />
              <Agents data={data.agents} />
              <OwnCounts data={data.own} selfHosted={data.selfHosted} />
              <ShareOfVoiceCard />
            </Box>
          </Box>
        </>
      )}
    </Box>
  )
}
