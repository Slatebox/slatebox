/* eslint-disable react/jsx-boolean-value */
/* eslint-disable new-cap */
/* eslint-disable no-underscore-dangle */
import React from 'react'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import CategoryOutlined from '@mui/icons-material/CategoryOutlined'
import Title from '@mui/icons-material/Title'
import ChatBubbleOutline from '@mui/icons-material/ChatBubbleOutline'
import EditOutlined from '@mui/icons-material/EditOutlined'
import Tooltip from '@mui/material/Tooltip'
import DescriptionOutlined from '@mui/icons-material/DescriptionOutlined'
import ImageOutlined from '@mui/icons-material/ImageOutlined'
import SvgIcon from '@mui/material/SvgIcon'
import SpeedDial from '@mui/material/SpeedDial'
import SpeedDialIcon from '@mui/material/SpeedDialIcon'
import SpeedDialAction from '@mui/material/SpeedDialAction'
import chunk from 'lodash.chunk'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import defaultShapes from './defaultShapes'
import addNote, { noteBase } from './addNote'
import { mayStartComments } from '../../../api/common/comment-bubble.mjs'
import { loadBoardsRows } from '../library/libraryBus'
import ShapeMaker from '../shapes/ShapeMaker'
import { lazyInside as lazy } from '../../common/guarded'
import { plainColor } from '../../../api/common/svg-values.mjs'
import { iconPaint, newIconLook, shapedLook } from '../../../api/common/note-style.mjs'
import { designHere } from '../../../api/common/photos/flag.mjs'
import { askForPhotos } from '../photos/photoBus'

// The dock's Boards and starters row: its own chunk, fetched when the dock first draws.
const BoardsDock = lazy(() => loadBoardsRows().then((m) => ({ default: m.BoardsDock })))
BoardsDock.what = 'Boards and starters'

// The open dock's own background (always dark), and its ink: the dark colour scheme's tokens, whatever the mode.
const DOCK = '#112c44'
const dockInk = (theme) => (theme.colorSchemes?.dark ?? theme).palette

// One row of the dock's shapes. A component of its own, not one defined while the dock draws: a new component
// type each time the page drew again took every shape off the page and put a new one there, so a shape under
// the pointer was gone the moment the page changed (after Join to edit the page draws many times in a second).
function ShapeRow({ shapes, color, onPick }) {
  return (
    <Box sx={{ display: 'flex', justifyContent: 'center', width: '100%' }}>
      {shapes.map((shape) => (
        <Tooltip key={shape.key} title={shape.name} placement="top" aria-label={shape.key}>
          <ButtonBase onClick={() => onPick(shape)} sx={{
            width: '10%', minHeight: 38, borderRadius: '8px', color: plainColor(color),
            '&:hover, &:focus-visible': { bgcolor: 'rgba(255,255,255,.12)' },
            '&:focus-visible': { outline: '2px solid white' },
          }}>
            <SvgIcon sx={{ fontSize: 'min(30px, 7.5vw)', maxWidth: '90%' }}>
              <path strokeWidth="1px" stroke={shape.iconFill ? '#8a7a2a' : '#efefef'} d={shape.path}
                {...(shape.iconFill && { fill: shape.iconFill, style: { filter: 'drop-shadow(0 1px 1px rgba(0,0,0,.45))' } })} />
            </SvgIcon>
          </ButtonBase>
        </Tooltip>
      ))}
    </Box>
  )
}

