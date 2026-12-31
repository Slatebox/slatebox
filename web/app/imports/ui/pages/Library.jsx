import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Link as RouterLink, useLocation, useNavigate } from '../router'
import { Meteor } from 'meteor/meteor'
import AppPage from '../common/AppPage'
import { selfHostedServer } from '../../api/common/server-admin.mjs'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import Tabs from '@mui/material/Tabs'
import useMediaQuery from '@mui/material/useMediaQuery'
import Tab from '@mui/material/Tab'
import Chip from '@mui/material/Chip'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import InputAdornment from '@mui/material/InputAdornment'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Button from '@mui/material/Button'
import Alert from '@mui/material/Alert'
import Snackbar from '@mui/material/Snackbar'
import SearchIcon from '@mui/icons-material/Search'
import libraryApi from '../../api/client/library'
import LibraryCard from '../components/library/gallery/LibraryCard'
import AddToProjectDialog, { useEditableProjects } from '../components/projects/AddToProjectDialog'
import { canAddToProject } from '../../api/common/project-items.mjs'
import ForYou from '../components/personal/ForYou'
import usePhoneView from '../common/usePhoneView'
import EnterpriseSlot from '../common/EnterpriseSlot'
import { INFOGRAPHICS_HIDDEN, infographicsHere, infographicsHiddenHere } from '../../api/common/infographics/flag.mjs'
import { BOARDS_ONLY } from '../../api/common/library-model.mjs'
import { DESIGNS_TAB, FORMAT_CHIP, categoryChipsFor, chipAriaLabel, countLine, emptyCategory, emptyTabText, facetScope, galleryQuery, kindTabsFor, libraryLead, listInput, readGalleryQuery, LIBRARY_DOC_TITLE, SORTS, tabsShown } from '../components/library/gallery/galleryCopy.mjs'
import ContinueCourses from '../components/learn/ContinueCourses'
import { QuickRunCards, useFeaturedQuickRuns } from '../components/learn/QuickRuns'
import { markPageDrawn } from '../../api/client/page-drawn.mjs'
import useInTurns from '../common/useInTurns'
import { lazy } from '../common/guarded'

// the finished pages of the design studio: fetched when their tab is opened
const ReadyPages = lazy(() => import('../components/library/gallery/ReadyPages'))
ReadyPages.what = 'The finished pages'

/**
 * The shared library (library spec §7.1), open to everyone, signed in or not: the smart components, slates and
 * presentations people have published, and the ones Slatebox ships. Filter by kind and category, search, sort by new
 * or most used; each card's picture is the item drawn by the one renderer. The filters live in the URL, so a filtered
 * list can be shared and Back returns to it.
 */
