// The slate trail (nested-slate navigation, 2026-12-02): where this slate sits among the slates that
// link to it, and the slates it links to, at the top left of the canvas. Going in and out of linked
// slates is one click (or Enter on a linked note, Alt+↑ to go up); every step is a real history entry,
// so the browser's Back works too. The rules are in imports/api/common/slate-links.mjs; the server
// walks the parents and redacts what the viewer cannot open (trail.get).
import React from 'react'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import ListSubheader from '@mui/material/ListSubheader'
import Drawer from '@mui/material/Drawer'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import CONSTANTS from '../../api/common/constants'
import { childLinksOf, linkOrigins, linksAfterEdit, mergeTrail, stepTrail, trailLabel } from '../../api/common/slate-links.mjs'
import useCanvasReserve from '../common/useCanvasReserve'

const STACK_KEY = 'sb-slate-trail'
const LINKS_KEY = 'sb-slate-trail-links'
const readSession = (key, fallback) => {
  try {
    return JSON.parse(sessionStorage.getItem(key) || 'null') ?? fallback
  } catch {
    return fallback
  }
}
const writeSession = (key, value) => {
  try {
    sessionStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* private mode: the trail falls back to the parents the server knows */
  }
}

export const reducedMotion = () => Boolean(typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)

/** The notes on the canvas, as the engine holds them now (their options). */
export function notesOf(v2) {
  try {
    return (v2?.getAllNodes?.() ?? v2?.nodes?.allNodes ?? []).map((n) => n.options || {})
  } catch {
    return []
  }
}

/**
 * The trail for the slate open now. `shareId` null until the slate has loaded.
 * @returns {{ trail: object[], links: object[], status: Map, pulse: string|null, dir: string, refreshLinks: Function }}
 */
export function useSlateTrail({ shareId, v2 }) {
  const [state, setState] = React.useState({ trail: [], links: [], status: new Map(), pulse: null, dir: 'fresh' })
  const origins = React.useMemo(() => linkOrigins(typeof location !== 'undefined' ? location.origin : null), [])

  const load = React.useCallback(async (step) => {
    let links = childLinksOf(notesOf(v2), origins, { exclude: [shareId, ...step.stack.slice(0, -1).map((e) => e.shareId)] })
    writeSession(LINKS_KEY, { from: shareId, links })
    let answer = { trail: [], links: [] }
    try {
      // at most 40 linked slates are looked up (trail.get)
      // someone signed out asks trail.visitor (trail.get needs a session): the crumbs carry the slates' real names
      const method = Meteor.userId() ? CONSTANTS.methods.slates.trail : CONSTANTS.methods.slates.trailVisitor
      answer = await Meteor.callAsync(method, { shareId, links: links.map((l) => l.shareId).slice(0, 40) })
    } catch {
      /* offline or refused: the session's trail alone */
    }
    const status = new Map((answer.links || []).map((l) => [l.shareId, l]))
    const trail = mergeTrail(step.stack, answer.trail, shareId)
    // a link up the trail (the legend's "Up:" row) is a parent, not a slate inside this one
    const above = new Set(trail.map((e) => e.shareId))
    const inside = links.filter((l) => !above.has(l.shareId))
    if (inside.length !== links.length) {
      links = inside
      writeSession(LINKS_KEY, { from: shareId, links })
    }
    // the session remembers names the server told it, for the next step's first paint: the top slate's too, so
    // the slate above a child is never a nameless "Slate" when the child names another parent (or none)
    writeSession(STACK_KEY, trail)
    setState({ trail, links, status, pulse: step.pulse, dir: step.dir })
  }, [shareId, v2, origins])

  React.useEffect(() => {
    if (!shareId || !v2) return
    const before = readSession(LINKS_KEY, null)
    const step = stepTrail(readSession(STACK_KEY, []), shareId, { fromLinks: before?.links || [] })
    writeSession(STACK_KEY, step.stack)
    setState((s) => ({ ...s, trail: step.stack, pulse: step.pulse, dir: step.dir }))
    load(step)
  }, [shareId, v2]) // eslint-disable-line react-hooks/exhaustive-deps

  const refreshLinks = React.useCallback(() => {
    if (!shareId || !v2) return
    const links = childLinksOf(notesOf(v2), origins, { exclude: [shareId, ...state.trail.slice(0, -1).map((e) => e.shareId)] })
    writeSession(LINKS_KEY, { from: shareId, links })
    setState((s) => ({ ...s, links }))
  }, [shareId, v2, origins, state.trail])

  // An edit on this slate (a note added or removed, a link set or taken off): the trail looks again, so a drill-in
  // note added here shows its pile and the breadcrumb at once (Canvas.jsx calls this from onSlateChanged).
  const stateRef = React.useRef(state)
  stateRef.current = state
  const editTimer = React.useRef(null)
  React.useEffect(() => () => clearTimeout(editTimer.current), [])
  const notesChanged = React.useCallback(() => {
    if (!shareId || !v2) return
    clearTimeout(editTimer.current)
    editTimer.current = setTimeout(() => {
      const now = stateRef.current
      const { changed } = linksAfterEdit({ notes: notesOf(v2), origins, shareId, trail: now.trail, current: now.links })
      if (changed) load({ stack: now.trail.length ? now.trail : [{ shareId }], pulse: null, dir: now.dir })
    }, 400)
  }, [shareId, v2, origins, load])

  return { ...state, origins, refreshLinks, notesChanged }
}

