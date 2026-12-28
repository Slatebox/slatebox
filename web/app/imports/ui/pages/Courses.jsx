import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from '../router'
import AppPage from '../common/AppPage'
import Box from '@mui/material/Box'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import TextField from '@mui/material/TextField'
import InputAdornment from '@mui/material/InputAdornment'
import Button from '@mui/material/Button'
import Alert from '@mui/material/Alert'
import Skeleton from '@mui/material/Skeleton'
import SearchIcon from '@mui/icons-material/Search'
import coursesApi from '../../api/client/courses'
import CourseCard from '../components/learn/catalog/CourseCard'
import Shelf from '../components/learn/catalog/Shelf'
import TopicChips from '../components/learn/catalog/TopicChips'
import ContinueLearning from '../components/learn/catalog/ContinueLearning'
import BadgesEarned from '../components/learn/catalog/BadgesEarned'
import {
  DOC_TITLE, EMPTY_ALL, PAGE_LINE, PAGE_TITLE, SEARCH_LABEL, catalogInput, catalogQuery, countLine, emptyFiltered, filteredHeading, isFiltered, readCatalogQuery, shelvesWithoutRepeats,
} from '../components/learn/catalog/catalogCopy.mjs'
import { markPageDrawn } from '../../api/client/page-drawn.mjs'
import useInTurns from '../common/useInTurns'

