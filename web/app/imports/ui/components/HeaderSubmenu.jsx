import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import Divider from '@mui/material/Divider'
import ListItemIcon from '@mui/material/ListItemIcon'
import ListItemText from '@mui/material/ListItemText'
import MenuItem from '@mui/material/MenuItem'
import MenuList from '@mui/material/MenuList'
import Paper from '@mui/material/Paper'
import Popper from '@mui/material/Popper'
import ChevronLeft from '@mui/icons-material/ChevronLeft'
import ChevronRight from '@mui/icons-material/ChevronRight'
import { headsFor } from '../common/slateMenu.mjs'

// A calm delay to open on hover, and time to come back when the pointer strays.
const OPEN_MS = 200
const CLOSE_MS = 300
const BESIDE = [{ name: 'offset', options: { offset: [-4, 2] } }, { name: 'preventOverflow', options: { padding: 8 } }]
const lineOf = (el) => el?.closest?.('[data-submenu]')?.dataset.submenu || null
const icon = (mark) => <ListItemIcon sx={{ color: 'inherit', '& svg': { fontSize: 20 } }}>{mark}</ListItemIcon>

// The items of a HeaderMenu with submenus, one level deep (HeaderMenu's children as a function hands over the list's own
// props). `lines` holds lines, 'divider' and groups ({ key, label, icon, items }); `line` draws one line, on both levels.
// Beside the menu on a wide screen: on hover after a moment, on press, or by Right or Enter, which also go in. Left and
// Escape go back to the group's line. On a sheet the submenu takes the lines' place, with a line back on top.
export default function HeaderSubmenu({ lines, line, sheet, menu, onKeyDown, autoFocusItem: open, ...list }) {
  const id = useId()
  // the open group, and whether the keyboard goes into it
  const [at, setAt] = useState(null)
  // Opened again before it had faded: the first level, as always. (Not on closing: a sheet keeps its lines on the way out.)
  const [was, setWas] = useState(open)
  if (was !== open) { setWas(open); if (open) setAt(null) }
  const listRef = useRef(null)
  const panelRef = useRef(null)
  const popperRef = useRef(null)
  const [, drawAgain] = useState(0)
  const waiting = useRef(null)
  const pointer = useRef(null)
  // the group whose line takes the keyboard back once the submenu is gone
  const backTo = useRef(null)
  const group = at && lines.find((one) => one.items && one.key === at.key)
  const openKey = (open && group?.key) || null
  const groupLine = (key) => listRef.current?.querySelector(`[data-submenu="${key}"]`)

  const wait = () => { clearTimeout(waiting.current?.id); waiting.current = null }
  useEffect(() => wait, [open])
  const go = (key, keys = false) => {
    wait()
    if (openKey && openKey !== key && (sheet || panelRef.current?.contains(document.activeElement))) backTo.current = openKey
    setAt(key ? { key, keys } : null)
  }
  useLayoutEffect(() => { if (backTo.current) { groupLine(backTo.current)?.focus(); backTo.current = null } }, [at])
  // Opened while the menu itself still grows (a quick Enter and Right): placed again once the menu stands, and then drawn
  // again, which places the reason beside an off line anew (MUI's Popper finds its place with every draw).
  useEffect(() => {
    const layer = !sheet && openKey && listRef.current?.closest('[role="presentation"]')
    if (!layer) return undefined
    const place = async ({ target }) => {
      if (!target.contains(listRef.current)) return // a line's own hover, not the menu
      await popperRef.current?.update()
      drawAgain((n) => n + 1)
    }
    layer.addEventListener('transitionend', place)
    return () => layer.removeEventListener('transitionend', place)
  }, [sheet, openKey])
  const goSoon = (key) => {
    if (waiting.current?.key === key) return
    wait()
    waiting.current = { key, id: setTimeout(() => go(key), key && !openKey ? OPEN_MS : CLOSE_MS) }
  }

  const onPointerMove = (event) => {
    const from = pointer.current
    const to = { x: event.clientX, y: event.clientY }
    if (event.pointerType !== 'mouse' || (from?.x === to.x && from.y === to.y)) return
    pointer.current = to
    const over = lineOf(event.target)
    if (over === openKey) { wait(); return }
    // on its way to the submenu: asked again from here, so it closes only where the pointer rests
    if (openKey && from && panelRef.current && headsFor(from, to, panelRef.current.getBoundingClientRect())) wait()
    goSoon(over)
  }
  // (a finger leaves as it lifts: only a mouse that goes away closes anything)
  const onPointerLeave = (event) => {
    pointer.current = null
    if (event.pointerType !== 'mouse') return
    if (openKey) goSoon(null); else wait()
  }

  const onListKey = (event) => {
    const key = lineOf(event.target)
    if (event.key === 'ArrowRight' && key) { event.preventDefault(); go(key, true) }
    else if (openKey && ['Escape', 'ArrowLeft'].includes(event.key)) { event.preventDefault(); event.stopPropagation(); go(null) }
    else {
      if (openKey && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) go(null)
      onKeyDown?.(event)
    }
  }
  const onPanelKey = (event) => {
    if (['Escape', 'ArrowLeft'].includes(event.key)) { event.preventDefault(); event.stopPropagation(); go(null) }
    else onKeyDown?.(event)
  }

  if (sheet && group) return <MenuList key={group.key} {...list} aria-label={group.label} data-submenu-open="" disabledItemsFocusable autoFocusItem={open} onKeyDown={onPanelKey}>
    <MenuItem aria-label={`${group.label}, back to the ${menu} menu`} data-submenu-back="" onClick={() => go(null)}>
      {icon(<ChevronLeft />)}<ListItemText primary={group.label} primaryTypographyProps={{ sx: { fontWeight: 700 } }} />
    </MenuItem>
    {group.items.map(line)}
  </MenuList>

  return <>
    <MenuList {...list} ref={listRef} disabledItemsFocusable autoFocusItem={open} onKeyDown={onListKey} onPointerMove={onPointerMove} onPointerLeave={onPointerLeave}>
      {lines.map((one, i) => (one === 'divider' ? <Divider key={'d' + i} /> : !one.items ? line(one)
        : <MenuItem key={one.key} data-submenu={one.key} aria-haspopup="menu" aria-expanded={openKey === one.key} aria-controls={openKey === one.key ? id : undefined}
          // (a press by keyboard or a screen reader has no click count: it goes in)
          onClick={(event) => go(one.key, !event.detail)} sx={{ '&[aria-expanded=true]': { bgcolor: 'action.hover' } }}>
          {icon(one.icon)}<ListItemText primary={one.label} /><ChevronRight aria-hidden="true" sx={{ fontSize: 20, ml: 1.5, mr: -.5, opacity: .7 }} />
        </MenuItem>))}
    </MenuList>
    {!sheet && openKey && <Popper open popperRef={popperRef} role="none" placement="right-start" anchorEl={() => groupLine(openKey)} sx={{ zIndex: 1 }}
      // (no role of its own: MUI's is a tooltip's) inside the menu's own layer, so it is part of what is open to a screen reader, and not cut off by the menu's scrolling
      container={() => listRef.current.closest('[role="presentation"]')} modifiers={BESIDE}>
      <Paper ref={panelRef} elevation={8} onPointerEnter={wait} onPointerLeave={onPointerLeave}
        sx={{ minWidth: 220, maxHeight: 'calc(100dvh - 16px)', overflowY: 'auto' }}>
        <MenuList id={id} aria-label={group.label} variant="menu" sx={{ py: .5 }} disabledItemsFocusable autoFocusItem={at.keys} onKeyDown={onPanelKey}>
          {group.items.map(line)}
        </MenuList>
      </Paper>
    </Popper>}
  </>
}
