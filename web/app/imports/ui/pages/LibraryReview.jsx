import React from 'react'
import { ChartPanel, Breakdown } from './admin/AdminCharts'
import { groupCounts } from './admin/admin-charts.mjs'
import { useNavigate, Link as RouterLink } from '../router'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Tab from '@mui/material/Tab'
import Typography from '@mui/material/Typography'
import Alert from '@mui/material/Alert'
import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogActions from '@mui/material/DialogActions'
import TextField from '@mui/material/TextField'
import AdminTabs from './admin/AdminTabs'
import { FinePrint, SPACE } from '../common/AccountLayout'
import AppPage from '../common/AppPage'
import { lazyInside } from '../common/guarded'
import AdminNavigation from './admin/AdminNavigation'
import LibraryPreview from '../components/library/LibraryPreview'
import LibrarySyncCard from '../components/library/packages/LibrarySyncCard'
import libraryApi from '../../api/client/library'
import { INTEGRATION_AUTH_LABELS, categoryLabel } from '../../api/common/library-model.mjs'
import { KindTitle, QUEUE_TABS, kindFiltersFor, waitedFor } from '../components/library/libraryCopy.mjs'
import CourseModerationBar from '../components/learn/coursePage/CourseModerationBar'
import LibraryDemand from './admin/LibraryDemand'
import slateReportsApi from '../../api/client/slateReports'
import { FEATURE_DONE } from '../components/learn/coursePage/courseModeration.mjs'

// Demand: each item's views, plays, completes, copies and shares, 14 days (admin/LibraryDemand.jsx)
const DEMAND_TAB = 'demand'
// Reported slates (server/slate-reports): shown once the setting is on, or while something from when it was on is kept
const SLATES_TAB = 'slates'
const ReportedSlates = lazyInside(() => import('./admin/ReportedSlates'))
ReportedSlates.what = 'Reported slates'

// The tabs that list what is published at once: public courses, presentations and infographics (owner 2026-12-06).
const COURSE_TABS = ['reported', 'catalog_review', 'auto_published']

// The review queue (administrators only: /admin/library). Smart components, slates, recipes and integrations wait here
// until approved: open one to review it on a canvas of its own (an integration on its own page, where Slatebox checks
// its server), refine it with the agent, then approve and publish it, ask for changes, or turn it down. Courses,
// presentations and infographics are published at once and listed under Reported, Catalog requests and New: index,
// staff-pick, hide or restore them; one link only in review is listed or kept link only (a deck or infographic can be
// opened and refined with the agent first, from Waiting).
/** A suggested integration's tile in the queue: its host and how it signs in, in place of a canvas still. */
function IntegrationTile({ item }) {
  const fields = item.pendingIntegration || item.integration || {}
  return (
    <Box data-testid="queue-integration" sx={{ height: 110, borderRadius: 1, border: 1, borderColor: 'divider', bgcolor: 'background.default', p: 1.25, display: 'grid', alignContent: 'center', gap: 0.5, overflow: 'hidden' }}>
      <Typography variant="overline" sx={{ lineHeight: 1.3 }}>MCP server</Typography>
      <Typography variant="body2" sx={{ fontWeight: 650, overflowWrap: 'anywhere' }}>{fields.host}</Typography>
      <Typography variant="caption" color="text.secondary">{INTEGRATION_AUTH_LABELS[fields.auth] || 'No sign-in'}{item.preview?.tools ? ` · ${item.preview.tools} tools` : ''}</Typography>
    </Box>
  )
}

