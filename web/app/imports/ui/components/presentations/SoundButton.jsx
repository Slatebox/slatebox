import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import CircularProgress from '@mui/material/CircularProgress'
import IconButton from '@mui/material/IconButton'
import Popover from '@mui/material/Popover'
import Tooltip from '@mui/material/Tooltip'
import VolumeOffIcon from '@mui/icons-material/VolumeOff'
import VolumeUpIcon from '@mui/icons-material/VolumeUp'
import ChevronRight from '@mui/icons-material/ChevronRight'
import MusicNoteIcon from '@mui/icons-material/MusicNote'
import { lazyInside as lazy } from '../../common/guarded'
import { plainColor } from '../../../api/common/svg-values.mjs'

const SoundSheet = lazy(() => import('./SoundSheet'))
SoundSheet.what = 'Music & sounds'

const NAME = 'Music & sounds'

/**
 * The presenter bar's sound: a speaker that turns it on and off for this person (M does the same), and for people who may
 * edit, Music & sounds beside it (on a phone it stands alone until the slate has sound). When the slate has sound and this person has not heard it yet, the
 * speaker is lit: nothing plays in a room before its own presenter said so. While it is heard it can always be silenced,
 * whatever else is going on.
 */
export function SoundButton({ talk, color = 'common.white', disabled = false, wide = 'md', full = false }) {
  const { sound, heard, busy, canEdit } = talk
  if (!sound.on && !canEdit) return null
  const loads = Boolean(busy) && !heard, waits = sound.on && !heard, title = heard ? `Turn sound off (M)${sound.by ? `. Music: ${sound.by}` : ''}` : sound.on ? 'This presentation has sound. Turn it on (M)' : 'Turn sound on (M)', ink = plainColor(color, 'common.white')
  return (
    <>
      <Tooltip title={title} disableTouchListener disableFocusListener>
        <Box component="span" sx={{ display: { xs: sound.on ? 'inline-flex' : 'none', sm: 'inline-flex' } }}>
          <IconButton
            aria-label={heard ? 'Turn sound off' : 'Turn sound on'} aria-pressed={heard} aria-busy={loads || undefined} data-present-sound={heard ? 'on' : waits ? 'waits' : 'off'}
            disabled={disabled || loads} onClick={talk.toggle}
            sx={{ color: waits ? '#111827' : ink, width: 40, height: 40, bgcolor: waits ? '#fde68a' : heard ? 'rgba(127,127,127,.38)' : 'transparent', '&:hover': { bgcolor: waits ? '#fcd34d' : 'rgba(127,127,127,.3)' }, '&.Mui-disabled': { color: waits ? '#111827' : ink, opacity: 0.6 } }}
          >
            {loads ? <CircularProgress size={18} color="inherit" /> : heard ? <VolumeUpIcon /> : <VolumeOffIcon />}
          </IconButton>
        </Box>
      </Tooltip>
      {canEdit && <SoundOptions talk={talk} color={color} disabled={disabled} wide={wide} full={full} />}
    </>
  )
}

/** A phone whose bar has no room for the speaker and the note beside each other. */
const TWO_SOUNDS = '@media (max-width: 459.95px)'
const inSight = (el) => Boolean(el?.getClientRects().length)

/** What the slate has now, for the row in the menu. */
const stateOf = ({ on, music, made, name }) => (!on ? 'Off' : music === 'none' ? 'No music' : (music === 'made' ? made?.name : name) || 'On')

/**
 * Music & sounds: the one place where a slate's music and the sounds between its steps are chosen. `row`: a line of a menu, with
 * what the slate has now at its end; it leaves the menu (`onLeave`) and opens the bar's, so that nothing lies under the sheet. Otherwise a button of the presenter's bar, which says its name where there is room: from
 * `wide` on. On a phone it is its icon alone, as round as the others beside it (presenterBar.mjs), and once the speaker stands
 * beside it there is no room for both: then it stands behind More only, where it has its row. So it does where the bar has the
 * switch of the step too (`full`), on a narrow window that is no phone.
 */
