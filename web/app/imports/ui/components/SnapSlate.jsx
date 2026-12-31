/* eslint-disable new-cap */
import React, { useEffect } from 'react'
import Box from '@mui/material/Box'
import { Slatebox } from 'slateboxjs'
import '../../api/client/stickyShape'
import { drawSlateBoards } from './workshop/boardRender'
import { cardsPredateLook } from '../../api/common/workshop-look.mjs'
import useCanvasTheme from '../common/useCanvasTheme'
import { stillPicture } from './stillPicture.mjs'
import { shownContainerStyle } from '../../api/common/slateBackground.mjs'
import teamSlateStyle from '../../api/client/teamSlateStyle'
import { cullView } from '../common/viewCull.mjs'

/** Whether a saved slate holds a board (its first in creative, any further in boards). */
const holdsBoards = (ss) => ss?.creative?.model?.kind === 'workshop' || Object.values(ss?.boards ?? {}).some((b) => b?.model?.kind === 'workshop')

/**
 * A slate's picture: the slate as stored, drawn once by the engine. It joins no live room and follows nothing: whoever
 * shows it draws it again (a new key) when the stored slate has changed. Its drawing is closed when the card goes.
 */
export default function SnapSlate({
  slate,
  onSlateClicked = () => {},
  overrideContainer,
  allowDrag = false,
  allowZoom = false,
  index,
}) {
  const [isVisible, setVisible] = React.useState(null)
  // The element the picture is drawn into. A slate with no shareId (a recipe's preview, never saved)
  // gets one of its own: with slate_undefined every such picture went into the first card's element.
  const ownId = React.useId().replace(/[^A-Za-z0-9]/g, '')
  const containerId = overrideContainer ? 'slatePreviewContainer' : `slate_${slate?.shareId || `snap${ownId}`}`
  // A slate's picture follows the app's mode, as its canvas does (canvasTheme.mjs), judged on the
  // background it is drawn on (a slate stored without one is drawn on the team's style).
  const box = React.useRef(null)
  const shown = React.useRef(slate?.options?.containerStyle)
  useCanvasTheme(box, () => shown.current)

  async function create(ss) {
    const snap = await new Slatebox.slate(
      {
        container: containerId,
        containerStyle: {
          backgroundColor: ss.options.containerStyle.backgroundColor,
        },
        defaultLineColor: ss.options.defaultLineColor,
        viewPort: {
          allowDrag: !!allowDrag,
          useInertiaScrolling: !!allowDrag,
        },
        name: ss.options.name,
        description: ss.options.description,
        showbirdsEye: false,
        showMultiSelect: false,
        showUndoRedo: false,
        showZoom: !!allowZoom,
        showLocks: false,
        showAddNodes: false,
        allowCollaboration: false,
        // A slate's card is a picture of it: a video note shows its poster and never plays here.
        mediaPlayback: false,
      },
      {
        onSlateChanged: async (pkg) => {
          const doc = { ...pkg }
          if (doc.type === 'onZoom') return
          let scaleAfter = true
          if (doc.type === 'onCanvasMove') {
            const orient = snap.getOrientation()
            const ratio =
              Math.max(orient.width, orient.height) /
              Math.max(doc.data.orient.width, doc.data.orient.height)
            doc.data.left = doc.data.relative.x * ratio
            doc.data.top = doc.data.relative.y * ratio
            doc.isRelative = true
            scaleAfter = false
          }
          if (!overrideContainer) {
            // snap?.collab.invoke(doc)
            if (scaleAfter) {
              setTimeout(() => {
                window.requestAnimationFrame(() => {
                  if (!gone.current) snap.controller.scaleToFitAndCenter()
                })
              }, 250)
            }
          }
        },
        onCanvasClicked: () => {
          if (onSlateClicked) onSlateClicked()
        },
      }
    ).init()
    // the card went while its canvas was being made
    if (gone.current) { close(snap); return }
    canvas.current = snap
    ss.options.showLocks = false
    ss.nodes?.forEach((n) => {
      const nn = n
      nn.options.allowResize = false
      nn.options.allowContext = false
      nn.options.allowMenu = false
      nn.options.allowDrag = false
      nn.relationships?.associations?.forEach((a) => {
        const aa = a
        aa.lineWidth = 2
      })
    })

    // The slate's own notes, then each board it holds, drawn by the same renderer as the live canvas
    // (boardRender.js): a plan's months and bars, not the generic columns its notes would make.
    const boards = holdsBoards(ss)
    window.setTimeout(() => {
      window.requestAnimationFrame(async () => {
        if (gone.current) return
        // (closed while it loads, what is left of the load has nowhere to go)
        Promise.resolve(snap.loadJSON(JSON.stringify(ss))).catch((err) => { if (!gone.current) console.warn('A slate’s picture could not be drawn.', err) })
        if (boards) {
          // A slate made before the card look keeps its boards' look (workshop-look.mjs cardsPredateLook).
          try {
            drawn.current = await drawSlateBoards(snap.v2 ?? snap, ss, { plainCards: cardsPredateLook(slate) })
          } catch (err) {
            // the card shows the slate's notes all the same
            if (!gone.current) console.warn('A slate’s boards could not be drawn.', err)
          }
          if (gone.current) { closeBoards(); return }
        }
        if (ss.nodes.length < 25 || boards) {
          snap.controller.scaleToFitAndCenter(() => {
            setVisible(true)
          })
        } else {
          setVisible(true)
        }
        // A preview is only looked at: a big slate leaves the notes far outside its view out of layout and paint, once
        // it is drawn, its boards too (viewCull.mjs).
        cullView(snap.v2 ?? snap)
      })
    }, 0 * index || 1)
  }

  const gone = React.useRef(false)
  const drawn = React.useRef([])
  const canvas = React.useRef(null)
  const close = (one) => { try { one?.destroy?.() } catch { /* already gone */ } }
  // The boards it drew go with the card.
  const closeBoards = () => { for (const board of drawn.current ?? []) close(board); drawn.current = [] }
  // A thumbnail (not the preview you can pan) is a still picture: none of the canvas's controls are said on it, and
  // nothing in it takes the keyboard (inert below: React 19 reads inert="" as off).
  useEffect(() => (allowDrag ? undefined : stillPicture(box.current)), [])
  useEffect(() => {
    gone.current = false
    if (slate) {
      const copy = JSON.parse(JSON.stringify(slate))
      copy.nodes = Array.isArray(copy.nodes) ? copy.nodes : []
      // The background its canvas opens on (slateBackground.mjs): its own, else the team's style, else white.
      // Only a slate stored without one waits for the team's style (asked once for each team on the page).
      const stored = copy.options?.containerStyle
      const style = stored && typeof stored === 'object' ? Promise.resolve(null) : teamSlateStyle(slate)
      style.then((team) => {
        if (gone.current) return
        shown.current = shownContainerStyle(stored, team)
        copy.options = { ...copy.options, containerStyle: shown.current }
        create(copy)
      })
    }
    return () => {
      gone.current = true
      closeBoards()
      close(canvas.current)
      canvas.current = null
    }
  }, [])

  // return null;
  return (
    <Box
      ref={box}
      inert={!allowDrag}
      sx={{
        visibility: isVisible ? 'visible' : 'hidden',
        width: 'inherit',
        height: 'inherit',
        overflow: 'hidden',
        ...(allowDrag
          ? {}
          : {
              transition: 'all 200ms',
              '&:hover': {
                transform: 'scale(1.3)',
              },
            }),
      }}
      id={containerId}
    />
  )
}
