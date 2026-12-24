// The slate's call in the canvas's bottom-left corner: the people in it as circles, this person's own buttons in one bar
// under them, and one line about their microphone. What it shows (sizes, who is behind the "+12", the line) is
// call-corner.mjs's. Its empty room is the canvas's: only circles, names and buttons take the pointer.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import Popover from '@mui/material/Popover'
import MicOffIcon from '@mui/icons-material/MicOff'
import MicIcon from '@mui/icons-material/Mic'
import { useTheme } from '@mui/material/styles'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useAudioTrack } from '@daily-co/daily-react'
import { BETWEEN, CORNER_WORDS, cornerLayout, ringsOf, shownPeople } from '../../../api/common/call-corner.mjs'
import { dockRightRoom } from '../../../api/common/corner-dock.mjs'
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

/**
 * The room for the row, in px: from the corner's left to the canvas's right (Ask Slatebox beside it), clear of a phone's
 * zoom column, and the canvas's height above the corner's foot. It follows the window and the page's own measures (the root's style).
 */
function useCornerRoom(node) {
  const [room, setRoom] = useState({ width: null, height: null })
  useLayoutEffect(() => {
    if (!node || typeof document === 'undefined') return undefined
    const root = document.documentElement
    const measure = () => {
      const css = getComputedStyle(root)
      const px = (name) => parseFloat(css.getPropertyValue(name)) || 0
      const zoom = document.querySelector('.slatebox-zoom-slider')?.getBoundingClientRect() || null
      const right = dockRightRoom({ innerWidth: window.innerWidth, canvasRight: px('--sb-canvas-right'), zoom, dockBottom: node.getBoundingClientRect().bottom })
      const canvas = document.getElementById('slateCanvas')
      const next = { width: Math.max(0, Math.round(window.innerWidth - 16 - right)), height: canvas ? Math.round(node.getBoundingClientRect().bottom - canvas.getBoundingClientRect().top) : null }
      setRoom((was) => (was.width === next.width && was.height === next.height ? was : next))
    }
    // what it measures against (the zoom control, the canvas) can settle a moment after the window or the page has
    let later = null
    const again = () => { measure(); clearTimeout(later); later = setTimeout(measure, 350) }
    measure()
    const watch = typeof MutationObserver === 'function' ? new MutationObserver(again) : null
    watch?.observe(root, { attributes: true, attributeFilter: ['style'] })
    window.addEventListener('resize', again)
    // The zoom control is drawn by the engine after the board loads.
    const drawn = setTimeout(measure, 1500)
    return () => { watch?.disconnect(); window.removeEventListener('resize', again); clearTimeout(later); clearTimeout(drawn) }
  }, [node])
  return room
}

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

/**
 * people: [{ id, key, name, you, color, away, micOff }], this person included. speakingId: whose voice it is now.
 * video: the call has pictures. steady: this person's
 * own microphone while the call moves rooms. me: what CallControls and CallHint need of this person. at: the corner's
 * section, once it is on the page (CollaborationHuddle keeps it, and its top for the dock above). waits: what stands
 * aside, in its own place, while this person writes a note the canvas has no other room for: 'line', 'people' (useWordsInSight).
 */
export default function CallCorner({ people, speakingId = null, video = false, steady = null, me, hint, at = null, listen = null, waits = '' }) {
  const theme = useTheme()
  const colors = cornerColors(theme)
  const phone = useMediaQuery('(max-width:599.95px)', { noSsr: true })
  const room = useCornerRoom(at)
  const [list, setList] = useState(null) // what the list of everyone hangs from
  const beside = room.width === null || room.width >= HINT_BESIDE
  const layout = cornerLayout({ count: people.length, video, phone, room: room.width, height: room.height, line: Boolean(hint) && !beside })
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
  return (
    <Box data-call-corner={video ? 'video' : 'voice'}
      sx={{ width: 'max-content', maxWidth: room.width === null ? 'calc(100vw - 32px)' : `${room.width}px`, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: `${BETWEEN}px` }}>
      {hint && !beside && (layout.line ? line : <Box role="status" sx={visuallyHidden}>{hint.text}</Box>)}
      {layout.size > 0 && (
        <Box component="ul" data-call-people="" data-call-waits={waits.includes('people') || undefined} sx={{ ...stepsAside, listStyle: 'none', m: 0, p: 0, pt: `${2 * own}px`, pl: `${own}px`, ...(layout.names === 'none' && { pb: `${own}px` }), display: 'flex', alignItems: 'flex-end', gap: `${gap}px` }}>
          {row.shown.map((person) => (
            <VideoParticipant key={person.key} person={person} size={layout.size} names={layout.names} colors={colors} showVideo={video}
              active={person.id === speakingId} steady={person.you ? steady : null} />
          ))}
          {row.hidden.length > 0 && (
            <Box component="li" sx={{ width: layout.size, flex: 'none', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px' }}>
              <ButtonBase onClick={(event) => setList(event.currentTarget)} aria-haspopup="dialog" aria-expanded={list ? 'true' : 'false'} aria-label={`${row.hidden.length} more. ${CORNER_WORDS.people(people.length)}`} data-call-more=""
                sx={{ width: layout.size, height: layout.size, borderRadius: '50%', pointerEvents: 'auto', bgcolor: colors.surface, color: colors.ink, border: `1px solid ${colors.border}`, boxShadow: colors.shadow,
                  fontSize: 15, fontWeight: 700, '&:hover': { bgcolor: colors.offset }, '&.Mui-focusVisible, &:focus-visible': { outline: `2px solid ${colors.focus}`, outlineOffset: 2 } }}>
                +{row.hidden.length}
              </ButtonBase>
              {layout.names !== 'none' && <Box component="span" aria-hidden="true" sx={{ height: 22 }} />}
            </Box>
          )}
        </Box>
      )}
      <Box ref={buttons} sx={{ display: 'flex', alignItems: 'center', gap: 1, maxWidth: '100%' }}>
        <CallControls {...me} colors={colors} phone={phone} count={people.length} onPeople={setList}
          listen={typeof listen === 'function' ? listen({ compact: phone }) : listen} />
        {hint && beside && line}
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
