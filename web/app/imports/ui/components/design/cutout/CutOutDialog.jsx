// Cut out a photo: what it downloads, said before it does; then the cut-out beside the photo, a brush to keep or remove
// an area, and Use the cut-out. Everything happens in this browser (editor.mjs, engine.mjs): the photo is sent nowhere
// to be cut out. Only a finished cut-out that someone chooses to use is stored, as any picture on a slate is.
import React from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import IconButton from '@mui/material/IconButton'
import LinearProgress from '@mui/material/LinearProgress'
import Slider from '@mui/material/Slider'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import CloseIcon from '@mui/icons-material/Close'
import RedoIcon from '@mui/icons-material/Redo'
import RestartAltIcon from '@mui/icons-material/RestartAlt'
import UndoIcon from '@mui/icons-material/Undo'
import ZoomInIcon from '@mui/icons-material/ZoomIn'
import ZoomOutIcon from '@mui/icons-material/ZoomOut'
import { CUT_BYTES, closesEasily, cutSize, downloadBytes, originalOf, pictureOnly, problemWords, sizeWords } from '../../../../api/common/design/cutout.mjs'
import { useBottomTurn } from '../../../../api/client/bottom-popups.mjs'
import uploadImage from '../../../../api/client/uploadImage'
import { createCutter, readPhoto } from './engine.mjs'
import { createEditor } from './editor.mjs'
import { partName } from './partNames.mjs'

const BASE = '/cutout/'
const CHECKS = 'repeating-conic-gradient(#d9dcda 0% 25%, #ffffff 0% 50%) 50% / 20px 20px'
const codeOf = (error) => (typeof error?.code === 'string' ? error.code : 'failed')

/**
 * picture: the note's picture address (a cut-out's carries its original's); alt: the photo in words; what: the thing
 * named in chat, if any. onSave(address) puts the stored cut-out on the note; onOriginal() puts the photo back.
 */
