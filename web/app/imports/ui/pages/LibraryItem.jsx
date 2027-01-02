import React, { useEffect, useRef, useState } from 'react'
import { useSetAtom } from 'jotai'
import { Navigate, Link as RouterLink, useLocation, useNavigate, useParams } from '../router'
import AppPage from '../common/AppPage'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import Stack from '@mui/material/Stack'
import Chip from '@mui/material/Chip'
import Button from '@mui/material/Button'
import Link from '@mui/material/Link'
import Alert from '@mui/material/Alert'
import Skeleton from '@mui/material/Skeleton'
import useMediaQuery from '@mui/material/useMediaQuery'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import AddIcon from '@mui/icons-material/Add'
import CallSplitIcon from '@mui/icons-material/CallSplit'
import PlayArrowIcon from '@mui/icons-material/PlayArrow'
import LinkIcon from '@mui/icons-material/Link'
import MailOutlineIcon from '@mui/icons-material/MailOutline'
import OpenInFullIcon from '@mui/icons-material/OpenInFull'
import libraryApi from '../../api/client/library'
import { categoryLabel, playsAsBoard } from '../../api/common/library-model.mjs'
import LibraryStill, { rememberContent } from '../components/library/gallery/LibraryStill'
import LibraryLiveSlate from '../components/library/LibraryLiveSlate'
import { loadingLabel } from '../components/library/playLoading.mjs'
import { openingStep } from '../components/library/pictureStep.mjs'
import { LIVE_SLATE_WORDS, copyNoteFor, formatChip, fullViewPath, itemSources, kindNameOf, liveSlateHint, liveSlateTakesTouches, showsLiveSlate } from '../components/library/librarySlateModel.mjs'
import AddToSlateDialog from '../components/library/gallery/AddToSlateDialog'
import { LibraryNextSection, useLibraryNext } from '../components/library/LibraryNext'
import { firstStepNotes } from '../components/library/previewFrame.mjs'
import InfographicTables from '../components/library/InfographicTables'
import CoursePage from '../components/learn/coursePage/CoursePage'
import CourseChecking from '../components/learn/coursePage/CourseChecking'
import { coursePlayerPath } from '../components/learn/coursePage/coursePageModel.mjs'
import AddToProjectDialog, { useEditableProjects } from '../components/projects/AddToProjectDialog'
import { canAddToProject } from '../../api/common/project-items.mjs'
import LibraryAddOutlinedIcon from '@mui/icons-material/LibraryAddOutlined'
import usePhoneView from '../common/usePhoneView'
import { PHONE_LIBRARY_COPY, libraryItemUrl, libraryMailto, openMadeSlateEditing, phoneLibraryPlan } from '../common/phoneView.mjs'
import reportLibraryStep from '../components/library/libraryGrowth'
import { countCopy } from '../../api/client/ownCounts'
import reportLibraryDemand from '../components/library/libraryDemand'
import MadeWithSlatebox from '../components/MadeWithSlatebox'
import { globalMessage } from '../jotai/atoms'
import LibraryNextSteps from '../components/library/LibraryNextSteps'
import DownloadPackageButton from '../components/library/packages/DownloadPackageButton'
import { canDownloadPackage, upstreamLine } from '../components/library/packages/packageCopy.mjs'
import { automatedBrowser } from '../../api/common/growth.mjs'
import { readTeamRequest, teamCanvasPath } from '../../api/common/team-start.mjs'
import { recipeInstallPath } from '../../api/common/login-return.mjs'
import { RecipeFace } from '../components/library/gallery/LibraryCard'
import { hasServerPage, markPageDrawn, pageDrawn, serverItemTitle } from '../../api/client/page-drawn.mjs'
import { warmCanvas, warmCanvasProps } from '../../api/client/canvas-warm'
import {
  authorLine, forkErrorText, tellOfCopy, KIND_NAMES, licenseLine, playPath, presentationBadge, previewLabel, provenanceLine, readCopyRequest, actionLabel, itemDocTitle, usesLine, versionLine,
} from '../components/library/gallery/galleryCopy.mjs'

