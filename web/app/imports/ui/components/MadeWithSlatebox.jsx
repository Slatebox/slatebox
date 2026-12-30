// The "Made with Slatebox · Make your own" mark (imports/api/common/made-with.mjs): a small chip in a corner of a
// shared or public surface that opens /new?ref=made-with&from=<surface>. The surface decides whether its viewer sees
// it (showMadeWith); this component asks the server once whether the mark is on here (madeWith.status: always on
// Slatebox Cloud, off on a self-hosted server until its administrator turns it on) and draws it, clear of the content.
// Inside another site's frame the link opens the whole tab (target _top); elsewhere a new tab, so the viewer keeps what
// they were looking at. copyTo (a library item's ?copy=1 address) adds Copy this beside it (copyLabel: other words). one: a single chip (a
// phone's presentation player folds its asks into one): with copyTo, "Made with Slatebox · Copy this" (or copyLabel) to
// the copy. 'small': the same one chip at the mark's own size (a shared link's player on a wide screen).
// report ({ key, projectKey, presenting }): the small Report beside it (report/ReportSlate.jsx), on a slate somebody else made.
const COPY_THIS = 'Copy this'
export const MADE_WITH_COPY_TEXT = 'Made with Slatebox · Copy this'
import React from 'react'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import { useTheme } from '@mui/material/styles'
import CONSTANTS from '../../api/common/constants'
import { isCloudEdition } from '../../api/common/edition.mjs'
import { MADE_WITH_LABEL, MADE_WITH_TEXT, inFrame, madeWithHref, madeWithTarget } from '../../api/common/made-with.mjs'
import { CORNER_MARK_VAR } from '../../api/common/corner-model.mjs'
import { DOCK_MOVE } from '../../api/common/corner-dock.mjs'
import { ReportSlateLink } from './report/ReportSlate'
import { useBottomTurn } from '../../api/client/bottom-popups.mjs'

let asked = null
/** Whether this server shows the mark: asked once per page load (forget() after an admin change). */
export function madeWithEnabled() {
  if (!asked) {
    // only an answer that says on draws it (a self-hosted server whose administrator hid it says off); a failed ask is asked again
    asked = Meteor.callAsync(CONSTANTS.methods.madeWith.status).then(
      (answer) => answer?.enabled === true,
      () => { asked = null; return false },
    )
  }
  return asked
}
madeWithEnabled.forget = () => { asked = null }

export function useMadeWithEnabled() {
  const [enabled, setEnabled] = React.useState(null)
  React.useEffect(() => {
    let live = true
    madeWithEnabled().then((on) => { if (live) setEnabled(on) })
    return () => { live = false }
  }, [])
  return enabled
}

// Where the mark sits: a corner of its surface ('absolute' inside a positioned parent), or 'inline' in a page's flow.
const CORNERS = {
  'bottom-left': { left: { xs: 8, sm: 12 }, bottom: { xs: 8, sm: 12 } },
  // (beside a presentation's bar: barAndMark.mjs says how high)
  'bottom-right': { right: { xs: 8, sm: 12 }, bottom: { xs: 'var(--sb-mark-foot, 8px)', sm: 'var(--sb-mark-foot, 12px)' } },
  // A presentation with controls: where they reach the corner the mark sits just above them (the top is the narrative's).
  'present': { right: { xs: 8, sm: 12 }, bottom: { xs: 'var(--sb-mark-foot, 72px)', md: 'var(--sb-mark-foot, 12px)' } },
}

