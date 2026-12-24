// A presentation's next step (nextSteps.mjs): "Keep going" under the item page, and in the player's bar on the
// deck's last step (with a small burst of confetti, or a still "well done" with reduced motion: ui/delight celebrate).
// Each offers the deck's next items, read from the library, and Make your own.
import React, { useEffect, useRef, useState } from 'react'
import { Link as RouterLink } from '../../router'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import SlideshowOutlinedIcon from '@mui/icons-material/SlideshowOutlined'
import InsightsOutlinedIcon from '@mui/icons-material/InsightsOutlined'
import SchoolOutlinedIcon from '@mui/icons-material/SchoolOutlined'
import AutoAwesomeOutlinedIcon from '@mui/icons-material/AutoAwesomeOutlined'
import ReplayIcon from '@mui/icons-material/Replay'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import CloseIcon from '@mui/icons-material/Close'
import libraryApi from '../../../api/client/library'
import reportLibraryDemand from './libraryDemand'
import { MAKE_YOUR_OWN, NEXT_WORDS, kindsToRead, listQueryFor, resolveNext } from './nextSteps.mjs'
import { solidsHere } from '../../../api/common/solids/flag.mjs'

const CELEBRATED = new Set()
const KIND_ICONS = { presentation: SlideshowOutlinedIcon, infographic: InsightsOutlinedIcon, course: SchoolOutlinedIcon }

/** The next items for a published presentation (empty until read, and for anything else). */
export function useLibraryNext(item) {
  const [next, setNext] = useState([])
  useEffect(() => {
    if (!item?.slug || item.kind !== 'presentation') { setNext([]); return undefined }
    let gone = false
    const kinds = kindsToRead(item.slug)
    Promise.all(kinds.map((kind) => libraryApi.list(listQueryFor(kind)).then((answer) => [kind, answer?.items || []], () => [kind, []])))
      .then((pairs) => { if (!gone) setNext(resolveNext(item, Object.fromEntries(pairs))) })
    return () => { gone = true }
  }, [item?.id, item?.slug])
  return next
}

function NextCard({ entry, dark = false }) {
  const Icon = KIND_ICONS[entry.kind] || SlideshowOutlinedIcon
  return (
    <Box component={RouterLink} to={entry.href} data-library-next={entry.slug} data-library-next-kind={entry.kind}
      sx={{
        display: 'flex', gap: 1.5, alignItems: 'flex-start', p: 1.5, borderRadius: 1.5, textDecoration: 'none', color: 'inherit', minHeight: 44,
        border: 1, borderColor: dark ? 'rgba(255,255,255,0.18)' : 'divider', bgcolor: dark ? 'rgba(255,255,255,0.06)' : 'background.paper',
        transition: 'border-color 120ms, transform 120ms', '&:hover, &:focus-visible': { borderColor: dark ? '#fff' : 'primary.main', transform: 'translateY(-1px)' },
      }}>
      <Box sx={{ flex: '0 0 40px', height: 40, borderRadius: '50%', display: 'grid', placeItems: 'center', bgcolor: dark ? 'rgba(255,255,255,0.12)' : 'action.hover' }}>
        <Icon aria-hidden fontSize="small" />
      </Box>
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="overline" sx={{ lineHeight: 1.4, opacity: 0.75, display: 'block' }}>{NEXT_WORDS.kinds[entry.kind] || entry.kind}</Typography>
        <Typography sx={{ fontWeight: 700, lineHeight: 1.3 }}>{entry.title}</Typography>
        {!dark && entry.summary && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{entry.summary}</Typography>
        )}
      </Box>
    </Box>
  )
}

function MakeYourOwn({ dark = false, level = false }) {
  return (
    <Box component={RouterLink} to={MAKE_YOUR_OWN.to} data-library-make-own=""
      sx={{
        display: 'flex', gap: 1.5, alignItems: level ? 'center' : 'flex-start', p: 1.5, borderRadius: 1.5, textDecoration: 'none', color: 'inherit', minHeight: 44,
        border: 1, borderStyle: 'dashed', borderColor: dark ? 'rgba(255,255,255,0.35)' : 'primary.main',
        '&:hover, &:focus-visible': { bgcolor: dark ? 'rgba(255,255,255,0.08)' : 'action.hover' },
      }}>
      <Box sx={{ flex: '0 0 40px', height: 40, borderRadius: '50%', display: 'grid', placeItems: 'center', bgcolor: dark ? 'rgba(255,255,255,0.12)' : 'primary.main', color: dark ? 'inherit' : 'primary.contrastText' }}>
        <AutoAwesomeOutlinedIcon aria-hidden fontSize="small" />
      </Box>
      <Box sx={{ minWidth: 0 }}>
        <Typography sx={{ fontWeight: 700, lineHeight: 1.3 }}>{MAKE_YOUR_OWN.label}</Typography>
        {!dark && <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>{MAKE_YOUR_OWN.line}</Typography>}
      </Box>
    </Box>
  )
}

/** "Keep going" on a presentation's page: its next items and Make your own. */
export function LibraryNextSection({ next }) {
  return (
    <Box component="section" aria-labelledby="next-heading" sx={{ mt: { xs: 3, md: 4 } }} data-library-keep-going="">
      <Typography id="next-heading" variant="h6" component="h2" sx={{ mb: 1.5 }}>{NEXT_WORDS.heading}</Typography>
      <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr))' } }}>
        {next.map((entry) => <NextCard key={entry.slug} entry={entry} />)}
        <MakeYourOwn />
      </Box>
    </Box>
  )
}

