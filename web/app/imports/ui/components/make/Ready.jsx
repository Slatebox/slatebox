// The finished ones beside "What should we make?": one quiet row under the first choices (a course to take, an infographic, a
// presentation), a filter's own under its choices, and those the words in the box name. Fetched once the page has drawn.
// Their room is kept while they are on their way (DoorPage.jsx keeps a filter's); a filter with none shows nothing.
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded'
import { Link } from '../../router'
import { lazyQuiet as lazy } from '../../common/guarded'
import { plainColors } from '../../../api/common/svg-values.mjs'
import { WELLS } from '../../../api/common/make/wells.mjs'
import { PHONE_SHOWN, READY, READY_GROUPS, ROW, SHOWN, TABLET_SHOWN, readyFor, readyRow } from '../../../api/common/make/ready.mjs'
import { CARD_SX, FOCUS, STILL_SX, useArt } from './MakeTile'
import { BoardGroups, BoardStrip } from './Boards'
import useReady from './useReady.mjs'

const CourseHeroArt = lazy(() => import('../learn/coursePage/CourseHeroArt'))
const LibraryStill = lazy(() => import('../library/gallery/LibraryStill'))
const ReadyDesign = lazy(() => import('./ReadyDesign'))

const GROUND = { bg: '#15110e', bg2: '#2b2119', ink: '#f6efe3', accent: '#e8b765' }
const whole = { position: 'absolute', inset: 0, width: '100%', height: '100%' }
const ART_OF = { infographics: 'infographic', presentations: 'presentation' }

// this page's own drawing of the kind: nothing to fetch
const Drawn = ({ card }) => <Box sx={{ ...whole, lineHeight: 0 }}>{useArt()[ART_OF[card.group]]}</Box>

/** Its real picture (make/ready.mjs BEST), fetched as it comes near. */
function Real({ card, otherwise }) {
  const [gone, setGone] = useState(false)
  return gone ? otherwise : <Box component="img" src={card.picture} alt="" loading="lazy" decoding="async" onError={() => setGone(true)} sx={{ ...whole, objectFit: 'cover', objectPosition: 'top' }} />
}

// The share picture an infographic has (/library/<slug>/og.png, about 140 KB), only the part of it that is the thing itself,
// without its title. Fetched when it comes into sight: the browser's own lazy loading fetches two screens ahead.
function Shared({ card }) {
  const host = useRef(null), [seen, setSeen] = useState(false), [gone, setGone] = useState(false)
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') { setSeen(true); return undefined }
    const watch = new IntersectionObserver((all) => { if (all.some((entry) => entry.isIntersecting)) { watch.disconnect(); setSeen(true) } })
    watch.observe(host.current)
    return () => watch.disconnect()
  }, [])
  if (gone) return <Drawn card={card} />
  return <Box ref={host} sx={whole}>{seen && <Box component="img" src={`${card.to}/og.png`} alt="" decoding="async" fetchPriority="low" onError={() => setGone(true)} sx={{ position: 'absolute', maxWidth: 'none', aspectRatio: '1200 / 630', width: '250%', left: '-145%', top: '-12%' }} />}</Box>
}

// this page's drawing of the kind stands there until its own picture is drawn over it (on a slow phone that takes seconds), and when it cannot be
const Still = ({ card }) => <><Drawn card={card} /><Box sx={{ ...whole, ...STILL_SX, '& [data-library-still][data-state="drawn"]': { bgcolor: 'background.default' } }}><LibraryStill itemId={card.id} title={card.title} label="" height="100%" /></Box></>

function Course({ card, small }) {
  const p = { ...GROUND, ...plainColors(card.palette) }
  return <Box sx={{ ...whole, background: `radial-gradient(120% 140% at 100% 0%, ${p.bg2} 0%, ${p.bg} 62%)`, display: 'grid', placeItems: 'center' }}>
    {small ? <Box sx={{ width: 36, height: 36, borderRadius: '50%', display: 'grid', placeItems: 'center', bgcolor: p.accent, color: p.bg }}><PlayArrowRoundedIcon /></Box>
      : <CourseHeroArt words={card.title} sceneId={card.scene} palette={card.palette} sx={whole} />}
  </Box>
}

const Design = ({ card }) => <ReadyDesign card={card} otherwise={<Still card={card} />} />

// (a presentation as in the library: the step it is shown by)
const PICTURE = { courses: Course, infographics: Shared, presentations: Still, designs: Design }
const FIELD = { infographics: WELLS.infographic, presentations: WELLS.presentation, designs: '#e6ecdf' }
const Picture = ({ card, small = false, sx }) => {
  const Of = small && card.group !== 'courses' ? Drawn : PICTURE[card.group], drawn = <Of card={card} small={small} />
  return <Box aria-hidden="true" sx={{ position: 'relative', flex: 'none', overflow: 'hidden', borderRadius: '8px', bgcolor: FIELD[card.group], ...sx }}><React.Suspense fallback={null}>{card.picture ? <Real card={card} otherwise={drawn} /> : drawn}</React.Suspense></Box>
}

