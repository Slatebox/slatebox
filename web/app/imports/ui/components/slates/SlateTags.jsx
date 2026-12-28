import React, { useEffect, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Divider from '@mui/material/Divider'
import ButtonBase from '@mui/material/ButtonBase'
import CheckIcon from '@mui/icons-material/Check'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import IconButton from '@mui/material/IconButton'
import { VISIBILITIES, pressTag, standing, usefulTags } from '../../../api/common/slate-kinds.mjs'
import { COURSE_SLATES_HINT } from '../../../api/common/course-slates.mjs'
import { PHONE_TAP, fingerRoom } from '../../common/muiThemes'
import { keepRoom, roomKept } from './listRoom.mjs'

// Room around a row of tags for a tag's focus ring, which a scrolling row would cut, in px
const RING = 4

// The kinds of slates in a list, to press: once shows only these, again leaves them out, a third time neither. Several
// together: designs or presentations, and not 3D. The tags stand still as they are pressed; what is chosen is also said in
// words (SlateListBar's ListWords). Most used first; past the first few the rest are behind More.
// A phone has one row, to swipe along, and the arrow at its end shows them all at once; so the slates keep the screen.
const SHOWN = 5
const many = (count) => `${count.toLocaleString('en-US')} ${count === 1 ? 'slate' : 'slates'}`

function said({ label, count, apart }, now) {
  if (now === 'only') return `${label}, ${many(count)}. Showing only these. Press to ${apart ? 'put them away' : 'leave them out'}.`
  if (now === 'not') return `${label}, ${many(count)}. Left out. Press to clear.`
  return `${label}, ${many(count)}. Press to show only these.`
}

function Tag({ tag, now, onPress }) {
  return (
    <ButtonBase component="button" type="button" data-slate-tag={tag.id} data-tag-is={now} aria-label={said(tag, now)} title={tag.apart ? COURSE_SLATES_HINT : undefined} onClick={onPress}
      sx={{ height: 32, px: 1.25, gap: 0.75, flex: 'none', maxWidth: '100%', borderRadius: 16, border: 1, fontFamily: (theme) => theme.typography.fontFamily, fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap',
        [PHONE_TAP]: { height: 40, borderRadius: 20, px: 1.5, ...fingerRoom },
        ...(now === 'only' ? { bgcolor: 'primary.main', borderColor: 'primary.main', color: 'primary.contrastText' }
          : now === 'not' ? { borderStyle: 'dashed', borderColor: 'text.secondary', color: 'text.secondary', bgcolor: 'transparent' }
            : { borderColor: 'divider', color: 'text.primary', bgcolor: 'background.paper', '&:hover': { borderColor: 'text.secondary', bgcolor: 'action.hover' } }),
        '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 } }}>
      {/* (one that is left out says "Not" and is dashed: no sign more, so the row keeps its width) */}
      {now === 'only' && <CheckIcon sx={{ fontSize: 16, ml: -0.5, mr: -0.25 }} />}
      <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{now === 'not' ? `Not ${/^[A-Z][a-z]/.test(tag.label) && !tag.id.startsWith('recipe:') ? tag.label[0].toLowerCase() + tag.label.slice(1) : tag.label}` : tag.label}</Box>
      <Box component="span" sx={{ fontWeight: 500, opacity: now === 'off' ? 0.65 : 0.85, fontVariantNumeric: 'tabular-nums' }}>{tag.count.toLocaleString('en-US')}</Box>
    </ButtonBase>
  )
}

/** answer: useSlateTags'. list: the name its room is kept under ('mine', 'team', 'project'). onChoose({ only, not }). */
export default function SlateTags({ answer, choice, onChoose, phone, list }) {
  const [all, setAll] = useState(false)
  const box = useRef(null)
  const row = useRef(null)
  const tags = answer ? usefulTags(answer.tags, answer.total, choice) : []
  useEffect(() => { if (answer && !all) keepRoom(list, 'tags', box.current?.offsetHeight ?? 0) }, [answer, all, list, tags.length])
  // on a phone's row the tag just pressed is whole in sight, or what an address or a card chose
  const lit = [...choice.only, ...choice.not].join()
  useEffect(() => {
    const strip = row.current
    const one = strip?.querySelector('[data-slate-tag]:focus') ?? strip?.querySelector('[data-tag-is="only"], [data-tag-is="not"]')
    if (!one) return
    // (inside the row's own room for a focus ring, RING)
    const [at, edge] = [one.getBoundingClientRect(), strip.getBoundingClientRect()]
    if (at.left < edge.left + RING) strip.scrollLeft += at.left - edge.left - RING
    else if (at.right > edge.right - RING) strip.scrollLeft += at.right - edge.right + RING
  }, [lit, Boolean(answer), all])
  if (!answer) return <Box aria-hidden="true" data-slate-tags="loading" sx={{ height: roomKept(list, 'tags') }} />
  if (!tags.length) return null
  const seen = (tag) => VISIBILITIES.includes(tag.id)
  const kinds = tags.filter((tag) => !seen(tag))
  const open = tags.filter(seen)
  const chosen = (tag) => standing(choice, tag.id) !== 'off'
  const few = (some, most) => { const first = new Set(some.slice(0, most)); return some.filter((tag) => first.has(tag) || chosen(tag)) }
  const shownKinds = all || phone ? kinds : few(kinds, SHOWN)
  const behind = kinds.length - shownKinds.length
  const draw = (tag) => <Tag key={tag.id} tag={tag} now={standing(choice, tag.id)} onPress={() => onChoose(pressTag(choice, tag.id, { twoWay: tag.apart }))} />
  if (phone) {
    return (
      <Box ref={box} role="group" aria-label="Filter by kind" data-slate-tags="" sx={{ display: 'flex', alignItems: 'flex-start', gap: 0.5 }}>
        <Box ref={row} data-slate-tags-row="" sx={{ flex: '1 1 auto', minWidth: 0, display: 'flex', gap: 1, ...(all ? { flexWrap: 'wrap' } : {
          overflowX: 'auto', scrollbarWidth: 'none', '&::-webkit-scrollbar': { display: 'none' }, overscrollBehaviorX: 'contain',
          // room for a tag's focus ring, which a scrolling row would cut
          p: `${RING}px`, m: `-${RING}px` }) }}>
          {tags.map(draw)}
        </Box>
        {tags.length > 2 && (
          <IconButton aria-expanded={all} aria-label={all ? 'Show the tags in one row' : `Show all ${tags.length} tags`} onClick={() => setAll(!all)} data-slate-tags-more="" sx={{ flex: 'none', width: 40, height: 40, color: 'text.secondary' }}>
            <ExpandMoreIcon sx={{ transform: all ? 'rotate(180deg)' : 'none' }} />
          </IconButton>
        )}
      </Box>
    )
  }
  return (
    <Box ref={box} role="group" aria-label="Filter by kind" data-slate-tags="" sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }}>
      {shownKinds.map(draw)}
      {shownKinds.length > 0 && open.length > 0 && <Divider orientation="vertical" flexItem sx={{ my: 0.75, mx: 0.5 }} />}
      {open.map(draw)}
      {(behind > 0 || (all && kinds.length > SHOWN)) && (
        <Button size="small" color="inherit" aria-expanded={all} onClick={() => setAll(!all)} data-slate-tags-more="" sx={{ height: 32, fontWeight: 600, color: 'text.secondary' }}>
          {all ? 'Fewer' : `More (${behind})`}
        </Button>
      )}
    </Box>
  )
}
