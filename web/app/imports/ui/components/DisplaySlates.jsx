/* eslint-disable no-underscore-dangle */
/* eslint-disable no-nested-ternary */
import React, { useEffect } from 'react'
import { Meteor } from 'meteor/meteor'
import { Random } from 'meteor/random'
import { useTheme } from '@mui/material/styles'
import { useLocation, useNavigate } from '../router'
import Typography from '@mui/material/Typography'
import ImageList from '@mui/material/ImageList'
import ImageListItem from '@mui/material/ImageListItem'
import { useAtom, useSetAtom } from 'jotai'
import Skeleton from '@mui/material/Skeleton'
import Checkbox from '@mui/material/Checkbox'
import PublicIcon from '@mui/icons-material/Public'
import LockIcon from '@mui/icons-material/Lock'
import VpnLockIcon from '@mui/icons-material/VpnLock'
import LinkIcon from '@mui/icons-material/Link'
import GroupIcon from '@mui/icons-material/Group'
import DragIndicatorIcon from '@mui/icons-material/DragIndicator'
import cloneDeep from 'lodash.clonedeep'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Pagination from '@mui/material/Pagination'
import useMediaQuery from '@mui/material/useMediaQuery'
import promisify from '../../api/client/promisify'
import { deviceSlates, deviceUserId, forgetOwnName } from '../../api/client/offlineDevice'
import { onceHandedOver } from '../../api/client/coming-over.mjs'
import { askUnsaved, talkedHere, unsavedSince } from '../../api/common/unsaved-here.mjs'
import CONSTANTS from '../../api/common/constants'
import { designHere } from '../../api/common/design/flag.mjs'
import getUserName from '../../api/common/getUserName'
import { SLATE_LIST_WORDS } from '../common/page-words.mjs'
import { choiceWords, hasChoice, pressCardTag, standing, tagLabel, visibilityTag } from '../../api/common/slate-kinds.mjs'
import RecentlyJoined from './RecentlyJoined'
import ForYouLine from './personal/ForYouLine'
import SlateTags from './slates/SlateTags'
import BlankPicture from './BlankPicture'
import SlateListBar, { ListWords } from './slates/SlateListBar'
import { useListAddress } from './slates/listAddress'
import { keepRoom, roomKept } from './slates/listRoom.mjs'
import { useSlateTags } from './slates/useSlateTags'
import EmptyState from './EmptyState'
import { hereNote, slatesHere } from '../common/slatesHere.mjs'
import { emptySlatesCopy, slateListView, SLATES_FAILED_COPY } from '../common/emptySlates.mjs'
import usePhoneView from '../common/usePhoneView'
import { PHONE_TAP, PHONE_TAP_MIN, fingerRoom } from '../common/muiThemes'
import Title from './Title'
import ListPicture from './ListPicture'
import StarterBoards from './StarterBoards'
import { STARTER_WORDS, isBlankSlate, listIsBare } from '../common/starterBoards.mjs'
import SlateMenu from './SlateMenu'
import confirmService from '../common/confirm'
import {
  globalMessage,
  slateFiltering,
  slateRererender,
  mainDrawerOpen,
  getSlateCheckmarks,
} from '../jotai/atoms'
import { Slates } from '../../api/common/models'
import Box from '@mui/material/Box'
import { slatePathInProject } from './projects/projectsModel.mjs'
import ProjectSlateTable from './projects/ProjectSlateTable'
import { endDrag, useEdgeAutoScroll } from './projects/projectDrag'
import { slateAuthorLabel } from './slateAuthorLabel.mjs'
import { useOpenedChanges } from '../../api/client/openedChanges'
import { useProjectSlateChanges } from '../../api/client/projectSlateChanges'
import AppPage, { PAGE_SPACE } from '../common/AppPage'
import { SLATE_VISIBILITY_WORDS, slateVisibility } from '../common/slateVisibility.mjs'
import { askOnReturn, lastPageLeft } from '../common/listAgain.mjs'

