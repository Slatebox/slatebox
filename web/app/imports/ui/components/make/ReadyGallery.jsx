import React, { useRef, useState } from 'react'
import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import Chip from '@mui/material/Chip'
import Typography from '@mui/material/Typography'
import { roveCards } from '../../common/roveCards.mjs'
import { LOOKS, lookOf, pictureUrl } from '../../../api/common/make/ready-look.mjs'
import { READY_PAGES } from '../../../api/common/make/ready-list.mjs'
import { CARD_SX } from './MakeTile'

const MATS = ['#e6ecdf', '#f3e7da', '#e3e9f0', '#efe4ea']
/** A page's picture, as wide as fits in a square with some air around it. */
function Still({ page, eager = false }) {
  const { w, h, name } = page
  return <Box component="img" src={pictureUrl(page)} alt="" width={w} height={h} loading={eager ? 'eager' : 'lazy'} decoding="async" draggable={false} data-ready-picture={name}
    sx={{ display: 'block', height: 'auto', width: w > h ? '86%' : `${Math.round(86 * (w / h))}%`, bgcolor: 'background.paper', boxShadow: '0 1px 2px rgb(20 40 30 / 16%), 0 8px 20px rgb(20 40 30 / 16%)' }} />
}
/** The page just pressed, large and in sight while its slate is made. */
function Opening({ page }) {
  return <Box component="main" sx={{ minHeight: '100svh', bgcolor: 'background.default', color: 'text.primary', display: 'grid', placeItems: 'center', alignContent: 'center', gap: 2, p: 3 }}>
    <Box component="img" src={pictureUrl(page)} alt={page.name} sx={{ width: `min(86vw, 520px, ${Math.round((68 * page.w) / page.h)}svh)`, height: 'auto', boxShadow: '0 2px 6px rgb(20 40 30 / 16%), 0 18px 50px rgb(20 40 30 / 18%)' }} />
    <Typography role="status" sx={{ color: 'text.secondary', fontSize: 16 }}>Opening your page</Typography>
  </Box>
}

/**
 * The finished pages, by family, as small still pictures of them in their sample words (made ahead by scripts/design-gallery-pictures.mjs;
 * each is fetched as it comes into sight). The pages themselves are laid out on the server when one is pressed.
 * family: the one shown first; only: that one and no chips; make: the kind a press makes, when another than the family's own was asked for.
 * onPick({ name: the template, title, make, picture }). busy: the one being opened.
 */
export default function ReadyGallery({ family = null, only = false, make = null, onPick, cols, gap = 1, big = false, busy = null, onFamily = null }) {
  const [chosen, setChosen] = useState(() => (lookOf(family) ? family : LOOKS[0].id))
  const at = only && lookOf(family) ? family : chosen, look = lookOf(at)
  const pages = READY_PAGES.filter((page) => page.family === at)
  const buttons = useRef([])
  const [active, setActive] = useState(0)
  buttons.current.length = pages.length
  const show = (id) => { setChosen(id); setActive(0); onFamily?.(id) }
  return <Box data-ready-gallery={at}>
    {!only && <Box role="group" aria-label="Show" sx={{ display: 'flex', flexWrap: 'wrap', gap: big ? 1 : .75, mb: big ? 2 : 1.25 }}>
      {LOOKS.map(({ id, label }) => <Chip key={id} label={label} clickable size={big ? 'medium' : 'small'} data-ready-family={id} aria-pressed={at === id} color={at === id ? 'primary' : 'default'} variant={at === id ? 'filled' : 'outlined'}
        onClick={() => show(id)} sx={{ '@media (pointer: coarse)': { minHeight: big ? 44 : 40, borderRadius: 6 } }} />)}
    </Box>}
    <Box component="ul" aria-label={look.label} aria-busy={Boolean(busy)} sx={{ listStyle: 'none', p: 0, m: 0, display: 'grid', gridTemplateColumns: cols, gap, gridAutoRows: '1fr' }}>
      {pages.map((page, index) => <Box component="li" key={page.id} sx={{ minWidth: 0 }}>
        <ButtonBase ref={(node) => { buttons.current[index] = node }} data-ready-page={page.id} aria-disabled={Boolean(busy) || undefined} aria-label={`${page.name}. ${page.is} Open it`} title={page.is}
          tabIndex={index === Math.min(active, pages.length - 1) ? 0 : -1} onFocus={() => setActive(index)} onKeyDown={(event) => roveCards(event, buttons.current, index, setActive)}
          onClick={() => { if (!busy) onPick({ name: page.id, title: page.name, make: make ?? look.make, picture: <Opening page={page} /> }) }}
          sx={{ ...CARD_SX, p: big ? 1 : .75, opacity: busy && busy !== page.id ? .55 : 1 }}>
          <Box sx={{ aspectRatio: '1', borderRadius: '8px', display: 'grid', placeItems: 'center', bgcolor: MATS[index % MATS.length], overflow: 'hidden', flex: 'none' }}><Still page={page} /></Box>
          <Typography component="span" sx={{ display: 'block', px: big ? .75 : .5, pt: big ? 1 : .75, pb: big ? .75 : .25, fontWeight: 700, fontSize: big ? { xs: 14, sm: 15 } : 13, lineHeight: 1.3 }}>{busy === page.id ? 'Opening' : page.name}</Typography>
        </ButtonBase>
      </Box>)}
    </Box>
  </Box>
}
