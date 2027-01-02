// My courses (/courses/mine, owner 2026-12-05): one page for a person's courses, a member's or a guest's. Continue (the
// courses in progress as the "Continue where you left off" cards, newest first), Completed (the certificate, when it
// lapses, Retake), Made by me (published and drafts, with their share state and Edit), Find courses (search the public
// catalog: library and community courses, all free) and Create a course (the course builder conversation). One read,
// courses.myCourses, the action exec, MCP (get_my_courses), the API and the CLI call; the search is courses.catalog,
// the /courses page's own query. The words are imports/api/common/learn/my-courses.mjs.
import React, { useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { Link } from '../router'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import InputAdornment from '@mui/material/InputAdornment'
import Skeleton from '@mui/material/Skeleton'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import AutoAwesome from '@mui/icons-material/AutoAwesome'
import SearchIcon from '@mui/icons-material/Search'
import WorkspacePremiumOutlined from '@mui/icons-material/WorkspacePremiumOutlined'
import AppPage, { PAGE_SPACE } from '../common/AppPage'
import { useSaveYourWork } from '../components/AccountMenu'
import { ContinueCards } from '../components/learn/ContinueCourses'
import CourseCard from '../components/learn/catalog/CourseCard'
import EarnedBadges from '../components/learn/catalog/EarnedBadges'
import BadgeShare from '../components/learn/BadgeShare'
import coursesApi from '../../api/client/courses'
import { continueEntries } from '../../api/common/learn/course-continue.mjs'
import {
  CATALOG_PATH, CREATE_HINT, CREATE_LABEL, CREATE_PATH, EMPTY, FREE_LINE, GUEST_ACTION, GUEST_LINE, MY_COURSES_LINE, MY_COURSES_TITLE, renewalLine,
} from '../../api/common/learn/my-courses.mjs'
import { plainColor } from '../../api/common/svg-values.mjs'

const GRID = { display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', md: 'repeat(3, minmax(0, 1fr))' } }
const ROWS = { display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' } }
const day = (iso) => (iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '')

function Section({ id, title, count = null, action = null, children }) {
  return (
    <Box component="section" aria-labelledby={`my-courses-${id}`} data-my-courses-section={id} sx={{ mb: PAGE_SPACE.section + 1 }}>
      <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1.5, mb: 1.5, flexWrap: 'wrap' }}>
        <Typography id={`my-courses-${id}`} component="h2" variant="h6" sx={{ fontWeight: 700 }}>
          {title}{count ? <Box component="span" sx={{ color: 'text.secondary', fontWeight: 500 }}>{` · ${count}`}</Box> : null}
        </Typography>
        <Box sx={{ flex: 1 }} />
        {action}
      </Box>
      {children}
    </Box>
  )
}

function Empty({ id, children, action = null }) {
  return (
    <Box data-my-courses-empty={id} sx={{ p: 2.5, border: '1px dashed', borderColor: 'divider', borderRadius: 3, display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap' }}>
      <Typography color="text.secondary" sx={{ flex: '1 1 280px' }}>{children}</Typography>
      {action}
    </Box>
  )
}

function RowCard({ children, ...props }) {
  // eslint-disable-next-line react/jsx-props-no-spreading
  return <Box {...props} sx={{ p: 2, border: '1px solid', borderColor: 'divider', borderRadius: 3, bgcolor: 'background.paper', display: 'grid', gap: 1, minWidth: 0 }}>{children}</Box>
}

function CompletedRow({ row }) {
  const cert = row.certificate
  const renew = renewalLine(cert)
  return (
    <RowCard data-my-courses-completed={row.slug || row.projectId || row.title}>
      <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'center', minWidth: 0 }}>
        <Box aria-hidden="true" sx={{ width: 36, height: 36, borderRadius: '50%', flexShrink: 0, display: 'grid', placeItems: 'center', bgcolor: plainColor(cert?.badge?.color, 'success.main'), color: '#fff' }}>
          <WorkspacePremiumOutlined fontSize="small" />
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontWeight: 700, overflowWrap: 'anywhere' }}>{row.title}</Typography>
          <Typography variant="body2" color="text.secondary">
            {[row.completedAt && `Finished ${day(row.completedAt)}`, cert?.badge?.name && `Badge: ${cert.badge.name}`].filter(Boolean).join(' · ')}
          </Typography>
          {renew && <Typography variant="body2" data-my-courses-renew="" color={cert?.expired ? 'warning.main' : 'text.secondary'}>{renew}</Typography>}
        </Box>
      </Box>
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
        {cert?.verifyUrl && <Button size="small" variant="outlined" component="a" href={cert.verifyUrl} target="_blank" rel="noopener" data-my-courses-certificate="">Certificate</Button>}
        {row.retake && <Button size="small" component={Link} to={row.retake} data-my-courses-retake="">Retake</Button>}
        {row.url && <Button size="small" component={Link} to={row.url}>Course page</Button>}
      </Box>
      {cert?.verifyUrl && <BadgeShare cert={cert} title={row.title} />}
    </RowCard>
  )
}

