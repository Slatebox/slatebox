// Import a diagram (the slate menu, the + menu and the new-slate page): drop a file from draw.io,
// Visio, Lucidchart, Excalidraw, tldraw, Graphviz, PlantUML, Mermaid, XMind, FreeMind or OPML, or
// paste its text (or an excalidraw.com share link), and it is drawn as native notes, lines and
// frames (slates.importDiagram; the format is found from the file). On a slate the person may edit it
// can be drawn beside what the slate holds; otherwise it becomes a new private slate that remembers
// the file's name and hash, and may be signed off at once ("Mark as reviewed", slates.attest: the
// record names the file and its hash). Where the server has the Miro app, Import from Miro sits
// below (enterprise, the diagramimport.sources slot).
// A whiteboard photo, a sketch, a screenshot, a PDF or a Word document is read by the agent instead
// (one agent request). With "Plan first" (on unless turned off) the agent answers its plan and up to
// three questions before anything is drawn; the person answers or changes it, then builds it or
// discards it. Drawn on this slate, it arrives as the agent's suggestions to keep or discard.
import React, { useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useNavigate } from '../../router'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import Chip from '@mui/material/Chip'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import FormControlLabel from '@mui/material/FormControlLabel'
import IconButton from '@mui/material/IconButton'
import Radio from '@mui/material/Radio'
import RadioGroup from '@mui/material/RadioGroup'
import Stack from '@mui/material/Stack'
import PlanSwitch from '@mui/material/Switch'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import Close from '@mui/icons-material/Close'
import UploadFile from '@mui/icons-material/UploadFile'
import EnterpriseSlot from '../../common/EnterpriseSlot'
import { expectOwnRuns } from '../../../api/client/ownRuns.mjs'
import { AGENT_READ_EXTENSIONS, AGENT_TEXT_EXTENSIONS, IMPORT_ACCEPT, IMPORT_MAX_BYTES, IMPORT_TOOLS, agentReads, agentReadsAsText, isExcalidrawLink, pastedFileName } from '../../../api/common/diagram-formats.mjs'
import { vendorMark } from '../../../api/common/vendor-logos.mjs'
import VendorLogo from '../VendorLogo.jsx'

function base64(buffer) {
  const bytes = new Uint8Array(buffer)
  let text = ''
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(text)
}

// An excalidraw.com share link: fetched by its id and decrypted here with the key in the link,
// which never leaves this page. The scene goes on as the file (base64, so a large drawing goes as
// far as a 5 MB file does).
async function excalidrawScene(link) {
  const { decryptShare, inflateCapped, shareLinkParts } = await import('../../../api/common/excalidraw-scene.mjs')
  const parts = shareLinkParts(link)
  if (!parts) throw new Error('Paste the whole excalidraw.com share link: it looks like https://excalidraw.com/#json=…,…')
  const bytes = await Meteor.callAsync('excalidraw.fetchShare', parts.id)
  try {
    const { elements } = await decryptShare(bytes, parts.key, { subtle: window.crypto.subtle, inflate: (b) => inflateCapped(b) })
    return base64(new TextEncoder().encode(JSON.stringify({ type: 'excalidraw', elements })).buffer)
  } catch (error) {
    throw new Error(error?.name === 'OperationError' ? 'That link could not be opened: check it is the whole link, with the part after the comma.' : error?.message || 'That drawing could not be read.')
  }
}

// What one agent request costs, in the words of this server: Slatebox Cloud says how it is paid for; a
// server of one's own has no prices.
const agentCost = () => (Meteor.settings.public?.metered === true
  ? 'One agent request: from your free agent requests, then Pro credits or your own key.'
  : 'One agent request.')

/**
 * shareId: the open slate; canAddHere: the person may edit it (then "Add to this slate" is offered).
 * slate: the open canvas (its own runs are one undo step). onClose(result): result.created when drawn here.
 * picture: opened from Ask Slatebox at a picture or document (the agent reads it).
 * source: opened from a + menu row of a connected tool's import (agent places, import.from): that source is shown first.
 */
