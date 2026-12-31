// Admin › Growth (/admin/growth), Slatebox Cloud only: which links bring people and how far they get
// (server/growth/funnel-core.mjs growthSummary, read by admin.growth for administrators only). Each
// step is counted once per account, in the week it happened, under the source that first brought
// that browser. Counts only: no people, no addresses.
import { Breakdown, MetricSwitch, Ranking, Timeline } from './AdminCharts'
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import MenuItem from '@mui/material/MenuItem'
import Select from '@mui/material/Select'
import Skeleton from '@mui/material/Skeleton'
import Typography from '@mui/material/Typography'
import Refresh from '@mui/icons-material/Refresh'
import Visibility from './Visibility'
import AppPage from '../../common/AppPage'
import AdminNavigation from './AdminNavigation'
import CourseActivity from './CourseActivity'
import CampaignResults from './CampaignResults'
import CONSTANTS from '../../../api/common/constants'
import {
  AGENT_STEPS, AGENT_STEP_LABELS, MOMENT_OFFERS, PAID_KINDS, PAID_LABELS, PROMPT_MOMENTS, PROMPT_MOMENT_LABELS, PROMPT_OFFER_LABELS, STARTER_STEPS, STARTER_STEP_LABELS, STEPS, STEP_LABELS,
  funnelRows, rate,
} from '../../../api/common/growth.mjs'
import { FOUND_US_AGENTS, FOUND_US_AGENT_LABELS, FOUND_US_CHOICES, FOUND_US_LABELS } from '../../../api/common/found-us.mjs'

const cardSx = (theme) => ({
  bgcolor: '#fffef8', border: '1px solid #e1e3d6', borderRadius: '14px', p: { xs: 2, sm: 2.5 }, minWidth: 0,
  ...theme.applyStyles('dark', { bgcolor: '#23362d', borderColor: '#3a5244' }),
})
const tableSx = {
  width: '100%', borderCollapse: 'collapse', minWidth: 640,
  '& th, & td': { py: 0.75, px: 1, textAlign: 'right', fontSize: 14, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' },
  '& tr > :first-of-type': { textAlign: 'left', pl: 0 },
  '& thead th': { color: 'text.secondary', fontWeight: 600 },
  '& tbody tr': { borderTop: '1px solid', borderColor: 'divider' },
}
const SHORT = { landing: 'Tagged', visit: 'Visits', slate: 'Slate', signup: 'Signup', share: 'Share', return: 'Return', invite: 'Invite', paid: 'Plan or key' }
const num = (n) => (Number(n) || 0).toLocaleString('en-US')
const pct = (value) => (value === null ? '–' : `${value}%`)
const weekLabel = (day) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })

function Section({ title, detail = null, children }) {
  return (
    <Box component="section" sx={cardSx} data-growth-card={title}>
      <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 700 }}>{title}</Typography>
      {detail && <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>{detail}</Typography>}
      <Box sx={{ overflowX: 'auto' }}>{children}</Box>
    </Box>
  )
}

function Funnel({ totals }) {
  const rows = funnelRows(totals.steps)
  const top = Math.max(1, ...rows.map((r) => r.n))
  return (
    <Section title="The funnel" detail="Each step counted once per account. The share is of the step above it.">
      <Box sx={{ display: 'grid', gap: 1.25 }} data-growth-funnel="">
        {rows.map((row) => (
          <Box key={row.step} sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr) auto 56px', md: 'minmax(150px, 220px) 1fr 90px 64px' }, columnGap: 1.5, rowGap: 0.5, alignItems: 'center' }}>
            <Typography variant="body2">{row.step === 'paid' ? 'Plan, credits or own key' : row.label}</Typography>
            <Box sx={{ gridColumn: { xs: '1 / -1', md: 'auto' }, gridRow: { xs: 2, md: 'auto' }, height: 8, borderRadius: 5, bgcolor: 'action.hover', overflow: 'hidden' }} aria-hidden>
              <Box sx={{ height: '100%', width: `${Math.round((100 * row.n) / top)}%`, bgcolor: 'success.main', borderRadius: 5 }} />
            </Box>
            <Typography variant="body2" sx={{ fontWeight: 700, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{num(row.n)}</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'right' }}>{pct(row.rate)}</Typography>
          </Box>
        ))}
      </Box>
    </Section>
  )
}

