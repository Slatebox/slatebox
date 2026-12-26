import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import CircularProgress from '@mui/material/CircularProgress'
import IconButton from '@mui/material/IconButton'
import Popover from '@mui/material/Popover'
import Tooltip from '@mui/material/Tooltip'
import VolumeOffIcon from '@mui/icons-material/VolumeOff'
import VolumeUpIcon from '@mui/icons-material/VolumeUp'
import MusicNoteIcon from '@mui/icons-material/MusicNote'
import { lazyInside as lazy } from '../../common/guarded'
import { plainColor } from '../../../api/common/svg-values.mjs'

const SoundSheet = lazy(() => import('./SoundSheet'))
SoundSheet.what = 'Music and transition sounds'

/**
 * The presenter bar's sound: a speaker that turns it on and off for this person (M does the same), and for people who may
 * edit, the music and the transition sounds beside it. When the slate has sound and this person has not heard it yet, the
 * speaker is lit: nothing plays in a room before its own presenter said so. While it is heard it can always be silenced,
 * whatever else is going on.
 */
export function SoundButton({ talk, color = 'common.white', disabled = false }) {
  const { sound, heard, busy, canEdit } = talk
  if (!sound.on && !canEdit) return null
  const loads = Boolean(busy) && !heard, waits = sound.on && !heard, title = heard ? 'Turn sound off (M)' : sound.on ? 'This presentation has sound. Turn it on (M)' : 'Turn sound on (M)', ink = plainColor(color, 'common.white')
  return (
    <>
      <Tooltip title={title} disableTouchListener disableFocusListener>
        <span>
          <IconButton
            aria-label={heard ? 'Turn sound off' : 'Turn sound on'} aria-pressed={heard} aria-busy={loads || undefined} data-present-sound={heard ? 'on' : waits ? 'waits' : 'off'}
            disabled={disabled || loads} onClick={talk.toggle}
            sx={{ color: waits ? '#111827' : ink, width: 40, height: 40, bgcolor: waits ? '#fde68a' : heard ? 'rgba(127,127,127,.38)' : 'transparent', '&:hover': { bgcolor: waits ? '#fcd34d' : 'rgba(127,127,127,.3)' }, '&.Mui-disabled': { color: waits ? '#111827' : ink, opacity: 0.6 } }}
          >
            {loads ? <CircularProgress size={18} color="inherit" /> : heard ? <VolumeUpIcon /> : <VolumeOffIcon />}
          </IconButton>
        </span>
      </Tooltip>
      {canEdit && <SoundOptions talk={talk} color={color} disabled={disabled} />}
    </>
  )
}

/** The button that opens the music and the transition sounds. */
export function SoundOptions({ talk, color, disabled = false, words = false }) {
  const [anchor, setAnchor] = useState(null)
  // the sheet grows once it is there, and when it has more to say: its place is worked out again, so that it never runs off the screen
  const place = useRef(null), watch = useRef(null), button = useRef(null), { wanted, making } = talk
  // words from elsewhere (the refine box) open it, where it is in sight
  useEffect(() => { if (wanted && button.current?.getClientRects().length) setAnchor(button.current) }, [wanted])
  const grows = useCallback((node) => {
    watch.current?.disconnect()
    if (!node || typeof ResizeObserver === 'undefined') return
    watch.current = new ResizeObserver(() => place.current?.updatePosition()); watch.current.observe(node)
  }, [])
  return (
    <>
      <Tooltip title={words ? '' : 'Music and transition sounds'} disableTouchListener disableFocusListener>
        <IconButton ref={button} aria-label="Music and transition sounds" aria-busy={making || undefined} aria-haspopup="dialog" aria-expanded={Boolean(anchor)} data-present-music disabled={disabled} onClick={(event) => setAnchor(event.currentTarget)} sx={{ color: plainColor(color, 'common.white'), width: words ? 'auto' : 40, height: 40, borderRadius: words ? '12px' : '50%', gap: 1, px: words ? 1.5 : 1, fontSize: 14 }}>
          {making ? <CircularProgress size={18} color="inherit" /> : <MusicNoteIcon />}{words && <Box component="span">Music and sounds</Box>}
        </IconButton>
      </Tooltip>
      <Popover
        action={place} open={Boolean(anchor)} marginThreshold={12} anchorEl={anchor} onClose={() => { talk.tryOut(null); talk.suggest(null); setAnchor(null) }}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }} transformOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        slotProps={{ paper: { role: 'dialog', 'aria-label': 'Music and transition sounds', sx: { bgcolor: '#121218', color: '#fff', borderRadius: '18px', p: 2, boxSizing: 'border-box', width: 'min(520px, calc(100vw - 24px))', maxWidth: 'none', maxHeight: 'min(720px, calc(100dvh - 96px))', overflowY: 'auto' } } }}
      >
        <Box ref={grows}>
        <Suspense fallback={<Box sx={{ display: 'grid', placeItems: 'center', minHeight: 160 }}><CircularProgress size={22} color="inherit" /></Box>}>
          <SoundSheet talk={talk} />
        </Suspense>
        </Box>
      </Popover>
    </>
  )
}