function MadeRow({ row }) {
  const TONES = { public: 'success', checking: 'warning', unpublished: 'warning' }
  const tone = TONES[row.state] || 'default'
  return (
    <RowCard data-my-courses-made={row.itemId || row.draftId} data-my-courses-made-state={row.state}>
      <Box sx={{ minWidth: 0 }}>
        <Typography sx={{ fontWeight: 700, overflowWrap: 'anywhere' }}>{row.title}</Typography>
        <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap', mt: 0.5 }}>
          <Chip size="small" color={tone} variant={row.kind === 'draft' ? 'outlined' : 'filled'} label={row.status} data-my-courses-status="" />
          {row.kind === 'published' && row.rating?.count ? <Typography variant="caption" color="text.secondary">{`${row.rating.average} of 5 (${row.rating.count})`}</Typography> : null}
          {row.updatedAt && <Typography variant="caption" color="text.secondary">{`${row.kind === 'draft' ? 'Started' : 'Published'} ${day(row.updatedAt)}`}</Typography>}
        </Box>
      </Box>
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
        {row.edit && <Button size="small" variant="outlined" component={Link} to={row.edit} data-my-courses-edit="">{row.kind === 'draft' && row.stage !== 'ready' ? 'Keep building' : 'Edit'}</Button>}
        {row.url && <Button size="small" component={Link} to={row.url} data-my-courses-open="">{row.visibility === 'unlisted' ? 'Open (share the link)' : 'Open'}</Button>}
      </Box>
    </RowCard>
  )
}

