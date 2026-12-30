// The slate's Export dialog: every way out of Slatebox, in two lists (ExportCards.jsx), side by side on
// a wide screen and one above the other on a phone. Every download is free and adds nothing to the picture.
//   Download, one row per kind of file, each with one Download button:
//     PNG at 1x, 2x or 4x, on the slate's background or a clear one, of the whole slate or the notes
//     selected on it. SVG for the web (its fonts in it), or for design tools (common/designSvg.mjs: text
//     stays text, photos and arrowheads are plain shapes and pictures, layers are named; its copy in the row's More menu
//     puts the same file on the clipboard). PNG and SVG each have Copy link there: the slate's link for anyone
//     (components/links/LinkDialog.jsx), which is agreed to there, shows the whole slate and can be turned off.
//     PDF: the slate on one page or tiled at true size, on Letter to 24 x 36 in (slatePdf.js); its More menu
//     has the presentation PDF, one page per slide of the slate's presentation.
//     PowerPoint: Editable notes, the slate as one slide of shapes, words and lines, made on the server
//     (slates.editablePowerPoint); and, when the slate has a presentation, one slide per step, each the frame
//     the presenter's camera comes to rest on (presentations/presentationCamera.mjs), with the speaker notes
//     on its notes page.
//     Video: the presentation as an MP4, made in this browser (presentations/video/open.jsx, fetched on the press).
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
import React, { Suspense, useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useAtomValue, useAtom, useSetAtom } from 'jotai'
import { lazyInside } from '../../common/guarded'
import { sharedLinksHere } from '../../../api/common/shared-links/flag.mjs'
import { copyAllowed } from '../../../api/common/viewer-copy.mjs'
import { currentSlate, exportFormatAsked, globalMessage, mermaidDialog, slateOutputOpen } from '../../jotai/atoms'
import EnterpriseSlot from '../../common/EnterpriseSlot'
import noteDownload from '../../../api/client/noteDownload'
import { exportFileName, SMALLER_TILES_NOTE } from '../../../api/common/export-layout.mjs'
import { missingPicturesWords } from '../../common/slatePicture.mjs'
import { fontsLateWords, lettersIn } from '../../common/slateLetters.mjs'
import { ONLY_HIDDEN, hiddenWords, shownOf, withoutHidden } from '../../common/hiddenNotes.mjs'
import { notesForFile } from '../../common/everyNote.mjs'
import { contentBounds, deckPdfBytes, deckPptxBytes, drawableScale, drawnDataUrl, PNG_MAIL_BYTES, presentationSteps, saveFile, slatePdfBytes, smallerPngWords } from './slatePdf'
import { stageCopy } from '../presentations/stageCopy.mjs'
import { copyTextLater } from '../../common/copyTextLater.mjs'
import { slateToDiagram } from '../../../api/common/diagram-export/index.mjs'
import { PPTX_MIME } from '../../../api/common/export-pptx.mjs'
import ExportCards from './ExportCards.jsx'
import { placeDrawer } from './placeDraw'
import { readExportOptions, writeExportOptions } from './exportOptions.mjs'
import SolidExport from '../solid/LazySolidExport.jsx'
import { solidsHere } from '../../../api/common/solids/flag.mjs'
import InfographicExportCard from '../infographics/LazyInfographicExportCard.jsx'
import { infographicsHere } from '../../../api/common/infographics/flag.mjs'

// Copy link: the slate's link for anyone (server/shared-links), which its owner can turn off. It loads when asked for.
const LinkDialog = lazyInside(() => import('../links/LinkDialog'))
LinkDialog.what = 'The link'

// Letter where people print on it (the US, Canada, Mexico), A4 everywhere else.
const defaultPaper = () => (/-(US|CA|MX)$/i.test(globalThis.navigator?.language || 'en-US') ? 'letter' : 'a4')

// The design SVG's maker loads when one is asked for.
const designMaker = () => import('../../common/designSvg.mjs')

/** What an editable PowerPoint file changes, on every slate. */
export const EDITABLE_PPTX_NOTES = Object.freeze(['Lines are not attached to their notes.', 'Fonts you don\'t have are swapped.'])