function BySource({ rows, subscriptions }) {
  const columns = STEPS.filter(step=>step!=='paid')
  const counts = new Map(subscriptions?.map(({source,count})=>[source,count]))
  const named = new Set(rows.filter(r=>!r.rolledUp).map(r=>r.source))
  const other = (subscriptions||[]).reduce((n,r)=>n+(named.has(r.source)?0:r.count),0)
  return (
    <Section title="By source" detail="First visit attribution. New Pro counts active customer subscriptions started in this period. Staff, probes and complimentary grants are excluded. Own key counts a person adding an AI key.">
      <Typography variant="body2" sx={{mb:1}}>{subscriptions ? 'New active Pro subscriptions · '+num(subscriptions.reduce((n,r)=>n+r.count,0)) : 'Subscription counts unavailable'}</Typography>
      {rows.length > 0 && <Box sx={{mb:2.5}}>
        <Ranking title="Top sources" note="Up to six sources for the selected period"
          metrics={[[ 'signup','Signups' ],['visit','Visits'],['slate','Slates'],['return','Returns']]}
          rows={rows.map(row=>({label:row.source,...row.steps}))} />
      </Box>}
      <Box component="table" sx={{ ...tableSx, '& tr > :nth-child(2)': { textAlign: 'center', px: 1 } }} data-growth-sources="">
        <thead><tr><th scope="col">Source</th>{columns.map((s) => <th scope="col" key={s}>{SHORT[s]}</th>)}<th scope="col">New Pro</th><th scope="col">Own key</th><th scope="col">Visit to signup</th></tr></thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={columns.length + 4}>Nothing counted yet.</td></tr>}
          {rows.map((row) => (
            <tr key={row.source}>
              <th scope="row" style={{ fontWeight: 600, fontStyle: row.rolledUp ? 'italic' : 'normal' }}>{row.source}</th>
              {columns.map((s) => <td key={s}>{num(row.steps[s])}</td>)}
              <td>{subscriptions ? num(row.rolledUp ? other : counts.get(row.source)) : '–'}</td>
              <td>{num(row.paid.ownkey)}</td>
              <td>{pct(rate(row.steps.signup, row.steps.visit))}</td>
            </tr>
          ))}
        </tbody>
      </Box>
    </Section>
  )
}

function ByWeek({ rows }) {
  const [step, choose] = useState('signup')
  const measures = [['signup','Signups'],['visit','Visits'],['slate','Slates'],['share','Shares'],['return','Returns']]
  const unit = measures.find(([id])=>id === step)[1].toLowerCase()
  return (
    <Section title="By week" detail="Weeks start on Monday (UTC). A step counts in the week it happened.">
      <Box sx={{mb:2}}>
        <Timeline title="Weekly activity" note="The current week is still in progress." unit={unit}
          controls={<MetricSwitch label="Weekly measure" options={measures} value={step} onChange={choose} />}
          points={rows.map(r=>({label:weekLabel(r.week), detail:'Week of '+r.week, value:r.steps[step]}))} />
      </Box>
      <Box component="table" sx={tableSx} data-growth-weeks="">
        <thead><tr><th scope="col">Week of</th>{STEPS.map((s) => <th scope="col" key={s}>{SHORT[s]}</th>)}</tr></thead>
        <tbody>
          {[...rows].reverse().map((row) => (
            <tr key={row.week}><th scope="row" style={{ fontWeight: 600 }}>{weekLabel(row.week)}</th>{STEPS.map((s) => <td key={s}>{num(row.steps[s])}</td>)}</tr>
          ))}
        </tbody>
      </Box>
    </Section>
  )
}

function Paid({ totals, bySource, byWeek }) {
  const sources = bySource.filter((row) => PAID_KINDS.some((k) => row.paid[k]))
  return (
    <Section title="Plan, credit and key activity" detail="Historical first-use counts include internal accounts, complimentary access and personal AI keys. Use New Pro above for customer subscriptions. These counts cannot establish payment.">
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, 1fr)', sm: 'repeat(5, 1fr)' }, gap: 2, mb: 2 }} data-growth-paid="">
        <Box><Typography sx={{ fontSize: 26, fontWeight: 750 }}>{num(totals.steps.paid)}</Typography><Typography variant="body2" color="text.secondary">Accounts with activity</Typography></Box>
        {PAID_KINDS.map((k) => (
          <Box key={k}><Typography sx={{ fontSize: 26, fontWeight: 750 }}>{num(totals.paid[k])}</Typography><Typography variant="body2" color="text.secondary">{PAID_LABELS[k]}</Typography></Box>
        ))}
      </Box>
      <Box component="table" sx={tableSx}>
        <thead><tr><th scope="col">Source</th>{PAID_KINDS.map((k) => <th scope="col" key={k}>{PAID_LABELS[k]}</th>)}<th scope="col">Activity / signups</th></tr></thead>
        <tbody>
          {sources.length === 0 && <tr><td colSpan={PAID_KINDS.length + 2}>No activity counted yet.</td></tr>}
          {sources.map((row) => (
            <tr key={row.source}><th scope="row" style={{ fontWeight: 600 }}>{row.source}</th>{PAID_KINDS.map((k) => <td key={k}>{num(row.paid[k])}</td>)}<td>{pct(rate(row.steps.paid, row.steps.signup))}</td></tr>
          ))}
        </tbody>
      </Box>
      <Box component="table" sx={{ ...tableSx, mt: 2 }}>
        <thead><tr><th scope="col">Week of</th>{PAID_KINDS.map((k) => <th scope="col" key={k}>{PAID_LABELS[k]}</th>)}</tr></thead>
        <tbody>
          {[...byWeek].reverse().filter((row) => PAID_KINDS.some((k) => row.paid[k])).map((row) => (
            <tr key={row.week}><th scope="row" style={{ fontWeight: 600 }}>{weekLabel(row.week)}</th>{PAID_KINDS.map((k) => <td key={k}>{num(row.paid[k])}</td>)}</tr>
          ))}
        </tbody>
      </Box>
    </Section>
  )
}

