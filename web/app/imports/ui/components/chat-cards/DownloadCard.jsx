// Ask Slatebox's Download card ("download as PDF", "export as PNG", "a PowerPoint I can edit"): the Export
// dialog's built-in files as format chips and one Download button. A PDF, a PNG, an SVG and the presentation's
// slides are drawn here from the open slate, as the Export dialog draws them, so they hold the same (drawnDownload.js).
// The rest, and all of them for a guest or with no slate open, are made by the registry action an outside agent's
// export_slate / export_presentation runs (exports.slate, exports.presentation; slates.editablePowerPoint for editable
// notes), which keeps the file for 15 minutes under a download address and says what it left out (warnings). What was
// asked for and the file cannot be (an editable PDF) is said beside the button. Mermaid also offers Copy (the text
// itself, slates.exportMermaid), and the design SVG offers Copy for design tools. Every download is free and adds nothing.
// A guest is asked to save their work for a file the server makes, as Export in the slate menu asks. Once they have,
// the download runs; it does not when they went on as a guest and save some other time.
import React, { useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useAtomValue } from 'jotai'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import FormControlLabel from '@mui/material/FormControlLabel'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Typography from '@mui/material/Typography'
import CircularProgress from '@mui/material/CircularProgress'
import ExportCard from '../slate/ExportCard.jsx'
import GuestSaveTurn, { useRerunWhenSaved } from '../GuestSaveTurn'
import { currentSlate, registrationDetails } from '../../jotai/atoms'
import PhotosComing, { usePhotoWait } from '../../common/PhotosComing.jsx'
import { copyTextLater } from '../../common/copyTextLater.mjs'
import { comesIn, DOWNLOAD_FORMATS, downloadCall, drawnHere, unmetKinds } from '../../../api/common/chat-intents/export.mjs'
import { markOwnUse } from '../../common/ownChange.mjs'
import { copyText, errorWords } from './card-calls.js'

// The two kinds a PowerPoint and an SVG come in, as the Export dialog names them: [not editable, editable].
const TWO_KINDS = { pptx: ['Presentation slides', 'Editable notes'], svg: ['For the web', 'For design tools'] }
// What each SVG is for, as the Export dialog says it.
const SVG_ABOUT = ['Fonts are in the file, photos are links.', 'Photos are in the file. The one to open in other tools.']
// The one for the web when the server makes it.
const SERVER_SVG = 'Words are drawn as shapes, photos are left out.'
const NO_DECK = 'This slate has no presentation yet. Press Present to make one, then download it. Or choose Editable notes.'
const GUEST = 'Save your work to download this. Your slate comes with you.'
// The last download refused to a guest, of every card in the chat: the one that runs once they have saved.
let lastRefused = null
// Still a guest this long after the dialog closed: they went on as one. (It closes on saving too, sometimes a moment before the account is known.)
const WENT_ON_MS = 5000
const EDITABLE_PPTX = ['Lines are not attached to their notes.', 'Fonts you don\'t have are swapped.']
const engineNow = () => globalThis.window?.slate?.v2 ?? globalThis.window?.slate ?? null
/** What the slate open here is drawn as for this choice, or null for a file the server makes. */
const drawnFor = (format, shareId, kinds) => downloadCall(format, shareId, kinds)?.draw ?? (engineNow() && Meteor.user()?.isAnonymous === false ? drawnHere(format, kinds) : null)
// Each choice its own chip: joined ones look broken where they wrap onto a second line.
const chips = { flexWrap: 'wrap', gap: 0.5, '& .MuiToggleButtonGroup-grouped': { m: 0, px: 1, py: 0.25, border: 1, borderColor: 'divider', borderRadius: 1, textTransform: 'none' } }

/** What a design on this slate still holds in place of something: said with the file, never asked. */
async function unfinishedHere() {
  const slate = window.slate
  if (!slate) return ''
  try {
    const [{ readPages }, { unfinishedOn, unfinishedSeen, unfinishedWords }] = await Promise.all([import('../../../api/common/design/pages.mjs'), import('../../../api/common/design/unfinished.mjs')])
    const pages = readPages(((slate.v2 ?? slate).getAllNodes?.() ?? []).map(({ options }) => ({ options }))).filter(({ real }) => real), left = unfinishedOn(pages)
    return left ? `${unfinishedWords(left, { alone: pages.length < 2 })} ${unfinishedSeen(left, 'file')}` : ''
  } catch { return '' }
}
/** What was made, with that. A file of some notes only says nothing of the rest of the slate. */
const withUnfinished = async (made, format, kinds) => (made?.fileName && !(kinds.selected && comesIn(format, 'selected')) ? { ...made, unfinished: await unfinishedHere() } : made)