/** How long a component's page waits for its "Say it like this" phrases before it shows without them. */
export const MOVES_WAIT_MS = 2000

/** The phrases a component's board answers in chat ("Say it like this"), each checked on the board by the chat's own parser. */
async function sayItLikeThis(workshop) {
  await Promise.all([import('slateboxjs/workshops/behaviour'), import('slateboxjs/workshops/rules')])
  const lib = await import('../../api/common/library.mjs')
  return lib.pageSayings(workshop).slice(0, 6)
}

/**
 * One library item (library spec §7.1), open to everyone: a slate, presentation or infographic slate as its slate, live
 * on the canvas, read-only, to move around and zoom (LibraryLiveSlate; Open full view is the item's own canvas address,
 * /library/<slug>/slate), anything else as a picture drawn by the one renderer; what it is and who made it, where it came from, its license, and what to do with it. A slate or presentation opens as a
 * private copy; a component is added to a new slate or one of the person's slates, or branched off into a builder
 * slate. A visitor who acts becomes a guest first (libraryApi). slatebox.com links here with ?copy=1, which runs
 * "Open a copy" (a component: on a new slate) once and takes the flag out of the URL. A recipe shows its card (When, Reads,
 * Keeps, Posts) and Use this recipe, which opens the recipe install wizard (/recipes/install/<item>: where it goes, the
 * person's own connections and picks, a preview, Turn on); ?use=1 (older links) goes straight there. A phone can install
 * one too: the wizard works on a phone.
 */