// The size word a PNG's file name and message carry: the scale drawn, not the one asked.
const CANCELED = 'Canceled. No file was made.'
const NOT_COPIED = 'Canceled. Nothing was copied.'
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
  // While a file is being made, every one waits (and says how far it is).
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')
  // Photos or fonts that take long to come: how many are in or which, and Cancel (exportPictures.mjs wait, slateLetters.mjs).
  const [photos, setPhotos] = useState(null)
  const canceling = useRef(null)
  const waiting = () => {
    canceling.current = new AbortController()
    return { signal: canceling.current.signal, onWait: setPhotos }
  }
  // The last file that changed or left something out, and what (it stays on the card until the next file).
  const [made, setMade] = useState(null)
  // For this visit only: a PNG on a clear background, and of the notes that were selected when the dialog opened.
  const [clear, setClear] = useState(false)
  const [onlySelected, setOnlySelected] = useState(false)
  const [selected, setSelected] = useState(() => ((canvasSlate?.v2 ?? canvasSlate)?.getSelectedNodes?.() ?? []).map((node) => node.id))
  const [message, setMessage] = useAtom(globalMessage)
  const openMermaid = useSetAtom(mermaidDialog)
  const setSlateOutput = useSetAtom(slateOutputOpen)
  // the kind of file a link asked for (?download=), and the picture whose link was asked for here
  const chosen = useAtomValue(exportFormatAsked)
  const [linkTo, setLinkTo] = useState(null)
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
  // What a saved file does not show: photos that could not be read, fonts that did not come, and notes a board still hides.
  const notShown = (missing, late, ids) => [missingPicturesWords(missing), fontsLateWords(late), hiddenWords(engine(), ids)].filter(Boolean).join(' ')
  // The PNG and the SVG of the page's own maker, once the fonts of the notes in it are here. cb(made, { missing?, smaller?, late }).
  const drawNow = async (type, opts, cb) => {
    const late = engine() ? await lettersIn(engine(), opts?.nodes ? new Set(opts.nodes) : null, { wait: opts?.wait }) : []
    return onExport(type, opts, (made, said) => cb?.(made, { ...said, late }))
  }
  // The slate as saved ({ options, nodes }): the engine hands it back as JSON text.
  const slateJSONOf = (e) => {
    const json = e?.exportJSON?.()
    return typeof json === 'string' ? JSON.parse(json) : json ?? null
  }
  const fileName = (ext, suffix) => exportFileName(slate?.options?.name, slate?.shareId, ext, suffix)
  // The slate as Present plays it, a board's own notes with it: the saved one leaves those out, and its steps would show nothing.
  const stepsNow = () => presentationSteps({ shareId: slate?.shareId, slateJSON: stageCopy(engine()), call: (...args) => Meteor.callAsync(...args) })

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
    setMade(null)
    setProgress('Making the PDF…')
    const onPage = (n, total) => setProgress(`Making page ${n} of ${total}…`)
    const wait = waiting()
    try {
      const title = slate?.options?.name || 'Slate'
      const made = kind === 'deck'
        ? await deckPdfBytes(engine(), await stepsNow(), { title, onPage, wait })
        : await slatePdfBytes(engine(), { layout, paper, title, onPage, wait })
      saveFile(made.bytes, fileName('pdf', kind === 'deck' ? 'presentation' : ''), 'application/pdf')
      noteDownload(slate?.shareId, 'pdf')
      const saved = made.pages === 1 ? 'Saved the PDF (1 page).' : `Saved the PDF (${made.pages} pages).`
      const gray = [notShown(made.missing, made.late), made.says].filter(Boolean).join(' ')
      if (made.trueSize === false) msg(SMALLER_TILES_NOTE, `${saved} ${gray}`.trim())
      else msg(saved, gray)
    } catch (error) {
      msg(error?.canceled ? CANCELED : error?.message || 'The PDF could not be made.')
    } finally {
      setBusy(false)
      setProgress('')
    }
  }

  // A draw.io or Excalidraw file of the slate as it is now, its boards' lanes and cards too, saved at once (plain text, no drawing).
  const downloadDiagram = (format) => {
    if (busy || !engine()) return
    setMade(null)
    try {
      const out = slateToDiagram({ ...notesForFile(engine()), shareId: slate?.shareId }, format)
      saveFile(new TextEncoder().encode(out.content), fileName(out.extension), out.mimeType)
      noteDownload(slate?.shareId, format)
      const said = [...out.warnings, notShown()].join(' ').trim()
      if (said) msg(`Saved the ${format === 'drawio' ? 'draw.io' : 'Excalidraw'} file.`, said)
      else msg(`Saved the ${format === 'drawio' ? 'draw.io' : 'Excalidraw'} file.`)
    } catch (error) {
      msg(error?.code !== 'diagram_empty' ? 'The file could not be made.' : error.pictures ? error.message : 'Add a note first: there is nothing to save as a diagram yet.')
    }
  }

  // A file or a copy that takes a moment: every button waits, and what it changed stays on the card.
  const make = async (words, failed, work, canceled = CANCELED) => {
    if (busy || !engine()) return
    setBusy(true)
    setProgress(words)
    setMade(null)
    try {
      const done = await work(waiting())
      setMade(done)
      msg(done.title)
    } catch (error) {
      msg(error?.canceled ? canceled : error?.reason || error?.message || failed)
    } finally {
      setBusy(false)
      setProgress('')
    }
  }

  // The SVG for design tools, saved.
  const downloadDesignSvg = () => make('Making the SVG…', 'The SVG could not be made.', async (wait) => {
    const late = await lettersIn(engine(), null, { wait })
    const { designSvg } = await designMaker()
    const { svg, notes } = await designSvg(engine(), { wait })
    saveFile(new TextEncoder().encode(svg), fileName('svg', 'design'), 'image/svg+xml')
    noteDownload(slate?.shareId, 'svg')
    return { title: 'Saved the SVG for design tools.', notes: [...notes, fontsLateWords(late)].filter(Boolean) }
  })

  // The same SVG on the clipboard, to paste into a design tool. The copy starts inside the click (copyTextLater).
  const copyDesignSvg = () => make('Copying…', 'The slate could not be copied.', async (wait) => {
    const drawn = designMaker().then(({ designSvg }) => designSvg(engine(), { wait }))
    await copyTextLater(drawn.then(({ svg }) => svg))
    noteDownload(slate?.shareId, 'svg')
    return { title: 'Copied as SVG.', notes: (await drawn).notes }
  }, NOT_COPIED)

  // The slate as one PowerPoint slide of shapes and words, made on the server from the slate as saved.
  const downloadEditablePptx = () => make('Making the PowerPoint file…', 'The PowerPoint file could not be made.', async () => {
    const file = await Meteor.callAsync('slates.editablePowerPoint', { shareId: slate?.shareId })
    const link = document.createElement('a')
    link.href = file.url
    link.download = file.fileName
    link.click()
    return { title: 'Saved the PowerPoint file with editable notes.', notes: [...EDITABLE_PPTX_NOTES, ...(file.warnings || [])] }
  })

  // The presentation as a PowerPoint file: a slide per step, each the frame the presenter's camera
  // comes to rest on, the speaker notes on its notes pages.
  const downloadPptx = async () => {
    if (busy || !engine()) return
    setBusy(true)
    setMade(null)
    setProgress('Making the PowerPoint file…')
    const onPage = (n, total) => setProgress(`Making slide ${n} of ${total}…`)
    try {
      const made = await deckPptxBytes(engine(), await stepsNow(), { title: slate?.options?.name || 'Presentation', onPage, wait: waiting() })
      saveFile(made.bytes, fileName('pptx', 'presentation'), PPTX_MIME)
      noteDownload(slate?.shareId, 'pptx')
      msg(made.pages === 1 ? 'Saved the PowerPoint file (1 slide).' : `Saved the PowerPoint file (${made.pages} slides).`, notShown(made.missing, made.late))
    } catch (error) {
      msg(error?.canceled ? CANCELED : error?.message || 'The PowerPoint file could not be made.')
    } finally {
      setBusy(false)
      setProgress('')
    }
  }

  // The picture the PNG row says it makes: which notes, on what background, at what size. Null (and said) when none of the
  // selected notes is on the slate any more: the picture is then never the whole slate instead.
  const pngAsked = () => {
    const here = engine()
    let nodes = null, picked = null
    if (onlySelected && selected.length) {
      nodes = typeof here?.nodes?.one === 'function' ? selected.filter((id) => here.nodes.one(id)) : selected
      if (nodes.length < selected.length) setSelected(nodes)
      if (!nodes.length) {
        setOnlySelected(false)
        msg('The notes you selected are no longer on the slate.', 'Select notes again, then open Export.')
        return null
      }
      picked = nodes
      nodes = shownOf(here, picked)
      if (!nodes.length) {
        msg(ONLY_HIDDEN)
        return null
      }
    }
    const pictured = { ...(nodes && { nodes }), ...(clear && { noBackground: true, alpha: true }) }
    return { pictured, picked, scale: drawableScale(here ? contentBounds(here, nodes) : null, pngScale) }
  }

  // The presentation as a video: its own dialog, and a chip that goes on when this one is closed.
  const makeVideo = async () => {
    if (busy || !engine()) return
    setBusy(true)
    try {
      const { openVideo } = await import('../presentations/video/open.jsx')
      if (openVideo({ shareId: slate?.shareId, title: slate?.options?.name || 'Presentation', slateJSON: stageCopy(engine()) })) setSlateOutput(null)
      else msg('A video is being made. The next one can start when it is ready.')
    } catch {
      msg('The video maker could not be loaded. Check your connection, and try again.')
    } finally {
      setBusy(false)
    }
  }

  const downloadPng = () => {
    // The picture comes back as a data URL; save it under the slate's name and the size drawn. A
    // scale too large for the browser to draw this slate at is brought down to one it can, and said.
    if (busy) return
    const asked = pngAsked()
    if (!asked) return
    const { pictured, picked, scale } = asked
    setBusy(true)
    setMade(null)
    setProgress('Making the PNG…')
    let done = false
    const finish = () => {
      if (done) return false
      done = true
      setBusy(false)
      setProgress('')
      return true
    }
    const failed = (error) => finish() && msg(error?.canceled ? CANCELED : 'The PNG could not be made.')
    try {
      Promise.resolve(drawNow('png', { scale, ...pictured, ...(pngScale < 4 && { maxBytes: PNG_MAIL_BYTES }), wait: waiting() }, (dataUrl, said) => {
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
        const gray = notShown(said?.missing, said?.late, picked)
        if (said?.smaller) msg(smallerPngWords(said.smaller), gray)
        else if (scale < pngScale) msg(`This slate is too large for ${pngScale}x here. Saved it at ${scaleWord(scale)}.`, gray)
        else if (gray) msg('Saved the PNG.', gray)
      })).then(failed, failed)
    } catch {
      failed()
    }
  }

  const downloadSvg = async () => {
    if (busy) return
    setMade(null)
    setBusy(true)
    setProgress('Making the SVG…')
    try {
      await drawNow('svg', { wait: waiting() }, (made, said) => {
        if (!made?.svg) return msg('The SVG could not be made.')
        const svgUrl = URL.createObjectURL(new Blob([made.svg], { type: 'image/svg+xml;charset=utf-8' }))
        const dl = document.createElement('a')
        dl.href = svgUrl
        dl.download = fileName('svg')
        dl.click()
        noteDownload(slate?.shareId, 'svg')
        const gray = notShown(0, said.late)
        if (gray) msg('Saved the SVG.', gray)
      })
    } catch (error) {
      msg(error?.canceled ? CANCELED : 'The SVG could not be made.')
    } finally {
      setBusy(false)
      setProgress('')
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
      drawNow('png', { base64: true }, (data, said) => {
        const gray = [missingPicturesWords(said.missing), fontsLateWords(said.late)].filter(Boolean).join(' ')
        if (gray) msg(gray)
        resolve(data)
      })
    }),
    onMissing: (count) => msg(missingPicturesWords(count)),
    onLate: (names) => msg(fontsLateWords(names)),
  })

  return (
    <>
    {/* only where infographics are turned on (infographics/flag.mjs); off, an infographic slate exports as any slate */}
    {infographicsHere() && slate?.options?.infographic && (
      <InfographicExportCard
        slateJSON={() => slateJSONOf(engine())}
        shareId={slate?.shareId}
        onExport={drawNow}
        save={saveFile}
        say={msg}
        hidden={() => hiddenWords(engine())}
      />
    )}
    <ExportCards
      busy={busy}
      cloudLinks={sharedLinksHere()}
      chosen={chosen}
      slides={deck ? deck.length : null}
      progress={progress}
      photos={photos}
      onCancel={() => canceling.current?.abort()}
      pngScale={pngScale} onPngScale={setPngScale}
      layout={layout} onLayout={setLayout}
      paper={paper} onPaper={setPaper}
      clear={clear} onClear={setClear}
      selection={selected.length} onlySelected={onlySelected} onOnlySelected={setOnlySelected}
      made={made}
      onPng={downloadPng}
      onPngLink={() => setLinkTo('png')}
      onSvg={downloadSvg}
      onDesignSvg={downloadDesignSvg}
      onCopyDesign={copyDesignSvg}
      onSvgLink={() => setLinkTo('svg')}
      onPdf={() => downloadPdf('slate')}
      onDeckPdf={() => downloadPdf('deck')}
      onEditablePptx={downloadEditablePptx}
      onPptx={downloadPptx}
      onVideo={makeVideo}
      onDiagram={downloadDiagram}
      onMermaid={() => {
        setSlateOutput(null)
        openMermaid('export')
      }}
      saveTo={<EnterpriseSlot name="place.export.saveTo" variant="card" shareId={slate?.shareId} draw={draw} />}
      solids={solidsHere() && canvasSlate ? <SolidExport slate={canvasSlate} editable={editable} /> : null}
    />
    {linkTo && <Suspense fallback={null}>
      <LinkDialog wants={linkTo} shareId={slate?.shareId} engine={engine()} allowCopy={copyAllowed(slate?.options)} onClose={() => setLinkTo(null)} />
    </Suspense>}
    </>
  )
}