export default function DisplaySlates({
  sentSlateMinimumPerPage,
  type,
  userId,
  pinSlatePerPageCount,
  cols,
  cellHeight,
  showDescription,
  // type 'project': the drive or folder to list (projectId), the drive's link key when it was opened
  // by its link, the project page's own title row (header), what an empty project offers (empty),
  // and whether this person may add slates there (canAdd; the page's own Add a slate does it).
  projectId = null,
  linkKey = null,
  projectRole = null,
  // on a project page: they are here by its link alone (SlateMenu)
  linkOnly = false,
  // the role the project's link gives them there
  linkRole = null,
  // a project shared by its link: its slates open for anyone with the link, so none says "Private"
  projectSharedByLink = false,
  header = null,
  empty: projectEmpty = null,
  // A project page (2026-11-30): how its person lists slates (projectView: view grid|list|large, sort,
  // dir, nested), the selection it keeps (selectedIds, onSelect(shareId, { shift }), onSelectAll),
  // whether this person may select and drag slates here (canSelect), the drag's start
  // (onDragSlates(event, slate)), Move to folder… on a card (onMoveToFolder), the slates on the page
  // (onSlatesLoaded), the list view's Folder column (folderLabel(projectId)) and the folder tree
  // beside the list (aside).
  projectView = null,
  selectedIds = null,
  onSelect = null,
  onSelectAll = null,
  canSelect = false,
  onDragSlates = null,
  onMoveToFolder = null,
  onSlatesLoaded = null,
  folderLabel = null,
  aside = null,
  // a project page's one toolbar row: its view controls (the paging and filter join them on the right)
  toolbar = null,
  // whether that row shows over an empty list too (a narrow page leaves out controls that would do nothing)
  toolbarWhenEmpty = true,
}) {
  const history = useNavigate()
  const location = useLocation()
  const theme = useTheme()
  const mdmq = useMediaQuery(theme.breakpoints.up('md'))
  // A phone makes slates (phoneView.mjs, 2026-12-03); it does not manage them from the list (no menu or selection).
  const phoneView = usePhoneView()
  const lgmq = useMediaQuery(theme.breakpoints.up('lg'))
  const xlmq = useMediaQuery(theme.breakpoints.up('xl'))

  if (!mdmq) {
    cols = 1 // eslint-disable-line no-param-reassign
    cellHeight = 220 // eslint-disable-line no-param-reassign
  }

  const [slateFilter, setSlateFilter] = useAtom(slateFiltering)
  const setMainDrawerOpen = useSetAtom(mainDrawerOpen)
  const [invokeRerender, setRerender] = useAtom(slateRererender)
  const [getSlateChecks, setSlateChecks] = useAtom(getSlateCheckmarks)
  const setGlobalMessage = useSetAtom(globalMessage)
  const [slates, setSlates] = React.useState([])
  const [loading, setLoading] = React.useState(false)
  // The last reply from slates.open (null until the first one): the empty state waits for a reply saying none.
  const [answer, setAnswer] = React.useState(null)
  // My slates keeps the slates of courses out of the list; the Courses tag lists them (course-slates.mjs). courseCount: how
  // many there are, as the last answer said.
  const [courseCount, setCourseCount] = React.useState(0)
  // What is chosen, searched for, and the page: in the address (slates/listAddress.js).
  const [address, change] = useListAddress()
  // one or two letters typed: the slates on this page they find (slatesHere.mjs), until the server is asked
  const [hereWords, setHereWords] = React.useState('')
  const typed = React.useRef(address.words) // what the search field last said
  const shownSlates = React.useMemo(() => slatesHere(slates, hereWords), [slates, hereWords])
  // A new key clears the search field: another list, or Clear the search, whose words may never have been asked for.
  const [titleKey, setTitleKey] = React.useState(0)
  const clearField = () => { typed.current = ''; setHereWords(''); setTitleKey((k) => k + 1) }
  const list = [type, userId, projectId].join('|')
  const searched = React.useRef(list)
  useEffect(() => {
    if (searched.current !== list) clearField()
    searched.current = list
  }, [list])
  // Words that wait on this device, and a conversation kept in it: their slates are never left out (unsaved-here.mjs).
  const waitingHere = async () => (type === 'mine' ? [...await askUnsaved(() => deviceSlates.waitingFor(deviceUserId())), ...talkedHere(() => window.localStorage, Meteor.userId())] : [])
  const nested = projectView?.nested === true
  const [slateTags, askTags] = useSlateTags({ type, projectId, linkKey, nested, waitingHere, onSorted: () => askQuietly.current?.() })
  // Another choice is another list: what was selected in the last one is let go, so nothing out of sight is deleted.
  const filtered = hasChoice(address) || Boolean(address.words)
  const chosen = JSON.stringify([type, address.only, address.not, address.words])
  useEffect(() => { setSlateChecks([]); return () => setSlateChecks([]) }, [chosen])
  // Another way to order a project's slates starts at its first page.
  const order = JSON.stringify([projectView?.sort, projectView?.dir, nested])
  const ordered = React.useRef(projectView ? order : null)
  useEffect(() => {
    if (!projectView) return
    if (ordered.current !== null && ordered.current !== order) change({ page: 1 }, { replace: true })
    ordered.current = order
  }, [order])

  // When the list was last asked for, and which asking the last one was: an answer to an earlier one is not put over it.
  const askedAt = React.useRef(0)
  const asking = React.useRef(0)
  const waiting = React.useRef(false)
  const askQuietly = React.useRef(null)
  // slates found with words that wait on this device, after an answer came without them
  const askedAgain = React.useRef([])
  // a search keeps the slates it was typed over until its own answer comes
  const searching = React.useRef(false)

  // the page that was left for the last there is: it is asked for already
  const movedTo = React.useRef(null)
  useEffect(() => { askTags() }, [invokeRerender, type, projectId, linkKey, nested])

  useEffect(() => {
    if (movedTo.current === address.page) { movedTo.current = null; return }
    let onPage = address.page
    // quiet: the person is back at a list that stands there. It stays as it is, page, filter and scroll place too, until
    // the answer is in, and if none comes.
    async function getSlates({ quiet = false } = {}) {
      askedAt.current = Date.now()
      const turn = ++asking.current
      if (!quiet) {
        waiting.current = true
        if (!searching.current) setAnswer((was) => was && { ...was, shown: false })
        searching.current = false
        setLoading(true)
      }
      // (with those found after the last answer, should the store be slow this time)
      const unsaved = type === 'mine' ? [...new Set([...await waitingHere(), ...askedAgain.current])] : []
      if (turn !== asking.current) return
      Meteor.call(
        CONSTANTS.methods.slates.open,
        {
          skip: (onPage - 1) * slateFilter.slateRecordsPerPage,
          limit: slateFilter.slateRecordsPerPage,
          type,
          filterString: address.words,
          ...(address.only.length && { only: address.only }),
          ...(address.not.length && { not: address.not }),
          ...(type === 'mine' && { courseSlates: 'hide' }),
          ...(unsaved.length && { unsaved }),
          ...(type === 'project' && {
            projectId,
            ...(linkKey && { linkKey }),
            ...(projectView && { sort: projectView.sort, dir: projectView.dir, nested: projectView.nested === true }),
          }),
        },
        (err, nextSlates) => {
          if (turn !== asking.current) return
          const lastPage = nextSlates && lastPageLeft({ page: onPage, perPage: slateFilter.slateRecordsPerPage, shown: nextSlates.slates.length, total: nextSlates.counts.total })
          if (lastPage) {
            onPage = lastPage
            movedTo.current = lastPage
            change({ page: lastPage }, { replace: true })
            getSlates({ quiet })
            return
          }
          waiting.current = false
          // (older slates still without a kind: the list is asked again until none is left out of a choice for that)
          if (nextSlates?.counts.left) setTimeout(() => { if (turn === asking.current) getSlates({ quiet: true }) }, 1500)
          // (a guest who just signed in: what they made may have become the account's after this was asked)
          if (!quiet) onceHandedOver(askedAt.current, null, () => askQuietly.current?.())
          if (quiet) {
            if (!nextSlates) return
            setSlates(nextSlates.slates)
            if (onSlatesLoaded) onSlatesLoaded(nextSlates.slates)
            setAnswer({ ok: true, total: nextSlates.counts.total, shown: true, filtered })
            if (type === 'mine' && Number.isInteger(nextSlates.counts.courseSlates)) setCourseCount(nextSlates.counts.courseSlates)
            return
          }
          if (nextSlates) {
            const allSlates = nextSlates.slates
            setSlates(allSlates)
            // (one or two letters typed since then keep their own filter until the next answer)
            if (address.words && typed.current === address.words) setHereWords('')
            if (onSlatesLoaded) onSlatesLoaded(allSlates)
            setAnswer({ ok: true, total: nextSlates.counts.total, shown: true, filtered })
            if (type === 'mine' && Number.isInteger(nextSlates.counts.courseSlates)) setCourseCount(nextSlates.counts.courseSlates)
            if (type === 'mine') {
              waitingHere().then((now) => {
                if (turn !== asking.current || !unsavedSince(unsaved, now)) return
                askedAgain.current = now // (once for each: a slow device store never keeps the list asking)
                askQuietly.current?.()
              })
            }
            setLoading(false)
          } else {
            setSlates([])
            setAnswer({ ok: false })
            setLoading(false)
          }
        }
      )
    }
    if (Meteor.userId()) {
      getSlates()
      // (a list still on its way is new enough)
      askQuietly.current = () => { if (!waiting.current) getSlates({ quiet: true }) }
    }
  }, [invokeRerender, type, projectId, linkKey, order, chosen, address.page, slateFilter.slateRecordsPerPage])

  // Back at the tab: the list is asked again, and the cards saved since are drawn again (ListPicture).
  useEffect(() => {
    const stop = askOnReturn({ doc: document, lastAsked: () => askedAt.current, ask: () => { if (Meteor.userId()) { askQuietly.current?.(); askTags() } } })
    // an answer that comes after the list has gone is for nobody
    return () => { stop(); asking.current += 1 }
  }, [askTags])

  // A project's list stays live: when anyone adds, takes out, moves or renames a slate in it, list
  // it again (projects.slateChanges sends only a counter; the first answer is the list already shown).
  const projectChanges = useProjectSlateChanges(type === 'project' ? projectId : null, linkKey)
  const seenChanges = React.useRef(null)
  // A project page scrolls as one column (its title, the pinned breadcrumbs, its folders, the slates),
  // and while slates or a folder are dragged the column scrolls near its top and bottom edges, so a
  // slate at the bottom of a long list reaches a folder at the top (owner, 2026-11-30).
  const projectLayout = type === 'project'
  const scrollRef = React.useRef(null)
  useEdgeAutoScroll(scrollRef, { pinned: '[data-project-pinned], [data-drop-strip]', enabled: projectLayout && Boolean(onDragSlates) })
  useEffect(() => {
    if (projectChanges == null) { seenChanges.current = null; return }
    if (seenChanges.current != null && seenChanges.current !== projectChanges) setRerender(Random.id())
    seenChanges.current = projectChanges
  }, [projectChanges])

  // My slates lists again when a slate it left out was first worked on, on any device (server/slates-opened)
  const openedChanges = useOpenedChanges(type === 'mine')
  const seenOpened = React.useRef(null)
  useEffect(() => {
    if (openedChanges != null && seenOpened.current != null && seenOpened.current !== openedChanges) {
      // (a list still on its way was asked for before)
      if (waiting.current) setRerender(Random.id())
      else { askQuietly.current?.(); askTags() }
    }
    seenOpened.current = openedChanges
  }, [openedChanges])

  // as the person types (SearchSlates.jsx): the slates shown stay, a little faded, until the answer replaces them. The words
  // are in the address, one step back for a whole search and not for each pause in it.
  const search = (words) => {
    if (words) typed.current = words
    if (words === address.words) return
    searching.current = true
    change({ words }, { replace: Boolean(words && address.words) })
  }

  const onChangePage = (e, page) => change({ page })
  // the pages under a phone's list: the next page starts at its first slate
  const onChangePageBelow = (e, page) => { onChangePage(e, page); scrollRef.current?.scrollTo?.({ top: 0 }) }
  const onChangePageSize = (e) => {
    setSlateFilter({ ...slateFilter, slateRecordsPerPage: e.target.value })
    change({ page: 1 }, { replace: true })
  }

  // The slates on this page, of the list as it is filtered.
  const pickPage = () => {
    const here = shownSlates.map((slate) => ({ slateId: slate.options.id, shareId: slate.shareId, name: slate.options.name }))
    setSlateChecks((had) => [...had, ...here.filter((one) => !had.some((s) => s.slateId === one.slateId))])
  }

  const onDelete = async () => {
    if (getSlateChecks.length > 0) {
      const result = await confirmService.show({
        theme,
        title: `Delete ${getSlateChecks.length} ${getSlateChecks.length === 1 ? 'slate' : 'slates'}?`,
        actionItems: [{ key: 'delete', label: 'Delete', return: true }, { key: 'keep', label: getSlateChecks.length === 1 ? 'Keep it' : 'Keep them', return: false }],
        message: (
          <>
            These slates go to the trash. You can restore them there for 30 days.
            {/* many names scroll in their own box, so the sentence and the buttons stay in view */}
            <Box component="ul" aria-label="Slates to delete" tabIndex={0} data-confirm-names=""
              sx={{ listStyle: 'none', p: 0, m: 0, mt: 3, maxHeight: 'min(40vh, 320px)', overflowY: 'auto' }}>
              {getSlateChecks.map((s) => <li key={s.slateId}>{s.name || 'Untitled slate'}</li>)}
            </Box>
          </>
        ),
      })
      if (result) {
        try {
          setLoading(true)
          const removed = await Meteor.callAsync(CONSTANTS.methods.slates.remove, {
            slateIds: getSlateChecks.map((s) => s.slateId),
          })
          getSlateChecks.forEach((s) => { if (s.shareId) forgetOwnName(s.shareId) })
          setLoading(false)
          // a mixed batch deletes the person's own slates and says how many others it left
          const kept = getSlateChecks.length - (removed?.deleted ?? getSlateChecks.length)
          if (kept > 0) {
            setGlobalMessage({
              visible: true,
              text: `${removed.deleted} deleted. ${kept} could not be deleted: only a slate's owner, or the owner of its project, can delete it.`,
              severity: 'warning',
              autoHide: 15000,
            })
          }
          setSlateChecks([])
          setRerender(Random.id())
        } catch (err) {
          // a refusal (none of these slates is the person's to delete) is a 403 now, not a silent success
          setLoading(false)
          setGlobalMessage({
            visible: true,
            text: `Error deleting: ${err.reason || err.message}`,
            severity: 'error',
            autoHide: 60000,
          })
          setSlateChecks([])
        }
        setRerender(Random.id())
      }
    } else {
      setGlobalMessage({
        visible: true,
        text: `You haven't selected any slates to delete!`,
        severity: 'error',
        autoHide: 30000,
      })
    }
  }

  const addSlateToChecked = async (slate, isChecked) => {
    let lastChecked = cloneDeep(getSlateChecks) || []
    if (isChecked) {
      lastChecked.push({ slateId: slate.options.id, shareId: slate.shareId, name: slate.options.name })
    } else {
      lastChecked = lastChecked.filter((s) => s.slateId !== slate.options.id)
    }
    setSlateChecks(lastChecked)
  }

  // The button that clears goes away with what it cleared: whoever pressed it goes on at the tags, or at the filter box.
  const cleared = (choice) => {
    change(choice)
    setTimeout(() => (document.querySelector('[data-slates-page] [data-slate-tag]') ?? document.getElementById('search-text'))?.focus({ preventScroll: true }), 0)
  }
  const clearFilter = () => { clearField(); cleared({ only: [], not: [], words: '' }) }
  const searchAll = () => cleared({ only: [], not: [] })
  const listed = slateListView({ signedIn: Boolean(Meteor.userId()), loading, answer })
  const view = listed === 'list' && hereWords && !shownSlates.length ? 'empty' : listed
  const total = answer?.ok ? answer.total : 0
  const empty = emptySlatesCopy({ type, signedIn: Boolean(Meteor.userId()), filter: hereWords || address.words, tagged: hasChoice(address), tags: choiceWords(address, (id) => slateTags?.tags.find((tag) => tag.id === id)?.label ?? tagLabel(id)), courseSlates: type === 'mine' ? courseCount : 0 })

  // My slates before the first slate: starter boards, and no tools for a list that is not there yet
  // (an answer to a search or a choice says nothing of the whole list)
  const bare = listIsBare({ type, signedIn: Boolean(Meteor.userId()), answer, filtered: filtered || answer?.filtered === true, courseSlates: courseCount })

  let headerMessage = SLATE_LIST_WORDS.mySlates
  let subHeaderMessage = SLATE_LIST_WORDS.mySlatesSubHeader

  switch (type) {
    case 'team': {
      headerMessage = SLATE_LIST_WORDS.teamSlates
      subHeaderMessage = SLATE_LIST_WORDS.teamSlatesSubHeader
      break
    }
    case 'project': {
      // The project page draws its own title (ProjectHeader): the row here keeps search and paging.
      headerMessage = ''
      subHeaderMessage = ''
      break
    }
    default:
      break
  }

  const VISIBILITY_ICONS = { public: <PublicIcon color="inherit" />, unlisted: <VpnLockIcon color="inherit" />, projectLink: <LinkIcon color="inherit" />, shared: <GroupIcon color="inherit" />, admins: <GroupIcon color="inherit" />, private: <LockIcon /> }
  // A card's tags: who can open it, then what it is. Pressing one lists only those; one that is chosen is drawn full.
  // ("Shared by link" is of the project, not of the slate, and who else opens a private slate is of its people: neither filters.)
  const getSlateChips = (slate) => {
    const seen = slateVisibility(slate.options, { projectSharedByLink: type === 'project' && projectSharedByLink, openTo: slate.openTo })
    return [{ id: ['projectLink', 'shared', 'admins'].includes(seen) ? null : visibilityTag(slate.options), icon: VISIBILITY_ICONS[seen], label: SLATE_VISIBILITY_WORDS[seen] }, ...(slate.kinds ?? [])]
  }

  // The shared page layout (AppPage): the title row with search and paging stays put; the grid scrolls
  // under it. A project page instead scrolls as one column, its tree pinned beside it the whole height
  // and its breadcrumbs pinned at the column's top (the header holds them, as a direct child).
  const least = slateFilter.slateMinimumPerPage
  // A phone says how many there are beside the name; the line of its own comes with a filter.
  const small = !mdmq && !projectLayout
  const words = <ListWords total={answer?.ok ? total : null} tags={slateTags} address={address} onClear={clearFilter} />
  const titleBar = (
    <Title
      key={titleKey}
      count={small && !filtered && total > 1 ? words : null}
      compact={projectLayout}
      showAdd={type !== 'project'}
      // New, among slates already made: a blank slate (the first run is for Create slate before any).
      onAdd={() => history(designHere() ? '/new' : '/new?empty=1')}
      words={address.words}
      // nothing to search yet: no box
      showFilter={!answer || filtered || answer.filtered === true || total > 0 || courseCount > 0}
      onWords={search}
      onHere={(words) => { typed.current = words; setHereWords(words) }}
      showPaging={total > least && !pinSlatePerPageCount}
      perPage={slateFilter.slateRecordsPerPage}
      least={least}
      onPerPage={onChangePageSize}
      headerMessage={headerMessage}
      subHeaderMessage={subHeaderMessage}
    />
  )
  const tagRow = <SlateTags list={type} answer={slateTags} choice={address} phone={phoneView || !mdmq} onChoose={(choice) => change(choice)} />
  // Selecting is for My slates, to delete them: a team's are often somebody else's, and a project's page has its own
  // selection (Ctrl or Cmd+A, Move to…).
  const checked = new Set(getSlateChecks.map((one) => one.slateId))
  const select = type === 'mine' && !phoneView
    ? { onPage: shownSlates.length, picked: shownSlates.filter((slate) => checked.has(slate.options?.id)).length, selected: getSlateChecks.length, onAll: pickPage, onNone: () => setSlateChecks([]), onDelete }
    : null
  // Under the title: the tags, and the line on what is listed. A list of one says nothing worth a line, nor one with nothing in
  // it, unless a filter emptied it. On a phone they scroll with the cards, so the cards keep the screen.
  const barHere = !projectLayout && (filtered || (!small && (answer ? total > 1 : roomKept(type, 'bar', 40) > 0)))
  useEffect(() => { if (answer?.ok && !filtered) keepRoom(type, 'bar', total > 1 ? 40 : 0) }, [answer, filtered, type, total])
  const listHead = projectLayout ? null : (
    <>
      <Box sx={{ mt: { xs: -1.5, md: 1.5 } }}>{tagRow}</Box>
      {barHere && (
        <Box sx={{ mt: 1 }}>
          <SlateListBar total={answer?.ok ? total : null} tags={slateTags} address={address} onClear={clearFilter} select={select}
            perPage={slateFilter.slateRecordsPerPage} least={least} onPerPage={onChangePageSize} onPage={onChangePage} paging={!small} />
        </Box>
      )}
    </>
  )
  return (
    <AppPage
      fill
      data-slates-page={type}
      header={projectLayout ? null : (
        <Box
          data-slates-header=""
          sx={{
            position: 'sticky',
            top: 0,
            zIndex: 1,
            pb: 1,
            borderBottom: 1,
            borderColor: 'divider',
          }}
        >
          {header}
          {titleBar}
          {mdmq && listHead}
        </Box>
      )}
    >
      <Box data-slates-body="" sx={projectLayout ? { flexGrow: 1, minHeight: 0, display: 'flex' } : aside ? { flexGrow: 1, minHeight: 0, display: 'flex', pt: PAGE_SPACE.header } : { display: 'contents' }}>
      {aside}
      <Box
        data-slates-scroll=""
        ref={scrollRef}
        // Ctrl or Cmd+A selects the page's slates (a project page that keeps a selection)
        onKeyDown={onSelectAll ? (event) => {
          const field = event.target?.closest?.('input:not([type="checkbox"]):not([type="radio"]), textarea, select, [contenteditable="true"]')
          if (!field && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a') {
            event.preventDefault()
            onSelectAll(shownSlates.map((slate) => slate.shareId))
          }
        } : undefined}
        // focusable where it selects, so Ctrl/Cmd+A works from the list itself, not only from a card
        tabIndex={onSelectAll ? 0 : undefined}
        role={onSelectAll ? 'region' : undefined}
        aria-label={onSelectAll ? 'Slates. Ctrl or Cmd+A selects the ones you can move.' : undefined}
        sx={{ flexGrow: 1, minWidth: 0, overflowY: 'auto', px: '4px', mx: '-4px' /* a focus ring at its edge is whole */, pt: aside || projectLayout ? 0 : PAGE_SPACE.header, pb: 2, '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: -2 } }}>
        {projectLayout && (
          <>
            {header}
            {/* one row: view controls on the left, paging and the search on the right */}
            {(toolbarWhenEmpty || view !== 'empty' || filtered || hereWords) && (
              <Box data-slates-header="" data-project-toolbar="" sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', pb: 1.5 }}>
                {toolbar}
                {titleBar}
              </Box>
            )}
            <Box sx={{ mb: 2 }}>
              {tagRow}
              {filtered && <Box sx={{ mt: 1 }}>{words}</Box>}
            </Box>
          </>
        )}
        {small && <Box sx={{ mb: 1.5, '&:not(:has([data-slate-tags], [data-slates-bar]))': { mb: 0 } }}>{listHead}</Box>}
        {/* For you: ideas made for this person's work (server/personal); "See ideas made for you" after a talk asks afresh */}
        {/* (put aside while searching: what was searched for comes first) */}
        <Box sx={{ display: address.words || hereWords ? 'none' : 'contents' }}>
          {type === 'mine' && <ForYouLine fresh={location.state?.forYou === 'fresh'} />}
          {type === 'mine' && <RecentlyJoined />}
        </Box>
        {hereWords && view !== 'loading' && total > slates.length && (
          <Typography variant="body2" color="text.secondary" data-search-here="" sx={{ mb: 1.5 }}>{hereNote(total)}</Typography>
        )}
        {view === 'loading' ? (
          <ImageList
            gap={20}
            cols={cols || (xlmq ? 4 : lgmq ? 3 : 2)}
            rowHeight={cellHeight ? parseInt(cellHeight, 10) : 250}
            sx={{
              width: 'auto',
              minHeight: '200px',
              height: 'auto',
              cursor: 'pointer',
              padding: 0,
            }}
          >
            {Array.from({ length: slateFilter.slateRecordsPerPage }).map(
              (element, key) => (
                <ImageListItem key={key}>
                  <Skeleton
                    variant="rect"
                    animation="wave"
                    width="100%"
                    height={cellHeight ? parseInt(cellHeight, 10) : 250}
                  />
                </ImageListItem>
              )
            )}
          </ImageList>
        ) : view === 'error' ? (
          <Box role="alert" sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: 1, py: 6 }}>
            <Typography variant="body1" color="text.secondary">{SLATES_FAILED_COPY.line}</Typography>
            <Button size="small" onClick={() => setRerender(Random.id())}>{SLATES_FAILED_COPY.retry}</Button>
          </Box>
        ) : view === 'empty' && type === 'project' && projectEmpty && !filtered && !hereWords ? (
          projectEmpty
        ) : view === 'empty' && bare ? (
          <StarterBoards title={empty.title} body={STARTER_WORDS} action={empty.action} />
        ) : view === 'empty' ? (
          <EmptyState variant="empty" title={empty.title} body={empty.body} action={empty.action}
            secondary={empty.secondary} onClear={empty.clear ? clearFilter : undefined}
            // (with tags it clears more than the filter box's own X, so it says so)
            clearLabel={hasChoice(address) ? 'Clear filters' : undefined}>
            {empty.searchAll && <Button variant="contained" disableElevation size="large" sx={{ borderRadius: 6, px: 3, order: -1 }} onClick={searchAll}>{empty.searchAll}</Button>}
          </EmptyState>
        ) : type === 'project' && projectView?.view === 'list' ? (
          <ProjectSlateTable narrow={!mdmq} slates={shownSlates} linkKey={linkKey} projectRole={projectRole} linkOnly={linkOnly} linkRole={linkRole} projectSharedByLink={projectSharedByLink}
            selectedIds={selectedIds || []} onSelect={onSelect} canSelect={canSelect && !phoneView} onDragSlates={onDragSlates}
            onMoveToFolder={onMoveToFolder} folderLabel={projectView?.nested ? folderLabel : null}
            onOpen={(slate) => { setMainDrawerOpen(false); history(slatePathInProject(slate.shareId, linkKey)) }} />
        ) : (
          <ImageList
            gap={20}
            cols={type === 'project' && projectView?.view === 'large' && mdmq ? 2 : cols || (xlmq ? 4 : lgmq ? 3 : 2)}
            rowHeight={cellHeight ? parseInt(cellHeight, 10) : 250}
            data-slates-view={type === 'project' ? projectView?.view || 'grid' : undefined}
            aria-busy={loading || undefined}
            sx={{
              opacity: loading ? 0.6 : 1,
              width: 'auto',
              minHeight: '200px',
              height: 'auto',
              cursor: 'pointer',
              padding: 0,
            }}
          >
            {shownSlates.map((slate, i) => {
              const name = slate.options?.name || SLATE_LIST_WORDS.defaultNewSlateName
              // The slate's owner, never the viewer: a shared project lists other people's slates.
              const author = slate.options?.userNameOverride || slateAuthorLabel(slate, Meteor.userId(), getUserName)
              function openSlate() {
                setMainDrawerOpen(false)
                history(type === 'project' ? slatePathInProject(slate.shareId, linkKey) : `/canvas/${slate.shareId}`)
              }
              const large = type === 'project' && projectView?.view === 'large'
              const selectable = type === 'project' && canSelect && !phoneView
              const picked = selectable && (selectedIds || []).includes(slate.shareId)
              return (
                <Box component="li" key={slate.shareId} data-slate-card={slate.shareId} aria-selected={selectable ? picked : undefined}
                  draggable={selectable && Boolean(onDragSlates)}
                  onDragStart={selectable && onDragSlates ? (event) => onDragSlates(event, slate) : undefined}
                  onDragEnd={selectable ? endDrag : undefined}
                  // a card that drags says so before you try: a grab cursor and, on hover or focus, a handle
                  sx={{ position: 'relative', minWidth: 0, listStyle: 'none', pb: 1, ...(selectable && onDragSlates && { cursor: 'grab', '&:active': { cursor: 'grabbing' }, '&:hover [data-drag-handle], &:focus-within [data-drag-handle]': { opacity: 1 } }) }}>
                  {selectable && onDragSlates && (
                    <Box data-drag-handle="" aria-hidden="true" title="Drag onto a folder to move it"
                      sx={{ position: 'absolute', zIndex: 2, m: 0.75, px: 0.25, py: 0.25, display: 'flex', borderRadius: 1, bgcolor: 'background.paper', boxShadow: 1, color: 'text.secondary', opacity: 0, transition: 'opacity .15s', pointerEvents: 'none' }}>
                      <DragIndicatorIcon fontSize="small" />
                    </Box>
                  )}
                  <Box sx={{ position: 'relative', height: large ? 320 : cellHeight || 210, overflow: 'hidden', border: picked ? 2 : 1, borderColor: picked ? 'primary.main' : 'divider', borderRadius: 1 }}>
                    {/* The thumbnail is one picture, named after the slate; its parts say nothing and take no focus or clicks. */}
                    <Box role="img" aria-label={name} sx={{ width: '100%', height: '100%' }}>
                      <Box inert="" sx={{ width: '100%', height: '100%' }}>
                        {isBlankSlate(slate) ? <BlankPicture /> : <ListPicture slate={slate} index={i} />}
                      </Box>
                    </Box>
                    <Box component="button" type="button" onClick={openSlate} aria-label={`Open ${name}`}
                      sx={{ position: 'absolute', inset: 0, border: 0, background: 'transparent', cursor: 'pointer',
                        '&:focus-visible': { outline: '3px solid', outlineColor: 'primary.main', outlineOffset: -3 } }} />
                  </Box>
                  <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 0.5, pt: 1 }}>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography component="button" type="button" onClick={openSlate} title={name} noWrap
                        sx={{ display: 'block', maxWidth: '100%', p: 0, border: 0, background: 'none', color: 'text.primary', fontWeight: 650, cursor: 'pointer', textAlign: 'left' }}>
                        {name}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" noWrap component="p" title={author}>
                        {author}
                      </Typography>
                    </Box>
                    {/* A phone views slates: no Delete, privacy or selection on its cards (phoneView.mjs). */}
                    {!phoneView && <SlateMenu slate={slate} projectRole={projectRole} linkOnly={linkOnly} linkRole={linkRole} dragNote={mdmq} onMoveToFolder={selectable && onMoveToFolder ? () => onMoveToFolder(slate) : null} />}
                    {selectable && (
                      <Checkbox size="small" checked={picked} inputProps={{ 'aria-label': `Select ${name}` }}
                        onClick={(e) => { e.stopPropagation(); onSelect(slate.shareId, { shift: e.shiftKey }) }} />
                    )}
                    {type === 'mine' && !phoneView && (
                      <Checkbox size="small" checked={checked.has(slate.options?.id)} inputProps={{ 'aria-label': `Select ${name}` }}
                        onChange={e => addSlateToChecked(slate, e.target.checked)} />
                    )}
                  </Box>
                  {(large || !showDescription) && slate.options?.description && <Typography variant="body2" sx={large ? { color: 'text.secondary' } : undefined}>{slate.options.description}</Typography>}
                  {/* on a phone each is 44 px to a finger and drawn as it was; rows of them stand that far apart */}
                  <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mt: 0.5, [PHONE_TAP]: { rowGap: `${PHONE_TAP_MIN - 24}px` } }}>
                    {getSlateChips(slate).map(({ id, label, icon }) => {
                      const on = id !== null && standing(address, id) === 'only'
                      return (
                        <Chip key={id ?? label} size="small" variant={on ? 'filled' : 'outlined'} color={on ? 'primary' : 'default'} label={label} icon={icon} sx={id === null ? undefined : { [PHONE_TAP]: fingerRoom }}
                          {...(id !== null && { component: 'button', type: 'button', clickable: true, 'data-card-tag': id, 'aria-label': on ? `${label}. Showing only these. Press to show the others too.` : `${label}. Press to show only these.`, onClick: () => change(pressCardTag(address, id)) })} />
                      )
                    })}
                  </Box>
                </Box>
              )
            })}
          </ImageList>
        )}
        {/* a project page pages under its slates, so its toolbar above them stays one row; so does a phone, so the slates come first */}
        {(projectLayout || small) && view !== 'loading' && total > slateFilter.slateRecordsPerPage && (
          <Box data-project-pager="" sx={{ display: 'flex', justifyContent: 'center', pt: 2 }}>
            <Pagination color="secondary" size="small" aria-label="Pages of slates" siblingCount={small ? 0 : 1} count={Math.ceil(total / slateFilter.slateRecordsPerPage)} page={address.page} onChange={small ? onChangePageBelow : onChangePage} />
          </Box>
        )}
      </Box>
      </Box>
    </AppPage>
  )
}