function Onboarding({ report }) {
  if (!report) return null
  return <Section title="Onboarding preferences"
    detail={`${num(report.answered)} of ${num(report.signups)} tracked signups in this period have saved at least one answer. Answers are optional and can change in Profile. They don’t grant email permission.`}>
    <Box sx={{display:'grid',gridTemplateColumns:{xs:'1fr',md:'1fr 1fr'},gap:3}}>
      {[['Roles',report.roles],['First goals',report.goals]].map(([heading,rows])=>
        <Box key={heading}>
          <Typography variant="subtitle1" component="h3" fontWeight={700}>{heading}</Typography>
          {rows.length ? <Box component="table" sx={tableSx} aria-label={heading}>
            <tbody>{rows.map(r=><tr key={r.label}><th scope="row">{r.label}</th><td>{num(r.n)}</td></tr>)}</tbody>
          </Box> : <Typography variant="body2">No answers yet.</Typography>}
        </Box>)}
    </Box>
  </Section>
}

function TipSeries({ report, weeks }) {
  if (!report) return <Alert severity="warning">Email report unavailable.</Alert>
  const { groups, cards } = report
  const percent = (n, d) => d ? (100 * n / d).toFixed(1) + '%' : '–'
  const compare = (key) => {
    if (!groups.mail.mature || !groups.control.mature) return '–'
    const delta = groups.mail[key] / groups.mail.mature - groups.control[key] / groups.control.mature
    return (delta > 0 ? '+' : '') + (delta * 100).toFixed(1) + ' pp'
  }
  return <Section title={report.live ? 'Personalized email tips' : 'Personalized email tips · Paused'}
    detail={`Last ${Math.min(weeks * 7, 90)} days · ${num(report.enrolled)} enrolled · ${num(report.defaults)} default (including ${num(report.held)} awaiting permission) · ${num(report.enrolled - (report.defaults || 0))} explicit opt-ins (${num(report.signupOptIns)} at signup) · ${num(report.accepted)} accepted by mail server · ${num(report.pending)} unconfirmed · ${num(report.failed)} send errors · ${num(report.stopped)} unsubscribed`}>
    <Button href="/admin/email" variant="outlined" size="small" sx={{ mb: 2 }}>Email history and campaign settings</Button>
    {report.audience && <Box sx={{display:'grid',gridTemplateColumns:'repeat(auto-fit, minmax(min(100%, 320px),1fr))',gap:3,my:2}}>
      <Breakdown title="Enrollment status" note="Confirmed includes the comparison group. Delivery also requires a verified address." rows={[
        {label:'Confirmed', value:report.audience.confirmed},
        {label:'Awaiting permission', value:report.audience.waiting},
        {label:'Series ended', value:report.audience.ended},
        {label:'Stopped', value:report.audience.stopped},
      ]} />
      <Ranking title="Which demos get the first click?" rows={report.features || []}
        note="Choose a first click target or see how often each demo was included. Main buttons and the integration directory are excluded from clicks."
        metrics={[['first','Feature'],['demo','Demo'],['shown','Included']]}
        empty="No activity for this measure yet." />
    </Box>}
    {report.adoption?.some(f=>f.mail.eligible || f.control.eligible) && <>
      <Typography component="h3" variant="h6">From demo to saved work</Typography>
      <Box sx={{ overflowX:'auto' }}>
        <Box component="table" sx={{...tableSx,minWidth:0,'& tr > :is(th,td)':{whiteSpace:'normal',px:{xs:.3,sm:1}}}} aria-label="3D and design adoption by group">
          <thead><tr><th>Group</th><th>Eligible</th><th>Full week</th><th>Saved</th><th>Rate</th></tr></thead>
          {report.adoption.filter(f=>f.mail.eligible || f.control.eligible).map(f=>
            <tbody key={f.key}>
              <tr><th colSpan={5} scope="rowgroup">{f.label}</th></tr>
              {[['Email',f.mail],['No email',f.control]].map(([label,arm])=>
                <tr key={label}><th scope="row">{label}</th><td>{num(arm.eligible)}</td>
                  <td>{num(arm.mature)}</td><td>{num(arm.completed)}</td><td>{percent(arm.completed,arm.mature)}</td></tr>)}
            </tbody>)}
        </Box>
      </Box>
      <Typography variant="body2" color="text.secondary" sx={{my:1.5}}>
        Each group has seven days from the first time a demo qualifies. A new design page, a saved 3D change or a new 3D presentation step counts once per owner, including work done with an agent. Views alone don’t count. Later tips may also contribute.
        {report.adoption.some(f=>(f.mail.eligible || f.control.eligible) && Math.min(f.mail.mature,f.control.mature)<30) && ' Too few accounts to draw conclusions yet.'}
      </Typography>
    </>}
    <Box component="table" sx={tableSx} aria-label="Seven day email experiment">
      <thead><tr><th>First eligible tip</th><th>Accounts</th><th>Full 7 days</th><th>Edited</th><th>Shared</th><th>Decks</th><th>Course drafts</th><th>Infographics</th></tr></thead>
      <tbody>
        {[['Email', groups.mail], ['No email (20% target)', groups.control]].map(([label, g]) =>
          <tr key={label}><th scope="row">{label}</th><td>{num(g.assigned)}</td><td>{num(g.mature)}</td>
            {['edits', 'shares', 'decks', 'courses', 'graphics'].map(key =>
              <td key={key}>{num(g[key])} · {percent(g[key], g.mature)}</td>)}</tr>)}
        <tr><th scope="row">Difference</th><td /><td /><td>{compare('edits')}</td><td>{compare('shares')}</td><td>{compare('decks')}</td><td>{compare('courses')}</td><td>{compare('graphics')}</td></tr>
      </tbody>
    </Box>
    <Typography variant="body2" color="text.secondary" sx={{ my: 1.5 }}>
      Accounts with a full week since eligibility, including failed sends. Edits are meaningful changes by the owner. Course drafts must be playable and infographics must be saved.
      {Math.min(groups.mail.mature, groups.control.mature) < 30 && ' Small sample. Wait for more accounts before drawing conclusions.'}
    </Typography>
    {report.reminders && <>
      <Typography component="h3" variant="h6" sx={{ mt: 2 }}>Course reminders</Typography>
      <Box sx={{ overflowX: 'auto' }}>
        <Box component="table" sx={tableSx} aria-label="Course reminder outcomes">
          <thead><tr><th>After 72 hours away</th><th>Accounts</th><th>Full 7 days</th><th>Finished that course</th><th>Completion rate</th></tr></thead>
          <tbody>
            {[['Reminder accepted', report.reminders.mail], ['No tips sent', report.reminders.control]].map(([label, group]) =>
              <tr key={label}><th scope="row">{label}</th><td>{num(group.eligible)}</td><td>{num(group.mature)}</td>
                <td>{num(group.completed)}</td><td>{percent(group.completed, group.mature)}</td></tr>)}
          </tbody>
        </Box>
      </Box>
      <Typography variant="body2" color="text.secondary" sx={{ my: 1.5 }}>
        Each rate counts completions within seven days of the reminder or the equivalent time for the comparison group. Only accounts with a full week count. Earlier tips can also influence who returns.
        {Math.min(report.reminders.mail.mature, report.reminders.control.mature) < 30 && ' Small sample. Wait for more accounts before drawing conclusions.'}
      </Typography>
    </>}
    <Box component="table" sx={tableSx} aria-label="Email outcomes by tip">
      <thead><tr><th>Tip</th><th>Accepted</th><th>Est. opens</th><th>Clicks</th><th>Returns</th><th>Goal</th><th>Full 7 days</th><th>Reached goal</th></tr></thead>
      <tbody>{cards.map(c => <tr key={c.key}><th scope="row">{c.label}</th>
        {c.preview && !c.accepted && !c.failed ? <td colSpan={7}>Preview only</td> : <>
          <td>{num(c.accepted)}</td><td>{num(c.opens)}</td><td>{num(c.clicks)}</td><td>{num(c.returns)}</td><td>{c.goal}</td><td>{num(c.mature)}</td>
          <td>{num(c.goals)} · {percent(c.goals, c.mature)}</td></>}
      </tr>)}</tbody>
    </Box>
    <Typography variant="caption" color="text.secondary">
      Opens and clicks count once per email within seven days. Image proxies and link scanners can inflate both. Acceptance does not confirm delivery. A return is a signed-in recipient following the link within a week.
      Goals count once within seven days, even without a click. Finishing a course counts toward its reminder. Other goals count toward the latest tip.
    </Typography>
    <Typography variant="h6" sx={{mt:3}}>Feature combinations</Typography>
    <Typography variant="body2" sx={{mb:1}}>Ordered by week sent (UTC). Each row uses its lead feature’s goal. Compare similar audiences and positions in the series.</Typography>
    {!report.mixes?.length ? <Typography variant="body2">No accepted combinations yet.</Typography> :
      <Box sx={{overflow:'auto',maxHeight:420}}>
        <Box component="table" sx={tableSx} aria-label="Email combinations by week">
          <thead><tr><th>Week</th><th>Features in order</th><th>Audience</th><th>Sent</th><th>Est. opens</th><th>Clicks</th><th>Returns</th><th>Goals / mature</th><th>Opt-outs</th></tr></thead>
          <tbody>{report.mixes.map(m=><tr key={m.key}><td>{m.period}</td><th scope="row">{m.labels.join(' → ')}</th>
            <td>{m.context} · #{m.slot} · {m.mode} · v{m.revision}</td><td>{m.accepted}</td><td>{m.opens}</td><td>{m.clicks}</td><td>{m.returns}</td>
            <td>{m.goals} / {m.mature} · {percent(m.goals,m.mature)}</td><td>{m.stops}</td></tr>)}</tbody>
        </Box>
      </Box>}
    <Typography variant="h6" sx={{mt:3}}>Weekly ranking review</Typography>
    <Typography variant="body2" sx={{mb:1}}>Revision {report.revision || 0} · {report.reviewedAt ? 'Reviewed '+new Date(report.reviewedAt).toLocaleDateString() : 'Awaiting first review'} · Last 90 days. Only randomized first emails with a full week count here. Variants differ in the third feature. A preferred combination gets 75% of future matches, with the rest split evenly for comparison.</Typography>
    {!!report.decisions?.length && <Box sx={{overflow:'auto',maxHeight:340}}><Box component="table" sx={tableSx} aria-label="Email ranking decisions">
      <thead><tr><th>Audience and first two features</th><th>Third feature · goals / assigned</th><th>Decision</th></tr></thead>
      <tbody>{report.decisions.map((d,i)=><tr key={i}><th scope="row">{d.group} · {d.pair.join(' → ')}</th>
        <td>{d.arms.map(a=><div key={a.last}>{a.label} · {a.goals}/{a.n} · {a.stops} opt-outs · {a.failed} unconfirmed or failed</div>)}</td>
        <td>{d.reason}</td></tr>)}</tbody>
    </Box></Box>}
  </Section>
}

