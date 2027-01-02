// Save as video (MP4): its shape, a small preview that is the film itself (the same canvas the file is made from), sound and the closing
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
import MenuItem from '@mui/material/MenuItem'
import Switch from '@mui/material/Switch'
import TextField from '@mui/material/TextField'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Typography from '@mui/material/Typography'
import CloseIcon from '@mui/icons-material/Close'
import PauseIcon from '@mui/icons-material/Pause'
import PlayArrowIcon from '@mui/icons-material/PlayArrow'
import { stepName } from '../presentationSteps.mjs'
import { COVERED, FPS, SHAPES, TOO_LONG, TOO_MANY, layoutOf, sizeOf } from './plan.mjs'
import { openFilm, soundOf, Stopped, weighed, whatItMakes } from './make.mjs'
import { turn } from './sound.mjs'
import { TO_TAKE } from './source.mjs'
import { SAVE_VIDEO } from '../saveAsVideo.mjs'
import { NO_SOUND, sizeWords, whyNoVideo } from './support.mjs'

/** How high the preview is, on a phone and on anything wider. */
const STAGE = { xs: 200, sm: 300 }
/** How high the small pictures of the steps are. */
const SMALL = 56
const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
const COULD_NOT = 'This presentation could not be opened as a video. Try again, or open it with Present first.'
const FLAT = 'This browser can\'t draw 3D here, so the steps in 3D are flat in this video.'
/** What a tall one is for: [whether it has the whole screen, name, what that means] */
const USES = [['', 'TikTok, Reels, Shorts', 'Words stay clear of the app’s buttons.'], ['phone', 'A phone, full screen', 'Larger. To send to somebody.']]
/** How long it takes, how what is said is written, and how it ends: [id, name, what that means] */
const LENGTHS = [['', 'Time to read every step', 'Nobody has to pause it.'], ['shorter', 'Shorter', 'For people who read quickly. The moves are quicker too.']]
const SAYS = [['panel top', 'On a panel, at the top'], ['panel foot', 'On a panel, at the foot'], ['large top', 'Large, at the top'], ['large foot', 'Large, at the foot']]
const ENDS = [['', 'On the last step', ''], ['again', 'Where it begins', 'So that it can play round and round.']]
/** (a film that is longer than its steps ask for says why) */
const whyLong = (asked, film) => (asked > 0 && film > asked * 1.1 + 0.5 ? `Your steps add up to ${clock(asked)}. The words need longer to be read.` : '')
const noRoom = (count, shape) => `${count === 1 ? 'This step has' : `These ${count} steps have`} something that doesn’t fit into a ${shape} picture. To move the scene, open Angle & light and choose ${SHAPES[shape].name} over the picture.`
const tooSmall = (count) => `${count === 1 ? 'This step has' : `These ${count} steps have`} words too small for a phone. They read better when a step shows less, or its words are larger.`

/** Something to know about some steps, with those steps to press: the preview goes there. names: { step: what it is about there } */
function About({ steps, say, onLook, names = null, ...rest }) {
  return (
    <Alert severity="info" {...rest}>
      {say}
      <Box role="group" aria-label="See these steps" sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mt: 0.75, ml: -1 }}>
        {steps.map((k) => {
          const step = <Button key={k} size="small" color="inherit" onClick={() => onLook(k)} data-video-look={k} sx={{ px: 1, minWidth: 0, minHeight: { xs: 40, sm: 30 }, textDecoration: 'underline', textUnderlineOffset: 3 }}>{stepName(k)}</Button>
          return names?.[k] ? <Box key={k} sx={{ flexBasis: '100%', display: 'flex', alignItems: 'baseline', gap: 0.5 }}><Box sx={{ flexShrink: 0 }}>{step}</Box><Box component="span" data-video-missing={k} sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>{names[k].join(', ')}</Box></Box> : step
        })}
      </Box>
    </Alert>
  )
}

/** Whose pictures are in the video: it names them itself, and here is all of it, with the addresses, for the text of the post. */
function Credits({ text }) {
  const [done, setDone] = useState('')
  const copy = () => navigator.clipboard.writeText(text).then(() => setDone('Copied'), () => setDone('Could not copy'))
  return (
    <Alert severity="info" data-video-credits="" sx={{ '& .MuiAlert-action': { pt: 0, alignItems: 'center' } }} action={<Button size="small" color="inherit" onClick={copy} data-video-credits-copy="" sx={{ minHeight: { xs: 40, sm: 30 }, whiteSpace: 'nowrap' }}><span role="status">{done || 'Copy credits'}</span></Button>}>
      This video names who made its pictures. Put the full credits, with their links, in the text of your post.
    </Alert>
  )
}