export function SoundOptions({ talk, color, disabled = false, row = false, onLeave = null, wide = 'md', full = false }) {
  const [open, setOpen] = useState(false)
  // the sheet grows once it is there, and when it has more to say: its place is worked out again, so that it never runs off the screen
  const place = useRef(null), watch = useRef(null), button = useRef(null), { sound, wanted, making } = talk
  // a menu, or words from elsewhere (the refine box), open it, in the bar. The focus goes to the button first, so that closing the sheet comes back to it
  useEffect(() => { if (wanted && !row && button.current) { if (inSight(button.current)) button.current.focus({ preventScroll: true }); setOpen(true) } }, [wanted])
  // the sheet stands on the button, or on the bar where the button is behind More: there the focus goes back to More
  const bar = () => button.current?.closest('.sb-presentation-controls'), standsOn = () => (inSight(button.current) ? button.current : bar() ?? document.body), was = useRef(false)
  useEffect(() => { if (was.current && !open && !row && !inSight(button.current)) bar()?.querySelector('[data-present-more]')?.focus({ preventScroll: true }); was.current = open }, [open])
  const grows = useCallback((node) => {
    watch.current?.disconnect()
    if (!node || typeof ResizeObserver === 'undefined') return
    watch.current = new ResizeObserver(() => place.current?.updatePosition()); watch.current.observe(node)
  }, [])
  const close = () => { talk.tryOut(null); talk.suggest(null); setOpen(false) }
  const opens = { ref: button, 'aria-busy': making || undefined, 'aria-haspopup': 'dialog', 'aria-expanded': open, disabled, onClick: () => { if (row) { onLeave?.(); talk.open() } else setOpen(true) } }
  const icon = making ? <CircularProgress size={18} color="inherit" /> : <MusicNoteIcon sx={{ fontSize: 20 }} />
  return (
    <>
      {row ? (
        <ButtonBase {...opens} data-present-music-row sx={{ display: 'flex', alignItems: 'center', gap: 1, width: '100%', minHeight: 44, px: 1, borderRadius: '10px', font: '500 14px/1.4 system-ui, sans-serif', textAlign: 'left', color: plainColor(color, 'inherit'), '&:hover, &:focus-visible': { bgcolor: 'rgba(127,127,127,.24)' }, '&:focus-visible': { outline: '2px solid currentColor' } }}>
          {icon}<Box component="span" sx={{ flex: 1, whiteSpace: 'nowrap' }}>{NAME}</Box>
          <Box component="span" sx={{ opacity: 0.78, fontSize: 13, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{stateOf(sound)}</Box><ChevronRight sx={{ fontSize: 20, opacity: 0.78 }} />
        </ButtonBase>
      ) : (
        <Tooltip title={NAME} disableTouchListener disableFocusListener>
          <Box component="span" sx={{ ...(full && { '@media (min-width: 600px) and (max-width: 719.95px)': { display: 'none' } }), ...(sound.on && { [TWO_SOUNDS]: { display: 'none' } }) }}>
            <IconButton {...opens} aria-label={NAME} data-present-music sx={{ color: plainColor(color, 'common.white'), minWidth: 40, height: 40, borderRadius: '999px', gap: 0.5, px: 1, font: '600 13px/1 system-ui, sans-serif', whiteSpace: 'nowrap', bgcolor: { xs: sound.on ? 'transparent' : 'rgba(127,127,127,.28)', sm: 'transparent', [wide]: 'rgba(127,127,127,.28)' }, '&:hover': { bgcolor: 'rgba(127,127,127,.42)' } }}>
              {icon}
              <Box component="span" sx={{ display: { xs: 'none', [wide]: 'inline' } }}>{NAME}</Box>
            </IconButton>
          </Box>
        </Tooltip>
      )}
      {!row && <Popover
        action={place} open={open} marginThreshold={12} anchorEl={standsOn} onClose={close}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }} transformOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        slotProps={{ paper: { role: 'dialog', 'aria-label': NAME, sx: { bgcolor: '#121218', color: '#fff', borderRadius: '18px', p: 2, boxSizing: 'border-box', width: 'min(520px, calc(100vw - 24px))', maxWidth: 'none', maxHeight: 'min(720px, calc(100dvh - 96px))', overflowY: 'auto' } } }}
      >
        <Box ref={grows}>
        <Suspense fallback={<Box sx={{ display: 'grid', placeItems: 'center', minHeight: 160 }}><CircularProgress size={22} color="inherit" /></Box>}>
          <SoundSheet talk={talk} onClose={close} />
        </Suspense>
        </Box>
      </Popover>}
    </>
  )
}
