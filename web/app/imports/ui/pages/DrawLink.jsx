// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// /draw#d=... : a diagram someone's agent drew, opened from a link with no sign-up (skills/draw-diagram). The diagram
// is in the link's fragment, which a browser never sends: this page reads it (common/draw-link/read.mjs), draws it with
// the engine and stores nothing. Edit, Share, or a press on a note keeps it: the visitor becomes a guest, the server
// makes the slate from the same text (server/methods/draw-link.js: the same link is the same slate) and the canvas opens.
//
// Someone who opens a link sees the same page without the app: the server's words and a small painter of its own
// (server/first-load/draw-shell.mjs, api/client/draw-page/). The app starts there when they press Edit, Share or a note,
// and this page then only keeps the diagram, under that one. It draws the link itself when they come back to it from the
// canvas, and where the first page could not.
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { useSetAtom } from 'jotai'
import { Link, useLocation, useNavigate } from '../router'
import CONSTANTS from '../../api/common/constants'
import { browserPause } from '../../api/client/boot-slices.mjs'
import { slicedImport } from '../../api/client/sliced-import-meteor'
import createAnonymousUser from '../../api/client/createAnonymousUser'
import { madeHere, startWait } from '../../api/client/startWait'
import { guestRefusal } from '../../api/common/guest-refusal.mjs'
import { dropFirstPage, firstPage } from '../../api/common/draw-hand-off.mjs'
import { readDrawLink } from '../../api/common/draw-link/read.mjs'
import reportDrawStep from '../common/drawLinkGrowth'
import { openMadeSlateEditing } from '../common/phoneView.mjs'
import { useAppMode } from '../common/useCanvasTheme'
import { CANVAS } from '../common/canvasTheme.mjs'
import { isShareDialogOpen } from '../jotai/atoms'

// The engine and what draws with it, after the page's own words, a few modules at a time (sliced-import.mjs).
const drawingPart = () => slicedImport(module, '../components/DrawLinkDrawing', () => import('../components/DrawLinkDrawing'))

const pause = browserPause()

const noteCount = (slate) => slate.nodes.filter(({ options: o }) => `${o.text ?? ''}`.trim()).length

// Whose page this is: the words beside it came in the link, from anyone.
function Brand({ sx }) {
  return (
    <Box component={Link} to="/" aria-label="Slatebox home" data-testid="draw-link-brand"
      sx={{ flex: 'none', display: 'inline-flex', alignItems: 'center', gap: 1, minHeight: 44, color: 'text.primary', textDecoration: 'none', ...sx }}>
      <Box component="img" src="/images/sb_yellow_boxes.svg" alt="" width={24} height={24} sx={{ width: 24, height: 24, flex: 'none' }} />
      <Box component="span" sx={{ fontSize: 16, fontWeight: 700, lineHeight: 1 }}>Slatebox</Box>
    </Box>
  )
}