function Campaigns({ rows, activity }) {
  if (activity) return (
    <Section title="Campaigns" detail="Opens count visits from tagged links. Signups and other results go to the campaign that first brought someone to the app, even if they came back through another link.">
      <CampaignResults activity={activity} />
    </Section>
  )
  // During an update the previous server can still answer with its three-column summary.
  if (!rows.length) return null
  return (
    <Section title="Campaigns" detail="Links with utm_campaign, by source.">
      <Box component="table" sx={{ ...tableSx, minWidth: 420 }}>
        <thead><tr><th scope="col">Source / campaign</th><th scope="col">Tagged</th><th scope="col">Signup</th><th scope="col">Plan or key</th></tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={`${row.source}|${row.campaign}`}><th scope="row" style={{ fontWeight: 600 }}>{row.source} / {row.campaign}</th><td>{num(row.landing)}</td><td>{num(row.signup)}</td><td>{num(row.paid)}</td></tr>
          ))}
        </tbody>
      </Box>
    </Section>
  )
}

// The free agent allowance's side steps (server/metering/agent-allowance.mjs): accounts that asked the agent for
// free, and that used up a day's free requests, beside signups and payments. Once per account.
function FreeAgent({ totals, byWeek }) {
  const agent = totals.agent || {}
  return (
    <Section title="Free agent requests" detail="Each counted once per account: asked the agent within the free agent allowance, and used up a day's free requests. Beside the funnel, not part of its shares.">
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, 1fr)', sm: 'repeat(4, 1fr)' }, gap: 2, mb: 2 }} data-growth-agent="">
        {AGENT_STEPS.map((k) => (
          <Box key={k}><Typography sx={{ fontSize: 26, fontWeight: 750 }}>{num(agent[k])}</Typography><Typography variant="body2" color="text.secondary">{AGENT_STEP_LABELS[k]}</Typography></Box>
        ))}
        <Box><Typography sx={{ fontSize: 26, fontWeight: 750 }}>{pct(rate(totals.steps.signup, agent.agent))}</Typography><Typography variant="body2" color="text.secondary">Signups as a share of free askers</Typography></Box>
        <Box><Typography sx={{ fontSize: 26, fontWeight: 750 }}>{pct(rate(totals.steps.paid, agent['agent-limit']))}</Typography><Typography variant="body2" color="text.secondary">Plan, credit or key activity relative to accounts at their limit</Typography></Box>
      </Box>
      <Box component="table" sx={{ ...tableSx, minWidth: 420 }}>
        <thead><tr><th scope="col">Week of</th>{AGENT_STEPS.map((k) => <th scope="col" key={k}>{AGENT_STEP_LABELS[k]}</th>)}</tr></thead>
        <tbody>
          {[...byWeek].reverse().filter((row) => AGENT_STEPS.some((k) => row.agent?.[k])).map((row) => (
            <tr key={row.week}><th scope="row" style={{ fontWeight: 600 }}>{weekLabel(row.week)}</th>{AGENT_STEPS.map((k) => <td key={k}>{num(row.agent[k])}</td>)}</tr>
          ))}
        </tbody>
      </Box>
    </Section>
  )
}

