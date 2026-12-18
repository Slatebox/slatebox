/* eslint-disable new-cap */
// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// /draw#d=... : a diagram someone's agent drew, opened from a link with no sign-up (skills/draw-diagram). The diagram
// is in the link's fragment, which a browser never sends: this page reads it (common/draw-link/read.mjs), draws it with
// the engine and stores nothing. Edit, Share, or a press on a note keeps it: the visitor becomes a guest, the server
// makes the slate from the same text (server/methods/draw-link.js: the same link is the same slate) and the canvas opens.
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { Box, Button, Typography } from '@mui/material'
import { useSetAtom } from 'jotai'
import { Slatebox } from 'slateboxjs'
import { Link, useLocation, useNavigate } from '../router'
import CONSTANTS from '../../api/common/constants'
import createAnonymousUser from '../../api/client/createAnonymousUser'
import { guestRefusal } from '../../api/common/guest-refusal.mjs'
import { readDrawLink } from '../../api/common/draw-link/read.mjs'
import { slateOfDraw } from '../../api/common/draw-link/slate.mjs'
import useCanvasTheme from '../common/useCanvasTheme'
import { openMadeSlateEditing } from '../common/phoneView.mjs'
import { isShareDialogOpen } from '../jotai/atoms'

const CONTAINER = 'draw-link-canvas'

const noteCount = (slate) => slate.nodes.filter(({ options: o }) => `${o.text ?? ''}`.trim()).length

/** The drawing itself: pan and zoom, nothing to change. onPress: a note was pressed (not dragged). */
function Drawing({ slate, onPress, label }) {
  const press = useRef(onPress)
  press.current = onPress
  const box = useRef(null)
  const [state, setState] = useState('drawing')
  // in dark mode the drawing is shown as its slate will be
  useCanvasTheme(box, () => undefined)
  useEffect(() => {
    let live = true
    let drawn = null
    let watch = null
    const fit = () => { try { drawn?.controller?.scaleToFitAndCenter?.() } catch { /* gone */ } }
    ;(async () => {
      try {
        await document.fonts?.load?.('20px Manrope').catch(() => {})
        if (!live) return
        const made = await new Slatebox.slate({
          container: CONTAINER,
          containerStyle: { backgroundColor: '#ffffff' },
          viewPort: { allowDrag: true, useInertiaScrolling: false, showGrid: false, snapToObjects: false },
          name: slate.options.name,
          mediaPlayback: false,
          showbirdsEye: false, showLocks: false, showMultiSelect: false, showUndoRedo: false, showZoom: false, showAddNodes: false,
          allowCollaboration: false,
          autoResizeNodesBasedOnText: false,
        }, { onInitCollaboration: async () => null, onCanvasClicked: () => {} }).init()
        if (!live) { made.destroy?.(); return }
        drawn = made
        await drawn.loadJSON(JSON.stringify(slate))
        if (!live) return
        // a picture until it is kept: the notes are locked, the view still pans and zooms
        drawn.disable(true)
        fit()
        setState('drawn')
        let width = box.current?.clientWidth
        watch = new ResizeObserver(() => {
          if (!box.current || Math.abs(box.current.clientWidth - width) < 2) return
          width = box.current.clientWidth
          fit()
        })
        watch.observe(box.current)
      } catch (error) {
        console.error('This diagram did not draw', error)
        if (live) setState('failed')
      }
    })()
    return () => {
      live = false
      watch?.disconnect()
      try { drawn?.destroy?.() } catch { /* already gone */ }
      const el = document.getElementById(CONTAINER)
      if (el) el.innerHTML = ''
    }
  }, [slate])
  // A press that did not move, on a note: they want to change it. A drag moves the view.
  const from = useRef(null)
  const down = (event) => { from.current = event.isPrimary ? { x: event.clientX, y: event.clientY } : null }
  const up = (event) => {
    const start = from.current
    from.current = null
    if (!start || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 5) return
    if (document.elementsFromPoint(event.clientX, event.clientY).some((el) => box.current.contains(el) && el.closest('[data-node-id]'))) press.current()
  }
  return (
    <Box ref={box} data-testid="draw-link-drawing" data-state={state} role="img" aria-label={label}
      onPointerDownCapture={down} onPointerUpCapture={up}
      sx={{ position: 'absolute', inset: 0, backgroundColor: '#ffffff', overflow: 'hidden' }}>
      <Box id={CONTAINER} sx={{ width: '100%', height: '100%' }} />
      {state === 'failed' && <Typography role="alert" sx={{ position: 'absolute', top: 24, left: 24, color: '#243b32' }}>This diagram could not be drawn here. Reload the page to try again.</Typography>}
    </Box>
  )
}

