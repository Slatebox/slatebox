// One person in the slate's call: a circle with their picture, or their initials in their color while no camera is on
// (the same initials and color as in the corner's presence pill). The ring is their color; while they speak a second,
// calm ring stands around it (it never flashes). A microphone that is off is a small round badge on the circle's edge,
// and their name stands under it.
import React from 'react'
import Box from '@mui/material/Box'
import MicOffIcon from '@mui/icons-material/MicOff'
import { DailyVideo, useAudioTrack, useVideoTrack } from '@daily-co/daily-react'
import { personLabel, ringsOf } from '../../api/common/call-corner.mjs'
import { initialsOf } from '../../api/common/corner-model.mjs'
import { plainColor } from '../../api/common/svg-values.mjs'

const HIDDEN = { position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }
const CALM = { '@media (prefers-reduced-motion: reduce)': { transition: 'none' } }

/**
 * The rings around a face, as one box-shadow: a gap, their color, and while they speak a gap and the speaking color. Quiet
 * or speaking it names four shadows (two of them hidden under the first when quiet), so one eases into the other.
 */
const rings = (size, color, colors, speaking) => {
  const { space, line, own, speaking: all } = ringsOf(size)
  const quiet = `0 0 0 ${space}px ${colors.surface}, 0 0 0 ${own}px ${color}`
  return speaking ? `${quiet}, 0 0 0 ${own + space}px ${colors.surface}, 0 0 0 ${all}px ${colors.speaking}` : `${quiet}, 0 0 0 ${own}px ${color}, 0 0 0 ${own}px ${color}`
}

export function PersonCircle({ person, size, names = 'full', colors, micOff = false, speaking = false, picture = null }) {
  const color = plainColor(person.color, '#486351')
  const badge = size >= 90 ? 28 : size < 40 ? 16 : 22
  const name = person.you ? 'You' : person.name
  return (
    <Box component="li" data-call-person={person.you ? 'you' : person.name} data-speaking={speaking ? '' : undefined} data-away={person.away ? '' : undefined}
      sx={{ position: 'relative', flex: 'none', width: size, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: size >= 90 ? '14px' : '12px', transition: 'width .22s ease', ...CALM }}>
      <Box data-call-circle="" title={person.you ? undefined : person.name}
        sx={{
          position: 'relative', width: size, height: size, flex: 'none', borderRadius: '50%', display: 'grid', placeItems: 'center', pointerEvents: 'auto',
          bgcolor: color, color: '#fff', fontSize: size < 40 ? 11 : Math.round(size * 0.32), fontWeight: 700, letterSpacing: '.02em', lineHeight: 1, userSelect: 'none',
          boxShadow: rings(size, colors.ring?.(color) ?? color, colors, speaking), transition: 'width .22s ease, height .22s ease, box-shadow .25s ease', ...CALM,
        }}>
        <Box component="span" aria-hidden="true">{initialsOf(person.name, person.you)}</Box>
        {/* The hairline keeps a dark color readable on a dark slate. */}
        <Box component="span" aria-hidden="true" sx={{ position: 'absolute', inset: 0, borderRadius: '50%', overflow: 'hidden', isolation: 'isolate', boxShadow: `inset 0 0 0 1px ${colors.edge}` }}>
          {picture}
        </Box>
        {micOff && (
          <Box component="span" aria-hidden="true" data-call-muted=""
            sx={{ position: 'absolute', right: size >= 90 ? 0 : -5, bottom: size >= 90 ? 0 : -5, width: badge, height: badge, borderRadius: '50%', display: 'grid', placeItems: 'center',
              bgcolor: colors.surface, color: colors.ink, boxShadow: `0 0 0 1px ${colors.border}`, '& .MuiSvgIcon-root': { fontSize: badge < 20 ? 11 : badge - 10 } }}>
            <MicOffIcon />
          </Box>
        )}
      </Box>
      {names !== 'none' && (
        <Box component="span" aria-hidden="true" data-call-name=""
          sx={{ maxWidth: size + ringsOf(size).gap, height: 22, px: '9px', boxSizing: 'border-box', borderRadius: '11px', pointerEvents: 'auto',
            bgcolor: colors.surface, color: colors.ink, border: `1px solid ${colors.border}`, fontSize: 12, fontWeight: 650, lineHeight: '20px',
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', userSelect: 'none' }}>
          {names === 'first' ? String(name).trim().split(/\s+/)[0] : name}
        </Box>
      )}
      <Box component="span" sx={HIDDEN}>{personLabel({ name: person.name, you: person.you, micOff, speaking, video: Boolean(picture) })}</Box>
    </Box>
  )
}

/** The camera's picture, cut to the circle: drawn a little closer than the camera sees it, and higher, so the face fills it. */
export function CirclePicture({ sessionId }) {
  return (
    <Box component="span" sx={{ position: 'absolute', inset: 0, transform: 'scale(1.18)', transformOrigin: '50% 38%' }}>
      <DailyVideo sessionId={sessionId} type="video" automirror fit="cover" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: '50% 30%' }} />
    </Box>
  )
}

/**
 * person: { id (their session in the room), key, name, you, color, away (between two rooms), micOff (as it was, while away) }.
 * showVideo: this is a video call. steady: this person's own microphone while
 * the call moves rooms ({ micOff }), so nothing blinks. active: they are the one speaking now.
 */
export default function VideoParticipant({ person, size, names, colors, showVideo = false, active = false, steady = null }) {
  const audio = useAudioTrack(person.id)
  const video = useVideoTrack(person.id)
  const micOff = steady ? steady.micOff : person.away ? Boolean(person.micOff) : audio.isOff
  const picture = showVideo && !person.away && !video.isOff ? <CirclePicture sessionId={person.id} /> : null
  return <PersonCircle person={person} size={size} names={names} colors={colors} micOff={micOff} speaking={active && !micOff} picture={picture} />
}