export default function QuickNodeActions({
  commentAccessOnly,
  slate,
  onNodeCreated,
  onComment,
  selectedNotes,
  onShapeNotes,
  onDraw,
}) {

  const [actionMenuOpen, setActionMenuOpen] = React.useState(false)
  const [actionMenuPinned, setActionMenuPinned] = React.useState(false)
  // Custom Shape opens the shape maker: describe a shape, or reuse one from your library.
  const [shapeMakerOpen, setShapeMakerOpen] = React.useState(false)
  const [shapeTargets, setShapeTargets] = React.useState([])

  // A new note takes after the slate's last note of its own, never after a note a workshop draws there.
  const ownNotes = (slate?.nodes?.allNodes ?? []).filter(
    (n) => !slate.v2?.governanceOf?.(n.v2)
  )

  const baseOpts = noteBase(ownNotes, slate?.noteStyle)

  // A press somewhere else (Got it on the cookie notice, a canvas click) a moment ago: the dock does
  // not open because that notice went away from over it with the pointer still resting there.
  const lastPressAt = React.useRef(0)
  const hoverOpenedAt = React.useRef(0)
  React.useEffect(() => {
    const pressed = (event) => { if (!event.target?.closest?.('.sb-add-dock')) lastPressAt.current = performance.now() }
    window.addEventListener('pointerdown', pressed, true)
    return () => window.removeEventListener('pointerdown', pressed, true)
  }, [])
  // Hover opens the dock only when the pointer came to it: never when something that lay over it went
  // away (the browser then reports the resting pointer as entering it, without moving), so a fresh
  // slate, a copy from the library or a slate full of notes opens with the dock closed.
  const handleActionMenuOpen = (event, reason) => {
    const hover = reason === 'mouseEnter' || event?.type === 'pointermove' || event?.type === 'mouseenter'
    if (hover) {
      const native = event?.nativeEvent ?? event
      const still = !native?.movementX && !native?.movementY
      if (still || performance.now() - lastPressAt.current < 800) return
      hoverOpenedAt.current = performance.now()
    }
    setActionMenuOpen(true)
  }

  // A pointer that arrives on the + and presses it at once opens the dock by hover and then clicks it.
  // React 19 commits the hover's open before the click is handled, so the click's toggle would shut the
  // dock it just opened: a toggle that soon after a hover-open keeps it open.
  const handleActionMenuClose = (event, reason) => {
    if (reason === 'toggle' && performance.now() - hoverOpenedAt.current < 400) return
    if (!actionMenuPinned) {
      setActionMenuOpen(false)
    }
  }

  // The zoom pill sits under the open dock, where it can be neither read nor reached: it steps aside until the dock closes.
  React.useEffect(() => {
    const root = document.documentElement
    if (actionMenuOpen && !commentAccessOnly) root.setAttribute('data-sb-add-open', '')
    else root.removeAttribute('data-sb-add-open')
    return () => root.removeAttribute('data-sb-add-open')
  }, [actionMenuOpen, commentAccessOnly])

  const createNode = (shape) => addNote(slate, shape)

  const addNode = (shape) => {
    // Draw: the Pen (InkTools) opens at the left of the canvas, its tools, colors and sizes; the dock closes.
    if (shape.key === 'draw') {
      setActionMenuPinned(false)
      setActionMenuOpen(false)
      onDraw?.()
      return
    }
    if (shape.key === 'photos') {
      setActionMenuPinned(false)
      setActionMenuOpen(false)
      askForPhotos()
      return
    }
    // A page of a design, at its own size (common/addPage.mjs, fetched here).
    if (shape.key === 'page') {
      setActionMenuPinned(false)
      setActionMenuOpen(false)
      import('../../common/addPage.mjs').then((m) => m.default(slate)).catch((err) => console.error('That page could not be added', err))
      return
    }
    if (shape.key === 'searchCustom') {
      setShapeTargets(selectedNotes?.() ?? [])
      setShapeMakerOpen(true)
      setActionMenuPinned(false)
      setActionMenuOpen(false)
      return
    }
    // Someone who may only comment writes it first: the server puts the bubble on the slate (the page's onComment decides).
    if (shape.key === 'comment') {
      setActionMenuOpen(false)
      setActionMenuPinned(false)
      onComment()
      return
    }
    const node = createNode(shape)

    // The new note is selected; its style bar is where it is styled.
    onNodeCreated(node, shape)
    setActionMenuOpen(false)
    setActionMenuPinned(false)
  }

  let customActions = [
    {
      key: 'searchCustom',
      text: 'Custom Shape',
      icon: CategoryOutlined,
      label: 'Custom',
      type: 'button',
    },
    {
      key: 'addText',
      text: 'Add Text',
      icon: Title,
      type: 'button',
    },
  ]

  if (designHere()) customActions.push({ key: 'photos', text: 'Photos', icon: ImageOutlined, type: 'button' })
  if (designHere()) customActions.unshift({ key: 'page', text: 'Page', icon: DescriptionOutlined, type: 'button' })

  // Commenting needs an account, not a team.
  if (mayStartComments(Meteor.user())) {
    customActions.push({
      key: 'comment',
      text: 'Comment',
      icon: ChatBubbleOutline,
      type: 'button',
    })
  }

  // The Pen lives here, beside the other ways to add, not floating at the canvas's left (owner 2026-12-02).
  if (onDraw) {
    customActions.push({
      key: 'draw',
      text: 'Draw',
      icon: EditOutlined,
      type: 'button',
    })
  }

  if (commentAccessOnly) {
    customActions = [
      {
        key: 'comment',
        text: 'Add Comment',
        type: 'button',
      },
    ]
  }

  const actionPaths = chunk(defaultShapes, 10).map((ds, i) => ({
    row: i,
    shapes: ds,
  }))
  // The open dock is a dark panel in the light and the dark mode alike, so its words and edges take the dark mode's
  // ink (theme tokens). Solid, not see-through: an opacity on the panel dimmed every word in it, and let what is
  // under it show through as ghosts.
  let actionMenuStyle = actionMenuOpen
    ? {
        backgroundColor: DOCK,
        borderRadius: '18px',
        boxShadow: '0 10px 36px rgba(0, 15, 30, .28)',
        width: '420px',
        maxWidth: 'calc(100vw - var(--sb-canvas-right, 0px) - 16px)',
      }
    : {}

  if (commentAccessOnly) {
    actionMenuStyle = { backgroundColor: DOCK, borderRadius: '24px', width: '144px' }
  }

  // A shape picked in the shape maker: a new note in that shape, selected for its text.
  const addCustomShape = (shape) => {
    if (shapeTargets.length && onShapeNotes) {
      onShapeNotes(shapeTargets, shape)
      return
    }
    const node = createNode({ key: 'customShape', path: shape.d, ...shape })
    onNodeCreated(node, { key: 'customShape' })
  }

  return (
    <div>
      <ShapeMaker
        slate={slate}
        open={shapeMakerOpen}
        onClose={() => setShapeMakerOpen(false)}
        onApply={addCustomShape}
        target={shapeTargets.length || 'new'}
        {...iconPaint(shapeTargets.length ? shapedLook(shapeTargets[0].options) : newIconLook(baseOpts))}
      />
      <SpeedDial
        className="sb-add-dock"
        ariaLabel={
          commentAccessOnly
            ? 'Slatebox - comment'
            : 'Slatebox - quickly add a node'
        }
        sx={(theme) => ({
          position: 'fixed',
          // Kept in the canvas's own corner: clear of the "Ask Slatebox" panel beside it and of
          // the phone's bottom bar under it (the canvas page sets these two distances).
          bottom: `calc(var(--sb-canvas-bottom, 0px) + ${theme.spacing(1)})`,
          right: `calc(var(--sb-canvas-right, 0px) + ${theme.spacing(1)})`,
          alignItems: 'flex-end',
          '& .MuiSpeedDial-fab': {
            ...(commentAccessOnly && { display: 'none' }),
            ...(!commentAccessOnly && actionMenuOpen && {
              position: 'absolute', right: 0, bottom: 0, zIndex: 2,
              bgcolor: 'transparent', color: dockInk(theme).text.primary,
              '&:hover': { bgcolor: 'rgba(255,255,255,.1)' },
            }),
          },
          '& .MuiFab-root': { boxShadow: 'none' },
          '& .MuiSpeedDial-actions': {
            flexDirection: 'column', margin: 0, padding: 0,
            ...(actionMenuOpen && !commentAccessOnly && {
              width: '100%', maxHeight: 'calc(100dvh - var(--sb-canvas-bottom, 0px) - 24px)',
              overflowY: 'auto', overscrollBehavior: 'contain', borderRadius: 'inherit', scrollPaddingBottom: '60px',
            }),
          },
          '& .MuiSpeedDialAction-fab': {
            display: 'flex', flexDirection: 'column', flexShrink: 0, zIndex: 0, borderRadius: 0, cursor: 'default',
            width: '100%', height: 'auto', minHeight: 0, margin: 0, padding: '0 16px',
            backgroundColor: 'transparent', color: dockInk(theme).text.primary,
            '&:hover': { backgroundColor: 'transparent' },
          },
          '& .MuiFab-sizeSmall.sb-boards-fab': {
            height: 'auto', paddingTop: '10px', paddingBottom: '12px',
          },
          '& .MuiSpeedDialAction-fab.sb-add-tools': {
            ...(!commentAccessOnly && {
              position: 'sticky', bottom: 0, zIndex: 1, marginTop: '10px', transition: 'none', opacity: 1,
              borderTop: '1px solid rgba(255,255,255,.16)', padding: '4px 56px 4px 6px',
              backgroundColor: DOCK, '&:hover': { backgroundColor: DOCK },
            }),
          },
          // Closed, the actions take no room: their rows (the boards row's pictures arrive later) grew the dial upward
          // while nothing showed, a layout shift on every slate an editor opened (canvas lazy panels, 2026-12-15).
          '& .MuiSpeedDial-actionsClosed': {
            height: 0,
            paddingBottom: 0,
            overflow: 'hidden',
            width: 0,
            visibility: 'hidden',
          },
        })}
        slotProps={{
          fab: {
            sx: {
              backgroundColor: 'transparent',
              '&:hover': {
                backgroundColor: 'transparent',
                transform: 'none',
                boxShadow: 'none',
              },
            },
            disableRipple: true,
          },
        }}
        FabProps={{
          // Dismissing a notice can reveal the button under the pointer.
          // Firefox then sends movement inside it without a new mouseenter.
          onPointerMove: (event) => {
            if (!actionMenuOpen && event.buttons === 0 && event.pointerType !== 'touch') {
              handleActionMenuOpen(event, 'mouseEnter')
            }
          },
        }}
        hidden={false}
        icon={<SpeedDialIcon />}
        onClose={handleActionMenuClose}
        onOpen={handleActionMenuOpen}
        open={commentAccessOnly ? true : actionMenuOpen}
        style={actionMenuStyle}
        direction="up"
      >
        {/* The top row: boards and starters from the library (it opens in Ask Slatebox). */}
        {!commentAccessOnly && (
          <SpeedDialAction
            key="boards"
            tooltipTitle=""
            icon={<Box sx={{ display: 'contents', color: (theme) => dockInk(theme).text.primary }}><React.Suspense fallback={null}><BoardsDock onDone={handleActionMenuClose} dark /></React.Suspense></Box>}
            // A group of real buttons, not a button holding buttons: the action's own Fab is drawn as a plain group.
            slotProps={{ fab: { component: 'div', role: 'group', tabIndex: -1, 'aria-label': 'Boards and starters', className: 'sb-boards-fab', disableRipple: true, disableFocusRipple: true,
              sx: { backgroundColor: 'transparent', boxShadow: 'none', width: 'auto', borderRadius: 1, cursor: 'default', '&:hover': { backgroundColor: 'transparent' } } } }}
          />
        )}
        {!commentAccessOnly &&
          actionPaths.map((action) => (
            <SpeedDialAction
              key={action.row}
              tooltipTitle=""
              icon={<ShapeRow shapes={action.shapes} color={baseOpts.backgroundColor} onPick={addNode} />}
              slotProps={{ fab: { component: 'div', role: 'group', tabIndex: -1, 'aria-label': 'Shapes', disableRipple: true, disableFocusRipple: true } }}
            />
          ))}
        <SpeedDialAction
          key="buttons"
          tooltipTitle=""
          icon={
            <Box sx={{ display: 'grid', width: '100%', gridTemplateColumns: `repeat(${customActions.length}, minmax(0, 1fr))` }}>
              {customActions.map(({ icon: Icon, ...action }) => (
                <Button
                  key={action.key}
                  aria-label={action.text}
                  title={action.label ? action.text : undefined}
                  size="small"
                  sx={{ color: 'inherit', flexDirection: 'column', gap: .25, minWidth: 0, p: .5, borderRadius: '8px',
                    minHeight: 48, '&:hover, &:focus-visible': { bgcolor: 'rgba(255,255,255,.1)' } }}
                  onClick={() => addNode(action)}
                >
                  {Icon && <Icon sx={{ fontSize: 19 }} />}
                  <Typography variant="caption" sx={{ fontWeight: 600, lineHeight: 1.35 }}>
                    {action.label || action.text}
                  </Typography>
                </Button>
              ))}
            </Box>
          }
          slotProps={{ fab: { component: 'div', role: 'group', tabIndex: -1, 'aria-label': 'Add a note', className: 'sb-add-tools', disableRipple: true, disableFocusRipple: true } }}
        />
      </SpeedDial>
    </div>
  )
}
