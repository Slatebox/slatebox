// The slate's Export dialog: every way out of Slatebox, in two lists (ExportCards.jsx), side by side on
// a wide screen and one above the other on a phone. Every download is free and adds nothing to the picture.
//   Download, one row per kind of file, each with one Download button:
//     PNG at 1x, 2x or 4x; SVG. Each with a hosted link (Copy link, in the row's More menu) where the
//     host has an image store.
//     PDF: the slate on one page or tiled at true size, on Letter or A4 (slatePdf.js); its More menu has
//     the presentation PDF, one page per slide of the slate's presentation.
//     PowerPoint: one slide per step of the slate's presentation, each the frame the presenter's camera
//     comes to rest on (presentations/presentationCamera.mjs), with the speaker notes on its notes page.
//     Without a presentation its Download waits and the row says how to make one.
//     Diagram tools: a draw.io or Excalidraw file (api/common/diagram-export), the formats Slatebox
//     imports, written here in the browser from the slate as it is, and Mermaid text.
//     The options (PNG size, PDF pages and paper) sit behind Options, remembered here (exportOptions.mjs).
//   Send to: the agents the person connected that keep a copy of the slate (Agent places, enterprise code,
//     free): the place.export.saveTo slot, one row per tool, empty where enterprise code does not run or
//     nothing is connected. The app names no vendor; the entries, their words and logos come from the server.
//   3D and fabrication (where 3D is turned on): STEP, DXF, SVG at true size, 3MF, STL, GLB, USDZ and OBJ
//     (solid/SolidExport.jsx).
//   Infographic (an infographic slate only): its page as SVG, SVG for design tools, PNG, an
//   editable PowerPoint file, and a send to a design tool (infographics/InfographicExportCard.jsx).
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useAtomValue, useAtom, useSetAtom } from 'jotai'
import CONSTANTS from '../../../api/common/constants'
import { currentSlate, globalMessage, mermaidDialog, slateOutputOpen } from '../../jotai/atoms'
import EnterpriseSlot from '../../common/EnterpriseSlot'
import noteDownload from '../../../api/client/noteDownload'
import { exportFileName, SMALLER_TILES_NOTE } from '../../../api/common/export-layout.mjs'
import { missingPicturesWords, slatePictures, withPictures } from '../../common/slatePicture.mjs'
import { hiddenWords, withoutHidden } from '../../common/hiddenNotes.mjs'
import { contentBounds, deckPdfBytes, deckPptxBytes, drawableScale, drawnDataUrl, PNG_MAIL_BYTES, presentationSteps, saveFile, slatePdfBytes, smallerPngWords } from './slatePdf'
import { slateToDiagram } from '../../../api/common/diagram-export/index.mjs'
import { PPTX_MIME } from '../../../api/common/export-pptx.mjs'
import ExportCards from './ExportCards.jsx'
import { placeDrawer } from './placeDraw'
import { readExportOptions, writeExportOptions } from './exportOptions.mjs'
import SolidExport from '../solid/LazySolidExport.jsx'
import { solidsHere } from '../../../api/common/solids/flag.mjs'
import InfographicExportCard from '../infographics/LazyInfographicExportCard.jsx'
import { infographicsHere } from '../../../api/common/infographics/flag.mjs'

// A hosted link stores the image in the hosted service's S3 bucket (anyone with the link opens it).
// A self-hosted instance offers it only when its operator configured one.
const cloudLinks = Meteor.settings.public.env !== 'selfhost' || Meteor.settings.public.cloudLinks === true

// Letter where people print on it (the US, Canada, Mexico), A4 everywhere else.
const defaultPaper = () => (/-(US|CA|MX)$/i.test(globalThis.navigator?.language || 'en-US') ? 'letter' : 'a4')

// The size word a PNG's file name and message carry: the scale drawn, not the one asked.
const scaleWord = (s) => (Number.isInteger(s) ? `${s}x` : 'a smaller size')