const GRID = { display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', md: 'repeat(3, minmax(0, 1fr))', xl: 'repeat(4, minmax(0, 1fr))' } }

/**
 * /courses: the public course catalog (Slatebox Learn, public courses), signed out too. Your own Continue learning and
 * Badges earned first (signed in or a guest), then the topic chips and search, then the shelves: Staff picks, Trending,
 * New, Quick hits and one per topic. A topic, a shelf's "See all" or words show one grid instead. The address keeps the
 * filters (?topic=&shelf=&q=). Not indexed: slatebox.com/courses/ is the page search engines list.
 */
export default function Courses() {
  const location = useLocation()
  const navigate = useNavigate()
  const filters = readCatalogQuery(location.search)
  const filtered = isFiltered(filters)
  const [query, setQuery] = useState(filters.q)
  const [home, setHome] = useState(null) // courses.shelves
  const [list, setList] = useState(null) // courses.catalog for the filters
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)
  const key = catalogQuery(filters)
  // the server's list of courses (its words in the HTML) gives way once the shelves or a list are here (page-drawn.mjs)
  const shown = Boolean(home || list || error)
  useEffect(() => { if (shown) markPageDrawn() }, [shown])
  useEffect(() => { document.title = DOC_TITLE }, [])
  // the first screen's shelves (or cards of a list) at once, the rest a few a task (api/client/in-turns.mjs)
  const shelves = useMemo(() => shelvesWithoutRepeats(home?.shelves), [home])
  const shelvesShown = useInTurns(shelves.length, 'shelves', { first: 2, step: 1 })
  const cardsShown = useInTurns(list?.courses?.length ?? 0, key)

  const setFilters = useCallback((next) => {
    navigate({ search: catalogQuery({ ...filters, ...next }) }, { replace: false })
  }, [navigate, key]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let gone = false
    coursesApi.shelves().then((out) => { if (!gone) setHome(out) }, (err) => { if (!gone) setError(err?.reason || 'The courses could not be loaded. Try again shortly.') })
    return () => { gone = true }
  }, [])

  useEffect(() => {
    if (!filtered) { setList(null); return undefined }
    let gone = false
    setLoading(true)
    coursesApi.catalog(catalogInput(filters)).then((out) => { if (!gone) { setList(out); setError(null) } }, (err) => { if (!gone) setError(err?.reason || 'The courses could not be loaded. Try again shortly.') })
      .finally(() => { if (!gone) setLoading(false) })
    return () => { gone = true }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  // words typed in the search box go into the address after a short pause
  const typing = useRef(null)
  useEffect(() => { setQuery(filters.q) }, [filters.q])
  const onType = (value) => {
    setQuery(value)
    clearTimeout(typing.current)
    typing.current = setTimeout(() => setFilters({ q: value.trim().slice(0, 100), shelf: null }), 350)
  }
  useEffect(() => () => clearTimeout(typing.current), [])

  async function more() {
    setLoading(true)
    try {
      const out = await coursesApi.catalog(catalogInput(filters, list.next))
      setList((had) => ({ ...out, courses: [...had.courses, ...out.courses] }))
    } catch (err) {
      setError(err?.reason || 'More could not be loaded.')
    } finally { setLoading(false) }
  }

  const showAll = () => { setQuery(''); setFilters({ topic: null, shelf: null, q: '' }) }

  return (
    <AppPage title={PAGE_TITLE} subtitle={<Box component="span" sx={{ display: 'block', maxWidth: 720 }}>{PAGE_LINE}</Box>}>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {!filtered && home && (
        <>
          <ContinueLearning entries={home.continue || []} />
          <BadgesEarned badges={home.badges || []} />
          {home.total > 0 && <Button variant="outlined" sx={{ mb: 2 }} onClick={() => navigate('/library/ransomware-tabletop?tabletops=1')}>Explore 10 team tabletops for SOC 2</Button>}
        </>
      )}

      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ mb: 3, alignItems: { md: 'center' } }}>
        <TopicChips topics={home?.topics || []} value={filters.topic} onChange={(topic) => setFilters({ topic, shelf: null })} />
        <TextField
          size="small"
          placeholder={SEARCH_LABEL}
          value={query}
          onChange={(e) => onType(e.target.value)}
          inputProps={{ 'aria-label': SEARCH_LABEL, maxLength: 100 }}
          InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> }}
          sx={{ width: { xs: '100%', md: 280 } }}
        />
      </Stack>

      {!filtered && !home && !error && (
        <Box sx={{ display: 'flex', gap: 2, overflow: 'hidden' }} aria-busy="true" aria-label="Loading courses">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} variant="rounded" width={280} height={300} sx={{ flexShrink: 0 }} />)}
        </Box>
      )}

      {!filtered && home && home.total === 0 && (
        <Box sx={{ py: 6, textAlign: 'center' }} data-courses-empty="">
          <Typography variant="h6">{EMPTY_ALL}</Typography>
        </Box>
      )}

      {!filtered && home && shelves.slice(0, shelvesShown).map((shelf) => (
        <Shelf key={shelf.id} id={shelf.id} title={shelf.title} line={shelf.line} courses={shelf.courses} onSeeAll={() => setFilters({ shelf: shelf.id, topic: null, q: '' })} />
      ))}

      {filtered && (
        <Box component="section" aria-labelledby="courses-filtered" aria-busy={loading}>
          <Box sx={{ display: 'flex', alignItems: 'flex-end', gap: 2, mb: 2 }}>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="h5" component="h2" id="courses-filtered" sx={{ fontSize: '1.3rem' }}>{filteredHeading(filters)}</Typography>
              {list && <Typography variant="body2" color="text.secondary" data-courses-count="">{countLine(list.total)}</Typography>}
            </Box>
            <Button size="small" onClick={showAll} data-courses-show-all="">All courses</Button>
          </Box>
          {list && list.total === 0 && (
            <Box sx={{ py: 6, textAlign: 'center' }} data-courses-empty="">
              <Typography variant="h6">{emptyFiltered(filters)}</Typography>
            </Box>
          )}
          <Box sx={GRID}>
            {(list?.courses || []).slice(0, cardsShown).map((course) => <CourseCard key={course.id} course={course} />)}
          </Box>
          {list?.next && (
            <Box sx={{ textAlign: 'center', mt: 3 }}>
              <Button variant="outlined" onClick={more} disabled={loading}>Show more</Button>
            </Box>
          )}
        </Box>
      )}
    </AppPage>
  )
}