const NO_ACCESS = 'Not shared with you'
const childWords = (link, status) => {
  const s = status.get(link.shareId)
  if (!s) return link.text || 'Slate'
  if (s.state === 'none') return NO_ACCESS
  if (s.state === 'deleted') return 'This slate was deleted.'
  if (s.state === 'trash') return 'This slate is in the trash.'
  return trailLabel({ name: s.name || link.text, level: s.level })
}

/** Light a note once (the one you came up through). */
export function pulseNote(canvas, noteId) {
  if (!canvas || !noteId || reducedMotion()) return
  const el = canvas.querySelector(`[data-node-id="${CSS.escape(noteId)}"]`)
  el?.animate?.([
    { filter: 'drop-shadow(0 0 0 rgba(45,108,223,0))' },
    { filter: 'drop-shadow(0 0 14px rgba(45,108,223,0.9))' },
    { filter: 'drop-shadow(0 0 0 rgba(45,108,223,0))' },
  ], { duration: 900, easing: 'ease-out' })
}

/** Light a note while its row in the menu is hovered. */
function highlight(canvas, noteId, on) {
  const el = noteId && canvas?.querySelector(`[data-node-id="${CSS.escape(noteId)}"]`)
  if (el) el.style.filter = on ? 'drop-shadow(0 0 10px rgba(45,108,223,0.85))' : ''
}

/**
 * The bar. `open(shareId, { event, noteId })` opens a slate (the canvas's one way in); `canvas` is the
 * canvas element (for hover highlights); `phone` collapses it.
 */
const Label = ({ children }) => <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{children}</span>
const Sep = () => <span aria-hidden="true" style={{ color: '#6b7280', display: 'inline-flex', alignItems: 'center', height: 28, padding: '0 2px' }}>›</span>
const ITEM = { display: 'flex', alignItems: 'center', minWidth: 0 }