export default function DownloadCard({ shareId, format: first = null, asked = null }) {
  const slate = useAtomValue(currentSlate)
  const [format, setFormat] = useState(first || 'pdf')
  const [kinds, setKinds] = useState(() => ({ editable: Boolean(asked?.editable), clear: Boolean(asked?.clear), selected: Boolean(asked?.selected), paper: asked?.paper || null, whole: asked?.whole === true }))
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(null) // { fileName, url?, notes?, unfinished? } | { copied: words, notes? } | { said: words }
  const [error, setError] = useState('')
  const [guest, setGuest] = useState(null) // refused to a guest: { again, wanted }, what runs once they have saved, if they still want it
  const { waiting, coming } = usePhotoWait()
  const label = DOWNLOAD_FORMATS.find((f) => f.id === format)?.label || format
  const reset = () => { setDone(null); setError(''); setGuest(null) }
  const asking = useAtomValue(registrationDetails)?.registrationOpen === true
  const wasAsking = useRef(asking)
  useEffect(() => {
    const closed = wasAsking.current && !asking
    wasAsking.current = asking
    if (!guest || !closed) return undefined
    const timer = setTimeout(() => { guest.wanted = false }, WENT_ON_MS)
    return () => clearTimeout(timer)
  }, [asking, guest])
  useRerunWhenSaved(guest, (refused) => (refused.again && refused.wanted && refused === lastRefused ? refused.again() : reset()))
  const pick = (more) => { setKinds((now) => ({ ...now, ...more })); reset() }

  const run = (work, words = null, repeats = false) => async function go() {
    setBusy(true); reset()
    try {
      setDone(await work())
    } catch (e) {
      // (a copy needs a press of its own: nothing is put on the clipboard later)
      if (e?.canceled) setDone({ said: 'Canceled.' })
      else if (e?.error === 'registration_required') {
        lastRefused = { again: repeats ? go : null, wanted: true }
        setGuest(lastRefused)
      } else setError(errorWords(e, words))
    }
    setBusy(false)
  }
  const download = run(async () => {
    const draw = drawnFor(format, shareId, kinds)
    if (draw) {
      const { default: drawnDownload } = await import('./drawnDownload.js')
      return withUnfinished(await drawnDownload(draw, { engine: engineNow(), shareId, name: slate?.options?.name, wait: waiting() }), format, kinds)
    }
    const call = downloadCall(format, shareId, kinds)
    const file = await Meteor.callAsync(call.action, call.input)
    // The file's own address (15 minutes, no token): saved by the browser where it saves downloads.
    const a = document.createElement('a')
    a.href = file.url
    a.download = file.fileName || ''
    a.rel = 'noopener'
    document.body.appendChild(a)
    a.click()
    a.remove()
    markOwnUse(shareId)
    const editable = format === 'pptx' && kinds.editable
    return withUnfinished({ fileName: file.fileName, url: file.url, notes: [...(editable ? EDITABLE_PPTX : []), ...(file.warnings || [])] }, format, kinds)
  }, format === 'pptx' && !kinds.editable ? NO_DECK : null, true)
  const copyMermaid = run(async () => {
    const out = await Meteor.callAsync('slates.exportMermaid', { shareId })
    await copyText(out.mermaid)
    return { copied: 'Copied the Mermaid.' }
  })
  // The copy starts inside the click; the drawing is handed over when it is ready (copyTextLater.mjs).
  const copyDesign = run(async () => {
    const wait = waiting()
    const drawn = Promise.all([import('../../common/designSvg.mjs'), import('./drawnDownload.js')])
      .then(([{ designSvg }, { selectedNotes }]) => designSvg(engineNow(), { wait, ...(kinds.selected && { nodes: selectedNotes(engineNow()) }) }))
    await copyTextLater(drawn.then(({ svg }) => svg))
    return { copied: 'Copied as SVG.', notes: (await drawn).notes }
  })

  return (
    <Box data-chat-card="download" data-format={format} sx={{ maxWidth: 400, overflowWrap: 'break-word' }}>
      <ExportCard title="Download" description="A file of this slate, free. Nothing is added to it.">
        <ToggleButtonGroup size="small" exclusive value={format} aria-label="Format" onChange={(_, next) => next && (setFormat(next), reset())} sx={chips}>
          {DOWNLOAD_FORMATS.map((f) => <ToggleButton key={f.id} value={f.id} data-download-format={f.id}>{f.label}</ToggleButton>)}
        </ToggleButtonGroup>
        {TWO_KINDS[format] && (
          <ToggleButtonGroup size="small" exclusive value={kinds.editable} aria-label={`${label} kind`} onChange={(_, next) => next !== null && pick({ editable: next })} sx={chips}>
            {TWO_KINDS[format].map((name, i) => <ToggleButton key={name} value={i === 1} data-download-kind={i === 1 ? 'editable' : 'plain'}>{name}</ToggleButton>)}
          </ToggleButtonGroup>
        )}
        {format === 'svg' && <Typography variant="body2" color="text.secondary" data-download-about="">{drawnFor(format, shareId, kinds) ? SVG_ABOUT[kinds.editable ? 1 : 0] : SERVER_SVG}</Typography>}
        {comesIn(format, 'selected') && (
          <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 2 }}>
            {[['clear', 'Clear background'], ['selected', 'Selected notes only']].filter(([key]) => comesIn(format, key)).map(([key, name]) => (
              <FormControlLabel key={key} label={name} sx={{ mr: 0, '& .MuiFormControlLabel-label': { fontSize: '0.875rem' } }}
                control={<Checkbox size="small" checked={kinds[key]} onChange={(_, next) => pick({ [key]: next })} sx={{ py: 0.25 }} slotProps={{ input: { 'data-download-png': key } }} />} />
            ))}
          </Box>
        )}
        {format === 'pdf' && kinds.paper && <Typography variant="body2" color="text.secondary" data-download-paper={kinds.paper}>On {kinds.paper.includes('x') ? `${kinds.paper.replace('x', ' x ')} in` : kinds.paper.toUpperCase()} paper.</Typography>}
        {unmetKinds(format, kinds).map((words) => <Typography key={words} variant="body2" color="text.secondary" data-download-unmet="">{words}</Typography>)}
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
          <Button variant="contained" size="small" disabled={busy} onClick={download} data-download-go="">{busy ? <CircularProgress size={16} color="inherit" /> : `Download ${label}`}</Button>
          {format === 'mermaid' && <Button size="small" variant="outlined" disabled={busy} onClick={copyMermaid} data-download-copy="">Copy</Button>}
          {format === 'svg' && kinds.editable && <Button size="small" variant="outlined" disabled={busy} onClick={copyDesign} data-download-copy-design="">Copy for design tools</Button>}
        </Box>
        {busy && <PhotosComing {...coming} />}
        {done?.said && <Typography variant="body2" role="status" data-download-said="">{done.said}</Typography>}
        {done?.fileName && (
          <Typography variant="body2" role="status" data-download-done="">
            Downloaded {done.fileName}.{done.url && <> <a href={done.url} target="_blank" rel="noopener noreferrer">Open it again</a> (for 15 minutes).</>}{done.unfinished && <><br />{done.unfinished}</>}
          </Typography>
        )}
        {done?.copied && <Typography variant="body2" role="status" data-download-copied="">{done.copied}</Typography>}
        {done?.notes?.length > 0 && (
          <Box component="ul" sx={{ m: 0, pl: 2.25 }} data-download-notes="">
            {done.notes.map((note) => <Typography key={note} component="li" variant="body2" color="text.secondary">{note}</Typography>)}
          </Box>
        )}
        {guest && <GuestSaveTurn reason={GUEST} onSave={() => { guest.wanted = true }} />}
        {error && <Typography variant="body2" role="alert" color="error.main">{error}</Typography>}
      </ExportCard>
    </Box>
  )
}
