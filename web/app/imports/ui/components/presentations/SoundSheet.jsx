import React, { useEffect, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import CloseIcon from '@mui/icons-material/Close'
import CircularProgress from '@mui/material/CircularProgress'
import Switch from '@mui/material/Switch'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { MOST_WISH, readWish, VIBES } from '../../../api/common/music-wish.mjs'
import { LEVELS, LOUDNESS, MAKING_MUSIC, MUSIC_COUNTS, OWN_MUSIC } from '../../../api/common/slate-sound.mjs'
import SoundBank, { chip, MadeBefore, MusicBank, press } from './SoundBank'

/** A switch on the presenter's dark sheet. `still`: it waits, and keeps the focus. */
const Toggle = ({ label, checked, still, onChange, ...data }) => <Switch {...data} checked={checked} onChange={(_event, on) => { if (!still) onChange(on) }} sx={{ flexShrink: 0, opacity: still ? 0.5 : 1, '& .MuiSwitch-switchBase.Mui-checked': { color: '#fde68a' }, '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': { bgcolor: '#fde68a', opacity: 0.5 }, '& .MuiSwitch-track': { bgcolor: '#fff', opacity: 0.3 } }} slotProps={{ input: { 'aria-label': label, 'aria-disabled': still || undefined } }} />

/** The slate's sound, for people who may edit it: on or off, which music, and the sounds between its steps. */
export default function SoundSheet({ talk, onClose = null }) {
  const { sound, busy, making, say, playing, wanted } = talk
  const [words, setWords] = useState('')
  // what describing takes to explain is shown to whoever begins to
  const [begun, setBegun] = useState(false)
  // while a piece is made only another one has to wait
  const still = Boolean(busy), waits = still || making, level = sound.level ?? 0
  // the sounds between steps: turned on again they are the ones it had. Chosen on a slate that never had music, they come without any
  const between = sound.on && sound.effects.set !== 'none', last = useRef('slatebox'), alone = !sound.on && sound.music === 'own' && !sound.piece ? { music: 'none' } : {}
  if (sound.effects.set !== 'none') last.current = sound.effects.set
  const plays = !sound.on || sound.music === 'none' ? '' : [`Now: ${sound.music === 'made' ? sound.made.name : sound.name ?? OWN_MUSIC}`, sound.music === 'made' ? '' : sound.by].filter(Boolean).join('. ')
  useEffect(() => { if (wanted?.words) { setWords(wanted.words); setBegun(true) } }, [wanted])
  // what it would be, before it is made: both lists, or what has to be asked first. Words that were not understood go no further than here
  const read = words.trim() ? readWish(words) : null, wish = read?.wish ?? ''
  const describe = (event) => { event.preventDefault(); if (wish && !waits) void talk.describe({ describe: read.check ? wish : words.trim() }).then((got) => { if (got) setWords('') }) }
  return (
    <Box data-sound-sheet sx={{ display: 'grid', gap: 2, justifyItems: 'stretch', textAlign: 'left' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <Box component="label" sx={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, cursor: 'pointer' }}>
          <Box>
            <Typography variant="body1" component="span" sx={{ fontWeight: 600, display: 'block' }}>Music &amp; sounds</Typography>
            <Typography variant="caption" component="span" sx={{ opacity: 0.78, display: 'block' }}>{sound.on ? 'Kept with this slate. Everyone else starts muted.' : 'Off. Pick music or sounds to turn it on.'}</Typography>
          </Box>
          <Toggle data-sound-on label="Music & sounds" checked={sound.on} still={still} onChange={(on) => void talk.change({ on })} />
        </Box>
        {onClose && <IconButton aria-label="Close" onClick={onClose} sx={{ color: 'inherit', width: 40, height: 40, '&:hover': { bgcolor: 'rgba(127,127,127,.24)' } }}><CloseIcon fontSize="small" /></IconButton>}
      </Box>
      {say && <Typography role="status" variant="body2" component="p" sx={{ m: 0, lineHeight: 1.4 }}>{say}</Typography>}
      <Box role="group" aria-labelledby="talk-music-title" sx={{ display: 'grid', gap: 1 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1.5 }}>
          <Box sx={{ minWidth: 0 }}>
            <Typography id="talk-music-title" variant="body2" component="h3" sx={{ fontWeight: 600, m: 0 }}>Music</Typography>
            {plays && <Typography data-music-now variant="caption" component="p" sx={{ m: 0, opacity: 0.78, lineHeight: 1.4 }}>{plays}</Typography>}
          </Box>
          <Button aria-pressed={sound.music === 'none'} {...press(still, () => talk.change({ music: 'none' }))} sx={{ ...chip(sound.music === 'none'), flexShrink: 0 }}>No music</Button>
        </Box>
        <MusicBank talk={talk} />
        {sound.music !== 'none' && (
          <Box role="group" aria-label="Music volume" sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, my: 0.5 }}>
            <Typography variant="body2" component="span" data-music-level={level}>Volume: {LOUDNESS[level] ?? 'normal'}</Typography>
            <Box sx={{ display: 'flex', gap: 1 }}>
              <Button aria-label="Quieter music" {...press(still || level <= LEVELS[0], () => talk.change({ level: level - 1 }))} sx={chip(false)}>Quieter</Button>
              <Button aria-label="Louder music" {...press(still || level >= LEVELS[1], () => talk.change({ level: level + 1 }))} sx={chip(false)}>Louder</Button>
            </Box>
          </Box>
        )}
      </Box>
      <Box role="group" aria-label="Sounds between steps" sx={{ display: 'grid', gap: 1 }}>
        <Box component="label" sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, cursor: 'pointer' }}>
          <Box>
            <Typography id="sound-bank-title" variant="body2" component="h3" sx={{ fontWeight: 600, m: 0 }}>Sounds between steps</Typography>
            <Typography variant="caption" component="p" sx={{ m: 0, opacity: 0.78, lineHeight: 1.4 }}>Heard as the camera moves and lands.</Typography>
          </Box>
          <Toggle data-sound-steps label="Sounds between steps" checked={between} still={still} onChange={(on) => void talk.change(on ? { on: true, ...alone, effects: { ...sound.effects, set: last.current } } : { effects: { ...sound.effects, set: 'none' } })} />
        </Box>
        {(between || !sound.on) && <SoundBank value={sound.effects} on={sound.on} playing={playing} disabled={still} onPick={(effects) => talk.change({ on: true, ...alone, effects })} onPlay={talk.tryOut} />}
      </Box>
      {(sound.canDescribe || sound.made || sound.why) && (
        <Box role="group" aria-labelledby="talk-own-title" sx={{ display: 'grid', gap: 1 }}>
          <Box>
            {(sound.canDescribe || sound.made) && <Typography id="talk-own-title" variant="body2" component="h3" sx={{ fontWeight: 600, m: 0 }}>Describe your own</Typography>}
            {sound.canDescribe && <Typography data-music-counts variant="caption" component="p" sx={{ m: 0, opacity: 0.78, lineHeight: 1.4 }}>A new piece in about a minute. {MUSIC_COUNTS}</Typography>}
          </Box>
          {sound.made && (
            <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }}>
              <Typography variant="caption" component="span" sx={{ opacity: 0.78 }}>On this slate:</Typography>
              <Button data-music-made aria-pressed={sound.music === 'made'} {...press(still, () => talk.change({ on: true, music: 'made' }))} sx={chip(sound.music === 'made')}>{sound.made.name}</Button>
            </Box>
          )}
          {sound.canDescribe ? (
            <>
              <Box component="form" onSubmit={describe} sx={{ display: 'flex', gap: 1, alignItems: 'stretch' }}>
                <TextField
                  size="small" fullWidth value={words} onFocus={() => setBegun(true)} onChange={(event) => setWords(event.target.value)} placeholder="Like: warm and slow"
                  slotProps={{ htmlInput: { 'aria-label': 'Describe the music', maxLength: MOST_WISH, 'data-music-wish': '', readOnly: waits, 'aria-disabled': waits || undefined } }}
                  sx={{ '& .MuiInputBase-root': { color: '#fff', borderRadius: '12px', minHeight: 44 }, '& fieldset': { borderColor: 'rgba(255,255,255,.36)' }, '& .MuiInputBase-root:hover fieldset': { borderColor: '#fff' }, '& .MuiInputBase-root:has(:read-only) fieldset': { borderColor: 'rgba(255,255,255,.2)' }, '& .MuiInputBase-input:read-only': { WebkitTextFillColor: 'rgba(255,255,255,.5)' } }}
                />
                <Button type="submit" variant="contained" aria-disabled={waits || !wish || undefined} sx={{ borderRadius: '12px', textTransform: 'none', minWidth: 84, '&[aria-disabled=true]': { color: 'rgba(255,255,255,.5)', bgcolor: 'rgba(127,127,127,.24)', boxShadow: 'none', cursor: 'default' } }}>{making ? <CircularProgress size={18} color="inherit" /> : 'Make it'}</Button>
              </Box>
              {read && (
                <Typography aria-live="polite" variant="caption" component="p" data-music-read={wish} sx={{ m: 0, lineHeight: 1.4 }}>
                  {[read.say, read.ask?.text, wish && `It will be: ${wish}.`].filter(Boolean).join(' ')}
                </Typography>
              )}
              {read?.ask?.ways.length > 0 && (
                <Box role="group" aria-label="Which one" sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                  {read.ask.ways.map((way) => <Button key={way.wish} {...press(waits, () => setWords(way.wish))} sx={chip(false)}>{way.name}</Button>)}
                </Box>
              )}
              {begun && (
                <>
                  <Typography variant="caption" component="p" id="talk-vibes-title" sx={{ m: 0, opacity: 0.78 }}>Or have one made from a ready mood</Typography>
                  <Box role="group" aria-labelledby="talk-vibes-title" sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                    {VIBES.map(({ id, name, about }) => <Button key={id} title={about} {...press(waits, () => talk.describe({ vibe: id }))} sx={chip(false)}>{name}</Button>)}
                  </Box>
                </>
              )}
              {(begun || making) && (
                <Typography variant="caption" component="p" sx={{ m: 0, opacity: 0.78, lineHeight: 1.4 }}>
                  {making ? MAKING_MUSIC : 'Always calm and without voices, so people can listen to you. Google makes it from your words about the mood; no other words are sent. Say what to leave out too: calm, without drums.'}
                </Typography>
              )}
            </>
          ) : sound.why && <Typography variant="caption" component="p" data-music-why sx={{ m: 0, opacity: 0.78, lineHeight: 1.4 }}>{sound.why}</Typography>}
        </Box>
      )}
      <MadeBefore talk={talk} />
    </Box>
  )
}