const TWO_LINES = { display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', overflowWrap: 'anywhere' }
const headingSx = { fontWeight: 800, fontSize: 18, lineHeight: '26px', letterSpacing: '-.015em' }
const moreSx = { fontSize: 15, fontWeight: 600, lineHeight: '26px', color: 'primary.main', borderRadius: 1, whiteSpace: 'nowrap', textDecoration: 'none', '&:hover': { textDecoration: 'underline' }, '&:focus-visible': FOCUS, '@media (pointer: coarse)': { py: '9px', my: '-9px' } }
const Heading = ({ id, children, to, more }) => <Box sx={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 2, mb: 1.5 }}>
  <Typography id={id} component="h2" sx={headingSx}>{children}</Typography>
  {to && <Box component={Link} to={to} data-ready-all="" sx={moreSx}>{more}</Box>}
</Box>
const grid = { listStyle: 'none', p: 0, m: 0, display: 'grid' }

/** The one row: three at most, each a line of its own on a phone. */
const LINE = 82
const ROOM = { minHeight: { xs: 38 + 3 * LINE + 16, sm: 38 + LINE } }
function Row({ onNone }) {
  const lists = useReady(ROW), cards = readyRow(lists), here = ROW.every((group) => lists[group]), none = here && !cards.length
  useLayoutEffect(() => { if (none) onNone?.() }, [none]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!cards.length) return null // (DoorPage.jsx keeps the room)
  return <Box component="section" aria-labelledby="ready-now" data-ready-row="" sx={ROOM}>
    <Heading id="ready-now" to="/library" more={READY.browse}>{READY.now}</Heading>
    {/* (each has its place from the start, so none moves when another comes) */}
    <Box component="ul" sx={{ ...grid, gap: { xs: 1, sm: 1.5 }, gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: `repeat(${here ? cards.length : 3}, minmax(0, 1fr))` } }}>
      {(here ? cards : ROW.map((group) => lists[group]?.[0] ?? null)).map((card, i) => <Box component="li" key={card?.id ?? i} sx={{ minWidth: 0, height: LINE }}>
        {card && <Box component={Link} to={card.group === 'courses' ? card.act.to : card.to} data-ready={card.slug} sx={{ ...CARD_SX, boxSizing: 'border-box', flexDirection: 'row', alignItems: 'center', gap: 1.5, p: 1, textDecoration: 'none' }}>
          <Picture card={card} small sx={{ width: { xs: 104, sm: 72, md: 104 }, height: 64 }} />
          <Box sx={{ minWidth: 0, pr: .5 }}>
            <Typography component="span" sx={{ display: 'block', fontSize: 13, lineHeight: 1.4, color: 'text.secondary' }}>{card.small}</Typography>
            <Typography component="span" sx={{ fontWeight: 700, fontSize: 15, lineHeight: 1.3, ...TWO_LINES }}>{card.title}</Typography>
          </Box>
        </Box>}
      </Box>)}
    </Box>
  </Box>
}

const TALL = { infographics: '4 / 3', designs: '4 / 3' }
/** A finished one: its picture, name and line open its page in the library, its button takes it or copies it at once. */
function Card({ card }) {
  return <Box component="article" data-ready={card.slug} sx={{ ...CARD_SX, boxSizing: 'border-box', p: 1, '&:hover': CARD_SX['&:hover'], '&:has([data-ready-open]:focus-visible)': FOCUS }}>
    <Picture card={card} sx={{ aspectRatio: TALL[card.group] ?? '16 / 9' }} />
    <Box sx={{ px: .75, pt: 1, pb: .25, minWidth: 0, flex: 1 }}>
      <Typography component="h3" sx={{ fontWeight: 700, fontSize: { xs: 14, sm: 16 }, lineHeight: 1.3, ...TWO_LINES }}>
        <Box component={Link} to={card.to} data-ready-open="" sx={{ color: 'inherit', textDecoration: 'none', outline: 'none', '&::after': { content: '""', position: 'absolute', inset: 0, borderRadius: 'inherit' } }}>{card.title}</Box>
      </Typography>
      {card.line && <Typography component="p" sx={{ fontSize: { xs: 13, sm: 14 }, lineHeight: 1.4, color: 'text.secondary', mt: .25, ...TWO_LINES, ...(card.group !== 'courses' && { display: { xs: 'none', sm: '-webkit-box' } }) }}>{card.line}</Typography>}
    </Box>
    <Box component={Link} to={card.act.to} aria-label={`${card.act.says}: ${card.title}`} data-ready-act="" sx={{ position: 'relative', zIndex: 1, alignSelf: 'flex-start', px: .75, py: .75, borderRadius: 1, fontSize: 14, fontWeight: 700, lineHeight: '20px', color: 'primary.main', textDecoration: 'none',
      '&:hover': { textDecoration: 'underline' }, '&:focus-visible': FOCUS, '@media (pointer: coarse)': { minHeight: 44, boxSizing: 'border-box', py: '12px' } }}>{card.act.label}</Box>
  </Box>
}

