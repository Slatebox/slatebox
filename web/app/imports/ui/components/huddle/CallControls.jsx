// This person's own buttons for the slate's call: microphone, camera, more, leave, and Listen to this huddle where the
// agent may listen. Every one is the same round size in the same place, with the camera off or on: they stand in one bar
// under the circles, which grow upward from it, so nothing under the pointer moves.
import React, { useId, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import ListItemIcon from '@mui/material/ListItemIcon'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import Tooltip from '@mui/material/Tooltip'
import CallEndIcon from '@mui/icons-material/CallEnd'
import CloseIcon from '@mui/icons-material/Close'
import HeadphonesIcon from '@mui/icons-material/Headphones'
import MicIcon from '@mui/icons-material/Mic'
import MicOffIcon from '@mui/icons-material/MicOff'
import MoreHorizIcon from '@mui/icons-material/MoreHoriz'
import PeopleIcon from '@mui/icons-material/People'
import SettingsIcon from '@mui/icons-material/Settings'
import VideocamIcon from '@mui/icons-material/Videocam'
import VideocamOffIcon from '@mui/icons-material/VideocamOff'
import { barHeight, CONTROL, CORNER_WORDS, SLIM } from '../../../api/common/call-corner.mjs'
import { EDITOR } from '../../common/noteWords.mjs'

/** One round button. tone: on (the microphone or camera is on), off, plain or leave. marked: a dot, its tooltip says why. */
export const RoundButton = React.forwardRef(function RoundButton({ label, hint = label, tone = 'plain', size, colors, idle = false, marked = false, onClick, children, ...rest }, ref) {
  // No tooltip comes over a note that is being written: a pointer can rest where the call's buttons have just come.
  const [tip, setTip] = useState(false)
  const look = {
    on: { bgcolor: 'primary.main', color: 'primary.contrastText', '&:hover': { bgcolor: 'primary.dark' } },
    off: { bgcolor: colors.offset, color: colors.ink, '&:hover': { boxShadow: `inset 0 0 0 1px ${colors.border}` } },
    plain: { bgcolor: 'transparent', color: colors.ink, '&:hover, &[aria-expanded="true"]': { bgcolor: colors.offset } },
    leave: { bgcolor: colors.leave, color: '#fff', '&:hover': { filter: 'brightness(.92)' } },
  }[tone]
  return (
    <Tooltip title={hint} placement="top" open={tip} onOpen={() => setTip(!document.querySelector(`.${EDITOR}`))} onClose={() => setTip(false)}>
      <ButtonBase ref={ref} aria-label={label} aria-disabled={idle ? 'true' : undefined} onClick={idle ? undefined : onClick} data-call-button={tone} {...rest}
        sx={{ position: 'relative', width: size, height: size, minWidth: size, flex: 'none', borderRadius: '50%', transition: 'background-color .15s ease', '& .MuiSvgIcon-root': { fontSize: 21 },
          ...look, ...(idle && { opacity: 0.45, cursor: 'default' }),
          '&.Mui-focusVisible, &:focus-visible': { outline: `2px solid ${colors.focus}`, outlineOffset: 2 } }}>
        {children}
        {marked && <Box component="span" aria-hidden="true" data-call-mark="" sx={{ position: 'absolute', top: 0, right: 0, width: 11, height: 11, borderRadius: '50%', bgcolor: colors.warn, boxShadow: `0 0 0 2px ${colors.surface}` }} />}
      </ButtonBase>
    </Tooltip>
  )
})

/**
 * joined: in the call (before that the buttons stand there and wait). talk: this person may speak and show themselves
 * here; someone who may only read listens, and has no microphone or camera to press. voice: the call has no pictures yet.
 * camComing: they asked for their camera, and it goes on once the call is in its next room.
 * slim: on a small canvas, the buttons' size there. told: what the corner's one line would say (cornerHint), which is a mark
 * on the button it is about there, and its tooltip.
 */
export default function CallControls({ colors, phone = false, joined = false, talk = true, voice = true, micOff = true, camOff = true, camComing = false, count = 1, slim = null, told = null,
  onMic, onCamera, onLeave, onPeople, onSettings, listen = null }) {
  const [menu, setMenu] = useState(false)
  const more = useRef(null)
  const menuId = useId()
  const size = slim ?? (phone ? CONTROL.phone : CONTROL.wide)
  const around = slim ? SLIM.around - 1 : 4
  const height = slim ? size + 2 * SLIM.around : barHeight(phone)
  const micTold = ['unheard', 'blocked'].includes(told?.kind) || told?.text === CORNER_WORDS.both ? told.text : ''
  const camTold = told?.kind === 'camera' ? told.text : ''
  const pick = (run) => () => { setMenu(false); run() }
  return (
    <Box role="group" aria-label="Your buttons for this call" data-call-controls=""
      sx={{ pointerEvents: 'auto', display: 'inline-flex', alignItems: 'center', gap: slim ? `${SLIM.between}px` : '4px', height, p: `${around}px`, boxSizing: 'border-box', borderRadius: `${height / 2}px`,
        flex: 'none', bgcolor: colors.surface, color: colors.ink, border: `1px solid ${colors.border}`, boxShadow: colors.shadow }}>
      {talk && (
        <>
          <RoundButton size={size} colors={colors} idle={!joined} tone={micOff ? 'off' : 'on'} onClick={onMic} label={micOff ? 'Unmute microphone' : 'Mute microphone'} marked={Boolean(micTold)}
            hint={told?.kind === 'unheard' ? `${told.text} Turn on your microphone.` : micTold ? micTold : micOff ? 'Your microphone is off. Turn it on.' : 'Your microphone is on. Turn it off.'}>
            {micOff ? <MicOffIcon /> : <MicIcon />}
          </RoundButton>
          <RoundButton size={size} colors={colors} idle={!joined} tone={camOff && !camComing ? 'off' : 'on'} onClick={onCamera} label={camComing ? 'Keep camera off' : camOff ? 'Turn camera on' : 'Turn camera off'} marked={Boolean(camTold)}
            hint={camTold ? camTold : camComing ? 'Your camera turns on in a moment. Press to keep it off.' : !camOff ? 'Your camera is on. Turn it off.' : voice ? 'This is a voice call. Turn on your camera.' : 'Your camera is off. Turn it on.'}>
            {camOff && !camComing ? <VideocamOffIcon /> : <VideocamIcon />}
          </RoundButton>
        </>
      )}
      {!talk && told?.kind === 'listener' && (
        <Tooltip title={told.text} placement="top">
          <Box role="img" tabIndex={0} aria-label={told.text} data-call-listener="" sx={{ width: size, height: size, flex: 'none', display: 'grid', placeItems: 'center', borderRadius: '50%', color: colors.ink2, '& .MuiSvgIcon-root': { fontSize: 21 }, '&:focus-visible': { outline: `2px solid ${colors.focus}`, outlineOffset: 2 } }}>
            <HeadphonesIcon />
          </Box>
        </Tooltip>
      )}
      <RoundButton ref={more} size={size} colors={colors} label={CORNER_WORDS.more} hint="More" aria-haspopup="menu" aria-expanded={menu ? 'true' : 'false'} aria-controls={menu ? menuId : undefined} onClick={() => setMenu(true)}>
        <MoreHorizIcon />
      </RoundButton>
      <RoundButton size={size} colors={colors} tone="leave" label={CORNER_WORDS.leave} onClick={onLeave}><CallEndIcon /></RoundButton>
      {listen}
      <Menu id={menuId} anchorEl={more.current} open={menu} onClose={() => setMenu(false)}
        anchorOrigin={{ vertical: 'top', horizontal: 'left' }} transformOrigin={{ vertical: 'bottom', horizontal: 'left' }} slotProps={{ paper: { sx: { mt: -1.5, borderRadius: 3 } } }}>
        <MenuItem onClick={pick(() => onPeople(more.current))} sx={{ minHeight: 44 }}><ListItemIcon><PeopleIcon fontSize="small" /></ListItemIcon>{CORNER_WORDS.people(count)}</MenuItem>
        <MenuItem onClick={pick(onSettings)} sx={{ minHeight: 44 }}><ListItemIcon><SettingsIcon fontSize="small" /></ListItemIcon>{CORNER_WORDS.settings}</MenuItem>
      </Menu>
    </Box>
  )
}

/** The one line about this person's own microphone (call-corner.mjs cornerHint), with its one press and its X. */
export function CallHint({ hint, colors, phone = false, onAction, onClose }) {
  if (!hint) return null
  return (
    <Box role="status" data-call-hint={hint.kind}
      sx={{ pointerEvents: 'auto', display: 'flex', alignItems: 'center', gap: phone ? 0.5 : 1, minHeight: barHeight(phone), maxWidth: '100%', boxSizing: 'border-box', p: '4px', pl: phone ? 1.75 : 2,
        ...(hint.kind === 'joining' && { pr: 2 }), borderRadius: `${barHeight(phone) / 2}px`,
        bgcolor: colors.surface, color: colors.ink, border: `1px solid ${colors.border}`, boxShadow: colors.shadow, fontSize: phone ? 13 : 13.5, fontWeight: 600, lineHeight: 1.35 }}>
      <Box component="span" sx={{ flex: '1 1 auto', minWidth: 0 }}>{hint.text}</Box>
      {hint.action && (
        <ButtonBase onClick={onAction} aria-label={hint.action} data-call-unmute=""
          sx={{ flex: 'none', height: phone ? CONTROL.phone : CONTROL.wide, px: phone ? 1.75 : 2, borderRadius: '24px', bgcolor: 'primary.main', color: 'primary.contrastText', font: 'inherit', fontWeight: 650, whiteSpace: 'nowrap',
            '&:hover': { bgcolor: 'primary.dark' }, '&.Mui-focusVisible, &:focus-visible': { outline: `2px solid ${colors.focus}`, outlineOffset: 2 } }}>
          {phone ? 'Turn on' : hint.action}
        </ButtonBase>
      )}
      {hint.kind !== 'joining' && (
        <RoundButton size={phone ? CONTROL.phone : CONTROL.wide} colors={colors} label="Close this line" hint="Close" onClick={onClose}><CloseIcon /></RoundButton>
      )}
    </Box>
  )
}
