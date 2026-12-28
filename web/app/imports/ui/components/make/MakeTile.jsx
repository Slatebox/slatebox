import React, { useEffect, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import Typography from '@mui/material/Typography'
import { roveCards } from '../../common/roveCards.mjs'
import { DOOR } from '../../../api/common/make/list.mjs'
import { CARD } from '../../../api/common/card-tokens.mjs'
import { WELLS } from '../../../api/common/make/wells.mjs'

// The pictures: asked for once the page has drawn, so the question and the names never wait for them. Until they are here
// (or if they never come) a tile holds its place with a quiet field.
let art = null
export function useArt() {
  const [ready, setReady] = useState(art)
  useEffect(() => {
    if (ready) return undefined
    let live = true
    const frame = requestAnimationFrame(() => import('./art').then((m) => { art = m.ART; if (live) setReady(art) }).catch(() => { /* names and lines are enough */ }))
    return () => { live = false; cancelAnimationFrame(frame) }
  }, [ready])
  return ready ?? {}
}

// The served page (server/first-load/new-shell-early.mjs) has the same pictures in it: until this page's own are here, a tile
// takes its from there, so none goes empty as the one page takes over from the other.
const served = (id) => (globalThis.document?.getElementById?.(`sb-a-${id}`)
  ? <svg viewBox="0 0 160 90" width="100%" height="100%" style={{ display: 'block' }} aria-hidden="true" focusable="false"><use href={`#sb-a-${id}`} /></svg> : null)

export const FOCUS = { outline: '3px solid', outlineColor: 'primary.main', outlineOffset: '2px' }
export const CARD_SX = { width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'stretch', justifyContent: 'flex-start', textAlign: 'left', minWidth: 0, bgcolor: 'background.paper', color: 'text.primary',
  position: 'relative', borderRadius: `${CARD.radius}px`, border: 1, borderColor: 'divider', transition: 'border-color .15s, box-shadow .15s',
  '&:hover': { borderColor: 'primary.main', boxShadow: (theme) => (theme.palette.mode === 'dark' ? '0 8px 22px rgb(0 0 0 / 36%)' : '0 8px 22px rgb(25 53 41 / 10%)') },
  '&.Mui-focusVisible, &:focus-visible': FOCUS, '@media (prefers-reduced-motion: reduce)': { transition: 'none' } }
/** A library picture (gallery/LibraryStill.jsx) in a card of this page: seen once it is drawn, so no card ever says that it is drawing. */
export const STILL_SX = { '& [data-library-still]': { border: 0, borderRadius: 0, bgcolor: 'transparent', '&:not([data-state="drawn"])': { visibility: 'hidden' } } }
/** The ring of the one Enter makes: drawn over the border, so nothing moves when it does. */
export const RING = { '&::after': { content: '""', position: 'absolute', inset: '-1px', border: 2, borderColor: 'primary.main', borderRadius: 'inherit', pointerEvents: 'none' } }

// (the narrowest phones: a smaller picture, so a long name such as Certificate is never cut)
const NARROW = '@media (max-width:379.95px)'
/** One choice: its picture, its name and its line; the whole card is the button. big: on the page; dense: a name alone; low: a lower picture.
 * On the page's filters: many (small) is half as wide, on a phone a line with its picture beside the name; a lone one (wide) lies across the page. */
export function MakeTile({ row, picture, on = false, last = false, enter = false, big = false, dense = false, low = false, small = false, wide = false, ...button }) {
  const flat = wide ? { flexDirection: 'row', alignItems: 'center', gap: { xs: .5, sm: 1.5 } } : small ? { flexDirection: { xs: 'row', sm: 'column' }, alignItems: { xs: 'center', sm: 'stretch' } } : null
  // beside the name where there is room for both; on a narrow tile "Last time" takes the line's place
  const side = enter ? DOOR.enter : last ? DOOR.last : '', below = last && !enter
  return <ButtonBase {...button} data-make={row.id} data-make-on={on ? '' : undefined} aria-label={`${row.label}. ${row.line}${last ? `. ${DOOR.last}` : ''}`}
    sx={{ ...CARD_SX, p: big ? 1 : .75, ...flat, ...(on && RING) }}>
    <Box aria-hidden="true" sx={{ aspectRatio: low ? '2 / 1' : '16 / 9', borderRadius: '8px', overflow: 'hidden', bgcolor: WELLS[row.id] ?? 'action.hover', lineHeight: 0, flex: 'none', ...(wide ? { width: { xs: 112, sm: 160 } } : small && { width: { xs: 64, sm: '100%' }, [NARROW]: { width: 36 } }) }}>{picture}</Box>
    <Box sx={{ px: dense ? 0 : big ? .75 : .5, pt: big ? 1 : .75, pb: big ? .75 : .25, minWidth: 0, textAlign: dense ? 'center' : 'left', ...(wide ? { py: 0, flex: 1 } : small && { pt: { xs: 0, sm: .75 }, pb: { xs: 0, sm: .5 }, flex: { xs: 1, sm: 'none' }, [NARROW]: { pr: 0 } }) }}>
      <Box sx={{ display: 'flex', alignItems: 'baseline', justifyContent: dense ? 'center' : 'space-between', gap: 1, height: small ? { xs: 'auto', sm: 21 } : big ? 23 : 19 }}>
        <Typography component="span" sx={{ fontWeight: 700, fontSize: small ? { xs: 14, sm: 15 } : big ? { xs: 15, sm: 17 } : dense ? 13 : 14, lineHeight: 1.3, whiteSpace: small ? { xs: 'normal', sm: 'nowrap' } : 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', ...(small && { [NARROW]: { fontSize: 13 } }) }}>{row.label}</Typography>
        {!dense && side && <Typography component="span" aria-hidden="true" sx={{ fontSize: 12, fontWeight: 600, flex: 'none', ...(below && { display: big ? { xs: 'none', sm: 'inline' } : 'none' }), color: enter ? 'primary.main' : 'text.secondary', ...(enter && { '@media (pointer: coarse)': { display: 'none' } }) }}>{side}</Typography>}
      </Box>
      {!dense && <Typography component="span" sx={{ display: small ? { xs: 'none', sm: 'block' } : 'block', fontSize: small ? 13 : big ? { xs: 13, sm: 14 } : 12, lineHeight: 1.4, color: 'text.secondary', mt: '1px' }}>{below ? <>
        <Box component="span" sx={{ display: big ? { xs: 'inline', sm: 'none' } : 'inline' }}>{DOOR.last}</Box>{big && <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>{row.line}</Box>}
      </> : row.line}</Typography>}
      {wide && row.hint && <Typography component="span" sx={{ display: { xs: 'none', sm: 'block' }, fontSize: 14, lineHeight: 1.4, color: 'text.secondary' }}>For example: {row.hint}</Typography>}
    </Box>
    {wide && <Box component="span" aria-hidden="true" sx={{ flex: 'none', mr: 1.5, px: 2.5, py: 1, border: 1, borderColor: 'text.secondary', borderRadius: 6, fontFamily: 'fontFamily', fontSize: 15, fontWeight: 700, lineHeight: '22px', display: { xs: 'none', sm: 'block' } }}>{DOOR.start}</Box>}
  </ButtonBase>
}

/** The choices in a grid. Tab reaches it once; the arrows move as it is laid out. on: ids with the ring; enter: the one Enter makes. */
export function MakeTiles({ rows, on = [], enter = null, last = [], onPick, cols, gap = 1, big = false, dense = false, low = false, small = false, wide = false, label }) {
  const pictures = useArt()
  const buttons = useRef([])
  const [active, setActive] = useState(0)
  const at = Math.min(active, rows.length - 1)
  buttons.current.length = rows.length
  return <Box component="ul" aria-label={label} data-make-tiles="" sx={{ listStyle: 'none', p: 0, m: 0, display: 'grid', gridTemplateColumns: cols, gap, gridAutoRows: '1fr' }}>
    {rows.map((row, index) => <Box component="li" key={row.id} sx={{ minWidth: 0 }}>
      <MakeTile row={row} picture={pictures[row.id] ?? served(row.id)} on={on.includes(row.id)} enter={enter === row.id} last={last.includes(row.id)} big={big} dense={dense} low={low} small={small} wide={wide}
        ref={(node) => { buttons.current[index] = node }} tabIndex={index === at ? 0 : -1} onFocus={() => setActive(index)}
        onKeyDown={(event) => roveCards(event, buttons.current, index, setActive)} onClick={() => onPick(row)} />
    </Box>)}
  </Box>
}
