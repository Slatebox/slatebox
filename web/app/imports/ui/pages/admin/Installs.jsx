// Admin › Installs (/admin/installs), Slatebox Cloud only: how self-hosted Slatebox is picked up,
// from the counts npm and GitHub publish for anyone (server/installs/installs-core.mjs, read by
// admin.installs for administrators only). Downloads, not people: a download can be a mirror, a
// cache or a CI run, and nothing here names anyone.
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { Link as RouterLink } from '../../router'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Skeleton from '@mui/material/Skeleton'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import Refresh from '@mui/icons-material/Refresh'
import AppPage from '../../common/AppPage'
import CONSTANTS from '../../../api/common/constants'
import { ADMIN_SECTIONS, CLOUD_SECTIONS, INSTALLS_SECTION } from '../../../api/common/server-admin.mjs'
import { growthOn } from '../../../api/common/growth.mjs'
import { METHOD_LABELS, SIZE_LABELS } from './registration-view.mjs'

const cardSx = (theme) => ({
  bgcolor: '#fffef8', border: '1px solid #e1e3d6', borderRadius: '14px', p: { xs: 2, sm: 2.5 }, minWidth: 0,
  ...theme.applyStyles('dark', { bgcolor: '#23362d', borderColor: '#3a5244' }),
})
const tableSx = {
  width: '100%', borderCollapse: 'collapse', minWidth: 420,
  '& th, & td': { py: 0.75, px: 1, textAlign: 'right', fontSize: 14, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' },
  '& tr > :first-child': { textAlign: 'left', pl: 0 },
  '& thead th': { color: 'text.secondary', fontWeight: 600 },
  '& tbody tr': { borderTop: '1px solid', borderColor: 'divider' },
}
const num = (n) => (n === null || n === undefined ? '–' : (Number(n) || 0).toLocaleString('en-US'))
const dayLabel = (day) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const when = (d) => (d ? new Date(d).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }) : '–')

/** The change against the same span just before, in words: "+1,204 on the 7 days before". */
function change(nowN, before, span) {
  if (before === null || before === undefined) return `no ${span} before to compare`
  const d = (Number(nowN) || 0) - (Number(before) || 0)
  return `${d >= 0 ? '+' : '−'}${num(Math.abs(d))} on the ${span} before`
}

function Section({ title, detail = null, children, id }) {
  return (
    <Box component="section" sx={cardSx} data-installs-card={id}>
      <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 700 }}>{title}</Typography>
      {detail && <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>{detail}</Typography>}
      <Box sx={{ overflowX: 'auto' }}>{children}</Box>
    </Box>
  )
}

function Stat({ value = null, label, note = null }) {
  return (
    <Box>
      <Typography sx={{ fontSize: 26, fontWeight: 750, fontVariantNumeric: 'tabular-nums' }}>{num(value)}</Typography>
      <Typography variant="body2">{label}</Typography>
      {note && <Typography variant="caption" color="text.secondary">{note}</Typography>}
    </Box>
  )
}

// One package's downloads a day: thin bars on one axis, a tooltip on each day, the numbers also in words.
function DailyBars({ daily, name }) {
  const top = Math.max(1, ...daily.map((d) => d.downloads))
  const H = 96
  const step = 8
  const width = Math.max(1, daily.length) * step
  const total = daily.reduce((a, d) => a + d.downloads, 0)
  return (
    <Box>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}>
        <Typography variant="caption" color="text.secondary">Downloads a day, last {daily.length} days (peak {num(top)})</Typography>
        <Typography variant="caption" color="text.secondary">{num(total)} in all</Typography>
      </Box>
      <Box component="svg" viewBox={`0 0 ${width} ${H}`} preserveAspectRatio="none" sx={{ width: '100%', height: H, display: 'block', color: 'primary.main' }}
        role="img" aria-label={`${name}: ${num(total)} downloads over ${daily.length} days, at most ${num(top)} in a day`} data-installs-chart={name}>
        <line x1="0" x2={width} y1={H - 0.5} y2={H - 0.5} stroke="currentColor" strokeOpacity="0.25" strokeWidth="1" />
        {daily.map((d, i) => {
          const h = d.downloads ? Math.max(2, Math.round(((H - 2) * d.downloads) / top)) : 0
          return (
            <Tooltip key={d.day} title={`${dayLabel(d.day)}: ${num(d.downloads)}`} placement="top" disableInteractive>
              <g>
                {/* the hit area is the whole column, taller than the bar */}
                <rect x={i * step} y="0" width={step} height={H} fill="transparent" />
                {h > 0 && <rect x={i * step + 1} y={H - h} width={step - 2} height={h} rx="1.5" fill="currentColor" />}
              </g>
            </Tooltip>
          )
        })}
      </Box>
      <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
        <Typography variant="caption" color="text.secondary">{daily[0] ? dayLabel(daily[0].day) : ''}</Typography>
        <Typography variant="caption" color="text.secondary">{daily.length ? dayLabel(daily[daily.length - 1].day) : ''}</Typography>
      </Box>
    </Box>
  )
}

