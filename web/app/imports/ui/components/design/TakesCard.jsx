import React, { useEffect, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import Typography from '@mui/material/Typography'
import CircularProgress from '@mui/material/CircularProgress'
import IconButton from '@mui/material/IconButton'
import CloseIcon from '@mui/icons-material/Close'
import UndoIcon from '@mui/icons-material/Undo'
import { roveCards } from '../../common/roveCards.mjs'
import StarterPage from '../make/StarterPage'
import ChangeSlider from './ChangeSlider'
import useNewest from './useNewest.mjs'
import { KEEP_FIRST } from './waiting.mjs'

// Under a reply about a design: the ones to choose from (small, with their names; on a phone names only, for they stand above),
// or what waits for Keep, or, once it is on the slate, Undo, the slider and the way back to the others.
/** "Two chairs 2": the number never stands alone on a second line. */
const numbered = (name) => String(name ?? '').replace(/ (\d+)$/, '\u00a0$1')
const round = { borderRadius: 5, textTransform: 'none', minHeight: 36, px: 2, '@media (pointer: coarse)': { minHeight: 44 } }

export default function TakesCard({ choice, last, busy, drafted = false, phone, onPick, onMore, onDrop, onUndo, onOthers, onSlide, onLook, onFill }) {
  return choice ? <Choice key={`${choice.turn} ${choice.source}`} {...{ choice, busy, drafted, phone, onPick, onMore, onDrop, onLook }} /> : <Done {...{ last, busy, phone, onUndo, onOthers, onSlide, onFill }} />
}

function Choice({ choice, busy, drafted, phone, onPick, onMore, onDrop, onLook }) {
  const { items, source, phase } = choice
  // (what is said of them gives them a new turn, and the same one stays marked)
  const [at, setAt] = useState(() => Math.max(0, items.findIndex(({ key }) => key === choice.marked)))
  const row = useRef(null), card = useNewest(`${phase} ${items.length}`)
  const on = items[Math.min(at, items.length - 1)]
  // on a phone only one page fits above the talk: the one that is pressed
  useEffect(() => { if (on) onLook(on) }, [on?.key, phase]) // eslint-disable-line react-hooks/exhaustive-deps
  // the small map would lie over the last of them: it is put away while there is something to choose
  useEffect(() => {
    const marked = [document.querySelector('#slateCanvas'), document.body]
    for (const one of marked) one?.setAttribute('data-choosing', '')
    return () => { for (const one of marked) one?.removeAttribute('data-choosing') }
  }, [])
  if (phase === 'finishing') return null
  const many = source !== 'keep' && items.length > 1
  const making = phase === 'making'
  const said = many && items.every((one) => one.words?.length) // other words: they are read, not looked at
  return <Box ref={card} data-design-choice={source} sx={{ display: 'grid', gap: phone ? 0.75 : 1.25, gridTemplateColumns: 'minmax(0, 1fr)', mt: 0.5 }}>
    {many && <Box ref={row} role="radiogroup" aria-label="The designs to choose from" onKeyDown={(event) => roveCards(event, [...row.current.querySelectorAll('[role=radio]')], items.indexOf(on), setAt)}
      sx={said ? { display: 'grid', gap: 0.75, gridTemplateColumns: 'minmax(0, 1fr)' } : phone ? { display: 'grid', gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))`, gap: 0.75, alignItems: 'stretch' } : { display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 1, alignItems: 'stretch' }}>
      {items.map((one, i) => <ButtonBase key={one.key} role="radio" aria-checked={one === on} tabIndex={one === on ? 0 : -1} data-design-take={one.key} onClick={() => setAt(i)} onDoubleClick={() => !busy && !drafted && !making && onPick(one.key)}
        sx={(theme) => (said ? { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', justifyItems: 'start', textAlign: 'left', gap: 0.25, px: 1.5, py: 1, minHeight: 44, borderRadius: 2, border: 2, borderColor: one === on ? 'primary.main' : 'divider', bgcolor: one === on ? theme.palette.shell?.selected : 'transparent', color: one === on ? theme.palette.shell?.selectedInk : 'text.primary' } : phone ? { px: 0.75, minHeight: 40, borderRadius: 2.5, border: 1, typography: 'caption', lineHeight: 1.2, textAlign: 'center', borderColor: one === on ? 'primary.main' : 'divider', bgcolor: one === on ? 'primary.main' : 'transparent', color: one === on ? 'primary.contrastText' : 'text.primary' }
          : { display: 'flex', flexDirection: 'column', justifyContent: 'flex-start', gap: 0.5, p: 0.75, borderRadius: 2, border: 2, borderColor: one === on ? 'primary.main' : 'transparent', bgcolor: one === on ? theme.palette.shell?.selected : 'transparent', color: one === on ? theme.palette.shell?.selectedInk : 'text.primary',
            '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 } })}>
        {!phone && !said && <Box aria-hidden sx={{ width: '100%', aspectRatio: '5 / 7', display: 'grid', placeItems: 'center', overflow: 'hidden' }}>
          <Box sx={{ width: `${Math.min(100, (one.small.shape.width / one.small.shape.height) * 140)}%`, borderRadius: '4px', overflow: 'hidden', boxShadow: '0 1px 3px rgb(0 0 0 / 18%)' }}><StarterPage page={one.small} /></Box>
        </Box>}
        {said && <Typography component="span" variant="body2" sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{one.words.join(' / ')}</Typography>}
        {!(said && phone) && <Typography component="span" variant="caption" sx={said ? { lineHeight: 1.25 } : phone ? { font: 'inherit' } : { lineHeight: 1.25, textAlign: 'center', fontWeight: 500, fontSize: 12, mx: -0.75, overflowWrap: 'anywhere' }}>{numbered(one.name)}</Typography>}
      </ButtonBase>)}
    </Box>}
    {/* the words of theirs the one that is marked has no room for, before anybody chooses it */}
    {on?.short && <Typography variant="body2" color="text.secondary" role="status" data-design-short="" sx={{ overflowWrap: 'anywhere' }}>{on.short}</Typography>}
    {making && <Typography variant="body2" color="text.secondary" role="status" sx={{ display: 'flex', alignItems: 'center', gap: 1 }}><CircularProgress size={14} />Making {items.length === 1 ? 'two more' : 'one more'}…</Typography>}
    {/* (taken now, it would change the slate under what waits for its Keep) */}
    {drafted && !busy && source !== 'keep' && <Typography variant="body2" color="text.secondary" data-design-after="">{KEEP_FIRST}</Typography>}
    {source === 'keep' ? <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
      <Button variant="contained" sx={round} disabled={busy} onClick={() => onPick(items[0]?.key ?? null)} data-design-keep="">{choice.removes ? 'Take it out' : 'Keep'}</Button>
      <Button sx={round} disabled={busy} onClick={onDrop} data-design-drop="">{choice.removes ? 'Leave it' : 'Discard'}</Button>
    </Box> : <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
      <Button variant="contained" sx={{ ...round, px: 1.75, whiteSpace: 'nowrap' }} disabled={busy || drafted || making} onClick={() => onPick(on.key)} data-design-use="">{items.length > 1 || making ? 'Use this one' : 'Use it'}</Button>
      {source !== 'ready' && !choice.own && <Button variant="outlined" sx={{ ...round, px: 1.75, whiteSpace: 'nowrap' }} disabled={busy || making} onClick={onMore} data-design-more="">{source === 'drawing' ? 'Another one' : 'Three more'}</Button>}
      {!making && <IconButton aria-label="None of these" title="None of these" disabled={busy} onClick={onDrop} data-design-drop="" sx={{ ml: 'auto', mr: -1, width: 36, height: 36, '@media (pointer: coarse)': { width: 44, height: 44 } }}><CloseIcon fontSize="small" /></IconButton>}
    </Box>}
  </Box>
}

function Done({ last, busy, phone, onUndo, onOthers, onSlide, onFill }) {
  const { slider, undo, others, fill = [] } = last, card = useNewest()
  if (!undo && !others) return null
  const back = undo ? <Button variant="outlined" size="small" startIcon={<UndoIcon />} sx={{ ...round, px: 1.5, flex: 'none' }} disabled={busy} onClick={onUndo} data-design-undo="">Undo</Button> : null
  const count = others?.items.length ?? 0
  return <Box ref={card} data-design-done="" sx={{ display: 'grid', gap: 1, gridTemplateColumns: 'minmax(0, 1fr)' }}>
    {/* what is still a stand-in: one press goes to it, to type over */}
    {undo && fill.length > 0 && <Box role="group" aria-label="Still yours to fill in" sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
      {fill.map(({ id, label }) => <Button key={id} size="small" variant="outlined" disabled={busy} onClick={() => onFill(id)} data-design-fill={id} aria-label={`Go to “${label}”`}
        sx={{ borderRadius: 5, px: 1.25, py: 0.25, minHeight: 32, fontWeight: 400, textTransform: 'none', color: 'text.primary', borderColor: 'divider', '@media (pointer: coarse)': { minHeight: 44 } }}>{label}</Button>)}
    </Box>}
    {slider && <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}><ChangeSlider slider={slider} disabled={busy} onChange={onSlide} />{phone && back}</Box>}
    {(!(slider && phone) || count > 0) && <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
      {!(slider && phone) && back}
      {count > 0 && <Button size="small" sx={{ ...round, px: 1.5 }} disabled={busy} onClick={onOthers} data-design-others="">{count === 1 ? 'Bring back the other one' : 'Bring back the other two'}</Button>}
    </Box>}
  </Box>
}
