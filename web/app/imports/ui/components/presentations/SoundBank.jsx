import React, { useEffect, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import IconButton from '@mui/material/IconButton'
import Typography from '@mui/material/Typography'
import PlayArrowRounded from '@mui/icons-material/PlayArrowRounded'
import Stop from '@mui/icons-material/Stop'
import { FIRST_PIECE, GROUPS, PIECES, tempoOf } from '../../../api/common/bank-pieces.mjs'
import { cleanSoundSet, SOUND_SETS, soundSetName } from '../../../api/common/sound-bank.mjs'

// All there is to choose from, in one file: every file that is loaded on request is a line in what everybody loads first.

/** A button on the presenter's dark sheet that is one of a few. */
export const chip = (on) => ({ minHeight: 40, px: 1.75, borderRadius: '12px', textTransform: 'none', color: '#fff', border: '1px solid', borderColor: on ? '#fff' : 'rgba(127,127,127,.4)', bgcolor: on ? 'rgba(127,127,127,.36)' : 'transparent', '&:hover': { bgcolor: on ? 'rgba(127,127,127,.36)' : 'rgba(127,127,127,.24)' }, '&[aria-disabled=true]': { color: 'rgba(255,255,255,.5)', cursor: 'default' } })
/** A button that can not be pressed just now, or can. It is never switched off: that would take the focus from whoever is on it with the keyboard. */
export const press = (off, go) => ({ 'aria-disabled': off || undefined, onClick: off ? undefined : go })

/** Rows beside each other where there is room for two, all of one height; read down the first column and then the second. */
const inColumns = (count) => ({ display: 'grid', gap: '6px', gridAutoRows: '1fr', gridTemplateColumns: 'minmax(0, 1fr)', '@media (min-width: 600px)': { gridAutoFlow: 'column', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gridTemplateRows: `repeat(${Math.ceil(count / 2)}, 1fr)` } })

/**
 * One sound to choose, on the presenter's dark sheet: its name, a line about it, and a button that plays it. A press on the words picks it.
 * heard: it plays now; loading: it is on its way; onPlay: null where there is nothing to hear. disabled: another choice is being saved. The row
 * keeps the focus meanwhile, and one that is gone to by then is picked once that is done.
 */
function SoundRow({ group, id, name, about, on, heard = false, loading = false, disabled = false, onPick, onPlay = null, ...data }) {
  const line = `${group}-about-${id}`, input = useRef(null), later = useRef(false)
  useEffect(() => {
    if (disabled || !later.current) return
    later.current = false
    if (!on && document.activeElement === input.current) onPick()
  }, [disabled])
  return (
    <Box
      {...data}
      sx={{
        display: 'flex', alignItems: 'center', minWidth: 0, minHeight: 52, boxSizing: 'border-box', pr: '6px', borderRadius: '12px', border: '1px solid',
        borderColor: on ? 'currentColor' : 'rgba(127,127,127,.32)', bgcolor: on ? 'rgba(127,127,127,.3)' : 'transparent', opacity: disabled ? 0.5 : 1,
        '&:hover': { bgcolor: on ? 'rgba(127,127,127,.3)' : 'rgba(127,127,127,.16)' }, '&:has(input:focus-visible)': { outline: '2px solid currentColor', outlineOffset: '2px' },
      }}
    >
      <Box component="label" sx={{ position: 'relative', flex: 1, minWidth: 0, alignSelf: 'stretch', display: 'flex', flexDirection: 'column', justifyContent: 'center', pl: '12px', pr: '6px', py: '6px', cursor: disabled ? 'default' : 'pointer' }}>
        <input
          ref={input} type="radio" name={group} value={id} checked={on} aria-disabled={disabled || undefined} aria-label={name} aria-describedby={line} onChange={() => { if (disabled) later.current = true; else onPick() }}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', margin: 0, opacity: 0, cursor: 'inherit' }}
        />
        <Box component="span" sx={{ font: '600 14px/1.3 system-ui, sans-serif' }}>{name}</Box>
        <Box component="span" id={line} sx={{ font: '400 12px/1.35 system-ui, sans-serif', opacity: 0.78 }}>{about}</Box>
      </Box>
      {onPlay && (
        <IconButton
          aria-label={`${heard || loading ? 'Stop' : 'Play'} ${name}`} aria-describedby={line} aria-busy={loading || undefined} {...press(disabled, () => onPlay(!heard && !loading))}
          sx={{ flex: '0 0 auto', width: 40, height: 40, color: 'inherit', bgcolor: 'rgba(127,127,127,.24)', '&:hover': { bgcolor: 'rgba(127,127,127,.42)' } }}
        >
          {loading ? <CircularProgress size={18} color="inherit" /> : heard ? <Stop fontSize="small" /> : <PlayArrowRounded fontSize="small" />}
        </IconButton>
      )}
    </Box>
  )
}

/** None of them is the switch above the list (SoundSheet.jsx). */
const SETS = SOUND_SETS.filter(({ id }) => id !== 'none')

/**
 * The transition sounds to choose from: a small list, each with a button that plays it. It stands on the presenter's dark sheet.
 * It only draws and asks: `value` is the slate's choice, onPick(choice) wants another set (small changes stay), onPlay(id)
 * wants one heard (`on`: false while the slate has no sound: then none is marked), and onPlay(null) wants it to stop, `playing` is the id that is heard now.
 */
export default function SoundBank({ value, on: plays = true, playing = null, disabled = false, onPick, onPlay }) {
  const choice = cleanSoundSet(value)
  return (
    <Box data-sound-bank sx={{ width: '100%', color: 'inherit' }}>
      <Box role="radiogroup" aria-label="Sounds between steps" sx={inColumns(SETS.length + 1)}>
        {SETS.map(({ id, name, about }) => (
          <SoundRow
            key={id} data-sound-set={id} group="sound" id={id} name={name} about={about} on={plays && id === choice.set} heard={id === playing} disabled={disabled}
            onPick={() => onPick({ ...choice, set: id })} onPlay={(start) => onPlay(start ? id : null)}
          />
        ))}
        <Typography variant="caption" component="p" sx={{ m: 0, px: '12px', alignSelf: 'center', opacity: 0.78, lineHeight: 1.4 }}>
        {soundSetName(choice) === SOUND_SETS.find(({ id }) => id === choice.set).name ? '' : `Now: ${soundSetName(choice)}. `}You can also ask in the chat: softer, darker or shorter.
        </Typography>
      </Box>
    </Box>
  )
}

/** What is there for everybody, when the list can't be read: our own scores. */
const OURS = PIECES.filter(({ by }) => by === 'ours').map(({ id, name, about, bpm, group }) => ({ id, name, about, tempo: tempoOf(bpm), group }))
/** So few pieces need no groups, and a list that could not be read has none. And so many made before are shown at first. */
const FEW = 6, FIRST = 4

/** The music that is there: what fits this slate first, the rest by how it feels. One press takes a piece, and each can be heard. */
export function MusicBank({ talk }) {
  const { sound, bank, busy, playing, fetching, readBank } = talk, [group, setGroup] = useState('fits')
  // what fits, and what was made before, are read when the sheet opens, and again when this slate has another piece of its own
  useEffect(() => { void readBank() }, [readBank, sound.made?.id])
  if (bank === null) return <Box data-music-bank="waits" sx={{ display: 'grid', placeItems: 'center', minHeight: 162 }}><CircularProgress size={20} color="inherit" /></Box>
  const pieces = bank ? bank.pieces : OURS, few = !bank || pieces.length <= FEW, tabs = [{ id: 'fits', name: 'Fits this slate' }, ...GROUPS.filter(({ id }) => pieces.some((one) => one.group === id))]
  const shown = few ? pieces : group === 'fits' ? bank.fits.map((id) => pieces.find((one) => one.id === id)).filter(Boolean) : pieces.filter((one) => one.group === group)
  const now = sound.on && (sound.music === 'bank' || sound.music === 'own') ? sound.piece ?? FIRST_PIECE : null
  return (
    <Box data-music-bank={few ? 'all' : group} sx={{ display: 'grid', gap: 1 }}>
      {!few && (
        <Box role="group" aria-label="Which music" sx={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          {tabs.map(({ id, name }) => <Button key={id} data-music-group={id} aria-pressed={group === id} sx={{ ...chip(group === id), minWidth: 0, px: 1.25 }} onClick={() => setGroup(id)}>{name}</Button>)}
        </Box>
      )}
      <Box role="radiogroup" aria-label={few ? 'Music' : `Music: ${tabs.find(({ id }) => id === group).name}`} sx={inColumns(shown.length)}>
        {shown.map((one) => (
          <SoundRow
            key={one.id} data-music-piece={one.id} group="music" id={one.id} name={one.name} about={`${one.tempo}. ${one.about}`} on={one.id === now} heard={playing === `music:${one.id}`} loading={fetching === `music:${one.id}`} disabled={Boolean(busy)}
            onPick={() => talk.change({ on: true, piece: one.id })} onPlay={(start) => (start ? talk.tryMusic(one) : talk.tryOut(null))}
          />
        ))}
      </Box>
      <Typography variant="caption" component="p" sx={{ m: 0, opacity: 0.78, lineHeight: 1.4 }}>
        {now ? '' : 'Press a name to use it. '}{pieces.some(({ by }) => by) ? 'All free. Some are Slatebox\'s own, the others were made with Google Lyria 4.' : 'All free, and Slatebox\'s own.'}
      </Typography>
    </Box>
  )
}

const DAY = { month: 'short', day: 'numeric', year: 'numeric' }, HOUR = { ...DAY, hour: 'numeric', minute: '2-digit' }, SECOND = { ...HOUR, second: '2-digit' }
const when = (at, how) => new Date(at).toLocaleString('en-US', how)
/** When it was made: the day, and as much of the hour as it takes to tell it from another of the same name. */
const madeOn = (one, all) => { const alike = all.filter(({ id, name, at }) => id !== one.id && name === one.name && at); return when(one.at, [DAY, HOUR].find((how) => alike.every(({ at }) => when(at, how) !== when(one.at, how))) ?? SECOND) }

/** Music this person had made before, for this slate or another. Taking one is free, and the other slate keeps its own. */
export function MadeBefore({ talk }) {
  const { bank, busy, playing, fetching } = talk, before = (bank && bank.before) || [], [all, setAll] = useState(false), made = talk.sound.made?.id, list = useRef(null), byKey = useRef(false)
  // the piece that is taken leaves this list and stands above it: whoever took it with the keyboard goes there with it
  useEffect(() => { if (byKey.current) { byKey.current = false; list.current?.closest('[data-sound-sheet]')?.querySelector('[data-music-made]')?.focus() } }, [made])
  if (!before.length) return null
  const shown = all ? before : before.slice(0, FIRST)
  return (
    <Box ref={list} data-music-before sx={{ display: 'grid', gap: 1 }}>
      <Box>
        <Typography id="talk-before-title" variant="body2" component="h3" sx={{ fontWeight: 600, m: 0 }}>Made before</Typography>
        <Typography variant="caption" component="p" sx={{ m: 0, opacity: 0.78, lineHeight: 1.4 }}>Music you had made. Free to use again.</Typography>
      </Box>
      <Box role="radiogroup" aria-labelledby="talk-before-title" sx={inColumns(shown.length)}>
        {shown.map((one) => (
          <SoundRow
            key={one.id} data-music-again={one.id} group="before" id={one.id} name={one.name} about={[one.tempo, one.at && madeOn(one, before)].filter(Boolean).join('. ')} on={false} heard={playing === `music:${one.id}`} loading={fetching === `music:${one.id}`} disabled={Boolean(busy)}
            onPick={() => { byKey.current = Boolean(document.activeElement?.matches(':focus-visible')); void talk.change({ reuse: one.id }) }} onPlay={(start) => (start ? talk.tryMusic(one) : talk.tryOut(null))}
          />
        ))}
      </Box>
      {before.length > FIRST && !all && <Button sx={{ ...chip(false), justifySelf: 'start' }} onClick={() => setAll(true)}>Show all {before.length}</Button>}
    </Box>
  )
}