const COLUMNS = { xs: 'repeat(2, minmax(0, 1fr))', sm: 'repeat(3, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' }
function Group({ group, onKnown }) {
  const cards = useReady([group])[group], known = Boolean(cards), { heading, all, to } = READY_GROUPS[group], id = `ready-${group}`
  useLayoutEffect(() => { if (known) onKnown?.() }, [known]) // eslint-disable-line react-hooks/exhaustive-deps
  if (cards && !cards.length) return null
  return <Box component="section" aria-labelledby={id} aria-busy={!cards} data-ready-group={group}>
    <Heading id={id} to={to} more={all}>{heading}</Heading>
    <Box component="ul" sx={{ ...grid, gap: 1.5, gridAutoRows: '1fr', gridTemplateColumns: COLUMNS }}>
      {(cards?.slice(0, SHOWN) ?? Array.from({ length: SHOWN })).map((card, i) => <Box component="li" key={card?.id ?? i} aria-hidden={card ? undefined : true} sx={{ minWidth: 0, ...(i >= PHONE_SHOWN && { display: { xs: 'none', [i < TABLET_SHOWN ? 'sm' : 'md']: 'block' } }) }}>
        {card ? <Card card={card} /> : <Box sx={{ minHeight: { xs: 220, sm: 280 }, height: '100%', borderRadius: '12px', bgcolor: 'action.hover' }} />}
      </Box>)}
    </Box>
  </Box>
}

/** All the boards, in their groups: those this page makes itself stand there even when the library could not be read. */
function Boards({ onKnown, text, on, enter, onPick }) {
  const cards = useReady(['boards']).boards, known = Boolean(cards)
  useLayoutEffect(() => { if (known) onKnown?.() }, [known]) // eslint-disable-line react-hooks/exhaustive-deps
  return <BoardGroups cards={cards} text={text} on={on} enter={enter} onPick={onPick} />
}
const Strip = ({ here, onAll, onPick }) => <BoardStrip cards={useReady(['boards']).boards} here={here} onAll={onAll} onPick={onPick} />

/** The finished ones the words name, in one line under the filters; it says itself to a screen reader. It follows the person's own
 * keys alone: lists that come after the words wait for the next one, so no choice moves away from under a finger. */
function Fits({ text, kind }) {
  const lists = useReady(ROW), cards = useMemo(() => readyFor(text, { kind, lists }), [text, kind]) // eslint-disable-line react-hooks/exhaustive-deps
  return <Box role="status" data-ready-fits={cards.length || undefined}>
    {cards.length > 0 && <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1, mb: 1.5 }}>
      <Typography component="span" sx={{ fontSize: 15, fontWeight: 600, width: { xs: '100%', sm: 'auto' } }}>{READY.fits}</Typography>
      {cards.map((card, i) => <Box component={Link} key={card.id} to={card.to} data-ready-fit={card.slug} sx={{ boxSizing: 'border-box', minWidth: 0, maxWidth: { xs: '100%', md: 340 }, minHeight: 34, px: 1.75, display: i ? { xs: 'none', sm: 'inline-flex' } : 'inline-flex', alignItems: 'center', gap: .75, borderRadius: 6, border: 1, borderColor: 'divider', bgcolor: 'background.paper', color: 'text.primary', fontSize: 14, textDecoration: 'none',
        '&:hover': { borderColor: 'primary.main' }, '&:focus-visible': FOCUS, '@media (pointer: coarse)': { minHeight: 44 } }}>
        <Box component="span" sx={{ flex: 'none', color: 'text.secondary' }}>{card.kind}</Box>
        <Box component="span" sx={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{card.title}</Box>
      </Box>)}
    </Box>}
  </Box>
}

/** part: 'strip' and 'row' (under the first choices), 'fits' (the words' own) or a filter's id. */
export default function Ready({ part, text, kind, on, enter, here, onAll, onPick, onKnown, onNone }) {
  if (part === 'strip') return <Strip here={here} onAll={onAll} onPick={onPick} />
  if (part === 'boards') return <Boards text={text} on={on} enter={enter} onPick={onPick} onKnown={onKnown} />
  if (part === 'row') return <Row onNone={onNone} />
  return part === 'fits' ? <Fits text={text} kind={kind} /> : <Group group={part} onKnown={onKnown} />
}