export default function CutOutDialog({ picture, alt = '', what = '', onClose, onSave, onOriginal, cutter: given = null, store = uploadImage }) {
  const small = useMediaQuery('(max-width: 640px)')
  const short = useMediaQuery('(max-height: 520px)') // a phone on its side: the picture keeps its height and the card scrolls
  useBottomTurn('inHand')
  const from = originalOf(picture)
  const source = from ?? pictureOnly(picture)
  const [step, setStep] = React.useState('looking') // looking | ask | loading | cutting | edit | saving
  const [there, setThere] = React.useState(null) // engine look()
  const [progress, setProgress] = React.useState(0)
  const [problem, setProblem] = React.useState(null)
  const [state, setState] = React.useState({ undo: false, redo: false, empty: false, out: [] })
  const [mode, setMode] = React.useState('remove')
  const [brush, setBrush] = React.useState(6)
  const [showing, setShowing] = React.useState('after')
  const [zoom, setZoom] = React.useState(1)
  const [parts, setParts] = React.useState([])
  const [photo, setPhoto] = React.useState(null)
  const [found, setFound] = React.useState(null)
  const view = React.useRef(null)
  const editor = React.useRef(null)
  const cutter = React.useRef(null)
  const alive = React.useRef(true)

  React.useEffect(() => {
    alive.current = true
    cutter.current = given ?? createCutter({ base: BASE })
    Promise.all([
      readPhoto(source, cutSize),
      cutter.current.look().catch((error) => ({ error })),
    ]).then(async ([canvas, look]) => {
      if (!alive.current) return
      setPhoto(canvas)
      setThere(look.error ? { ready: false, code: codeOf(look.error) } : look)
      if (!from) { setStep('ask'); return }
      // A cut-out opened again starts from itself: nothing to download, and the brush works at once.
      try {
        const made = await readPhoto(pictureOnly(picture), (width, height) => ({ width, height }))
        if (!alive.current) return
        setFound({ picture: made })
        setStep('edit')
      } catch {
        if (alive.current) setStep('ask')
      }
    }, (error) => { if (alive.current) { setProblem(codeOf(error)); setStep('ask') } })
    return () => { alive.current = false; editor.current?.destroy(); editor.current = null; if (!given) cutter.current?.close() }
  }, [])

  // The view is made once there is both a photo and an answer to show.
  React.useEffect(() => {
    if (step !== 'edit' || !view.current || !found) return undefined
    const made = createEditor({ view: view.current, photo, onChange: setState })
    editor.current = made
    if (found.picture) made.showPicture(found.picture)
    else made.show(found)
    made.setMode(mode)
    made.setSize(brush / 100)
    setShowing('after')
    setZoom(1)
    return () => { made.destroy(); if (editor.current === made) editor.current = null }
  }, [step === 'edit' || step === 'saving', found])

  async function run() {
    setProblem(null)
    setProgress(0)
    setStep('loading')
    try {
      await cutter.current.load((done, total) => { if (alive.current) setProgress(Math.round((done / total) * 100)) })
      if (!alive.current) return
      setStep('cutting')
      const answer = await cutter.current.cut(photo)
      if (!alive.current) return
      const separate = answer.parts?.parts ?? []
      setParts(separate.length > 1 ? separate : [])
      setMode(answer.kept < 0.005 ? 'keep' : 'remove')
      setFound(answer)
      setStep('edit')
    } catch (error) {
      if (!alive.current || codeOf(error) === 'closed') return
      // Without the graphics card it takes other files: their size is said before they are fetched.
      if (codeOf(error) === 'card') {
        const look = await cutter.current.look().catch(() => null)
        if (!alive.current) return
        if (look) setThere(look)
      }
      setProblem(codeOf(error))
      setStep('ask')
    }
  }

  function stop() {
    cutter.current?.close()
    if (!given) cutter.current = createCutter({ base: BASE })
    setStep('ask')
  }

  async function use() {
    setProblem(null)
    setStep('saving')
    try {
      const file = await editor.current.blob({ most: CUT_BYTES })
      const address = await store(new File([file], 'cut-out.png', { type: 'image/png' }))
      if (alive.current) onSave(address)
    } catch (error) {
      if (!alive.current) return
      setProblem(error?.code === 'memory' ? 'memory' : `save:${error?.reason || error?.message || ''}`)
      setStep('edit')
    }
  }

  function original() {
    try { onOriginal() } catch (error) { setProblem(`save:${error.message}`) }
  }

  const editing = step === 'edit' || step === 'saving'
  const busy = step === 'loading' || step === 'cutting' || step === 'saving'
  const bytes = there?.files ? downloadBytes(there.files, there.use) : 0
  const nothing = editing && state.empty
  const words = problem?.startsWith?.('save:') ? `Nothing was changed. ${problem.slice(5) || 'Try again.'}` : problem ? problemWords(problem) : ''
  const zoomTo = (next) => setZoom(editor.current?.setZoom(next) ?? 1)

  return (
    <Dialog open fullWidth maxWidth="md" fullScreen={small || short} aria-labelledby="cut-out-title" data-cut-out={step}
      onClose={() => { if (closesEasily({ busy, strokes: editing && state.undo, fresh: editing && !found?.picture })) onClose() }}>
      <DialogTitle id="cut-out-title" sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 1.5, pr: 1.5 }}>
        <Box component="span" sx={{ flex: 1, minWidth: 0 }}>Cut out</Box>
        <IconButton aria-label="Close" onClick={onClose} disabled={step === 'saving'}><CloseIcon /></IconButton>
      </DialogTitle>
      <DialogContent sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gridAutoRows: 'max-content', gap: 1.5, alignContent: 'start', pb: 1 }}>
        {words && <Alert severity="error" data-cut-out-problem={problem}>{words}</Alert>}
        {there && !there.ready && !editing && !problem && (
          <Alert severity="info" data-cut-out-missing="">
            {there.code === 'offline' ? problemWords('offline') : 'Cutting out a photo is not set up on this server yet. Its administrator can add the files it needs (docs/cut-out.md).'}
          </Alert>
        )}

        {!editing && (
          <Box sx={{ borderRadius: '12px', overflow: 'hidden', bgcolor: 'action.hover', display: 'grid', placeItems: 'center', height: small ? '46dvh' : 'min(380px, 46dvh)' }}>
            {photo ? <Still canvas={photo} label={alt || 'The photo'} /> : step === 'looking' && <Typography variant="body2" color="text.secondary">Opening the photo…</Typography>}
          </Box>
        )}
        {step === 'ask' && there?.ready && photo && (
          <Typography variant="body2" data-cut-out-size="">
            {there.kept ? 'Everything it needs is already on this device. ' : `The first time, it downloads ${sizeWords(bytes)} to this device and keeps it for next time. `}
            {there.use === 'cpu' ? 'On this device it may take up to a minute. ' : ''}
            Your photo is not sent anywhere to be cut out.
          </Typography>
        )}
        {(step === 'loading' || step === 'cutting') && (
          <Box role="status">
            <LinearProgress aria-label="Getting ready" variant={step === 'loading' && progress < 100 ? 'determinate' : 'indeterminate'} value={progress} sx={{ mb: 1, borderRadius: 1, height: 6 }} />
            <Typography variant="body2" data-cut-out-progress="">{step === 'cutting' ? 'Cutting out…' : progress < 100 ? `Downloading, ${progress}%` : 'Getting ready…'}</Typography>
          </Box>
        )}

        {editing && (
          <>
            {what && state.step === 0 && found && !found.picture && !nothing && (
              <Typography variant="body2" data-cut-out-named="" sx={{ overflowWrap: 'anywhere' }}>This is what stands out in the photo. If it is not the {what}, remove the rest with the brush.</Typography>
            )}
            {nothing && <Alert severity="info" data-cut-out-nothing="">No clear subject was found. Choose Keep and paint over what you want.</Alert>}
            <Box sx={{ position: 'relative', borderRadius: '12px', overflow: 'hidden', background: CHECKS, border: '1px solid', borderColor: 'divider' }}>
              <canvas ref={view} tabIndex={0} role="application" data-cut-out-view=""
                aria-label={`${showing === 'before' ? 'The original photo' : 'The cut-out'}. With the arrow keys move the brush, with Space ${mode === 'keep' ? 'keep' : 'remove'} what is under it.`}
                style={{ display: 'block', width: '100%', height: small ? '44dvh' : short ? '56dvh' : 'min(420px, 47dvh)', cursor: showing === 'after' ? 'none' : 'default' }} />
            </Box>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center', justifyContent: 'space-between' }}>
              <ToggleButtonGroup exclusive fullWidth={small} size="small" value={showing} aria-label="Before and after" onChange={(_e, v) => { if (v) { setShowing(v); editor.current?.setShowing(v) } }}>
                <ToggleButton value="before" data-cut-out-before="">Original</ToggleButton>
                <ToggleButton value="after" data-cut-out-after="">Cut-out</ToggleButton>
              </ToggleButtonGroup>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', flex: small ? '1 1 100%' : 'none' }}>
                <Tool title="Undo" icon={<UndoIcon />} disabled={!state.undo || busy} onClick={() => editor.current?.undo()} />
                <Tool title="Redo" icon={<RedoIcon />} disabled={!state.redo || busy} onClick={() => editor.current?.redo()} />
                <Tool title="Start over" icon={<RestartAltIcon />} disabled={!state.undo || busy} onClick={() => editor.current?.reset()} />
                <Tool title="Zoom out" icon={<ZoomOutIcon />} disabled={zoom <= 1} onClick={() => zoomTo(zoom / 2)} />
                <Tool title="Zoom in" icon={<ZoomInIcon />} disabled={zoom >= 8} onClick={() => zoomTo(zoom * 2)} />
              </Box>
            </Box>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, alignItems: 'center' }}>
              <ToggleButtonGroup exclusive size="small" color="primary" value={mode} aria-label="What the brush does" disabled={showing === 'before'}
                onChange={(_e, v) => { if (v) { setMode(v); editor.current?.setMode(v) } }}>
                <ToggleButton value="remove" data-cut-out-remove="">Remove</ToggleButton>
                <ToggleButton value="keep" data-cut-out-keep="">Keep</ToggleButton>
              </ToggleButtonGroup>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flex: 1, minWidth: 180, pr: 1 }}>
                <Typography variant="body2" id="cut-out-brush" sx={{ whiteSpace: 'nowrap' }}>Brush size</Typography>
                <Slider size="small" min={1} max={30} value={brush} aria-labelledby="cut-out-brush" disabled={showing === 'before'}
                  onChange={(_e, v) => { setBrush(v); editor.current?.setSize(v / 100) }} />
              </Box>
            </Box>
            {parts.length > 0 && (
              <Box role="group" aria-label="Keep these parts" sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center' }}>
                <Typography variant="body2">Keep</Typography>
                {parts.map((part) => {
                  const on = !state.out?.includes(part.id)
                  return (
                    <Button key={part.id} size="small" variant={on ? 'contained' : 'outlined'} disableElevation aria-pressed={on} data-cut-out-part={part.id}
                      onClick={() => editor.current?.part(part.id, !on)} sx={{ textTransform: 'none' }}>{partName(part, parts)}</Button>
                  )
                })}
              </Box>
            )}
            <Typography variant="caption" color="text.secondary">The original stays with the note, so you can go back to it. Anyone who can open this slate can find it too.</Typography>
          </>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2, gap: 1, flexWrap: 'wrap' }}>
        {from && !busy && <Button onClick={original} data-cut-out-original="" sx={{ mr: 'auto' }}>Put the original back</Button>}
        {editing && from && found?.picture && there?.ready && step !== 'saving' && <Button onClick={run} data-cut-out-again="">Cut out again</Button>}
        {step === 'loading' ? <Button onClick={stop} data-cut-out-stop="">Cancel</Button> : <Button onClick={onClose} disabled={step === 'saving'}>Cancel</Button>}
        {editing
          ? <Button variant="contained" onClick={use} disabled={nothing || step === 'saving' || (Boolean(found?.picture) && !state.undo)} data-cut-out-use="">{step === 'saving' ? 'Saving…' : 'Use the cut-out'}</Button>
          : <Button variant="contained" onClick={run} disabled={step !== 'ask' || !photo || !there?.ready} data-cut-out-run="">Cut out</Button>}
      </DialogActions>
    </Dialog>
  )
}

function Tool({ title, icon, ...rest }) {
  return <Tooltip title={title}><span><IconButton aria-label={title} {...rest}>{icon}</IconButton></span></Tooltip>
}

// The photo before anything is cut: the canvas it was read into, drawn small.
function Still({ canvas, label }) {
  const ref = React.useRef(null)
  React.useEffect(() => {
    const scale = Math.min(1, 1400 / Math.max(canvas.width, canvas.height))
    ref.current.width = Math.round(canvas.width * scale)
    ref.current.height = Math.round(canvas.height * scale)
    ref.current.getContext('2d').drawImage(canvas, 0, 0, ref.current.width, ref.current.height)
  }, [canvas])
  return <canvas ref={ref} role="img" aria-label={label} style={{ maxWidth: '100%', maxHeight: '100%', minWidth: 0, minHeight: 0, objectFit: 'contain' }} />
}
