import React, { useEffect, useRef, useState } from 'react'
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
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import AddIcon from '@mui/icons-material/Add'
import CallSplitIcon from '@mui/icons-material/CallSplit'
import PlayArrowIcon from '@mui/icons-material/PlayArrow'
import libraryApi from '../../api/client/library'
import { categoryLabel } from '../../api/common/library-model.mjs'
import LibraryStill, { rememberContent } from '../components/library/gallery/LibraryStill'
import AddToSlateDialog from '../components/library/gallery/AddToSlateDialog'
import CoursePage from '../components/learn/coursePage/CoursePage'
import CourseChecking from '../components/learn/coursePage/CourseChecking'
import { coursePlayerPath } from '../components/learn/coursePage/coursePageModel.mjs'
import AddToProjectDialog, { useEditableProjects } from '../components/projects/AddToProjectDialog'
import { canAddToProject } from '../../api/common/project-items.mjs'
import LibraryAddOutlinedIcon from '@mui/icons-material/LibraryAddOutlined'
import usePhoneView from '../common/usePhoneView'
import { openMadeSlateEditing } from '../common/phoneView.mjs'
import MadeWithSlatebox from '../components/MadeWithSlatebox'
import { automatedBrowser } from '../../api/common/growth.mjs'
import { readTeamRequest, teamCanvasPath } from '../../api/common/team-start.mjs'
import { recipeInstallPath } from '../../api/common/login-return.mjs'
import { RecipeFace } from '../components/library/gallery/LibraryCard'
import {
  authorLine, forkErrorText, KIND_NAMES, licenseLine, presentationBadge, previewLabel, provenanceLine, readCopyRequest, actionLabel, usesLine, versionLine,
} from '../components/library/gallery/galleryCopy.mjs'

/** The phrases a component's board answers in chat ("Say it like this"), each checked on the board by the chat's own parser. */
async function sayItLikeThis(workshop) {
  await Promise.all([import('slateboxjs/workshops/behaviour'), import('slateboxjs/workshops/rules')])
  const lib = await import('../../api/common/library.mjs')
  return lib.boardMoves(workshop).slice(0, 6)
}

/**
 * One library item (library spec §7.1), open to everyone: a large read-only picture drawn by the one renderer, what
 * it is and who made it, where it came from, its license, and what to do with it. A slate or presentation opens as a
 * private copy; a component is added to a new slate or one of the person's slates, or branched off into a builder
 * slate. A visitor who acts becomes a guest first (libraryApi). slatebox.com links here with ?copy=1, which runs
 * "Open a copy" (a component: on a new slate) once and takes the flag out of the URL. A recipe shows its card (When, Reads,
 * Keeps, Posts) and Use this recipe, which opens the recipe install wizard (/recipes/install/<item>: where it goes, the
 * person's own connections and picks, a preview, Turn on); ?use=1 (older links) goes straight there. A phone can install
 * one too: the wizard works on a phone.
 */
