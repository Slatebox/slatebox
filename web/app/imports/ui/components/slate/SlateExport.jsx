// The slate's export panel: Mermaid, PNG (1x, 2x or 4x), SVG and PDF downloads (the slate on one
// page or tiled, on Letter or A4, and the presentation a page per step: slatePdf.js), the
// presentation as a PowerPoint file with the presenter's speaker notes, and cloud
// links where the host has an image store. Every download is free and adds nothing to the picture.
// The slate also downloads as a draw.io or Excalidraw file (api/common/diagram-export), the formats
// Slatebox imports, written here in the browser from the slate as it is.
// Google Drive and Docs are the Google integration's (enterprise code, free): the
// slate.export.google slot, empty where enterprise code does not run.
import React, { useState } from 'react'
import { Meteor } from 'meteor/meteor'
import PropTypes from 'prop-types'
import Grid from '@mui/material/Grid2'
import Button from '@mui/material/Button/Button'
import { useAtomValue, useAtom, useSetAtom } from 'jotai'
import Tooltip from '@mui/material/Tooltip'
import IconButton from '@mui/material/IconButton'
import FileCopyIcon from '@mui/icons-material/FileCopy'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Typography from '@mui/material/Typography'
import CONSTANTS from '../../../api/common/constants'
import { currentSlate, globalMessage, mermaidDialog, slateOutputOpen } from '../../jotai/atoms'
import EnterpriseSlot from '../../common/EnterpriseSlot'
import noteDownload from '../../../api/client/noteDownload'
import { exportFileName, SMALLER_TILES_NOTE } from '../../../api/common/export-layout.mjs'
import { contentBounds, deckPdfBytes, deckPptxBytes, drawableScale, drawnDataUrl, presentationSteps, saveFile, slatePdfBytes } from './slatePdf'
import { slateToDiagram } from '../../../api/common/diagram-export/index.mjs'
import { PPTX_MIME } from '../../../api/common/export-pptx.mjs'

// A cloud link stores the image in the hosted service's S3 bucket. A
// self-hosted instance offers it only when its operator configured one.
const cloudLinks = Meteor.settings.public.env !== 'selfhost' || Meteor.settings.public.cloudLinks === true

// Letter where people print on it (the US, Canada, Mexico), A4 everywhere else.
const defaultPaper = () => (/-(US|CA|MX)$/i.test(globalThis.navigator?.language || 'en-US') ? 'letter' : 'a4')

function Choice({ label, value, onChange, options }) {
  return <ToggleButtonGroup size="small" exclusive fullWidth value={value} aria-label={label}
    onChange={(_, next) => next !== null && onChange(next)}>
    {options.map(([id, text]) => <ToggleButton key={id} value={id}>{text}</ToggleButton>)}
  </ToggleButtonGroup>
}
Choice.propTypes = { label: PropTypes.string.isRequired, value: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired, onChange: PropTypes.func.isRequired, options: PropTypes.array.isRequired }

// The size word a PNG's file name and message carry: the scale drawn, not the one asked.
const scaleWord = (s) => (Number.isInteger(s) ? `${s}x` : 'a smaller size')

