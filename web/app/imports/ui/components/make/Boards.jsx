// The boards of "What should we make?": under Boards all of them, in a few plain groups that the words in the box narrow, and
// on the first page one of each group with the way to all. Every ready-made one has its small drawing (/library/<slug>-still.svg,
// 1 to 2 KB: scripts/catalog-loops.mjs and slate-stills.mjs), fetched as it comes near, so none is drawn while a person waits.
import React, { useMemo, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import Typography from '@mui/material/Typography'
import { Link } from '../../router'
import { lazyQuiet as lazy } from '../../common/guarded'
import { roveCards } from '../../common/roveCards.mjs'
import { DOOR } from '../../../api/common/make/list.mjs'
import { READY, READY_GROUPS } from '../../../api/common/make/ready.mjs'
import { BOARDS, boardGroups, boardStrip, boardsFor, countBoards } from '../../../api/common/make/boards.mjs'
import { WELLS } from '../../../api/common/make/wells.mjs'
import { CARD_SX, FOCUS, RING, STILL_SX, useArt } from './MakeTile'

// (a team's own is drawn from its content: nothing stands there until it is, never the word for it)
const LibraryStill = lazy(() => import('../library/gallery/LibraryStill'))

const whole = { position: 'absolute', inset: 0, width: '100%', height: '100%' }
function Picture({ card }) {
  const art = useArt(), [gone, setGone] = useState(false)
  return <Box aria-hidden="true" sx={{ position: 'relative', flex: 'none', aspectRatio: '16 / 9', borderRadius: '7px', overflow: 'hidden', lineHeight: 0, bgcolor: card.row ? WELLS[card.row.id] : '#faf8f2' }}>
    {card.row ? art[card.row.id]
      : card.builtin && !gone ? <Box component="img" src={`${card.to}-still.svg`} alt="" loading="lazy" decoding="async" onError={() => setGone(true)} sx={{ ...whole, objectFit: 'contain' }} />
        : <Box sx={{ ...whole, ...STILL_SX }}><React.Suspense fallback={null}><LibraryStill itemId={card.id} title={card.title} label="" height="100%" /></React.Suspense></Box>}
  </Box>
}

const TWO_LINES = { display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', overflowWrap: 'anywhere' }
// every one is as high as the next: 9/16 of its width for the picture, then room for a name of two lines and, from a tablet up, two lines of what it is
const WORDS = { xs: 46, sm: 80 }
/** One board, one press: made at once, or opened as a copy. */
const BoardCard = React.forwardRef(function BoardCard({ card, on, enter, onPick, ...rest }, ref) {
  const what = card.row ? { onClick: () => onPick(card.row), 'data-make': card.row.id, 'data-make-on': on ? '' : undefined } : { component: Link, to: `${card.to}?copy=1`, 'data-ready': card.slug }
  return <ButtonBase ref={ref} {...rest} {...what} data-board={card.slug} aria-label={`${card.title}. ${card.line}`} sx={{ ...CARD_SX, boxSizing: 'border-box', p: .75, textDecoration: 'none', ...(on && RING) }}>
    <Picture card={card} />
    <Box sx={{ boxSizing: 'border-box', height: WORDS, px: .5, pt: 1, minWidth: 0, overflow: 'hidden' }}>
      <Typography component="span" sx={{ fontWeight: 700, fontSize: 14, lineHeight: '18px', ...TWO_LINES }}>{card.title}{enter && <Box component="span" sx={{ ml: .75, fontSize: 12, fontWeight: 600, color: 'primary.main', '@media (pointer: coarse)': { display: 'none' } }}>{DOOR.enter}</Box>}</Typography>
      {card.line && <Typography component="span" sx={{ fontSize: 13, lineHeight: '17px', color: 'text.secondary', mt: '2px', ...TWO_LINES, display: { xs: 'none', sm: '-webkit-box' } }}>{card.line}</Typography>}
    </Box>
  </ButtonBase>
})
const GRID = { sm: 'repeat(4, minmax(0, 1fr))', md: 'repeat(6, minmax(0, 1fr))' }
// on a phone a row to swipe, out to the edges of the window; from a tablet up a grid
const rowSx = { listStyle: 'none', p: 0, m: 0, display: { xs: 'flex', sm: 'grid' }, gap: { xs: 1, sm: 1.5 }, gridTemplateColumns: GRID, gridAutoRows: '1fr',
  '@media (max-width:599.95px)': { mx: -2, px: 2, py: .5, my: -.5, overflowX: 'auto', overscrollBehaviorX: 'contain', scrollSnapType: 'x proximity', scrollPaddingInline: '16px', scrollbarWidth: 'none', '&::-webkit-scrollbar': { display: 'none' } } }
const cellSx = { minWidth: 0, flex: { xs: '0 0 148px' }, scrollSnapAlign: { xs: 'start' } }

/** A row or grid of boards: Tab reaches it once, the arrows move in it. wait: how many places are held while they are on their way. */
function Cards({ cards, label, on = [], enter = null, wait = 0, onPick }) {
  const buttons = useRef([]), [active, setActive] = useState(0), at = Math.min(active, cards.length - 1)
  buttons.current.length = cards.length
  return <Box component="ul" aria-label={label} sx={rowSx}>
    {cards.map((card, index) => <Box component="li" key={card.id} sx={cellSx}>
      <BoardCard card={card} on={on.includes(card.row?.id)} enter={Boolean(card.row) && enter === card.row.id} onPick={onPick} ref={(node) => { buttons.current[index] = node }} tabIndex={index === at ? 0 : -1}
        onFocus={() => setActive(index)} onKeyDown={(event) => roveCards(event, buttons.current, index, setActive)} />
    </Box>)}
    {Array.from({ length: Math.max(0, wait - cards.length) }, (_, index) => <Box component="li" aria-hidden="true" key={`wait-${index}`} sx={cellSx}>
      <Box sx={{ boxSizing: 'border-box', height: '100%', p: .75, borderRadius: '12px', bgcolor: 'action.hover', '&::before': { content: '""', display: 'block', aspectRatio: '16 / 9' }, '&::after': { content: '""', display: 'block', height: WORDS } }} />
    </Box>)}
  </Box>
}

const headingSx = { fontWeight: 800, fontSize: 18, lineHeight: '26px', letterSpacing: '-.015em' }
const moreSx = { fontSize: 15, fontWeight: 600, lineHeight: '26px', color: 'primary.main', borderRadius: 1, whiteSpace: 'nowrap', textDecoration: 'none', fontFamily: 'inherit', '&:hover': { textDecoration: 'underline' }, '&:focus-visible': FOCUS, '@media (pointer: coarse)': { py: '9px', my: '-9px' } }
const Head = ({ id, children, more }) => <Box sx={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 2, mb: 1.5 }}>
  <Typography id={id} component="h2" sx={headingSx}>{children}</Typography>{more}
</Box>

/** Under Boards. text: the words in the box; on: the kinds they name; enter: the one Enter makes. */
export function BoardGroups({ cards, text = '', on = [], enter = null, onPick }) {
  const all = useMemo(() => boardGroups(cards), [cards]), { groups, none } = useMemo(() => boardsFor(text, all, on), [all, text, on.join()]) // eslint-disable-line react-hooks/exhaustive-deps
  const count = cards ? countBoards(all) : 0
  return <Box component="section" aria-labelledby="ready-boards" aria-busy={!cards} data-ready-group="boards">
    <Head id="ready-boards" more={<Box component={Link} to={READY_GROUPS.boards.to} data-ready-all="" sx={moreSx}>{READY.browse}</Box>}>{READY_GROUPS.boards.heading}</Head>
    <Typography role="status" data-boards-said="" sx={{ fontSize: 15, color: 'text.secondary', minHeight: 22, mt: -1, mb: 2 }}>{BOARDS.said(countBoards(groups), count, none)}</Typography>
    <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', rowGap: { xs: 3, sm: 4 } }}>
      {groups.map(({ id, label, cards: own }) => <Box component="section" aria-labelledby={`boards-${id}`} key={id} data-board-group={id}>
        <Typography id={`boards-${id}`} component="h3" sx={{ fontWeight: 700, fontSize: 16, lineHeight: '22px', mb: 1 }}>{label}</Typography>
        <Cards cards={own} label={label} on={on} enter={enter} wait={cards ? 0 : 12} onPick={onPick} />
      </Box>)}
    </Box>
  </Box>
}

/** On the first page: one of each group, and the way to all of them. */
export function BoardStrip({ cards, here, onAll, onPick }) {
  const groups = useMemo(() => boardGroups(cards), [cards]), known = Boolean(cards), strip = known ? boardStrip(groups, here) : []
  return <Box component="section" aria-labelledby="boards-strip" data-board-strip="" aria-busy={!known}>
    <Head id="boards-strip" more={<Box component="button" type="button" data-boards-all="" onClick={onAll} sx={{ ...moreSx, border: 0, p: 0, bgcolor: 'transparent', cursor: 'pointer' }}>{BOARDS.all(known ? countBoards(groups) : 0)}</Box>}>{BOARDS.heading}</Head>
    <Cards cards={strip} label={BOARDS.heading} wait={known ? 0 : 6} onPick={onPick} />
  </Box>
}
