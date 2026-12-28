// The pages of a slate as files, drawn in the browser from what is on the slate, each at its own exact size
// (api/common/design/page-file.mjs). Free, with nothing added.
import { slatePictures, slatePng } from '../../common/slatePicture.mjs'
import { saveFile } from '../slate/slatePdf.js'
import { fileWords } from './pageWords.mjs'
import { loadSlateFaces } from '../presentations/slateFaces.mjs'
import { fontsSettled } from '../../../api/common/settled-sizes.mjs'
import { PAGE_FORMATS, fileNameOf, pagePixels, pagePoints, pageScale } from '../../../api/common/design/page-file.mjs'

const FAILED = 'The picture could not be drawn. Try again.'
/** One page drawn, cut to the exact pixels it should have (a page of 5.5 in is not a whole number of canvas pixels). */
async function drawn(engine, page, { format, twice, pictures, onDrawing }) {
  const scale = pageScale(page, twice)
  const blob = await slatePng(engine, { frame: page.box, scale, asBinary: true }, null, { pictures, onDrawing })
  if (!blob?.size) throw new Error(FAILED)
  const bitmap = await createImageBitmap(blob)
  const { width, height } = pagePixels(page, twice)
  if (format !== 'jpg' && bitmap.width === width && bitmap.height === height) { bitmap.close?.(); return { blob, width, height } }
  const canvas = Object.assign(document.createElement('canvas'), { width, height })
  const ink = canvas.getContext('2d')
  ink.fillStyle = '#ffffff'
  ink.fillRect(0, 0, width, height)
  ink.drawImage(bitmap, 0, 0, width, height)
  bitmap.close?.()
  const out = await new Promise((resolve) => canvas.toBlob(resolve, format === 'jpg' ? 'image/jpeg' : 'image/png', 0.92))
  if (!out?.size) throw new Error(FAILED)
  return { blob: out, width, height }
}

const LETTERS_MS = 12000
/** The fonts of these pages here and their lines broken in them: pressed while one was on its way, a page came out in another font, its words past its edge. */
async function lettersIn(engine, pages) {
  const ids = new Set(pages.flatMap((page) => [page.id, ...page.parts.map((part) => part.id)]))
  const nodes = (engine.nodes?.allNodes ?? []).filter((node) => ids.has(node?.options?.id)).map(({ options }) => ({ options }))
  await loadSlateFaces({ nodes }, { timeoutMs: LETTERS_MS })
  await fontsSettled()
}

/** pages: readPages'; save(bytes, name, type): where each file goes. wait: slatePictures's, for who waits for it. → { files, missing, says } missing: photos that could not be read; says: the pages without their words, or ''. */
export async function downloadPages(engine, pages, { format = 'png', twice = false, slateName = '', onPage = null, save = saveFile, wait = null } = {}) {
  const pictures = slatePictures({ pages: pages.length > 1, wait })
  const { type } = PAGE_FORMATS.find((one) => one.id === format)
  const sheets = [], words = format === 'pdf' ? fileWords(engine) : null
  await lettersIn(engine, pages)
  for (const [i, page] of pages.entries()) {
    onPage?.(i + 1, pages.length)
    let svg = ''
    const { blob } = await drawn(engine, page, { format, twice, pictures, ...(format === 'pdf' && { onDrawing: (drawing) => { svg = drawing } }) })
    const bytes = new Uint8Array(await blob.arrayBuffer())
    if (words) sheets.push({ size: pagePoints(page), png: bytes, ...await words.on(svg, { size: pagePoints(page) }) })
    else save(bytes, fileNameOf(slateName, page, format), type)
  }
  if (words) save(await words.fileOf(sheets, { title: slateName, date: new Date() }), fileNameOf(slateName, pages[0], format, pages.length > 1), type)
  return { files: format === 'pdf' ? 1 : pages.length, missing: pictures.missing, says: words?.says() ?? '' }
}