export default function SlateExport({ onExport, slate: canvasSlate }) {
  const slate = useAtomValue(currentSlate)
  const [pngScale, setPngScale] = useState(2)
  const [layout, setLayout] = useState('fit')
  const [paper, setPaper] = useState(defaultPaper)
  // While a download is being made, every download waits (and says how far it is).
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const [message, setMessage] = useAtom(globalMessage)
  const openMermaid = useSetAtom(mermaidDialog)
  const setSlateOutput = useSetAtom(slateOutputOpen)
  function msg(msg, line2) {
    setMessage({
      visible: true,
      text: msg,
      line2,
      severity: 'info',
      autoHide: 5000,
    })
  }

  const engine = () => canvasSlate?.v2 ?? canvasSlate
  // The slate as saved ({ options, nodes }): the engine hands it back as JSON text.
  const slateJSONOf = (e) => {
    const json = e?.exportJSON?.()
    return typeof json === 'string' ? JSON.parse(json) : json ?? null
  }
  const fileName = (ext, suffix) => exportFileName(slate?.options?.name, slate?.shareId, ext, suffix)

  // A PDF made here, in the browser: the slate (fitted or tiled), or its presentation.
  const downloadPdf = async (kind) => {
    if (busy || !engine()) return
    setBusy(true)
    setProgress('Making the PDF…')
    const onPage = (n, total) => setProgress(`Making page ${n} of ${total}…`)
    try {
      const title = slate?.options?.name || 'Slate'
      const made = kind === 'deck'
        ? await deckPdfBytes(engine(), await presentationSteps({ shareId: slate?.shareId, slateJSON: slateJSONOf(engine()), call: (...args) => Meteor.callAsync(...args) }), { title, onPage })
        : await slatePdfBytes(engine(), { layout, paper, title, onPage })
      saveFile(made.bytes, fileName('pdf', kind === 'deck' ? 'presentation' : ''), 'application/pdf')
      noteDownload(slate?.shareId, 'pdf')
      const saved = made.pages === 1 ? 'Saved the PDF (1 page).' : `Saved the PDF (${made.pages} pages).`
      if (made.trueSize === false) msg(SMALLER_TILES_NOTE, saved)
      else msg(saved)
    } catch (error) {
      msg(error?.message || 'The PDF could not be made.')
    } finally {
      setBusy(false)
      setProgress('')
    }
  }

  // A draw.io or Excalidraw file of the slate as it is now, saved at once (plain text, no drawing).
  const downloadDiagram = (format) => {
    if (busy || !engine()) return
    try {
      const out = slateToDiagram({ ...slateJSONOf(engine()), shareId: slate?.shareId }, format)
      saveFile(new TextEncoder().encode(out.content), fileName(out.extension), out.mimeType)
      noteDownload(slate?.shareId, format)
      if (out.warnings.length) msg(`Saved the ${format === 'drawio' ? 'draw.io' : 'Excalidraw'} file.`, out.warnings.join(' '))
      else msg(`Saved the ${format === 'drawio' ? 'draw.io' : 'Excalidraw'} file.`)
    } catch (error) {
      msg(error?.code === 'diagram_empty' ? 'Add a note first: there is nothing to save as a diagram yet.' : 'The file could not be made.')
    }
  }

  // The presentation as a PowerPoint file: a slide per step, the speaker notes on its notes pages.
  const downloadPptx = async () => {
    if (busy || !engine()) return
    setBusy(true)
    setProgress('Making the PowerPoint file…')
    const onPage = (n, total) => setProgress(`Making slide ${n} of ${total}…`)
    try {
      const steps = await presentationSteps({ shareId: slate?.shareId, slateJSON: slateJSONOf(engine()), call: (...args) => Meteor.callAsync(...args) })
      const made = await deckPptxBytes(engine(), steps, { title: slate?.options?.name || 'Presentation', onPage })
      saveFile(made.bytes, fileName('pptx', 'presentation'), PPTX_MIME)
      noteDownload(slate?.shareId, 'pptx')
      msg(made.pages === 1 ? 'Saved the PowerPoint file (1 slide).' : `Saved the PowerPoint file (${made.pages} slides).`)
    } catch (error) {
      msg(error?.message || 'The PowerPoint file could not be made.')
    } finally {
      setBusy(false)
      setProgress('')
    }
  }

  const handlePngSelection = async (index) => {
    switch (index) {
      case 1: {
        msg(`Retrieving Slate PNG cloud link...one moment.`)
        onExport('png', { base64: true }, async (base64) => {
          const urlDetails = await Meteor.callAsync(
            CONSTANTS.methods.utils.getCloudLink,
            slate.options.id,
            base64
          )
          navigator.clipboard.writeText(urlDetails.slateImageUrl)
          msg(
            `Slatebox cloud link copied to clipboard!`,
            urlDetails.slateImageUrl
          )
        })
        break
      }
      case 0:
      default: {
        // The picture comes back as a data URL; save it under the slate's name and the size drawn. A
        // scale too large for the browser to draw this slate at is brought down to one it can, and said.
        if (busy) return
        const bounds = engine() ? contentBounds(engine()) : null
        const scale = drawableScale(bounds, pngScale)
        setBusy(true)
        setProgress('Making the PNG…')
        let done = false
        const finish = () => {
          if (done) return false
          done = true
          setBusy(false)
          setProgress('')
          return true
        }
        const failed = () => finish() && msg('The PNG could not be made.')
        try {
          Promise.resolve(onExport('png', { scale }, (dataUrl) => {
            finish()
            if (!drawnDataUrl(dataUrl)) {
              msg('The PNG could not be drawn at this size. Try a smaller size.')
              return
            }
            const dl = document.createElement('a')
            dl.href = dataUrl
            dl.download = fileName('png', Number.isInteger(scale) && scale > 1 ? `${scale}x` : '')
            dl.click()
            noteDownload(slate?.shareId, 'png')
            if (scale < pngScale) msg(`This slate is too large for ${pngScale}x here. Saved it at ${scaleWord(scale)}.`)
          })).then(failed, failed)
        } catch {
          failed()
        }
        break
      }
    }
  }

  const handleSvgSelection = async (index) => {
    switch (index) {
      case 1: {
        msg(`Retrieving Slate SVG cloud...one moment.`)
        onExport('svg', {}, async (opts) => {
          const urlDetails = await Meteor.callAsync(
            CONSTANTS.methods.utils.getCloudLink,
            slate.options.id,
            opts.svg,
            true
          )
          navigator.clipboard.writeText(urlDetails.slateImageUrl)
          msg(
            `Slatebox cloud link copied to clipboard!`,
            urlDetails.slateImageUrl
          )
        })
        break
      }
      case 0:
      default: {
        if (busy) return
        onExport('svg', {}, (opts) => {
          const svgBlob = new Blob([opts.svg], {
            type: 'image/svg+xml;charset=utf-8',
          })
          const svgUrl = URL.createObjectURL(svgBlob)
          const dl = document.createElement('a')
          dl.href = svgUrl
          dl.download = fileName('svg')
          dl.click()
          noteDownload(slate?.shareId, 'svg')
        })
        break
      }
    }
  }

  return (
    <Grid
      container
      alignItems="flex-start"
      justifyContent="space-between"
      spacing={2}
      aria-busy={busy}
      data-export-panel=""
    >
      <Grid size={12}>
        <Button
          variant="contained"
          color="secondary"
          fullWidth
          onClick={() => {
            setSlateOutput(null)
            openMermaid('export')
          }}
        >
          Mermaid: export or import
        </Button>
      </Grid>
      <Grid size={12}>
        <Typography variant="caption" component="div">PNG size</Typography>
        <Choice label="PNG size" value={pngScale} onChange={setPngScale} options={[[1, '1x'], [2, '2x'], [4, '4x']]} />
      </Grid>
      {cloudLinks && <Grid size={2}>
        <Tooltip title="Copy PNG Slatebox Cloud Link">
          <IconButton
            aria-label="copy png slatebox cloud link"
            onClick={() => {
              handlePngSelection(1)
            }}
            id="sbCreatePNGCloudLink"
            edge="end"
            disabled={busy}
          >
            <FileCopyIcon />
          </IconButton>
        </Tooltip>
      </Grid>}
      <Grid size={cloudLinks ? 10 : 12}>
        <Button
          variant="outlined"
          color="secondary"
          fullWidth
          disabled={busy}
          data-export-png=""
          onClick={(e) => handlePngSelection(0)}
        >
          Download PNG
        </Button>
      </Grid>
      {cloudLinks && <Grid size={2}>
        <Tooltip title="Copy SVG Slatebox Cloud Link">
          <IconButton
            aria-label="copy svg slatebox cloud link"
            onClick={() => {
              handleSvgSelection(1)
            }}
            edge="end"
            disabled={busy}
          >
            <FileCopyIcon />
          </IconButton>
        </Tooltip>
      </Grid>}
      <Grid size={cloudLinks ? 10 : 12}>
        <Button
          variant="outlined"
          color="secondary"
          fullWidth
          disabled={busy}
          data-export-svg=""
          onClick={(e) => handleSvgSelection(0)}
        >
          Download SVG
        </Button>
      </Grid>
      <Grid size={12}>
        <Typography variant="caption" component="div">PDF</Typography>
        <Choice label="PDF pages" value={layout} onChange={setLayout} options={[['fit', 'One page'], ['tiled', 'Tiled, true size']]} />
      </Grid>
      <Grid size={12}>
        <Typography variant="caption" component="div">Paper</Typography>
        <Choice label="Paper" value={paper} onChange={setPaper} options={[['letter', 'Letter'], ['a4', 'A4']]} />
      </Grid>
      <Grid size={12}>
        <Button variant="outlined" color="secondary" fullWidth disabled={busy} data-export-pdf="" onClick={() => downloadPdf('slate')}>
          Download PDF
        </Button>
      </Grid>
      <Grid size={12}>
        <Button variant="outlined" color="secondary" fullWidth disabled={busy} data-export-deck-pdf="" onClick={() => downloadPdf('deck')}>
          Download presentation PDF
        </Button>
      </Grid>
      <Grid size={12}>
        <Button variant="outlined" color="secondary" fullWidth disabled={busy} data-export-deck-pptx="" onClick={downloadPptx}>
          Download presentation PowerPoint
        </Button>
      </Grid>
      <Grid size={12}>
        <Typography variant="caption" component="div">Open in another tool</Typography>
      </Grid>
      <Grid size={6}>
        <Button variant="outlined" color="secondary" fullWidth disabled={busy} data-export-drawio="" onClick={() => downloadDiagram('drawio')}>
          draw.io file
        </Button>
      </Grid>
      <Grid size={6}>
        <Button variant="outlined" color="secondary" fullWidth disabled={busy} data-export-excalidraw="" onClick={() => downloadDiagram('excalidraw')}>
          Excalidraw file
        </Button>
      </Grid>
      <Grid size={12}>
        <Typography variant="body2" role="status" aria-live="polite" data-export-progress="">{progress}</Typography>
      </Grid>
      <EnterpriseSlot name="slate.export.google" onExport={onExport} />
    </Grid>
  )
}

SlateExport.propTypes = {
  onExport: PropTypes.func.isRequired,
  slate: PropTypes.object,
}