export default function DrawLink() {
  const { hash } = useLocation()
  const mode = useAppMode()
  const navigate = useNavigate()
  const openShare = useSetAtom(isShareDialogOpen)
  const [read, setRead] = useState(null) // { draw, slate, Drawing } | { error }
  const [keeping, setKeeping] = useState(null) // 'edit' | 'share' while the slate is made
  const [problem, setProblem] = useState('')
  const busy = useRef(false)
  // the first page (above), still on the screen with the link's diagram; null: this page draws
  const [first] = useState(() => firstPage())

  useEffect(() => {
    if (first) return undefined
    let live = true
    setRead(null)
    setProblem('')
    readDrawLink(hash).then(async (draw) => {
      const { default: Drawing, slateOfDrawInTurns } = await drawingPart()
      // laid out in a task of its own, and drawn in later ones: this is a phone's main thread
      await pause?.()
      const slate = await slateOfDrawInTurns(draw, pause)
      await pause?.()
      return { draw, slate, Drawing }
    }).catch((error) => {
      if (error?.name !== 'DrawLinkError') console.error('Diagram link', error)
      return { error: error?.name === 'DrawLinkError' ? error.message : 'This link could not be opened.' }
    }).then((answer) => { if (live) setRead(answer) })
    return () => { live = false }
  }, [hash, first])
  // (its words stay until this page has drawn its own)
  useLayoutEffect(() => { if (!first) dropFirstPage() }, [first])

  const name = read?.slate?.options.name
  // The tab's title never says what the link carries: a title goes to browser history and whatever reads a page's title.
  useEffect(() => {
    // (the server sends this title with the page: another page then says its own)
    const before = document.title === 'Diagram | Slatebox' ? 'Slatebox' : document.title
    document.title = 'Diagram | Slatebox'
    return () => { document.title = before }
  }, [])
  const opened = Boolean(read?.slate)
  useEffect(() => { if (opened) reportDrawStep('open') }, [opened])

  const keep = useCallback(async (what) => {
    const draw = first?.draw ?? read?.draw
    if (busy.current || !draw) return
    busy.current = true
    setKeeping(what)
    setProblem('')
    reportDrawStep(what)
    try {
      if (!Meteor.userId()) await createAnonymousUser()
      // (with a limit, as each step of the guest's start: start-wait.mjs. Asked again, by itself or by a second press, the
      // server answers the same slate)
      const shareId = await startWait('keep', () => Meteor.callAsync(CONSTANTS.methods.drawLink.keep, draw))
      madeHere(shareId)
      openMadeSlateEditing(shareId)
      if (what === 'share') openShare(true)
      // not a replacement: Back returns to the link's drawing
      navigate(`/canvas/${shareId}`)
      first?.leave()
    } catch (error) {
      busy.current = false
      setKeeping(null)
      const words = guestRefusal(error) || error?.reason || 'Could not open this slate. Try again.'
      if (first) first.problem(words)
      else setProblem(words)
    }
  }, [first, read, navigate, openShare])
  useEffect(() => {
    if (!first) return
    first.keep = keep
    if (first.want) keep(first.want)
  }, [first, keep])
  const edit = useCallback(() => { keep('edit') }, [keep])

  if (first) return null

  if (read?.error) {
    return (
      <Box component="main" sx={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', p: 3 }}>
        <Box sx={{ maxWidth: 480, textAlign: 'center' }}>
          <Brand sx={{ mb: 2 }} />
          <Typography component="h1" variant="h5" sx={{ fontWeight: 700, mb: 1 }}>This diagram link did not open</Typography>
          <Typography role="alert" sx={{ mb: 3, overflowWrap: 'anywhere' }}>{read.error}</Typography>
          <Button component={Link} to="/new" variant="contained" disableElevation>Start a new slate</Button>
        </Box>
      </Box>
    )
  }

  return (
    <Box component="main" sx={{ position: 'fixed', inset: 0, display: 'flex', flexDirection: 'column' }}>
      <Box component="header" sx={{ flex: 'none', minHeight: 64, display: 'flex', flexWrap: { xs: 'wrap', sm: 'nowrap' }, alignItems: 'center', columnGap: 1.5, rowGap: 0.5, px: 2, py: 1, borderBottom: '1px solid', borderColor: 'divider', bgcolor: 'background.paper' }}>
        {/* on a phone: the mark and the buttons on one line, the diagram's name under them */}
        <Brand sx={{ mr: { xs: 'auto', sm: 0 } }} />
        <Box sx={{ order: { xs: 1, sm: 0 }, flex: { xs: '0 0 100%', sm: 1 }, minWidth: 0, pl: { sm: 2 }, borderLeft: { sm: '1px solid' }, borderColor: { sm: 'divider' } }}>
          <Typography component="h1" noWrap sx={{ fontSize: 16, fontWeight: 700, lineHeight: 1.4 }}>{name || 'Opening your diagram'}</Typography>
          <Typography role={problem ? 'alert' : undefined} color={problem ? 'error' : 'text.secondary'} sx={{ fontSize: 13, lineHeight: 1.4 }}>
            {problem || 'This diagram came in a link. Nothing is saved until you edit or share it. No sign-up.'}
          </Typography>
        </Box>
        <Button variant="outlined" disabled={!read || Boolean(keeping)} onClick={() => keep('share')}>{keeping === 'share' ? 'Opening' : 'Share'}</Button>
        <Button variant="contained" disableElevation disabled={!read || Boolean(keeping)} onClick={edit}>{keeping === 'edit' ? 'Opening' : 'Edit'}</Button>
      </Box>
      <Box sx={{ position: 'relative', flex: 1, minHeight: 0, backgroundColor: CANVAS[mode].background }}>
        {read?.slate && <read.Drawing slate={read.slate} onPress={edit} label={`Diagram: ${name}, ${noteCount(read.slate)} notes`} />}
      </Box>
    </Box>
  )
}
