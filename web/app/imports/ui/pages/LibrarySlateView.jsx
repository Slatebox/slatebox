// A library item's own canvas address (/library/<slug>/slate, infographics-as-native-slates spec §2.2): the item's slate
// across the whole window (over the app's bar, as Present is), read-only, to move around and zoom (LibraryLiveSlate), with the way back to its page and
// Open a copy. Read with library.get (signed out too: looking never makes anyone a guest); no slate document is made to
// show it. Items whose content is not a slate (a component, a course, a recipe) go to their page.
import React, { useCallback, useEffect, useState } from 'react'
import { useSetAtom } from 'jotai'
import Box from '@mui/material/Box'
import Portal from '@mui/material/Portal'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import Alert from '@mui/material/Alert'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import { Navigate, Link as RouterLink, useNavigate, useParams } from '../router'
import library from '../../api/client/library'
import LibraryLiveSlate from '../components/library/LibraryLiveSlate'
import { PlayLoading } from '../components/SlateLoading'
import { loadingLabel } from '../components/library/playLoading.mjs'
import { LIVE_SLATE_WORDS, copyDestination, formatChip, itemPagePath, showsLiveSlate } from '../components/library/librarySlateModel.mjs'
import { forkErrorText, itemDocTitle, tellOfCopy } from '../components/library/gallery/galleryCopy.mjs'
import { openMadeSlateEditing } from '../common/phoneView.mjs'
import reportLibraryStep from '../components/library/libraryGrowth'
import { countCopy } from '../../api/client/ownCounts'
import MadeWithSlatebox from '../components/MadeWithSlatebox'
import { globalMessage } from '../jotai/atoms'
import { warmCanvas, warmCanvasProps } from '../../api/client/canvas-warm'

export default function LibrarySlateView() {
  const { slug } = useParams()
  const navigate = useNavigate()
  const tell = useSetAtom(globalMessage)
  const [answer, setAnswer] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let gone = false
    setAnswer(null)
    setError(null)
    library.get({ itemId: slug }).then((body) => {
      if (gone) return
      setAnswer(body)
      document.title = itemDocTitle(body.item)
    }, (err) => {
      if (!gone) setError(err?.error === 'not_found' ? 'This item isn’t in the library. It may have been taken down.' : (err?.reason || 'This item could not be loaded.'))
    })
    return () => { gone = true }
  }, [slug])

  const item = answer?.item
  const content = answer?.version?.content

  const openCopy = useCallback(async () => {
    setBusy(true)
    setError(null)
    // the copy opens on the canvas: fetched while the copy is made (canvas-warm.js)
    warmCanvas()
    try {
      const made = await library.fork({ itemId: item.id })
      tellOfCopy(made, tell)
      reportLibraryStep('copy', item, {})
      countCopy(made.shareId, 'library')
      if (made.shareId) openMadeSlateEditing(made.shareId)
      navigate(copyDestination(made))
    } catch (err) {
      setError(forkErrorText(err))
      setBusy(false)
    }
  }, [item, navigate, tell])

  if (item && !showsLiveSlate(item)) return <Navigate to={itemPagePath(item.slug || item.id)} replace />
  const chip = formatChip(item)
  return (
    <Portal>
    <Box sx={{ position: 'fixed', inset: 0, zIndex: (theme) => theme.zIndex.modal, display: 'flex', flexDirection: 'column', bgcolor: 'background.default' }} data-library-slate-view={item?.id || ''}>
      <Box component="header" sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 2, py: 1, borderBottom: 1, borderColor: 'divider', flexWrap: 'wrap' }}>
        <Button component={RouterLink} to={itemPagePath(slug)} startIcon={<ArrowBackIcon />} size="small" data-library-slate-back="">{LIVE_SLATE_WORDS.back}</Button>
        <Typography component="h1" variant="subtitle1" sx={{ fontWeight: 700, flex: '1 1 auto', minWidth: 0 }} noWrap>{item?.title || ''}</Typography>
        {chip && <Typography variant="caption" color="text.secondary">{chip}</Typography>}
        <Typography variant="caption" color="text.secondary" sx={{ display: { xs: 'none', md: 'block' } }}>{LIVE_SLATE_WORDS.readOnly}</Typography>
        {item && <Button variant="contained" size="small" startIcon={<ContentCopyIcon />} onClick={openCopy} {...warmCanvasProps} disabled={busy} data-library-use="">{busy ? 'Opening…' : 'Open a copy'}</Button>}
      </Box>
      {error && <Alert severity="warning" sx={{ m: 2 }}>{error}</Alert>}
      <Box sx={{ position: 'relative', flex: 1, minHeight: 0 }}>
        {content && <LibraryLiveSlate itemId={item.id} content={content} title={item.title} loadingLabel={loadingLabel(item)} fill />}
        {/* the item is read first: the Slatebox mark from the first paint, then the live slate's own while it draws */}
        {!answer && !error && <PlayLoading label="Loading slate" fixed={false} />}
        {/* "Made with Slatebox · Make your own" (made-with.mjs): a published item is open to everyone */}
        {content && <MadeWithSlatebox surface="library" />}
      </Box>
    </Box>
    </Portal>
  )
}