const PACKAGE_WORDS = {
  slatebox: 'The slatebox command: npx slatebox install, update and the rest',
  'slatebox-mcp': 'The Slatebox MCP server agents connect through',
}

function NpmPackage({ p }) {
  return (
    <Section id={`npm-${p.package}`} title={`npm: ${p.package}`} detail={PACKAGE_WORDS[p.package] || null}>
      {p.error && <Alert severity="warning" variant="outlined" sx={{ mb: 1.5 }}>npm did not answer this time ({p.error}).{p.stale ? ' These are the last counts it gave.' : ''}</Alert>}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, 1fr)', sm: 'repeat(3, 1fr)' }, gap: 2, mb: 2 }} data-installs-npm={p.package}>
        <Stat value={p.lastDay} label={p.rangeEnd ? `On ${dayLabel(p.rangeEnd)}` : 'Last day'} />
        <Stat value={p.lastWeek} label="Last 7 days" note={change(p.lastWeek, p.prevWeek, '7 days')} />
        <Stat value={p.lastMonth} label="Last 30 days" note={change(p.lastMonth, p.prevMonth, '30 days')} />
      </Box>
      {p.daily.length > 0 && <DailyBars daily={p.daily} name={p.package} />}
      {p.versions.length > 0 && (
        <Box component="table" sx={{ ...tableSx, mt: 2 }}>
          <thead><tr><th scope="col">Version</th><th scope="col">Downloads, last 7 days</th></tr></thead>
          <tbody>{p.versions.map((v) => <tr key={v.version}><th scope="row" style={{ fontWeight: 600 }}>{v.version}</th><td>{num(v.downloads)}</td></tr>)}</tbody>
        </Box>
      )}
    </Section>
  )
}

function Releases({ github, weekAgoDay = null }) {
  const since = weekAgoDay ? `since ${dayLabel(weekAgoDay)}` : null
  return (
    <Section id="github" title="Self-hosted servers (GitHub releases)"
      detail="Every install and every update reads the release manifest of the version it moves to, and every update check reads the update feed. These are GitHub's download counts for those files: downloads, not distinct servers.">
      {github.error && <Alert severity="warning" variant="outlined" sx={{ mb: 1.5 }}>GitHub did not answer this time ({github.error}).{github.stale ? ' These are the last counts it gave.' : ''}</Alert>}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, 1fr)', sm: 'repeat(3, 1fr)' }, gap: 2, mb: 2 }} data-installs-github="">
        <Stat value={github.manifestTotal} label="Installs and updates (manifest reads)" note={since ? `${num(github.manifestWeek)} ${since}` : 'the change shows after a week of history'} />
        <Stat value={github.feedChecks} label="Update checks (feed reads)" note={since ? `${num(github.feedChecksWeek)} ${since}` : 'the change shows after a week of history'} />
        <Stat value={github.releases.length} label="Server releases" />
      </Box>
      <Box component="table" sx={tableSx} data-installs-releases="">
        <thead><tr><th scope="col">Version</th><th scope="col">Released</th><th scope="col">Manifest reads</th>{since && <th scope="col">{`New ${since}`}</th>}<th scope="col">Other downloads</th></tr></thead>
        <tbody>
          {github.releases.length === 0 && <tr><td colSpan={5}>No releases counted yet.</td></tr>}
          {github.releases.map((r) => (
            <tr key={r.tag}>
              <th scope="row" style={{ fontWeight: 600 }}>{r.tag}</th>
              <td>{r.publishedAt ? dayLabel(r.publishedAt.slice(0, 10)) : '–'}</td>
              <td>{num(r.manifest)}</td>
              {since && <td>{num(r.manifestWeek)}</td>}
              <td>{num(r.installers)}</td>
            </tr>
          ))}
        </tbody>
      </Box>
    </Section>
  )
}

