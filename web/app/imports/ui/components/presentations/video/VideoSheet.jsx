// Make a video: its shape, a small preview that is the film itself (the same canvas the file is made from), sound and the closing
// picture on or off, and one button. Making goes on in the chip (VideoChip.jsx) after this has closed.
import React, { useEffect, useRef, useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import IconButton from '@mui/material/IconButton'
import Switch from '@mui/material/Switch'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Typography from '@mui/material/Typography'
import CloseIcon from '@mui/icons-material/Close'
import PauseIcon from '@mui/icons-material/Pause'
import PlayArrowIcon from '@mui/icons-material/PlayArrow'
import { FPS, SHAPES, sizeOf } from './plan.mjs'
import { openFilm, soundOf, Stopped, whatItMakes } from './make.mjs'
import { NO_SOUND, NO_VIDEO } from './support.mjs'

/** How high the preview is, on a phone and on anything wider. */
const STAGE = { xs: 216, sm: 300 }
const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
const COULD_NOT = 'This presentation could not be opened as a video. Try again, or open it with Present first.'
const FLAT = 'This browser can\'t draw 3D here, so the steps in 3D are flat in this video.'

function Choice({ title, about, checked, onChange, disabled = false, ...rest }) {
  return (
    <Box component="label" sx={{ display: 'flex', alignItems: 'center', gap: 1.5, py: 1, cursor: disabled ? 'default' : 'pointer' }}>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="body2" component="span" sx={{ display: 'block', fontWeight: 700 }}>{title}</Typography>
        <Typography variant="body2" component="span" color="text.secondary" sx={{ display: 'block' }}>{about}</Typography>
      </Box>
      <Switch color="secondary" checked={checked} disabled={disabled} onChange={(_, on) => onChange(on)} slotProps={{ input: { 'aria-label': title, ...rest } }} />
    </Box>
  )
}

/** source(): → what openFilm takes and { music }, or { problem }; onMake({ film, sound, can }): the film is the job's from then on */
export default function VideoSheet({ source, shape: asked = 'wide', onMake, onClose }) {
  const [shape, setShape] = useState(SHAPES[asked] ? asked : 'wide')
  const [sound, setSound] = useState(true), [closing, setClosing] = useState(true)
  const [from, setFrom] = useState(null), [can, setCan] = useState(null)
  const [ready, setReady] = useState(null) // { seconds, flat } of the film that is open
  const [problem, setProblem] = useState(''), [playing, setPlaying] = useState(false), [second, setSecond] = useState(0)
  const film = useRef(null), stage = useRef(null), run = useRef(0), audio = useRef(null), kept = useRef(false), at = useRef(0), closes = useRef(closing)

  useEffect(() => {
    let live = true
    source().then((got) => { if (live) { if (got.problem) setProblem(got.problem); else setFrom(got) } }, () => live && setProblem(COULD_NOT))
    return () => { live = false }
  }, [source])

  // (asked of this very shape: a browser may make one size and not another)
  useEffect(() => {
    let live = true
    setCan(null)
    void whatItMakes(sizeOf(SHAPES[shape]), FPS).then((is) => live && setCan(is))
    return () => { live = false }
  }, [shape])

  const pause = () => { run.current += 1; audio.current?.source?.stop(); if (audio.current) audio.current.source = null; setPlaying(false) }
  const none = can && !can.codec
  useEffect(() => {
    if (!from || !can || none) return undefined
    const gone = new AbortController()
    let mine = null
    setReady(null); setProblem(''); at.current = 0; setSecond(0)
    void (async () => {
      try {
        mine = await openFilm({ ...from, score: from.music.score }, shape, { closing: closes.current, signal: gone.signal })
        if (gone.signal.aborted) { mine.close(); return }
        film.current = mine
        await mine.ready(0)
        if (gone.signal.aborted) return
        mine.canvas.setAttribute('role', 'img'); mine.canvas.setAttribute('aria-label', 'Preview of the video')
        Object.assign(mine.canvas.style, { display: 'block', maxWidth: '100%', maxHeight: 'inherit', borderRadius: '6px' })
        stage.current?.replaceChildren(mine.canvas)
        setReady({ seconds: mine.seconds, flat: mine.flat })
      } catch (error) { if (!(error instanceof Stopped) && !gone.signal.aborted) { console.error(error); setProblem(error.said ?? COULD_NOT) } }
    })()
    return () => { gone.abort(); pause(); audio.current?.context.close(); audio.current = null; if (!kept.current) mine?.close(); film.current = null }
  }, [from, shape, can === null, none])

  useEffect(() => {
    closes.current = closing
    if (!film.current) return
    film.current.setClosing(closing)
    setReady((was) => was && { ...was, seconds: film.current.seconds })
    if (!playing) void film.current.ready(at.current)
  }, [closing])
  useEffect(() => { if (audio.current) audio.current.gain.gain.value = sound ? 1 : 0 }, [sound])

  async function play() {
    if (!film.current) return
    const mine = (run.current += 1), open = film.current
    let from0 = at.current >= open.seconds - 0.1 ? 0 : at.current, began = performance.now()
    setPlaying(true)
    if (can.sound && !audio.current) { const context = new AudioContext(), gain = context.createGain(); gain.gain.value = sound ? 1 : 0; gain.connect(context.destination); audio.current = { context, gain, buffer: soundOf(open.plan).catch(() => null), source: null } }
    if (audio.current) {
      const buffer = await audio.current.buffer
      if (mine !== run.current) return
      began = performance.now()
      if (buffer && audio.current) { const source = audio.current.context.createBufferSource(); source.buffer = buffer; source.connect(audio.current.gain); source.start(0, from0); audio.current.source = source }
    }
    let told = -1
    const step = async () => {
      if (mine !== run.current || film.current !== open) return
      const t = Math.min(open.seconds, from0 + (performance.now() - began) / 1000)
      at.current = t
      try { await open.ready(t) } catch (error) { console.error(error); pause(); return }
      if (Math.floor(t) !== told) { told = Math.floor(t); setSecond(t) }
      if (t >= open.seconds) { pause(); return }
      requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  }

  function go() {
    pause()
    kept.current = true
    onMake({ film: film.current, sound: sound && can.sound, can })
  }

  const music = from && !from.timetable ? from.music : null, size = sizeOf(SHAPES[shape]), stopped = none ? NO_VIDEO : problem
  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth aria-labelledby="sb-video-title" data-video-sheet="">
      <DialogTitle id="sb-video-title" sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', pr: 1.5, pb: 1 }}>
        Make a video
        <IconButton aria-label="Close" onClick={onClose}><CloseIcon /></IconButton>
      </DialogTitle>
      <DialogContent sx={{ display: 'grid', gap: 1.5, pb: 1 }}>
        {stopped ? <Alert severity="info" data-video-problem="">{stopped}</Alert> : (
          <>
            <ToggleButtonGroup size="small" exclusive fullWidth value={shape} aria-label="Shape" onChange={(_, next) => next && setShape(next)} sx={{ '& .MuiToggleButton-root': { textTransform: 'none', display: 'block', py: 0.75, lineHeight: 1.35 } }}>
              {Object.values(SHAPES).map(({ id, name, ratio, about }) => (
                <ToggleButton key={id} value={id} data-video-shape={id}>
                  <Box component="span" sx={{ display: 'block', fontWeight: 700 }}>{name} {ratio}</Box>
                  <Box component="span" sx={{ display: { xs: 'none', sm: 'block' }, fontSize: 12 }}>{about}</Box>
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
            <Box sx={{ position: 'relative', height: { xs: STAGE.xs + 24, sm: STAGE.sm + 24 }, display: 'grid', placeItems: 'center', borderRadius: 2, bgcolor: 'action.hover', overflow: 'hidden' }}>
              <Box ref={stage} sx={{ visibility: ready ? 'visible' : 'hidden', display: 'grid', placeItems: 'center', maxWidth: '100%', maxHeight: STAGE, px: 1.5, boxSizing: 'border-box' }} />
              {!ready && <Box role="status" sx={{ position: 'absolute', display: 'grid', justifyItems: 'center', gap: 1 }}><CircularProgress size={24} color="secondary" /><Typography variant="body2" color="text.secondary">Getting the preview ready…</Typography></Box>}
            </Box>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minHeight: 34 }}>
              <Button size="small" color="secondary" disabled={!ready} startIcon={playing ? <PauseIcon /> : <PlayArrowIcon />} onClick={() => (playing ? pause() : void play())} data-video-play="">{playing ? 'Pause' : 'Play preview'}</Button>
              <Typography variant="body2" color="text.secondary" sx={{ ml: 'auto', fontVariantNumeric: 'tabular-nums' }} data-video-length="">{ready ? `${playing || second ? `${clock(second)} of ` : ''}${clock(ready.seconds)}, ${size.width} × ${size.height}` : ''}</Typography>
            </Box>
            <Box sx={{ borderTop: 1, borderColor: 'divider' }}>
              <Choice title="Sound" data-video-sound="" checked={sound && can?.sound !== false} disabled={can?.sound === false} onChange={setSound}
                about={can?.sound === false ? NO_SOUND : music ? `${music.name}, our own music, free to post.${music.instead ? ` (${music.instead} plays in Slatebox only.)` : ''}` : 'The music and sounds of this presentation, free to post.'} />
              <Choice title="Closing picture" data-video-closing="" checked={closing} onChange={setClosing} about="Ends with “Made with Slatebox”." />
            </Box>
            {ready?.flat && <Alert severity="info">{FLAT}</Alert>}
          </>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5, gap: 1 }}>
        <Typography variant="body2" color="text.secondary" sx={{ flex: 1 }}>{stopped ? '' : 'Made in your browser. Nothing is uploaded.'}</Typography>
        {stopped ? <Button color="secondary" onClick={onClose}>Close</Button> : <Button variant="contained" color="secondary" disableElevation disabled={!ready} onClick={go} data-video-make="">Make video</Button>}
      </DialogActions>
    </Dialog>
  )
}