export default function MadeWithSlatebox({ surface, show = true, placement = 'bottom-left', at = null, tone = null, zIndex = 5, copyTo = null, copyLabel = COPY_THIS, one = false, report = null }) {
  const enabled = useMadeWithEnabled()
  const theme = useTheme()
  const mark = React.useRef(null)
  const [framed] = React.useState(() => inFrame())
  // In a corner it is one of the foot of the screen's popups and the quietest (bottom-popups.mjs madeWith): it waits while
  // the architecture bar, a guest's save card or a Pro offer is up. In a page's flow (inline) it is not a popup.
  const corner = placement !== 'inline'
  // Report stands here too where this server shows no mark (a self-hosted server whose administrator hid it)
  const something = enabled === true || (report && enabled === false)
  const turn = useBottomTurn('madeWith', Boolean(corner && show && something))
  const shown = Boolean(show && something && (!corner || turn))
  // a place of its own (at) is not the bottom-left corner the presence pill keeps clear of
  const ownPlace = Boolean(at)
  // In the bottom-left corner it keeps where it ends (--sb-made-with-end), so the presence pill
  // (CornerPresence, corner-model.mjs cornerPlace) starts right of it instead of covering it.
  React.useLayoutEffect(() => {
    const node = mark.current
    if (!shown || placement !== 'bottom-left' || ownPlace || !node || typeof document === 'undefined') return undefined
    const root = document.documentElement
    const place = () => {
      const box = node.getBoundingClientRect()
      if (box.width > 0) root.style.setProperty(CORNER_MARK_VAR, `${Math.round(box.right)}px`)
      else root.style.removeProperty(CORNER_MARK_VAR)
      // the corner's stack (CanvasCornerDock.jsx) stands on it where there is no Undo/Redo
      window.dispatchEvent(new Event(DOCK_MOVE))
    }
    place()
    const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : null
    watch?.observe(node)
    window.addEventListener('resize', place)
    return () => {
      watch?.disconnect()
      window.removeEventListener('resize', place)
      root.style.removeProperty(CORNER_MARK_VAR)
      window.dispatchEvent(new Event(DOCK_MOVE))
    }
  }, [shown, placement, ownPlace])
  if (!show || enabled === null) return null
  if (!report && enabled !== true) return null
  // another popup has the foot of the screen
  if (!shown) return null
  const dark = (tone || theme.palette.mode) === 'dark'
  const inline = placement === 'inline'
  const target = madeWithTarget(framed)
  const pill = {
    display: 'inline-flex', alignItems: 'center', gap: 0.75, minWidth: 0, minHeight: 28,
    px: 1.25, py: 0.5, borderRadius: '999px', textDecoration: 'none', whiteSpace: 'nowrap',
    fontSize: 12, lineHeight: 1.4, fontWeight: 500, letterSpacing: 0.1,
    color: dark ? '#f4f1e8' : '#193c2f',
    bgcolor: dark ? 'rgba(18, 18, 18, 0.78)' : 'rgba(255, 254, 248, 0.92)',
    border: '1px solid', borderColor: dark ? 'rgba(255, 255, 255, 0.18)' : 'rgba(25, 60, 47, 0.18)',
    boxShadow: dark ? '0 2px 10px rgb(0 0 0 / 35%)' : '0 2px 10px rgb(25 53 41 / 12%)',
    backdropFilter: 'blur(6px)', opacity: 0.9, transition: 'opacity 120ms ease',
    '&:hover, &:focus-visible': { opacity: 1, textDecoration: 'underline' },
    '&:focus-visible': { outline: '2px solid', outlineColor: dark ? '#f2ce8b' : '#39604c', outlineOffset: 2 },
  }
  return (
    <Box
      ref={mark}
      data-made-with-chip={surface}
      sx={{
        ...(inline ? { position: 'static', alignSelf: 'flex-start', mt: 3 } : { position: 'absolute', zIndex, ...(at || CORNERS[placement]) }),
        display: 'inline-flex', alignItems: 'center', gap: 0.5, maxWidth: 'calc(100% - 16px)',
        '@media print': { display: 'none' },
      }}
    >
      {one && copyTo ? (
        <Box component="a" href={copyTo} target={target} rel="noopener" data-made-with={surface} data-made-with-copy={surface} sx={{ ...pill, fontWeight: 600, ...(one !== 'small' && { minHeight: 44, px: 2, fontSize: 14 }) }}>
          <Box component="img" src="/images/sb_yellow_boxes.svg" alt="" aria-hidden="true" sx={{ width: 16, height: 16, flex: 'none' }} />
          <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{copyLabel === COPY_THIS ? MADE_WITH_COPY_TEXT : `Made with Slatebox · ${copyLabel}`}</Box>
        </Box>
      ) : enabled === true && (
      <Box component="a" href={madeWithHref(surface, { cloud: isCloudEdition(Meteor.settings) })} target={target} rel="noopener" aria-label={MADE_WITH_LABEL} data-made-with={surface} sx={{ ...pill, ...(one && { minHeight: 44, px: 2, fontSize: 14 }) }}>
        <Box component="img" src="/images/sb_yellow_boxes.svg" alt="" aria-hidden="true" sx={{ width: 14, height: 14, flex: 'none' }} />
        <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{MADE_WITH_TEXT}</Box>
      </Box>
      )}
      {report && (
        <Box component="span" sx={{ display: 'inline-flex', flex: 'none', '& .sb-report-link': { ...pill, ...(one && { minHeight: 44, px: 2, fontSize: 14 }), cursor: 'pointer', fontFamily: 'inherit' } }}>
          <ReportSlateLink where={report} framed={framed} />
        </Box>
      )}
      {copyTo && !one && (
        <Box component="a" href={copyTo} target={target} rel="noopener" data-made-with-copy={surface} sx={{ ...pill, flex: 'none', fontWeight: 600 }}>{copyLabel}</Box>
      )}
    </Box>
  )
}