function History({ rows }) {
  if (rows.length < 2) return null
  return (
    <Section id="history" title="By day" detail="What the counts were at each day's refresh. GitHub's are running totals; npm's is that day's last 7 days.">
      <Box component="table" sx={tableSx}>
        <thead><tr><th scope="col">Day</th><th scope="col">npm slatebox, 7 days</th><th scope="col">npm slatebox-mcp, 7 days</th><th scope="col">Manifest reads</th><th scope="col">Update checks</th></tr></thead>
        <tbody>
          {[...rows].reverse().map((r) => (
            <tr key={r.day}><th scope="row" style={{ fontWeight: 600 }}>{dayLabel(r.day)}</th><td>{num(r.npmWeek?.slatebox)}</td><td>{num(r.npmWeek?.['slatebox-mcp'])}</td><td>{num(r.manifestTotal)}</td><td>{num(r.feedChecks)}</td></tr>
          ))}
        </tbody>
      </Box>
    </Section>
  )
}

function Tally({ title, rows, labels = null }) {
  return (
    <Box component="table" sx={{ ...tableSx, minWidth: 0 }}>
      <thead><tr><th scope="col">{title}</th><th scope="col">Installs</th></tr></thead>
      <tbody>
        {rows.length === 0 && <tr><td colSpan={2}>None yet.</td></tr>}
        {rows.map((r) => <tr key={r.value}><th scope="row" style={{ fontWeight: 600 }}>{labels?.[r.value] || r.value}</th><td>{num(r.count)}</td></tr>)}
      </tbody>
    </Box>
  )
}

const PING_METHODS = Object.freeze({ npx: 'npx slatebox install', docker: 'docker run', compose: 'docker compose' })

// The anonymous install count (server/installs/pings-core.mjs): counts only, never a row.
function InstallCount() {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  useEffect(() => { Meteor.callAsync(CONSTANTS.methods.admin.installPings).then(setData, (e) => setError(e.reason || e.message)) }, [])
  const steps = (rows) => (rows?.length ? rows.map((r) => `${r.value} ${num(r.count)}`).join(', ') : 'none')
  return (
    <Section id="install-count" title="Install count (anonymous)"
      detail={`Installs that did not turn it off (--no-telemetry, SLATEBOX_TELEMETRY=0, DO_NOT_TRACK=1, or Admin › Registration on their server) say when an install starts, finishes or is upgraded, and a running server says so once a week. A random id per install, never a name, email or IP address; each ping is deleted after ${data?.retentionDays || 180} days.`}>
      {error && <Alert severity="error" sx={{ mb: 1.5 }}>{error}</Alert>}
      {!error && !data && <Skeleton variant="rounded" height={120} />}
      {data && data.on === false && <Typography variant="body2" color="text.secondary">The install count is kept on Slatebox Cloud only.</Typography>}
      {data && data.on && (
        <Box data-installs-pings="">
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, 1fr)', sm: 'repeat(6, 1fr)' }, gap: 2, mb: 2 }}>
            <Stat value={data.week.active} label="Servers seen in 7 days" note="Distinct anonymous IDs, including local installs" />
            <Stat value={data.week.previewed ?? 0} label="Plans shown, 7 days" note={`${num(data.today.previewed ?? 0)} today`} />
            <Stat value={data.week.started} label="Installs started, 7 days" note={`${num(data.today.started)} today`} />
            <Stat value={data.week.completed} label="Finished, 7 days" note={`${num(data.today.completed)} today`} />
            <Stat value={data.week.failed} label="Failed, 7 days" note={`${num(data.today.failed)} today`} />
            <Stat value={data.week.upgrades} label="Upgrades, 7 days" note={`${num(data.week.upgradeFailed)} failed`} />
          </Box>
          <Typography variant="body2" sx={{ mb: 1.5 }}>{`Failed at, 7 days: ${steps(data.week.failedSteps)}`}</Typography>
          <Typography variant="body2" sx={{ mb: 1.5 }}>{`Why, 7 days: ${steps(data.week.failedReasons || [])}`}</Typography>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(4, 1fr)' }, gap: 2 }}>
            <Tally title="Installed with" rows={data.byMethod} labels={PING_METHODS} />
            <Tally title="Version running" rows={data.byVersion} />
            <Tally title="People" rows={data.bySeats} />
            <Tally title="Country" rows={data.byCountry} />
          </Box>
        </Box>
      )}
    </Section>
  )
}

