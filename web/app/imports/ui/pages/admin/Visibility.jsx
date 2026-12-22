import React from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'

const percent = (n, d) => d ? Math.round(1000 * n / d) / 10 + '%' : '—'
const ratio = (n, d) => d ? n + '/' + d : '—'
const date = day => new Date(day + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const tone = value => value == null ? 'Pending' : value ? 'Yes' : 'No'
const tableStyle = {
  width: '100%', borderCollapse: 'collapse', fontSize: 14, fontVariantNumeric: 'tabular-nums',
  '& th, & td': { p: 1, textAlign: 'right', whiteSpace: 'nowrap' },
  '& th': { color: 'text.secondary', fontWeight: 600 },
  '& tr > :first-of-type': { textAlign: 'left', pl: 0, whiteSpace: 'normal', minWidth: 120 },
  '& tbody tr': { borderTop: 1, borderColor: 'divider' },
  '& a': { color: 'inherit', textUnderlineOffset: '3px' },
}

function GridTable({ label, columns, rows }) {
  return (
    <Box sx={{ overflowX: 'auto', mb: 1 }} tabIndex={0} role="region" aria-label={label}>
      <Box component="table" sx={tableStyle} aria-label={label}>
        <thead><tr>{columns.map(c => <th key={c} scope="col">{c}</th>)}</tr></thead>
        <tbody>{rows.map((row, i) => <tr key={i}>{row.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
      </Box>
    </Box>
  )
}

function More({ title, children }) {
  return (
    <Box component="details" sx={{ borderTop: 1, borderColor: 'divider', py: 1.5,
      '& > summary': { fontWeight: 600, cursor: 'pointer' }, '&[open] > summary': { mb: 1 } }}>
      <summary>{title}</summary>{children}
    </Box>
  )
}

function Stat({ name, value, note }) {
  return <Box sx={{
    p: { xs: 1.25, sm: 1.75 }, borderRadius: '12px', bgcolor: 'action.hover',
    '@supports (grid-template-rows: subgrid)': { display: 'grid', gridRow: 'span 3', gridTemplateRows: 'subgrid', rowGap: 0 },
  }}>
    <Typography variant="body2" sx={{ fontWeight: 600, fontSize: { xs: 13, sm: 14 }, overflowWrap: 'anywhere' }}>{name}</Typography>
    <Typography component="div" sx={{ fontSize: { xs: 24, sm: 28 }, fontWeight: 750, letterSpacing: '-.035em', fontVariantNumeric: 'tabular-nums' }}>{value}</Typography>
    <Typography variant="caption" color="text.secondary">{note}</Typography>
  </Box>
}

function Cohort({ group, title }) {
  return <>
    <Typography component="h3" variant="subtitle2" sx={{ mt: 1 }}>{title} · {date(group.from)} – {date(group.to)}</Typography>
    {!group.complete ? <Typography variant="body2">Waiting for seven daily snapshots.</Typography> :
      <GridTable label={title} columns={['Source', 'Signups', 'First slate', 'Activated', 'Share', 'Invite', 'Return', 'Pro']}
        rows={group.rows.map(r => [r.label, r.n, r.slate, ratio(r.activated, r.n) + (r.n ? ' · ' + percent(r.activated, r.n) : ''), r.share, r.invite, r.return, r.paid_pro])} />}
  </>
}

export default function Visibility({ report }) {
  const { day, engines, recent, mature, questions, history, bots, registrations, aiRegistrations } = report
  const named = engines.reduce((n, r) => n + r.mentions, 0)
  const answered = engines.reduce((n, r) => n + r.n, 0)
  const expected = engines.reduce((n, r) => n + r.expected, 0)
  const chat = recent.rows.find(r => r.label === 'ChatGPT')
  const stale = Date.now() - Date.parse(day + 'T00:00:00Z') > 48 * 3600000
  return (
    <Box component="section" id="visibility" aria-labelledby="visibility-heading" sx={theme => ({
      p: { xs: 2, sm: 2.5 }, border: '1px solid #e1e3d6', borderRadius: '14px', bgcolor: '#fffef8', minWidth: 0,
      containerType: 'inline-size',
      ...theme.applyStyles('dark', { bgcolor: '#23362d', borderColor: '#3a5244' }),
    })}>
      <Typography variant="overline" color={stale ? 'warning.main' : 'text.secondary'}>
        {stale ? 'Update overdue' : 'Daily snapshot'} · {day} UTC · Fixed windows
      </Typography>
      <Typography id="visibility-heading" component="h2" variant="h5" sx={{ fontWeight: 700, fontSize: { xs: 20, sm: 24 } }}>AI discovery and activation</Typography>
      <Box sx={{
        display: 'grid', gap: 1, my: 2, gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
        '@container (max-width: 264px)': { gridTemplateColumns: 'minmax(0, 1fr)' },
        '@container (min-width: 744px)': { gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' },
      }}>
        <Stat name="Unbranded mentions" value={percent(named, answered)} note={named + ' of ' + answered + ' answers · 3 days'} />
        <Stat name="AI signups" value={ratio(aiRegistrations, registrations)} note="All registrations · 7 days" />
        <Stat name="ChatGPT activation" value={chat ? ratio(chat.activated, chat.n) : '—'} note="Tracked ChatGPT signups · 7 days" />
        <Stat name="ChatGPT to Pro" value={chat ? chat.paid_pro : '—'} note="First Pro upgrades in this group" />
      </Box>
      <Typography variant="body2" color="text.secondary">
        {answered} of {expected} unbranded questions answered across three engines that can search the web. Rates count
        answers only, never a question an engine did not answer. A mention can be neutral or negative.
        These are API samples. Referral counts come from the app.
      </Typography>
      <GridTable label="Unbranded discovery" columns={['Engine', 'Answered', 'Mentions', 'Citations', 'Mention rate']}
        rows={engines.map(r => [r.label, ratio(r.n, r.expected), r.mentions, r.citations, percent(r.mentions, r.n)])} />
      <More title="What happened after signup?">
        <Cohort group={recent} title="Latest signups · preliminary" />
        <Cohort group={mature} title="Full seven days observed" />
        <Typography variant="body2" color="text.secondary">Only tracked signups are included. Landing pages split the ChatGPT total. First actions count from signup day through day six UTC and can overlap. Activation means editing a slate by hand with at least three notes remaining, or changing a board’s cards. A referral alone cannot establish cause.</Typography>
      </More>
      <More title="Team questions · OpenAI">
        <Typography variant="body2" color="text.secondary">Separate from the main panel. Open a question to inspect the corresponding Slatebox page. Pending means no answer in the last three days.</Typography>
        <GridTable label="Team questions" columns={['Question', 'Sample', 'Named', 'Cited', 'Sources']}
          rows={questions.map(r => [<a href={'https://slatebox.com' + r.page} target="_blank" rel="noopener noreferrer">{r.q}</a>,
            r.date ? date(r.date) : '—', tone(r.mentioned), tone(r.cited), <Box sx={{ whiteSpace: 'normal', minWidth: 130, overflowWrap: 'anywhere' }}>{r.hosts.join(', ') || '—'}</Box>])} />
      </More>
      <More title="All benchmark questions">
        <Typography variant="body2" color="text.secondary">Each result shows whether the answer named Slatebox and whether it cited the site. Brand questions are excluded from the headline rate.</Typography>
        <GridTable label="Benchmark questions" columns={['Question', ...engines.map(e => e.label)]}
          rows={report.panel.map(r => [r.q, ...r.answers.map(a => !a ? 'Pending' : [a.mentioned && 'Named', a.cited && 'Cited'].filter(Boolean).join(' + ') || 'Neither')])} />
      </More>
      <More title="Trends and monitoring costs">
        <GridTable label="Daily totals" columns={['Day (UTC)', '3-day mentions', '3-day citations', 'App visits', 'AI visits', 'Signups', 'AI signups', 'Calls', 'Est. USD']}
          rows={history.map(r => [date(r.day), ratio(r.mentions, r.n), ratio(r.citations, r.n), r.visits ?? '—', r.aiVisits ?? '—', r.signups ?? '—', r.aiSignups ?? '—', r.calls ?? '—', r.cost == null ? '—' : '$' + r.cost.toFixed(2)])} />
        <Typography variant="subtitle2">Crawler requests · {date(recent.to)} UTC</Typography>
        {bots.length ? <GridTable label="Crawlers" columns={['Bot', 'Requests']} rows={bots.map(b => [b.name, b.total])} /> : 'No snapshot available.'}
      </More>
    </Box>
  )
}