export default function SlateTrail({ trail, links, status, open, canvas, phone, onMenu }) {
  // The fit keeps the slate's notes out from under the trail (canvas-reserve.mjs), as it does for the docked chips.
  const reserve = useCanvasReserve()
  const [menu, setMenu] = React.useState(null)
  const [full, setFull] = React.useState(null)
  const current = trail[trail.length - 1]
  const parents = trail.slice(0, -1)
  const parent = parents[parents.length - 1]
  if (!current || (!parents.length && !links.length)) return null
  const go = (shareId, event) => open(shareId, { event })
  const shown = parents.length > 3 ? parents.slice(-3) : parents
  const folded = parents.length > 3 ? parents.slice(0, -3) : []
  // Every item is a flex box 28 px high with its words centered in it (an inline-block's baseline sat the words
  // high, owner 2026-12-03); the words themselves cut short with an ellipsis (Label).
  const crumb = { fontSize: 13, lineHeight: 1.2, px: 0.75, height: 28, borderRadius: 1, color: '#1f2a37', maxWidth: 220, minWidth: 0, display: 'inline-flex', alignItems: 'center', '&:hover': { bgcolor: 'rgba(31,42,55,0.08)' }, '&:focus-visible': { outline: '2px solid #2d6cdf' } }
  const menuItems = [
    parents.length ? <ListSubheader key="above">Above</ListSubheader> : null,
    ...parents.slice().reverse().map((e) => (
      <MenuItem key={`a-${e.shareId}`} onClick={(ev) => { setMenu(null); go(e.shareId, ev) }}>{trailLabel(e)}</MenuItem>
    )),
    links.length ? <ListSubheader key="here">On this slate</ListSubheader> : null,
    ...links.map((l) => {
      const s = status.get(l.shareId)
      const ok = !s || s.state === 'open'
      return (
        <MenuItem key={`c-${l.shareId}`} disabled={!ok}
          onMouseEnter={() => highlight(canvas, l.noteId, true)} onMouseLeave={() => highlight(canvas, l.noteId, false)}
          onClick={(ev) => { highlight(canvas, l.noteId, false); setMenu(null); open(l.shareId, { event: ev, noteId: l.noteId }) }}>
          {childWords(l, status)}
        </MenuItem>
      )
    }),
  ].filter(Boolean)
  const openMenu = (ev) => { onMenu?.(); setMenu(ev.currentTarget) }

  return (
    // An opaque pill: a note the view moved under it never shows its words through the trail's (owner 2026-12-03).
    // On one line at any width: the crumbs give way (ellipsis), never "Linked slates" wrapping out of the pill.
    <Box component="nav" ref={reserve} aria-label="Slate trail" data-slate-trail="" data-trail-for={current.shareId}
      sx={{ position: 'absolute', top: 12, left: 12, zIndex: 6, height: 32, display: 'flex', alignItems: 'center', gap: 0.25, px: 0.5,
        bgcolor: '#ffffff', border: '1px solid rgba(31,42,55,0.14)', borderRadius: 1.5, boxShadow: '0 1px 3px rgba(0,0,0,0.08)', maxWidth: 'calc(100% - 24px)' }}>
      {parent && (
        <ButtonBase aria-label={`Back to ${trailLabel(parent)} (Alt+↑)`} title={`Back to ${trailLabel(parent)} (Alt+↑)`} onClick={(ev) => go(parent.shareId, ev)}
          sx={{ ...crumb, px: 1, fontSize: 16, lineHeight: 1, maxWidth: 'none', justifyContent: 'center' }}><span aria-hidden="true">‹</span></ButtonBase>
      )}
      {phone ? (
        <>
          {parent && <ButtonBase onClick={(ev) => go(parent.shareId, ev)} sx={crumb}><Label>{trailLabel(parent)}</Label></ButtonBase>}
          <ButtonBase aria-label="Slate trail and linked slates" aria-haspopup="menu" onClick={(ev) => setFull(ev.currentTarget)} sx={{ ...crumb, px: 1 }}>⋯</ButtonBase>
          <Menu anchorEl={full} open={Boolean(full)} onClose={() => setFull(null)}>
            {menuItems}
          </Menu>
        </>
      ) : (
        <>
          <Box component="ol" sx={{ display: 'flex', alignItems: 'center', listStyle: 'none', m: 0, p: 0, gap: 0.25, minWidth: 0 }}>
            {folded.length > 0 && (
              <li style={ITEM}><ButtonBase aria-label={`${folded.length} more above`} onClick={(ev) => go(folded[folded.length - 1].shareId, ev)} sx={crumb}>…</ButtonBase><Sep /></li>
            )}
            {shown.map((e) => (
              <li key={e.shareId} style={ITEM}>
                <ButtonBase component="a" href={`/canvas/${e.shareId}`} onClick={(ev) => { ev.preventDefault(); go(e.shareId, ev) }} sx={crumb}><Label>{trailLabel(e)}</Label></ButtonBase>
                <Sep />
              </li>
            ))}
            <li style={ITEM}>
              <Box component="span" aria-current="page" tabIndex={-1} data-trail-current="" sx={{ ...crumb, fontWeight: 600, '&:hover': {} }}><Label>{trailLabel(current)}</Label></Box>
            </li>
          </Box>
          {(links.length > 0 || parents.length > 1) && (
            <ButtonBase aria-haspopup="menu" onClick={openMenu} sx={{ ...crumb, ml: 0.5, color: '#2d6cdf', fontWeight: 500, maxWidth: 'none', flexShrink: 0, whiteSpace: 'nowrap' }}>
              Linked slates ({links.length}) ▾
            </ButtonBase>
          )}
          <Menu anchorEl={menu} open={Boolean(menu)} onClose={() => setMenu(null)}>
            {menuItems}
          </Menu>
        </>
      )}
    </Box>
  )
}

/** The phone's sheet for a tapped linked note: its name and level, and one more tap opens it. */
export function SlateLinkSheet({ target, status, onOpen, onClose }) {
  const s = target ? status.get(target.shareId) : null
  const ok = target && (!s || s.state === 'open')
  return (
    <Drawer anchor="bottom" open={Boolean(target)} onClose={onClose} slotProps={{
      paper: { sx: { borderTopLeftRadius: 12, borderTopRightRadius: 12, p: 2 } }
    }}>
      {target && (
        <Box>
          <Typography variant="overline" sx={{ color: '#4b5563' }}>{s?.level || 'Linked slate'}</Typography>
          <Typography variant="h6" sx={{ mb: 2 }}>{target.text ? childWords(target, status) : childWords({ ...target, text: 'Slate' }, status)}</Typography>
          <Button variant="contained" fullWidth disabled={!ok} sx={{ minHeight: 44 }} onClick={() => onOpen(target)}>Open</Button>
        </Box>
      )}
    </Drawer>
  );
}