export default function Library() {
  const location = useLocation()
  const navigate = useNavigate()
  const filters = readGalleryQuery(location.search)
  // Building a component makes a slate: not on a phone (phoneView.mjs).
  const phoneView = usePhoneView()
  // the kind tabs scroll under md (their scroll buttons from the first paint, see the Tabs below)
  const tabsScroll = useMediaQuery((theme) => theme.breakpoints.down('md'), { noSsr: true })
  const [query, setQuery] = useState(filters.q)
  const [stats, setStats] = useState(null)
  const [list, setList] = useState({ items: [], total: null, next: undefined })
  // What each category holds in this tab (library.list's facets), so only chips that lead somewhere are shown.
  const [facets, setFacets] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  // The counts (library.stats) decide the line under the title, the tabs and a phrase of the subtitle; the first list
  // decides the category chips. The page draws once both are here, all at once: drawn in parts, each part pushed the
  // chips and the search down as it came (CLS 0.11 on a phone, 2026-12-11).
  const [statsSettled, setStatsSettled] = useState(false)
  const [drawn, setDrawn] = useState(false)
  // three featured quick runs (courses everywhere, 2026-12-13), read with the rest so the first draw holds them
  const quickRuns = useFeaturedQuickRuns()
  const showsQuickRuns = !filters.q && (!filters.kind || filters.kind === 'course')
  // the server's page of this library (its words in the HTML) gives way once the first list is here (page-drawn.mjs);
  // it waits for the quick runs only where they are drawn
  const listed = drawn || ((!loading || Boolean(error)) && statsSettled && (quickRuns.settled || !showsQuickRuns))
  useEffect(() => { if (listed) markPageDrawn() }, [listed])
  // drawn once, it stays: a later list (a filter, Show more) changes the cards, never the page around them
  useEffect(() => { if (listed) setDrawn(true) }, [listed])
  const asked = useRef(0)
  // Add to project: only for someone with a project they can add to (an editor or more), never on a phone.
  const drives = useEditableProjects()
  const [adding, setAdding] = useState(null)
  const [added, setAdded] = useState(null)
  const addToProject = !phoneView && drives?.length ? (item) => setAdding(item) : null

  // (the next page's own title takes its place: components/PageTitle.jsx)
  useEffect(() => { document.title = LIBRARY_DOC_TITLE }, [])
  useEffect(() => { libraryApi.stats().then(setStats, () => setStats(null)).finally(() => setStatsSettled(true)) }, [])

  const setFilters = useCallback((change) => {
    navigate({ search: galleryQuery({ ...readGalleryQuery(location.search), ...change }) }, { replace: true })
  }, [location.search, navigate])

  const key = galleryQuery(filters)
  // the first screen's cards at once, the rest a few a task (api/client/in-turns.mjs)
  const cardsShown = useInTurns(list.items.length, key)
  // Designs holds finished pages, no items: its tab asks the library for nothing
  const designs = filters.kind === DESIGNS_TAB
  useEffect(() => {
    const ask = ++asked.current
    if (designs) { setError(null); setLoading(false); return }
    setLoading(true)
    setError(null)
    libraryApi.list(listInput(filters)).then((answer) => {
      if (ask !== asked.current) return
      setList({ items: answer.items, total: answer.total, next: answer.next })
      if (answer.facets) setFacets({ ...answer.facets, scope: facetScope(filters) })
    }, (err) => {
      if (ask !== asked.current) return
      setError(err?.reason || 'The library could not be loaded. Try again in a moment.')
    }).finally(() => { if (ask === asked.current) setLoading(false) })
  }, [key])

  // Search as the person types, a moment after they stop.
  useEffect(() => {
    if (query === filters.q) return undefined
    const timer = setTimeout(() => setFilters({ q: query }), 350)
    return () => clearTimeout(timer)
  }, [query])

  // A category this tab holds nothing in (after a tab change, or from an old link) is dropped: the whole tab shows.
  const dropCategory = !designs && emptyCategory(filters, facets)
  useEffect(() => { if (dropCategory) setFilters({ category: null }) }, [dropCategory])

  const more = async () => {
    setLoading(true)
    try {
      const answer = await libraryApi.list(listInput(filters, list.next))
      setList(current => ({ items: [...current.items, ...answer.items], total: answer.total, next: answer.next }))
    } catch (err) {
      setError(err?.reason || 'More could not be loaded.')
    } finally { setLoading(false) }
  }

  // Until then the title alone, which stays where it is (the server's page covers this one meanwhile).
  if (!listed) return <AppPage title="Library" />

  return (
    <AppPage
      title="Library"
      subtitle={<>
        <Box component="span" sx={{ display: 'block', maxWidth: 720 }}>
          {libraryLead({ recipes: Boolean(stats && Number.isInteger(stats.recipes)) })}
        </Box>
        {/* its line is always there, so the counts arriving never move what is below them */}
        <Typography variant="body2" color="text.primary" sx={{ mt: 1, minHeight: '1.43em' }} data-library-count-line aria-hidden={stats ? undefined : true}>{stats ? countLine(stats) : '\u00a0'}</Typography>
      </>}
      actions={phoneView ? undefined : (
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', flexShrink: 0 }}>
          {/* a self-hosted server: everything in the public Slatebox library, to copy in */}
          {selfHostedServer(Meteor.settings) && <Button component={RouterLink} to="/library/more" variant="outlined" data-library-get-more="">Get more from the Slatebox library</Button>}
          <Button component={RouterLink} to="/new#build=new" variant="outlined">Build your own component</Button>
        </Box>
      )}
    >
      {/* the courses this person started and has not finished: back to the stop they left (nothing until there is one) */}
      <ContinueCourses surface="library" />
      {/* three courses to play in about 10 minutes, each opening its quick run at once: All and Courses, not while searching */}
      {showsQuickRuns && <QuickRunCards runs={quickRuns.runs} surface="library" />}
      <Box sx={{ borderBottom: 1, borderColor: 'divider', mb: 2 }}>
        {/* Under md the kinds do not fit in one row: its scroll buttons are there from the first paint (scrollButtons
            true), never added once MUI has measured the row (scrollButtons 'auto' put them in after the page was drawn
            and moved the tabs 40 px right: Lighthouse mobile CLS 0.0024 on /library, 2026-12-15). */}
        <Tabs value={filters.kind ?? 'all'} onChange={(_e, value) => setFilters({ kind: value === 'all' ? null : value, ...(filters.format === BOARDS_ONLY && { format: null }), ...(value === DESIGNS_TAB && { category: null, format: null }) })} variant="scrollable" scrollButtons={tabsScroll ? true : 'auto'} allowScrollButtonsMobile aria-label="Kind" data-library-kinds="">
          {kindTabsFor(tabsShown(stats)).map(tab => <Tab key={tab.label} value={tab.id ?? 'all'} label={tab.label} />)}
        </Tabs>
      </Box>
      {/* Recipes for the tools this person connected (agent places, library.recipe; enterprise, nothing elsewhere): each
          row opens that recipe's install wizard. Not on a phone, as the Present menu's rows. */}
      {filters.kind === 'recipe' && !phoneView && Meteor.userId() && !Meteor.user()?.isAnonymous && (
        <EnterpriseSlot name="place.library.recipe" />
      )}

      {designs ? <React.Suspense fallback={<Box sx={{ minHeight: 320 }} />}><ReadyPages /></React.Suspense> : <>
      {/* The search box never moves when the category chips arrive or wrap (CLS 0.103 on /library): on a phone it sits
          above them (the chips grow downward), on a wide screen it is held to the row's top, not its middle, and its
          height is fixed before MUI's styles land. */}
      <Stack direction={{ xs: 'column', md: 'row' }} useFlexGap spacing={2} sx={{ mb: 2.5, alignItems: { md: 'flex-start' } }} data-library-filters="">
        <Stack direction="row" spacing={1} useFlexGap role="group" aria-label="Category" sx={{ flexWrap: 'wrap', rowGap: 1, flex: 1, order: { xs: 2, md: 0 } }}>
          {filters.format && FORMAT_CHIP[filters.format] && (
            <Chip label={FORMAT_CHIP[filters.format]} color="primary" data-library-format={filters.format}
              onDelete={() => setFilters({ format: null })} aria-label={`${FORMAT_CHIP[filters.format]}: shown only. Remove to see everything.`} />
          )}
          {categoryChipsFor(facets, filters.category).map(chip => (
            <Chip
              key={chip.label}
              label={Number.isInteger(chip.count) ? <><span>{chip.label}</span><Box component="span" sx={{ ml: 0.75, opacity: 0.7 }}>{chip.count}</Box></> : chip.label}
              aria-label={chipAriaLabel(chip)}
              data-library-chip={chip.id ?? 'all'}
              clickable
              color={filters.category === chip.id ? 'primary' : 'default'}
              variant={filters.category === chip.id ? 'filled' : 'outlined'}
              aria-pressed={filters.category === chip.id}
              onClick={() => setFilters({ category: chip.id })}
            />
          ))}
        </Stack>
        <TextField
          size="small"
          placeholder="Search the library"
          value={query}
          onChange={e => setQuery(e.target.value)}
          inputProps={{ 'aria-label': 'Search the library', maxLength: 100 }}
          InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> }}
          sx={{ width: { xs: '100%', md: 260 }, minHeight: 40, flexShrink: 0 }}
          data-library-search=""
        />
        <ToggleButtonGroup sx={{ order: { xs: 1, md: 0 }, flexShrink: 0, alignSelf: { xs: 'flex-start', md: 'auto' } }} size="small" exclusive value={filters.sort} onChange={(_e, value) => value && setFilters({ sort: value })} aria-label="Sort">
          {SORTS.map(sort => <ToggleButton key={sort.id} value={sort.id}>{sort.label}</ToggleButton>)}
        </ToggleButtonGroup>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {list.total === 0 && !loading && !error && !dropCategory && (
        <Box sx={{ py: 6, textAlign: 'center' }} data-library-empty>
          <Typography variant="h6">{filters.q && filters.q !== 'infographic' ? `Nothing matches “${filters.q}”` : 'Nothing here yet'}</Typography>
          <Typography color="text.secondary" sx={{ mb: 2 }}>
            {filters.format === 'infographic' && infographicsHiddenHere() ? INFOGRAPHICS_HIDDEN : filters.kind === 'infographic' && infographicsHiddenHere() ? INFOGRAPHICS_HIDDEN : emptyTabText(filters, { making: infographicsHere() })}
          </Typography>
          {/* making here: Ask Slatebox makes one; a self-hosted server that only holds them: get them from the Slatebox library */}
          {(filters.q === 'infographic' || (filters.format === 'infographic' && !filters.q)) && infographicsHere()
            ? <Button component={RouterLink} to="/new" variant="outlined">Open Ask Slatebox</Button>
            : (filters.q === 'infographic' || (filters.format === 'infographic' && !filters.q)) && selfHostedServer(Meteor.settings)
              ? <Button component={RouterLink} to="/library/more" variant="outlined" data-library-empty-more="">Get more from the Slatebox library</Button>
              : <Button onClick={() => { setQuery(''); navigate({ search: '' }, { replace: true }) }}>Show everything</Button>}
        </Box>
      )}

      {/* For you: the first group, when Slatebox has ideas made for this person (signed in; none while searching, and only
          under All or Smart components: its ideas are components and pages) */}
      {!filters.q && (!filters.kind || filters.kind === 'component') && <ForYou variant="library" />}

      <Box
        component="section"
        aria-label="Library items"
        aria-busy={loading}
        sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', md: 'repeat(3, minmax(0, 1fr))', xl: 'repeat(4, minmax(0, 1fr))' } }}
      >
        {list.items.slice(0, cardsShown).map(item => <LibraryCard key={item.id} item={item} onAddToProject={addToProject && canAddToProject(item.kind) ? addToProject : null} />)}
      </Box>

      {list.next && (
        <Box sx={{ textAlign: 'center', mt: 3 }}>
          <Button variant="outlined" onClick={more} disabled={loading}>Show more</Button>
        </Box>
      )}
      </>}
      {addToProject && (
        <AddToProjectDialog open={Boolean(adding)} item={adding} drives={drives} onClose={() => setAdding(null)}
          onAdded={(made) => { setAdding(null); setAdded(made) }} />
      )}
      <Snackbar open={Boolean(added)} onClose={() => setAdded(null)} autoHideDuration={8000} message={added?.words}
        action={added ? <Button color="inherit" size="small" onClick={() => navigate(`/canvas/${added.shareId}`)}>Open</Button> : null} />
    </AppPage>
  )
}
