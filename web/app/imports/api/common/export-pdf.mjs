// Pictures to a PDF, with pdf-lib (loaded only when a PDF is made). The one PDF path for every
// download: a grid sheet's pages (workshop/gridPrint.js), a slate (fitted or tiled), a presentation
// (a page per step), in the browser and on the server for agents. Each page is a size in points and
// a PNG placed on it (place: points from the page's top left), and over it, for a step of a presentation whose words
// the slate does not say, those words (panel: a picture too, export-words.mjs). Nothing else is drawn: no footer, no mark. A page that brings its words and links (words, links: pdf-words.mjs) has them over its picture, unseen. Given the same pictures and date, the bytes are the same.
// A page's picture is a PNG or a JPEG (told by its first bytes). The server's pages are JPEGs: pdf-lib
// copies a JPEG in as it is, where a PNG is decoded and packed again in JavaScript, which on the
// server would hold up every other request for as long as it takes.

/** Whether a page has words or links to lay over it, a panel's own among them. */
export const speaks = (page) => Boolean(page.words?.length || page.links?.length || page.panel?.says?.length)
/** The pages as their pictures alone (a panel is a picture too). */
export const picturesAlone = (pages) => pages.map(({ words: _words, links: _links, panel, ...page }) => ({ ...page, ...(panel && { panel: { png: panel.png, place: panel.place } }) }))

/** What is laid over a page: a panel's words first, then the page's, without those the panel covers: nobody sees them. */
function laidOver({ words = [], links = [], panel }) {
  if (!panel) return { words, links }
  const { x, y, width, height } = panel.place
  const seen = (one) => {
    const turn = ((one.angle || 0) * Math.PI) / 180, cos = Math.cos(turn), sin = Math.sin(turn)
    const midX = one.x + (one.width * cos - one.height * sin) / 2, midY = one.y + (one.width * sin + one.height * cos) / 2
    return midX < x || midX > x + width || midY < y || midY > y + height
  }
  return { words: [...(panel.says || []), ...words.filter(seen)], links: links.filter(seen) }
}

const isJpeg = (bytes) => bytes.length > 2 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff

/**
 * @param {Array<{size: [number, number], png: Uint8Array|ArrayBuffer, place?: {x,y,width,height}, words?: Array, links?: Array, panel?: {png, place, says?: Array}}>} pages (png: PNG or JPEG bytes)
 * @param {{title?: string, date?: Date, pause?: () => Promise<void>}} [meta] pause: between pages, on a server with others to answer
 * @returns {Promise<Uint8Array>}
 */
export async function picturesToPdf(pages, { title = '', date = null, pause = null } = {}) {
  // The library as the one file it ships built: by its name alone every page's first load listed its 176 small files.
  // (Node hands such a file over as `default`, the browser's bundle by its names.)
  const lib = await import('pdf-lib/dist/pdf-lib.min.js')
  const { PDFDocument } = lib.default ?? lib
  const pdf = await PDFDocument.create({ updateMetadata: false })
  const when = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date(0)
  pdf.setTitle(String(title || 'Slate').slice(0, 200))
  pdf.setCreator('Slatebox')
  pdf.setProducer('Slatebox')
  pdf.setCreationDate(when)
  pdf.setModificationDate(when)
  const said = pages.some(speaks) ? (await import('./pdf-words.mjs')).wordWriter(lib.default ?? lib, pdf) : null
  for (const page of pages) {
    const [pw, ph] = page.size
    const sheet = pdf.addPage([pw, ph])
    for (const { png, place } of [page, page.panel].filter(Boolean)) {
      const bytes = png instanceof Uint8Array ? png : new Uint8Array(png)
      const image = isJpeg(bytes) ? await pdf.embedJpg(bytes) : await pdf.embedPng(bytes)
      const at = place || { x: 0, y: 0, width: pw, height: ph }
      // pdf-lib measures from the bottom left.
      sheet.drawImage(image, { x: at.x, y: ph - at.y - at.height, width: at.width, height: at.height })
    }
    if (speaks(page)) said.page(sheet, ph, laidOver(page))
    await pause?.()
  }
  said?.end()
  return pdf.save()
}

/** The same file, also where the words cannot be written: its pages are then their pictures alone. → { bytes, bare: whether that is so } */
export async function pdfOfPages(pages, meta) {
  try { return { bytes: await picturesToPdf(pages, meta), bare: false } } catch (error) {
    if (!pages.some(speaks)) throw error
    return { bytes: await picturesToPdf(picturesAlone(pages), meta), bare: true }
  }
}
