// Pictures to a PDF, with pdf-lib (loaded only when a PDF is made). The one PDF path for every
// download: a grid sheet's pages (workshop/gridPrint.js), a slate (fitted or tiled), a presentation
// (a page per step), in the browser and on the server for agents. Each page is a size in points and
// a PNG placed on it (place: points from the page's top left). Nothing else is drawn: no footer,
// no mark. A page that brings its words and links (words, links: pdf-words.mjs) has them over its picture, unseen. Given the same pictures and date, the bytes are the same.
// A page's picture is a PNG or a JPEG (told by its first bytes). The server's pages are JPEGs: pdf-lib
// copies a JPEG in as it is, where a PNG is decoded and packed again in JavaScript, which on the
// server would hold up every other request for as long as it takes.

const isJpeg = (bytes) => bytes.length > 2 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff

/**
 * @param {Array<{size: [number, number], png: Uint8Array|ArrayBuffer, place?: {x,y,width,height}, words?: Array, links?: Array}>} pages (png: PNG or JPEG bytes)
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
  const said = pages.some((page) => page.words?.length || page.links?.length) ? (await import('./pdf-words.mjs')).wordWriter(lib.default ?? lib, pdf) : null
  for (const page of pages) {
    const [pw, ph] = page.size
    const bytes = page.png instanceof Uint8Array ? page.png : new Uint8Array(page.png)
    const image = isJpeg(bytes) ? await pdf.embedJpg(bytes) : await pdf.embedPng(bytes)
    const sheet = pdf.addPage([pw, ph])
    const place = page.place || { x: 0, y: 0, width: pw, height: ph }
    // pdf-lib measures from the bottom left.
    sheet.drawImage(image, { x: place.x, y: ph - place.y - place.height, width: place.width, height: place.height })
    if (page.words?.length || page.links?.length) said.page(sheet, ph, page)
    await pause?.()
  }
  said?.end()
  return pdf.save()
}

/** The same file, also where the words cannot be written: its pages are then their pictures alone. → { bytes, bare: whether that is so } */
export async function pdfOfPages(pages, meta) {
  try { return { bytes: await picturesToPdf(pages, meta), bare: false } } catch (error) {
    if (!pages.some((page) => page.words?.length || page.links?.length)) throw error
    return { bytes: await picturesToPdf(pages.map(({ words, links, ...page }) => page), meta), bare: true }
  }
}