export default function DrawLink() {
  const { hash } = useLocation()
  const navigate = useNavigate()
  const openShare = useSetAtom(isShareDialogOpen)
  const [read, setRead] = useState(null) // { draw, slate } | { error }
  const [keeping, setKeeping] = useState(null) // 'edit' | 'share' while the slate is made
  const [problem, setProblem] = useState('')
  const busy = useRef(false)

  useEffect(() => {
    let live = true
    setRead(null)
    setProblem('')
    readDrawLink(hash).then((draw) => ({ draw, slate: slateOfDraw(draw) })).catch((error) => {
      if (error?.name !== 'DrawLinkError') console.error('Diagram link', error)
      return { error: error?.name === 'DrawLinkError' ? error.message : 'This link could not be opened.' }
    }).then((answer) => { if (live) setRead(answer) })
    return () => { live = false }
  }, [hash])

  const name = read?.slate?.options.name
  useEffect(() => { if (name) document.title = `${name} | Slatebox` }, [name])

  const keep = useCallback(async (what) => {
    if (busy.current || !read?.draw) return
    busy.current = true
    setKeeping(what)
    setProblem('')
    try {
      if (!Meteor.userId()) await createAnonymousUser()
      const shareId = await Meteor.callAsync(CONSTANTS.methods.drawLink.keep, read.draw)
      openMadeSlateEditing(shareId)
      if (what === 'share') openShare(true)
      // not a replacement: Back returns to the link's drawing
      navigate(`/canvas/${shareId}`)
    } catch (error) {
      busy.current = false
      setKeeping(null)
      setProblem(guestRefusal(error) || error?.reason || 'Could not open this slate. Try again.')
    }
  }, [read, navigate, openShare])
  const edit = useCallback(() => { keep('edit') }, [keep])

  if (read?.error) {
    return (
      <Box component="main" sx={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', p: 3 }}>
        <Box sx={{ maxWidth: 480, textAlign: 'center' }}>
          <Typography component="h1" variant="h5" sx={{ fontWeight: 700, mb: 1 }}>This diagram link did not open</Typography>
          <Typography role="alert" sx={{ mb: 3, overflowWrap: 'anywhere' }}>{read.error}</Typography>
          <Button component={Link} to="/new" variant="contained" disableElevation>Start a new slate</Button>
        </Box>
      </Box>
    )
  }

  return (
    <Box component="main" sx={{ position: 'fixed', inset: 0, display: 'flex', flexDirection: 'column' }}>
      <Box component="header" sx={{ flex: 'none', minHeight: 64, display: 'flex', alignItems: 'center', gap: 1.5, px: 2, py: 1, borderBottom: '1px solid', borderColor: 'divider', bgcolor: 'background.paper' }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography component="h1" noWrap sx={{ fontSize: 16, fontWeight: 700, lineHeight: 1.4 }}>{name || 'Opening your diagram'}</Typography>
          <Typography role={problem ? 'alert' : undefined} noWrap={!problem} color={problem ? 'error' : 'text.secondary'} sx={{ fontSize: 13, lineHeight: 1.4 }}>
            {problem || 'Nothing is saved until you edit or share it. No sign-up.'}
          </Typography>
        </Box>
        <Button variant="outlined" disabled={!read || Boolean(keeping)} onClick={() => keep('share')}>{keeping === 'share' ? 'Opening' : 'Share'}</Button>
        <Button variant="contained" disableElevation disabled={!read || Boolean(keeping)} onClick={edit}>{keeping === 'edit' ? 'Opening' : 'Edit'}</Button>
      </Box>
      <Box sx={{ position: 'relative', flex: 1, minHeight: 0, backgroundColor: '#ffffff' }}>
        {read?.slate && <Drawing slate={read.slate} onPress={edit} label={`Diagram: ${name}, ${noteCount(read.slate)} notes`} />}
      </Box>
    </Box>
  )
}