export default function LibraryItem() {
  const { slug } = useParams()
  // the title the server's page shows, set in its place while the item loads (no line-high placeholder under a long one)
  const [arrivalTitle] = useState(() => serverItemTitle(slug))
  const location = useLocation()
  const navigate = useNavigate()
  const tell = useSetAtom(globalMessage)
  const [answer, setAnswer] = useState(null)
  const [error, setError] = useState(null)
  // a public course reports hid: its page says it is being checked (library.get answers course_checking)
  const [checking, setChecking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState(null)
  const [picking, setPicking] = useState(false)
  // Add to project: for someone with a project they can add to (an editor or more).
  const drives = useEditableProjects()
  const [addingToProject, setAddingToProject] = useState(false)
  const [moves, setMoves] = useState([])
  // Use this recipe (?use=1 from older links): the recipe install wizard.
  const useAsked = new URLSearchParams(location.search).get('use') === '1'
  const copyAsked = useRef(readCopyRequest(location.search).copy)
  // A phone opens a copy of anything here (it opens editing there, phoneView.mjs), a smart component's on a new slate
  // of its own, and installs a recipe (growth tick 56; owner 2026-12-03). Picking another slate for a component, Branch
  // off and Add to project stay on larger screens; one calm line says so, beside Copy link and Email me the link.
  const phoneView = usePhoneView()
  const [linkCopied, setLinkCopied] = useState(false)

  useEffect(() => {
    let gone = false
    setAnswer(null)
    setError(null)
    setChecking(false)
    libraryApi.get({ itemId: slug }).then((body) => {
      if (gone) return
      setAnswer(body)
      rememberContent(body.item.id, body.version.content)
      reportLibraryStep('open', body.item, { phone: phoneView })
      reportLibraryDemand('view', body.item)
      document.title = itemDocTitle(body.item)
    }, (err) => {
      if (!gone && err?.error === 'course_checking') setChecking(true)
      if (!gone) setError(err?.error === 'not_found' ? 'This item isn’t in the library. It may have been taken down.' : (err?.reason || 'This item could not be loaded.'))
    })
    return () => { gone = true }
  }, [slug])

  // The server's page of this item (its words in the HTML) gives way once the item or its error is drawn (page-drawn.mjs),
  // and the app's page is laid out hidden until then (holding), so nothing on it moves while it is seen (remaining CLS,
  // 2026-12-15): a course's page waits for its own faces (CoursePage onShown), and a component's for its "Say it like
  // this" phrases (movesFor), which came after the page was drawn and pushed the rows under them down (Lighthouse desktop,
  // /library/reorg-sandbox). Each wait is capped (COURSE_FACES_WAIT_MS, MOVES_WAIT_MS).
  const [courseShown, setCourseShown] = useState(null)
  const [movesFor, setMovesFor] = useState(null)
  const ready = Boolean(answer && (answer.item.kind === 'course' ? courseShown === answer.item.id : !answer.version?.content?.workshop || answer.item.kind !== 'component' || movesFor === answer.item.id))
  const settled = Boolean(ready || error || checking)
  // Held only under the server's page (a first visit): once the app has drawn a page, hiding the next one would show
  // a blank page for up to the caps after a click inside the app (review of fix/remaining-cls-1214).
  const holding = Boolean(answer) && !settled && hasServerPage() && !pageDrawn()
  useEffect(() => { if (settled) markPageDrawn() }, [settled])

  const item = answer?.item
  const version = answer?.version
  const content = version?.content
  // a presentation's next step: its next items and Make your own (LibraryNext.jsx)
  const next = useLibraryNext(item)
  // one column (a phone, a narrow window): a presentation's Play and Open a copy go above its preview
  const oneColumn = useMediaQuery((theme) => theme.breakpoints.down('md'), { noSsr: true })
  const takesTouches = liveSlateTakesTouches({ coarse: useMediaQuery('(pointer: coarse)', { noSsr: true }) })

  useEffect(() => {
    if (item?.kind !== 'component' || !content?.workshop) return undefined
    let gone = false
    const id = item.id
    const done = () => { if (!gone) setMovesFor(id) }
    const cap = setTimeout(done, MOVES_WAIT_MS)
    sayItLikeThis(content.workshop).then(found => { if (!gone) setMoves(found) }, () => {}).finally(done)
    return () => { gone = true; clearTimeout(cap) }
  }, [item?.id, content])

  // "Run it with your team" from slatebox.com (?team=1, team-start.mjs): the copy opens with Share at its team step.
  const teamAsked = useRef(readTeamRequest(location.search).team)

  /** Use the item: a copy of a slate or presentation, or a component on a new slate (no target) or beside a slate's boards. */
  async function use(target, tabletop) {
    setBusy(true)
    setFailure(null)
    // the copy opens on the canvas (a course's, on its project): the canvas is fetched while the copy is made (canvas-warm.js)
    if (item.kind !== 'course') warmCanvas()
    try {
      const made = await libraryApi.fork({ itemId: item.id, ...(tabletop && { tabletop }), ...(target && { targetShareId: target.shareId }) })
      reportLibraryStep('copy', item, { phone: phoneView })
      tellOfCopy(made, tell)
      if (item.kind !== 'course' && item.kind !== 'component') countCopy(made.shareId, 'library')
      setPicking(false)
      if (made.shareId) openMadeSlateEditing(made.shareId)
      // a copied course is a project of the person's own, as its author: its Course tab, where they change it; a slate's
      // copy is the person's own slate, at its own address (library.fork's url), listed under My slates
      if (tabletop && made.projectId) navigate(`/projects/${made.projectId}?tab=course`)
      else navigate(made.projectId ? `/projects/${made.projectId}` : teamCanvasPath(made.shareId, teamAsked.current))
    } catch (err) {
      setFailure(forkErrorText(err))
      setBusy(false)
    }
  }

  // The deep link from slatebox.com: once, then the flag leaves the URL so a reload or Back never copies again.
  // On a phone too (growth tick 56): a component's copy opens on a new slate of its own there.
  useEffect(() => {
    // A crawler or headless browser that runs the page (growth tick 42) reads the item: it never makes a guest, a copy
    // or an enrollment nobody sees. Open a copy and Start course stay on the page for anyone who presses them.
    if (automatedBrowser()) return
    // A course is taken, never copied, from the link: Start course (the player enrolls; nothing is copied), on a phone too.
    if (item?.kind === 'course' && copyAsked.current) {
      copyAsked.current = false
      navigate(coursePlayerPath(item), { replace: true })
      return
    }
    if (!item || !copyAsked.current) return
    copyAsked.current = false
    navigate({ search: readCopyRequest(location.search).rest }, { replace: true })
    use(null)
  }, [item?.id, phoneView])

  // A10: on a phone an infographic's tables are listed under it in words, row by row (its picture prints them too
  // small). Its model (with the comparison kind's cell rule) loads only then, never on a larger screen.
  const [tables, setTables] = useState([])
  const tablesSlate = item && showsLiveSlate(item) && phoneView && content?.slate?.options?.infographic ? content.slate : null
  useEffect(() => {
    setTables([])
    if (!tablesSlate) return undefined
    let on = true
    import('../components/library/infographicTablesModel.mjs').then((m) => { if (on) setTables(m.infographicTables(tablesSlate)) }).catch(() => {})
    return () => { on = false }
  }, [tablesSlate])

  if (error) {
    return (
      <AppPage>
        {checking ? <CourseChecking sx={{ mb: 2 }} /> : <Alert severity="info" sx={{ mb: 2 }}>{error}</Alert>}
        <Button component={RouterLink} to="/library" startIcon={<ArrowBackIcon />}>Back to the library</Button>
      </AppPage>
    )
  }

  // A course has a page of its own (Slatebox Learn, course v2): a hero in its type and era palette, then Overview, Path
  // and About. Start course opens the guided player (an enrollment; the course's slates stay read-only for learners);
  // Copy this course to edit it is library.fork, a project of the person's own.
  if (item?.kind === 'course') {
    return (
      <AppPage>
        <Box data-library-page={holding ? 'holding' : 'shown'} sx={holding ? { visibility: 'hidden' } : undefined}>
        <CoursePage key={item.id} item={item} version={version} content={content} onCopy={() => use(null)} onTabletop={id => use(null, id)} busy={busy} failure={failure} phone={phoneView} onShown={() => setCourseShown(item.id)} />
        {/* the course as a portable package any Slatebox server can bring in (its badge is then that server's to issue) */}
        {canDownloadPackage(item) && !phoneView && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mt: 3, flexWrap: 'wrap' }}>
            <DownloadPackageButton item={item} size="small" />
            <Typography variant="body2" color="text.secondary">Take this course to your own Slatebox server.</Typography>
          </Box>
        )}
        {item.provenance?.upstream && <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }} data-library-upstream="">{upstreamLine(item.provenance.upstream)}</Typography>}
        <Box sx={{ display: 'flex', mt: 3 }}><MadeWithSlatebox surface="library" placement="inline" /></Box>
        </Box>
      </AppPage>
    )
  }

  const from = item && provenanceLine(item)
  // A slate's sources (an infographic slate's facts' web addresses and documents), listed under it: every number keeps its source.
  const sources = item && showsLiveSlate(item) ? itemSources(content) : []
  const live = item && showsLiveSlate(item)
  const chip = formatChip(item)
  const backTo = { to: '/library', label: 'Library' }
  const uses = item && usesLine(item)
  // A slate or infographic published with its presentation: say so, and Play it as published (no copy made).
  const deck = item && presentationBadge(item)
  // On a phone: what the page offers there (phoneLibraryPlan), or null on a larger screen.
  const phonePlan = item ? phoneLibraryPlan({ phone: phoneView, kind: item.kind }) : null
  const itemUrl = item ? libraryItemUrl(typeof window === 'undefined' ? '' : window.location.origin, item.slug || item.id) : ''
  // A presentation plays right here, no copy and no sign-in (/library/<slug>/play): Play leads, Open a copy follows
  // (corpus audit 2026-12-08: the page told people to open a copy to play it and hid Play). On a phone both sit above the preview.
  const isDeck = item?.kind === 'presentation'
  const deckSteps = isDeck ? (content?.deck?.deck?.steps?.length || content?.deck?.viewpoints?.length || item?.preview?.steps || 0) : 0
  const deckActions = (where) => isDeck && (
    <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 1 }} data-library-deck-actions={where}>
      <Button variant="contained" size="large" startIcon={<PlayArrowIcon aria-hidden />} component={RouterLink} to={playPath(item)}
        aria-label={`Play ${item.title}`} sx={{ minHeight: 44 }} data-library-play="" data-library-play-primary="">Play</Button>
      <Button variant="outlined" size="large" startIcon={<ContentCopyIcon aria-hidden />} onClick={() => use(null)} {...warmCanvasProps} disabled={busy} sx={{ minHeight: 44 }}
        data-library-use="">{busy ? 'Opening…' : (phonePlan?.action || actionLabel(item.kind))}</Button>
    </Stack>
  )
  const copyItemLink = async () => {
    reportLibraryDemand('share', item)
    try {
      await navigator.clipboard.writeText(itemUrl)
      setLinkCopied(true)
    } catch {
      // no clipboard here (an older browser, a blocked permission): the address is selectable in a prompt instead
      window.prompt(PHONE_LIBRARY_COPY.copyLink, itemUrl)
    }
  }
  return (
    <AppPage
      titleId="item-title"
      title={item ? item.title : (arrivalTitle || <Skeleton width="40%" />)}
      eyebrow={<Button component={RouterLink} to={backTo.to} startIcon={<ArrowBackIcon />} size="small" sx={{ mb: 1 }}>{backTo.label}</Button>}
    >
      <Box data-library-page={holding ? 'holding' : 'shown'} sx={holding ? { visibility: 'hidden' } : undefined}>
      {/* one column on a phone is minmax(0, 1fr), never 1fr (library item CLS, 2026-12-14): "Say it like this" arrives
          after the page is drawn, and its widest chip stretched a 1fr column past the window (348 -> 382 px on a 412 px
          phone), so every line above it wrapped again and moved (Lighthouse mobile, /library/reorg-sandbox) */}
      <Box sx={{ display: 'grid', gap: { xs: 2, md: 4 }, rowGap: { md: 2 }, gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 3fr) minmax(280px, 2fr)' }, alignItems: 'start' }}>
        <Box sx={{ gridColumn: { md: 1 }, gridRow: { md: 1 } }}>
          {isDeck && oneColumn && <Box sx={{ mb: 1.5 }}>{deckActions('top')}</Box>}
          {item && item.kind === 'recipe' && (
            <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 2, overflow: 'hidden' }} data-recipe-item="">
              <RecipeFace item={item} height={140} />
              <Box component="dl" sx={{ m: 0, p: 2.5, display: 'grid', gridTemplateColumns: 'max-content 1fr', columnGap: 2, rowGap: 1 }}>
                {(content?.card || []).map((line) => <React.Fragment key={line.key}><Typography component="dt" fontWeight={700}>{line.label}</Typography><Typography component="dd" sx={{ m: 0 }}>{line.text}</Typography></React.Fragment>)}
              </Box>
            </Box>
          )}
          {item && item.kind !== 'recipe' && !live && <LibraryStill itemId={item.id} content={content} title={item.title} label={previewLabel(item)} eager fitShape />}
          {/* On a phone an infographic's page is mostly its picture: its action comes first, above it (corpus audit
              2026-12-08: Open a copy sat 1.5 screens down), and a tap on the picture opens the full view to zoom in. */}
          {chip && phoneView && item && (
            <Stack direction="row" spacing={1} sx={{ mb: 1.5, flexWrap: 'wrap', rowGap: 1 }} data-library-phone-actions="">
              <Button variant="contained" startIcon={<ContentCopyIcon />} onClick={() => use(null)} {...warmCanvasProps} disabled={busy} sx={{ minHeight: 44 }} data-library-use-top="">{busy ? 'Opening…' : (phonePlan?.action || actionLabel(item.kind))}</Button>
              {deck && <Button variant="outlined" component={RouterLink} to={deck.play} startIcon={<PlayArrowIcon aria-hidden />} aria-label={deck.playLabel} sx={{ minHeight: 44 }}>Play</Button>}
            </Stack>
          )}
          {/* a slate, presentation or infographic slate: the slate itself, live and read-only (an infographic is usually a tall page: shown taller) */}
          <Box sx={{ position: 'relative' }}>
            {live && content && <LibraryLiveSlate itemId={item.id} content={content} title={item.title} label={previewLabel(item)} loadingLabel={loadingLabel(item)} height={chip ? { xs: 460, sm: 600, md: 720 } : { xs: 300, sm: 420, md: 520 }} frame={firstStepNotes(content)} />}
            {live && content && chip && phoneView && (
              <Box component={RouterLink} to={fullViewPath(item)} aria-label={`${item.title}: ${LIVE_SLATE_WORDS.touch}`} sx={{ position: 'absolute', inset: 0, borderRadius: 1.5 }} data-library-tap-full="" />
            )}
          </Box>
          {!item && <Skeleton variant="rounded" height={420} />}
          {live && (
            <Box sx={{ mt: 1, display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
              <Button size="small" variant="outlined" component={RouterLink} to={fullViewPath(item)} startIcon={<OpenInFullIcon aria-hidden />} data-library-full-view="">{LIVE_SLATE_WORDS.openFull}</Button>
              <Typography variant="caption" color="text.secondary">{liveSlateHint({
                takesTouches, opening: openingStep(content), frame: firstStepNotes(content),
              })}</Typography>
            </Box>
          )}
          {tables.length > 0 && <InfographicTables tables={tables} />}
          {live && sources.length > 0 && (
            <Box component="section" aria-labelledby="sources-heading" sx={{ mt: 2.5 }} data-infographic-sources="" data-library-sources="">
              <Typography id="sources-heading" variant="h6" component="h2" sx={{ fontSize: '1rem', mb: 0.75 }}>Sources</Typography>
              <Box component="ol" sx={{ m: 0, pl: 2.5, typography: 'body2', '& li': { mb: 0.5 } }}>
                {sources.map((source) => (
                  <li key={source.url || source.title}>
                    {source.url
                      ? <Link href={source.url} target="_blank" rel="noopener noreferrer nofollow">{source.title}</Link>
                      : <span>{source.title}</span>}
                  </li>
                ))}
              </Box>
            </Box>
          )}
          {item?.kind === 'presentation' && (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
              {deckSteps ? `${deckSteps} ${deckSteps === 1 ? 'step' : 'steps'}. ` : ''}Play it here, no sign-in needed. Open a copy to change it and present it as your own.
            </Typography>
          )}
          {/* an infographic slate's Play sits beside Open a copy (above it on a phone) */}
          {deck && !chip && (
            <Box sx={{ mt: 1, display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }} data-library-has-presentation="">
              <Typography variant="body2" color="text.secondary">{deck.ariaLabel}. A copy brings it along.</Typography>
              <Button size="small" variant="outlined" component={RouterLink} to={deck.play} startIcon={<PlayArrowIcon aria-hidden />} aria-label={deck.playLabel} data-library-play="">Play</Button>
            </Box>
          )}
        </Box>

        <Box component="section" aria-labelledby="item-title" sx={{ gridColumn: { md: 2 }, gridRow: { md: '1 / span 2' } }}>
          {item ? (
            <>
              <Stack direction="row" spacing={0.75} sx={{ mb: 1, flexWrap: 'wrap', rowGap: 0.5 }}>
                <Chip size="small" label={kindNameOf(item, KIND_NAMES)} />
                {chip && <Chip size="small" variant="outlined" label={chip} data-library-format="" />}
                {item.category && <Chip size="small" variant="outlined" label={categoryLabel(item.category)} component={RouterLink} to={`/library?category=${item.category}`} clickable />}
              </Stack>
              <Typography>{item.summary}</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
                {authorLine(item)}
                {from && <> · {from.text} <Link component={RouterLink} to={`/library/${from.itemId}`} data-provenance>{from.title}</Link></>}
              </Typography>
              {uses && <Typography variant="body2" color="text.secondary">{uses}</Typography>}

              {failure && <Alert severity="warning" sx={{ mt: 2 }}>{failure}</Alert>}
              {isDeck && !oneColumn && <Box sx={{ mt: 2.5 }}>{deckActions('side')}</Box>}
              <Stack direction={{ xs: 'column', sm: 'row', md: 'column', lg: 'row' }} spacing={1} sx={{ mt: isDeck ? 1 : 2.5, ...(isDeck && { '&:empty': { display: 'none' } }) }}>
                {item.kind === 'recipe' ? (
                  <Button variant="contained" startIcon={<AddIcon />} onClick={() => navigate(recipeInstallPath(item.id))} data-library-use>Use this recipe</Button>
                ) : item.kind === 'component' && !phonePlan ? (
                  <Button variant="contained" startIcon={<AddIcon />} onClick={() => setPicking(true)} disabled={busy} data-library-use>{actionLabel(item.kind)}</Button>
                ) : isDeck ? null : (
                  <Button variant="contained" startIcon={<ContentCopyIcon />} onClick={() => use(null)} {...warmCanvasProps} disabled={busy} data-library-use>{busy ? 'Opening…' : (phonePlan?.action || actionLabel(item.kind))}</Button>
                )}
                {canAddToProject(item.kind) && drives?.length > 0 && !phoneView && (
                  <Button variant="outlined" startIcon={<LibraryAddOutlinedIcon />} onClick={() => setAddingToProject(true)} disabled={busy} data-library-add-project>Add to project</Button>
                )}
                {item.kind === 'component' && !phonePlan && (
                  <Button variant="outlined" startIcon={<CallSplitIcon />} component={RouterLink} to={`/new#build=${encodeURIComponent(item.id)}`} data-library-branch>Branch off</Button>
                )}
                {item.kind === 'component' && item.publishedVersion && playsAsBoard(content) && (
                  <Button variant="outlined" component={RouterLink} to={playPath(item)} startIcon={<PlayArrowIcon aria-hidden />} aria-label={`Play ${item.title}`} data-library-play-board="">Play</Button>
                )}
                {chip && deck && !phoneView && (
                  <Button variant="outlined" component={RouterLink} to={deck.play} startIcon={<PlayArrowIcon aria-hidden />} aria-label={deck.playLabel} data-library-play-top="">Play</Button>
                )}
                {canDownloadPackage(item) && !phoneView && <DownloadPackageButton item={item} />}
              </Stack>
              <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1 }}>
                {phonePlan?.caption || (item.kind === 'recipe'
                  ? 'You pick where it goes and connect your own; nothing of its author\'s comes along. You see what it makes before anything is saved.'
                  : item.kind === 'component'
                    ? 'Branch off to change how it works by chatting with Slatebox, then share your version with the library.'
                    : item.kind === 'slate' || item.kind === 'infographic'
                      ? copyNoteFor(item)
                      : 'Your copy is private to you until you share it.')}
              </Typography>
              {phonePlan?.later && (
                <Box sx={{ mt: 2 }} data-library-phone="">
                  <Typography variant="body2" color="text.secondary">{phonePlan.later}</Typography>
                  <Stack direction="row" spacing={1} sx={{ mt: 1, flexWrap: 'wrap', rowGap: 1 }}>
                    <Button size="small" variant="outlined" startIcon={<LinkIcon aria-hidden />} onClick={copyItemLink} sx={{ minHeight: 44 }} aria-live="polite" data-library-copy-link="">
                      {linkCopied ? PHONE_LIBRARY_COPY.copied : PHONE_LIBRARY_COPY.copyLink}
                    </Button>
                    <Button size="small" variant="outlined" startIcon={<MailOutlineIcon aria-hidden />} component="a" href={libraryMailto({ url: itemUrl, title: item.title })} sx={{ minHeight: 44 }} data-library-email-link="">
                      {PHONE_LIBRARY_COPY.emailLink}
                    </Button>
                  </Stack>
                </Box>
              )}

              {item.description && <Typography sx={{ mt: 3, whiteSpace: 'pre-line' }}>{item.description}</Typography>}

              <Box component="dl" sx={{ mt: 3, display: 'grid', gridTemplateColumns: 'max-content 1fr', columnGap: 2, rowGap: 0.5, typography: 'body2', '& dt': { color: 'text.secondary' }, '& dd': { m: 0 } }}>
                <dt>Kind</dt><dd>{kindNameOf(item, KIND_NAMES)}{chip ? ` (${chip.toLowerCase()})` : ''}</dd>
                {item.category && <><dt>Category</dt><dd>{categoryLabel(item.category)}</dd></>}
                <dt>Version</dt><dd>{versionLine(item, version) || '—'}</dd>
                <dt>License</dt><dd data-library-license>{licenseLine(item)}</dd>
                {item.provenance?.upstream && <><dt>Based on</dt><dd data-library-upstream="">{upstreamLine(item.provenance.upstream).replace(/^Based on /, '')}</dd></>}
              </Box>
            </>
          ) : null}
          {/* Nothing here until the item is in (library item CLS, 2026-12-14): the server's page covers this one until
              then (page-drawn.mjs), so a placeholder is never seen, but on one column its lines sat under the first
              column's placeholder and moved down when the item came, a layout shift of 0.02 on a phone (Lighthouse). */}
        </Box>
        {moves.length > 0 && (
          <Box component="section" aria-labelledby="say-heading" sx={{ gridColumn: { md: 1 }, gridRow: { md: 2 } }}>
            <Typography id="say-heading" variant="h6" component="h2" sx={{ fontSize: '1rem', mb: 1 }}>Say it like this</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>Once it is on your slate, ask Slatebox in chat:</Typography>
            <Stack component="ul" spacing={0.75} sx={{ listStyle: 'none', p: 0, m: 0 }}>
              {moves.map(move => (
                <Box component="li" key={move.text} sx={{ display: 'flex', gap: 1, alignItems: 'baseline', flexWrap: 'wrap' }}>
                  <Chip size="small" variant="outlined" label={`“${move.text}”`} sx={{ maxWidth: '100%', height: 'auto', minHeight: 24, '& .MuiChip-label': { whiteSpace: 'normal', py: 0.25 } }} />
                  {move.words && <Typography variant="caption" color="text.secondary">{move.words}</Typography>}
                </Box>
              ))}
            </Stack>
          </Box>
        )}
      </Box>
      {/* where to go next: an infographic's related items and making one of your own (nextSteps.mjs nextStepsFor);
          a presentation's next items from the library (resolveNext) */}
      {item && !isDeck && <LibraryNextSteps item={item} />}
      {isDeck && <LibraryNextSection next={next} />}
      {/* "Made with Slatebox" (made-with.mjs): a published item is open to everyone. */}
      {item && <Box sx={{ display: 'flex' }}><MadeWithSlatebox surface="library" placement="inline" /></Box>}
      {item && <AddToSlateDialog open={picking} title={item.title} busy={busy} onPick={use} onClose={() => setPicking(false)} />}
      {item && canAddToProject(item.kind) && drives?.length > 0 && (
        <AddToProjectDialog open={addingToProject} item={item} drives={drives} onClose={() => setAddingToProject(false)}
          onAdded={(made) => { setAddingToProject(false); tellOfCopy(made, tell); navigate(`/canvas/${made.shareId}`) }} />
      )}
      {item?.kind === 'recipe' && useAsked && <Navigate to={recipeInstallPath(item.id)} replace />}
      </Box>
    </AppPage>
  )
}
