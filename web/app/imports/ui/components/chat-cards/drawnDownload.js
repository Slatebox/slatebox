// The files Ask Slatebox's Download card makes from the slate open on this page, as the Export dialog makes
// them: a PDF, a PNG, an SVG, the presentation's slides, an SVG for design tools, a PNG on a clear background, a PDF on a poster paper, and an SVG, a PNG or a
// PDF of the selected notes only. Loaded when one is asked for. Each saves the file and says its name and what it changed.
import { Meteor } from 'meteor/meteor'
import { missingPicturesWords, slatePng, slateSvg } from '../../common/slatePicture.mjs'
import { fontsLateWords, lettersIn } from '../../common/slateLetters.mjs'
import { ONLY_HIDDEN, hiddenWords, shownOf } from '../../common/hiddenNotes.mjs'
import noteDownload from '../../../api/client/noteDownload'
import { exportFileName } from '../../../api/common/export-layout.mjs'
import { PPTX_MIME } from '../../../api/common/export-pptx.mjs'
import { designHere } from '../../../api/common/design/flag.mjs'
import { stageCopy } from '../presentations/stageCopy.mjs'
import { contentBounds, deckPptxBytes, drawableScale, presentationSteps, saveFile, slatePdfBytes } from '../slate/slatePdf'

/** The ids of the notes selected on the slate now (hidden ones too: the file says of them); refused in words when there are none to show. */
export function selectedNotes(engine) {
  const nodes = (engine?.getSelectedNodes?.() ?? []).map((node) => node.id)
  if (!nodes.length) throw new Error('Select the notes on the slate first, then press the button again.')
  if (!shownOf(engine, nodes).length) throw new Error(ONLY_HIDDEN)
  return nodes
}

async function designOf(notes) {
  const [{ designSheets }, { readPages }] = await Promise.all([import('../../../api/common/design/page-file.mjs'), import('../../../api/common/design/pages.mjs')])
  const design = designSheets(notes)
  return design && { ...design, pages: readPages(notes) }
}
const savedOf = (engine) => { const json = engine.exportJSON?.(); return typeof json === 'string' ? JSON.parse(json) : json ?? null }

/** draw: { format, editable?, clear?, selected?, paper?, whole? } (chat-intents/export.mjs downloadCall). wait: slatePictures's.
 * → { fileName, notes } */
export default async function drawnDownload(draw, { engine, shareId, name, wait = null }) {
  if (!engine) throw new Error('Open the slate to make this file.')
  const save = (bytes, ext, type, suffix, notes = []) => {
    const fileName = exportFileName(name, shareId, ext, suffix)
    saveFile(bytes, fileName, type)
    noteDownload(shareId, ext)
    return { fileName, notes }
  }
  const picked = draw.selected ? selectedNotes(engine) : null, nodes = picked && shownOf(engine, picked)
  const kept = [hiddenWords(engine, picked)].filter(Boolean)
  const without = (late) => { if (late?.length) kept.push(fontsLateWords(late)) }
  // (a PDF and slides wait for their own fonts, and say which did not come)
  if (draw.format === 'png' || draw.format === 'svg') without(await lettersIn(engine, nodes && new Set(nodes), { wait }))
  if (draw.format === 'svg' && !draw.editable) {
    const svg = await slateSvg(engine, { ...(nodes && { nodes }) })
    if (!svg) throw new Error('The SVG could not be made.')
    return save(new TextEncoder().encode(svg), 'svg', 'image/svg+xml', '', kept)
  }
  if (draw.format === 'svg') {
    const { designSvg } = await import('../../common/designSvg.mjs')
    const { svg, notes } = await designSvg(engine, { wait, ...(picked && { nodes: picked }) })
    return save(new TextEncoder().encode(svg), 'svg', 'image/svg+xml', 'design', [...new Set([...notes, ...kept])])
  }
  const gray = (missing) => [missingPicturesWords(missing), ...kept].filter(Boolean)
  // A design's PDF is its own pages, each at its true size, as the server's is (actions/slate-export.mjs makeSlateFile) and the page's own Download makes them.
  const design = draw.format === 'pdf' && !draw.paper && !draw.whole && !nodes && designHere() ? await designOf(savedOf(engine)?.nodes ?? []) : null
  if (design?.sheets) {
    const { downloadPages } = await import('../design/pageDownload.mjs')
    let bytes = null
    const made = await downloadPages(engine, design.pages, { format: 'pdf', slateName: name, wait, save: (its) => { bytes = its } })
    return save(bytes, 'pdf', 'application/pdf', '', [design.says, made.says, ...gray(made.missing)].filter(Boolean))
  }
  if (draw.format === 'pdf') {
    const { bytes, missing, late, says } = await slatePdfBytes(engine, { paper: draw.paper || 'letter', title: name, nodes, wait })
    without(late)
    return save(bytes, 'pdf', 'application/pdf', '', [design?.says, says, ...gray(missing)].filter(Boolean))
  }
  if (draw.format === 'pptx') {
    const steps = await presentationSteps({ shareId, slateJSON: stageCopy(engine), call: (...args) => Meteor.callAsync(...args) })
    if (!steps.length) throw Object.assign(new Error('This slate has no presentation yet.'), { error: 'not_found' })
    const { bytes, missing, late } = await deckPptxBytes(engine, steps, { title: name || 'Presentation', wait })
    without(late)
    return save(bytes, 'pptx', PPTX_MIME, 'presentation', gray(missing))
  }
  const scale = drawableScale(contentBounds(engine, nodes), 2)
  let missing = 0
  const blob = await slatePng(engine, { scale, asBinary: true, wait, ...(nodes && { nodes }), ...(draw.clear && { noBackground: true, alpha: true }) }, (_, said) => { missing = said?.missing })
  if (!blob?.size) throw new Error('The PNG could not be made.')
  return save(blob, 'png', 'image/png', scale > 1 && Number.isInteger(scale) ? `${scale}x` : '', [...(scale < 2 ? [`This slate is too large for 2x here. It is saved at ${Number.isInteger(scale) ? `${scale}x` : 'a smaller size'}.`] : []), ...gray(missing)])
}