function SharedHostnames() {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  useEffect(() => { Meteor.callAsync(CONSTANTS.methods.admin.installHostnames).then(setData, (e) => setError(e.reason || e.message)) }, [])
  if (error) return <Alert severity="error">{error}</Alert>
  if (!data?.on) return null
  return (
    <Section id="shared-hostnames" title="Self-hosted addresses"
      detail="Team addresses are names we provide under slatebox.team. Servers can also run locally or use their own domains. Anonymous weekly reports contain no hostname, so these counts may overlap and cannot be added together.">
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 2, mb: 2 }}>
        <Stat value={data.activeTeams} label="Active team addresses" note="Current slatebox.team claims" />
        <Stat value={data.count} label="Voluntary hostname reports" note="Retained for up to 180 days. A report does not establish ownership or current activity." />
      </Box>
      {data.count > 0 && (
        <Box component="table" sx={tableSx}>
          <caption>Private to Slatebox administrators. Showing the latest {data.rows.length} reports.</caption>
          <thead><tr><th scope="col">Shared hostname</th><th scope="col">Reported</th></tr></thead>
          <tbody>{data.rows.map((r, i) => <tr key={i}><td>{r.hostname}</td><td>{when(r.at)}</td></tr>)}</tbody>
        </Box>
      )}
    </Section>
  )
}

// The installs whose owners chose to register at the end of npx slatebox install (opt-in only).
function Registrations() {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(null)
  const load = async () => {
    try {
      setData(await Meteor.callAsync(CONSTANTS.methods.admin.installRegistrations))
      setError(null)
    } catch (e) {
      setError(e.reason || e.message)
    }
  }
  useEffect(() => { load() }, [])
  const remove = async (row) => {
    // eslint-disable-next-line no-alert
    if (!window.confirm(`Delete the registration of ${row.email}? Slatebox keeps no copy.`)) return
    setBusy(row.installId)
    try {
      await Meteor.callAsync(CONSTANTS.methods.admin.removeInstallRegistration, row.installId)
      await load()
    } catch (e) {
      setError(e.reason || e.message)
    } finally {
      setBusy(null)
    }
  }
  return (
    <Section id="registrations" title="Registered installs"
      detail={`People who chose to register at the end of npx slatebox install. Nobody else sends an email or name. Each one can remove theirs (slatebox register --off, Admin › Registration on their server, or the link in any email). A registration with no contact for ${data?.retentionDays ? Math.round(data.retentionDays / 365) : 2} years is deleted. Counts and the list are confirmed addresses only: an address not confirmed within a week is deleted.`}>
      {error && <Alert severity="error" sx={{ mb: 1.5 }}>{error}</Alert>}
      {!error && !data && <Skeleton variant="rounded" height={120} />}
      {data && data.on === false && <Typography variant="body2" color="text.secondary">Registrations are kept on Slatebox Cloud only.</Typography>}
      {data && data.on && (
        <Box data-installs-registrations="">
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, 1fr)', sm: 'repeat(4, 1fr)' }, gap: 2, mb: 2 }}>
            <Stat value={data.total} label="Registered" />
            <Stat value={data.last7} label="New, last 7 days" />
            <Stat value={data.last30} label="New, last 30 days" />
            <Stat value={data.withCompany} label="Gave a company" />
          </Box>
          {data.unconfirmed > 0 && <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1.5 }}>{`${num(data.unconfirmed)} more waiting for their owner to confirm the email.`}</Typography>}
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(4, 1fr)' }, gap: 2, mb: 2 }}>
            <Tally title="Installed with" rows={data.byMethod} labels={METHOD_LABELS} />
            <Tally title="Size" rows={data.byTeamSize} labels={SIZE_LABELS} />
            <Tally title="Installer version" rows={data.byVersion} />
            <Tally title="Computer" rows={data.byOs} />
          </Box>
          <Box component="table" sx={tableSx} data-installs-registration-rows="">
            <thead><tr><th scope="col">Email</th><th scope="col">Company</th><th scope="col">Version</th><th scope="col">Installed with</th><th scope="col">Computer</th><th scope="col">Size</th><th scope="col">Registered</th><th scope="col">Last contact</th><th scope="col"><span style={{ position: 'absolute', left: -9999 }}>Remove</span></th></tr></thead>
            <tbody>
              {data.rows.length === 0 && <tr><td colSpan={9}>No registrations yet.</td></tr>}
              {data.rows.map((r) => (
                <tr key={r.installId} data-registration-row={r.installId}>
                  <th scope="row" style={{ fontWeight: 600 }}>{r.email}</th>
                  <td>{r.company || '–'}</td>
                  <td>{r.version}</td>
                  <td>{METHOD_LABELS[r.method] || r.method}</td>
                  <td>{`${r.os} ${r.arch}`}</td>
                  <td>{SIZE_LABELS[r.teamSize] || r.teamSize}</td>
                  <td>{when(r.createdAt)}</td>
                  <td>{when(r.lastSeenAt)}</td>
                  <td><Button size="small" color="error" onClick={() => remove(r)} disabled={busy === r.installId}>Remove</Button></td>
                </tr>
              ))}
            </tbody>
          </Box>
          {data.total > data.shown && <Typography variant="caption" color="text.secondary">{`Showing the newest ${num(data.shown)} of ${num(data.total)}.`}</Typography>}
        </Box>
      )}
    </Section>
  )
}