// Agent starters (imports/api/common/agent-starters.mjs): accounts that saw them on a slate that opened filled, and
// that ran one, by week. Once per account.
function AgentStarters({ totals, byWeek }) {
  const starter = totals.starter || {}
  return (
    <Section title="Agent starters" detail="Each counted once per account: saw agent starters on a slate that opened filled (a library copy, an example), and ran one. Beside the funnel, not part of its shares.">
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, 1fr)', sm: 'repeat(3, 1fr)' }, gap: 2, mb: 2 }} data-growth-starters="">
        {STARTER_STEPS.map((k) => (
          <Box key={k}><Typography sx={{ fontSize: 26, fontWeight: 750 }}>{num(starter[k])}</Typography><Typography variant="body2" color="text.secondary">{STARTER_STEP_LABELS[k]}</Typography></Box>
        ))}
        <Box><Typography sx={{ fontSize: 26, fontWeight: 750 }}>{pct(rate(starter['starter-used'], starter['starter-shown']))}</Typography><Typography variant="body2" color="text.secondary">Ran one, as a share of those who saw them</Typography></Box>
      </Box>
      <Box component="table" sx={{ ...tableSx, minWidth: 420 }}>
        <thead><tr><th scope="col">Week of</th>{STARTER_STEPS.map((k) => <th scope="col" key={k}>{STARTER_STEP_LABELS[k]}</th>)}</tr></thead>
        <tbody>
          {[...byWeek].reverse().filter((row) => STARTER_STEPS.some((k) => row.starter?.[k])).map((row) => (
            <tr key={row.week}><th scope="row" style={{ fontWeight: 600 }}>{weekLabel(row.week)}</th>{STARTER_STEPS.map((k) => <td key={k}>{num(row.starter[k])}</td>)}</tr>
          ))}
        </tbody>
      </Box>
    </Section>
  )
}