/**
 * The player's last step on a library presentation (/library/<slug>/play): it celebrates once and puts "Keep going" in
 * the player's own bar, where it covers nothing of the closing step. Pressed, it opens over the bar: Open a copy, Play
 * again, the next items and Make your own. In another page's frame it shows nothing. Where 3D is not turned on the panel
 * is over the stage and open, as it was before.
 */
export function LibraryPlayEnd({ item, onReplay }) {
  // Played inside another page's frame (slatebox.com's showcase players): that page has its own next step, and a link
  // here would open inside its small frame, so nothing shows.
  const [framed] = useState(() => { try { return window.self !== window.top } catch { return true } })
  const next = useLibraryNext(framed ? null : item)
  const [inBar] = useState(solidsHere)
  const [open, setOpen] = useState(!inBar)
  const button = useRef(null)
  // the deck's last step reached: library demand's complete (inside another page's frame too; once per deck in a tab)
  useEffect(() => { if (item?.id) reportLibraryDemand('complete', item) }, [item?.id])
  useEffect(() => {
    // once per deck while the page is open: playing it again ends without a second burst
    if (framed || !item?.slug || CELEBRATED.has(item.slug)) return
    CELEBRATED.add(item.slug)
    import('../../delight').then(({ celebrate }) => celebrate({ size: 'small', reason: 'done' })).catch(() => {})
  }, [item?.slug])
  if (framed || !item) return null
  const close = () => { setOpen(false); button.current?.focus() }
  return (
    <>
      {inBar && <Button ref={button} variant="contained" color="inherit" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="dialog" data-library-play-end-open=""
        sx={{ color: '#111', bgcolor: '#fff', '&:hover': { bgcolor: '#e6e6e6' }, minHeight: 40, px: 2, borderRadius: '999px', fontWeight: 700, whiteSpace: 'nowrap', boxShadow: 'none' }}>
        {NEXT_WORDS.heading}
      </Button>}
      {open && (
        <Box role="dialog" aria-modal="false" aria-labelledby="play-end-heading" data-library-play-end=""
          onKeyDown={inBar ? (event) => { if (event.key === 'Escape') { event.stopPropagation(); close() } } : undefined}
          sx={{
            position: 'absolute', zIndex: 13, overflowY: 'auto', p: 2, borderRadius: 2, color: '#fff', backdropFilter: 'blur(6px)', boxShadow: 6,
            ...(inBar
              ? { bottom: 'calc(100% + 8px)', left: '50%', transform: 'translateX(-50%)', width: 'min(360px, calc(100vw - 16px))', boxSizing: 'border-box', maxHeight: 'calc(100vh - 120px)', textAlign: 'left', bgcolor: 'rgba(12, 14, 20, 0.94)' }
              : { top: { xs: 8, sm: 16 }, right: { xs: 8, sm: 16 }, left: { xs: 8, sm: 'auto' }, width: { sm: 360 }, maxHeight: 'calc(100% - 96px)', bgcolor: 'rgba(12, 14, 20, 0.88)' }),
          }}>
          <Box sx={{ display: 'flex', alignItems: inBar ? 'center' : 'flex-start', gap: 1 }}>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography id="play-end-heading" sx={{ fontWeight: 800 }}>{NEXT_WORDS.end}</Typography>
              <Typography variant="body2" sx={{ opacity: 0.8 }}>{item.title}</Typography>
            </Box>
            <IconButton size="small" autoFocus={inBar} onClick={close} aria-label="Close" sx={{ color: 'inherit', mt: inBar ? 0 : -0.5, mr: -0.5 }}><CloseIcon fontSize="small" /></IconButton>
          </Box>
          <Box sx={{ gap: 1, mt: 1.5, ...(inBar ? { display: 'grid', gridTemplateColumns: '1fr 1fr' } : { display: 'flex', flexWrap: 'wrap' }) }}>
            <Button size="small" variant="contained" color="inherit" sx={{ color: '#111', bgcolor: '#fff', '&:hover': { bgcolor: '#e6e6e6' }, minHeight: 36 }} startIcon={<ContentCopyIcon aria-hidden />}
              component={RouterLink} to={`/library/${encodeURIComponent(item.slug)}?copy=1`} data-library-play-end-copy="">{NEXT_WORDS.copy}</Button>
            <Button size="small" variant="outlined" sx={{ color: 'inherit', borderColor: 'rgba(255,255,255,0.5)', minHeight: 36 }} startIcon={<ReplayIcon aria-hidden />}
              onClick={() => { setOpen(false); onReplay?.() }} data-library-play-end-replay="">{NEXT_WORDS.replay}</Button>
          </Box>
          {!inBar && <Typography variant="overline" component="h2" sx={{ display: 'block', mt: 2, mb: 0.75, opacity: 0.75 }}>{NEXT_WORDS.heading}</Typography>}
          <Box sx={{ display: 'grid', gap: 1, mt: inBar ? 1.5 : 0 }}>
            {next.map((entry) => <NextCard key={entry.slug} entry={entry} dark />)}
            <MakeYourOwn dark level={inBar} />
          </Box>
        </Box>
      )}
    </>
  )
}
