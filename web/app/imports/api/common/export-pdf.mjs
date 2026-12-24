// Pictures to a PDF, with pdf-lib (loaded only when a PDF is made). The one PDF path for every
// download: a grid sheet's pages (workshop/gridPrint.js), a slate (fitted or tiled), a presentation
// (a page per step), in the browser and on the server for agents. Each page is a size in points and
// a PNG placed on it (place: points from the page's top left). Nothing else is drawn: no footer,
// no mark. Given the same pictures and date, the bytes are the same.
// A page's picture is a PNG or a JPEG (told by its first bytes). The server's pages are JPEGs: pdf-lib
// copies a JPEG in as it is, where a PNG is decoded and packed again in JavaScript, which on the
// server would hold up every other request for as long as it takes.

const isJpeg = (bytes) => bytes.length > 2 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff

/**
 * @param {Array<{size: [number, number], png: Uint8Array|ArrayBuffer, over?: Uint8Array, place?: {x,y,width,height}}>} pages (png: PNG or JPEG
 *   bytes; over: a see-through PNG that belongs on top of it, in the same place)
 * @param {{title?: string, date?: Date}} [meta]
 * @returns {Promise<Uint8Array>}
 */
export async function picturesToPdf(pages, { title = '', date = null } = {}) {
  const { PDFDocument } = await import('pdf-lib')
  const pdf = await PDFDocument.create({ updateMetadata: false })
  const when = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date(0)
  pdf.setTitle(String(title || 'Slate').slice(0, 200))
  pdf.setCreator('Slatebox')
  pdf.setProducer('Slatebox')
  pdf.setCreationDate(when)
  pdf.setModificationDate(when)
  for (const page of pages) {
    const [pw, ph] = page.size
    const bytes = page.png instanceof Uint8Array ? page.png : new Uint8Array(page.png)
    const image = isJpeg(bytes) ? await pdf.embedJpg(bytes) : await pdf.embedPng(bytes)
    const sheet = pdf.addPage([pw, ph])
    const place = page.place || { x: 0, y: 0, width: pw, height: ph }
    // pdf-lib measures from the bottom left.
    const at = { x: place.x, y: ph - place.y - place.height, width: place.width, height: place.height }
    sheet.drawImage(image, at)
    if (page.over) sheet.drawImage(await pdf.embedPng(page.over), at)
  }
  return pdf.save()
}