// The paid funnel (W1.0): each moment where Slatebox offers the next step, by door. In the app: shown and clicked (by
// offer) on the page itself. Through an agent: a refusal an agent got over the API, exec or MCP (which may never reach a
// person), and the person opening one of the links it handed on. Converted (by offer: signed up, paid for Pro, topped up,
// added their own key, got Business within 30 days of last seeing it) counts either door. Once per account.
const sum = (counts) => Object.values(counts || {}).reduce((n, v) => n + (Number(v) || 0), 0)
const visuallyHidden = { position: 'absolute', width: '1px', height: '1px', p: 0, m: '-1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0 }
// a cell with nothing to say: "none" to a screen reader, a dash to the eye
const none = <td><span aria-hidden="true">–</span><Box component="span" sx={visuallyHidden}>none</Box></td>
function PaidPrompts({ totals, byWeek }) {
  const prompts = totals.prompts || {}
  return (
    <Section title="Next-step offers" detail="Where Slatebox offers the next step: when today's free agent requests run out (in a chat, or to an agent over the API or MCP), and the Business notice an owner or admin sees on single sign-on, SCIM, the activity log and Slatebox Live. Each counted once per account. In the app: shown and clicked on the page. Through an agent: refusals an agent got, and its links the person opened. Converted: signed up, paid or added their own key within 30 days of last seeing it.">
      <Box component="table" sx={{ ...tableSx, minWidth: 720 }} data-growth-prompts="" aria-label="Next-step offers by moment">
        <Box component="caption" sx={visuallyHidden}>Next-step offers by moment: shown and clicked in the app, shown and clicked through an agent, and converted.</Box>
        <thead><tr><th scope="col">Moment</th><th scope="col">Shown in the app</th><th scope="col">Clicked in the app</th><th scope="col">Click rate</th><th scope="col">Shown to an agent</th><th scope="col">Agent links opened</th><th scope="col">Converted</th><th scope="col">Conversion</th></tr></thead>
        <tbody>
          {PROMPT_MOMENTS.map((moment) => {
            const row = prompts[moment] || { shown: 0, clicked: {}, converted: {}, agentShown: 0, agentClicked: {} }
            const clicked = sum(row.clicked)
            const agentClicked = sum(row.agentClicked)
            const converted = sum(row.converted)
            const seen = (row.shown || 0) + (row.agentShown || 0)
            return (
              <React.Fragment key={moment}>
                <tr data-growth-prompt={moment}>
                  <th scope="row" style={{ fontWeight: 600 }}>{PROMPT_MOMENT_LABELS[moment]}</th>
                  <td>{num(row.shown)}</td><td>{num(clicked)}</td><td>{pct(rate(clicked, row.shown))}</td>
                  <td>{num(row.agentShown)}</td><td>{num(agentClicked)}</td>
                  <td>{num(converted)}</td><td>{pct(rate(converted, seen))}</td>
                </tr>
                {MOMENT_OFFERS[moment].filter((offer) => row.clicked?.[offer] || row.converted?.[offer] || row.agentClicked?.[offer]).map((offer) => (
                  <tr key={offer} data-growth-prompt-offer={`${moment}.${offer}`}>
                    <th scope="row" style={{ fontWeight: 400, paddingLeft: 16 }}>{PROMPT_OFFER_LABELS[offer]}</th>
                    {none}<td>{num(row.clicked?.[offer])}</td>{none}
                    {none}<td>{num(row.agentClicked?.[offer])}</td>
                    <td>{num(row.converted?.[offer])}</td>{none}
                  </tr>
                ))}
              </React.Fragment>
            )
          })}
        </tbody>
      </Box>
      <Box component="table" sx={{ ...tableSx, minWidth: 520, mt: 2 }} aria-label="Next-step offers by week">
        <Box component="caption" sx={visuallyHidden}>Next-step offers by week.</Box>
        <thead><tr><th scope="col">Week of</th><th scope="col">Shown in the app</th><th scope="col">Clicked in the app</th><th scope="col">Shown to an agent</th><th scope="col">Agent links opened</th><th scope="col">Converted</th></tr></thead>
        <tbody>
          {[...byWeek].reverse().filter((row) => row.prompt && (row.prompt.shown || row.prompt.clicked || row.prompt.converted || row.prompt.agentShown || row.prompt.agentClicked)).map((row) => (
            <tr key={row.week}><th scope="row" style={{ fontWeight: 600 }}>{weekLabel(row.week)}</th><td>{num(row.prompt.shown)}</td><td>{num(row.prompt.clicked)}</td><td>{num(row.prompt.agentShown)}</td><td>{num(row.prompt.agentClicked)}</td><td>{num(row.prompt.converted)}</td></tr>
          ))}
        </tbody>
      </Box>
    </Section>
  )
}

// "How did you hear about Slatebox?" (found-us.mjs): asked once right after an account is made, optional. Each answer
// once per account, under the source that first brought the browser: "An agent" under "direct" is an agent referral the
// beacon could not see (the agent's app sent no referrer).
function FoundUs({ totals, rows }) {
  const found = totals.foundUs || { choices: {}, agents: {} }
  const answered = FOUND_US_CHOICES.reduce((n, c) => n + (found.choices[c] || 0), 0)
  return (
    <Section title="How they heard about Slatebox" detail="Self-reported, asked once right after an account is made; optional. Each answer once per account, by the source that first brought the browser. 'An agent' under 'direct' is an agent referral that arrived without a referrer.">
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, 1fr)', sm: 'repeat(5, 1fr)' }, gap: 2, mb: 2 }} data-growth-found-us="">
        <Box><Typography sx={{ fontSize: 26, fontWeight: 750 }}>{num(answered)}</Typography><Typography variant="body2" color="text.secondary">Answered</Typography></Box>
        {FOUND_US_CHOICES.map((c) => (
          <Box key={c}><Typography sx={{ fontSize: 26, fontWeight: 750 }}>{num(found.choices[c])}</Typography><Typography variant="body2" color="text.secondary">{FOUND_US_LABELS[c]}</Typography></Box>
        ))}
      </Box>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }} data-growth-found-us-agents="">
        Which agent: {FOUND_US_AGENTS.map((a) => `${FOUND_US_AGENT_LABELS[a]} ${num(found.agents[a])}`).join(' · ')}
      </Typography>
      <Box component="table" sx={tableSx} data-growth-found-us-sources="">
        <thead><tr><th scope="col">Source</th>{FOUND_US_CHOICES.map((c) => <th scope="col" key={c}>{FOUND_US_LABELS[c]}</th>)}</tr></thead>
        <tbody>
          {(!rows || rows.length === 0) && <tr><td colSpan={FOUND_US_CHOICES.length + 1}>No answers yet.</td></tr>}
          {(rows || []).map((row) => (
            <tr key={row.source}><th scope="row" style={{ fontWeight: 600 }}>{row.source}</th>{FOUND_US_CHOICES.map((c) => <td key={c}>{num(row.choices[c])}</td>)}</tr>
          ))}
        </tbody>
      </Box>
    </Section>
  )
}