export default function ImportDiagramDialog({ open, onClose, shareId = null, canAddHere = false, slate = null, picture = false, source = null }) {
  const navigate = useNavigate()
  const picker = useRef(null)
  const [file, setFile] = useState(null)
  const [pasted, setPasted] = useState('')
  const [where, setWhere] = useState(canAddHere && shareId ? 'here' : 'new')
  const [busy, setBusy] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState('')
  // Mark as reviewed: a new slate signed off as soon as it is made, with the reviewer's note.
  const [review, setReview] = useState(false)
  const [reviewNote, setReviewNote] = useState('')
  // What was drawn, when the import left something out: shown before the dialog closes.
  const [done, setDone] = useState(null)
  // A picture or document: the agent's plan first (on unless turned off), what to draw, the plan it
  // answered (with its draft) and the person's answers to its questions.
  const [planFirst, setPlanFirst] = useState(true)
  const [wish, setWish] = useState('')
  const [plan, setPlan] = useState(null)
  const [answers, setAnswers] = useState({})
  const here = where === 'here' && canAddHere && Boolean(shareId)
  // From a picture or document, a Markdown or text file is a document the agent reads.
  const asText = Boolean(picture && file && agentReadsAsText(file.name))
  const byAgent = Boolean(file && (agentReads(file.name) || asText))

  const close = (result) => {
    setFile(null)
    setPasted('')
    setError('')
    setDone(null)
    setPlan(null)
    setAnswers({})
    setWish('')
    setReview(false)
    setReviewNote('')
    onClose(result)
  }

  // Leave the summary: back to the slate it was drawn on, or on to the new slate.
  const finish = () => {
    const { made, drawnHere } = done
    close(drawnHere ? made : undefined)
    if (!drawnHere) navigate(`/canvas/${made.shareId}`)
  }

  const choose = (chosen) => {
    setError('')
    if (!chosen) return
    if (chosen.size > IMPORT_MAX_BYTES) {
      setError('The file is larger than 5 MB.')
      return
    }
    setFile(chosen)
    setPasted('')
    setPlan(null)
    setAnswers({})
  }

  // One import, whichever source: slates.importDiagram for a file or text, miro.importBoard from the Miro row.
  async function run(method, input) {
    setBusy(true)
    setError('')
    try {
      const asked = Meteor.callAsync(method, { ...input, ...(here ? { shareId } : {}) })
      // Drawn into the open slate, the import is one step its person can undo (suggestions save nothing yet).
      const made = await (here && slate ? expectOwnRuns(slate, asked, (answer) => (answer?.outcome === 'suggested' ? null : answer?.revision)) : asked)
      // The agent's plan: shown, nothing drawn yet.
      if (input.planOnly && made?.plan) {
        setPlan(made)
        setAnswers({})
        // What to draw went with this request: the plan already follows it, so building it as planned costs nothing.
        setWish('')
        return
      }
      // Suggested on this slate: the ghosts are on the canvas to keep or discard.
      if (made?.outcome === 'suggested') {
        close()
        return
      }
      // A new slate marked as reviewed is signed off now: the version as imported, naming the file.
      if (!here && review && made.shareId) await Meteor.callAsync('slates.attest', { shareId: made.shareId, note: reviewNote.trim() })
      // Something was left out (an SVG or unreachable picture, loose lines): say so, and what was drawn, before leaving.
      if (made.warnings?.length) {
        setDone({ made, drawnHere: here })
        return
      }
      if (here) {
        close(made)
        return
      }
      close()
      navigate(`/canvas/${made.shareId}`)
    } catch (e) {
      setError(e.reason || e.message || 'The diagram could not be imported.')
    } finally {
      setBusy(false)
    }
  }

  // The person's words for the agent: what to draw, then each answer to its plan's questions.
  const said = () => [wish.trim(), ...(plan?.plan?.questions || []).map((q, i) => (answers[i]?.trim() ? `${q} ${answers[i].trim()}` : '')).filter(Boolean)].filter(Boolean).join('\n').slice(0, 1000)

  async function submit() {
    // The plan kept: drawn from its draft (no request), or changed first by the agent with the person's answers.
    if (plan) return run('slates.importDiagram', { draft: plan.draft, ...(said() && { instructions: said() }) })
    if (file && byAgent) return run('slates.importDiagram', { fileName: file.name, data: base64(await file.arrayBuffer()), ...(asText && { format: 'document' }), ...(planFirst && { planOnly: true }), ...(wish.trim() && { instructions: wish.trim().slice(0, 1000) }) })
    if (file) return run('slates.importDiagram', { fileName: file.name, data: base64(await file.arrayBuffer()) })
    const text = pasted.trim()
    if (!text) return undefined
    if (isExcalidrawLink(text)) {
      setBusy(true)
      try {
        const scene = await excalidrawScene(text)
        return run('slates.importDiagram', { fileName: 'excalidraw.com.excalidraw', data: scene })
      } catch (e) {
        setError(e.reason || e.message)
        setBusy(false)
        return undefined
      }
    }
    return run('slates.importDiagram', { fileName: pastedFileName(text), text })
  }

  const ready = Boolean(file || pasted.trim())
  const goLabel = byAgent
    ? planFirst ? (busy ? 'Reading…' : 'Show the plan') : here ? 'Suggest on this slate' : 'Make the slate'
    : !here && review ? 'Import and sign off' : 'Import'
  const buildLabel = here ? 'Suggest on this slate' : review ? 'Make the slate and sign off' : 'Make the slate'
  return (
    <Dialog open={open} onClose={() => (done ? finish() : close())} maxWidth="sm" fullWidth aria-labelledby="import-diagram-title" data-import-diagram="">
      <DialogTitle id="import-diagram-title" sx={{ pr: 6 }}>
        {picture ? 'Turn a picture or document into a diagram' : 'Import a diagram'}
        <IconButton aria-label="Close" onClick={() => (done ? finish() : close())} sx={{ position: 'absolute', right: 8, top: 8 }}><Close /></IconButton>
      </DialogTitle>
      {done ? (
        <>
          <DialogContent>
            <Stack spacing={2} data-import-summary="">
              <Alert severity="success">{done.made.message}</Alert>
              <Alert severity="info">
                {done.made.warnings.map((warning) => <Typography key={warning} variant="body2" component="p" sx={{ m: 0 }}>{warning}</Typography>)}
              </Alert>
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button variant="contained" data-import-done="" onClick={finish}>{done.drawnHere ? 'Done' : 'Open the slate'}</Button>
          </DialogActions>
        </>
      ) : plan ? (
        <>
          <DialogContent>
            <Stack spacing={2} data-import-plan="">
              <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 600 }}>{plan.plan.title}</Typography>
              {plan.plan.summary && <Typography variant="body2">{plan.plan.summary}</Typography>}
              <Typography variant="body2" color="text.secondary">
                The agent's plan: {plan.plan.notes} {plan.plan.notes === 1 ? 'note' : 'notes'}, {plan.plan.lines} {plan.plan.lines === 1 ? 'line' : 'lines'}{plan.plan.frames ? `, ${plan.plan.frames} ${plan.plan.frames === 1 ? 'frame' : 'frames'}` : ''}. Nothing is drawn until you build it.
              </Typography>
              <Box component="ul" aria-label="What it will draw" sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, listStyle: 'none', p: 0, m: 0 }}>
                {plan.plan.outline.slice(0, 16).map((text, i) => <Box component="li" key={i}><Chip size="small" label={text} /></Box>)}
                {plan.plan.outline.length > 16 && <Box component="li"><Chip size="small" variant="outlined" label={`+${plan.plan.notes - 16} more`} /></Box>}
              </Box>
              {plan.plan.questions.map((question, i) => (
                <TextField key={question} label={question} size="small" value={answers[i] || ''} onChange={(e) => setAnswers({ ...answers, [i]: e.target.value })} inputProps={{ maxLength: 300, 'data-import-answer': '' }} />
              ))}
              <TextField label="Anything to change?" size="small" value={wish} onChange={(e) => setWish(e.target.value)} inputProps={{ maxLength: 500 }}
                helperText={said() ? `The agent changes the plan as you say, then draws it. ${agentCost()}` : 'Build it as planned: no further agent request.'} />
              {!here && review && (
                <TextField label="Review note" required multiline minRows={2} value={reviewNote} onChange={(e) => setReviewNote(e.target.value)} helperText="What you checked, and why this diagram is right." inputProps={{ maxLength: 4000 }} />
              )}
              {error && <Alert severity="error">{error}</Alert>}
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button data-import-discard="" onClick={() => { setPlan(null); setAnswers({}) }}>Discard</Button>
            <Button variant="contained" data-import-build="" disabled={busy || (!here && review && reviewNote.trim().length < 3)} onClick={submit}>{busy ? 'Drawing…' : buildLabel}</Button>
          </DialogActions>
        </>
      ) : (
        <>
          <DialogContent>
            <Stack spacing={2}>
              {picture && (
                <Typography variant="body2" data-import-picture-intro="">
                  Drop a whiteboard photo, a napkin sketch, a screenshot of a diagram, a PDF or a Word document. The agent reads it and draws it as notes and lines you can edit.
                </Typography>
              )}
              {!picture && <Typography variant="body2" color="text.secondary">
                Bring a diagram in as notes, lines and frames you can edit, where its shapes were drawn: {IMPORT_TOOLS.join(', ')}. Pictures come in too, as photo notes. A whiteboard photo, a sketch, a screenshot, a PDF or a Word document is read by the agent.
              </Typography>}
              {!picture && <Box component="ul" aria-label="Diagram tools it reads" data-import-tools="" sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, listStyle: 'none', p: 0, m: 0 }}>
                {IMPORT_TOOLS.filter((tool) => vendorMark(tool)).map((tool) => (
                  <Box component="li" key={tool} title={tool}><VendorLogo vendor={tool} size={28} mark={16} radius="8px" /></Box>
                ))}
              </Box>}
              <Box
                role="button"
                tabIndex={0}
                data-import-drop=""
                onClick={() => picker.current?.click()}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); picker.current?.click() } }}
                onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => { e.preventDefault(); setDragging(false); choose(e.dataTransfer.files?.[0]) }}
                sx={{ border: '2px dashed', borderColor: dragging ? 'primary.main' : 'divider', borderRadius: 2, p: 3, textAlign: 'center', cursor: 'pointer', bgcolor: dragging ? 'action.hover' : 'transparent', '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main' } }}
              >
                <UploadFile color="action" />
                <Typography variant="body2" sx={{ mt: 0.5 }}>{file ? file.name : picture ? 'Drop a picture or document here, or choose one' : 'Drop a file here, or choose one'}</Typography>
                <input ref={picker} hidden type="file" accept={(picture ? [...AGENT_READ_EXTENSIONS, ...AGENT_TEXT_EXTENSIONS] : IMPORT_ACCEPT).join(',')} data-import-file="" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = '' }} />
              </Box>
              {byAgent && (
                <Stack spacing={1} data-import-agent="">
                  <Alert severity="info">The agent reads this {asText || /\.(pdf|docx)$/i.test(file.name) ? 'document' : 'picture'} and draws what it shows. {agentCost()}</Alert>
                  <FormControlLabel control={<PlanSwitch checked={planFirst} onChange={(e) => setPlanFirst(e.target.checked)} inputProps={{ 'data-import-plan-first': '' }} />} label="Plan first: see what it will draw, and answer its questions" />
                  <TextField label="What to draw (optional)" size="small" value={wish} onChange={(e) => setWish(e.target.value)} inputProps={{ maxLength: 500 }} helperText="For example: only the payment steps, or one frame per team." />
                </Stack>
              )}
              {!picture && <TextField
                label="Or paste the diagram's text, or an excalidraw.com link"
                multiline
                minRows={2}
                maxRows={8}
                value={pasted}
                onChange={(e) => { setPasted(e.target.value); setFile(null); setError('') }}
                inputProps={{ 'data-import-paste': '' }}
                helperText="Mermaid, Graphviz, PlantUML, draw.io XML, or an outline (one item per line)."
              />}
              {!picture && <Typography variant="caption" color="text.secondary" component="p" sx={{ m: 0 }}>
                From Lucidchart, export as Visio (.vsdx) to keep where shapes are, or as CSV. Whimsical and FigJam have no diagram export: paste their text as an outline, or drop a screenshot for the agent to read.
              </Typography>}
              {canAddHere && shareId && (
                <RadioGroup row value={where} onChange={(e) => setWhere(e.target.value)} aria-label="Where to draw it">
                  <FormControlLabel value="here" control={<Radio size="small" />} label="Add to this slate" />
                  <FormControlLabel value="new" control={<Radio size="small" />} label="New slate" />
                </RadioGroup>
              )}
              {!here && (
                <FormControlLabel control={<Checkbox checked={review} onChange={(e) => setReview(e.target.checked)} inputProps={{ 'data-import-review': '' }} />} label="Mark as reviewed after the import" />
              )}
              {!here && review && (
                <TextField label="Review note" required multiline minRows={2} value={reviewNote} onChange={(e) => setReviewNote(e.target.value)} helperText="What you checked, and why this diagram is right." inputProps={{ maxLength: 4000 }} />
              )}
              {error && <Alert severity="error">{error}</Alert>}
              {!picture && <EnterpriseSlot name="diagramimport.sources" busy={busy} shareId={shareId} source={source} onImport={(method, input) => run(method, input)} />}
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => close()}>Cancel</Button>
            <Button variant="contained" data-import-go="" disabled={busy || !ready || (!here && review && reviewNote.trim().length < 3)} onClick={submit}>{busy ? 'Importing…' : goLabel}</Button>
          </DialogActions>
        </>
      )}
    </Dialog>
  )
}