function Pick({ label, value, options, onChange, disabled = false, help = '', ...rest }) {
  return (
    <TextField select fullWidth size="small" label={label} value={value} disabled={disabled} helperText={help || undefined} onChange={(event) => onChange(event.target.value)} sx={{ my: 0.75 }}
      slotProps={{ inputLabel: { shrink: true }, htmlInput: rest, select: { displayEmpty: true, renderValue: (id) => options.find(([one]) => one === id)?.[1] } }}>
      {options.map(([id, name, about]) => <MenuItem key={id} value={id} sx={{ display: 'block' }}>{name}{about && <Typography variant="body2" component="span" color="text.secondary" sx={{ display: 'block' }}>{about}</Typography>}</MenuItem>)}
    </TextField>
  )
}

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

/** A picture of each step, as it stands in the film. film: an open one. → [{ second, url }]; it goes on from where the film was */
async function picturesOf(film, live) {
  const { width, height } = film.canvas, small = document.createElement('canvas'), k = (SMALL * 2) / height, out = []
  small.width = Math.round(width * k); small.height = SMALL * 2
  const pen = small.getContext('2d', { alpha: false })
  pen.imageSmoothingQuality = 'high'
  for (const second of film.stops) {
    if (!live()) return []
    await film.ready(second)
    pen.drawImage(film.canvas, 0, 0, small.width, small.height)
    out.push({ second, url: small.toDataURL('image/jpeg', 0.8) })
    await turn() // (a press on Close, and the page behind it, come before the next one)
  }
  return out
}

