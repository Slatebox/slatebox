// The slate's call in the canvas's bottom-left corner: the people in it as circles, this person's own buttons in one bar
// under them, and one line about their microphone. On a small canvas it is slim: the buttons and the people small in one row,
// and nothing of it comes or goes. What it shows (sizes, who is behind the "+12", the line) is call-corner.mjs's. Its empty room is the canvas's: only circles, names and buttons take the pointer.
import React, { useEffect, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import Popover from '@mui/material/Popover'
import MicOffIcon from '@mui/icons-material/MicOff'
import MicIcon from '@mui/icons-material/Mic'
import { useTheme } from '@mui/material/styles'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useAudioTrack } from '@daily-co/daily-react'
import { BETWEEN, CORNER_WORDS, cornerLayout, ringsOf, shownPeople, slimLayout } from '../../../api/common/call-corner.mjs'
import { PersonMark, pillColors } from '../presence/marks'
import VideoParticipant from '../VideoParticipant'
import CallControls, { CallHint } from './CallControls'

const visuallyHidden = { position: 'absolute', width: '1px', height: '1px', p: 0, m: '-1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0 }
// It keeps its room while it waits, so nothing else in the corner moves.
const stepsAside = { transition: 'opacity .15s ease, visibility .15s', '&[data-call-waits]': { opacity: 0, visibility: 'hidden' }, '@media (prefers-reduced-motion: reduce)': { transition: 'none' } }
// The hint beside the buttons from this much room on; with less, it stands over the circles.
const HINT_BESIDE = 800

/**
 * The corner's colors: the presence pill's, the red of Leave the call (white on it reads 5.9:1), and a person's color as
 * their ring: people's colors are dark (white initials stand on them), so on a dark slate the ring is a lighter shade of it.
 */
export const cornerColors = (theme) => ({ ...pillColors(theme), leave: '#b3392f', ring: (color) => (theme.palette.mode === 'dark' ? `color-mix(in srgb, ${color} 58%, white)` : color) })

function Row({ person, colors, speakingId, steady }) {
  const audio = useAudioTrack(person.id)
  const micOff = steady ? steady.micOff : person.away ? Boolean(person.micOff) : audio.isOff
  const speaking = speakingId === person.id && !micOff
  const Icon = micOff ? MicOffIcon : MicIcon
  return (
    <Box component="li" sx={{ display: 'flex', alignItems: 'center', gap: 1.25, px: 1, minHeight: 40, fontSize: 13.5 }}>
      <PersonMark person={{ ...person, speaking }} colors={colors} size={26} />
      <Box component="span" sx={{ flex: '1 1 auto', minWidth: 0, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{person.you ? 'You' : person.name}</Box>
      {speaking && <Box component="span" sx={{ fontSize: 12, color: colors.ink2 }}>speaking</Box>}
      <Icon fontSize="small" titleAccess={micOff ? 'Microphone off' : 'Microphone on'} sx={{ flex: 'none', color: micOff ? colors.ink2 : colors.speaking }} />
    </Box>
  )
}

const ANYWHERE = { width: null, small: false }

/**
 * people: [{ id, key, name, you, color, away, micOff }], this person included. speakingId: whose voice it is now.
 * video: the call has pictures. steady: this person's
 * own microphone while the call moves rooms. me: what CallControls and CallHint need of this person. room: what
 * useCornerRoom measures; on a small canvas the call is slim (slimLayout), and what its line would say is a mark on the
 * button it is about. waits: what stands aside, in its own place, while this person writes a note a larger canvas has no
 * other room for: 'line', 'people' (useWordsInSight).
 */
export default function CallCorner({ people, speakingId = null, video = false, steady = null, me, hint, room = ANYWHERE, listen = null, waits = '' }) {
  const theme = useTheme()
  const colors = cornerColors(theme)
  const phone = useMediaQuery('(max-width:599.95px)', { noSsr: true })
  const slim = room.small
  const [list, setList] = useState(null) // what the list of everyone hangs from
  const beside = room.width === null || room.width >= HINT_BESIDE
  const layout = slim ? slimLayout({ count: people.length, column: room.column, room: room.column ? room.between : room.width, height: room.canvas })
    : cornerLayout({ count: people.length, video, phone, room: room.width })
  const kept = useRef(null)
  const speaker = people.find((person) => person.id === speakingId)
  const row = shownPeople({ people, shown: layout.shown, speaking: speaker?.key ?? null, kept: kept.current })
  useEffect(() => { kept.current = row.kept })
  const { own, gap } = ringsOf(layout.size)
  // The line goes with its press: with the keyboard, the focus goes on to the microphone's button (the first one), not to the page.
  const buttons = useRef(null)
  const lineGoes = (run) => (event) => { run(); if (event.detail === 0) buttons.current?.querySelector('[data-call-button]')?.focus() }
  const line = (
    <Box data-call-waits={waits.includes('line') || undefined} sx={{ maxWidth: '100%', ...stepsAside }}>
      <CallHint hint={hint} colors={colors} phone={phone} onAction={lineGoes(me.onMic)} onClose={lineGoes(me.onCloseHint)} />
    </Box>
  )
  const crowd = layout.size > 0 && (
    <Box component="ul" data-call-people="" data-call-waits={waits.includes('people') || undefined}
      sx={{ ...stepsAside, listStyle: 'none', m: 0, p: slim ? `${own}px` : 0, ...(!slim && { pt: `${2 * own}px`, pl: `${own}px` }), display: 'flex', alignItems: 'flex-end', gap: `${gap}px` }}>
      {row.shown.map((person) => (
        <VideoParticipant key={person.key} person={person} size={layout.size} names={layout.names} colors={colors} showVideo={video}
          active={person.id === speakingId} steady={person.you ? steady : null} />
      ))}
      {row.hidden.length > 0 && (
        <Box component="li" sx={{ width: layout.size, flex: 'none', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px' }}>
          <ButtonBase onClick={(event) => setList(event.currentTarget)} aria-haspopup="dialog" aria-expanded={list ? 'true' : 'false'} aria-label={`${row.hidden.length} more. ${CORNER_WORDS.people(people.length)}`} data-call-more=""
            sx={{ width: layout.size, height: layout.size, borderRadius: '50%', pointerEvents: 'auto', bgcolor: colors.surface, color: colors.ink, border: `1px solid ${colors.border}`, boxShadow: colors.shadow,
              fontSize: slim ? 12 : 15, fontWeight: 700, '&:hover': { bgcolor: colors.offset }, '&.Mui-focusVisible, &:focus-visible': { outline: `2px solid ${colors.focus}`, outlineOffset: 2 } }}>
            +{row.hidden.length}
          </ButtonBase>
          {layout.names !== 'none' && <Box component="span" aria-hidden="true" sx={{ height: 22 }} />}
        </Box>
      )}
    </Box>
  )
  return (
    <Box data-call-corner={video ? 'video' : 'voice'} data-call-slim={slim ? '' : undefined}
      sx={{ width: 'max-content', maxWidth: room.width === null ? 'calc(100vw - 32px)' : `${room.width}px`, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: slim ? '4px' : `${BETWEEN}px` }}>
      {slim ? <Box role="status" sx={visuallyHidden}>{hint?.text}</Box> : hint && !beside && line}
      {layout.people !== 'beside' && crowd}
      <Box ref={buttons} sx={{ display: 'flex', alignItems: 'center', gap: 1, maxWidth: '100%' }}>
        <CallControls {...me} colors={colors} phone={phone} slim={slim ? layout.button : null} told={slim ? hint : null} count={people.length} onPeople={setList}
          listen={typeof listen === 'function' ? listen({ compact: phone, size: slim ? layout.button : null }) : listen} />
        {layout.people === 'beside' && crowd}
        {!slim && hint && beside && line}
      </Box>
      <Popover open={Boolean(list)} anchorEl={list} onClose={() => setList(null)}
        anchorOrigin={{ vertical: 'top', horizontal: 'left' }} transformOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        slotProps={{ paper: { 'data-call-list': '', role: 'dialog', 'aria-label': CORNER_WORDS.people(people.length),
          sx: { mt: -1, p: 1, width: 280, maxWidth: 'calc(100vw - 24px)', maxHeight: '60vh', overflow: 'auto', borderRadius: 3.5,
            bgcolor: colors.surface, color: colors.ink, border: `1px solid ${colors.border}`, boxShadow: '0 8px 28px rgb(0 0 0 / 22%)' } } }}>
        <Box component="h2" sx={{ m: 0, px: 1, py: 0.75, fontSize: 13, fontWeight: 700 }}>{CORNER_WORDS.people(people.length)}</Box>
        <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
          {[...people].sort((a, b) => Number(Boolean(b.you)) - Number(Boolean(a.you))).map((person) => <Row key={person.key} person={person} colors={colors} speakingId={speakingId} steady={person.you ? steady : null} />)}
        </Box>
      </Popover>
    </Box>
  )
}
