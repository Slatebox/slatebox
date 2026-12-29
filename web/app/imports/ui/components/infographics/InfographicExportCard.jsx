// The Export dialog's infographic card (SlateExport.jsx shows it on an infographic slate only):
//   SVG: the engine's portable SVG of the frame, its open-license theme fonts embedded as subsets
//     the server makes (infographics.fonts), with the title, key message and every number with its
//     source as its accessible description.
//   SVG for design tools: the engine's design-tools SVG (no CSS, filters flattened).
//   PNG 1x, 2x or 4x: drawn from the portable SVG, fonts embedded.
//   PowerPoint (editable): every part a real shape and real text (infographics.export, pptx).
//   Send to Canva: an editable Canva design through the person's Canva connection; "as a graphic":
//     the design-tools SVG in their Canva uploads, one picture. Without Canva connected, the card
//     offers the Integrations page and the file to download.
// Every download is free and adds nothing to the picture.
import React, { useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Link from '@mui/material/Link'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Typography from '@mui/material/Typography'
import { PNG_SCALES, THEME_FONTS } from '../../../api/common/infographics/contract.mjs'
import { missingPicturesWords } from '../../common/exportPictures.mjs'
import { fontsLateWords } from '../../common/slateLetters.mjs'
import useOutsideApps from '../../common/useOutsideApps'
import PhotosComing, { usePhotoWait } from '../../common/PhotosComing.jsx'
import { a11yOf, CANVA_LABELS, EXPORT_LABELS, exportNameOf, exportTitleOf, frameOf, pagesOf, recordOf, unapprovedFacts, usedFontsOf } from './infographic-export.mjs'

const svgText = (out) => (typeof out === 'string' ? out : out?.svg || '')

export default function InfographicExportCard({ slateJSON, shareId, onExport, save, say, hidden = () => '' }) {
  const outsideApps = useOutsideApps()
  const [scale, setScale] = useState(2)
  const [busy, setBusy] = useState('')
  const [canva, setCanva] = useState(null)
  const { waiting, coming } = usePhotoWait()
  const json = slateJSON()
  const record = recordOf(json)
  if (!record) return null
  const frame = frameOf(json)
  const name = exportTitleOf(json, record)
  const pages = pagesOf(json)
  const open = unapprovedFacts(record)

  const run = async (what, fn) => {
    if (busy) return
    setBusy(what)
    try {
      await fn()
    } catch (error) {
      say(error?.canceled ? 'Canceled. No file was made.' : error?.reason || error?.message || 'The export could not be made.')
    } finally {
      setBusy('')
    }
  }
  // The engine draws: svg hands back the SVG text, png a data URL (Canvas.jsx onExport).
  let missing = 0, late = []
  const draw = (type, opts) => new Promise((resolve, reject) => {
    let done = false
    const finish = (value, said) => { if (!done) { done = true; missing = said?.missing || 0; late = said?.late || []; resolve(value) } }
    Promise.resolve(onExport(type, opts, finish)).catch(reject)
  })
  const fonts = async () => {
    // Only the open-license theme fonts are embedded; any other face is named, not carried.
    const used = usedFontsOf(json, frame).filter((f) => Object.hasOwn(THEME_FONTS, f.family))
    if (!used.length) return []
    const made = await Meteor.callAsync('infographics.fonts', { shareId, fonts: used.slice(0, 12).map((f) => ({ ...f, characters: f.characters.slice(0, 4000) })) })
    return made?.fonts || []
  }
  const portable = async () => ({ frame, mode: 'portable', embedFonts: await fonts(), a11y: a11yOf(record) || undefined })

  const downloadSvg = (design) => run(design ? 'svg-design' : 'svg', async () => {
    const svg = svgText(await draw('svg', design ? { frame, mode: 'designTools', wait: waiting() } : await portable()))
    if (!svg) throw new Error('The SVG could not be drawn.')
    save(new TextEncoder().encode(svg), exportNameOf(name, design ? 'svg-design' : 'svg'), 'image/svg+xml')
    say(design ? 'Saved the SVG for design tools.' : 'Saved the SVG.', [fontsLateWords(late), hidden()].filter(Boolean).join(' ') || undefined)
  })
  const downloadPng = () => run('png', async () => {
    const dataUrl = await draw('png', { ...(await portable()), scale, wait: waiting() })
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/png')) throw new Error('The PNG could not be drawn at this size. Try a smaller size.')
    const a = document.createElement('a')
    a.href = dataUrl
    a.download = exportNameOf(name, 'png', scale)
    a.click()
    say(`Saved the PNG (${scale}x).`, [missingPicturesWords(missing), fontsLateWords(late), hidden()].filter(Boolean).join(' ') || undefined)
  })
  const downloadPptx = () => run('pptx', async () => {
    const made = await Meteor.callAsync('infographics.export', { shareId, format: 'pptx' })
    const a = document.createElement('a')
    a.href = made.url
    a.download = made.fileName
    a.click()
    say('Saved the PowerPoint file. Every part is a shape or text you can edit.', made.warnings?.join(' ') || undefined)
  })
  const sendToCanva = (target) => run(`canva-${target}`, async () => {
    const svg = target === 'graphic' ? svgText(await draw('svg', { frame, mode: 'designTools', wait: waiting() })) : undefined
    const sent = await Meteor.callAsync('infographics.sendToCanva', { shareId, target, ...(svg && { svg }) })
    setCanva(sent)
    if (sent.needsConnect) say('Connect Canva on the Integrations page to send it straight there, or download the file and drop it into Canva.')
    else say(target === 'design' ? 'Sent to Canva as a design you can edit.' : 'Sent to your Canva uploads as a graphic.')
  })

  return (
    <Box component="section" aria-labelledby="ig-export-heading" sx={{ border: 1, borderColor: 'divider', borderRadius: 2, p: 2, display: 'grid', gap: 1.5 }}>
      <Typography id="ig-export-heading" variant="subtitle1" component="h3" sx={{ fontWeight: 700 }}>Infographic</Typography>
      <Typography variant="body2" color="text.secondary">{pages > 1 ? `Your ${pages} infographics in one picture` : 'Just the page, at its own size'}{frame ? ` (${Math.round(frame.width)} x ${Math.round(frame.height)})` : ''}.</Typography>
      {open.length > 0 && (
        <Typography variant="body2" color="warning.main">
          {open.length === 1 ? '1 number has' : `${open.length} numbers have`} no source and no OK yet: {open.map((f) => f.display).join(', ')}.
        </Typography>
      )}
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
        <Button variant="outlined" size="small" disabled={Boolean(busy)} onClick={() => downloadSvg(false)}>{EXPORT_LABELS.svg}</Button>
        <Button variant="outlined" size="small" disabled={Boolean(busy)} onClick={() => downloadSvg(true)}>{EXPORT_LABELS['svg-design']}</Button>
        <Button variant="outlined" size="small" disabled={Boolean(busy)} onClick={downloadPptx}>{EXPORT_LABELS.pptx}</Button>
      </Box>
      <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
        <ToggleButtonGroup size="small" exclusive value={scale} onChange={(_, s) => s && setScale(s)} aria-label="PNG size">
          {PNG_SCALES.map((s) => <ToggleButton key={s} value={s}>{s}x</ToggleButton>)}
        </ToggleButtonGroup>
        <Button variant="outlined" size="small" disabled={Boolean(busy)} onClick={downloadPng}>{EXPORT_LABELS.png}</Button>
      </Box>
      {outsideApps && (
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          <Button variant="contained" size="small" disabled={Boolean(busy)} onClick={() => sendToCanva('design')}>{CANVA_LABELS.design}</Button>
          <Button variant="text" size="small" disabled={Boolean(busy)} onClick={() => sendToCanva('graphic')}>{CANVA_LABELS.graphic}</Button>
        </Box>
      )}
      {busy && <Typography variant="caption" color="text.secondary" role="status">Working on it…</Typography>}
      {busy && <PhotosComing {...coming} />}
      {canva && (
        <Typography variant="body2" role="status">
          {canva.url && <><Link href={canva.url} target="_blank" rel="noopener noreferrer">Open in Canva</Link>{' · '}</>}
          {canva.needsConnect && <><Link href="/integrations">Connect Canva</Link>{' · '}</>}
          <Link href={canva.download.url} download={canva.download.fileName}>Download {canva.target === 'design' ? 'the PowerPoint file' : 'the SVG'}</Link>
        </Typography>
      )}
    </Box>
  )
}