/** source(): → what openFilm takes and { music }, or { problem }; onMake({ film, sound, can }): the film is the job's from then on */
export default function VideoSheet({ source, shape: asked = 'wide', nameFor = () => '', onMake, onClose }) {
  const [shape, setShape] = useState(SHAPES[asked] ? asked : 'wide')
  const [use, setUse] = useState(''), layout = (shape === 'tall' && use) || shape
  const [sound, setSound] = useState(true), [closing, setClosing] = useState(true)
  const [from, setFrom] = useState(null), [can, setCan] = useState(null)
  const [score, setScore] = useState(null) // the piece somebody chose here
  const [covered, setCovered] = useState(false)
  const [pace, setPace] = useState(''), [end, setEnd] = useState(''), [say, setSay] = useState(''), says = say || (layout === 'tall' ? 'panel top' : 'panel foot')
  const [speaks, setSpeaks] = useState(false) // whether anything is written over its pictures
  const [ready, setReady] = useState(null) // { seconds, flat, steps } of the film that is open
  const [problem, setProblem] = useState(''), [fits, setFits] = useState(false), [playing, setPlaying] = useState(false), [second, setSecond] = useState(0)
  const [turn, setTurn] = useState(0) // (one more, where the closing picture changes how long the film is)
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
        const ends = closes.current
        mine = await openFilm({ ...from, score: score ?? from.music.score, shorter: pace === 'shorter', loop: end === 'again', say: { large: says.startsWith('large'), top: says.endsWith('top') } }, layout, { closing: ends, signal: gone.signal })
        if (gone.signal.aborted) { mine.close(); return }
        if (closes.current !== ends) { if (mine.plan.short) { mine.close(); mine = null; setTurn((n) => n + 1); return } mine.setClosing(closes.current) }
        film.current = mine
        const steps = await picturesOf(mine, () => !gone.signal.aborted)
        if (gone.signal.aborted) return
        // (an encoder that can't do what it says it can is found out here, and the film is made the other way)
        const rate = await weighed(mine, can, { signal: gone.signal })
        if (gone.signal.aborted) return
        await mine.ready(0)
        if (gone.signal.aborted) return
        mine.canvas.setAttribute('role', 'img'); mine.canvas.setAttribute('aria-label', 'Preview of the video')
        Object.assign(mine.canvas.style, { display: 'block', maxWidth: '100%', maxHeight: 'inherit', borderRadius: '6px' })
        stage.current?.replaceChildren(mine.canvas)
        setReady({ rate, can: { ...can, even: rate !== null }, seconds: mine.seconds, flat: mine.flat, steps, small: mine.small, out: mine.out, missing: mine.missing, from: mine.from, why: whyLong(mine.plan.asked, mine.plan.closes), credits: mine.credits })
        setSpeaks(mine.speaks)
      } catch (error) { if (!(error instanceof Stopped) && !gone.signal.aborted) { console.error(error); setProblem(error.said ?? COULD_NOT); setFits(Boolean(error.fits)) } }
    })()
    return () => { gone.abort(); pause(); audio.current?.context.close(); audio.current = null; if (!kept.current) mine?.close(); film.current = null }
  }, [from, layout, score, pace, end, says, can === null, none, turn])

  useEffect(() => {
    closes.current = closing
    if (!film.current) return
    if (film.current.plan.short) { setTurn((n) => n + 1); return }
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

  /** The preview stands at this second; what was playing stops. */
  function look(t) {
    pause(); at.current = t; setSecond(t)
    void film.current?.ready(t).catch((error) => console.error(error))
  }

  /** The preview at one of the presentation's steps, where the film comes to it first. */
  const lookAt = (k) => { const step = ready.steps[ready.from.indexOf(k)]; if (step) { look(step.second); stage.current?.scrollIntoView({ block: 'nearest' }) } }

  function go() {
    pause()
    kept.current = true
    onMake({ film: film.current, sound: sound && can.sound, can: ready.can })
  }

  const music = from && !from.timetable ? from.music : null, piece = music && TO_TAKE.find(({ id }) => id === (score ?? music.score)), heard = sound && can?.sound !== false
  const here = ready ? ready.steps.findLastIndex((step) => step.second <= second + 0.6) : -1
  const size = sizeOf(layoutOf(layout)), stopped = none ? whyNoVideo() : problem
  // (too long as it is: another shape or a quicker pace may fit, so both stay there to choose)
  const long = !none && [TOO_LONG, TOO_MANY].includes(problem) && Boolean(from)
  return (
    <Dialog open onClose={onClose} maxWidth={stopped && !long ? 'sm' : 'md'} fullWidth aria-labelledby="sb-video-title" data-video-sheet="">
      <DialogTitle id="sb-video-title" sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', pr: 1.5, pb: 1 }}>
        {SAVE_VIDEO}
        <IconButton aria-label="Close" onClick={onClose}><CloseIcon /></IconButton>
      </DialogTitle>
      <DialogContent sx={{ display: 'grid', gap: 1.5, pb: 1 }}>
        {(!stopped || long) && (
          <ToggleButtonGroup size="small" exclusive fullWidth value={shape} aria-label="Shape" onChange={(_, next) => next && setShape(next)} sx={{ '& .MuiToggleButton-root': { textTransform: 'none', display: 'block', py: 0.75, lineHeight: 1.35 } }}>
            {Object.values(SHAPES).map(({ id, name, ratio, about }) => (
              <ToggleButton key={id} value={id} data-video-shape={id}>
                <Box component="span" sx={{ display: 'block', fontWeight: 700 }}>{name} {ratio}</Box>
                <Box component="span" sx={{ display: { xs: 'none', sm: 'block' }, fontSize: 12 }}>{about}</Box>
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        )}
        {stopped && <Alert severity="info" data-video-problem="">{stopped}</Alert>}
        {long && !from.timetable && <Pick label="Length" value={pace} options={LENGTHS} onChange={setPace} help={fits ? 'A shorter one fits.' : ''} data-video-pace="" />}
        {!stopped && (
          <>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 1fr) 320px' }, columnGap: 3, rowGap: 1.5, alignItems: 'start' }}>
              <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 1.5 }}>
                <Box sx={{ position: 'relative', height: { xs: STAGE.xs + 16, sm: STAGE.sm + 24 }, display: 'grid', placeItems: 'center', borderRadius: 2, bgcolor: 'action.hover', overflow: 'hidden' }}>
                  <Box ref={stage} sx={{ visibility: ready ? 'visible' : 'hidden', display: 'grid', placeItems: 'center', maxWidth: '100%', maxHeight: STAGE, px: 1.5, boxSizing: 'border-box' }} />
                  {ready && covered && layout === 'tall' && (
                    <Box aria-hidden data-video-covered="" sx={{ position: 'absolute', height: STAGE, aspectRatio: '9 / 16', borderRadius: '6px', overflow: 'hidden', pointerEvents: 'none' }}>
                      {COVERED.map((at) => <Box key={JSON.stringify(at)} sx={{ position: 'absolute', ...at, bgcolor: 'rgba(214, 60, 48, .42)' }} />)}
                    </Box>
                  )}
                  {!ready && <Box role="status" sx={{ position: 'absolute', display: 'grid', justifyItems: 'center', gap: 1 }}><CircularProgress size={24} color="secondary" /><Typography variant="body2" color="text.secondary">Getting the preview ready…</Typography></Box>}
                </Box>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minHeight: 34 }}>
                  <Button size="small" color="secondary" disabled={!ready} startIcon={playing ? <PauseIcon /> : <PlayArrowIcon />} onClick={() => (playing ? pause() : void play())} data-video-play="">{playing ? 'Pause' : 'Play'}</Button>
                  {layout === 'tall' && <Button size="small" color="inherit" disabled={!ready} aria-pressed={covered} onClick={() => setCovered(!covered)} data-video-zones="" sx={{ px: 1.25, whiteSpace: 'nowrap', bgcolor: covered ? 'action.selected' : undefined }}>What apps cover</Button>}
                  <Typography variant="body2" color="text.secondary" sx={{ ml: 'auto', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }} data-video-length="">{ready ? `${playing || second ? `${clock(second)} / ` : ''}${clock(ready.seconds)}` : ''}{ready && <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>, {size.width} × {size.height}</Box>}</Typography>
                </Box>
                {ready?.steps.length > 1 && (
                  <Box role="group" aria-label="Steps" data-video-steps="" sx={{ display: 'flex', gap: 0.75, overflowX: 'auto', minHeight: SMALL + 8, p: 0.5, mt: -1 }}>
                    {ready.steps.map(({ second: to, url }, k) => (
                      <Box key={to} component="button" type="button" aria-label={`Picture ${k + 1}: ${stepName(ready.from[k])}`} aria-pressed={k === here} onClick={() => look(to)}
                        sx={{ p: 0, border: 0, flex: 'none', height: SMALL, borderRadius: '5px', overflow: 'hidden', cursor: 'pointer', bgcolor: 'transparent', outline: '2px solid', outlineColor: k === here ? 'secondary.main' : 'transparent', '&:focus-visible': { outlineColor: 'text.primary' } }}>
                        <Box component="img" src={url} alt="" sx={{ display: 'block', height: '100%' }} />
                      </Box>
                    ))}
                  </Box>
                )}
              </Box>
              <Box sx={{ borderTop: { xs: 1, md: 0 }, borderColor: 'divider', mt: { md: -1 } }}>
                {shape === 'tall' && <Box sx={{ pt: 1 }}><Pick label="Made for" value={use} options={USES} onChange={setUse} data-video-use="" /></Box>}
                <Choice title="Sound" data-video-sound="" checked={sound && can?.sound !== false} disabled={can?.sound === false} onChange={setSound}
                  about={can?.sound === false ? NO_SOUND : music ? 'Music and a sound for every move, ours and free to post.' : 'The music and sounds of this presentation, free to post.'} />
                {heard && music && (
                  <Box sx={{ pt: 0.75, pb: 1.25 }}>
                    <TextField select fullWidth size="small" label="Music" value={piece.id} onChange={(event) => setScore(event.target.value)} slotProps={{ htmlInput: { 'data-video-music': '' }, select: { renderValue: () => piece.name } }}>
                      {TO_TAKE.map(({ id, name, about }) => <MenuItem key={id} value={id} sx={{ display: 'block' }}>{name}<Typography variant="body2" component="span" color="text.secondary" sx={{ display: 'block' }}>{about}</Typography></MenuItem>)}
                    </TextField>
                    {music.instead && <Alert severity="info" data-video-instead="" sx={{ mt: 1 }}>“{music.instead}” can play in Slatebox only. The video gets “{piece.name}”. Press Play to hear it.</Alert>}
                  </Box>
                )}
                {from && !from.timetable && <Pick label="Length" value={pace} options={LENGTHS} onChange={setPace} help={pace ? '' : ready?.why} data-video-pace="" />}
                {speaks && <Pick label="Words" value={says} options={SAYS} onChange={setSay} data-video-words="" />}
                {from && !from.timetable && ready?.steps.length !== 1 && <Pick label="Ends" value={end} options={ENDS} onChange={setEnd} data-video-end="" />}
                <Choice title={end ? 'Small mark' : 'Closing picture'} data-video-closing="" checked={closing} onChange={setClosing} about={end ? 'Slatebox’s mark in a corner.' : 'Ends with “Made with Slatebox”.'} />
              </Box>
            </Box>
            {ready?.credits && <Credits text={ready.credits} />}
            {ready?.flat && <Alert severity="info">{FLAT}</Alert>}
            {ready?.small.length > 0 && shape !== 'wide' && <About steps={ready.small} say={tooSmall(ready.small.length)} onLook={lookAt} data-video-small="" />}
            {ready?.out.length > 0 && <About steps={ready.out} say={noRoom(ready.out.length, shape)} onLook={lookAt} names={ready.missing} data-video-out="" />}
          </>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5, gap: 1, flexDirection: { xs: 'column', sm: 'row' }, alignItems: { xs: 'stretch', sm: 'center' }, '& > :not(style) ~ :not(style)': { ml: { xs: 0, sm: 1 } } }}>
        <Box sx={{ flex: { sm: 1 }, minWidth: 0 }}>
          {!stopped && ready && <Typography variant="body2" noWrap title={nameFor(layout)} data-video-name="">{nameFor(layout)}</Typography>}
          {!stopped && <Typography variant="body2" color="text.secondary" data-video-size="">{ready ? `MP4, ${sizeWords(ready.seconds, { rate: ready.rate, sound: heard })}. ` : ''}Made in your browser, nothing is uploaded.</Typography>}
        </Box>
        {stopped ? <Button color="secondary" onClick={onClose}>Close</Button> : <Button variant="contained" color="secondary" disableElevation disabled={!ready} onClick={go} data-video-make="">Make video</Button>}
      </DialogActions>
    </Dialog>
  )
}