export default function MyCourses() {
  const userId = useTracker(() => Meteor.userId(), [])
  const guest = useTracker(() => Boolean(Meteor.user()?.isAnonymous), [])
  const saveYourWork = useSaveYourWork()
  const [view, setView] = useState(null)
  const [error, setError] = useState(null)
  const [query, setQuery] = useState('')
  const [found, setFound] = useState(null) // courses.catalog for the words typed
  const typing = useRef(null)

  useEffect(() => { document.title = `${MY_COURSES_TITLE} · Slatebox` }, [])
  useEffect(() => {
    if (!userId) return undefined
    let live = true
    Meteor.callAsync('courses.myCourses', { findLimit: 6 }).then((out) => { if (live) setView(out) }, (err) => { if (live) setError(err?.reason || 'Your courses could not be loaded. Try again shortly.') })
    return () => { live = false }
  }, [userId])

  const onType = (value) => {
    setQuery(value)
    clearTimeout(typing.current)
    const q = value.trim().slice(0, 100)
    if (!q) { setFound(null); return }
    typing.current = setTimeout(() => {
      coursesApi.catalog({ q, limit: 12 }).then((out) => setFound({ q, ...out }), () => setFound({ q, courses: [], total: 0 }))
    }, 300)
  }
  useEffect(() => () => clearTimeout(typing.current), [])

  const create = (
    <Box sx={{ display: 'grid', justifyItems: { xs: 'start', sm: 'end' }, gap: 0.5 }}>
      <Button component={Link} to={CREATE_PATH} variant="contained" color="primary" disableElevation startIcon={<AutoAwesome />} sx={{ borderRadius: 6, fontWeight: 700 }} data-my-courses-create="">{CREATE_LABEL}</Button>
      <Typography variant="caption" color="text.secondary" data-my-courses-create-hint="">{CREATE_HINT}</Typography>
      <Button component={Link} to="/library/ransomware-tabletop?tabletops=1" size="small">Run a team tabletop</Button>
    </Box>
  )

  const entries = view ? continueEntries(view.continue, { limit: 50 }) : []
  // a search skips the courses already started, finished or made, as the first read's find does
  const mine = new Set(view ? [...view.continue, ...view.completed, ...view.made].flatMap((c) => [c.itemId, c.slug]).filter(Boolean) : [])
  const findCourses = found ? (found.courses || []).filter((c) => !mine.has(c.id) && !mine.has(c.slug)) : view?.find?.courses || []
  let searchStatus = ''
  if (found) searchStatus = findCourses.length ? `${findCourses.length} ${findCourses.length === 1 ? 'course' : 'courses'} found` : EMPTY.search(found.q)

  return (
    <AppPage title={MY_COURSES_TITLE} subtitle={MY_COURSES_LINE} actions={create} data-my-courses-page="">
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {guest && (
        <Alert severity="info" data-my-courses-guest="" sx={{ mb: PAGE_SPACE.section, alignItems: 'center' }}
          action={<Button color="inherit" size="small" variant="outlined" onClick={() => saveYourWork({ returnAfterSave: true })}>{GUEST_ACTION}</Button>}>
          {view?.guest?.message || GUEST_LINE}
        </Alert>
      )}

      {!view && !error && (
        <Box aria-busy="true" aria-label="Loading your courses" sx={{ display: 'grid', gap: 2 }}>
          <Skeleton variant="rounded" height={110} />
          <Skeleton variant="rounded" height={110} />
        </Box>
      )}

      {view && (
        <>
          <Section id="continue" title="Continue where you left off" count={entries.length || null}>
            {entries.length
              ? <ContinueCards entries={entries} surface="my-courses" compact heading={null} />
              : <Empty id="continue" action={<Button component="a" href="#my-courses-find" size="small">Find a course</Button>}>{EMPTY.continue}</Empty>}
          </Section>

          {!guest && view.completed.some((row) => row.certificate) && <EarnedBadges />}

          <Section id="completed" title="Completed" count={view.completed.length || null}>
            {view.completed.length
              ? <Box sx={ROWS}>{view.completed.map((row) => <CompletedRow key={row.slug || row.projectId || row.title} row={row} />)}</Box>
              : <Empty id="completed">{EMPTY.completed}</Empty>}
          </Section>

          <Section id="made" title="Made by me" count={view.made.length || null}>
            {view.made.length
              ? <Box sx={ROWS}>{view.made.map((row) => <MadeRow key={row.itemId || row.draftId} row={row} />)}</Box>
              : <Empty id="made" action={<Button component={Link} to={CREATE_PATH} size="small" variant="outlined" startIcon={<AutoAwesome />}>{CREATE_LABEL}</Button>}>{EMPTY.made}</Empty>}
          </Section>

          <Section id="find" title="Find courses" action={<Button component={Link} to={CATALOG_PATH} size="small" data-my-courses-browse="">Browse all courses</Button>}>
            <Box sx={{ display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap', mb: 2 }}>
              <TextField size="small" placeholder="Search courses" value={query} onChange={(e) => onType(e.target.value)}
                InputProps={{
                  startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment>,
                  inputProps: { 'aria-label': 'Search courses', maxLength: 100, 'data-my-courses-search': '' },
                }}
                sx={{ width: { xs: '100%', sm: 320 } }} />
              <Typography variant="body2" color="text.secondary" data-my-courses-free="">{FREE_LINE}</Typography>
            </Box>
            <Typography role="status" data-my-courses-search-status="" sx={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>
              {searchStatus}
            </Typography>
            {findCourses.length
              ? <Box sx={GRID}>{findCourses.map((course) => <CourseCard key={course.id} course={course} free />)}</Box>
              : <Empty id="find" action={<Button component={Link} to={CREATE_PATH} size="small" variant="outlined">{CREATE_LABEL}</Button>}>{found ? EMPTY.search(found.q) : EMPTY.find}</Empty>}
          </Section>
        </>
      )}
    </AppPage>
  )
}