// Live (admin.growth live, server/growth/live-readout.mjs): opens of others' slates are NOT people joining live; joined
// live is a second person on the slate at the same time, once per slate
function Live({ live }) {
  const tile = (n, label, testid) => (
    <Box data-growth-live={testid}><Typography sx={{ fontSize: 26, fontWeight: 750 }}>{num(n)}</Typography><Typography variant="body2" color="text.secondary">{label}</Typography></Box>
  )
  return (
    <Section title="Live" detail="Opens of others’ slates count a shared or public slate opened by someone who does not own it, with nobody else needed. Joined live counts slates where a second person was on the slate at the same time as the first.">
      {[['today', 'Today'], ['week', 'Last 7 days']].map(([id, label]) => (
        <Box key={id} sx={{ mb: 1.5 }}>
          <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>{label}</Typography>
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', sm: 'repeat(4, minmax(0, 1fr))' } }}>
            {tile(live[id].joinedLive.slates, `Joined live (${num(live[id].joinedLive.member)} by a member, ${num(live[id].joinedLive.guest)} by a guest)`, `${id}-joined`)}
            {tile(live[id].opensOfOthers.opens, 'Opens of others’ slates', `${id}-opens`)}
            {tile(live[id].opensOfOthers.slates, 'Slates opened', `${id}-slates`)}
            {tile(live[id].opensOfOthers.people, 'People who opened them', `${id}-people`)}
          </Box>
        </Box>
      ))}
    </Section>
  )
}