export default function LibraryReview() {
  const navigate = useNavigate()
  const [tab, setTab] = React.useState(() => (new URLSearchParams(window.location.search).get('tab') === SLATES_TAB ? SLATES_TAB : 'waiting'))
  const [slates, setSlates] = React.useState(null)
  const [decided, setDecided] = React.useState(0)
  React.useEffect(() => {
    let live = true
    slateReportsApi.waiting().then((now) => { if (live) setSlates(now) }).catch(() => {})
    return () => { live = false }
  }, [tab, decided])
  const slatesTab = Boolean(slates?.on || slates?.any) || tab === SLATES_TAB
  const [kind, setKind] = React.useState('')
  const [migrated, setMigrated] = React.useState(false)
  const [answer, setAnswer] = React.useState(null)
  const [problem, setProblem] = React.useState('')
  const [busy, setBusy] = React.useState(null)
  const [unpublishing, setUnpublishing] = React.useState(null)
  const [reason, setReason] = React.useState('')
  const [refresh, setRefresh] = React.useState(0)
  const [notice, setNotice] = React.useState('')
  // Whether this server takes integrations, as the last queue answer said (kept while the next one loads).
  const [knownIntegrations, setKnownIntegrations] = React.useState(false)
  React.useEffect(() => { if (typeof answer?.integrations === 'boolean') setKnownIntegrations(answer.integrations) }, [answer])

  React.useEffect(() => {
    // Demand is its own table (admin/LibraryDemand.jsx), not a queue
    if (tab === DEMAND_TAB) return undefined
    if (tab === SLATES_TAB) return undefined
    let live = true
    setAnswer(null)
    setProblem('')
    setNotice('')
    libraryApi.review.queue({ status: tab, ...(kind && { kind }), ...(migrated && { source: 'migration' }) })
      .then((next) => { if (live) setAnswer(next) })
      .catch((error) => { if (live) { setAnswer({ items: [], total: 0 }); setProblem(error?.reason || 'The queue could not be read.') } })
    return () => { live = false }
  }, [tab, kind, migrated, refresh])

  const [ownItem, setOwnItem] = React.useState(null)
  async function open(item, { selfReview = false } = {}) {
    setBusy(item.id)
    setProblem('')
    setOwnItem(null)
    try {
      const opened = await libraryApi.review.open({ itemId: item.id, ...(selfReview && { selfReview: true }) })
      navigate(opened.reviewShareId ? `/canvas/${opened.reviewShareId}` : `/admin/library/review/${item.id}`)
    } catch (error) {
      // Your own submission: another administrator reviews it, unless you are the only one.
      if (error?.error === 'self_review' && !selfReview) setOwnItem(item)
      setProblem(error?.reason || 'It could not be opened for review.')
      setBusy(null)
    }
  }

  // "Approve all shown" for the moved community slates: each is opened and approved on its own,
  // so each writes its own approval in its thread.
  async function approveAll() {
    const rows = answer?.items || []
    setBusy('all')
    setProblem('')
    let done = 0
    for (const item of rows) {
      try {
        await libraryApi.review.open({ itemId: item.id })
        await libraryApi.review.approve({ itemId: item.id, message: 'Approved with the other slates moved from Community slates.' })
        done += 1
      } catch (error) {
        setProblem(`${item.title}: ${error?.reason || 'not approved'}`)
      }
    }
    setBusy(null)
    setProblem((now) => now || `${done} approved.`)
    setRefresh((n) => n + 1)
  }

  async function unpublish() {
    if (!unpublishing || !reason.trim()) return
    setBusy(unpublishing.id)
    try {
      await libraryApi.review.unpublish({ itemId: unpublishing.id, message: reason.trim() })
      setUnpublishing(null)
      setReason('')
      setRefresh((n) => n + 1)
    } catch (error) {
      setProblem(error?.reason || 'It could not be taken out.')
    } finally {
      setBusy(null)
    }
  }

  // A published course, presentation or infographic (library.review.feature): index, staff pick, stop indexing, mark as
  // checked, hide, restore, list or keep link only.
  async function feature(item, action) {
    setBusy(item.id)
    setProblem('')
    try {
      await libraryApi.review.feature({ itemId: item.id, action })
      setRefresh((n) => n + 1)
      setNotice(`${item.title}: ${FEATURE_DONE[action]}`)
    } catch (error) {
      setProblem(error?.reason || 'That did not work. Try again.')
    } finally {
      setBusy(null)
    }
  }

  const items = answer?.items || []
  const courseTab = COURSE_TABS.includes(tab)
  return (
    <AppPage navigation={<AdminNavigation />} title="Library review"
      subtitle="Courses, presentations and infographics are public at once and stay out of search until you index them. Smart components, slates, recipes and integrations wait for your approval.">
      {/* a self-hosted server: the one switch for everything the library fetches from app.slatebox.com */}
      <LibrarySyncCard />
      <AdminTabs value={tab} onChange={(_event, next) => setTab(next)} aria-label="Queue">
        {QUEUE_TABS.map((entry) => <Tab key={entry.id} value={entry.id} label={entry.label} data-testid={`queue-tab-${entry.id}`} />)}
        {slatesTab && <Tab value={SLATES_TAB} label={slates?.waiting ? `Reported slates (${slates.waiting})` : 'Reported slates'} data-testid="queue-tab-slates" />}
        <Tab value={DEMAND_TAB} label="Demand" data-testid="queue-tab-demand" />
      </AdminTabs>
      {tab === SLATES_TAB ? <React.Suspense fallback={null}><ReportedSlates onDecided={() => setDecided((n) => n + 1)} /></React.Suspense> : tab === DEMAND_TAB ? <LibraryDemand /> : <>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, mt: SPACE.group }} role="group" aria-label="Kind">
        {kindFiltersFor({ integrations: answer?.integrations ?? knownIntegrations, infographics: Boolean(answer?.infographics) }).map((entry) => (
          <Chip key={entry.id || 'all'} label={entry.label} clickable color={kind === entry.id ? 'primary' : 'default'}
            variant={kind === entry.id ? 'filled' : 'outlined'} onClick={() => setKind(entry.id)} aria-pressed={kind === entry.id} />
        ))}
        <Chip label="From Community slates" clickable color={migrated ? 'secondary' : 'default'} variant={migrated ? 'filled' : 'outlined'}
          onClick={() => setMigrated((now) => !now)} aria-pressed={migrated} />
      </Box>
      {items.length > 0 && <ChartPanel sx={{ mt:2 }}><Breakdown title="Items by type"
        note={`${items.length} shown${answer.total > items.length ? ' of '+answer.total : ''} in this view`}
        rows={groupCounts(items,item=>KindTitle(item.kind))} /></ChartPanel>}
      {migrated && tab === 'waiting' && items.length > 0 && (
        <Box sx={{ mt: SPACE.text }}>
          <Button variant="outlined" onClick={approveAll} disabled={busy !== null}>Approve all shown ({items.length})</Button>
        </Box>
      )}
      {notice && <Alert severity="success" sx={{ mt: SPACE.text }} role="status" onClose={() => setNotice('')}>{notice}</Alert>}
      {problem && <Alert severity={/approved\.$/.test(problem) ? 'success' : 'error'} sx={{ mt: SPACE.text }} role="status"
        action={ownItem && <Button color="inherit" size="small" onClick={() => open(ownItem, { selfReview: true })} data-testid="self-review-open">Review it myself</Button>}>{problem}</Alert>}
      <Box component="ul" data-testid="queue-list" sx={{ listStyle: 'none', p: 0, m: 0, mt: SPACE.block, display: 'grid', gap: SPACE.group }}>
        {answer === null && <Typography component="li" color="text.secondary">Loading…</Typography>}
        {answer && items.length === 0 && <Typography component="li" color="text.secondary">{courseTab ? (tab === 'reported' ? 'Nothing is reported.' : tab === 'catalog_review' ? 'Nothing is waiting for the catalog.' : 'Nothing new.') : 'Nothing here.'}</Typography>}
        {items.map((item) => (
          <Box component="li" key={item.id} data-testid="queue-row"
            sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '160px 1fr' }, gap: SPACE.group, p: SPACE.text, border: 1, borderColor: 'divider', borderRadius: 1 }}>
            {item.kind === 'integration' ? <IntegrationTile item={item} /> : <LibraryPreview itemId={item.id} title={item.title} height={110} />}
            <Box sx={{ minWidth: 0, display: 'grid', gap: SPACE.hair, alignContent: 'start' }}>
              <Typography variant="subtitle1" sx={{ fontWeight: 650, overflowWrap: 'anywhere' }}>{item.pendingMeta?.title || item.title}</Typography>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, alignItems: 'center' }}>
                <Chip size="small" label={KindTitle(item.kind)} />
                {item.category && <Chip size="small" variant="outlined" label={categoryLabel(item.category)} />}
                {item.isUpdate && <Chip size="small" color="info" label="Update to a published item" />}
                {item.migrated && <Chip size="small" variant="outlined" label="From Community slates" />}
              </Box>
              <Typography variant="body2" color="text.secondary">
                {item.authorName}{item.waitingMs !== undefined && tab !== 'published' ? ` · waiting ${waitedFor(item.waitingMs)}` : ''}
                {item.provenance?.branchedFrom ? ` · branched from ${item.provenance.branchedFrom.title}` : ''}
                {item.provenance?.forkedFrom ? ` · based on ${item.provenance.forkedFrom.title}` : ''}
              </Typography>
              <Typography variant="body2">{item.pendingMeta?.summary || item.summary}</Typography>
              {item.moderation && (courseTab || item.listing?.catalog === 'in_review') && <CourseModerationBar item={item} busy={busy !== null} onFeature={(action) => feature(item, action)} />}
              {item.lastMessage && (
                <FinePrint>{item.lastMessage.by === 'reviewer' ? 'You' : 'Author'}: {item.lastMessage.text}</FinePrint>
              )}
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, pt: SPACE.hair }}>
                {['waiting', 'in_review'].includes(tab) && (
                  <Button variant="contained" size="small" onClick={() => open(item)} disabled={busy !== null} data-testid="queue-open">
                    {item.reviewStatus === 'in_review' || item.status === 'in_review' ? 'Continue the review' : 'Open for review'}
                  </Button>
                )}
                {courseTab && <Button size="small" component={RouterLink} to={`/library/${item.slug}`}>{item.kind === 'course' ? 'See the course' : 'See it'}</Button>}
                {tab === 'published' && <>
                  {item.kind === 'integration'
                    ? <Button size="small" component={RouterLink} to="/integrations?tab=browse">See it in Connect an integration</Button>
                    : <Button size="small" component={RouterLink} to={`/library/${item.slug}`}>See it in the library</Button>}
                  <Button size="small" color="error" onClick={() => setUnpublishing(item)} disabled={busy !== null}>Unpublish</Button>
                </>}
              </Box>
            </Box>
          </Box>
        ))}
      </Box>
      </>}
      <Dialog open={Boolean(unpublishing)} onClose={() => setUnpublishing(null)} fullWidth maxWidth="xs">
        <DialogTitle>Take “{unpublishing?.title}” out of the library?</DialogTitle>
        <DialogContent>
          <Typography variant="body2" sx={{ mb: 2 }}>Copies people already made stay theirs. The author is told why.</Typography>
          <TextField label="Why" value={reason} onChange={(event) => setReason(event.target.value)} multiline minRows={2} fullWidth autoFocus />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setUnpublishing(null)}>Keep it</Button>
          <Button color="error" variant="contained" onClick={unpublish} disabled={!reason.trim() || busy !== null}>Unpublish</Button>
        </DialogActions>
      </Dialog>
    </AppPage>
  )
}