export default function SlateExport({ onExport, slate: canvasSlate, editable = true }) {
  const slate = useAtomValue(currentSlate)
  // The options start as the person left them in this browser (else 2x, one page, the locale's paper).
  const [options, setOptions] = useState(() => readExportOptions(globalThis.localStorage, defaultPaper()))
  const { pngScale, layout, paper } = options
  const setOption = (key) => (value) => setOptions((now) => {
    const next = { ...now, [key]: value }
    writeExportOptions(globalThis.localStorage, next)
    return next
  })
  const setPngScale = setOption('pngScale')
  const setLayout = setOption('layout')
  const setPaper = setOption('paper')
  // While a download is being made, every download waits (and says how far it is).
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const [message, setMessage] = useAtom(globalMessage)
  const openMermaid = useSetAtom(mermaidDialog)
  const setSlateOutput = useSetAtom(slateOutputOpen)
  // The slate's presentation, looked up as the dialog opens: null while looking, else its steps
  // (empty when the slate has none). The PowerPoint row and the PDF row's More menu follow it.
  const [deck, setDeck] = useState(null)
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
  // What a saved file does not show: photos that could not be read, and notes a board still hides.
  const notShown = (missing) => [missingPicturesWords(missing), hiddenWords(engine())].filter(Boolean).join(' ')
  // The slate as saved ({ options, nodes }): the engine hands it back as JSON text.
  const slateJSONOf = (e) => {
    const json = e?.exportJSON?.()
    return typeof json === 'string' ? JSON.parse(json) : json ?? null
  }
  const fileName = (ext, suffix) => exportFileName(slate?.options?.name, slate?.shareId, ext, suffix)
  const stepsNow = () => presentationSteps({ shareId: slate?.shareId, slateJSON: slateJSONOf(engine()), call: (...args) => Meteor.callAsync(...args) })

  useEffect(() => {
    let live = true
    if (!slate?.shareId || !engine()) {
      setDeck([])
      return undefined
    }
    stepsNow().then((steps) => live && setDeck(steps), () => live && setDeck([]))
    return () => { live = false }
    // Looked up once per slate the dialog opens on (the engine and the lookup are the same for it).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slate?.shareId])

  // A PDF made here, in the browser: the slate (fitted or tiled), or its presentation.
  const downloadPdf = async (kind) => {
    if (busy || !engine()) return
    setBusy(true)
    setProgress('Making the PDF…')
    const onPage = (n, total) => setProgress(`Making page ${n} of ${total}…`)
    try {
      const title = slate?.options?.name || 'Slate'
      const made = kind === 'deck'
        ? await deckPdfBytes(engine(), await stepsNow(), { title, onPage })
        : await slatePdfBytes(engine(), { layout, paper, title, onPage })
      saveFile(made.bytes, fileName('pdf', kind === 'deck' ? 'presentation' : ''), 'application/pdf')
      noteDownload(slate?.shareId, 'pdf')
      const saved = made.pages === 1 ? 'Saved the PDF (1 page).' : `Saved the PDF (${made.pages} pages).`
      const gray = notShown(made.missing)
      if (made.trueSize === false) msg(SMALLER_TILES_NOTE, `${saved} ${gray}`.trim())
      else msg(saved, gray)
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
      const out = slateToDiagram({ ...withoutHidden(slateJSONOf(engine()), engine()), shareId: slate?.shareId }, format)
      saveFile(new TextEncoder().encode(out.content), fileName(out.extension), out.mimeType)
      noteDownload(slate?.shareId, format)
      const said = [...out.warnings, notShown()].join(' ').trim()
      if (said) msg(`Saved the ${format === 'drawio' ? 'draw.io' : 'Excalidraw'} file.`, said)
      else msg(`Saved the ${format === 'drawio' ? 'draw.io' : 'Excalidraw'} file.`)
    } catch (error) {
      msg(error?.code === 'diagram_empty' ? 'Add a note first: there is nothing to save as a diagram yet.' : 'The file could not be made.')
    }
  }

  // The presentation as a PowerPoint file: a slide per step, each the frame the presenter's camera
  // comes to rest on, the speaker notes on its notes pages.
  const downloadPptx = async () => {
    if (busy || !engine()) return
    setBusy(true)
    setProgress('Making the PowerPoint file…')
    const onPage = (n, total) => setProgress(`Making slide ${n} of ${total}…`)
    try {
      const made = await deckPptxBytes(engine(), await stepsNow(), { title: slate?.options?.name || 'Presentation', onPage })
      saveFile(made.bytes, fileName('pptx', 'presentation'), PPTX_MIME)
      noteDownload(slate?.shareId, 'pptx')
      msg(made.pages === 1 ? 'Saved the PowerPoint file (1 slide).' : `Saved the PowerPoint file (${made.pages} slides).`, notShown(made.missing))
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
        msg('Making a hosted link to the PNG…')
        onExport('png', { base64: true }, async (base64, said) => {
          const urlDetails = await Meteor.callAsync(
            CONSTANTS.methods.utils.getCloudLink,
            slate.options.id,
            base64
          )
          navigator.clipboard.writeText(urlDetails.slateImageUrl)
          msg(`Copied the hosted link. ${notShown(said?.missing)}`.trim(), urlDetails.slateImageUrl)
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
          Promise.resolve(onExport('png', { scale, ...(pngScale < 4 && { maxBytes: PNG_MAIL_BYTES }) }, (dataUrl, said) => {
            finish()
            if (!drawnDataUrl(dataUrl)) {
              msg('The PNG could not be drawn at this size. Try a smaller size.')
              return
            }
            const dl = document.createElement('a')
            dl.href = dataUrl
            dl.download = fileName('png', Number.isInteger(scale) && scale > 1 ? `${scale}x` : '')
            if (said?.smaller) dl.download = fileName('png')
            dl.click()
            noteDownload(slate?.shareId, 'png')
            const gray = notShown(said?.missing)
            if (said?.smaller) msg(smallerPngWords(said.smaller), gray)
            else if (scale < pngScale) msg(`This slate is too large for ${pngScale}x here. Saved it at ${scaleWord(scale)}.`, gray)
            else if (gray) msg('Saved the PNG.', gray)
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
        msg('Making a hosted link to the SVG…')
        onExport('svg', {}, async (opts) => {
          // The hosted SVG opens in the browser and loads nothing from outside itself (the server keeps
          // only data addresses), so its pictures are written into it first, as the PNG's are.
          const pictures = slatePictures()
          const svg = await withPictures(opts.svg, engine(), { pictures }).catch(() => opts.svg)
          let urlDetails
          try {
            urlDetails = await Meteor.callAsync(
              CONSTANTS.methods.utils.getCloudLink,
              slate.options.id,
              svg,
              true
            )
          } catch (error) {
            msg(error?.reason || 'The hosted link could not be made. Try again.')
            return
          }
          navigator.clipboard.writeText(urlDetails.slateImageUrl)
          msg(['Copied the hosted link.', notShown(pictures.missing), urlDetails.left].filter(Boolean).join(' '), urlDetails.slateImageUrl)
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
          if (notShown()) msg('Saved the SVG.', notShown())
        })
        break
      }
    }
  }

  // What a Send to entry sends, drawn here only when the person picks it (placeDraw.js): the PNG at 2x, the
  // PDF as the PDF row makes it, or the presentation's slides.
  const draw = placeDrawer({
    slate: () => canvasSlate,
    shareId: slate?.shareId,
    title: slate?.options?.name || 'Slate',
    pdf: { layout, paper },
    png: () => new Promise((resolve) => {
      onExport('png', { base64: true }, (data, said) => {
        if (said?.missing) msg(missingPicturesWords(said.missing))
        resolve(data)
      })
    }),
    onMissing: (count) => msg(missingPicturesWords(count)),
  })

  return (
    <>
    {/* only where infographics are turned on (infographics/flag.mjs); off, an infographic slate exports as any slate */}
    {infographicsHere() && slate?.options?.infographic && (
      <InfographicExportCard
        slateJSON={() => slateJSONOf(engine())}
        shareId={slate?.shareId}
        onExport={onExport}
        save={saveFile}
        say={msg}
        hidden={() => hiddenWords(engine())}
      />
    )}
    <ExportCards
      busy={busy}
      cloudLinks={cloudLinks}
      slides={deck ? deck.length : null}
      progress={progress}
      pngScale={pngScale} onPngScale={setPngScale}
      layout={layout} onLayout={setLayout}
      paper={paper} onPaper={setPaper}
      onPng={() => handlePngSelection(0)}
      onPngLink={() => handlePngSelection(1)}
      onSvg={() => handleSvgSelection(0)}
      onSvgLink={() => handleSvgSelection(1)}
      onPdf={() => downloadPdf('slate')}
      onDeckPdf={() => downloadPdf('deck')}
      onPptx={downloadPptx}
      onDiagram={downloadDiagram}
      onMermaid={() => {
        setSlateOutput(null)
        openMermaid('export')
      }}
      saveTo={<EnterpriseSlot name="place.export.saveTo" variant="card" shareId={slate?.shareId} draw={draw} />}
      solids={solidsHere() && canvasSlate ? <SolidExport slate={canvasSlate} editable={editable} /> : null}
    />
    </>
  )
}