export default function Growth() {
  const [weeks, setWeeks] = useState(12)
  const [result, setResult] = useState(null)
  const data = result?.data
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    let current = true
    const owner = Meteor.userId()
    setBusy(true)
    setError(null)
    const load = async () => {
      try {
        const answer = await Meteor.callAsync(CONSTANTS.methods.admin.growth, { weeks })
        if (current && owner && Meteor.userId() === owner) setResult({ weeks, data: answer })
      } catch (e) {
        if (!current) return
        setResult(null)
        setError(e.reason || e.message)
      } finally {
        if (current) setBusy(false)
      }
    }
    load()
    return () => { current = false }
  }, [weeks, refresh])

  return (
    <AppPage navigation={<AdminNavigation />} title="Growth"
      subtitle="See where people find Slatebox and what they do after signing up."
      actions={<Button variant="outlined" startIcon={<Refresh />} onClick={() => setRefresh(n => n + 1)} disabled={busy}>Refresh</Button>}>
      {error && <Alert severity="error">{error}</Alert>}
      {!error && !data && <Skeleton variant="rounded" height={240} />}
      {data && data.on === false && <Alert severity="info">The growth funnel runs only on Slatebox Cloud. Nothing is counted on this server.</Alert>}
      {data && data.on && (
        <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 2 }} data-testid="admin-growth">
          {data.visibility && <Visibility report={data.visibility} />}
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, alignItems: 'center', justifyContent: 'space-between', mt: data.visibility ? 1 : 0 }}>
            <Box sx={{ flex: '1 1 320px' }}>
              <Typography variant="h6" component="h2" sx={{ fontWeight: 750 }}>App activity{data.since && ` since ${weekLabel(data.since)}`}</Typography>
              <Typography variant="body2" color="text.secondary">
                First-party counts exclude browsers that send Do Not Track or Global Privacy Control.
              </Typography>
            </Box>
            <Select size="small" value={weeks} onChange={(e) => setWeeks(e.target.value)} inputProps={{ 'aria-label': 'How many weeks of app activity' }}>
              {[4, 12, 26, 52].map((n) => <MenuItem key={n} value={n}>Last {n} weeks</MenuItem>)}
            </Select>
          </Box>
          {weeks !== result.weeks && <Typography role="status" variant="body2">
            Loading {weeks} weeks. The figures below still cover {result.weeks} weeks.
          </Typography>}
          <Funnel totals={data.totals} />
          <Campaigns rows={data.campaigns} activity={data.campaignActivity} />
          <CourseActivity refresh={data} />
          <Onboarding report={data.onboarding} />
          <TipSeries report={data.emails} weeks={result.weeks} />
          {data.live && <Live live={data.live} />}
          <BySource subscriptions={data.subscriptions} rows={data.bySource} />
          <FoundUs totals={data.totals} rows={data.foundUsBySource} />
          <ByWeek rows={data.byWeek} />
          <FreeAgent totals={data.totals} byWeek={data.byWeek} />
          <AgentStarters totals={data.totals} byWeek={data.byWeek} />
          <PaidPrompts totals={data.totals} byWeek={data.byWeek} />
          <Paid totals={data.totals} bySource={data.bySource} byWeek={data.byWeek} />
          <Typography variant="caption" color="text.secondary">
            {STEPS.map((s) => `${SHORT[s]}: ${STEP_LABELS[s].toLowerCase()}`).join(' · ')}. Raw events are kept 90 days; the weekly counts hold no account ids.
          </Typography>
        </Box>
      )}
    </AppPage>
  )
}