export default function LibraryItem() {
  const { slug } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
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
  // A phone opens a copy of a slate, template or example (it opens editing there, phoneView.mjs) and installs a
  // recipe; adding a component to a slate and starting a course wait for a larger screen, as does Add to project.
  const phoneView = usePhoneView()
  const phoneWaits = (kind) => phoneView && (kind === 'component' || kind === 'course')

  // The item's title is the tab's while the page is open; leaving (to a copy, say) gives the tab its title back.
  useEffect(() => {
    const before = document.title
    return () => { document.title = before }
  }, [])

  useEffect(() => {
    let gone = false
    setAnswer(null)
    setError(null)
    setChecking(false)
    libraryApi.get({ itemId: slug }).then((body) => {
      if (gone) return
      setAnswer(body)
      rememberContent(body.item.id, body.version.content)
      document.title = `${body.item.title} · Library · Slatebox`
    }, (err) => {
      if (!gone && err?.error === 'course_checking') setChecking(true)
      if (!gone) setError(err?.error === 'not_found' ? 'This item isn’t in the library. It may have been taken down.' : (err?.reason || 'This item could not be loaded.'))
    })
    return () => { gone = true }
  }, [slug])

  const item = answer?.item
  const version = answer?.version
  const content = version?.content

  useEffect(() => {
    if (item?.kind !== 'component' || !content?.workshop) return undefined
    let gone = false
    sayItLikeThis(content.workshop).then(found => { if (!gone) setMoves(found) }, () => {})
    return () => { gone = true }
  }, [item?.id, content])

  // "Run it with your team" from slatebox.com (?team=1, team-start.mjs): the copy opens with Share at its team step.
  const teamAsked = useRef(readTeamRequest(location.search).team)

  /** Use the item: a copy of a slate or presentation, or a component on a new slate (no target) or beside a slate's boards. */
  async function use(target) {
    setBusy(true)
    setFailure(null)
    try {
      const made = await libraryApi.fork({ itemId: item.id, ...(target && { targetShareId: target.shareId }) })
      setPicking(false)
      if (made.shareId) openMadeSlateEditing(made.shareId)
      // a copied course is a project of the person's own, as its author: its Course tab, where they change it
      navigate(made.projectId ? `/projects/${made.projectId}` : teamCanvasPath(made.shareId, teamAsked.current))
    } catch (err) {
      setFailure(forkErrorText(err))
      setBusy(false)
    }
  }

  // The deep link from slatebox.com: once, then the flag leaves the URL so a reload or Back never copies again.
  // Not on a phone for what waits for a larger screen there: the flag stays, so the same link opened on a computer still uses it.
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
    if (!item || !copyAsked.current || phoneWaits(item.kind)) return
    copyAsked.current = false
    navigate({ search: readCopyRequest(location.search).rest }, { replace: true })
    use(null)
  }, [item?.id, phoneView])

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
        <CoursePage item={item} version={version} content={content} onCopy={() => use(null)} busy={busy} failure={failure} phone={phoneView} />
        <Box sx={{ display: 'flex', mt: 3 }}><MadeWithSlatebox surface="library" placement="inline" /></Box>
      </AppPage>
    )
  }

  const from = item && provenanceLine(item)
  const uses = item && usesLine(item)
  // A slate or infographic published with its presentation: say so, and Play it as published (no copy made).
  const deck = item && presentationBadge(item)
  return (
    <AppPage
      titleId="item-title"
      title={item ? item.title : <Skeleton width="40%" />}
      eyebrow={<Button component={RouterLink} to="/library" startIcon={<ArrowBackIcon />} size="small" sx={{ mb: 1 }}>Library</Button>}
    >
      <Box sx={{ display: 'grid', gap: { xs: 2, md: 4 }, rowGap: { md: 2 }, gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 3fr) minmax(280px, 2fr)' }, alignItems: 'start' }}>
        <Box sx={{ gridColumn: { md: 1 }, gridRow: { md: 1 } }}>
          {item && item.kind === 'recipe' && (
            <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 2, overflow: 'hidden' }} data-recipe-item="">
              <RecipeFace item={item} height={140} />
              <Box component="dl" sx={{ m: 0, p: 2.5, display: 'grid', gridTemplateColumns: 'max-content 1fr', columnGap: 2, rowGap: 1 }}>
                {(content?.card || []).map((line) => <React.Fragment key={line.key}><Typography component="dt" fontWeight={700}>{line.label}</Typography><Typography component="dd" sx={{ m: 0 }}>{line.text}</Typography></React.Fragment>)}
              </Box>
            </Box>
          )}
          {item && item.kind !== 'recipe' && <LibraryStill itemId={item.id} content={content} title={item.title} label={previewLabel(item)} height={{ xs: 260, sm: 380, md: 480 }} eager fitShape />}
          {!item && <Skeleton variant="rounded" height={420} />}
          {item?.kind === 'presentation' && (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
              {content?.deck?.viewpoints?.length ? `${content.deck.viewpoints.length} steps. ` : ''}Open a copy to play it, change it and present it as your own.
            </Typography>
          )}
          {deck && (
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
                <Chip size="small" label={KIND_NAMES[item.kind]} />
                {item.category && <Chip size="small" variant="outlined" label={categoryLabel(item.category)} component={RouterLink} to={`/library?category=${item.category}`} clickable />}
              </Stack>
              <Typography>{item.summary}</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
                {authorLine(item)}
                {from && <> · {from.text} <Link component={RouterLink} to={`/library/${from.itemId}`} data-provenance>{from.title}</Link></>}
              </Typography>
              {uses && <Typography variant="body2" color="text.secondary">{uses}</Typography>}

              {failure && <Alert severity="warning" sx={{ mt: 2 }}>{failure}</Alert>}
              {phoneWaits(item.kind) ? (
                <Typography color="text.secondary" sx={{ mt: 2.5 }} data-library-phone>Open this on a larger screen to use it.</Typography>
              ) : (<>
              <Stack direction={{ xs: 'column', sm: 'row', md: 'column', lg: 'row' }} spacing={1} sx={{ mt: 2.5 }}>
                {item.kind === 'recipe' ? (
                  <Button variant="contained" startIcon={<AddIcon />} onClick={() => navigate(recipeInstallPath(item.id))} data-library-use>Use this recipe</Button>
                ) : item.kind === 'component' ? (
                  <Button variant="contained" startIcon={<AddIcon />} onClick={() => setPicking(true)} disabled={busy} data-library-use>{actionLabel(item.kind)}</Button>
                ) : (
                  <Button variant="contained" startIcon={<ContentCopyIcon />} onClick={() => use(null)} disabled={busy} data-library-use>{busy ? 'Opening…' : actionLabel(item.kind)}</Button>
                )}
                {canAddToProject(item.kind) && drives?.length > 0 && !phoneView && (
                  <Button variant="outlined" startIcon={<LibraryAddOutlinedIcon />} onClick={() => setAddingToProject(true)} disabled={busy} data-library-add-project>Add to project</Button>
                )}
                {item.kind === 'component' && (
                  <Button variant="outlined" startIcon={<CallSplitIcon />} component={RouterLink} to={`/new#build=${encodeURIComponent(item.id)}`} data-library-branch>Branch off</Button>
                )}
              </Stack>
              <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1 }}>
                {item.kind === 'recipe'
                  ? 'You pick where it goes and connect your own; nothing of its author\'s comes along. You see what it makes before anything is saved.'
                  : item.kind === 'component'
                    ? 'Branch off to change how it works by chatting with Slatebox, then share your version with the library.'
                    : item.kind === 'infographic'
                      ? 'Your copy is an infographic you can edit: its look, sections and facts with their sources come along. It is private to you until you share it.'
                      : 'Your copy is private to you until you share it.'}
              </Typography>
              </>)}

              {item.description && <Typography sx={{ mt: 3, whiteSpace: 'pre-line' }}>{item.description}</Typography>}

              <Box component="dl" sx={{ mt: 3, display: 'grid', gridTemplateColumns: 'max-content 1fr', columnGap: 2, rowGap: 0.5, typography: 'body2', '& dt': { color: 'text.secondary' }, '& dd': { m: 0 } }}>
                <dt>Kind</dt><dd>{KIND_NAMES[item.kind]}</dd>
                {item.category && <><dt>Category</dt><dd>{categoryLabel(item.category)}</dd></>}
                <dt>Version</dt><dd>{versionLine(item, version) || '—'}</dd>
                <dt>License</dt><dd data-library-license>{licenseLine(item)}</dd>
              </Box>
            </>
          ) : (
            <><Skeleton /><Skeleton width="80%" /></>
          )}
        </Box>
        {moves.length > 0 && (
          <Box component="section" aria-labelledby="say-heading" sx={{ gridColumn: { md: 1 }, gridRow: { md: 2 } }}>
            <Typography id="say-heading" variant="h6" component="h2" sx={{ fontSize: '1rem', mb: 1 }}>Say it like this</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>Once it is on your slate, ask Slatebox in chat:</Typography>
            <Stack component="ul" spacing={0.75} sx={{ listStyle: 'none', p: 0, m: 0 }}>
              {moves.map(move => (
                <Box component="li" key={move.text} sx={{ display: 'flex', gap: 1, alignItems: 'baseline', flexWrap: 'wrap' }}>
                  <Chip size="small" variant="outlined" label={`“${move.text}”`} />
                  {move.words && <Typography variant="caption" color="text.secondary">{move.words}</Typography>}
                </Box>
              ))}
            </Stack>
          </Box>
        )}
      </Box>
      {/* "Made with Slatebox" (made-with.mjs): a published item is open to everyone. */}
      {item && <Box sx={{ display: 'flex' }}><MadeWithSlatebox surface="library" placement="inline" /></Box>}
      {item && <AddToSlateDialog open={picking} title={item.title} busy={busy} onPick={use} onClose={() => setPicking(false)} />}
      {item && canAddToProject(item.kind) && drives?.length > 0 && (
        <AddToProjectDialog open={addingToProject} item={item} drives={drives} onClose={() => setAddingToProject(false)}
          onAdded={(made) => { setAddingToProject(false); navigate(`/canvas/${made.shareId}`) }} />
      )}
      {item?.kind === 'recipe' && useAsked && <Navigate to={recipeInstallPath(item.id)} replace />}
    </AppPage>
  )
}