export default function Installs() {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [revision, setRevision] = useState(0)

  const load = async () => {
    setBusy(true)
    try {
      setData(await Meteor.callAsync(CONSTANTS.methods.admin.installs))
      setError(null)
    } catch (e) {
      setError(e.reason || e.message)
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => { load() }, [])

  const sections = [...ADMIN_SECTIONS, ...(growthOn(Meteor.settings) ? CLOUD_SECTIONS : []), INSTALLS_SECTION]
  return (
    <AppPage title="Installs" subtitle="How self-hosted Slatebox is picked up: the anonymous install count, the installs whose owners chose to register, and the download counts npm and GitHub publish for anyone.">
      <Box component="nav" aria-label="Admin sections" sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mb: 3 }} data-admin-sections="">
        {sections.map((section) => (
          <Button key={section.id} component={RouterLink} to={section.to} size="small" disableElevation
            variant={section.id === 'installs' ? 'contained' : 'outlined'} aria-current={section.id === 'installs' ? 'page' : undefined}>
            {section.id === 'overview' ? 'Overview' : section.title}
          </Button>
        ))}
      </Box>
      <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', mb: 2, flexWrap: 'wrap' }}>
        <Button size="small" startIcon={<Refresh />} onClick={() => { setRevision(n => n + 1); load() }} disabled={busy}>Reload</Button>
        {data?.fetchedAt && <Typography variant="body2" color="text.secondary">Counted {when(data.fetchedAt)}. Counts refresh at most every 6 hours.</Typography>}
      </Box>
      <Box sx={{ mb: 2 }}><InstallCount key={revision} /></Box>
      <Box sx={{ mb: 2 }}><SharedHostnames key={revision} /></Box>
      <Box sx={{ mb: 2 }}><Registrations /></Box>
      {error && <Alert severity="error">{error}</Alert>}
      {!error && !data && <Skeleton variant="rounded" height={240} />}
      {data && data.on === false && <Alert severity="info">Install counts are read on Slatebox Cloud only. Nothing is fetched on this server.</Alert>}
      {data && data.on && !data.github && <Alert severity="info">No counts yet. npm or GitHub did not answer; the next try is within the hour.</Alert>}
      {data && data.on && data.github && (
        <Box sx={{ display: 'grid', gap: 2 }} data-testid="admin-installs">
          <Releases github={data.github} weekAgoDay={data.weekAgoDay} />
          {data.npm.map((p) => <NpmPackage key={p.package} p={p} />)}
          <Section id="ghcr" title="Container image pulls (ghcr.io)">
            <Typography variant="body2" color="text.secondary" data-installs-ghcr="">Not available. {data.ghcr.reason}</Typography>
          </Section>
          <History rows={data.history} />
          <Typography variant="caption" color="text.secondary">
            A download is not an install: package mirrors, caches and CI runs count too, and one server can read a manifest more than once. Read the trend, not the exact number.
          </Typography>
        </Box>
      )}
    </AppPage>
  )
}
